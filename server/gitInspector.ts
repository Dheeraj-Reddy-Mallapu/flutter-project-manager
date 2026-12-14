import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  GitChangeKind,
  GitChangedFile,
  GitInfo,
  GitLastCommit,
  GitProvider,
  GitRemote,
  GitUnpushedCommit,
} from './types.js';

const execFileAsync = promisify(execFile);

const MAX_VERIFY_FILE_BYTES = 10 * 1024 * 1024; // 10 MB safety cap

async function runGit(cwd: string, args: string[], timeoutMs = 8000): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });
    return stdout;
  } catch {
    return null;
  }
}

async function runGitBuffer(cwd: string, args: string[], timeoutMs = 8000): Promise<Buffer | null> {
  try {
    const { stdout } = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 8 * 1024 * 1024,
      encoding: 'buffer',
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

  const scpMatch = trimmed.match(/^(?:[^@]+@)?([^:/]+):(.+?)(?:\.git)?$/);
  if (
    scpMatch &&
    !trimmed.startsWith('http://') &&
    !trimmed.startsWith('https://') &&
    !trimmed.startsWith('ssh://')
  ) {
    return `https://${scpMatch[1]}/${scpMatch[2].replace(/^\/+/, '')}`;
  }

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

/**
 * Strip CR (0x0D) strictly when immediately followed by LF (0x0A).
 * Encoding-agnostic and leaves lone CR bytes untouched.
 */
function stripCrBeforeLf(buf: Buffer): Buffer {
  let crlfCount = 0;
  for (let i = 0; i < buf.length - 1; i++) {
    if (buf[i] === 0x0d && buf[i + 1] === 0x0a) crlfCount++;
  }
  if (crlfCount === 0) return buf;

  const out = Buffer.allocUnsafe(buf.length - crlfCount);
  let writeIdx = 0;
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0x0d && i + 1 < buf.length && buf[i + 1] === 0x0a) {
      continue;
    }
    out[writeIdx++] = buf[i];
  }
  return out;
}

/**
 * Batch-read Git objects (e.g. `HEAD:<path>`) in a single `git cat-file --batch` invocation.
 */
async function fetchGitObjectsBatch(
  repoRoot: string,
  specs: string[]
): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  if (specs.length === 0) return result;

  return new Promise((resolve) => {
    const child = spawn('git', ['cat-file', '--batch'], {
      cwd: repoRoot,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    });

    const chunks: Buffer[] = [];
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      resolve(result);
    }, 10_000);

    child.stdout.on('data', (chunk: Buffer) => chunks.push(chunk));
    child.on('error', () => {
      clearTimeout(timer);
      resolve(result);
    });
    child.on('close', () => {
      clearTimeout(timer);
      const full = Buffer.concat(chunks);
      let offset = 0;
      let specIdx = 0;

      while (offset < full.length && specIdx < specs.length) {
        const nlIdx = full.indexOf(0x0a, offset);
        if (nlIdx === -1) break;
        const header = full.subarray(offset, nlIdx).toString('utf8');
        offset = nlIdx + 1;
        const spec = specs[specIdx++];

        if (header.endsWith(' missing')) {
          continue;
        }
        const parts = header.split(' ');
        const objType = parts[1];
        const size = Number(parts[2]);
        if (!Number.isFinite(size) || size < 0 || offset + size > full.length) {
          break;
        }
        if (objType === 'blob' && size <= MAX_VERIFY_FILE_BYTES) {
          result.set(spec, full.subarray(offset, offset + size));
        }
        offset += size + 1; // skip trailing LF after blob payload
      }
      resolve(result);
    });

    child.stdin.write(specs.join('\n') + '\n');
    child.stdin.end();
  });
}

/**
 * Classify tracked unstaged ` M` files as `crlf-only`, `mode-only`, or `real`.
 */
