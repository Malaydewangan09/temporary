import { appendFile, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { findWorkarounds } from '../finder/index.js';
import type { WorkaroundRecord } from '../finder/types.js';
import { createIssueChecker, type IssueResult } from '../issues/index.js';
import { runTirionEditor, type EditorAnswer } from '../editor/index.js';
import { getWorkaroundAge, type WorkaroundAge } from '../age/index.js';
import { ensureRemoverAgentReady, runRemoverAgent, type AgentAnswer, type AgentCandidate, type AgentRunner } from '../agent/index.js';
import { runRemovalTest, type TrialResult } from '../trial/index.js';

const STATE_DIRECTORY = '.temporary';
const STATE_FILE = 'night.json';
const LOG_FILE = 'night.log.jsonl';
const DEFAULT_HOURS = 6;
const HEARTBEAT_MS = 5 * 60 * 1000;

type CandidateStatus = 'pending' | 'done';
export interface NightCandidate {
  id: string;
  record: WorkaroundRecord;
  issue: IssueResult;
  status: CandidateStatus;
  result?: NightResult;
  pr?: PullRequestState;
}

export interface NightResult {
  status: 'removable' | 'needed' | 'inconclusive' | 'keep' | 'unusable';
  reason?: string;
  agentDiff?: string;
  plan?: string;
  appliedDiff?: string;
  applyMode?: 'exact' | 'recount' | 'loose' | 'zero-context';
  age: WorkaroundAge;
  testCommand?: string;
  baselineDurationMs?: number;
  patchedDurationMs?: number;
  failingOutput?: string;
}

export interface PullRequestState {
  branch: string;
  url?: string;
  number?: number;
  gate?: { status: 'passed' | 'failed' | 'pending'; reason?: string };
  merged?: boolean;
}

export interface NightState {
  started: string;
  finished?: string;
  hours: number;
  candidates: NightCandidate[];
  stoppedReason?: 'agent_unavailable';
}

export interface NightRunOptions {
  hours?: number;
  now?: () => Date;
  find?: typeof findWorkarounds;
  check?: (record: WorkaroundRecord) => Promise<IssueResult>;
  age?: typeof getWorkaroundAge;
  agent?: AgentRunner;
  removalTest?: (root: string, diff: string, expectedPath: string) => Promise<TrialResult>;
  testCommand?: string;
  setupCommand?: string;
  testTimeoutMs?: number;
  deadline?: Date;
  additionalLogPath?: string;
  logDetails?: Record<string, unknown>;
  retryWaits?: number[];
  editor?: (root: string, file: string, plan: string) => Promise<EditorAnswer>;
}

export async function runNight(root: string, options: NightRunOptions = {}): Promise<NightState> {
  const now = options.now ?? (() => new Date());
  const statePath = join(root, STATE_DIRECTORY, STATE_FILE);
  const logPath = join(root, STATE_DIRECTORY, LOG_FILE);
  const state = await loadState(statePath);
  if (state) await logEvent(logPath, now(), 'resumed', {}, options);
  const active = state ?? await createState(root, options, now, statePath, logPath);
  if (!state) await logEvent(logPath, now(), 'started', { hours: active.hours }, options);
  if (!options.agent && active.candidates.some((candidate) => candidate.status !== 'done')) await ensureRemoverAgentReady();

  for (const candidate of active.candidates) {
    if (candidate.status === 'done') continue;
    if (options.deadline ? now().getTime() >= options.deadline.getTime() : elapsedHours(active.started, now()) >= active.hours) break;
    await logEvent(logPath, now(), 'candidate_started', { candidateId: candidate.id }, options);

    const age = await (options.age ?? getWorkaroundAge)(root, candidate.record, candidate.issue.closed_at, now());
    const agent = options.agent ?? runRemoverAgent;
    const retryWaits = options.retryWaits ?? [60_000, 120_000, 240_000];
    const isRateLimit = (reason?: string) => {
      if (!reason) return false;
      const lower = reason.toLowerCase();
      return lower.includes('429') || lower.includes('rate limit');
    };
    let answer: AgentAnswer | undefined;
    let attempts = 0;
    let lastDurationMs = 0;
    let lastPlanForResult: string | undefined = undefined;

    while (true) {
      const agentStarted = Date.now();
      const currentAgentAnswer = await agent(root, { record: candidate.record, issue: candidate.issue });
      let currentAnswer = currentAgentAnswer;

      // If the agent returned a plan, hand off to the Tirion editor and include that step in this attempt
      if (currentAgentAnswer.kind === 'plan') {
        await logEvent(logPath, now(), 'handoff', { candidateId: candidate.id, from: 'omega', to: 'tirion' }, options);
        const editorRunner = options.editor ?? runTirionEditor;
        const editorStart = Date.now();
        const editorResult = await editorRunner(root, candidate.record.file, currentAgentAnswer.plan);
        const editorDuration = Date.now() - editorStart;
        await logEvent(logPath, now(), 'tirion_finished', { candidateId: candidate.id, kind: editorResult.kind, durationMs: editorDuration }, options);

        if (editorResult.kind === 'failed') {
          currentAnswer = { kind: 'failed', reason: editorResult.reason };
        } else if (editorResult.kind === 'unusable') {
          currentAnswer = { kind: 'unusable', reason: editorResult.reason };
          lastPlanForResult = currentAgentAnswer.plan;
        } else if (editorResult.kind === 'diff') {
          currentAnswer = { kind: 'diff', diff: editorResult.diff };
          lastPlanForResult = currentAgentAnswer.plan;
        }
      }

      lastDurationMs = Date.now() - agentStarted;
      attempts++;

      let isRate = false;
      if (currentAnswer.kind === 'failed') {
        isRate = isRateLimit(currentAnswer.reason);
      }
      const limit = isRate ? Infinity : retryWaits.length;

      if (currentAnswer.kind === 'failed' && attempts <= limit) {
        const waitMs = isRate ? (options.retryWaits ? retryWaits[Math.min(attempts, retryWaits.length) - 1] : 300_000) : retryWaits[Math.min(attempts, retryWaits.length) - 1];
        await logEvent(logPath, now(), 'agent_retry', {
          candidateId: candidate.id,
          attempt: attempts,
          reason: currentAnswer.kind === 'failed' ? currentAnswer.reason : undefined,
        }, options);

        const deadlineTime = options.deadline ? options.deadline.getTime() : new Date(active.started).getTime() + active.hours * 60 * 60 * 1000;
        const nowTime = now().getTime();
        if (nowTime + waitMs >= deadlineTime || elapsedHours(active.started, now()) * 60 * 60 * 1000 + waitMs >= active.hours * 60 * 60 * 1000) {
          answer = currentAnswer;
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, waitMs));
        continue;
      }

      answer = currentAnswer;
      break;
    }

    await logEvent(logPath, now(), 'agent_answered', {
      candidateId: candidate.id,
      kind: answer.kind,
      durationMs: lastDurationMs,
      ...(answer.kind === 'unusable' || answer.kind === 'failed' ? { reason: answer.reason } : {}),
    }, options);

    if (answer.kind === 'failed') {
      await logEvent(logPath, now(), 'agent_unavailable', { candidateId: candidate.id, reason: answer.reason }, options);
      active.stoppedReason = 'agent_unavailable';
      await writeState(statePath, active);
      return active;
    }

    candidate.result = await makeResult(root, candidate, answer, age, options, logPath, now, lastPlanForResult);
    candidate.status = 'done';
    await writeState(statePath, active);
  }
  const finished = now().toISOString();
  active.finished = finished;
  await writeState(statePath, active);
  await logEvent(logPath, now(), 'finished', { completed: active.candidates.filter((candidate) => candidate.status === 'done').length }, options);
  return active;
}

