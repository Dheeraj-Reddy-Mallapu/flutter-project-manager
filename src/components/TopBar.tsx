import {
  FolderOpen,
  Moon,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import type { SystemFlutterInfo } from '../types';
import { formatBytes } from '../utils/format';
import { FlutterLogo } from './Icons';

interface TopBarProps {
  rootPath: string | null;
  scanning: boolean;
  scanDurationMs: number | null;
  systemFlutter: SystemFlutterInfo | null;
  search: string;
  onSearchChange: (val: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onOpenRootPicker: () => void;
  onRescan: () => void;
  onOpenCleanAll: () => void;
  cleanableCount: number;
  cleanableBytes: number;
  totalProjects: number;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
}

export function TopBar({
  rootPath,
  scanning,
  scanDurationMs,
  systemFlutter,
  search,
  onSearchChange,
  searchInputRef,
  onOpenRootPicker,
  onRescan,
  onOpenCleanAll,
  cleanableCount,
  cleanableBytes,
  totalProjects,
  theme,
  onToggleTheme,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-subtle backdrop-blur-xl bg-[var(--bg-surface)]/90">
      <div className="px-4 lg:px-6 h-16 flex items-center justify-between gap-3">
        {/* Left: Brand & Active Root */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-sky-500/20 to-blue-600/20 border border-sky-500/30 flex items-center justify-center shadow-sm">
              <FlutterLogo className="w-5 h-5" />
            </div>
            <div className="hidden sm:block">
              <div className="text-sm font-semibold tracking-tight text-primary leading-none">
                FlutterDock
              </div>
              <div className="text-[11px] text-muted mt-0.5">Workspace Manager</div>
            </div>
          </div>

          <div className="h-6 w-px bg-[var(--border-subtle)] hidden sm:block" />

          {/* Root folder selector pill */}
          <button
            onClick={onOpenRootPicker}
            title="Select or switch root folder"
            className="group flex items-center gap-2 px-3 py-1.5 rounded-lg surface-elevated hover:border-sky-500/40 transition-colors min-w-0 max-w-[240px] md:max-w-[340px] cursor-pointer"
          >
            <FolderOpen className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-mono text-xs text-primary truncate">
              {rootPath ?? 'Select Root Folder...'}
            </span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 font-medium shrink-0">
              Change
            </span>
          </button>

          {rootPath && (
            <button
              onClick={onRescan}
              disabled={scanning}
              title={
                scanDurationMs !== null
                  ? `Rescan root (last scan ${(scanDurationMs / 1000).toFixed(2)}s)`
                  : 'Rescan root'
              }
              className="p-2 rounded-lg surface-elevated hover:border-strong text-secondary hover:text-primary transition-colors disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${scanning ? 'animate-spin text-sky-400' : ''}`} />
            </button>
          )}
        </div>

        {/* Center: Search */}
        <div className="flex-1 max-w-md hidden md:block">
          <div className="relative">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Search projects, apps, git, versions..."
              className="w-full pl-9 pr-14 py-1.5 text-sm rounded-lg surface-elevated text-primary placeholder:text-[var(--text-muted)] focus:outline-none focus:border-sky-500/50 transition-colors"
            />
            {search ? (
              <button
                onClick={() => onSearchChange('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary p-0.5 cursor-pointer"
                title="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <kbd className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono px-1.5 py-0.5 rounded border border-subtle text-muted pointer-events-none">
                ⌘K
              </kbd>
            )}
          </div>
        </div>

        {/* Right: SDK Badge + Global Clean + Theme */}
        <div className="flex items-center gap-2 shrink-0">
          {systemFlutter?.flutterVersion && (
            <div
              title={systemFlutter.executable ?? 'System Flutter SDK'}
              className="hidden xl:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg surface-elevated text-xs text-secondary"
            >
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              <span className="font-mono">Flutter {systemFlutter.flutterVersion}</span>
              {systemFlutter.dartVersion && (
                <span className="text-muted font-mono">· Dart {systemFlutter.dartVersion}</span>
              )}
            </div>
          )}

          {totalProjects > 0 && (
            <button
              onClick={onOpenCleanAll}
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white text-xs font-semibold shadow-sm shadow-sky-900/30 transition-all cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Flutter Clean All</span>
              {cleanableCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-white/20 font-mono text-[10px]">
                  {formatBytes(cleanableBytes)}
                </span>
              )}
            </button>
          )}

          <button
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="p-2 rounded-lg surface-elevated hover:border-strong text-secondary hover:text-primary transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Search Row */}
      <div className="px-4 pb-2.5 md:hidden">
        <div className="relative">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search projects, app names, git, versions..."
            className="w-full pl-9 pr-8 py-1.5 text-sm rounded-lg surface-elevated text-primary placeholder:text-[var(--text-muted)] focus:outline-none focus:border-sky-500/50"
          />
          {search && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-primary"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