async function classifyModifiedFiles(
  repoRoot: string,
  files: { code: string; path: string }[]
): Promise<Map<string, GitChangeKind>> {
  const classification = new Map<string, GitChangeKind>();
  const candidates = files.filter((f) => f.code === ' M');
  if (candidates.length === 0) return classification;

  const headSpecs = candidates.map((f) => `HEAD:${f.path}`);
  const headBlobs = await fetchGitObjectsBatch(repoRoot, headSpecs);

  await Promise.all(
    candidates.map(async (f) => {
      const headBuf = headBlobs.get(`HEAD:${f.path}`);
      if (!headBuf) {
        classification.set(f.path, 'real');
        return;
      }

      const absPath = path.join(repoRoot, f.path);
      try {
        const lst = await fs.lstat(absPath);
        if (lst.isSymbolicLink() || !lst.isFile() || lst.size > MAX_VERIFY_FILE_BYTES) {
          classification.set(f.path, 'real');
          return;
        }

        const workBuf = await fs.readFile(absPath);
        if (Buffer.compare(headBuf, workBuf) === 0) {
          classification.set(f.path, 'mode-only');
          return;
        }

        // Binary safety: never treat files with NUL bytes as CRLF-only
        if (headBuf.includes(0x00) || workBuf.includes(0x00)) {
          classification.set(f.path, 'real');
          return;
        }

        const normHead = stripCrBeforeLf(headBuf);
        const normWork = stripCrBeforeLf(workBuf);
        if (Buffer.compare(normHead, normWork) === 0) {
          classification.set(f.path, 'crlf-only');
        } else {
          classification.set(f.path, 'real');
        }
      } catch {
        classification.set(f.path, 'real');
      }
    })
  );

  return classification;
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
    phantomOnlyCount: 0,
    crlfOnlyCount: 0,
    modeOnlyCount: 0,
    realChangedCount: 0,
    onlyPhantomChanges: false,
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

  // Use -z for unquoted NUL-delimited paths (safe for spaces, parentheses, unicode)
  const statusArgs =
    ownership === 'parent'
      ? ['status', '--porcelain=v1', '-z', '--branch', '--', '.']
      : ['status', '--porcelain=v1', '-z', '--branch'];
  const statusBuf = await runGitBuffer(projectPath, statusArgs);

  let branch: string | null = null;
  let upstream: string | null = null;
  let aheadCount = 0;
  let behindCount = 0;
  let stagedCount = 0;
  let modifiedCount = 0;
  let untrackedCount = 0;
  const rawEntries: { code: string; path: string }[] = [];

  if (statusBuf !== null) {
    const tokens = statusBuf.toString('utf8').split('\0');
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (!token) continue;

      if (token.startsWith('## ')) {
        const header = token.slice(3).trim();
        if (header.startsWith('No commits yet on ')) {
          branch = header.slice('No commits yet on '.length).trim();
        } else if (header.startsWith('HEAD (no branch)')) {
          branch = 'HEAD (detached)';
        } else {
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

      if (token.length >= 4) {
        const code = token.slice(0, 2);
        const filePath = token.slice(3);
        const x = code[0];
        const y = code[1];

        // In -z mode, renames/copies include a second NUL-delimited original path token
        if (x === 'R' || x === 'C' || y === 'R' || y === 'C') {
          i++;
        }

        if (code === '??') {
          untrackedCount++;
        } else {
          if (x !== ' ' && x !== '?') stagedCount++;
          if (y !== ' ' && y !== '?') modifiedCount++;
        }

        rawEntries.push({ code, path: filePath });
      }
    }
  }

  // Byte-level verification for unstaged modified files
  const kindsMap = await classifyModifiedFiles(repoRoot, rawEntries);

  let crlfOnlyCount = 0;
  let modeOnlyCount = 0;
  let realChangedCount = 0;
  const realFilesList: GitChangedFile[] = [];
  const phantomFilesList: GitChangedFile[] = [];

  for (const entry of rawEntries) {
    const changeKind: GitChangeKind = kindsMap.get(entry.path) ?? 'real';
    const item: GitChangedFile = {
      code: entry.code,
      path: entry.path,
      status: parseChangedFileStatus(entry.code),
      changeKind,
    };

    if (changeKind === 'crlf-only') {
      crlfOnlyCount++;
      phantomFilesList.push(item);
    } else if (changeKind === 'mode-only') {
      modeOnlyCount++;
      phantomFilesList.push(item);
    } else {
      realChangedCount++;
      realFilesList.push(item);
    }
  }

  // Always preserve all real files first, plus up to 2000 phantom files so large repos clean in one pass
  const changedFiles: GitChangedFile[] = [
    ...realFilesList,
    ...phantomFilesList.slice(0, Math.max(0, 2000 - realFilesList.length)),
  ];

  const phantomOnlyCount = crlfOnlyCount + modeOnlyCount;
  const onlyPhantomChanges = phantomOnlyCount > 0 && realChangedCount === 0;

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

  const hasUncommitted = rawEntries.length > 0;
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
    phantomOnlyCount,
    crlfOnlyCount,
    modeOnlyCount,
    realChangedCount,
    onlyPhantomChanges,
    changedFiles,
    lastCommit,
    error: null,
  };
}

