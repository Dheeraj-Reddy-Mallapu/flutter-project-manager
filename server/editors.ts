import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import type { EditorOption } from './types.js';

const execFileAsync = promisify(execFile);

interface EditorSpec {
  id: string;
  label: string;
  commands: string[];
  macApps?: string[];
  extraPaths?: () => string[];
}

function getEditorSpecs(): EditorSpec[] {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files';

  return [
    {
      id: 'antigravity',
      label: 'Antigravity',
      commands: ['antigravity', 'agy'],
      macApps: ['Antigravity'],
      extraPaths: () =>
        process.platform === 'win32'
          ? [path.join(localAppData, 'Programs', 'antigravity', 'Antigravity.exe')]
          : ['/snap/bin/antigravity'],
    },
    {
      id: 'android-studio',
      label: 'Android Studio',
      commands: ['android-studio', 'studio', 'studio.sh', 'studio64.exe'],
      macApps: ['Android Studio'],
      extraPaths: () =>
        process.platform === 'win32'
          ? [
              path.join(programFiles, 'Android', 'Android Studio', 'bin', 'studio64.exe'),
              path.join(localAppData, 'Programs', 'Android Studio', 'bin', 'studio64.exe'),
            ]
          : [
              '/snap/bin/android-studio',
              '/opt/android-studio/bin/studio.sh',
              '/usr/local/android-studio/bin/studio.sh',
              path.join(home, 'android-studio', 'bin', 'studio.sh'),
              path.join(home, '.local', 'share', 'JetBrains', 'Toolbox', 'scripts', 'studio'),
            ],
    },
    {
      id: 'vscode',
      label: 'VS Code',
      commands: ['code'],
      macApps: ['Visual Studio Code'],
      extraPaths: () =>
        process.platform === 'win32'
          ? [path.join(localAppData, 'Programs', 'Microsoft VS Code', 'bin', 'code.cmd')]
          : ['/usr/bin/code', '/snap/bin/code'],
    },
    {
      id: 'cursor',
      label: 'Cursor',
      commands: ['cursor'],
      macApps: ['Cursor'],
      extraPaths: () =>
        process.platform === 'win32'
          ? [path.join(localAppData, 'Programs', 'cursor', 'Cursor.exe')]
          : ['/usr/bin/cursor', '/snap/bin/cursor'],
    },
    {
      id: 'intellij',
      label: 'IntelliJ IDEA',
      commands: ['idea', 'idea64.exe'],
      macApps: ['IntelliJ IDEA', 'IntelliJ IDEA CE'],
      extraPaths: () =>
        process.platform === 'win32'
          ? [path.join(localAppData, 'Programs', 'IntelliJ IDEA Community Edition', 'bin', 'idea64.exe')]
          : [
              '/snap/bin/intellij-idea-community',
              '/snap/bin/intellij-idea-ultimate',
              path.join(home, '.local', 'share', 'JetBrains', 'Toolbox', 'scripts', 'idea'),
            ],
    },
    {
      id: 'zed',
      label: 'Zed',
      commands: ['zed', 'zeditor'],
      macApps: ['Zed'],
      extraPaths: () => [path.join(home, '.local', 'bin', 'zed')],
    },
    {
      id: 'codium',
      label: 'VSCodium',
      commands: ['codium'],
      macApps: ['VSCodium'],
    },
  ];
}

