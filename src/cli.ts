#!/usr/bin/env node
import { findWorkarounds } from './finder/index.js';
import { createIssueChecker } from './issues/index.js';

const directory = process.argv[2];
if (!directory) {
  console.error('Usage: temporary scan <dir>');
  process.exitCode = 1;
} else if (process.argv[1]?.endsWith('cli.js') && process.argv[2] !== 'scan') {
  console.error('Usage: temporary scan <dir>');
  process.exitCode = 1;
} else {
  const root = process.argv[2] === 'scan' ? process.argv[3] : directory;
  if (!root) {
    console.error('Usage: temporary scan <dir>');
    process.exitCode = 1;
  } else {
    const records = await findWorkarounds(root);
    const checkIssue = createIssueChecker();
    for (const record of records) {
      const result = await checkIssue(record);
      console.log(JSON.stringify({ ...record, ...result }));
    }
  }
}
