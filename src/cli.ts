#!/usr/bin/env node
import { findWorkarounds } from './finder/index.js';
import { createIssueChecker } from './issues/index.js';
import { readFile } from 'node:fs/promises';
import { runRemovalTest } from './trial/index.js';
import { runNight } from './night/index.js';

const directory = process.argv[2];
if (process.argv[2] === 'try') {
  const root = process.argv[3];
  const patchIndex = process.argv.indexOf('--patch');
  const testIndex = process.argv.indexOf('--test');
  if (!root || patchIndex < 0 || !process.argv[patchIndex + 1]) {
    console.error('Usage: temporary try <dir> --patch <file.diff> [--test "<command>"]');
    process.exitCode = 1;
  } else {
    const patch = await readFile(process.argv[patchIndex + 1], 'utf8');
    const result = await runRemovalTest(root, patch, testIndex >= 0 ? process.argv[testIndex + 1] : undefined);
    console.log(JSON.stringify(result));
  }
} else if (process.argv[2] === 'night' && process.argv[3]) {
  const root = process.argv[3];
  const hoursIndex = process.argv.indexOf('--hours');
  const hours = hoursIndex >= 0 ? Number(process.argv[hoursIndex + 1]) : undefined;
  if (hoursIndex >= 0 && (!Number.isFinite(hours) || (hours ?? 0) <= 0)) {
    console.error('Usage: temporary night <dir> [--hours 6]');
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(await runNight(root, { hours })));
  }
} else if (process.argv[2] === 'scan' && process.argv[3]) {
  const records = await findWorkarounds(process.argv[3]);
  const checkIssue = createIssueChecker();
  for (const record of records) {
    const result = await checkIssue(record);
    console.log(JSON.stringify({ ...record, ...result }));
  }
} else {
  console.error('Usage: temporary scan <dir> | temporary night <dir> [--hours 6] | temporary try <dir> --patch <file.diff> [--test "<command>"]');
  process.exitCode = 1;
}
