import { appendFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { runNight, type NightRunOptions, type NightState } from './index.js';
import { parseCommand } from '../trial/index.js';
import { createPullRequests, type PullRequestOptions, type PullRequestResult } from '../prs/index.js';

const QUEUE_DIRECTORY = '.temporary-queue';
const QUEUE_STATE_FILE = 'queue.json';
const QUEUE_LOG_FILE = 'night.log.jsonl';
const DEFAULT_HOURS = 6;

export type QueueRepoStatus = 'pending' | 'running' | 'done';
export interface QueueRepo { path: string; status: QueueRepoStatus; testCommand?: string; setupCommand?: string; timeoutMs?: number; }
export interface QueueEntry { path: string; testCommand?: string; setupCommand?: string; timeoutMs?: number; }
export interface QueueState { started: string; hours: number; repos: QueueRepo[]; }
export interface QueueRunOptions {
  hours?: number;
  now?: () => Date;
  night?: Omit<NightRunOptions, 'hours' | 'now' | 'deadline' | 'additionalLogPath' | 'logDetails' | 'testCommand' | 'testTimeoutMs'>;
}

export async function readQueueRepos(queueFile: string): Promise<string[]> {
  return (await readQueueEntries(queueFile)).map((entry) => entry.path);
}

export async function readQueueEntries(queueFile: string): Promise<QueueEntry[]> {
  const content = await readFile(queueFile, 'utf8');
  return content.split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#')).map((line) => parseQueueLine(line, dirname(queueFile)));
}

export function parseQueueLine(line: string, queueDirectory = process.cwd()): QueueEntry {
  const [pathPart, commandPart, minutesPart, setupPart] = line.split('|').map((part) => part.trim());
  const command = commandPart ? parseCommand(commandPart) : undefined;
  const setup = setupPart ? parseCommand(setupPart) : undefined;
  const minutes = minutesPart ? Number(minutesPart) : undefined;
  return {
    path: resolve(queueDirectory, pathPart),
    ...(commandPart ? { testCommand: command?.display ?? commandPart } : {}),
    ...(setupPart ? { setupCommand: setup?.display ?? setupPart } : {}),
    ...(minutes !== undefined && Number.isFinite(minutes) && minutes > 0 ? { timeoutMs: minutes * 60 * 1000 } : {}),
  };
}

export async function runQueue(queueFile: string, options: QueueRunOptions = {}): Promise<QueueState> {
  const queueRoot = join(dirname(queueFile), QUEUE_DIRECTORY);
  const statePath = join(queueRoot, QUEUE_STATE_FILE);
  const logPath = join(queueRoot, QUEUE_LOG_FILE);
  const now = options.now ?? (() => new Date());
  let state = await loadQueueState(statePath);
  if (!state) {
    state = { started: now().toISOString(), hours: options.hours ?? DEFAULT_HOURS, repos: (await readQueueEntries(queueFile)).map((entry) => ({ ...entry, status: 'pending' })) };
    await writeQueueState(statePath, state);
  }
  const deadline = new Date(new Date(state.started).getTime() + state.hours * 60 * 60 * 1000);
  for (const repo of state.repos) {
    if (repo.status === 'done') continue;
    if (repo.status === 'pending' && now().getTime() >= deadline.getTime()) break;
    repo.status = 'running';
    await writeQueueState(statePath, state);
    await queueEvent(logPath, now(), 'repo_started', { repo: repo.path });
    const nightState = await runNight(repo.path, {
      ...(options.night ?? {}),
      now,
      deadline,
      additionalLogPath: logPath,
      logDetails: { repo: repo.path },
      hours: state.hours,
      testCommand: repo.testCommand,
      setupCommand: repo.setupCommand,
      testTimeoutMs: repo.timeoutMs,
      retryWaits: options.night?.retryWaits,
    });
    if (nightState.candidates.every((candidate) => candidate.status === 'done')) {
      repo.status = 'done';
    } else {
      if (nightState.candidates.some((candidate) => candidate.result === undefined && candidate.status === 'pending')) {
        await queueEvent(logPath, now(), 'agent_unavailable', { repo: repo.path });
      }
      await writeQueueState(statePath, state);
      await queueEvent(logPath, now(), 'repo_finished', { repo: repo.path, status: repo.status });
      break;
    }
    await writeQueueState(statePath, state);
    await queueEvent(logPath, now(), 'repo_finished', { repo: repo.path, status: repo.status });
  }
  await writeQueueState(statePath, state);
  return state;
}

export async function createQueuePullRequests(queueFile: string, options: PullRequestOptions = {}): Promise<PullRequestResult[]> {
  const state = await readQueueStateForFile(queueFile);
  const results: PullRequestResult[] = [];
  for (const repo of state.repos) if (repo.status === 'done') results.push(await createPullRequests(repo.path, options));
  return results;
}

export async function readQueueStateForFile(queueFile: string): Promise<QueueState> {
  const path = join(dirname(queueFile), QUEUE_DIRECTORY, QUEUE_STATE_FILE);
  const state = await loadQueueState(path);
  if (!state) throw new Error(`Queue state not found: ${path}`);
  return state;
}

async function loadQueueState(path: string): Promise<QueueState | undefined> {
  try { return JSON.parse(await readFile(path, 'utf8')) as QueueState; } catch { return undefined; }
}

export async function writeQueueState(path: string, state: QueueState): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  await mkdir(dirname(path), { recursive: true });
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

async function queueEvent(path: string, timestamp: Date, event: string, details: Record<string, unknown>): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await appendFile(path, `${JSON.stringify({ timestamp: timestamp.toISOString(), event, ...details })}\n`, 'utf8');
}

export { QUEUE_DIRECTORY, QUEUE_STATE_FILE, QUEUE_LOG_FILE };
