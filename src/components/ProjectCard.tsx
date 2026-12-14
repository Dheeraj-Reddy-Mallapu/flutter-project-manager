import {
  CheckSquare,
  ExternalLink,
  FolderOpen,
  GitBranch,
  HardDrive,
  Loader2,
  Square,
  Trash2,
  UploadCloud,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { EditorOption, FlutterProject } from '../types';
import {
  formatBytes,
  getCategoryBadgeClass,
  getPrimaryAppName,
  getResolvedFlutterDisplay,
  PLATFORM_LABELS,
} from '../utils/format';
import { PlatformIcon, ProviderIcon } from './Icons';
import { OpenWithMenu } from './OpenWithMenu';

interface ProjectCardProps {
  project: FlutterProject;
  availableEditors: EditorOption[];
  selected: boolean;
  cleaning: boolean;
  onToggleSelect: (id: string) => void;
  onInspect: (project: FlutterProject) => void;
  onClean: (project: FlutterProject) => void;
  onOpenPath: (path: string, action: string) => void;
}

export function ProjectCard({
  project,
  availableEditors,
  selected,
  cleaning,
  onToggleSelect,
  onInspect,
  onClean,
  onOpenPath,
}: ProjectCardProps) {
  const primaryAppName = getPrimaryAppName(project);
  const flutterDisplay = getResolvedFlutterDisplay(project);
  const primaryRemote =
    project.git.remotes.find((r) => r.name === 'origin') ?? project.git.remotes[0] ?? null;

  return (
    <div
      onClick={() => onInspect(project)}
      className={`group relative flex flex-col justify-between rounded-xl surface-card p-4 transition-all cursor-pointer hover:border-sky-500/40 hover:shadow-lg hover:shadow-black/20 ${
        selected ? 'border-sky-500 ring-1 ring-sky-500/40' : ''
      }`}
    >
      <div>
        {/* Top Metadata Row: Category, Kind, Build Size, Checkbox */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onToggleSelect(project.id);
              }}
              className="text-muted hover:text-sky-400 transition-colors cursor-pointer shrink-0"
              title="Select project for batch actions"
            >
              {selected ? (
                <CheckSquare className="w-4 h-4 text-sky-400" />
              ) : (
                <Square className="w-4 h-4 opacity-60 group-hover:opacity-100" />
              )}
            </button>
            <span
              className={`text-[11px] font-medium px-2 py-0.5 rounded-md border truncate max-w-[160px] ${getCategoryBadgeClass(
                project.category
              )}`}
              title={project.category}
            >
              {project.category}
            </span>
            <span className="text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded bg-white/5 text-muted font-medium">
              {project.projectKind}
            </span>
          </div>

          {project.hasBuildDir && (
            <span
              title="Reclaimable build/ directory size"
              className="flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shrink-0"
            >
              <HardDrive className="w-3 h-3" />
              {formatBytes(project.buildDirSizeBytes)}
            </span>
          )}
        </div>

        {/* Folder Name & Version */}
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-primary truncate group-hover:text-sky-400 transition-colors">
              {project.folderName}
            </h3>
            <div className="flex items-center gap-1.5 text-xs text-secondary mt-0.5 truncate">
              <span className="truncate font-medium text-primary/90">{primaryAppName}</span>
              {project.packageName !== project.folderName && (
                <span className="font-mono text-[11px] text-muted truncate">
                  ({project.packageName})
                </span>
              )}
            </div>
          </div>

          {project.versions.appVersion && (
            <div className="shrink-0 text-right">
              <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2 py-0.5 rounded-md surface-elevated text-primary">
                v{project.versions.versionName ?? project.versions.appVersion}
                {project.versions.versionCode && (
                  <span className="text-sky-400 text-[11px]">+{project.versions.versionCode}</span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Platform App Names */}
        {project.platforms.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {project.platforms.map((pl) => (
              <div
                key={pl.platform}
                title={`${PLATFORM_LABELS[pl.platform]}: ${pl.appName ?? 'Default'}${
                  pl.bundleId ? ` (${pl.bundleId})` : ''
                }`}
                className="flex items-center gap-1.5 px-2 py-1 rounded-md surface-elevated text-[11px] max-w-full"
              >
                <PlatformIcon platform={pl.platform} className="w-3.5 h-3.5 shrink-0" />
                <span className="text-muted shrink-0">{PLATFORM_LABELS[pl.platform]}:</span>
                <span className="text-primary font-medium truncate max-w-[115px]">
                  {pl.appName ?? project.packageName}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Useful Toolchain Versions */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          {project.versions.dartConstraint && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-sky-500/10 text-sky-400 border border-sky-500/20">
              Dart {project.versions.dartConstraint}
            </span>
          )}
          {flutterDisplay && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-blue-500/10 text-blue-400 border border-blue-500/20">
              Flutter {flutterDisplay}
            </span>
          )}
          {project.versions.gradleVersion && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              Gradle {project.versions.gradleVersion}
            </span>
          )}
          {project.versions.agpVersion && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded surface-elevated text-secondary">
              AGP {project.versions.agpVersion}
            </span>
          )}
          {project.versions.kotlinVersion && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded surface-elevated text-secondary">
              Kotlin {project.versions.kotlinVersion}
            </span>
          )}
          {project.versions.compileSdk && /^\d+$/.test(project.versions.compileSdk) && (
            <span className="font-mono text-[11px] px-2 py-0.5 rounded surface-elevated text-secondary">
              SDK {project.versions.compileSdk}
            </span>
          )}
          {project.dependenciesCount > 0 && (
            <span
              title={`${project.dependenciesCount} runtime · ${project.devDependenciesCount} dev dependencies`}
              className="font-mono text-[11px] px-2 py-0.5 rounded surface-elevated text-secondary"
            >
              {project.dependenciesCount} deps
            </span>
          )}
        </div>
      </div>

      {/* Git Status & Card Actions Footer */}
      <div className="mt-3.5 pt-3 border-t border-subtle space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          {project.git.enabled ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <ProviderIcon
                provider={project.git.primaryProvider}
                className="w-3.5 h-3.5 text-secondary shrink-0"
              />
              {primaryRemote?.webUrl ? (
                <a
                  href={primaryRemote.webUrl}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="flex items-center gap-1 text-sky-400 hover:underline truncate font-medium"
                  title={primaryRemote.webUrl}
                >
                  <span className="truncate capitalize">
                    {project.git.primaryProvider ?? 'Online'}
                  </span>
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <span className="text-secondary font-medium">
                  {project.git.mode === 'local' ? 'Local Git' : 'Git'}
                </span>
              )}
              {project.git.branch && (
                <span className="flex items-center gap-1 font-mono text-[11px] px-1.5 py-0.5 rounded surface-elevated text-muted truncate max-w-[100px]">
                  <GitBranch className="w-2.5 h-2.5 shrink-0" />
                  <span className="truncate">{project.git.branch}</span>
                </span>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-muted">Git not initialized</span>
          )}

          {/* Uncommitted / Phantom Noise / Unpushed / Clean Badges */}
          {project.git.enabled && (
            <div className="flex items-center gap-1.5 shrink-0">
              {project.git.realChangedCount > 0 && (
                <span
                  title={`${project.git.realChangedCount} real uncommitted file(s)`}
                  className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30"
                >
                  <AlertCircle className="w-3 h-3" />
                  {project.git.realChangedCount}
                </span>
              )}
              {project.git.phantomOnlyCount > 0 && (
                <span
                  title={`${project.git.crlfOnlyCount} CRLF-only, ${project.git.modeOnlyCount} mode-only (no real code edits)`}
                  className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30"
                >
                  CRLF {project.git.phantomOnlyCount}
                </span>
              )}
              {project.git.hasUnpushed && (
                <span
                  title={`${project.git.aheadCount} unpushed commit(s)`}
                  className="inline-flex items-center gap-1 text-[11px] font-mono px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 border border-violet-500/30"
                >
                  <UploadCloud className="w-3 h-3" />↑{project.git.aheadCount}
                </span>
              )}
              {!project.git.hasUncommitted && !project.git.hasUnpushed && (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Clean
                </span>
              )}
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              onClick={(e) => {
                e.stopPropagation();
                onOpenPath(project.path, 'folder');
              }}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg surface-elevated hover:border-strong text-[11px] text-secondary hover:text-primary transition-colors cursor-pointer"
              title="Open folder in file manager"
            >
              <FolderOpen className="w-3 h-3" />
              Folder
            </button>
            <OpenWithMenu
              projectPath={project.path}
              availableEditors={availableEditors}
              onOpen={onOpenPath}
              compact
            />
          </div>

          <button
            onClick={(e) => {
              e.stopPropagation();
              onClean(project);
            }}
            disabled={cleaning}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-400 text-[11px] font-medium transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cleaning ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Trash2 className="w-3 h-3" />
            )}
            {cleaning ? 'Cleaning...' : 'Flutter Clean'}
          </button>
        </div>
      </div>
    </div>
  );
}
