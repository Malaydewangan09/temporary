import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { WorkaroundRecord } from '../finder/types.js';
import type { IssueResult } from '../issues/index.js';

const execFileAsync = promisify(execFile);
export const AGENT_TIMEOUT_MS = 5 * 60 * 1000;
const DEFAULT_MODEL = 'gpt-5.6-terra';
const CONTEXT_LINES = 40;

export interface AgentCandidate {
  record: WorkaroundRecord;
  issue: IssueResult & { title?: string };
}

export type AgentAnswer =
  | { kind: 'diff'; diff: string }
  | { kind: 'keep'; reason: string }
  | { kind: 'unusable'; reason: string };

export type AgentRunner = (root: string, candidate: AgentCandidate) => Promise<AgentAnswer>;

export async function runRemoverAgent(root: string, candidate: AgentCandidate): Promise<AgentAnswer> {
  const input = await buildAgentInput(root, candidate);
  const spec = join(root, 'agents/remover/omega.agent.json');
  try {
    const result = await execFileAsync('omega', [
      'run', '--spec', spec, '--backend', 'openai', '--model', process.env.TEMPORARY_MODEL ?? DEFAULT_MODEL, '--input', input,
    ], { cwd: root, encoding: 'utf8', timeout: AGENT_TIMEOUT_MS, maxBuffer: 1024 * 1024 });
    return parseAgentAnswer(result.stdout);
  } catch (error) {
    const value = error as { killed?: boolean; signal?: string; message?: string };
    return { kind: 'unusable', reason: value.killed || value.signal === 'SIGTERM' ? 'agent timed out' : value.message ?? 'agent failed' };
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
  const diffIndex = text.indexOf('diff --git ');
  if (diffIndex >= 0) {
    let diff = text.slice(diffIndex).trim();
    diff = diff.replace(/\r?\n```\s*$/, '').trim();
    return { kind: 'diff', diff };
  }
  return { kind: 'unusable', reason: 'agent did not return a diff or KEEP line' };
}
