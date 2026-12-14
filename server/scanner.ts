import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getDirectorySizeBytes, isDirectory, pathExists } from './fsBrowser.js';
import { inspectGitRepo } from './gitInspector.js';
import { parseFlutterProjectMetadata } from './parsers.js';
import type { FlutterProject } from './types.js';

const SKIP_DIRS = new Set([
  'node_modules',
  'build',
  '.dart_tool',
  '.git',
  '.gradle',
  '.idea',
  '.vscode',
  '.fvm',
  'Pods',
  '.symlinks',
  '.plugin_symlinks',
  'ephemeral',
  'DerivedData',
  '__pycache__',
]);

function makeProjectId(projectPath: string): string {
  return crypto.createHash('sha1').update(projectPath).digest('hex').slice(0, 12);
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIdx = 0;

  async function runWorker() {
    while (true) {
      const idx = nextIdx++;
      if (idx >= items.length) break;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => runWorker());
  await Promise.all(workers);
  return results;
}

async function discoverCandidateDirs(rootPath: string): Promise<string[]> {
  const candidates: string[] = [];

  async function walk(currentDir: string) {
    let entries;
    try {
      entries = await fs.readdir(currentDir, { withFileTypes: true });
    } catch {
      return;
    }

    const hasPubspec = entries.some((e) => e.isFile() && e.name === 'pubspec.yaml');
    if (hasPubspec) {
      candidates.push(currentDir);
      // Also check if this is a plugin/package with an `example` Flutter app
      const exampleDir = entries.find((e) => e.isDirectory() && e.name === 'example');
      if (exampleDir) {
        const examplePath = path.join(currentDir, 'example');
        if (await pathExists(path.join(examplePath, 'pubspec.yaml'))) {
          // Only include example if parent isn't already an app with android/ios
          const hasAndroidOrIos = entries.some(
            (e) => e.isDirectory() && (e.name === 'android' || e.name === 'ios')
          );
          if (!hasAndroidOrIos) {
            candidates.push(examplePath);
          }
        }
      }
      return;
    }

    const subdirs = entries.filter(
      (e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_DIRS.has(e.name)
    );
    for (const sub of subdirs) {
      await walk(path.join(currentDir, sub.name));
    }
  }

  await walk(rootPath);
  return candidates;
}

export async function inspectSingleProject(
  rootPath: string,
  projectPath: string
): Promise<FlutterProject | null> {
  const resolvedRoot = path.resolve(rootPath);
  const resolvedProject = path.resolve(projectPath);

  if (!(await pathExists(path.join(resolvedProject, 'pubspec.yaml')))) {
    return null;
  }

  const folderName = path.basename(resolvedProject);
  const rel = path.relative(resolvedRoot, resolvedProject).split(path.sep).join('/');
  const relParts = rel && rel !== '.' ? rel.split('/') : [];
  const categoryParts = relParts.length > 1 ? relParts.slice(0, -1) : [];
  const category = categoryParts.length > 0 ? categoryParts.join(' / ') : 'Root';

  const buildPath = path.join(resolvedProject, 'build');

  const [meta, git, hasBuildDir, dirStat] = await Promise.all([
    parseFlutterProjectMetadata(resolvedProject, folderName),
    inspectGitRepo(resolvedProject),
    isDirectory(buildPath),
    fs.stat(path.join(resolvedProject, 'pubspec.yaml')).catch(() => null),
  ]);

  if (!meta.isFlutterProject) {
    return null;
  }

  const buildDirSizeBytes = hasBuildDir ? await getDirectorySizeBytes(buildPath) : 0;

  return {
    id: makeProjectId(resolvedProject),
    folderName,
    packageName: meta.packageName,
    description: meta.description,
    repositoryUrl: meta.repositoryUrl,
    path: resolvedProject,
    relativePath: rel || folderName,
    category,
    categoryParts,
    projectKind: meta.projectKind,
    platforms: meta.platforms,
    versions: meta.versions,
    dependenciesCount: meta.dependenciesCount,
    devDependenciesCount: meta.devDependenciesCount,
    transitiveDependenciesCount: meta.transitiveDependenciesCount,
    dependencies: meta.dependencies,
    hasBuildDir,
    buildDirSizeBytes,
    lastModifiedIso: dirStat ? dirStat.mtime.toISOString() : new Date().toISOString(),
    git,
  };
}

export async function scanFlutterProjects(rootPath: string): Promise<FlutterProject[]> {
  const resolvedRoot = path.resolve(rootPath);
  if (!(await isDirectory(resolvedRoot))) {
    throw new Error(`Directory not found: ${resolvedRoot}`);
  }

  const candidates = await discoverCandidateDirs(resolvedRoot);
  const results = await mapWithConcurrency(candidates, 12, async (dir) => {
    try {
      return await inspectSingleProject(resolvedRoot, dir);
    } catch {
      return null;
    }
  });

  return results
    .filter((p): p is FlutterProject => p !== null)
    .sort((a, b) => a.relativePath.localeCompare(b.relativePath, undefined, { sensitivity: 'base' }));
}
