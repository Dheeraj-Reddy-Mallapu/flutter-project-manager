import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  FolderOpen,
  FolderSearch,
  Layers,
  LayoutGrid,
  Loader2,
  ShieldCheck,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  browseDirectory,
  cleanSingleProject,
  discardPhantomGitChanges,
  getHealth,
  openPathInSystem,
  refreshSingleProject,
  scanRootProjects,
  setGitFilemodeFalse,
} from './api';
import { CleanModal } from './components/CleanModal';
import { GroupedView } from './components/GroupedView';
import { FlutterLogo } from './components/Icons';
import { KpiStrip } from './components/KpiStrip';
import { PhantomCleanupModal } from './components/PhantomCleanupModal';
import { ProjectCard } from './components/ProjectCard';
import { ProjectDrawer } from './components/ProjectDrawer';
import { ProjectTable } from './components/ProjectTable';
import { RootPickerModal } from './components/RootPickerModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import type {
  CleanProjectResult,
  EditorOption,
  FilterState,
  FlutterProject,
  SortDir,
  SortKey,
  SystemFlutterInfo,
  ViewMode,
} from './types';
import { filterProjects, formatBytes, sortProjects } from './utils/format';

const STORAGE_ROOT_KEY = 'flutterdock:rootPath';
const STORAGE_RECENTS_KEY = 'flutterdock:recentRoots';
const STORAGE_THEME_KEY = 'flutterdock:theme';
const STORAGE_VIEW_KEY = 'flutterdock:viewMode';

const DEFAULT_FILTERS: FilterState = {
  category: null,
  gitFilter: 'all',
  platform: null,
  projectKind: null,
  onlyCleanable: false,
};

