import { ChevronDown, Code2, FolderOpen, Terminal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { EditorOption } from '../types';

interface OpenWithMenuProps {
  projectPath: string;
  availableEditors: EditorOption[];
  onOpen: (targetPath: string, action: string) => void;
  compact?: boolean;
}

export function OpenWithMenu({
  projectPath,
  availableEditors,
  onOpen,
  compact = false,
}: OpenWithMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  const installedEditors = availableEditors.filter((e) => e.installed);
  const uninstalledEditors = availableEditors.filter((e) => !e.installed);

  return (
    <div
      ref={containerRef}
      className="relative inline-block"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className={
          compact
            ? 'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-elevated hover:border-strong text-[11px] text-secondary hover:text-primary transition-colors cursor-pointer'
            : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-card hover:border-strong text-xs text-secondary hover:text-primary transition-colors cursor-pointer'
        }
        title="Open project in IDE, Terminal, or File Manager"
      >
        <Code2 className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        <span>Open With</span>
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-52 rounded-xl surface-card shadow-2xl border border-strong py-1.5 text-xs ${
            compact ? 'left-0 bottom-full mb-1.5 mt-0' : 'left-0'
          }`}
        >
          {installedEditors.length > 0 && (
            <>
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Detected IDEs
              </div>
              {installedEditors.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpen(projectPath, ed.id);
                  }}
                  className="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 text-primary surface-hover cursor-pointer"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    {ed.label}
                  </span>
                </button>
              ))}
              <div className="my-1 border-t border-subtle" />
            </>
          )}

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpen(projectPath, 'terminal');
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-primary surface-hover cursor-pointer"
          >
            <Terminal className="w-3.5 h-3.5 text-amber-400" />
            <span>Terminal</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpen(projectPath, 'folder');
            }}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2 text-primary surface-hover cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
            <span>File Manager</span>
          </button>

          {uninstalledEditors.length > 0 && (
            <>
              <div className="my-1 border-t border-subtle" />
              <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                Not Detected
              </div>
              {uninstalledEditors.map((ed) => (
                <div
                  key={ed.id}
                  className="px-3 py-1 text-[11px] text-muted flex items-center justify-between opacity-60"
                  title={`${ed.label} executable not found on PATH`}
                >
                  <span>{ed.label}</span>
                  <span className="text-[10px]">—</span>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
