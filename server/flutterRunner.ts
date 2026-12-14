import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { getDirectorySizeBytes, isDirectory } from './fsBrowser.js';
import type { SystemFlutterInfo } from './types.js';

const execFileAsync = promisify(execFile);

let cachedFlutterInfo: SystemFlutterInfo | null = null;

async function fileExists(p: string): Promise<boolean> {
  try {
    const st = await fs.stat(p);
    return st.isFile();
  } catch {
    return false;
  }
}

export async function findFlutterExecutable(): Promise<string | null> {
  const isWin = process.platform === 'win32';
  try {
    const cmd = isWin ? 'where' : 'which';
    const { stdout } = await execFileAsync(cmd, ['flutter'], { timeout: 3000 });
    const lines = stdout
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const preferred = isWin
      ? lines.find((l) => /\.(bat|cmd|exe)$/i.test(l)) ?? lines[0]
      : lines[0];
    if (preferred && (await fileExists(preferred))) return preferred;
  } catch {
    // probe fallback paths
  }

  const home = os.homedir();
  const candidates = isWin
    ? [
        'C:\\flutter\\bin\\flutter.bat',
        'C:\\src\\flutter\\bin\\flutter.bat',
        process.env.LOCALAPPDATA
          ? path.join(process.env.LOCALAPPDATA, 'flutter', 'bin', 'flutter.bat')
          : '',
        path.join(home, 'flutter', 'bin', 'flutter.bat'),
        path.join(home, 'development', 'flutter', 'bin', 'flutter.bat'),
      ].filter(Boolean)
    : [
        path.join(home, 'flutter', 'bin', 'flutter'),
        path.join(home, 'development', 'flutter', 'bin', 'flutter'),
        path.join(home, 'snap', 'flutter', 'common', 'flutter', 'bin', 'flutter'),
        '/opt/homebrew/bin/flutter',
        '/opt/homebrew/share/flutter/bin/flutter',
        '/usr/local/share/flutter/bin/flutter',
        '/snap/bin/flutter',
        '/snap/flutter/current/bin/flutter',
        '/opt/flutter/bin/flutter',
        '/usr/local/flutter/bin/flutter',
      ];

  for (const c of candidates) {
    if (await fileExists(c)) return c;
  }
  return null;
}

export async function getSystemFlutterInfo(forceRefresh = false): Promise<SystemFlutterInfo> {
  if (cachedFlutterInfo && !forceRefresh) return cachedFlutterInfo;

  const executable = await findFlutterExecutable();
  if (!executable) {
    cachedFlutterInfo = {
      executable: null,
      flutterVersion: null,
      channel: null,
      dartVersion: null,
      frameworkRevision: null,
    };
    return cachedFlutterInfo;
  }

  const useShell = process.platform === 'win32' && /\.(bat|cmd)$/i.test(executable);

  try {
    const { stdout } = await execFileAsync(executable, ['--version', '--machine'], {
      timeout: 15000,
      shell: useShell,
    });
    const parsed = JSON.parse(stdout);
    cachedFlutterInfo = {
      executable,
      flutterVersion: parsed.frameworkVersion ?? null,
      channel: parsed.channel ?? null,
      dartVersion: parsed.dartSdkVersion?.split(' ')?.[0] ?? null,
      frameworkRevision: parsed.frameworkRevision ?? null,
    };
    return cachedFlutterInfo;
  } catch {
    try {
      const { stdout } = await execFileAsync(executable, ['--version'], {
        timeout: 15000,
        shell: useShell,
      });
      const flM = stdout.match(/Flutter\s+([^\s•]+)/i);
      const chM = stdout.match(/channel\s+([^\s•]+)/i);
      const dartM = stdout.match(/Dart\s+([^\s•]+)/i);
      cachedFlutterInfo = {
        executable,
        flutterVersion: flM?.[1] ?? null,
        channel: chM?.[1] ?? null,
        dartVersion: dartM?.[1] ?? null,
        frameworkRevision: null,
      };
      return cachedFlutterInfo;
    } catch {
      cachedFlutterInfo = {
        executable,
        flutterVersion: null,
        channel: null,
        dartVersion: null,
        frameworkRevision: null,
      };
      return cachedFlutterInfo;
    }
  }
}

export interface CleanProjectResult {
  projectPath: string;
  success: boolean;
  freedBytes: number;
  durationMs: number;
  output: string;
}

export async function runFlutterCleanOnProject(
  projectPath: string,
  flutterExe?: string | null,
  signal?: AbortSignal
): Promise<CleanProjectResult> {
  const exe = flutterExe ?? (await findFlutterExecutable());
  const started = Date.now();

  if (!exe) {
    return {
      projectPath,
      success: false,
      freedBytes: 0,
      durationMs: Date.now() - started,
      output: 'Flutter executable not found on system PATH.',
    };
  }

  const buildPath = path.join(projectPath, 'build');
  const beforeBytes = (await isDirectory(buildPath)) ? await getDirectorySizeBytes(buildPath) : 0;

  const useShell = process.platform === 'win32' && /\.(bat|cmd)$/i.test(exe);

  return new Promise((resolve) => {
    const child = spawn(exe, ['clean'], {
      cwd: projectPath,
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: useShell,
    });

    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = async (code: number | null, errMsg?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);

      const afterBytes = (await isDirectory(buildPath)) ? await getDirectorySizeBytes(buildPath) : 0;
      const freedBytes = Math.max(0, beforeBytes - afterBytes);
      const combined = (stdout + (stderr ? `\n${stderr}` : '') + (errMsg ? `\n${errMsg}` : '')).trim();

      resolve({
        projectPath,
        success: code === 0 && !errMsg,
        freedBytes,
        durationMs: Date.now() - started,
        output: combined || (code === 0 ? 'Cleaned successfully.' : `Exited with code ${code}`),
      });
    };

    const onAbort = () => {
      child.kill('SIGTERM');
      void finish(null, 'Cancelled by user.');
    };

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      void finish(null, 'Timed out after 120 seconds.');
    }, 120_000);

    child.stdout.on('data', (d) => {
      stdout += d.toString();
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString();
    });
    child.on('error', (err) => {
      void finish(null, err.message);
    });
    child.on('close', (code) => {
      void finish(code);
    });
  });
}
