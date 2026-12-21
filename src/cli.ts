#!/usr/bin/env node
import { findWorkarounds } from './finder/index.js';
import { createIssueChecker } from './issues/index.js';
import { readFile } from 'node:fs/promises';
import { runRemovalTest } from './trial/index.js';
import { runNight, writeState } from './night/index.js';
import { createQueuePullRequests, runQueue } from './night/queue.js';
import { createPullRequests } from './prs/index.js';
import { gatePullRequests } from './gate/index.js';
import { writeMorningLetter, writeQueueMorningLetter } from './letter/index.js';
import { resolve } from 'node:path';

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
    console.log(JSON.stringify(result));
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
    console.log(JSON.stringify(await runNight(root, { hours, testCommand, setupCommand })));
  }
} else if (process.argv[2] === 'prs' && process.argv[3] === '--queue') {
  console.log(JSON.stringify(await createQueuePullRequests(resolve(process.argv[4] ?? ''))));
} else if (process.argv[2] === 'prs' && process.argv[3]) {
  console.log(JSON.stringify(await createPullRequests(resolve(process.argv[3]))));
} else if (process.argv[2] === 'gate' && process.argv[3]) {
  const keyIndex = process.argv.indexOf('--sonar-key');
  const key = keyIndex >= 0 ? process.argv[keyIndex + 1] : undefined;
  if (!key) { console.error('Usage: temporary gate <dir> --sonar-key <key>'); process.exitCode = 1; }
  else {
    const root = process.argv[3];
    const statePath = `${root}/.temporary/night.json`;
    const state = JSON.parse(await readFile(statePath, 'utf8'));
    await gatePullRequests(state, key);
    await writeState(statePath, state);
    console.log(JSON.stringify(state));
  }
} else if (process.argv[2] === 'letter' && process.argv[3] === '--queue') {
  const result = await writeQueueMorningLetter(resolve(process.argv[4] ?? ''));
  console.log(result.markdown);
} else if (process.argv[2] === 'letter' && process.argv[3]) {
  const result = await writeMorningLetter(resolve(process.argv[3]));
  console.log(result.markdown);
} else if (process.argv[2] === 'scan' && process.argv[3]) {
  const records = await findWorkarounds(resolve(process.argv[3]));
  const checkIssue = createIssueChecker();
  for (const record of records) {
    const result = await checkIssue(record);
    console.log(JSON.stringify({ ...record, ...result }));
  }
} else {
  console.error('Usage: temporary scan <dir> | temporary night <dir> [--hours 6] [--test "<command>"] [--setup "<command>"] | temporary night --queue <file> [--hours 6] | temporary prs <dir> | temporary prs --queue <file> | temporary gate <dir> --sonar-key <key> | temporary letter <dir> | temporary letter --queue <file> | temporary try <dir> --patch <file.diff> [--test "<command>"] [--setup "<command>"]');
  process.exitCode = 1;
}
