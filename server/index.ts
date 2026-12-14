import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Response } from 'express';
import { detectAvailableEditors, openProjectWith } from './editors.js';
import { browseDirectory, isDirectory } from './fsBrowser.js';
import {
  discardVerifiedPhantomChanges,
  setCoreFilemodeFalse,
  type DiscardPhantomResult,
} from './gitInspector.js';
import {
  findFlutterExecutable,
  getSystemFlutterInfo,
  runFlutterCleanOnProject,
  type CleanProjectResult,
} from './flutterRunner.js';
import { inspectSingleProject, scanFlutterProjects } from './scanner.js';
import type { ScanResponse } from './types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '4mb' }));

interface CleanJobEvent {
  type: 'job-start' | 'project-start' | 'project-done' | 'job-done' | 'job-cancelled';
  payload: unknown;
}

interface CleanJob {
  id: string;
  total: number;
  completed: number;
  succeeded: number;
  failed: number;
  totalFreedBytes: number;
  done: boolean;
  cancelled: boolean;
  abortController: AbortController;
  events: CleanJobEvent[];
  clients: Set<Response>;
}

const cleanJobs = new Map<string, CleanJob>();

function emitJobEvent(job: CleanJob, event: CleanJobEvent) {
  job.events.push(event);
  const serialized = `event: ${event.type}\ndata: ${JSON.stringify(event.payload)}\n\n`;
  for (const res of job.clients) {
    res.write(serialized);
  }
}

app.get('/api/health', async (_req, res) => {
  const [systemFlutter, availableEditors] = await Promise.all([
    getSystemFlutterInfo(),
    detectAvailableEditors(),
  ]);
  res.json({
    ok: true,
    platform: process.platform,
    systemFlutter,
    availableEditors,
  });
});

