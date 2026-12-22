import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createPullRequests } from '../src/prs/index.js';

const candidate = (number: number, file = 'source.js') => ({ id: String(number), status: 'done' as const, record: { file, line: number, comment: '// workaround', owner: 'upstream', repo: 'project', number, kind: 'issue' as const, signal: 'strong' as const }, issue: { classification: 'fixed' as const, closed_at: '2025-01-02T00:00:00Z' }, result: { status: 'removable' as const, diff: 'diff --git a/source.js b/source.js\n', age: { outlivedDays: 4 }, testCommand: 'npm test', baselineDurationMs: 10, patchedDurationMs: 9 } });

describe('createPullRequests', () => {
  it('refuses to push when origin is not the signed-in user fork', async () => {
    const root = await mkdtemp(join(tmpdir(), 'temporary-pr-test-'));
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      await writeFile(join(root, '.temporary/night.json'), JSON.stringify({ started: '2025-01-01T00:00:00Z', hours: 6, candidates: [candidate(1)] }));
      const calls: string[][] = [];
      const run = async (command: string, args: string[]) => {
        calls.push([command, ...args]);
        if (command === 'git' && args[0] === 'remote') return { stdout: 'git@github.com:someone-else/project.git', stderr: '' };
        if (command === 'gh' && args[0] === 'api') return { stdout: 'me', stderr: '' };
        return { stdout: '', stderr: '' };
      };
      await expect(createPullRequests(root, { run: async (command, args) => run(command, args) })).rejects.toThrow('origin is someone-else/project, not your fork. Fork it and point origin at the fork first.');
      expect(calls.some((call) => call[0] === 'git' && call[1] === 'push')).toBe(false);
      expect(calls.some((call) => call[0] === 'gh' && call[1] === 'pr')).toBe(false);
      expect(calls.some((call) => call[0] === 'git' && call[1] === 'add')).toBe(false);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('skips removable candidates in vendored paths', async () => {
    const root = await mkdtemp(join(tmpdir(), 'temporary-pr-test-'));
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      await writeFile(join(root, '.temporary/night.json'), JSON.stringify({ started: '2025-01-01T00:00:00Z', hours: 6, candidates: [candidate(1, 'src/pkg/_vendor/lib.py')] }));
      const calls: string[][] = [];
      const run = async (command: string, args: string[]) => {
        calls.push([command, ...args]);
        if (command === 'git' && args[0] === 'remote') return { stdout: 'git@github.com:fork/project.git', stderr: '' };
        if (command === 'gh' && args[0] === 'api') return { stdout: 'fork', stderr: '' };
        return { stdout: '', stderr: '' };
      };
      const result = await createPullRequests(root, { run: async (command, args) => run(command, args) });
      expect(result.skipped).toEqual(['vendored code']);
      expect(calls.some((call) => call[0] === 'gh' && call[1] === 'pr')).toBe(false);
    } finally { await rm(root, { recursive: true, force: true }); }
  });

  it('creates PRs on origin fork and skips an already-open branch', async () => {
    const root = await mkdtemp(join(tmpdir(), 'temporary-pr-test-'));
    try {
      const statePath = join(root, '.temporary/night.json');
      await mkdir(join(root, '.temporary'), { recursive: true });
      await writeFile(statePath, JSON.stringify({ started: '2025-01-01T00:00:00Z', hours: 6, candidates: [candidate(1), candidate(2)] }));
      const calls: string[][] = [];
      const run = async (command: string, args: string[]) => {
        calls.push([command, ...args]);
        if (command === 'git' && args[0] === 'remote') return { stdout: 'git@github.com:fork/project.git\n', stderr: '' };
        if (command === 'git' && args[0] === 'symbolic-ref') return { stdout: 'origin/main\n', stderr: '' };
        if (command === 'gh' && args[0] === 'api') return { stdout: 'fork\n', stderr: '' };
        if (command === 'gh' && args[0] === 'pr' && args[1] === 'list') return { stdout: '[]', stderr: '' };
        if (command === 'gh' && args[1] === 'create') return { stdout: `https://github.com/fork/project/pull/${calls.length}\n`, stderr: '' };
        return { stdout: '', stderr: '' };
      };
      await createPullRequests(root, { run: async (command, args, cwd) => run(command, args) });
      expect(calls.filter((call) => call[0] === 'gh' && call[2] === 'create')).toHaveLength(2);
      expect(calls.filter((call) => call[0] === 'gh' && call[2] === 'create').every((call) => call.includes('--repo') && call.includes('fork/project'))).toBe(true);
      expect(calls.some((call) => call[0] === 'git' && call[1] === 'add')).toBe(false);
      expect(calls.some((call) => call[0] === 'git' && call[1] === 'apply' && call[2] === '--index')).toBe(true);
      const second = await createPullRequests(root, { run: async (command, args) => {
        if (command === 'git' && args[0] === 'remote') return { stdout: 'git@github.com:fork/project.git', stderr: '' };
        if (command === 'git' && args[0] === 'symbolic-ref') return { stdout: 'origin/main', stderr: '' };
        if (command === 'gh' && args[0] === 'api') return { stdout: 'fork', stderr: '' };
        if (command === 'gh' && args[0] === 'pr' && args[1] === 'list') return { stdout: JSON.stringify([{ url: 'https://github.com/fork/project/pull/1', number: 1 }]), stderr: '' };
        return { stdout: '', stderr: '' };
      } });
      expect(second.skipped).toHaveLength(2);
      expect(JSON.parse(await readFile(statePath, 'utf8')).candidates[0].pr.url).toContain('/pull/1');
    } finally { await rm(root, { recursive: true, force: true }); }
  });
});
