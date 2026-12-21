import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { WorkaroundRecord } from '../finder/types.js';

const execFileAsync = promisify(execFile);
const DAY_MS = 24 * 60 * 60 * 1000;

export interface WorkaroundAge {
  writtenAt?: string;
  fixedAt?: string;
  outlivedDays?: number;
}

export async function getWorkaroundAge(root: string, record: WorkaroundRecord, closedAt?: string | null, now = new Date()): Promise<WorkaroundAge> {
  const age: WorkaroundAge = {};
  try {
    const result = await execFileAsync('git', ['blame', '--porcelain', '-L', `${record.line},${record.line}`, '--', record.file], { cwd: root, encoding: 'utf8' });
    const match = result.stdout.match(/^author-time (\d+)$/m);
    if (match) age.writtenAt = new Date(Number(match[1]) * 1000).toISOString();
  } catch {
    // Missing blame data is not a failure for the night run.
  }
  if (closedAt) {
    const fixed = new Date(closedAt);
    if (!Number.isNaN(fixed.getTime())) {
      age.fixedAt = fixed.toISOString();
      age.outlivedDays = Math.max(0, Math.floor((now.getTime() - fixed.getTime()) / DAY_MS));
    }
  }
  return age;
}

export { DAY_MS };
