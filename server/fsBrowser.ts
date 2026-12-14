import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { BrowseResult, DirectoryEntry } from './types.js';

export async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function isDirectory(targetPath: string): Promise<boolean> {
  try {
    const stat = await fs.stat(targetPath);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export async function readTextSafe(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Compute directory size recursively (capped depth/concurrency for speed on build/ folders).
 */
export async function getDirectorySizeBytes(dirPath: string): Promise<number> {
  let total = 0;
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const subSizes = await Promise.all(
      entries.map(async (entry) => {
        const full = path.join(dirPath, entry.name);
        if (entry.isSymbolicLink()) return 0;
        if (entry.isFile()) {
          try {
            const st = await fs.stat(full);
            return st.size;
          } catch {
            return 0;
          }
        }
        if (entry.isDirectory()) {
          return getDirectorySizeBytes(full);
        }
        return 0;
      })
    );
    for (const s of subSizes) total += s;
  } catch {
    return 0;
  }
  return total;
}

export async function browseDirectory(requestedPath?: string): Promise<BrowseResult> {
  const homePath = os.homedir();
  let target = requestedPath && requestedPath.trim() ? path.resolve(requestedPath.trim()) : homePath;

  if (!(await isDirectory(target))) {
    target = homePath;
  }

  const parsed = path.parse(target);
  const parentPath = target === parsed.root ? null : path.dirname(target);

  const candidates = [
    { label: 'Home', path: homePath },
    { label: 'Projects', path: path.join(homePath, 'Projects') },
    { label: 'Flutter Projects', path: path.join(homePath, 'Projects', 'flutter') },
    { label: 'Development', path: path.join(homePath, 'development') },
    { label: 'Desktop', path: path.join(homePath, 'Desktop') },
    { label: 'Documents', path: path.join(homePath, 'Documents') },
  ];

  const quickPaths: { label: string; path: string }[] = [];
  for (const c of candidates) {
    if (await isDirectory(c.path)) {
      quickPaths.push(c);
    }
  }
  if (process.platform === 'win32') {
    for (const letter of ['C', 'D', 'E', 'F']) {
      const drive = `${letter}:\\`;
      if (await isDirectory(drive)) {
        quickPaths.push({ label: `${letter}: Drive`, path: drive });
      }
    }
  }

  const dirents = await fs.readdir(target, { withFileTypes: true });
  const folders = dirents
    .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));

  const entries: DirectoryEntry[] = await Promise.all(
    folders.map(async (d) => {
      const fullPath = path.join(target, d.name);
      const hasPubspec = await pathExists(path.join(fullPath, 'pubspec.yaml'));
      let hasChildren = false;
      try {
        const inner = await fs.readdir(fullPath, { withFileTypes: true });
        hasChildren = inner.some((x) => x.isDirectory() && !x.name.startsWith('.'));
      } catch {
        hasChildren = false;
      }
      return {
        name: d.name,
        path: fullPath,
        hasPubspec,
        hasChildren,
      };
    })
  );

  return {
    currentPath: target,
    parentPath,
    homePath,
    quickPaths,
    entries,
  };
}
