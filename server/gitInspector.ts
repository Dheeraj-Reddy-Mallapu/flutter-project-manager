import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  GitChangedFile,
  GitInfo,
  GitLastCommit,
  GitProvider,
  GitRemote,
  GitUnpushedCommit,
} from './types.js';

const execFileAsync = promisify(execFile);

async function runGit(cwd: string, args: string[], timeoutMs = 8000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 2 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout;
  } catch {
    return null;
  }
}

export function detectGitProvider(rawUrl: string): GitProvider {
  const lower = rawUrl.toLowerCase();
  if (lower.includes('github.com') || lower.includes('github.')) return 'github';
  if (lower.includes('gitlab.com') || lower.includes('gitlab.')) return 'gitlab';
  if (lower.includes('bitbucket.org') || lower.includes('bitbucket.')) return 'bitbucket';
  if (lower.includes('dev.azure.com') || lower.includes('visualstudio.com')) return 'azure';
  return 'other';
}

export function normalizeRemoteWebUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // git@github.com:user/repo.git
  const scpMatch = trimmed.match(/^(?:[^@]+@)?([^:/]+):(.+?)(?:\.git)?$/);
  if (scpMatch && !trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('ssh://')) {
    return `https://${scpMatch[1]}/${scpMatch[2].replace(/^\/+/, '')}`;
  }

  // ssh://git@github.com/user/repo.git or https://token@github.com/user/repo.git
  try {
    const parsed = new URL(trimmed);
    const protocol = parsed.protocol === 'http:' ? 'http:' : 'https:';
    const cleanPath = parsed.pathname.replace(/\.git$/, '');
    if (parsed.hostname) {
      return `${protocol}//${parsed.hostname}${cleanPath}`;
    }
  } catch {
    return null;
  }
  return null;
}

function sanitizeRemoteUrl(rawUrl: string): string {
  try {
    if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://')) {
      const u = new URL(rawUrl);
      if (u.username || u.password) {
        u.username = '';
        u.password = '';
        return u.toString();
      }
    }
  } catch {
    // ignore
  }
  return rawUrl;
}

function parseChangedFileStatus(code: string): GitChangedFile['status'] {
  if (code === '??') return 'untracked';
  if (code.includes('U') || code === 'AA' || code === 'DD') return 'conflicted';
  if (code.includes('R')) return 'renamed';
  if (code.includes('D')) return 'deleted';
  if (code.includes('A')) return 'added';
  return 'modified';
}

