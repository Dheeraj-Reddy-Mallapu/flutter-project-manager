import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { discardPhantomGitChanges, type DiscardPhantomResponse } from '../api';
import type { FlutterProject } from '../types';

interface PhantomCleanupModalProps {
  open: boolean;
  rootPath: string | null;
  projects: FlutterProject[];
  onClose: () => void;
  onProjectsUpdated: (updated: FlutterProject[]) => void;
}

export function PhantomCleanupModal({
  open,
  rootPath,
  projects,
  onClose,
  onProjectsUpdated,
}: PhantomCleanupModalProps) {
  const [includeCrlf, setIncludeCrlf] = useState(true);
  const [includeMode, setIncludeMode] = useState(true);
  const [running, setRunning] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [summary, setSummary] = useState<DiscardPhantomResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const eligibleProjects = useMemo(() => {
    return projects.filter((p) => {
      const crlfMatch = includeCrlf && p.git.crlfOnlyCount > 0;
      const modeMatch = includeMode && p.git.modeOnlyCount > 0;
      return crlfMatch || modeMatch;
    });
  }, [projects, includeCrlf, includeMode]);

  const totalNoiseFiles = useMemo(
    () =>
      eligibleProjects.reduce(
        (acc, p) =>
          acc +
          (includeCrlf ? p.git.crlfOnlyCount : 0) +
          (includeMode ? p.git.modeOnlyCount : 0),
        0
      ),
    [eligibleProjects, includeCrlf, includeMode]
  );

  const totalRealUntouched = useMemo(
    () => eligibleProjects.reduce((acc, p) => acc + p.git.realChangedCount, 0),
    [eligibleProjects]
  );

  useEffect(() => {
    if (open) {
      setRunning(false);
      setSummary(null);
      setError(null);
      setExpandedId(null);
    }
  }, [open]);

  if (!open || !rootPath) return null;

  const handleRunCleanup = async () => {
    if (eligibleProjects.length === 0) return;
    setRunning(true);
    setError(null);
    try {
      const res = await discardPhantomGitChanges({
        rootPath,
        projectPaths: eligibleProjects.map((p) => p.path),
        includeCrlf,
        includeMode,
      });
      setSummary(res);
      if (res.updatedProjects.length > 0) {
        onProjectsUpdated(res.updatedProjects);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={() => !running && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-2xl surface-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-subtle flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center">
              <ShieldCheck className="w-4 h-4 text-teal-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-primary">
                Clean Git Line-Ending &amp; Filemode Noise
              </h2>
              <p className="text-xs text-secondary">
                Safely discard cross-OS CRLF/LF and chmod noise without touching any real edits.
              </p>
            </div>
          </div>

          <button
            onClick={() => !running && onClose()}
            disabled={running}
            className="p-1.5 rounded-lg surface-elevated text-secondary hover:text-primary disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary & Controls */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1">
          {summary ? (
            <div className="p-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="w-4 h-4" />
                Cleanup Complete
              </div>
              <p className="text-xs text-primary">
                Restored <strong className="font-mono">{summary.totalDiscarded}</strong> verified
                line-ending/mode file(s) across{' '}
                <strong className="font-mono">{summary.results.length}</strong> repositories.{' '}
                {summary.totalSkipped > 0 && (
                  <span className="text-amber-300">
                    {summary.totalSkipped} file(s) with real changes were safely skipped.
                  </span>
                )}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl surface-elevated">
                  <div className="text-xs text-secondary">Affected Repos</div>
                  <div className="text-2xl font-bold font-mono text-primary mt-1">
                    {eligibleProjects.length}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl surface-elevated">
                  <div className="text-xs text-secondary">Verified Noise Files</div>
                  <div className="text-2xl font-bold font-mono text-teal-300 mt-1">
                    {totalNoiseFiles}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl surface-elevated">
                  <div className="text-xs text-secondary">Real Edits Untouched</div>
                  <div className="text-2xl font-bold font-mono text-amber-400 mt-1">
                    {totalRealUntouched}
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-teal-500/25 bg-teal-500/5 text-xs text-secondary space-y-2">
                <div className="font-semibold text-teal-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Foolproof Verification Guarantee
                </div>
                <p>
                  Every file is re-checked byte-for-byte against both <code>HEAD</code> and the Git
                  index right before restoring. Files with any content, whitespace, binary, staged,
                  untracked, or symlink difference are <strong>never</strong> touched.
                </p>
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-primary">
                    <input
                      type="checkbox"
                      checked={includeCrlf}
                      onChange={(e) => setIncludeCrlf(e.target.checked)}
                      className="accent-teal-500 cursor-pointer"
                    />
                    Include CRLF ↔ LF only
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-primary">
                    <input
                      type="checkbox"
                      checked={includeMode}
                      onChange={(e) => setIncludeMode(e.target.checked)}
                      className="accent-teal-500 cursor-pointer"
                    />
                    Include filemode (chmod) only
                  </label>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-300">
                  {error}
                </div>
              )}

              {/* Per-repo preview list */}
              <div className="rounded-xl surface-elevated divide-y divide-[var(--border-subtle)] max-h-72 overflow-y-auto">
                {eligibleProjects.map((p) => {
                  const isOpen = expandedId === p.id;
                  const noiseFiles = p.git.changedFiles.filter(
                    (f) =>
                      (f.changeKind === 'crlf-only' && includeCrlf) ||
                      (f.changeKind === 'mode-only' && includeMode)
                  );
                  return (
                    <div key={p.id} className="px-4 py-2.5">
                      <div
                        onClick={() => setExpandedId(isOpen ? null : p.id)}
                        className="flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isOpen ? (
                            <ChevronDown className="w-3.5 h-3.5 text-muted shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-muted shrink-0" />
                          )}
                          <span className="text-xs font-semibold text-primary truncate">
                            {p.folderName}
                          </span>
                          <span className="text-[11px] font-mono text-muted truncate">
                            {p.relativePath}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                          <span className="px-2 py-0.5 rounded bg-teal-500/15 text-teal-300">
                            {noiseFiles.length} noise
                          </span>
                          {p.git.realChangedCount > 0 && (
                            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400">
                              {p.git.realChangedCount} real kept
                            </span>
                          )}
                        </div>
                      </div>

                      {isOpen && (
                        <div className="mt-2 pl-5 space-y-1 max-h-36 overflow-y-auto">
                          {noiseFiles.map((f, idx) => (
                            <div
                              key={`${f.path}-${idx}`}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <code className="text-secondary truncate">{f.path}</code>
                              <span className="font-mono text-[10px] text-teal-300 shrink-0">
                                {f.changeKind}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {eligibleProjects.length === 0 && (
                  <div className="py-8 text-center text-xs text-muted">
                    No CRLF-only or mode-only files match the selected options.
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-subtle bg-[var(--bg-elevated)]/60 flex items-center justify-end gap-2">
          {summary ? (
            <button
              onClick={onClose}
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
            >
              Done
            </button>
          ) : (
            <>
              <button
                onClick={onClose}
                disabled={running}
                className="px-4 py-2 rounded-lg surface-card text-xs font-medium text-secondary hover:text-primary cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void handleRunCleanup()}
                disabled={running || totalNoiseFiles === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {running ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {running
                  ? 'Verifying & Restoring...'
                  : `Discard ${totalNoiseFiles} Verified Noise File${totalNoiseFiles === 1 ? '' : 's'}`}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
