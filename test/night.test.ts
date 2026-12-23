import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runNight, writeState, type NightCandidate } from '../src/night/index.js';
import { runQueue } from '../src/night/queue.js';
import { runRemoverAgent } from '../src/agent/index.js';
import type { WorkaroundRecord } from '../src/finder/types.js';

const records: WorkaroundRecord[] = [1, 2, 3].map((line) => ({ file: 'source.js', line, comment: '// workaround', owner: 'acme', repo: 'widgets', number: line, kind: 'issue', signal: 'strong' }));
const issue = { classification: 'fixed' as const, title: 'bug', closed_at: '2025-01-01T00:00:00Z' };
const patch = 'diff --git a/source.js b/source.js\n';

async function tempRoot(): Promise<string> { return mkdtemp(join(tmpdir(), 'temporary-night-test-')); }

describe('runNight', () => {
  it('processes candidates in order and resumes completed candidates', async () => {
    const root = await tempRoot();
    try {
      const calls: number[] = [];
      const options = {
        find: async () => records,
        check: async () => issue,
        age: async () => ({ writtenAt: '2025-01-01T00:00:00.000Z', fixedAt: issue.closed_at, outlivedDays: 1 }),
        agent: async (_root: string, candidate: { record: WorkaroundRecord }) => { calls.push(candidate.record.number); return { kind: 'diff' as const, diff: patch }; },
        removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' }),
      };
      const first = await runNight(root, options);
      expect(calls).toEqual([1, 2, 3]);
      expect(first.candidates.every((candidate) => candidate.status === 'done')).toBe(true);
      const log = (await readFile(join(root, '.temporary/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log).toHaveLength(11);

      const resumed: NightCandidate[] = first.candidates.map((candidate, index) => index === 0 ? candidate : { ...candidate, status: 'pending', result: undefined });
      await writeState(join(root, '.temporary/night.json'), { ...first, candidates: resumed });
      await appendFile(join(root, '.temporary/night.log.jsonl'), '');
      calls.length = 0;
      await runNight(root, options);
      expect(calls).toEqual([2, 3]);
      expect((await readFile(join(root, '.temporary/night.log.jsonl'), 'utf8')).split('\n').some((line) => line.includes('"event":"resumed"'))).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps the agent diff when removal testing is inconclusive', async () => {
    const root = await tempRoot();
    try {
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => ({ kind: 'diff' as const, diff: patch }),
        removalTest: async () => ({ status: 'inconclusive' as const, testCommand: 'fake', reason: 'could not test' }),
      });
      expect(result.candidates[0].result).toMatchObject({ status: 'inconclusive', agentDiff: patch });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('hands an omega plan to the tirion editor and tests its diff', async () => {
    const root = await tempRoot();
    try {
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => ({ kind: 'plan' as const, plan: 'Remove the workaround on line 3.' }),
        editor: async () => ({ kind: 'diff' as const, diff: patch }),
        removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' }),
      });
      expect(result.candidates[0].result).toMatchObject({ status: 'removable', plan: 'Remove the workaround on line 3.' });
      const log = (await readFile(join(root, '.temporary/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.some((event) => event.event === 'handoff')).toBe(true);
      expect(log.some((event) => event.event === 'tirion_finished')).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('marks a plan unusable when the tirion editor makes no change', async () => {
    const root = await tempRoot();
    try {
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => ({ kind: 'plan' as const, plan: 'Remove the workaround on line 3.' }),
        editor: async () => ({ kind: 'unusable' as const, reason: 'tirion made no change' }),
      });
      expect(result.candidates[0].result).toMatchObject({ status: 'unusable', plan: 'Remove the workaround on line 3.' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('keeps a removable result when the applied diff only removes comments', async () => {
    const root = await tempRoot();
    try {
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => ({ kind: 'diff' as const, diff: patch }),
        removalTest: async () => ({
          status: 'removable' as const,
          testCommand: 'fake',
          appliedDiff: 'diff --git a/source.js b/source.js\n--- a/source.js\n+++ b/source.js\n@@ -1 +0 @@\n-// Similar to babel\n',
        }),
      });
      expect(result.candidates[0].result).toMatchObject({ status: 'keep', reason: 'only a reference comment, nothing to remove' });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('writes a complete state atomically', async () => {
    const root = await tempRoot();
    try {
      const path = join(root, '.temporary/night.json');
      const state = { started: new Date().toISOString(), hours: 6, candidates: [] };
      await writeState(path, state);
      expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(state);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('stops starting candidates after the hour limit', async () => {
    const root = await tempRoot();
    try {
      let calls = 0;
      const start = new Date('2025-01-01T00:00:00Z');
      const now = () => calls++ < 6 ? start : new Date(start.getTime() + 60 * 60 * 1000);
      const result = await runNight(root, {
        hours: 1,
        now,
        find: async () => records,
        check: async () => issue,
        age: async () => ({}),
        agent: async () => ({ kind: 'keep' as const, reason: 'needed' }),
      });
      expect(result.candidates.filter((candidate) => candidate.status === 'done')).toHaveLength(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('a 429 failure that succeeds on the 6th attempt finishes the candidate', async () => {
    const root = await tempRoot();
    try {
      let attempts = 0;
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => {
          attempts++;
          if (attempts < 6) return { kind: 'failed' as const, reason: '429 Rate limit reached' };
          return { kind: 'diff' as const, diff: patch };
        },
        removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' }),
        retryWaits: [1, 1, 1, 1, 1],
      });
      expect(attempts).toBe(6);
      expect(result.candidates[0].status).toBe('done');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('a 429 failure that succeeds on the 4th attempt finishes the candidate with injected waits [0, 0]', async () => {
    const root = await tempRoot();
    try {
      let attempts = 0;
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => {
          attempts++;
          if (attempts < 4) return { kind: 'failed' as const, reason: '429 Rate limit reached' };
          return { kind: 'diff' as const, diff: patch };
        },
        removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' }),
        retryWaits: [0, 0],
      });
      expect(attempts).toBe(4);
      expect(result.candidates[0].status).toBe('done');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('a 429 failure that never succeeds stops with agent_unavailable before the deadline', async () => {
    const root = await tempRoot();
    try {
      let attempts = 0;
      let currentTime = new Date('2025-01-01T00:00:00Z');
      const result = await runNight(root, {
        hours: 1,
        now: () => currentTime,
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => {
          attempts++;
          currentTime = new Date('2025-01-01T02:00:00Z');
          return { kind: 'failed' as const, reason: 'rate limit exceeded' };
        },
        retryWaits: [1, 1, 1],
      });
      expect(result.finished).toBeUndefined();
      expect(result.candidates[0].status).toBe('pending');
      expect(result.stoppedReason).toBe('agent_unavailable');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('retries failed agent answers and succeeds on later attempt', async () => {
    const root = await tempRoot();
    try {
      let attempts = 0;
      const retryEvents: any[] = [];
      const result = await runNight(root, {
        find: async () => [records[0]],
        check: async () => issue,
        age: async () => ({}),
        agent: async () => {
          attempts++;
          if (attempts < 2) return { kind: 'failed' as const, reason: 'rate limit 429' };
          return { kind: 'diff' as const, diff: patch };
        },
        removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' }),
        retryWaits: [1, 1, 1],
      });
      expect(attempts).toBe(2);
      expect(result.candidates[0].status).toBe('done');
      const log = (await readFile(join(root, '.temporary/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.some((event) => event.event === 'agent_retry' && event.attempt === 1)).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('stops night and logs agent_unavailable after four consecutive failures', async () => {
    const root = await tempRoot();
    try {
      let attempts = 0;
      const result = await runNight(root, {
        find: async () => records,
        check: async () => issue,
        age: async () => ({}),
        agent: async () => {
          attempts++;
          return { kind: 'failed' as const, reason: `error ${attempts}` };
        },
        retryWaits: [1, 1, 1],
      });
      expect(attempts).toBe(4);
      expect(result.finished).toBeUndefined();
      expect(result.candidates[0].status).toBe('pending');
      expect(result.candidates[1].status).toBe('pending');
      const log = (await readFile(join(root, '.temporary/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.some((event) => event.event === 'agent_unavailable')).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('queue stops at the deadline with pending candidates and logs no agent_unavailable', async () => {
    const root = await tempRoot();
    try {
      const first = join(root, 'one');
      await mkdir(first, { recursive: true });
      await writeFile(join(root, 'queue.txt'), `${first}\n`);
      const queueFile = join(root, 'queue.txt');
      let current = new Date('2025-01-01T00:00:00Z');
      const result = await runQueue(queueFile, {
        hours: 1,
        now: () => current,
        night: {
          find: async () => [records[0]],
          check: async () => issue,
          age: async () => ({}),
          agent: async () => {
            current = new Date('2025-01-01T02:00:00Z');
            return { kind: 'keep' as const, reason: 'unsure' };
          },
        },
      });
      expect(result.repos[0].status).toBe('done');
      const log = (await readFile(join(root, '.temporary-queue/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.some((event) => event.event === 'agent_unavailable')).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('queue: a repo whose agent keeps failing stops the queue, the next repo is never started, and the queue log has agent_unavailable', async () => {
    const root = await tempRoot();
    try {
      const first = join(root, 'one');
      const second = join(root, 'two');
      await mkdir(first, { recursive: true });
      await mkdir(second, { recursive: true });
      await writeFile(join(root, 'queue.txt'), `${first}\n${second}\n`);
      const queueFile = join(root, 'queue.txt');
      const result = await runQueue(queueFile, {
        night: {
          find: async () => [records[0]],
          check: async () => issue,
          age: async () => ({}),
          agent: async () => ({ kind: 'failed' as const, reason: 'api error' }),
          retryWaits: [1, 1, 1],
        },
      });
      expect(result.repos[0].status).toBe('running');
      expect(result.repos[1].status).toBe('pending');
      const log = (await readFile(join(root, '.temporary-queue/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.some((event) => event.event === 'agent_unavailable' && event.repo === first)).toBe(true);
      expect(log.some((event) => event.repo === second)).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('runRemoverAgent failure reason is the last non-empty stderr line using a fake omega on PATH', async () => {
    const root = await tempRoot();
    try {
      await writeFile(join(root, 'source.js'), 'line 1\n');
      const binDir = join(root, 'bin');
      await mkdir(binDir, { recursive: true });
      const omegaScript = join(binDir, 'omega');
      await writeFile(omegaScript, '#!/usr/bin/env bash\necho "first error line"\necho "last error line" >&2\nexit 1\n', { mode: 0o755 });
      const originalPath = process.env.PATH;
      process.env.PATH = `${binDir}:${originalPath}`;
      try {
        const answer = await runRemoverAgent(root, { record: records[0], issue });
        expect(answer.kind).toBe('failed');
        if (answer.kind === 'failed') {
          expect(answer.reason).toBe('last error line');
        }
      } finally {
        process.env.PATH = originalPath;
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