export interface DiscardPhantomResult {
  projectPath: string;
  discardedFiles: string[];
  skippedRealFiles: string[];
  error: string | null;
}

/**
 * Foolproof discard: re-inspects the repo right at execution time, also verifies
 * index `:0:<path>` matches `HEAD:<path>` (after CRLF normalization), and ONLY
 * runs `git checkout --` on verified `crlf-only` / `mode-only` files.
 */
export async function discardVerifiedPhantomChanges(
  projectPath: string,
  options: {
    includeCrlf?: boolean;
    includeMode?: boolean;
    onlyFiles?: string[];
  } = {}
): Promise<DiscardPhantomResult> {
  const includeCrlf = options.includeCrlf ?? true;
  const includeMode = options.includeMode ?? true;
  const onlySet = options.onlyFiles ? new Set(options.onlyFiles) : null;

  const git = await inspectGitRepo(projectPath);
  if (!git.enabled || !git.repoRoot) {
    return {
      projectPath,
      discardedFiles: [],
      skippedRealFiles: [],
      error: 'Git repository not found.',
    };
  }

  const repoRoot = git.repoRoot;
  const eligibleCandidates: GitChangedFile[] = [];
  const skippedRealFiles: string[] = [];

  for (const f of git.changedFiles) {
    if (onlySet && !onlySet.has(f.path)) continue;

    const wantsKind =
      (f.changeKind === 'crlf-only' && includeCrlf) ||
      (f.changeKind === 'mode-only' && includeMode);

    if (f.code === ' M' && wantsKind) {
      eligibleCandidates.push(f);
    } else if (f.changeKind === 'real') {
      skippedRealFiles.push(f.path);
    }
  }

  if (eligibleCandidates.length === 0) {
    return {
      projectPath,
      discardedFiles: [],
      skippedRealFiles,
      error: null,
    };
  }

  // Extra safety pass: verify index blob (:0:<path>) also matches HEAD:<path>
  const indexSpecs = eligibleCandidates.map((f) => `:0:${f.path}`);
  const headSpecs = eligibleCandidates.map((f) => `HEAD:${f.path}`);
  const blobs = await fetchGitObjectsBatch(repoRoot, [...headSpecs, ...indexSpecs]);

  const verifiedPaths: string[] = [];
  for (const f of eligibleCandidates) {
    const headBuf = blobs.get(`HEAD:${f.path}`);
    const indexBuf = blobs.get(`:0:${f.path}`);
    if (!headBuf || !indexBuf) {
      skippedRealFiles.push(f.path);
      continue;
    }
    if (Buffer.compare(headBuf, indexBuf) !== 0) {
      skippedRealFiles.push(f.path);
      continue;
    }
    verifiedPaths.push(f.path);
  }

  if (verifiedPaths.length === 0) {
    return {
      projectPath,
      discardedFiles: [],
      skippedRealFiles,
      error: null,
    };
  }

  // Restore in safe chunks of 50 files
  const discardedFiles: string[] = [];
  for (let i = 0; i < verifiedPaths.length; i += 50) {
    const chunk = verifiedPaths.slice(i, i + 50);
    try {
      await execFileAsync('git', ['checkout', '--', ...chunk], {
        cwd: repoRoot,
        timeout: 15_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      });
      discardedFiles.push(...chunk);
    } catch (err) {
      return {
        projectPath,
        discardedFiles,
        skippedRealFiles,
        error: (err as Error).message,
      };
    }
  }

  return {
    projectPath,
    discardedFiles,
    skippedRealFiles,
    error: null,
  };
}

export async function setCoreFilemodeFalse(projectPath: string): Promise<void> {
  const topLevel = await runGit(projectPath, ['rev-parse', '--show-toplevel']);
  if (!topLevel) {
    throw new Error('Git repository not found.');
  }
  await execFileAsync('git', ['config', 'core.filemode', 'false'], {
    cwd: topLevel.trim(),
    timeout: 5000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  });
}
