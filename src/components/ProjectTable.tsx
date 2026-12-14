import {
  AlertCircle,
  ArrowUpDown,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  FolderOpen,
  Loader2,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import type { EditorOption, FlutterProject, SortDir, SortKey } from '../types';
import {
  formatBytes,
  getCategoryBadgeClass,
  getPrimaryAppName,
  getResolvedFlutterDisplay,
  PLATFORM_LABELS,
} from '../utils/format';
import { PlatformIcon, ProviderIcon } from './Icons';
import { OpenWithMenu } from './OpenWithMenu';

interface ProjectTableProps {
  projects: FlutterProject[];
  availableEditors: EditorOption[];
  selectedIds: Set<string>;
  cleaningIds: Set<string>;
  sortKey: SortKey;
  sortDir: SortDir;
  onSort: (key: SortKey) => void;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  onInspect: (project: FlutterProject) => void;
  onClean: (project: FlutterProject) => void;
  onOpenPath: (path: string, action: string) => void;
}

export function ProjectTable({
  projects,
  availableEditors,
  selectedIds,
  cleaningIds,
  sortKey,
  onSort,
  onToggleSelect,
  onToggleSelectAll,
  onInspect,
  onClean,
  onOpenPath,
}: ProjectTableProps) {
  const allSelected = projects.length > 0 && projects.every((p) => selectedIds.has(p.id));

  const SortHeader = ({ label, k }: { label: string; k: SortKey }) => (
    <button
      onClick={() => onSort(k)}
      className={`inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider cursor-pointer ${
        sortKey === k ? 'text-sky-400' : 'text-muted hover:text-primary'
      }`}
    >
      {label}
      <ArrowUpDown className="w-3 h-3" />
    </button>
  );

  return (
    <div className="rounded-xl surface-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-subtle bg-[var(--bg-elevated)]/70">
              <th className="py-3 px-3 w-10">
                <button
                  onClick={onToggleSelectAll}
                  className="text-muted hover:text-sky-400 cursor-pointer"
                  title="Select all visible"
                >
                  {allSelected ? (
                    <CheckSquare className="w-4 h-4 text-sky-400" />
                  ) : (
                    <Square className="w-4 h-4" />
                  )}
                </button>
              </th>
              <th className="py-3 px-3">
                <SortHeader label="Project & Category" k="name" />
              </th>
              <th className="py-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Platform App Names
              </th>
              <th className="py-3 px-3">
                <SortHeader label="Version" k="version" />
              </th>
              <th className="py-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Flutter / Dart / Gradle
              </th>
              <th className="py-3 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted">
                Git &amp; Remote
              </th>
              <th className="py-3 px-3">
                <SortHeader label="Status" k="dirty" />
              </th>
              <th className="py-3 px-3 text-right">
                <SortHeader label="Build/" k="buildSize" />
              </th>
              <th className="py-3 px-3 text-right text-[11px] font-semibold uppercase tracking-wider text-muted">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {projects.map((p) => {
              const selected = selectedIds.has(p.id);
              const cleaning = cleaningIds.has(p.id);
              const flutterDisplay = getResolvedFlutterDisplay(p);
              const primaryRemote =
                p.git.remotes.find((r) => r.name === 'origin') ?? p.git.remotes[0] ?? null;

              return (
                <tr
                  key={p.id}
                  onClick={() => onInspect(p)}
                  className={`surface-hover transition-colors cursor-pointer ${
                    selected ? 'bg-sky-500/5' : ''
                  }`}
                >
                  <td
                    className="py-2.5 px-3"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(p.id);
                    }}
                  >
                    {selected ? (
                      <CheckSquare className="w-4 h-4 text-sky-400" />
                    ) : (
                      <Square className="w-4 h-4 text-muted" />
                    )}
                  </td>

                  <td className="py-2.5 px-3 min-w-[210px]">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-primary">{p.folderName}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border ${getCategoryBadgeClass(
                          p.category
                        )}`}
                      >
                        {p.category}
                      </span>
                    </div>
                    <div className="text-xs text-muted mt-0.5 truncate max-w-[230px]">
                      {getPrimaryAppName(p)}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 min-w-[210px]">
                    <div className="flex flex-wrap gap-1">
                      {p.platforms.map((pl) => (
                        <span
                          key={pl.platform}
                          title={`${PLATFORM_LABELS[pl.platform]}: ${pl.appName ?? p.packageName}`}
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded surface-elevated text-[11px]"
                        >
                          <PlatformIcon platform={pl.platform} className="w-3 h-3" />
                          <span className="text-primary truncate max-w-[95px]">
                            {pl.appName ?? p.packageName}
                          </span>
                        </span>
                      ))}
                      {p.platforms.length === 0 && (
                        <span className="text-[11px] text-muted italic">Package / No UI target</span>
                      )}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {p.versions.appVersion ? (
                      <span className="font-mono text-xs px-2 py-0.5 rounded surface-elevated text-primary">
                        {p.versions.versionName ?? p.versions.appVersion}
                        {p.versions.versionCode && (
                          <span className="text-sky-400">+{p.versions.versionCode}</span>
                        )}
                      </span>
                    ) : (
                      <span className="text-xs text-muted">—</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 min-w-[220px]">
                    <div className="flex flex-wrap gap-1 font-mono text-[11px]">
                      {p.versions.dartConstraint && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400">
                          D:{p.versions.dartConstraint}
                        </span>
                      )}
                      {flutterDisplay && (
                        <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-400">
                          F:{flutterDisplay}
                        </span>
                      )}
                      {p.versions.gradleVersion && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400">
                          G:{p.versions.gradleVersion}
                        </span>
                      )}
                      {p.versions.agpVersion && (
                        <span className="px-1.5 py-0.5 rounded surface-elevated text-secondary">
                          AGP:{p.versions.agpVersion}
                        </span>
                      )}
                    </div>
                  </td>

                  <td className="py-2.5 px-3 min-w-[160px]">
                    {p.git.enabled ? (
                      <div className="flex items-center gap-1.5 text-xs">
                        <ProviderIcon
                          provider={p.git.primaryProvider}
                          className="w-3.5 h-3.5 text-secondary shrink-0"
                        />
                        {primaryRemote?.webUrl ? (
                          <a
                            href={primaryRemote.webUrl}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline capitalize"
                          >
                            {p.git.primaryProvider ?? 'Online'}
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-secondary">Local</span>
                        )}
                        {p.git.branch && (
                          <span className="font-mono text-[11px] text-muted truncate max-w-[85px]">
                            ({p.git.branch})
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-muted">None</span>
                    )}
                  </td>

                  <td className="py-2.5 px-3 whitespace-nowrap">
                    {!p.git.enabled ? (
                      <span className="text-[11px] text-muted">—</span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {p.git.realChangedCount > 0 && (
                          <span
                            title={`${p.git.realChangedCount} real uncommitted file(s)`}
                            className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400"
                          >
                            <AlertCircle className="w-3 h-3" />
                            {p.git.realChangedCount}
                          </span>
                        )}
                        {p.git.phantomOnlyCount > 0 && (
                          <span
                            title={`${p.git.crlfOnlyCount} CRLF-only, ${p.git.modeOnlyCount} mode-only`}
                            className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300"
                          >
                            CRLF {p.git.phantomOnlyCount}
                          </span>
                        )}
                        {p.git.hasUnpushed && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400">
                            <UploadCloud className="w-3 h-3" />↑{p.git.aheadCount}
                          </span>
                        )}
                        {!p.git.hasUncommitted && !p.git.hasUnpushed && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Clean
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="py-2.5 px-3 text-right font-mono text-xs whitespace-nowrap">
                    {p.hasBuildDir ? (
                      <span className="text-cyan-400">{formatBytes(p.buildDirSizeBytes)}</span>
                    ) : (
                      <span className="text-muted">—</span>
                    )}
                  </td>

                  <td
                    className="py-2.5 px-3 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => onOpenPath(p.path, 'folder')}
                        title="Open folder"
                        className="p-1.5 rounded-lg surface-elevated hover:border-strong text-secondary hover:text-primary cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                      </button>
                      <OpenWithMenu
                        projectPath={p.path}
                        availableEditors={availableEditors}
                        onOpen={onOpenPath}
                        compact
                      />
                      <button
                        onClick={() => onClean(p)}
                        disabled={cleaning}
                        title="Run flutter clean"
                        className="p-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/25 disabled:opacity-50 cursor-pointer"
                      >
                        {cleaning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
