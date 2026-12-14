import { ChevronDown, ChevronRight, Folder, HardDrive, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { EditorOption, FlutterProject } from '../types';
import { formatBytes, getCategoryBadgeClass } from '../utils/format';
import { ProjectCard } from './ProjectCard';

interface GroupedViewProps {
  projects: FlutterProject[];
  availableEditors: EditorOption[];
  selectedIds: Set<string>;
  cleaningIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onInspect: (project: FlutterProject) => void;
  onClean: (project: FlutterProject) => void;
  onCleanGroup: (projects: FlutterProject[], label: string) => void;
  onOpenPath: (path: string, action: string) => void;
}

export function GroupedView({
  projects,
  availableEditors,
  selectedIds,
  cleaningIds,
  onToggleSelect,
  onInspect,
  onClean,
  onCleanGroup,
  onOpenPath,
}: GroupedViewProps) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const groups = useMemo(() => {
    const map = new Map<string, FlutterProject[]>();
    for (const p of projects) {
      const list = map.get(p.category) ?? [];
      list.push(p);
      map.set(p.category, list);
    }
    return Array.from(map.entries()).sort((a, b) => {
      if (a[0] === 'Root') return -1;
      if (b[0] === 'Root') return 1;
      return b[1].length - a[1].length || a[0].localeCompare(b[0]);
    });
  }, [projects]);

  return (
    <div className="space-y-4">
      {groups.map(([category, items]) => {
        const isCollapsed = collapsed[category] ?? false;
        const buildBytes = items.reduce((acc, p) => acc + p.buildDirSizeBytes, 0);
        const dirtyCount = items.filter((p) => p.git.hasUncommitted || p.git.hasUnpushed).length;

        return (
          <section key={category} className="rounded-xl surface-card overflow-hidden">
            <div
              onClick={() => setCollapsed((prev) => ({ ...prev, [category]: !isCollapsed }))}
              className="px-4 py-3 bg-[var(--bg-elevated)]/70 border-b border-subtle flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none"
            >
              <div className="flex items-center gap-2.5">
                {isCollapsed ? (
                  <ChevronRight className="w-4 h-4 text-muted" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-muted" />
                )}
                <Folder className="w-4 h-4 text-amber-400" />
                <span
                  className={`text-xs font-semibold px-2.5 py-0.5 rounded-md border ${getCategoryBadgeClass(
                    category
                  )}`}
                >
                  {category}
                </span>
                <span className="text-xs font-mono text-muted">{items.length} projects</span>
                {dirtyCount > 0 && (
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-400">
                    {dirtyCount} attention
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                {buildBytes > 0 && (
                  <span className="inline-flex items-center gap-1 text-xs font-mono text-cyan-400 px-2 py-0.5 rounded bg-cyan-500/10">
                    <HardDrive className="w-3 h-3" />
                    {formatBytes(buildBytes)}
                  </span>
                )}
                <button
                  onClick={() => onCleanGroup(items, category)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-400 text-xs font-medium transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Clean {category}
                </button>
              </div>
            </div>

            {!isCollapsed && (
              <div className="p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {items.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    availableEditors={availableEditors}
                    selected={selectedIds.has(project.id)}
                    cleaning={cleaningIds.has(project.id)}
                    onToggleSelect={onToggleSelect}
                    onInspect={onInspect}
                    onClean={onClean}
                    onOpenPath={onOpenPath}
                  />
                ))}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
