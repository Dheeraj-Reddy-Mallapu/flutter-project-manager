import type { FilterState, FlutterProject, PlatformKey, SortDir, SortKey } from '../types';

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const CATEGORY_PALETTES = [
  'bg-sky-500/15 text-sky-400 border-sky-500/30',
  'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
  'bg-violet-500/15 text-violet-400 border-violet-500/30',
  'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  'bg-amber-500/15 text-amber-400 border-amber-500/30',
  'bg-rose-500/15 text-rose-400 border-rose-500/30',
  'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
  'bg-fuchsia-500/15 text-fuchsia-400 border-fuchsia-500/30',
];

export function getCategoryBadgeClass(category: string): string {
  if (category === 'Root') {
    return 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  }
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_PALETTES[hash % CATEGORY_PALETTES.length];
}

export const PLATFORM_LABELS: Record<PlatformKey, string> = {
  android: 'Android',
  ios: 'iOS',
  macos: 'macOS',
  web: 'Web',
  windows: 'Windows',
  linux: 'Linux',
};

export function getPrimaryAppName(project: FlutterProject): string {
  const android = project.platforms.find((p) => p.platform === 'android')?.appName;
  const ios = project.platforms.find((p) => p.platform === 'ios')?.appName;
  const web = project.platforms.find((p) => p.platform === 'web')?.appName;
  const anyName = project.platforms.find((p) => p.appName)?.appName;
  return android || ios || web || anyName || project.packageName || project.folderName;
}

export function getResolvedFlutterDisplay(project: FlutterProject): string | null {
  const v = project.versions;
  if (v.fvmFlutterVersion) return `FVM ${v.fvmFlutterVersion}`;
  if (v.flutterConstraint) return v.flutterConstraint;
  if (v.flutterLockConstraint) return v.flutterLockConstraint;
  if (v.metadataFlutterChannel) return v.metadataFlutterChannel;
  return null;
}

export function filterProjects(
  projects: FlutterProject[],
  filters: FilterState,
  search: string
): FlutterProject[] {
  const q = search.trim().toLowerCase();

  return projects.filter((p) => {
    if (filters.category) {
      if (filters.category === 'Root') {
        if (p.category !== 'Root') return false;
      } else if (
        p.category !== filters.category &&
        !p.category.startsWith(`${filters.category} / `)
      ) {
        return false;
      }
    }

    if (filters.platform) {
      if (!p.platforms.some((pl) => pl.platform === filters.platform)) return false;
    }

    if (filters.projectKind) {
      if (p.projectKind !== filters.projectKind) return false;
    }

    if (filters.onlyCleanable && !p.hasBuildDir) {
      return false;
    }

    switch (filters.gitFilter) {
      case 'attention':
        if (p.git.realChangedCount === 0 && !p.git.hasUnpushed) return false;
        break;
      case 'real-dirty':
        if (p.git.realChangedCount === 0) return false;
        break;
      case 'uncommitted':
        if (!p.git.hasUncommitted) return false;
        break;
      case 'phantom':
        if (p.git.phantomOnlyCount === 0) return false;
        break;
      case 'unpushed':
        if (!p.git.hasUnpushed) return false;
        break;
      case 'online':
        if (p.git.mode !== 'online') return false;
        break;
      case 'github':
        if (p.git.primaryProvider !== 'github') return false;
        break;
      case 'gitlab':
        if (p.git.primaryProvider !== 'gitlab') return false;
        break;
      case 'local':
        if (p.git.mode !== 'local') return false;
        break;
      case 'none':
        if (p.git.enabled) return false;
        break;
    }

    if (q) {
      const haystack = [
        p.folderName,
        p.packageName,
        p.category,
        p.relativePath,
        p.description ?? '',
        p.versions.appVersion ?? '',
        p.versions.gradleVersion ?? '',
        p.versions.agpVersion ?? '',
        p.git.branch ?? '',
        ...p.platforms.flatMap((pl) => [pl.appName ?? '', pl.bundleId ?? '']),
        ...p.git.remotes.flatMap((r) => [r.webUrl ?? '', r.fetchUrl]),
        ...p.dependencies.map((d) => d.name),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function sortProjects(
  projects: FlutterProject[],
  sortKey: SortKey,
  sortDir: SortDir
): FlutterProject[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...projects].sort((a, b) => {
    switch (sortKey) {
      case 'name':
        return a.folderName.localeCompare(b.folderName, undefined, { sensitivity: 'base' }) * dir;
      case 'category': {
        const catCmp = a.category.localeCompare(b.category, undefined, { sensitivity: 'base' });
        if (catCmp !== 0) return catCmp * dir;
        return a.folderName.localeCompare(b.folderName, undefined, { sensitivity: 'base' }) * dir;
      }
      case 'buildSize':
        return (a.buildDirSizeBytes - b.buildDirSizeBytes) * dir;
      case 'dirty': {
        const scoreA =
          a.git.realChangedCount * 100 +
          (a.git.hasUnpushed ? 500 + a.git.aheadCount : 0) +
          a.git.phantomOnlyCount;
        const scoreB =
          b.git.realChangedCount * 100 +
          (b.git.hasUnpushed ? 500 + b.git.aheadCount : 0) +
          b.git.phantomOnlyCount;
        if (scoreA !== scoreB) return (scoreA - scoreB) * dir;
        return a.folderName.localeCompare(b.folderName) * dir;
      }
      case 'modified':
        return (
          (new Date(a.lastModifiedIso).getTime() - new Date(b.lastModifiedIso).getTime()) * dir
        );
      case 'version':
        return (a.versions.appVersion ?? '').localeCompare(b.versions.appVersion ?? '') * dir;
    }
  });
}
