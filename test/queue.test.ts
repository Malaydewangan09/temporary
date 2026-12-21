import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseQueueLine, runQueue, writeQueueState } from '../src/night/queue.js';
import { renderQueueMarkdown } from '../src/letter/index.js';
import type { WorkaroundRecord } from '../src/finder/types.js';

const record: WorkaroundRecord = { file: 'source.js', line: 1, comment: '// workaround', owner: 'acme', repo: 'widgets', number: 1, kind: 'issue', signal: 'strong' };
const issue = { classification: 'fixed' as const, title: 'bug', closed_at: '2025-01-01T00:00:00Z' };

it('parses queue paths, commands, and test durations', () => {
  expect(parseQueueLine('repos/a | npm test -- --runInBand | 12', '/queue')).toEqual({ path: '/queue/repos/a', testCommand: 'npm test -- --runInBand', timeoutMs: 12 * 60 * 1000 });
  expect(parseQueueLine('repos/b', '/queue')).toEqual({ path: '/queue/repos/b' });
  expect(parseQueueLine('repos/c | npm test | | npm run build', '/queue')).toEqual({ path: '/queue/repos/c', testCommand: 'npm test', setupCommand: 'npm run build' });
});

async function tempRoot(): Promise<string> { return mkdtemp(join(tmpdir(), 'temporary-queue-test-')); }

describe('queue night', () => {
  it('shares a deadline and records repo events', async () => {
    const root = await tempRoot();
    try {
      const first = join(root, 'one');
      const second = join(root, 'two');
      await writeFile(join(root, 'queue.txt'), `${first}\n${second}\n`);
      let current = new Date('2025-01-01T00:00:00Z');
      const result = await runQueue(join(root, 'queue.txt'), {
        hours: 1,
        now: () => current,
        night: {
          find: async () => [record], check: async () => issue, age: async () => ({}),
          agent: async () => { current = new Date('2025-01-01T02:00:00Z'); return { kind: 'keep' as const, reason: 'unsure' }; },
        },
      });
      expect(result.repos.map((repo) => repo.status)).toEqual(['done', 'pending']);
      const log = (await readFile(join(root, '.temporary-queue/night.log.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line));
      expect(log.filter((event) => event.event === 'repo_started')).toHaveLength(1);
      expect(log.every((event) => event.repo)).toBe(true);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('resumes and skips a done repo', async () => {
    const root = await tempRoot();
    try {
      const queueFile = join(root, 'queue.txt');
      const first = join(root, 'one');
      const second = join(root, 'two');
      await writeFile(queueFile, `${first}\n${second}\n`);
      const started = new Date().toISOString();
      await writeQueueState(join(root, '.temporary-queue/queue.json'), { started, hours: 6, repos: [{ path: first, status: 'done' }, { path: second, status: 'pending' }] });
      const calls: string[] = [];
      const result = await runQueue(queueFile, { night: { find: async () => [record], check: async () => issue, age: async () => ({}), agent: async (repo) => { calls.push(repo); return { kind: 'keep' as const, reason: 'unsure' }; } } });
      expect(calls).toEqual([second]);
      expect(result.repos[0].status).toBe('done');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});

it('groups queue letters and counts all repos', () => {
  const candidate = { id: 'one', status: 'done' as const, record, issue, result: { status: 'removable' as const, age: {} } };
  const markdown = renderQueueMarkdown({ started: '', hours: 6, repos: [{ path: '/one', status: 'done' }, { path: '/two', status: 'done' }] }, [{ path: '/one', state: { started: '', hours: 6, candidates: [candidate] } }, { path: '/two', state: { started: '', hours: 6, candidates: [] } }], [candidate]);
  expect(markdown).toContain('checked 1 workarounds. 1 can go.');
  expect(markdown.indexOf('## /one')).toBeLessThan(markdown.indexOf('## /two'));
});
