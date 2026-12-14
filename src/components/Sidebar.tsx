import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderRoot,
  GitBranch,
  HardDrive,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { FilterState, FlutterProject, GitFilter, PlatformKey, ProjectKind } from '../types';
import { formatBytes, PLATFORM_LABELS } from '../utils/format';
import { PlatformIcon } from './Icons';

interface SidebarProps {
  projects: FlutterProject[];
  filters: FilterState;
  onUpdateFilters: (patch: Partial<FilterState>) => void;
  onResetFilters: () => void;
  onCleanCategory: (category: string) => void;
}

interface CategoryNode {
  name: string;
  fullPath: string;
  count: number;
  buildBytes: number;
  children: CategoryNode[];
}

export function Sidebar({
  projects,
  filters,
  onUpdateFilters,
  onResetFilters,
  onCleanCategory,
}: SidebarProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const categoryTree = useMemo(() => {
    const rootProjectsCount = projects.filter((p) => p.category === 'Root').length;
    const rootBuildBytes = projects
      .filter((p) => p.category === 'Root')
      .reduce((a, b) => a + b.buildDirSizeBytes, 0);

    const topMap = new Map<string, CategoryNode>();

    for (const p of projects) {
      if (p.categoryParts.length === 0) continue;
      let currentMap = topMap;
      let runningPath = '';
      for (let i = 0; i < p.categoryParts.length; i++) {
        const part = p.categoryParts[i];
        runningPath = runningPath ? `${runningPath} / ${part}` : part;
        let node = currentMap.get(part);
        if (!node) {
          node = {
            name: part,
            fullPath: runningPath,
            count: 0,
            buildBytes: 0,
            children: [],
          };
          currentMap.set(part, node);
        }
        node.count++;
        node.buildBytes += p.buildDirSizeBytes;
        if (i < p.categoryParts.length - 1) {
          const nextPart = p.categoryParts[i + 1];
          const nextPath = `${runningPath} / ${nextPart}`;
          let childNode = node.children.find((c) => c.name === nextPart);
          if (!childNode) {
            childNode = {
              name: nextPart,
              fullPath: nextPath,
              count: 0,
              buildBytes: 0,
              children: [],
            };
            node.children.push(childNode);
          }
          currentMap = new Map(node.children.map((c) => [c.name, c]));
        }
      }
    }

    const sortNodes = (nodes: CategoryNode[]): CategoryNode[] =>
      nodes
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
        .map((n) => ({ ...n, children: sortNodes(n.children) }));

    return {
      rootProjectsCount,
      rootBuildBytes,
      nodes: sortNodes(Array.from(topMap.values())),
    };
  }, [projects]);

  const gitCounts = useMemo(() => {
    return {
      all: projects.length,
      attention: projects.filter((p) => p.git.realChangedCount > 0 || p.git.hasUnpushed).length,
      'real-dirty': projects.filter((p) => p.git.realChangedCount > 0).length,
      phantom: projects.filter((p) => p.git.phantomOnlyCount > 0).length,
      uncommitted: projects.filter((p) => p.git.hasUncommitted).length,
      unpushed: projects.filter((p) => p.git.hasUnpushed).length,
      online: projects.filter((p) => p.git.mode === 'online').length,
      github: projects.filter((p) => p.git.primaryProvider === 'github').length,
      gitlab: projects.filter((p) => p.git.primaryProvider === 'gitlab').length,
      local: projects.filter((p) => p.git.mode === 'local').length,
      none: projects.filter((p) => !p.git.enabled).length,
    };
  }, [projects]);

  const platformCounts = useMemo(() => {
    const keys: PlatformKey[] = ['android', 'ios', 'web', 'macos', 'windows', 'linux'];
    return keys
      .map((k) => ({
        key: k,
        count: projects.filter((p) => p.platforms.some((pl) => pl.platform === k)).length,
      }))
      .filter((x) => x.count > 0);
  }, [projects]);

  const kindCounts = useMemo(() => {
    const kinds: ProjectKind[] = ['app', 'package', 'plugin', 'module'];
    return kinds
      .map((k) => ({
        key: k,
        count: projects.filter((p) => p.projectKind === k).length,
      }))
      .filter((x) => x.count > 0);
  }, [projects]);

  const hasActiveFilter =
    filters.category !== null ||
    filters.gitFilter !== 'all' ||
    filters.platform !== null ||
    filters.projectKind !== null ||
    filters.onlyCleanable;

  const renderCategoryNode = (node: CategoryNode, depth = 0) => {
    const isSelected = filters.category === node.fullPath;
    const isExpanded = expanded[node.fullPath] ?? false;
    const hasChildren = node.children.length > 0;

    return (
      <div key={node.fullPath}>
        <div
          className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
            isSelected
              ? 'bg-sky-500/15 text-sky-400 font-medium'
              : 'text-secondary surface-hover hover:text-primary'
          }`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() =>
            onUpdateFilters({
              category: isSelected ? null : node.fullPath,
            })
          }
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {hasChildren ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((prev) => ({ ...prev, [node.fullPath]: !isExpanded }));
                }}
                className="p-0.5 rounded hover:bg-white/10 text-muted cursor-pointer"
              >
                {isExpanded ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronRight className="w-3 h-3" />
                )}
              </button>
            ) : (
              <span className="w-4 shrink-0" />
            )}
            <Folder className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-sky-400' : 'text-amber-400/80'}`} />
            <span className="truncate">{node.name}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {node.buildBytes > 0 && (
              <button
                title={`Flutter clean "${node.fullPath}" (${formatBytes(node.buildBytes)})`}
                onClick={(e) => {
                  e.stopPropagation();
                  onCleanCategory(node.fullPath);
                }}
                className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-sky-500/20 text-sky-400 transition-opacity cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/5 text-muted">
              {node.count}
            </span>
          </div>
        </div>
        {hasChildren && isExpanded && (
          <div className="mt-0.5 space-y-0.5">
            {node.children.map((c) => renderCategoryNode(c, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  const gitItems: { id: GitFilter; label: string; count: number; dot?: string }[] = [
    { id: 'all', label: 'All Projects', count: gitCounts.all },
    { id: 'attention', label: 'Real Attention', count: gitCounts.attention, dot: 'bg-amber-400' },
    { id: 'real-dirty', label: 'Real Uncommitted', count: gitCounts['real-dirty'], dot: 'bg-amber-400' },
    { id: 'phantom', label: 'CRLF / Mode Noise', count: gitCounts.phantom, dot: 'bg-teal-400' },
    { id: 'unpushed', label: 'Unpushed Commits', count: gitCounts.unpushed, dot: 'bg-violet-400' },
    { id: 'github', label: 'GitHub', count: gitCounts.github, dot: 'bg-emerald-400' },
    { id: 'gitlab', label: 'GitLab', count: gitCounts.gitlab, dot: 'bg-orange-400' },
    { id: 'local', label: 'Local Git Only', count: gitCounts.local, dot: 'bg-sky-400' },
    { id: 'none', label: 'No Git', count: gitCounts.none, dot: 'bg-slate-500' },
  ];

  return (
    <aside className="w-full lg:w-64 xl:w-72 shrink-0 space-y-4">
      {hasActiveFilter && (
        <button
          onClick={onResetFilters}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-sky-500/30 bg-sky-500/10 text-sky-400 hover:bg-sky-500/20 text-xs font-medium transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Active Filters
        </button>
      )}

      {/* Folder Categories */}
      <div className="p-3 rounded-xl surface-card">
        <div className="flex items-center justify-between px-1 mb-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Folder Categories
          </span>
          <span className="text-[11px] font-mono text-muted">
            {categoryTree.nodes.length + (categoryTree.rootProjectsCount > 0 ? 1 : 0)}
          </span>
        </div>

        <div className="space-y-0.5 max-h-[300px] overflow-y-auto pr-1">
          <button
            onClick={() => onUpdateFilters({ category: null })}
            className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              filters.category === null
                ? 'bg-sky-500/15 text-sky-400 font-medium'
                : 'text-secondary surface-hover hover:text-primary'
            }`}
          >
            <span className="flex items-center gap-2">
              <FolderRoot className="w-3.5 h-3.5 text-sky-400" />
              All Folders
            </span>
            <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/5 text-muted">
              {projects.length}
            </span>
          </button>

          {categoryTree.rootProjectsCount > 0 && (
            <div
              onClick={() =>
                onUpdateFilters({
                  category: filters.category === 'Root' ? null : 'Root',
                })
              }
              className={`group flex items-center justify-between px-2 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                filters.category === 'Root'
                  ? 'bg-sky-500/15 text-sky-400 font-medium'
                  : 'text-secondary surface-hover hover:text-primary'
              }`}
            >
              <span className="flex items-center gap-2 pl-4">
                <Folder className="w-3.5 h-3.5 text-slate-400" />
                Root (Direct)
              </span>
              <div className="flex items-center gap-1">
                {categoryTree.rootBuildBytes > 0 && (
                  <button
                    title={`Flutter clean "Root" (${formatBytes(categoryTree.rootBuildBytes)})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onCleanCategory('Root');
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-sky-500/20 text-sky-400 transition-opacity cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/5 text-muted">
                  {categoryTree.rootProjectsCount}
                </span>
              </div>
            </div>
          )}

          {categoryTree.nodes.map((node) => renderCategoryNode(node, 0))}
        </div>
      </div>

      {/* Git Status Filter */}
      <div className="p-3 rounded-xl surface-card">
        <div className="flex items-center gap-1.5 px-1 mb-2">
          <GitBranch className="w-3.5 h-3.5 text-muted" />
          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
            Git &amp; Repository
          </span>
        </div>
        <div className="space-y-0.5">
          {gitItems
            .filter((item) => item.id === 'all' || item.count > 0)
            .map((item) => {
              const active = filters.gitFilter === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onUpdateFilters({ gitFilter: active ? 'all' : item.id })}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-sky-400 font-medium'
                      : 'text-secondary surface-hover hover:text-primary'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {item.dot && <span className={`w-1.5 h-1.5 rounded-full ${item.dot}`} />}
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] text-muted">{item.count}</span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Platforms & Kind */}
      <div className="p-3 rounded-xl surface-card space-y-3">
        <div>
          <div className="px-1 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
            Platforms
          </div>
          <div className="flex flex-wrap gap-1.5">
            {platformCounts.map(({ key, count }) => {
              const active = filters.platform === key;
              return (
                <button
                  key={key}
                  onClick={() => onUpdateFilters({ platform: active ? null : key })}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs border transition-colors cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 border-sky-500/40 text-sky-400 font-medium'
                      : 'surface-elevated text-secondary hover:text-primary'
                  }`}
                >
                  <PlatformIcon platform={key} className="w-3.5 h-3.5" />
                  <span>{PLATFORM_LABELS[key]}</span>
                  <span className="font-mono text-[10px] text-muted">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {kindCounts.length > 1 && (
          <div className="pt-2 border-t border-subtle">
            <div className="px-1 mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              Project Type
            </div>
            <div className="flex flex-wrap gap-1.5">
              {kindCounts.map(({ key, count }) => {
                const active = filters.projectKind === key;
                return (
                  <button
                    key={key}
                    onClick={() => onUpdateFilters({ projectKind: active ? null : key })}
                    className={`px-2.5 py-1 rounded-lg text-xs border capitalize transition-colors cursor-pointer ${
                      active
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-400 font-medium'
                        : 'surface-elevated text-secondary hover:text-primary'
                    }`}
                  >
                    {key} <span className="font-mono text-[10px] text-muted ml-0.5">{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-subtle">
          <button
            onClick={() => onUpdateFilters({ onlyCleanable: !filters.onlyCleanable })}
            className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border transition-colors cursor-pointer ${
              filters.onlyCleanable
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-400 font-medium'
                : 'surface-elevated text-secondary hover:text-primary'
            }`}
          >
            <span className="flex items-center gap-2">
              <HardDrive className="w-3.5 h-3.5" />
              Only with build/ cache
            </span>
            <span className="font-mono text-[11px]">
              {projects.filter((p) => p.hasBuildDir).length}
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
}
