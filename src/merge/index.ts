import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NightState } from '../night/index.js';

export interface MergeOptions {
  readGate?: (key: string, n: number) => Promise<{ status: 'passed' | 'failed' | 'pending'; reason?: string }>; 
  runGh?: (cmd: string, args: string[]) => Promise<{ stdout: string; stderr: string }>; 
}

export async function mergeIfGatePassed(stateDir: string, prNumber: number, key: string, options: MergeOptions = {}): Promise<{ merged: boolean; reason?: string }> {
  const statePath = join(stateDir, '.temporary', 'night.json');
  const state = JSON.parse(await readFile(statePath, 'utf8')) as NightState;
  const candidate = state.candidates.find((c) => c.pr?.number === prNumber);
  if (!candidate) return { merged: false, reason: `No pull request ${prNumber} in this night's state.` };

  const readGate = options.readGate ?? ((k: string, n: number) => Promise.reject(new Error('no readGate')));
  const gate = await readGate(key, prNumber);
  if (gate.status !== 'passed') return { merged: false, reason: `Not merged: SonarQube gate is ${gate.status}${gate.reason ? `: ${gate.reason}` : ''}.` };

  const runGh = options.runGh ?? ((cmd: string, args: string[]) => Promise.reject(new Error('no runGh')));
  const prUrl = candidate.pr && candidate.pr.url ? candidate.pr.url : String(prNumber);
  await runGh('gh', ['pr', 'merge', prUrl, '--squash']);
  if (!candidate.pr) candidate.pr = { branch: '' } as any;
  (candidate.pr as any).merged = true;
  await writeFile(statePath, JSON.stringify(state, null, 2) + '\n', 'utf8');
  return { merged: true };
}