async function createState(root: string, options: NightRunOptions, now: () => Date, statePath: string, logPath: string): Promise<NightState> {
  const records = await (options.find ?? findWorkarounds)(root);
  const check = options.check ?? createIssueChecker();
  const fixed: NightCandidate[] = [];
  for (const record of records) {
    const issue = await check(record);
    if (issue.classification !== 'fixed') continue;
    fixed.push({ id: candidateId(record), record, issue, status: 'pending' });
  }
  const state: NightState = { started: now().toISOString(), hours: options.hours ?? DEFAULT_HOURS, candidates: fixed };
  await writeState(statePath, state);
  await mkdir(join(root, STATE_DIRECTORY), { recursive: true });
  return state;
}

async function makeResult(root: string, candidate: NightCandidate, answer: AgentAnswer, age: WorkaroundAge, options: NightRunOptions, logPath: string, now: () => Date, extraPlan?: string): Promise<NightResult> {
  if (answer.kind === 'keep') return { status: 'keep', reason: answer.reason, age, plan: (extraPlan ?? undefined) };
  if (answer.kind === 'unusable') return { status: 'unusable', reason: answer.reason, age, plan: (extraPlan ?? undefined) };
  if (answer.kind === 'failed') throw new Error(`Unexpected failed answer in makeResult: ${answer.reason}`);
  const test = options.removalTest ?? (async (directory: string, diff: string, expectedPath: string) => runRemovalTest(directory, diff, options.testCommand, {
    expectedPath,
    timeoutMs: options.testTimeoutMs,
    setupCommand: options.setupCommand,
    onSetupFinished: (phase, durationMs) => logEvent(logPath, now(), 'setup_finished', { candidateId: candidate.id, phase, durationMs }, options),
  }));
  const heartbeat = setInterval(() => { void logEvent(logPath, now(), 'heartbeat', { candidateId: candidate.id }, options); }, HEARTBEAT_MS);
  try {
    if (answer.kind !== 'diff') throw new Error(`Unexpected answer kind in makeResult: ${answer.kind}`);
    const trial = await test(root, answer.diff, candidate.record.file);
    const commentOnly = trial.status === 'removable' && isCommentOnlyRemoval(trial.appliedDiff);
    await logEvent(logPath, now(), 'test_result', { candidateId: candidate.id, status: commentOnly ? 'keep' : trial.status }, options);
    return {
      status: commentOnly ? 'keep' : trial.status,
      reason: commentOnly ? 'only a reference comment, nothing to remove' : trial.reason,
      agentDiff: answer.diff,
      plan: (extraPlan ?? undefined),
      appliedDiff: trial.appliedDiff,
      applyMode: trial.applyMode,
      age,
      testCommand: trial.testCommand,
      baselineDurationMs: trial.baselineDurationMs,
      patchedDurationMs: trial.patchedDurationMs,
      failingOutput: trial.failingOutput,
    };
  } finally {
    clearInterval(heartbeat);
  }
}

