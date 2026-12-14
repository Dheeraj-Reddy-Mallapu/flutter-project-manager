export type PlatformKey = 'android' | 'ios' | 'macos' | 'windows' | 'linux' | 'web';

export type GitProvider = 'github' | 'gitlab' | 'bitbucket' | 'azure' | 'other';

export interface PlatformInfo {
  platform: PlatformKey;
  enabled: boolean;
  appName: string | null;
  bundleId: string | null;
  details: Record<string, string>;
}

export interface VersionsInfo {
  appVersion: string | null;
  versionName: string | null;
  versionCode: string | null;
  dartConstraint: string | null;
  dartLockConstraint: string | null;
  flutterConstraint: string | null;
  flutterLockConstraint: string | null;
  fvmFlutterVersion: string | null;
  metadataFlutterChannel: string | null;
  metadataFlutterRevision: string | null;
  dartToolGeneratorVersion: string | null;
  localPropertiesFlutterSdk: string | null;
  gradleVersion: string | null;
  agpVersion: string | null;
  kotlinVersion: string | null;
  javaVersion: string | null;
  compileSdk: string | null;
  minSdk: string | null;
  targetSdk: string | null;
  ndkVersion: string | null;
  iosDeploymentTarget: string | null;
  macosDeploymentTarget: string | null;
}

export interface GitRemote {
  name: string;
  fetchUrl: string;
  pushUrl: string;
  webUrl: string | null;
  provider: GitProvider;
}

export type GitChangeKind = 'crlf-only' | 'mode-only' | 'real';

export interface GitChangedFile {
  code: string;
  path: string;
  status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked' | 'conflicted';
  changeKind: GitChangeKind;
}

export interface GitUnpushedCommit {
  hash: string;
  subject: string;
  date: string;
}

export interface GitLastCommit {
  hash: string;
  subject: string;
  author: string;
  relativeDate: string;
  isoDate: string;
}

export interface GitInfo {
  enabled: boolean;
  ownership: 'own' | 'parent' | 'none';
  repoRoot: string | null;
  mode: 'online' | 'local' | 'none';
  primaryProvider: GitProvider | null;
  branch: string | null;
  upstream: string | null;
  remotes: GitRemote[];
  aheadCount: number;
  behindCount: number;
  hasUnpushed: boolean;
  unpushedCommits: GitUnpushedCommit[];
  hasUncommitted: boolean;
  stagedCount: number;
  modifiedCount: number;
  untrackedCount: number;
  phantomOnlyCount: number;
  crlfOnlyCount: number;
  modeOnlyCount: number;
  realChangedCount: number;
  onlyPhantomChanges: boolean;
  changedFiles: GitChangedFile[];
  lastCommit: GitLastCommit | null;
  error: string | null;
}

export type ProjectKind = 'app' | 'plugin' | 'package' | 'module' | 'dart';

export interface DependencyInfo {
  name: string;
  section: 'dependencies' | 'dev_dependencies' | 'dependency_overrides';
  constraint: string;
  resolvedVersion: string | null;
  source: 'hosted' | 'sdk' | 'git' | 'path' | 'other';
  detail: string | null;
}

export interface FlutterProject {
  id: string;
  folderName: string;
  packageName: string;
  description: string | null;
  repositoryUrl: string | null;
  path: string;
  relativePath: string;
  category: string;
  categoryParts: string[];
  projectKind: ProjectKind;
  platforms: PlatformInfo[];
  versions: VersionsInfo;
  dependenciesCount: number;
  devDependenciesCount: number;
  transitiveDependenciesCount: number;
  dependencies: DependencyInfo[];
  hasBuildDir: boolean;
  buildDirSizeBytes: number;
  lastModifiedIso: string;
  git: GitInfo;
}

export interface EditorOption {
  id: string;
  label: string;
  installed: boolean;
}

export interface SystemFlutterInfo {
  executable: string | null;
  flutterVersion: string | null;
  channel: string | null;
  dartVersion: string | null;
  frameworkRevision: string | null;
}

export interface DirectoryEntry {
  name: string;
  path: string;
  hasPubspec: boolean;
  hasChildren: boolean;
}

export interface BrowseResult {
  currentPath: string;
  parentPath: string | null;
  homePath: string;
  quickPaths: { label: string; path: string }[];
  entries: DirectoryEntry[];
}

export interface ScanResponse {
  rootPath: string;
  scannedAt: string;
  durationMs: number;
  systemFlutter: SystemFlutterInfo;
  projects: FlutterProject[];
}

export interface CleanProjectResult {
  projectPath: string;
  success: boolean;
  freedBytes: number;
  durationMs: number;
  output: string;
}

export type ViewMode = 'grid' | 'table' | 'grouped';
export type SortKey = 'name' | 'category' | 'buildSize' | 'dirty' | 'modified' | 'version';
export type SortDir = 'asc' | 'desc';

export type GitFilter =
  | 'all'
  | 'attention'
  | 'real-dirty'
  | 'uncommitted'
  | 'phantom'
  | 'unpushed'
  | 'online'
  | 'github'
  | 'gitlab'
  | 'local'
  | 'none';

export interface FilterState {
  category: string | null; // null = all, exact category or prefix
  gitFilter: GitFilter;
  platform: PlatformKey | null;
  projectKind: ProjectKind | null;
  onlyCleanable: boolean;
}