app.get('/api/browse', async (req, res) => {
  try {
    const requestedPath = typeof req.query.path === 'string' ? req.query.path : undefined;
    const result = await browseDirectory(requestedPath);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.get('/api/scan', async (req, res) => {
  const rootPath = typeof req.query.rootPath === 'string' ? req.query.rootPath.trim() : '';
  if (!rootPath) {
    res.status(400).json({ error: 'rootPath query parameter is required.' });
    return;
  }

  try {
    const started = Date.now();
    const [systemFlutter, projects] = await Promise.all([
      getSystemFlutterInfo(),
      scanFlutterProjects(rootPath),
    ]);
    const payload: ScanResponse = {
      rootPath: path.resolve(rootPath),
      scannedAt: new Date().toISOString(),
      durationMs: Date.now() - started,
      systemFlutter,
      projects,
    };
    res.json(payload);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/project/refresh', async (req, res) => {
  const { rootPath, projectPath } = req.body as { rootPath?: string; projectPath?: string };
  if (!rootPath || !projectPath) {
    res.status(400).json({ error: 'rootPath and projectPath are required.' });
    return;
  }
  try {
    const project = await inspectSingleProject(rootPath, projectPath);
    if (!project) {
      res.status(404).json({ error: 'Flutter project not found at path.' });
      return;
    }
    res.json({ project });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message });
  }
});

app.post('/api/clean/single', async (req, res) => {
  const { rootPath, projectPath } = req.body as { rootPath?: string; projectPath?: string };
  if (!projectPath || !(await isDirectory(projectPath))) {
    res.status(400).json({ error: 'Valid projectPath is required.' });
    return;
  }

  const result = await runFlutterCleanOnProject(projectPath);
  const project = rootPath ? await inspectSingleProject(rootPath, projectPath) : null;
  res.json({ result, project });
});

app.post('/api/clean/start', async (req, res) => {
  const { projectPaths, concurrency } = req.body as {
    projectPaths?: string[];
    concurrency?: number;
  };

  if (!Array.isArray(projectPaths) || projectPaths.length === 0) {
    res.status(400).json({ error: 'projectPaths must be a non-empty array.' });
    return;
  }

  const workersCount = Math.min(Math.max(Number(concurrency) || 3, 1), 6);
  const jobId = crypto.randomUUID();
  const job: CleanJob = {
    id: jobId,
    total: projectPaths.length,
    completed: 0,
    succeeded: 0,
    failed: 0,
    totalFreedBytes: 0,
    done: false,
    cancelled: false,
    abortController: new AbortController(),
    events: [],
    clients: new Set(),
  };
  cleanJobs.set(jobId, job);

  // Return jobId right away and run queue asynchronously
  res.json({ jobId, total: job.total });

  const flutterExe = await findFlutterExecutable();
  const startedAt = Date.now();
  emitJobEvent(job, {
    type: 'job-start',
    payload: { jobId, total: job.total, concurrency: workersCount },
  });

  let nextIdx = 0;
  const runWorker = async (workerId: number) => {
    while (!job.cancelled) {
      const idx = nextIdx++;
      if (idx >= projectPaths.length) break;
      const projectPath = projectPaths[idx];

      emitJobEvent(job, {
        type: 'project-start',
        payload: { projectPath, workerId, index: idx },
      });

      const result: CleanProjectResult = await runFlutterCleanOnProject(
        projectPath,
        flutterExe,
        job.abortController.signal
      );

      job.completed++;
      if (result.success) {
        job.succeeded++;
        job.totalFreedBytes += result.freedBytes;
      } else {
        job.failed++;
      }

      emitJobEvent(job, {
        type: 'project-done',
        payload: {
          ...result,
          completed: job.completed,
          total: job.total,
          succeeded: job.succeeded,
          failed: job.failed,
          totalFreedBytes: job.totalFreedBytes,
        },
      });
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(workersCount, projectPaths.length) }, (_, i) => runWorker(i + 1))
  );

  job.done = true;
  emitJobEvent(job, {
    type: job.cancelled ? 'job-cancelled' : 'job-done',
    payload: {
      jobId,
      total: job.total,
      completed: job.completed,
      succeeded: job.succeeded,
      failed: job.failed,
      totalFreedBytes: job.totalFreedBytes,
      durationMs: Date.now() - startedAt,
    },
  });

  for (const client of job.clients) {
    client.end();
  }
  job.clients.clear();

  // Clean up job history after 10 minutes
  setTimeout(() => cleanJobs.delete(jobId), 10 * 60 * 1000);
});

app.get('/api/clean/stream/:jobId', (req, res) => {
  const job = cleanJobs.get(req.params.jobId);
  if (!job) {
    res.status(404).json({ error: 'Clean job not found.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  // Replay buffered events so client never misses early updates
  for (const ev of job.events) {
    res.write(`event: ${ev.type}\ndata: ${JSON.stringify(ev.payload)}\n\n`);
  }

  if (job.done) {
    res.end();
    return;
  }

  job.clients.add(res);
  req.on('close', () => {
    job.clients.delete(res);
  });
});

app.post('/api/clean/cancel', (req, res) => {
  const { jobId } = req.body as { jobId?: string };
  const job = jobId ? cleanJobs.get(jobId) : undefined;
  if (!job) {
    res.status(404).json({ error: 'Clean job not found.' });
    return;
  }
  job.cancelled = true;
  job.abortController.abort();
  res.json({ ok: true });
});

app.post('/api/git/discard-phantom', async (req, res) => {
  const { rootPath, projectPaths, includeCrlf, includeMode, onlyFiles } = req.body as {
    rootPath?: string;
    projectPaths?: string[];
    includeCrlf?: boolean;
    includeMode?: boolean;
    onlyFiles?: string[];
  };

  if (!rootPath || !Array.isArray(projectPaths) || projectPaths.length === 0) {
    res.status(400).json({ error: 'rootPath and projectPaths are required.' });
    return;
  }

  const results: DiscardPhantomResult[] = [];
  const updatedProjects = [];

  for (const projectPath of projectPaths) {
    if (!(await isDirectory(projectPath))) continue;
    const result = await discardVerifiedPhantomChanges(projectPath, {
      includeCrlf: includeCrlf ?? true,
      includeMode: includeMode ?? true,
      onlyFiles,
    });
    results.push(result);
    const refreshed = await inspectSingleProject(rootPath, projectPath);
    if (refreshed) updatedProjects.push(refreshed);
  }

  const totalDiscarded = results.reduce((acc, r) => acc + r.discardedFiles.length, 0);
  const totalSkipped = results.reduce((acc, r) => acc + r.skippedRealFiles.length, 0);

  res.json({ results, updatedProjects, totalDiscarded, totalSkipped });
});

app.post('/api/git/set-filemode-false', async (req, res) => {
  const { rootPath, projectPath } = req.body as { rootPath?: string; projectPath?: string };
  if (!rootPath || !projectPath || !(await isDirectory(projectPath))) {
    res.status(400).json({ error: 'Valid rootPath and projectPath are required.' });
    return;
  }

  try {
    await setCoreFilemodeFalse(projectPath);
    const project = await inspectSingleProject(rootPath, projectPath);
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.post('/api/open', async (req, res) => {
  const { targetPath, action } = req.body as { targetPath?: string; action?: string };
  if (!targetPath || !(await isDirectory(targetPath))) {
    res.status(400).json({ error: 'Valid directory path is required.' });
    return;
  }

  try {
    await openProjectWith(targetPath, action || 'folder');
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// Serve built frontend in production or when dist exists
const distDir = path.resolve(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

function checkPortAvailable(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once('error', () => resolve(false));
    tester.once('listening', () => {
      tester.close(() => resolve(true));
    });
    tester.listen(port, host);
  });
}

async function findAvailablePort(startPort: number, host: string, maxAttempts = 50): Promise<number> {
  for (let offset = 0; offset < maxAttempts; offset++) {
    const candidate = startPort + offset;
    if (await checkPortAvailable(candidate, host)) {
      return candidate;
    }
  }
  return 0; // OS-assigned ephemeral port fallback
}

const HOST = '127.0.0.1';
const PREFERRED_PORT = Number(process.env.PORT) || 4321;

const selectedPort = await findAvailablePort(PREFERRED_PORT, HOST);
const server = app.listen(selectedPort, HOST, () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : selectedPort;
  const fallbackNote =
    actualPort !== PREFERRED_PORT ? ` (port ${PREFERRED_PORT} was in use)` : '';
  console.log(`FlutterDock server listening at http://${HOST}:${actualPort}${fallbackNote}`);
});
