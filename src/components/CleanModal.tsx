import {
  CheckCircle2,
  HardDrive,
  Loader2,
  Play,
  Square,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cancelBatchClean, startBatchClean } from '../api';
import type { CleanProjectResult, FlutterProject } from '../types';
import { formatBytes } from '../utils/format';

interface CleanModalProps {
  open: boolean;
  title: string;
  targetProjects: FlutterProject[];
  onClose: () => void;
  onProjectCleaned: (projectPath: string) => void;
  onAllDone: () => void;
}

type ItemStatus = 'queued' | 'running' | 'success' | 'failed';

interface CleanItemState {
  project: FlutterProject;
  status: ItemStatus;
  freedBytes: number;
  durationMs: number;
  output: string;
}

export function CleanModal({
  open,
  title,
  targetProjects,
  onClose,
  onProjectCleaned,
  onAllDone,
}: CleanModalProps) {
  const [onlyWithBuild, setOnlyWithBuild] = useState(true);
  const [concurrency, setConcurrency] = useState(3);
  const [jobId, setJobId] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [finished, setFinished] = useState(false);
  const [totalFreed, setTotalFreed] = useState(0);
  const [items, setItems] = useState<CleanItemState[]>([]);
  const [filterStatus, setFilterStatus] = useState<'all' | 'running' | 'failed' | 'freed'>('all');
  const [expandedPath, setExpandedPath] = useState<string | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const effectiveTargets = useMemo(() => {
    if (!onlyWithBuild) return targetProjects;
    const withBuild = targetProjects.filter((p) => p.hasBuildDir);
    return withBuild.length > 0 ? withBuild : targetProjects;
  }, [targetProjects, onlyWithBuild]);

  const totalEstimatedBytes = useMemo(
    () => effectiveTargets.reduce((acc, p) => acc + p.buildDirSizeBytes, 0),
    [effectiveTargets]
  );

  useEffect(() => {
    if (open) {
      setRunning(false);
      setFinished(false);
      setJobId(null);
      setTotalFreed(0);
      setExpandedPath(null);
      setFilterStatus('all');
      const hasAnyBuild = targetProjects.some((p) => p.hasBuildDir);
      setOnlyWithBuild(hasAnyBuild);
    }
    return () => {
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
    };
  }, [open, targetProjects]);

  if (!open) return null;

  const startCleaning = async () => {
    const list = effectiveTargets;
    if (list.length === 0) return;

    setItems(
      list.map((p) => ({
        project: p,
        status: 'queued',
        freedBytes: 0,
        durationMs: 0,
        output: '',
      }))
    );
    setRunning(true);
    setFinished(false);
    setTotalFreed(0);

    try {
      const { jobId: newJobId } = await startBatchClean(
        list.map((p) => p.path),
        concurrency
      );
      setJobId(newJobId);

      const es = new EventSource(`/api/clean/stream/${encodeURIComponent(newJobId)}`);
      eventSourceRef.current = es;

      es.addEventListener('project-start', (ev) => {
        const data = JSON.parse((ev as MessageEvent).data) as { projectPath: string };
        setItems((prev) =>
          prev.map((item) =>
            item.project.path === data.projectPath ? { ...item, status: 'running' } : item
          )
        );
      });

      es.addEventListener('project-done', (ev) => {
        const data = JSON.parse((ev as MessageEvent).data) as CleanProjectResult & {
          totalFreedBytes: number;
        };
        setTotalFreed(data.totalFreedBytes);
        setItems((prev) =>
          prev.map((item) =>
            item.project.path === data.projectPath
              ? {
                  ...item,
                  status: data.success ? 'success' : 'failed',
                  freedBytes: data.freedBytes,
                  durationMs: data.durationMs,
                  output: data.output,
                }
              : item
          )
        );
        if (data.success) {
          onProjectCleaned(data.projectPath);
        }
      });

      const handleFinish = () => {
        setRunning(false);
        setFinished(true);
        es.close();
        eventSourceRef.current = null;
        onAllDone();
      };

      es.addEventListener('job-done', handleFinish);
      es.addEventListener('job-cancelled', handleFinish);
      es.onerror = () => {
        setRunning(false);
        es.close();
        eventSourceRef.current = null;
      };
    } catch (err) {
      setRunning(false);
      alert((err as Error).message);
    }
  };

  const handleCancel = async () => {
    if (jobId) {
      await cancelBatchClean(jobId);
    }
  };

  const completedCount = items.filter(
    (i) => i.status === 'success' || i.status === 'failed'
  ).length;
  const failedCount = items.filter((i) => i.status === 'failed').length;
  const pct = items.length > 0 ? Math.round((completedCount / items.length) * 100) : 0;

  const visibleItems = items.filter((i) => {
    if (filterStatus === 'running') return i.status === 'running';
    if (filterStatus === 'failed') return i.status === 'failed';
    if (filterStatus === 'freed') return i.freedBytes > 0;
    return true;
  });

  const hasStarted = items.length > 0;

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
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center">
              <Trash2 className="w-4 h-4 text-sky-400" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-primary">{title}</h2>
              <p className="text-xs text-secondary">
                Run <code className="text-sky-400">flutter clean</code> across projects concurrently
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

        {/* Pre-launch Configuration */}
        {!hasStarted && (
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 rounded-xl surface-elevated">
                <div className="text-xs text-secondary">Projects Queued</div>
                <div className="text-2xl font-bold font-mono text-primary mt-1">
                  {effectiveTargets.length}
                  <span className="text-xs font-normal text-muted ml-2">
                    of {targetProjects.length} total
                  </span>
                </div>
              </div>
              <div className="p-4 rounded-xl surface-elevated">
                <div className="text-xs text-secondary">Estimated Reclaimable Cache</div>
                <div className="text-2xl font-bold font-mono text-cyan-400 mt-1 flex items-center gap-2">
                  <HardDrive className="w-5 h-5" />
                  {formatBytes(totalEstimatedBytes)}
                </div>
              </div>
            </div>

            <div className="space-y-3 p-4 rounded-xl surface-elevated">
              <label className="flex items-center justify-between gap-3 cursor-pointer">
                <div>
                  <div className="text-sm font-medium text-primary">
                    Only clean projects with an existing <code>build/</code> folder
                  </div>
                  <div className="text-xs text-muted">
                    Skips projects that have already been cleaned, making batch runs much faster.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={onlyWithBuild}
                  onChange={(e) => setOnlyWithBuild(e.target.checked)}
                  className="w-4 h-4 accent-sky-500 cursor-pointer"
                />
              </label>

              <div className="pt-3 border-t border-subtle flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-medium text-primary">Parallel Workers</div>
                  <div className="text-xs text-muted">
                    Concurrent <code>flutter clean</code> processes (recommended: 3)
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      onClick={() => setConcurrency(n)}
                      className={`w-8 h-8 rounded-lg font-mono text-xs font-semibold border cursor-pointer transition-colors ${
                        concurrency === n
                          ? 'bg-sky-500/20 border-sky-500/50 text-sky-400'
                          : 'surface-card text-secondary hover:text-primary'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                onClick={onClose}
                className="px-4 py-2 rounded-lg surface-elevated text-xs font-medium text-secondary hover:text-primary cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => void startCleaning()}
                disabled={effectiveTargets.length === 0}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white text-xs font-semibold shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Play className="w-3.5 h-3.5" />
                Start Cleaning ({effectiveTargets.length} projects)
              </button>
            </div>
          </div>
        )}

        {/* Active / Finished Progress View */}
        {hasStarted && (
          <>
            <div className="px-6 py-4 border-b border-subtle bg-[var(--bg-elevated)]/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-semibold text-primary">
                    {completedCount} / {items.length} completed ({pct}%)
                  </span>
                  {failedCount > 0 && (
                    <span className="font-mono text-rose-400">{failedCount} failed</span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-cyan-400 font-semibold">
                    Freed: {formatBytes(totalFreed)}
                  </span>
                  {running ? (
                    <button
                      onClick={() => void handleCancel()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/15 border border-rose-500/30 text-rose-400 hover:bg-rose-500/25 font-medium cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      Stop
                    </button>
                  ) : (
                    finished && (
                      <button
                        onClick={onClose}
                        className="px-3 py-1 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                      >
                        Done
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 to-cyan-400 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>

              {/* Status Filter Pills */}
              <div className="flex items-center gap-1.5 text-[11px]">
                {(
                  [
                    ['all', `All (${items.length})`],
                    ['running', `Running (${items.filter((i) => i.status === 'running').length})`],
                    ['freed', `Freed Space (${items.filter((i) => i.freedBytes > 0).length})`],
                    ['failed', `Failed (${failedCount})`],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setFilterStatus(k)}
                    className={`px-2.5 py-1 rounded-md border cursor-pointer ${
                      filterStatus === k
                        ? 'bg-sky-500/15 border-sky-500/40 text-sky-400 font-medium'
                        : 'surface-card text-secondary hover:text-primary'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {visibleItems.map((item) => {
                const isExpanded = expandedPath === item.project.path;
                return (
                  <div key={item.project.path} className="px-6 py-2.5">
                    <div
                      onClick={() =>
                        item.output &&
                        setExpandedPath(isExpanded ? null : item.project.path)
                      }
                      className={`flex items-center justify-between gap-3 ${
                        item.output ? 'cursor-pointer' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {item.status === 'queued' && (
                          <span className="w-4 h-4 rounded-full border border-slate-500/40 shrink-0" />
                        )}
                        {item.status === 'running' && (
                          <Loader2 className="w-4 h-4 text-sky-400 animate-spin shrink-0" />
                        )}
                        {item.status === 'success' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        )}
                        {item.status === 'failed' && (
                          <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-primary truncate">
                            {item.project.folderName}
                          </div>
                          <div className="text-[11px] font-mono text-muted truncate">
                            {item.project.relativePath}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0 font-mono text-[11px]">
                        {item.freedBytes > 0 && (
                          <span className="text-cyan-400">-{formatBytes(item.freedBytes)}</span>
                        )}
                        {item.durationMs > 0 && (
                          <span className="text-muted">
                            {(item.durationMs / 1000).toFixed(1)}s
                          </span>
                        )}
                        <span
                          className={`uppercase text-[10px] px-1.5 py-0.5 rounded ${
                            item.status === 'running'
                              ? 'bg-sky-500/15 text-sky-400'
                              : item.status === 'success'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : item.status === 'failed'
                              ? 'bg-rose-500/15 text-rose-400'
                              : 'bg-white/5 text-muted'
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                    </div>

                    {isExpanded && item.output && (
                      <pre className="mt-2 p-2.5 rounded-lg bg-black/30 text-[11px] font-mono text-secondary whitespace-pre-wrap max-h-36 overflow-y-auto">
                        {item.output}
                      </pre>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