export async function inspectGitRepo(projectPath: string): Promise<GitInfo> {
  const empty: GitInfo = {
    enabled: false,
    ownership: 'none',
    repoRoot: null,
    mode: 'none',
    primaryProvider: null,
    branch: null,
    upstream: null,
    remotes: [],
    aheadCount: 0,
    behindCount: 0,
    hasUnpushed: false,
    unpushedCommits: [],
    hasUncommitted: false,
    stagedCount: 0,
    modifiedCount: 0,
    untrackedCount: 0,
    changedFiles: [],
    lastCommit: null,
    error: null,
  };

  let hasOwnGit = false;
  try {
    await fs.access(path.join(projectPath, '.git'));
    hasOwnGit = true;
  } catch {
    hasOwnGit = false;
  }

  const topLevelRaw = await runGit(projectPath, ['rev-parse', '--show-toplevel']);
  if (!topLevelRaw) {
    return empty;
  }

  const repoRoot = path.resolve(topLevelRaw.trim());
  const resolvedProject = path.resolve(projectPath);
  const ownership: GitInfo['ownership'] =
    hasOwnGit || repoRoot === resolvedProject ? 'own' : 'parent';

  // Remotes
  const remotesRaw = await runGit(projectPath, ['remote', '-v']);
  const remoteMap = new Map<string, GitRemote>();
  if (remotesRaw) {
    for (const line of remotesRaw.split(/\r?\n/)) {
      const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)$/);
      if (!m) continue;
      const [, name, url, kind] = m;
      const cleanUrl = sanitizeRemoteUrl(url);
      const existing = remoteMap.get(name);
      if (existing) {
        if (kind === 'fetch') existing.fetchUrl = cleanUrl;
        else existing.pushUrl = cleanUrl;
      } else {
        remoteMap.set(name, {
          name,
          fetchUrl: cleanUrl,
          pushUrl: cleanUrl,
          webUrl: normalizeRemoteWebUrl(cleanUrl),
          provider: detectGitProvider(cleanUrl),
        });
      }
    }
  }
  const remotes = Array.from(remoteMap.values());
  const mode: GitInfo['mode'] = remotes.length > 0 ? 'online' : 'local';
  const originRemote = remotes.find((r) => r.name === 'origin') ?? remotes[0] ?? null;
  const primaryProvider = originRemote ? originRemote.provider : null;

  // Status (scoped to '.' if parent monorepo so sibling projects don't pollute dirty state)
  const statusArgs =
    ownership === 'parent'
      ? ['status', '--porcelain=v1', '--branch', '--', '.']
      : ['status', '--porcelain=v1', '--branch'];
  const statusRaw = await runGit(projectPath, statusArgs);

  let branch: string | null = null;
  let upstream: string | null = null;
  let aheadCount = 0;
  let behindCount = 0;
  let stagedCount = 0;
  let modifiedCount = 0;
  let untrackedCount = 0;
  const changedFiles: GitChangedFile[] = [];

  if (statusRaw !== null) {
    const lines = statusRaw.split(/\r?\n/).filter((l) => l.length > 0);
    for (const line of lines) {
      if (line.startsWith('## ')) {
        const header = line.slice(3).trim();
        if (header.startsWith('No commits yet on ')) {
          branch = header.slice('No commits yet on '.length).trim();
        } else if (header.startsWith('HEAD (no branch)')) {
          branch = 'HEAD (detached)';
        } else {
          // e.g. main...origin/main [ahead 2, behind 1]
          const bracketIdx = header.indexOf(' [');
          const branchPart = bracketIdx !== -1 ? header.slice(0, bracketIdx) : header;
          const trackingPart = bracketIdx !== -1 ? header.slice(bracketIdx + 2, -1) : '';
          const dotsIdx = branchPart.indexOf('...');
          if (dotsIdx !== -1) {
            branch = branchPart.slice(0, dotsIdx);
            upstream = branchPart.slice(dotsIdx + 3);
          } else {
            branch = branchPart;
          }
          if (trackingPart) {
            const aheadM = trackingPart.match(/ahead (\d+)/);
            const behindM = trackingPart.match(/behind (\d+)/);
            if (aheadM) aheadCount = Number(aheadM[1]);
            if (behindM) behindCount = Number(behindM[1]);
          }
        }
        continue;
      }

      if (line.length >= 4) {
        const code = line.slice(0, 2);
        const filePath = line.slice(3).trim();
        const x = code[0];
        const y = code[1];

        if (code === '??') {
          untrackedCount++;
        } else {
          if (x !== ' ' && x !== '?') stagedCount++;
          if (y !== ' ' && y !== '?') modifiedCount++;
        }

        if (changedFiles.length < 200) {
          changedFiles.push({
            code,
            path: filePath,
            status: parseChangedFileStatus(code),
          });
        }
      }
    }
  }

  // Last commit
  let lastCommit: GitLastCommit | null = null;
  const lastRaw = await runGit(projectPath, [
    'log',
    '-1',
    '--format=%h%x09%s%x09%an%x09%cr%x09%cI',
  ]);
  if (lastRaw && lastRaw.trim()) {
    const [hash, subject, author, relativeDate, isoDate] = lastRaw.trim().split('\t');
    if (hash) {
      lastCommit = {
        hash,
        subject: subject ?? '',
        author: author ?? '',
        relativeDate: relativeDate ?? '',
        isoDate: isoDate ?? '',
      };
    }
  }

  // Unpushed commits
  const unpushedCommits: GitUnpushedCommit[] = [];
  if (remotes.length > 0 && lastCommit) {
    if (aheadCount > 0 && upstream) {
      const logRaw = await runGit(projectPath, [
        'log',
        '@{u}..HEAD',
        '--format=%h%x09%s%x09%cr',
        '-n',
        '30',
      ]);
      if (logRaw) {
        for (const l of logRaw.split(/\r?\n/)) {
          if (!l.trim()) continue;
          const [hash, subject, date] = l.split('\t');
          if (hash) unpushedCommits.push({ hash, subject: subject ?? '', date: date ?? '' });
        }
      }
    } else if (!upstream) {
      // Branch has no remote tracking branch yet, check if HEAD commits aren't on any remote
      const unpushedRaw = await runGit(projectPath, [
        'log',
        'HEAD',
        '--not',
        '--remotes',
        '--format=%h%x09%s%x09%cr',
        '-n',
        '30',
      ]);
      if (unpushedRaw) {
        for (const l of unpushedRaw.split(/\r?\n/)) {
          if (!l.trim()) continue;
          const [hash, subject, date] = l.split('\t');
          if (hash) unpushedCommits.push({ hash, subject: subject ?? '', date: date ?? '' });
        }
        if (unpushedCommits.length > 0) {
          aheadCount = unpushedCommits.length;
        }
      }
    }
  }

  const hasUncommitted = changedFiles.length > 0;
  const hasUnpushed = remotes.length > 0 && (aheadCount > 0 || unpushedCommits.length > 0);

  return {
    enabled: true,
    ownership,
    repoRoot,
    mode,
    primaryProvider,
    branch,
    upstream,
    remotes,
    aheadCount,
    behindCount,
    hasUnpushed,
    unpushedCommits,
    hasUncommitted,
    stagedCount,
    modifiedCount,
    untrackedCount,
    changedFiles,
    lastCommit,
    error: null,
  };
}