async function loadState(path: string): Promise<NightState | undefined> {
  try {
    const { readFile } = await import('node:fs/promises');
    return JSON.parse(await readFile(path, 'utf8')) as NightState;
  } catch {
    return undefined;
  }
}

export async function writeState(path: string, state: NightState): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  await rename(temporary, path);
}

async function logEvent(path: string, timestamp: Date, event: string, details: Record<string, unknown> = {}, options?: NightRunOptions): Promise<void> {
  const line = `${JSON.stringify({ timestamp: timestamp.toISOString(), event, ...details, ...(options?.logDetails ?? {}) })}\n`;
  await mkdir(join(path, '..'), { recursive: true });
  await appendFile(path, line, 'utf8');
  if (options?.additionalLogPath) {
    await mkdir(join(options.additionalLogPath, '..'), { recursive: true });
    await appendFile(options.additionalLogPath, line, 'utf8');
  }
}

function candidateId(record: WorkaroundRecord): string {
  return `${record.file}:${record.line}:${record.owner}/${record.repo}/${record.kind}/${record.number}`;
}

function elapsedHours(started: string, now: Date): number {
  const start = new Date(started).getTime();
  return Number.isNaN(start) ? 0 : Math.max(0, now.getTime() - start) / (60 * 60 * 1000);
}

function isCommentOnlyRemoval(diff?: string): boolean {
  if (!diff) return false;
  const removed = diff.split(/\r?\n/).filter((line) => line.startsWith('-') && !line.startsWith('---')).map((line) => line.slice(1).trim());
  const added = diff.split(/\r?\n/).filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1).trim());
  return removed.length > 0 && added.length === 0 && removed.every((line) => line === '' || /^(?:\/\/|#|\/\*|\*|\*\/|<!--)/.test(line));
}

export { DEFAULT_HOURS, HEARTBEAT_MS };
