import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderOpen,
  GitBranch,
  GitCommit,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { CleanProjectResult, EditorOption, FlutterProject, SystemFlutterInfo } from '../types';
import {
  formatBytes,
  formatRelativeDate,
  getCategoryBadgeClass,
  PLATFORM_LABELS,
} from '../utils/format';
import { PlatformIcon, ProviderIcon } from './Icons';
import { OpenWithMenu } from './OpenWithMenu';

interface ProjectDrawerProps {
  project: FlutterProject | null;
  systemFlutter: SystemFlutterInfo | null;
  availableEditors: EditorOption[];
  cleaning: boolean;
  refreshing: boolean;
  discardingNoise: boolean;
  cleanResult: CleanProjectResult | null;
  onClose: () => void;
  onClean: (project: FlutterProject) => void;
  onRefresh: (project: FlutterProject) => void;
  onDiscardPhantom: (project: FlutterProject) => void;
  onSetFilemodeFalse: (project: FlutterProject) => void;
  onOpenPath: (path: string, action: string) => void;
}

export function ProjectDrawer({
  project,
  systemFlutter,
  availableEditors,
  cleaning,
  refreshing,
  discardingNoise,
  cleanResult,
  onClose,
  onClean,
  onRefresh,
  onDiscardPhantom,
  onSetFilemodeFalse,
  onOpenPath,
}: ProjectDrawerProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!project) return null;

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const versionRows: { label: string; value: string | null; mono?: boolean }[] = [
    { label: 'App Version', value: project.versions.appVersion, mono: true },
    { label: 'Version Name', value: project.versions.versionName, mono: true },
    { label: 'Version Code (Build #)', value: project.versions.versionCode, mono: true },
    { label: 'Dart SDK (pubspec)', value: project.versions.dartConstraint, mono: true },
    { label: 'Dart SDK (pubspec.lock)', value: project.versions.dartLockConstraint, mono: true },
    { label: 'Flutter (FVM)', value: project.versions.fvmFlutterVersion, mono: true },
    { label: 'Flutter (pubspec)', value: project.versions.flutterConstraint, mono: true },
    { label: 'Flutter (pubspec.lock)', value: project.versions.flutterLockConstraint, mono: true },
    {
      label: 'Metadata Channel / Rev',
      value: project.versions.metadataFlutterChannel
        ? `${project.versions.metadataFlutterChannel} (${
            project.versions.metadataFlutterRevision?.slice(0, 8) ?? '—'
          })`
        : null,
      mono: true,
    },
    {
      label: '.dart_tool Generator',
      value: project.versions.dartToolGeneratorVersion,
      mono: true,
    },
    {
      label: 'System Flutter SDK',
      value: systemFlutter?.flutterVersion
        ? `${systemFlutter.flutterVersion} (Dart ${systemFlutter.dartVersion ?? '—'})`
        : null,
      mono: true,
    },
    { label: 'Gradle Wrapper', value: project.versions.gradleVersion, mono: true },
    { label: 'Android Gradle Plugin', value: project.versions.agpVersion, mono: true },
    { label: 'Kotlin', value: project.versions.kotlinVersion, mono: true },
    { label: 'Java / JVM Target', value: project.versions.javaVersion, mono: true },
    { label: 'Android compileSdk', value: project.versions.compileSdk, mono: true },
    { label: 'Android minSdk', value: project.versions.minSdk, mono: true },
    { label: 'Android targetSdk', value: project.versions.targetSdk, mono: true },
    { label: 'Android NDK', value: project.versions.ndkVersion, mono: true },
    { label: 'iOS Deployment Target', value: project.versions.iosDeploymentTarget, mono: true },
    { label: 'macOS Deployment Target', value: project.versions.macosDeploymentTarget, mono: true },
    {
      label: 'Dependencies',
      value: `${project.dependenciesCount} runtime · ${project.devDependenciesCount} dev`,
      mono: true,
    },
  ].filter((r) => r.value !== null);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-full bg-[var(--bg-surface)] border-l border-subtle shadow-2xl flex flex-col animate-slide-in-right"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-subtle flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${getCategoryBadgeClass(
                  project.category
                )}`}
              >
                {project.category}
              </span>
              <span className="text-[11px] uppercase tracking-wide px-2 py-0.5 rounded bg-white/5 text-muted">
                {project.projectKind}
              </span>
              {project.hasBuildDir && (
                <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-400">
                  <HardDrive className="w-3 h-3" />
                  build/ {formatBytes(project.buildDirSizeBytes)}
                </span>
              )}
            </div>
            <h2 className="text-xl font-bold text-primary truncate">{project.folderName}</h2>
            <div className="flex items-center gap-2 mt-1">
              <code className="text-xs text-muted truncate">{project.path}</code>
              <button
                onClick={() => copyText('path', project.path)}
                className="text-muted hover:text-primary p-1 rounded cursor-pointer shrink-0"
                title="Copy project path"
              >
                {copiedKey === 'path' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            {project.description && (
              <p className="text-xs text-secondary mt-1.5">{project.description}</p>
            )}
          </div>

          <button
            onClick={onClose}
            aria-label="Close inspector"
            className="p-2 rounded-lg surface-elevated text-secondary hover:text-primary cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Action Toolbar */}
        <div className="px-6 py-2.5 border-b border-subtle bg-[var(--bg-elevated)]/60 flex flex-wrap items-center gap-2">
          <button
            onClick={() => onClean(project)}
            disabled={cleaning}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {cleaning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
            {cleaning ? 'Cleaning...' : 'Run Flutter Clean'}
          </button>
          <button
            onClick={() => onOpenPath(project.path, 'folder')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-card hover:border-strong text-xs text-secondary hover:text-primary cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Open Folder
          </button>
          <OpenWithMenu
            projectPath={project.path}
            availableEditors={availableEditors}
            onOpen={onOpenPath}
          />
          <button
            onClick={() => onRefresh(project)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-card hover:border-strong text-xs text-secondary hover:text-primary ml-auto cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Clean Result Log */}
          {cleanResult && (
            <section className="p-3.5 rounded-xl border border-sky-500/30 bg-sky-500/5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className={cleanResult.success ? 'text-emerald-400' : 'text-rose-400'}>
                  {cleanResult.success ? 'Flutter Clean Succeeded' : 'Flutter Clean Failed'}
                </span>
                <span className="font-mono text-muted">
                  Freed {formatBytes(cleanResult.freedBytes)} · {(cleanResult.durationMs / 1000).toFixed(1)}s
                </span>
              </div>
              <pre className="text-[11px] font-mono text-secondary whitespace-pre-wrap max-h-40 overflow-y-auto bg-black/25 p-2.5 rounded-lg">
                {cleanResult.output}
              </pre>
            </section>
          )}

          {/* Platform App Names */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
              Platform App Names &amp; Identifiers
            </h3>
            {project.platforms.length > 0 ? (
              <div className="rounded-xl surface-elevated overflow-hidden divide-y divide-[var(--border-subtle)]">
                {project.platforms.map((pl) => (
                  <div key={pl.platform} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg surface-card flex items-center justify-center shrink-0">
                        <PlatformIcon platform={pl.platform} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-muted">
                            {PLATFORM_LABELS[pl.platform]}
                          </span>
                          <span className="text-sm font-semibold text-primary">
                            {pl.appName ?? 'Not configured'}
                          </span>
                        </div>
                        {pl.bundleId && (
                          <div className="text-xs font-mono text-secondary break-all">
                            {pl.bundleId}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 justify-end">
                      {Object.entries(pl.details).map(([k, v]) => (
                        <span
                          key={k}
                          className="text-[11px] font-mono px-2 py-0.5 rounded surface-card text-secondary"
                        >
                          {k}: {v}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl surface-elevated text-xs text-muted">
                Pure Flutter/Dart package — no platform runner folders detected.
              </div>
            )}
          </section>

          {/* Versions & Toolchain */}
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted mb-3">
              Versions &amp; Toolchain
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {versionRows.map((row) => (
                <div
                  key={row.label}
                  className="px-3.5 py-2.5 rounded-xl surface-elevated flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-secondary">{row.label}</span>
                  <span
                    className={`text-xs font-semibold text-primary text-right truncate max-w-[180px] ${
                      row.mono ? 'font-mono' : ''
                    }`}
                    title={row.value ?? ''}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
            {project.versions.localPropertiesFlutterSdk && (
              <div className="mt-2 px-3.5 py-2 rounded-xl surface-elevated flex items-center justify-between gap-2 text-xs">
                <span className="text-secondary shrink-0">local.properties SDK</span>
                <code className="text-[11px] text-muted truncate">
                  {project.versions.localPropertiesFlutterSdk}
                </code>
              </div>
            )}
          </section>

          {/* Git & Repository Health */}
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Git Repository &amp; Working Tree
              </h3>
              {project.git.enabled && (
                <span className="text-[11px] font-mono px-2 py-0.5 rounded surface-elevated text-secondary">
                  {project.git.ownership === 'parent' ? 'Parent Monorepo' : 'Own Repo'} ·{' '}
                  {project.git.mode === 'online' ? 'Online' : 'Local Only'}
                </span>
              )}
            </div>

            {!project.git.enabled ? (
              <div className="p-4 rounded-xl surface-elevated text-xs text-muted">
                Git is not initialized in this project directory.
              </div>
            ) : (
              <div className="space-y-3">
                {/* Branch & Last Commit */}
                <div className="p-4 rounded-xl surface-elevated space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ProviderIcon
                        provider={project.git.primaryProvider}
                        className="w-4 h-4 text-primary"
                      />
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold px-2 py-0.5 rounded bg-sky-500/15 text-sky-400">
                        <GitBranch className="w-3 h-3" />
                        {project.git.branch ?? 'detached'}
                      </span>
                      {project.git.upstream && (
                        <span className="text-xs font-mono text-muted">
                          → {project.git.upstream}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono">
                      {project.git.aheadCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-violet-500/15 text-violet-400">
                          ↑{project.git.aheadCount} ahead
                        </span>
                      )}
                      {project.git.behindCount > 0 && (
                        <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-400">
                          ↓{project.git.behindCount} behind
                        </span>
                      )}
                      {!project.git.hasUncommitted && !project.git.hasUnpushed && (
                        <span className="inline-flex items-center gap-1 text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Clean &amp; Synced
                        </span>
                      )}
                    </div>
                  </div>

                  {project.git.lastCommit && (
                    <div className="pt-2 border-t border-subtle flex items-start gap-2 text-xs">
                      <GitCommit className="w-3.5 h-3.5 text-muted mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <span className="font-mono text-sky-400 mr-2">
                          {project.git.lastCommit.hash}
                        </span>
                        <span className="text-primary">{project.git.lastCommit.subject}</span>
                        <div className="text-[11px] text-muted mt-0.5">
                          {project.git.lastCommit.author} ·{' '}
                          {project.git.lastCommit.relativeDate ||
                            formatRelativeDate(project.git.lastCommit.isoDate)}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Remotes */}
                {project.git.remotes.length > 0 && (
                  <div className="p-3.5 rounded-xl surface-elevated space-y-2">
                    <div className="text-[11px] font-semibold text-muted uppercase">Remotes</div>
                    {project.git.remotes.map((r) => (
                      <div
                        key={r.name}
                        className="flex items-center justify-between gap-2 text-xs py-1"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <ProviderIcon provider={r.provider} className="w-3.5 h-3.5 shrink-0" />
                          <span className="font-mono font-semibold text-primary">{r.name}</span>
                          <code className="text-[11px] text-muted truncate">{r.fetchUrl}</code>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => copyText(`remote-${r.name}`, r.fetchUrl)}
                            className="p-1 rounded hover:bg-white/10 text-muted hover:text-primary cursor-pointer"
                            title="Copy remote URL"
                          >
                            {copiedKey === `remote-${r.name}` ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          {r.webUrl && (
                            <a
                              href={r.webUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-sky-500/15 text-sky-400 hover:bg-sky-500/25 text-[11px] font-medium"
                            >
                              Open <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Unpushed Commits */}
                {project.git.unpushedCommits.length > 0 && (
                  <div className="p-3.5 rounded-xl border border-violet-500/30 bg-violet-500/5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-400">
                      <UploadCloud className="w-3.5 h-3.5" />
                      Unpushed Commits ({project.git.unpushedCommits.length})
                    </div>
                    <div className="space-y-1 max-h-44 overflow-y-auto">
                      {project.git.unpushedCommits.map((c) => (
                        <div key={c.hash} className="text-xs flex items-center justify-between gap-2">
                          <div className="truncate">
                            <span className="font-mono text-violet-400 mr-2">{c.hash}</span>
                            <span className="text-primary">{c.subject}</span>
                          </div>
                          <span className="text-[11px] text-muted shrink-0">{c.date}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Line-Ending / Filemode Noise (Safe to Discard) */}
                {project.git.changedFiles.some((f) => f.changeKind !== 'real') && (
                  <div className="p-3.5 rounded-xl border border-teal-500/30 bg-teal-500/5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-300">
                        <ShieldCheck className="w-4 h-4" />
                        Line-Ending / Filemode Noise ({project.git.phantomOnlyCount})
                      </div>
                      <div className="flex items-center gap-1.5">
                        {project.git.modeOnlyCount > 0 && (
                          <button
                            onClick={() => onSetFilemodeFalse(project)}
                            disabled={discardingNoise}
                            className="px-2 py-1 rounded-md surface-card hover:border-strong text-[11px] font-mono text-secondary hover:text-primary cursor-pointer disabled:opacity-50"
                            title="Run git config core.filemode false in this repo so Windows/NTFS permission bits stop showing as modified"
                          >
                            core.filemode=false
                          </button>
                        )}
                        <button
                          onClick={() => onDiscardPhantom(project)}
                          disabled={discardingNoise}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                        >
                          {discardingNoise ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          Discard Verified Noise ({project.git.phantomOnlyCount})
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] text-secondary">
                      Verified byte-for-byte identical to <code className="text-teal-300">HEAD</code>{' '}
                      after normalizing CRLF/LF line endings and permissions. Re-verified right before
                      checkout — real edits are never touched.
                    </p>

                    <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
                      {project.git.changedFiles
                        .filter((f) => f.changeKind !== 'real')
                        .map((f, i) => (
                          <div
                            key={`phantom-${f.path}-${i}`}
                            className="flex items-center justify-between gap-2 text-xs py-0.5"
                          >
                            <code className="text-[11px] text-primary truncate">{f.path}</code>
                            <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 shrink-0">
                              {f.changeKind === 'crlf-only' ? 'CRLF only' : 'Mode only'}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Real Uncommitted Files */}
                {project.git.changedFiles.some((f) => f.changeKind === 'real') && (
                  <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold text-amber-400">
                      <span className="flex items-center gap-1.5">
                        <AlertCircle className="w-3.5 h-3.5" />
                        Real Uncommitted Changes ({project.git.realChangedCount})
                      </span>
                      <span className="font-mono text-[11px]">
                        {project.git.stagedCount} staged · {project.git.untrackedCount} untracked
                      </span>
                    </div>
                    <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
                      {project.git.changedFiles
                        .filter((f) => f.changeKind === 'real')
                        .map((f, i) => (
                          <div
                            key={`real-${f.path}-${i}`}
                            className="flex items-center justify-between gap-2 text-xs py-0.5"
                          >
                            <code className="text-[11px] text-primary truncate">{f.path}</code>
                            <span className="font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-black/25 text-amber-300 shrink-0">
                              {f.status}
                            </span>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