export function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [rootPath, setRootPath] = useState<string | null>(() =>
    localStorage.getItem(STORAGE_ROOT_KEY)
  );
  const [recentRoots, setRecentRoots] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_RECENTS_KEY);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [quickPaths, setQuickPaths] = useState<{ label: string; path: string }[]>([]);
  const [systemFlutter, setSystemFlutter] = useState<SystemFlutterInfo | null>(null);
  const [availableEditors, setAvailableEditors] = useState<EditorOption[]>([]);
  const [projects, setProjects] = useState<FlutterProject[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanDurationMs, setScanDurationMs] = useState<number | null>(null);

  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [viewMode, setViewMode] = useState<ViewMode>(() => {
    const saved = localStorage.getItem(STORAGE_VIEW_KEY);
    return saved === 'table' || saved === 'grouped' ? saved : 'grid';
  });
  const [sortKey, setSortKey] = useState<SortKey>('category');
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [cleaningIds, setCleaningIds] = useState<Set<string>>(new Set());
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [discardingNoiseId, setDiscardingNoiseId] = useState<string | null>(null);

  const [inspectedProject, setInspectedProject] = useState<FlutterProject | null>(null);
  const [drawerCleanResult, setDrawerCleanResult] = useState<CleanProjectResult | null>(null);

  const [rootPickerOpen, setRootPickerOpen] = useState(false);
  const [phantomModalOpen, setPhantomModalOpen] = useState(false);
  const [cleanModalState, setCleanModalState] = useState<{
    open: boolean;
    title: string;
    projects: FlutterProject[];
  }>({ open: false, title: '', projects: [] });

  const [toast, setToast] = useState<{ message: string; tone: 'info' | 'success' | 'error' } | null>(
    null
  );

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' | 'error' = 'info') => {
      setToast({ message, tone });
      setTimeout(() => {
        setToast((prev) => (prev?.message === message ? null : prev));
      }, 4000);
    },
    []
  );

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'light') {
      html.classList.add('light');
      html.classList.remove('dark');
    } else {
      html.classList.add('dark');
      html.classList.remove('light');
    }
    localStorage.setItem(STORAGE_THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem(STORAGE_VIEW_KEY, viewMode);
  }, [viewMode]);

  // Global keyboard shortcuts (Cmd/Ctrl+K, Escape)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        if (inspectedProject) setInspectedProject(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [inspectedProject]);

  // Initial health & quick paths check
  useEffect(() => {
    void getHealth()
      .then((h) => {
        setSystemFlutter(h.systemFlutter);
        setAvailableEditors(h.availableEditors ?? []);
      })
      .catch(() => {});
    void browseDirectory()
      .then((b) => setQuickPaths(b.quickPaths))
      .catch(() => {});
  }, []);

  const performScan = useCallback(
    async (targetRoot: string) => {
      if (targetRoot !== rootPath) {
        setProjects([]);
      }
      setRootPath(targetRoot);
      setScanning(true);
      setScanError(null);
      setSelectedIds(new Set());
      try {
        const data = await scanRootProjects(targetRoot);
        setRootPath(data.rootPath);
        setProjects(data.projects);
        setSystemFlutter(data.systemFlutter);
        setScanDurationMs(data.durationMs);
        localStorage.setItem(STORAGE_ROOT_KEY, data.rootPath);
        setRecentRoots((prev) => {
          const next = [data.rootPath, ...prev.filter((r) => r !== data.rootPath)].slice(0, 6);
          localStorage.setItem(STORAGE_RECENTS_KEY, JSON.stringify(next));
          return next;
        });
      } catch (err) {
        setScanError((err as Error).message);
      } finally {
        setScanning(false);
      }
    },
    [rootPath]
  );

  useEffect(() => {
    if (rootPath) {
      void performScan(rootPath);
    }
    // Only run on mount if rootPath was restored from localStorage
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSelectRoot = (newRoot: string) => {
    setRootPickerOpen(false);
    setFilters(DEFAULT_FILTERS);
    setSearch('');
    setInspectedProject(null);
    void performScan(newRoot);
  };

  const filteredProjects = useMemo(
    () => filterProjects(projects, filters, search),
    [projects, filters, search]
  );

  const sortedProjects = useMemo(
    () => sortProjects(filteredProjects, sortKey, sortDir),
    [filteredProjects, sortKey, sortDir]
  );

  const cleanableCount = useMemo(
    () => projects.filter((p) => p.hasBuildDir).length,
    [projects]
  );
  const cleanableBytes = useMemo(
    () => projects.reduce((acc, p) => acc + p.buildDirSizeBytes, 0),
    [projects]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'buildSize' || key === 'dirty' || key === 'modified' ? 'desc' : 'asc');
    }
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const allSelected =
      sortedProjects.length > 0 && sortedProjects.every((p) => selectedIds.has(p.id));
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(sortedProjects.map((p) => p.id)));
    }
  };

  const handleInspect = (project: FlutterProject) => {
    setDrawerCleanResult(null);
    setInspectedProject(project);
  };

  const handleSingleClean = async (project: FlutterProject) => {
    if (!rootPath) return;
    setCleaningIds((prev) => new Set(prev).add(project.id));
    try {
      const { result, project: updated } = await cleanSingleProject(rootPath, project.path);
      if (updated) {
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        if (inspectedProject?.id === updated.id) {
          setInspectedProject(updated);
        }
      }
      if (inspectedProject?.id === project.id) {
        setDrawerCleanResult(result);
      }
      if (result.success) {
        showToast(
          `Cleaned ${project.folderName}${
            result.freedBytes > 0 ? ` (freed ${formatBytes(result.freedBytes)})` : ''
          }`,
          'success'
        );
      } else {
        showToast(`Failed to clean ${project.folderName}`, 'error');
      }
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setCleaningIds((prev) => {
        const next = new Set(prev);
        next.delete(project.id);
        return next;
      });
    }
  };

  const handleRefreshProject = async (project: FlutterProject) => {
    if (!rootPath) return;
    setRefreshingId(project.id);
    try {
      const updated = await refreshSingleProject(rootPath, project.path);
      setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      if (inspectedProject?.id === updated.id) {
        setInspectedProject(updated);
      }
      showToast(`Refreshed ${project.folderName}`, 'info');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setRefreshingId(null);
    }
  };

  const handleOpenPath = async (targetPath: string, action: string = 'folder') => {
    try {
      await openPathInSystem(targetPath, action);
    } catch (err) {
      showToast((err as Error).message, 'error');
    }
  };

  const handleProjectCleanedInBatch = useCallback((projectPath: string) => {
    setProjects((prev) =>
      prev.map((p) =>
        p.path === projectPath ? { ...p, hasBuildDir: false, buildDirSizeBytes: 0 } : p
      )
    );
  }, []);

  const handleDiscardPhantomProject = async (project: FlutterProject) => {
    if (!rootPath) return;
    setDiscardingNoiseId(project.id);
    try {
      const res = await discardPhantomGitChanges({
        rootPath,
        projectPaths: [project.path],
      });
      if (res.updatedProjects.length > 0) {
        const updated = res.updatedProjects[0];
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        if (inspectedProject?.id === updated.id) {
          setInspectedProject(updated);
        }
      }
      showToast(
        `Restored ${res.totalDiscarded} verified line-ending/mode file(s)${
          res.totalSkipped > 0 ? ` (${res.totalSkipped} real edits untouched)` : ''
        }`,
        'success'
      );
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setDiscardingNoiseId(null);
    }
  };

  const handleSetFilemodeFalse = async (project: FlutterProject) => {
    if (!rootPath) return;
    setDiscardingNoiseId(project.id);
    try {
      const updated = await setGitFilemodeFalse(rootPath, project.path);
      if (updated) {
        setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        if (inspectedProject?.id === updated.id) {
          setInspectedProject(updated);
        }
      }
      showToast(`Set core.filemode=false in ${project.folderName}`, 'success');
    } catch (err) {
      showToast((err as Error).message, 'error');
    } finally {
      setDiscardingNoiseId(null);
    }
  };

  const handleProjectsUpdated = useCallback(
    (updatedList: FlutterProject[]) => {
      const byId = new Map(updatedList.map((u) => [u.id, u]));
      setProjects((prev) => prev.map((p) => byId.get(p.id) ?? p));
      setInspectedProject((prev) => (prev ? byId.get(prev.id) ?? prev : null));
    },
    []
  );

  const totalPhantomNoiseFiles = useMemo(
    () => projects.reduce((acc, p) => acc + p.git.phantomOnlyCount, 0),
    [projects]
  );

  const selectedProjects = useMemo(
    () => projects.filter((p) => selectedIds.has(p.id)),
    [projects, selectedIds]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-canvas)] text-primary">
      <TopBar
        rootPath={rootPath}
        scanning={scanning}
        scanDurationMs={scanDurationMs}
        systemFlutter={systemFlutter}
        search={search}
        onSearchChange={setSearch}
        searchInputRef={searchInputRef}
        onOpenRootPicker={() => setRootPickerOpen(true)}
        onRescan={() => rootPath && void performScan(rootPath)}
        onOpenCleanAll={() =>
          setCleanModalState({
            open: true,
            title:
              filteredProjects.length < projects.length
                ? `Flutter Clean (${filteredProjects.length} Filtered Projects)`
                : `Flutter Clean All (${projects.length} Projects)`,
            projects: filteredProjects.length > 0 ? filteredProjects : projects,
          })
        }
        cleanableCount={cleanableCount}
        cleanableBytes={cleanableBytes}
        totalProjects={projects.length}
        theme={theme}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      />

      {/* Onboarding Empty State (when no root selected yet) */}
      {!rootPath && !scanning && (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-xl w-full rounded-2xl surface-card p-8 text-center space-y-6 shadow-xl">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-sky-500/20 to-blue-600/20 border border-sky-500/30 flex items-center justify-center">
              <FlutterLogo className="w-9 h-9" />
            </div>

            <div className="space-y-2">
              <h1 className="text-2xl font-bold tracking-tight text-primary">
                Welcome to FlutterDock
              </h1>
              <p className="text-sm text-secondary leading-relaxed">
                Select your root projects folder to automatically discover all Flutter apps and
                packages, categorize them by subfolder, inspect SDK/Gradle/platform versions &amp;
                Git health, and run batch <code className="text-sky-400">flutter clean</code>.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => setRootPickerOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-blue-600 hover:from-sky-500 hover:to-blue-500 text-white text-sm font-semibold shadow-md cursor-pointer"
              >
                <FolderSearch className="w-4 h-4" />
                Browse &amp; Select Root Folder
              </button>
            </div>

            {quickPaths.length > 0 && (
              <div className="pt-4 border-t border-subtle space-y-2.5">
                <div className="text-xs font-medium text-muted">Quick Suggestions on This Machine</div>
                <div className="flex flex-wrap justify-center gap-2">
                  {quickPaths.map((q) => (
                    <button
                      key={q.path}
                      onClick={() => handleSelectRoot(q.path)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg surface-elevated hover:border-sky-500/40 text-xs text-primary transition-colors cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                      <span className="font-medium">{q.label}</span>
                      <span className="font-mono text-[11px] text-muted">{q.path}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </main>
      )}

      {/* Main Dashboard */}
      {rootPath && (
        <main className="flex-1 px-4 lg:px-6 py-5 space-y-5 max-w-[1800px] w-full mx-auto">
          {scanError && (
            <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-300 text-sm flex items-center justify-between">
              <span>Failed to scan root folder: {scanError}</span>
              <button
                onClick={() => setRootPickerOpen(true)}
                className="px-3 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-xs font-medium cursor-pointer"
              >
                Choose Another Folder
              </button>
            </div>
          )}

          {scanning && projects.length === 0 ? (
            <div className="py-24 flex flex-col items-center justify-center gap-3 text-secondary">
              <Loader2 className="w-8 h-8 animate-spin text-sky-400" />
              <div className="text-sm font-medium text-primary">
                Scanning folders, platform configs, and Git repositories...
              </div>
              <div className="text-xs font-mono text-muted">{rootPath}</div>
            </div>
          ) : (
            <>
              <KpiStrip
                projects={projects}
                filters={filters}
                onUpdateFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
              />

              <div className="flex flex-col lg:flex-row gap-5 items-start">
                <Sidebar
                  projects={projects}
                  filters={filters}
                  onUpdateFilters={(patch) => setFilters((prev) => ({ ...prev, ...patch }))}
                  onResetFilters={() => {
                    setFilters(DEFAULT_FILTERS);
                    setSearch('');
                  }}
                  onCleanCategory={(category) => {
                    const catProjects = projects.filter((p) =>
                      category === 'Root'
                        ? p.category === 'Root'
                        : p.category === category || p.category.startsWith(`${category} / `)
                    );
                    setCleanModalState({
                      open: true,
                      title: `Clean Category: ${category}`,
                      projects: catProjects,
                    });
                  }}
                />

                {/* Workspace Main Column */}
                <div className="flex-1 min-w-0 w-full space-y-4">
                  {/* Toolbar */}
                  <div className="px-3.5 py-2.5 rounded-xl surface-card flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs text-secondary">
                      <span className="font-mono font-semibold text-primary">
                        {sortedProjects.length}
                      </span>
                      <span>
                        of {projects.length} projects shown
                      </span>
                      {scanning && (
                        <span className="inline-flex items-center gap-1 text-sky-400 ml-1">
                          <Loader2 className="w-3 h-3 animate-spin" /> Rescanning...
                        </span>
                      )}
                      {filters.category && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 font-medium">
                          Folder: {filters.category}
                          <button
                            onClick={() => setFilters((f) => ({ ...f, category: null }))}
                            className="hover:text-white cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {totalPhantomNoiseFiles > 0 && (
                        <button
                          onClick={() => setPhantomModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-500/15 hover:bg-teal-500/25 border border-teal-500/30 text-teal-300 text-xs font-medium transition-colors cursor-pointer"
                          title="Safely discard byte-verified CRLF/LF and filemode-only Git diffs"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Clean CRLF/Mode</span>
                          <span className="font-mono text-[11px] px-1.5 py-0.2 rounded bg-teal-500/20">
                            {totalPhantomNoiseFiles}
                          </span>
                        </button>
                      )}
                      {/* Sort */}
                      <div className="flex items-center rounded-lg surface-elevated overflow-hidden">
                        <select
                          value={sortKey}
                          onChange={(e) => setSortKey(e.target.value as SortKey)}
                          className="bg-transparent text-xs text-primary px-2.5 py-1.5 focus:outline-none cursor-pointer"
                        >
                          <option value="category" className="bg-[var(--bg-surface)]">
                            Sort: Category
                          </option>
                          <option value="name" className="bg-[var(--bg-surface)]">
                            Sort: Folder Name
                          </option>
                          <option value="dirty" className="bg-[var(--bg-surface)]">
                            Sort: Git Attention
                          </option>
                          <option value="buildSize" className="bg-[var(--bg-surface)]">
                            Sort: Build Size
                          </option>
                          <option value="version" className="bg-[var(--bg-surface)]">
                            Sort: App Version
                          </option>
                          <option value="modified" className="bg-[var(--bg-surface)]">
                            Sort: Last Modified
                          </option>
                        </select>
                        <button
                          onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                          className="px-2 py-1.5 border-l border-subtle text-secondary hover:text-primary cursor-pointer"
                          title={`Order: ${sortDir === 'asc' ? 'Ascending' : 'Descending'}`}
                        >
                          {sortDir === 'asc' ? (
                            <ArrowUpNarrowWide className="w-3.5 h-3.5" />
                          ) : (
                            <ArrowDownWideNarrow className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* View Mode Switcher */}
                      <div className="flex items-center p-0.5 rounded-lg surface-elevated">
                        {(
                          [
                            ['grid', LayoutGrid, 'Cards'],
                            ['table', Table2, 'Table'],
                            ['grouped', Layers, 'Grouped'],
                          ] as const
                        ).map(([mode, Icon, label]) => (
                          <button
                            key={mode}
                            onClick={() => setViewMode(mode)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                              viewMode === mode
                                ? 'bg-sky-500/20 text-sky-400'
                                : 'text-secondary hover:text-primary'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">{label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Multi-select batch action bar */}
                  {selectedProjects.length > 0 && (
                    <div className="px-4 py-2.5 rounded-xl border border-sky-500/40 bg-sky-500/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-medium text-primary">
                        <span className="font-mono font-bold text-sky-400 mr-1.5">
                          {selectedProjects.length}
                        </span>
                        project{selectedProjects.length === 1 ? '' : 's'} selected
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setSelectedIds(new Set())}
                          className="px-2.5 py-1 rounded-lg text-xs text-secondary hover:text-primary cursor-pointer"
                        >
                          Clear Selection
                        </button>
                        <button
                          onClick={() =>
                            setCleanModalState({
                              open: true,
                              title: `Flutter Clean (${selectedProjects.length} Selected)`,
                              projects: selectedProjects,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Clean Selected
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Project Views */}
                  {sortedProjects.length === 0 ? (
                    <div className="py-16 rounded-xl surface-card text-center space-y-2">
                      <div className="text-sm font-medium text-primary">
                        No Flutter projects match the current filters.
                      </div>
                      <div className="text-xs text-muted">
                        Try clearing your search query or adjusting sidebar filters.
                      </div>
                    </div>
                  ) : viewMode === 'grid' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                      {sortedProjects.map((project) => (
                        <ProjectCard
                          key={project.id}
                          project={project}
                          availableEditors={availableEditors}
                          selected={selectedIds.has(project.id)}
                          cleaning={cleaningIds.has(project.id)}
                          onToggleSelect={handleToggleSelect}
                          onInspect={handleInspect}
                          onClean={handleSingleClean}
                          onOpenPath={(p, action) => void handleOpenPath(p, action)}
                        />
                      ))}
                    </div>
                  ) : viewMode === 'table' ? (
                    <ProjectTable
                      projects={sortedProjects}
                      availableEditors={availableEditors}
                      selectedIds={selectedIds}
                      cleaningIds={cleaningIds}
                      sortKey={sortKey}
                      sortDir={sortDir}
                      onSort={handleSort}
                      onToggleSelect={handleToggleSelect}
                      onToggleSelectAll={handleToggleSelectAllVisible}
                      onInspect={handleInspect}
                      onClean={handleSingleClean}
                      onOpenPath={(p, action) => void handleOpenPath(p, action)}
                    />
                  ) : (
                    <GroupedView
                      projects={sortedProjects}
                      availableEditors={availableEditors}
                      selectedIds={selectedIds}
                      cleaningIds={cleaningIds}
                      onToggleSelect={handleToggleSelect}
                      onInspect={handleInspect}
                      onClean={handleSingleClean}
                      onCleanGroup={(items, label) =>
                        setCleanModalState({
                          open: true,
                          title: `Clean Folder: ${label}`,
                          projects: items,
                        })
                      }
                      onOpenPath={(p, action) => void handleOpenPath(p, action)}
                    />
                  )}
                </div>
              </div>
            </>
          )}
        </main>
      )}

      {/* Slide-over Project Inspector */}
      <ProjectDrawer
        key={inspectedProject?.id ?? 'closed'}
        project={inspectedProject}
        systemFlutter={systemFlutter}
        availableEditors={availableEditors}
        cleaning={inspectedProject ? cleaningIds.has(inspectedProject.id) : false}
        refreshing={inspectedProject ? refreshingId === inspectedProject.id : false}
        discardingNoise={inspectedProject ? discardingNoiseId === inspectedProject.id : false}
        cleanResult={drawerCleanResult}
        onClose={() => setInspectedProject(null)}
        onClean={handleSingleClean}
        onRefresh={handleRefreshProject}
        onDiscardPhantom={(p) => void handleDiscardPhantomProject(p)}
        onSetFilemodeFalse={(p) => void handleSetFilemodeFalse(p)}
        onOpenPath={(p, action) => void handleOpenPath(p, action)}
      />

      {/* Global Safe CRLF / Mode Cleanup Modal */}
      <PhantomCleanupModal
        open={phantomModalOpen}
        rootPath={rootPath}
        projects={projects}
        onClose={() => setPhantomModalOpen(false)}
        onProjectsUpdated={handleProjectsUpdated}
      />

      {/* Root Folder Picker Modal */}
      <RootPickerModal
        open={rootPickerOpen}
        currentRoot={rootPath}
        recentRoots={recentRoots}
        onClose={() => setRootPickerOpen(false)}
        onSelectRoot={handleSelectRoot}
      />

      {/* Batch Flutter Clean Modal */}
      <CleanModal
        open={cleanModalState.open}
        title={cleanModalState.title}
        targetProjects={cleanModalState.projects}
        onClose={() => setCleanModalState((s) => ({ ...s, open: false }))}
        onProjectCleaned={handleProjectCleanedInBatch}
        onAllDone={() => {
          showToast('Batch flutter clean finished.', 'success');
        }}
      />

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl shadow-xl border text-xs font-medium backdrop-blur-md ${
            toast.tone === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-200'
              : toast.tone === 'error'
              ? 'bg-rose-950/90 border-rose-500/40 text-rose-200'
              : 'bg-[var(--bg-elevated)]/95 border-strong text-primary'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
export default App;
