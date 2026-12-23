import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { NightState } from '../night/index.js';
import { readQualityGate } from '../gate/index.js';
import { writeState } from '../night/index.js';

export interface MergeOptions {
  readGate?: (key: string, n: number) => Promise<{ status: 'passed' | 'failed' | 'pending'; reason?: string }>; 
  runGh?: (cmd: string, args: string[]) => Promise<{ stdout: string; stderr: string }>; 
}

export async function mergeIfGatePassed(stateDir: string, prNumber: number, key: string, options: MergeOptions = {}): Promise<{ merged: boolean; reason?: string; url?: string }> {
  const statePath = join(stateDir, '.temporary', 'night.json');
  const state = JSON.parse(await readFile(statePath, 'utf8')) as NightState;
  const candidate = state.candidates.find((c) => c.pr?.number === prNumber);
  if (!candidate) return { merged: false, reason: `No pull request ${prNumber} in this night's state.` };

  const readGate = options.readGate ?? (async (k: string, n: number) => readQualityGate(k, n));
  const gate = await readGate(key, prNumber);
  if (gate.status !== 'passed') return { merged: false, reason: `Not merged: SonarQube gate is ${gate.status}${gate.reason ? `: ${gate.reason}` : ''}.` };

  const execFileAsync = promisify(execFile);
  const runGh = options.runGh ?? (async (cmd: string, args: string[]) => execFileAsync(cmd, args));
  const prUrl = candidate.pr && candidate.pr.url ? candidate.pr.url : String(prNumber);
  await runGh('gh', ['pr', 'merge', prUrl, '--squash']);
  candidate.pr!.merged = true;
  await writeState(statePath, state);
  return { merged: true, url: prUrl };
}
