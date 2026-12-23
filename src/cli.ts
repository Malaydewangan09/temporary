#!/usr/bin/env node
import { findWorkarounds } from './finder/index.js';
import { createIssueChecker } from './issues/index.js';
import { readFile } from 'node:fs/promises';
import { runRemovalTest } from './trial/index.js';
import { runNight, writeState } from './night/index.js';
import { createQueuePullRequests, runQueue } from './night/queue.js';
import { createPullRequests } from './prs/index.js';
import { gatePullRequests, readQualityGate } from './gate/index.js';
import { mergeIfGatePassed } from './merge/index.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeMorningLetter, writeQueueMorningLetter } from './letter/index.js';
import type { NightState } from './night/index.js';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';

const directory = process.argv[2];
if (process.argv[2] === 'try') {
  const root = process.argv[3] ? resolve(process.argv[3]) : undefined;
  const patchIndex = process.argv.indexOf('--patch');
  const testIndex = process.argv.indexOf('--test');
  const setupIndex = process.argv.indexOf('--setup');
  if (!root || patchIndex < 0 || !process.argv[patchIndex + 1]) {
    console.error('Usage: temporary try <dir> --patch <file.diff> [--test "<command>"] [--setup "<command>"]');
    process.exitCode = 1;
  } else {
    const patch = await readFile(process.argv[patchIndex + 1], 'utf8');
    const result = await runRemovalTest(root, patch, testIndex >= 0 ? process.argv[testIndex + 1] : undefined, { setupCommand: setupIndex >= 0 ? process.argv[setupIndex + 1] : undefined });
    console.log(JSON.stringify({
      status: result.status,
      reason: result.reason,
      testCommand: result.testCommand,
      baselineDurationMs: result.baselineDurationMs,
      patchedDurationMs: result.patchedDurationMs,
      applyMode: result.applyMode,
    }));
  }
} else if (process.argv[2] === 'night' && process.argv[3] === '--queue') {
  const queueFile = resolve(process.argv[4] ?? '');
  const hoursIndex = process.argv.indexOf('--hours');
  const hours = hoursIndex >= 0 ? Number(process.argv[hoursIndex + 1]) : undefined;
  if (!process.argv[4] || (hoursIndex >= 0 && (!Number.isFinite(hours) || (hours ?? 0) <= 0))) {
    console.error('Usage: temporary night --queue <file> [--hours 6]');
    process.exitCode = 1;
  } else console.log(JSON.stringify(await runQueue(queueFile, { hours })));
} else if (process.argv[2] === 'night' && process.argv[3]) {
  const root = resolve(process.argv[3]);
  const hoursIndex = process.argv.indexOf('--hours');
  const hours = hoursIndex >= 0 ? Number(process.argv[hoursIndex + 1]) : undefined;
  const testIndex = process.argv.indexOf('--test');
  const setupIndex = process.argv.indexOf('--setup');
  const testCommand = testIndex >= 0 ? process.argv[testIndex + 1] : undefined;
  const setupCommand = setupIndex >= 0 ? process.argv[setupIndex + 1] : undefined;
  if (hoursIndex >= 0 && (!Number.isFinite(hours) || (hours ?? 0) <= 0)) {
    console.error('Usage: temporary night <dir> [--hours 6] [--test "<command>"] [--setup "<command>"]');
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(summarizeNightState(await runNight(root, { hours, testCommand, setupCommand }))));
  }
} else if (process.argv[2] === 'prs' && process.argv[3] === '--queue') {
  const results = await createQueuePullRequests(resolve(process.argv[4] ?? ''));
  console.log(JSON.stringify(results.map(({ created, skipped }) => ({ created, skipped }))));
} else if (process.argv[2] === 'prs' && process.argv[3]) {
  const { created, skipped } = await createPullRequests(resolve(process.argv[3]));
  console.log(JSON.stringify({ created, skipped }));
} else if (process.argv[2] === 'gate' && process.argv[3]) {
  const keyIndex = process.argv.indexOf('--sonar-key');
  const key = keyIndex >= 0 ? process.argv[keyIndex + 1] : undefined;
  if (!key) { console.error('Usage: temporary gate <dir> --sonar-key <key>'); process.exitCode = 1; }
  else {
    const root = resolve(process.argv[3]);
    const stateDirectory = resolve(root, '.temporary');
    const statePath = join(stateDirectory, 'night.json');
    const stateRelativePath = relative(stateDirectory, resolve(statePath));
    if (stateRelativePath.startsWith(`..${sep}`) || stateRelativePath === '..' || isAbsolute(stateRelativePath)) {
      console.error('Refusing to read a state file outside <dir>/.temporary.');
      process.exitCode = 1;
    } else {
      const state = JSON.parse(await readFile(statePath, 'utf8')) as NightState;
      await gatePullRequests(state, key);
      await writeState(statePath, state);
      for (const candidate of state.candidates) {
        if (candidate.pr?.url) console.log(`${candidate.id} | ${candidate.pr.url} | gate: ${candidate.pr.gate?.status ?? 'pending'}`);
      }
    }
  }
} else if (process.argv[2] === 'letter' && process.argv[3] === '--queue') {
  const result = await writeQueueMorningLetter(resolve(process.argv[4] ?? ''));
  console.log(result.markdown);
} else if (process.argv[2] === 'letter' && process.argv[3]) {
  const result = await writeMorningLetter(resolve(process.argv[3]));
  console.log(result.markdown);
} else if (process.argv[2] === 'merge' && process.argv[3]) {
  const keyIndex = process.argv.indexOf('--sonar-key');
  const key = keyIndex >= 0 ? process.argv[keyIndex + 1] : undefined;
  const prIndex = process.argv.indexOf('--pr');
  const prArg = prIndex >= 0 ? process.argv[prIndex + 1] : undefined;
  if (!key || !prArg) { console.error('Usage: temporary merge <dir> --sonar-key <key> --pr <number>'); process.exitCode = 1; }
  else {
    const root = resolve(process.argv[3]);
    const prNumber = Number(prArg);
    if (!Number.isFinite(prNumber)) { console.error('Usage: temporary merge <dir> --sonar-key <key> --pr <number>'); process.exitCode = 1; }
    else {
      const stateDir = root;
      const execFileAsync = promisify(execFile);
      const runGh = async (cmd: string, args: string[]) => await execFileAsync(cmd, args, { cwd: root });
      try {
        const result = await mergeIfGatePassed(stateDir, prNumber, key, { readGate: (k, n) => readQualityGate(k, n), runGh });
        if (!result.merged) {
          console.error(result.reason);
          process.exitCode = 1;
        } else {
          // find url to print
          const statePath = join(stateDir, '.temporary', 'night.json');
          const state = JSON.parse(await readFile(statePath, 'utf8')) as NightState;
          const candidate = state.candidates.find((c) => c.pr?.number === prNumber);
          const url = candidate?.pr?.url ?? String(prNumber);
          console.log(`Merged ${url} after the SonarQube gate passed.`);
        }
      } catch (error: any) {
        console.error(error?.message ?? String(error));
        process.exitCode = 1;
      }
    }
  }
} else if (process.argv[2] === 'scan' && process.argv[3]) {
  const records = await findWorkarounds(resolve(process.argv[3]));
  const checkIssue = createIssueChecker();
  for (const record of records) {
    const result = await checkIssue(record);
    console.log(JSON.stringify({ ...record, ...result }));
  }
} else {
  console.error('Usage: temporary scan <dir> | temporary night <dir> [--hours 6] [--test "<command>"] [--setup "<command>"] | temporary night --queue <file> [--hours 6] | temporary prs <dir> | temporary prs --queue <file> | temporary gate <dir> --sonar-key <key> | temporary merge <dir> --sonar-key <key> --pr <number> | temporary letter <dir> | temporary letter --queue <file> | temporary try <dir> --patch <file.diff> [--test "<command>"] [--setup "<command>"]');
  process.exitCode = 1;
}

function summarizeNightState(state: NightState): Array<{ id: string; status: string; prUrl?: string; gateStatus?: string }> {
  return state.candidates.map((candidate) => ({
    id: candidate.id,
    status: candidate.result?.status ?? candidate.status,
    ...(candidate.pr?.url ? { prUrl: candidate.pr.url } : {}),
    ...(candidate.pr?.gate?.status ? { gateStatus: candidate.pr.gate.status } : {}),
  }));
}
