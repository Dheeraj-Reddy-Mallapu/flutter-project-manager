import { FileWarning, FolderGit2, HardDrive, Layers, UploadCloud } from 'lucide-react';
import type { FilterState, FlutterProject } from '../types';
import { formatBytes } from '../utils/format';

interface KpiStripProps {
  projects: FlutterProject[];
  filters: FilterState;
  onUpdateFilters: (patch: Partial<FilterState>) => void;
}

export function KpiStrip({ projects, filters, onUpdateFilters }: KpiStripProps) {
  const total = projects.length;
  const appsCount = projects.filter((p) => p.projectKind === 'app').length;
  const categories = new Set(projects.map((p) => p.category)).size;

  const cleanable = projects.filter((p) => p.hasBuildDir);
  const cleanableBytes = cleanable.reduce((acc, p) => acc + p.buildDirSizeBytes, 0);

  const dirtyProjects = projects.filter((p) => p.git.hasUncommitted);
  const realDirtyCount = projects.filter((p) => p.git.realChangedCount > 0).length;
  const phantomOnlyRepos = projects.filter((p) => p.git.onlyPhantomChanges).length;
  const unpushedProjects = projects.filter((p) => p.git.hasUnpushed);
  const onlineGit = projects.filter((p) => p.git.mode === 'online').length;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
      {/* Total Projects */}
      <button
        onClick={() =>
          onUpdateFilters({
            category: null,
            gitFilter: 'all',
            onlyCleanable: false,
            platform: null,
            projectKind: null,
          })
        }
        className="text-left p-3.5 rounded-xl surface-card hover:border-sky-500/40 transition-all cursor-pointer group"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">Flutter Projects</span>
          <Layers className="w-4 h-4 text-sky-400" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono text-primary">{total}</span>
          <span className="text-xs text-muted">
            {appsCount} apps · {categories} folders
          </span>
        </div>
      </button>

      {/* Cleanable Cache */}
      <button
        onClick={() => onUpdateFilters({ onlyCleanable: !filters.onlyCleanable })}
        className={`text-left p-3.5 rounded-xl surface-card transition-all cursor-pointer ${
          filters.onlyCleanable
            ? 'border-sky-500/60 ring-1 ring-sky-500/30'
            : 'hover:border-sky-500/40'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">Build Cache</span>
          <HardDrive className="w-4 h-4 text-cyan-400" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono text-primary">
            {formatBytes(cleanableBytes)}
          </span>
          <span className="text-xs text-muted">{cleanable.length} with build/</span>
        </div>
      </button>

      {/* Uncommitted */}
      <button
        onClick={() =>
          onUpdateFilters({
            gitFilter: filters.gitFilter === 'real-dirty' ? 'all' : 'real-dirty',
          })
        }
        className={`text-left p-3.5 rounded-xl surface-card transition-all cursor-pointer ${
          filters.gitFilter === 'real-dirty'
            ? 'border-amber-500/60 ring-1 ring-amber-500/30'
            : 'hover:border-amber-500/40'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">Uncommitted</span>
          <FileWarning className="w-4 h-4 text-amber-400" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono text-primary">{realDirtyCount}</span>
          <span className="text-xs text-muted truncate">
            {phantomOnlyRepos > 0
              ? `real · ${phantomOnlyRepos} CRLF-only`
              : `${dirtyProjects.length} working trees`}
          </span>
        </div>
      </button>

      {/* Unpushed */}
      <button
        onClick={() =>
          onUpdateFilters({
            gitFilter: filters.gitFilter === 'unpushed' ? 'all' : 'unpushed',
          })
        }
        className={`text-left p-3.5 rounded-xl surface-card transition-all cursor-pointer ${
          filters.gitFilter === 'unpushed'
            ? 'border-violet-500/60 ring-1 ring-violet-500/30'
            : 'hover:border-violet-500/40'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">Unpushed</span>
          <UploadCloud className="w-4 h-4 text-violet-400" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono text-primary">
            {unpushedProjects.length}
          </span>
          <span className="text-xs text-muted">ahead of remote</span>
        </div>
      </button>

      {/* Online Repos */}
      <button
        onClick={() =>
          onUpdateFilters({
            gitFilter: filters.gitFilter === 'online' ? 'all' : 'online',
          })
        }
        className={`text-left p-3.5 rounded-xl surface-card transition-all cursor-pointer col-span-2 lg:col-span-1 ${
          filters.gitFilter === 'online'
            ? 'border-emerald-500/60 ring-1 ring-emerald-500/30'
            : 'hover:border-emerald-500/40'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-secondary">Git Connected</span>
          <FolderGit2 className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="mt-1.5 flex items-baseline gap-2">
          <span className="text-2xl font-bold font-mono text-primary">{onlineGit}</span>
          <span className="text-xs text-muted">online remotes</span>
        </div>
      </button>
    </div>
  );
}
