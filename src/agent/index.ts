import { execFile } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { WorkaroundRecord } from '../finder/types.js';
import type { IssueResult } from '../issues/index.js';

const execFileAsync = promisify(execFile);
export const AGENT_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_MODEL = 'gpt-5.6-terra';
const DEFAULT_BACKEND = 'openai';
const CONTEXT_LINES = 40;
export const REMOVER_SPEC_PATH = fileURLToPath(new URL('../../agents/remover/omega.agent.json', import.meta.url));

export interface AgentCandidate {
  record: WorkaroundRecord;
  issue: IssueResult & { title?: string };
}

export type AgentAnswer =
  | { kind: 'diff'; diff: string }
  | { kind: 'plan'; plan: string }
  | { kind: 'keep'; reason: string }
  | { kind: 'unusable'; reason: string }
  | { kind: 'failed'; reason: string };

export type AgentRunner = (root: string, candidate: AgentCandidate) => Promise<AgentAnswer>;

export async function ensureRemoverAgentReady(): Promise<void> {
  try {
    await access(REMOVER_SPEC_PATH);
  } catch {
    throw new Error('Remover agent unavailable: spec file is missing.');
  }
  try {
    await execFileAsync('omega', ['--version'], { encoding: 'utf8', timeout: 10_000 });
  } catch {
    throw new Error('Remover agent unavailable: omega --version failed.');
  }
}

export async function runRemoverAgent(root: string, candidate: AgentCandidate): Promise<AgentAnswer> {
  const input = await buildAgentInput(root, candidate);
  const backend = process.env.TEMPORARY_BACKEND ?? DEFAULT_BACKEND;
  const model = process.env.TEMPORARY_MODEL ?? DEFAULT_MODEL;
  try {
    const result = await execFileAsync('omega', [
      'run', '--spec', REMOVER_SPEC_PATH, '--backend', backend, '--model', model, '--input', input,
    ], { cwd: root, encoding: 'utf8', timeout: AGENT_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
    return parseAgentAnswer(result.stdout);
  } catch (error) {
    const value = error as { stderr?: string; message?: string };
    const sanitize = (reason: string): string => reason.replace(input, '').trim();
    const stderrLines = typeof value.stderr === 'string' ? value.stderr.split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
    const lastStderrLine = stderrLines.length > 0 ? sanitize(stderrLines[stderrLines.length - 1]) : '';
    const reason = (lastStderrLine || sanitize(value.message ?? '') || 'agent failed').slice(0, 200);
    const isProcessError = Boolean(value.stderr || value.message);
    if (isProcessError) {
      return { kind: 'failed', reason };
    }
    return { kind: 'unusable', reason };
  }
}

export async function buildAgentInput(root: string, candidate: AgentCandidate): Promise<string> {
  const { record, issue } = candidate;
  const content = await readFile(join(root, record.file), 'utf8');
  const lines = content.split(/\r?\n/);
  const start = Math.max(1, record.line - CONTEXT_LINES);
  const end = Math.min(lines.length, record.line + CONTEXT_LINES);
  const numbered = lines.slice(start - 1, end).map((line, index) => `${start + index}: ${line}`).join('\n');
  return [
    `Workaround comment:\n${record.comment}`,
    `Linked issue:\nTitle: ${issue.title ?? '(unknown)'}\nState: ${issue.classification}\nClosed date: ${issue.closed_at ?? '(unknown)'}`,
    `File: ${record.file}\nCode (lines ${start}-${end}):\n${numbered}`,
  ].join('\n\n');
}

export function parseAgentAnswer(answer: string): AgentAnswer {
  const text = answer.trim();
  const keep = text.match(/^KEEP:\s*(.+)$/m);
  if (keep && text.split(/\r?\n/).length === 1) return { kind: 'keep', reason: keep[1].trim() };
  const planIndex = text.indexOf('PLAN:');
  if (planIndex >= 0) {
    const plan = text.slice(planIndex + 5).trim();
    return { kind: 'plan', plan };
  }
  const diffIndex = text.indexOf('diff --git ');
  if (diffIndex >= 0) {
    let diff = text.slice(diffIndex).trim();
    diff = diff.replace(/\r?\n```\s*$/, '');
    diff = `${diff.replace(/\r?\n+$/, '')}\n`;
    return { kind: 'diff', diff };
  }
  return { kind: 'unusable', reason: 'agent did not return a diff, PLAN or KEEP line' };
}