async function exists(p: string): Promise<boolean> {
  if (!p) return false;
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function resolveCommand(cmd: string): Promise<string | null> {
  const isWin = process.platform === 'win32';
  try {
    const { stdout } = await execFileAsync(isWin ? 'where' : 'which', [cmd], { timeout: 2500 });
    const lines = stdout
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const picked = isWin
      ? lines.find((l) => /\.(exe|cmd|bat)$/i.test(l)) ?? lines[0]
      : lines[0];
    if (picked && (await exists(picked))) return picked;
  } catch {
    // not on PATH
  }
  return null;
}

interface ResolvedEditor {
  id: string;
  label: string;
  installed: boolean;
  launchTarget: { type: 'exec'; bin: string } | { type: 'mac-app'; appName: string } | null;
}

let cachedEditors: ResolvedEditor[] | null = null;

async function resolveSpec(spec: EditorSpec): Promise<ResolvedEditor> {
  for (const cmd of spec.commands) {
    const found = await resolveCommand(cmd);
    if (found) {
      return {
        id: spec.id,
        label: spec.label,
        installed: true,
        launchTarget: { type: 'exec', bin: found },
      };
    }
  }

  if (spec.extraPaths) {
    for (const p of spec.extraPaths()) {
      if (await exists(p)) {
        return {
          id: spec.id,
          label: spec.label,
          installed: true,
          launchTarget: { type: 'exec', bin: p },
        };
      }
    }
  }

  if (process.platform === 'darwin' && spec.macApps) {
    for (const appName of spec.macApps) {
      if (
        (await exists(`/Applications/${appName}.app`)) ||
        (await exists(path.join(os.homedir(), 'Applications', `${appName}.app`)))
      ) {
        return {
          id: spec.id,
          label: spec.label,
          installed: true,
          launchTarget: { type: 'mac-app', appName },
        };
      }
    }
  }

  return {
    id: spec.id,
    label: spec.label,
    installed: false,
    launchTarget: null,
  };
}

export async function detectAvailableEditors(forceRefresh = false): Promise<EditorOption[]> {
  if (!cachedEditors || forceRefresh) {
    const specs = getEditorSpecs();
    cachedEditors = await Promise.all(specs.map(resolveSpec));
  }
  return cachedEditors.map(({ id, label, installed }) => ({ id, label, installed }));
}

function spawnDetached(command: string, args: string[], cwd?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const isWinBatch = process.platform === 'win32' && /\.(bat|cmd)$/i.test(command);
    const child = spawn(command, args, {
      cwd,
      detached: true,
      stdio: 'ignore',
      shell: isWinBatch,
    });
    child.once('error', reject);
    child.unref();
    // Resolve right after spawn succeeds on next tick
    setImmediate(resolve);
  });
}

async function openTerminalAt(targetPath: string): Promise<void> {
  if (process.platform === 'darwin') {
    await spawnDetached('open', ['-a', 'Terminal', targetPath]);
    return;
  }
  if (process.platform === 'win32') {
    await spawnDetached('cmd.exe', ['/c', 'start', 'cmd.exe', '/K', `cd /d "${targetPath}"`], targetPath);
    return;
  }

  const linuxTerminals: [string, string[]][] = [
    ['x-terminal-emulator', []],
    ['gnome-terminal', [`--working-directory=${targetPath}`]],
    ['konsole', ['--workdir', targetPath]],
    ['xfce4-terminal', [`--working-directory=${targetPath}`]],
    ['kitty', ['--directory', targetPath]],
    ['alacritty', ['--working-directory', targetPath]],
    ['wezterm', ['start', '--cwd', targetPath]],
  ];

  for (const [bin, args] of linuxTerminals) {
    const resolved = await resolveCommand(bin);
    if (resolved) {
      await spawnDetached(resolved, args, targetPath);
      return;
    }
  }
  throw new Error('No supported terminal emulator found on PATH.');
}

export async function openProjectWith(targetPath: string, action: string): Promise<void> {
  const resolved = path.resolve(targetPath);

  if (action === 'folder') {
    if (process.platform === 'darwin') {
      await spawnDetached('open', [resolved]);
    } else if (process.platform === 'win32') {
      await spawnDetached('explorer.exe', [resolved]);
    } else {
      await spawnDetached('xdg-open', [resolved]);
    }
    return;
  }

  if (action === 'terminal') {
    await openTerminalAt(resolved);
    return;
  }

  if (!cachedEditors) {
    await detectAvailableEditors();
  }
  const editor = cachedEditors?.find((e) => e.id === action);
  if (!editor) {
    throw new Error(`Unsupported editor action: ${action}`);
  }
  if (!editor.installed || !editor.launchTarget) {
    throw new Error(`${editor.label} was not found on this machine.`);
  }

  if (editor.launchTarget.type === 'mac-app') {
    await spawnDetached('open', ['-a', editor.launchTarget.appName, resolved]);
  } else {
    await spawnDetached(editor.launchTarget.bin, [resolved]);
  }
}
