import type {
  BrowseResult,
  CleanProjectResult,
  EditorOption,
  FlutterProject,
  ScanResponse,
  SystemFlutterInfo,
} from './types';

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function getHealth(): Promise<{
  ok: boolean;
  platform: string;
  systemFlutter: SystemFlutterInfo;
  availableEditors: EditorOption[];
}> {
  return fetchJson('/api/health');
}

export async function browseDirectory(dirPath?: string): Promise<BrowseResult> {
  const params = dirPath ? `?path=${encodeURIComponent(dirPath)}` : '';
  return fetchJson(`/api/browse${params}`);
}

export async function scanRootProjects(rootPath: string): Promise<ScanResponse> {
  return fetchJson(`/api/scan?rootPath=${encodeURIComponent(rootPath)}`);
}

export async function refreshSingleProject(
  rootPath: string,
  projectPath: string
): Promise<FlutterProject> {
  const data = await fetchJson<{ project: FlutterProject }>('/api/project/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rootPath, projectPath }),
  });
  return data.project;
}

export async function cleanSingleProject(
  rootPath: string,
  projectPath: string
): Promise<{ result: CleanProjectResult; project: FlutterProject | null }> {
  return fetchJson('/api/clean/single', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rootPath, projectPath }),
  });
}

export async function startBatchClean(
  projectPaths: string[],
  concurrency: number
): Promise<{ jobId: string; total: number }> {
  return fetchJson('/api/clean/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ projectPaths, concurrency }),
  });
}

export async function cancelBatchClean(jobId: string): Promise<void> {
  await fetchJson('/api/clean/cancel', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId }),
  });
}

export async function openPathInSystem(targetPath: string, action: string): Promise<void> {
  await fetchJson('/api/open', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ targetPath, action }),
  });
}

export interface DiscardPhantomResponse {
  results: {
    projectPath: string;
    discardedFiles: string[];
    skippedRealFiles: string[];
    error: string | null;
  }[];
  updatedProjects: FlutterProject[];
  totalDiscarded: number;
  totalSkipped: number;
}

export async function discardPhantomGitChanges(params: {
  rootPath: string;
  projectPaths: string[];
  includeCrlf?: boolean;
  includeMode?: boolean;
  onlyFiles?: string[];
}): Promise<DiscardPhantomResponse> {
  return fetchJson('/api/git/discard-phantom', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
}

export async function setGitFilemodeFalse(
  rootPath: string,
  projectPath: string
): Promise<FlutterProject | null> {
  const data = await fetchJson<{ project: FlutterProject | null }>('/api/git/set-filemode-false', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rootPath, projectPath }),
  });
  return data.project;
}
