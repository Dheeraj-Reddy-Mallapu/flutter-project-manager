import {
  ArrowUp,
  ChevronRight,
  Clock,
  Folder,
  FolderCheck,
  Home,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { browseDirectory } from '../api';
import type { BrowseResult } from '../types';

interface RootPickerModalProps {
  open: boolean;
  currentRoot: string | null;
  recentRoots: string[];
  onClose: () => void;
  onSelectRoot: (rootPath: string) => void;
}

export function RootPickerModal({
  open,
  currentRoot,
  recentRoots,
  onClose,
  onSelectRoot,
}: RootPickerModalProps) {
  const [pathInput, setPathInput] = useState(currentRoot ?? '');
  const [browseData, setBrowseData] = useState<BrowseResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPath = async (target?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await browseDirectory(target);
      setBrowseData(res);
      setPathInput(res.currentPath);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadPath(currentRoot ?? undefined);
    }
  }, [open, currentRoot]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-2xl surface-card shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-subtle flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-primary">Select Root Projects Folder</h2>
            <p className="text-xs text-secondary mt-0.5">
              Choose the parent folder containing your Flutter projects and category subfolders.
            </p>
          </div>
          {currentRoot && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg surface-elevated text-secondary hover:text-primary cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Manual Path Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pathInput.trim()) onSelectRoot(pathInput.trim());
          }}
          className="p-4 border-b border-subtle bg-[var(--bg-elevated)]/60 space-y-3"
        >
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={pathInput}
                onChange={(e) => setPathInput(e.target.value)}
                placeholder="/home/user/Projects/flutter"
                className="w-full px-3 py-2 rounded-lg surface-card font-mono text-xs text-primary focus:outline-none focus:border-sky-500/60"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadPath(pathInput)}
              className="px-3 py-2 rounded-lg surface-card hover:border-strong text-xs font-medium text-secondary hover:text-primary cursor-pointer"
              title="Open typed path in browser below"
            >
              Browse
            </button>
            <button
              type="submit"
              disabled={!pathInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              <Search className="w-3.5 h-3.5" />
              Scan Folder
            </button>
          </div>

          {/* Quick Bookmarks & Recent Roots */}
          <div className="flex flex-wrap items-center gap-1.5">
            {browseData?.quickPaths.map((q) => (
              <button
                key={q.path}
                type="button"
                onClick={() => void loadPath(q.path)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors cursor-pointer ${
                  browseData.currentPath === q.path
                    ? 'bg-sky-500/15 border-sky-500/40 text-sky-400'
                    : 'surface-card text-secondary hover:text-primary'
                }`}
              >
                <Home className="w-3 h-3" />
                {q.label}
              </button>
            ))}

            {recentRoots
              .filter((r) => !browseData?.quickPaths.some((q) => q.path === r))
              .slice(0, 3)
              .map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onSelectRoot(r)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] surface-card text-secondary hover:text-primary border border-subtle cursor-pointer max-w-[200px]"
                  title={`Scan recent: ${r}`}
                >
                  <Clock className="w-3 h-3 text-muted shrink-0" />
                  <span className="truncate font-mono">{r}</span>
                </button>
              ))}
          </div>
        </form>

        {/* Directory Browser */}
        <div className="px-4 py-2 border-b border-subtle flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              disabled={!browseData?.parentPath || loading}
              onClick={() => browseData?.parentPath && void loadPath(browseData.parentPath)}
              className="p-1.5 rounded-md surface-elevated text-secondary hover:text-primary disabled:opacity-40 cursor-pointer"
              title="Go up one folder"
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono text-secondary truncate">
              {browseData?.currentPath ?? '...'}
            </span>
          </div>
          {browseData && (
            <button
              type="button"
              onClick={() => onSelectRoot(browseData.currentPath)}
              className="text-xs font-medium text-sky-400 hover:underline shrink-0 cursor-pointer"
            >
              Use Current Folder
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {loading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted">
              <Loader2 className="w-4 h-4 animate-spin text-sky-400" />
              Reading directories...
            </div>
          ) : error ? (
            <div className="p-4 text-xs text-rose-400">{error}</div>
          ) : browseData && browseData.entries.length === 0 ? (
            <div className="py-10 text-center text-xs text-muted">No subfolders here.</div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {browseData?.entries.map((entry) => (
                <div
                  key={entry.path}
                  onClick={() => void loadPath(entry.path)}
                  onDoubleClick={() => onSelectRoot(entry.path)}
                  className="px-3 py-2 rounded-lg surface-hover flex items-center justify-between gap-2 cursor-pointer group"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {entry.hasPubspec ? (
                      <FolderCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Folder className="w-4 h-4 text-amber-400 shrink-0" />
                    )}
                    <span className="text-xs font-medium text-primary truncate">{entry.name}</span>
                    {entry.hasPubspec && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 font-mono">
                        pubspec.yaml
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectRoot(entry.path);
                      }}
                      className="opacity-0 group-hover:opacity-100 px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[11px] font-medium transition-opacity cursor-pointer"
                    >
                      Select
                    </button>
                    {entry.hasChildren && <ChevronRight className="w-3.5 h-3.5 text-muted" />}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
