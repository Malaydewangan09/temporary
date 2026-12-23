import { mkdtemp, writeFile, rm, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { mergeIfGatePassed } from '../src/merge/index.js';

async function tempRoot(): Promise<string> { return mkdtemp(join(tmpdir(), 'temporary-merge-test-')); }

describe('mergeIfGatePassed', () => {
  it('refuses to merge when gate failed', async () => {
    const root = await tempRoot();
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      const state = { started: new Date().toISOString(), hours: 1, candidates: [{ id: 'one', record: { file: 'a', line: 1, owner: 'o', repo: 'r', number: 1, kind: 'issue', signal: 'strong' }, status: 'done', pr: { branch: 'b', url: 'https://example.com/pr/1', number: 1 } }] };
      await writeFile(join(root, '.temporary', 'night.json'), JSON.stringify(state, null, 2) + '\n', 'utf8');
      let ghCalled = false;
      const result = await mergeIfGatePassed(root, 1, 'key', { readGate: async () => ({ status: 'failed', reason: 'quality issues' }), runGh: async () => { ghCalled = true; return { stdout: '', stderr: '' }; } });
      expect(result.merged).toBe(false);
      expect(result.reason).toMatch(/Not merged: SonarQube gate is failed/);
      expect(ghCalled).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('does not merge when gate pending', async () => {
    const root = await tempRoot();
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      const state = { started: new Date().toISOString(), hours: 1, candidates: [{ id: 'one', record: { file: 'a', line: 1, owner: 'o', repo: 'r', number: 1, kind: 'issue', signal: 'strong' }, status: 'done', pr: { branch: 'b', url: 'https://example.com/pr/1', number: 1 } }] };
      await writeFile(join(root, '.temporary', 'night.json'), JSON.stringify(state, null, 2) + '\n', 'utf8');
      let ghCalled = false;
      const result = await mergeIfGatePassed(root, 1, 'key', { readGate: async () => ({ status: 'pending', reason: 'no analysis yet' }), runGh: async () => { ghCalled = true; return { stdout: '', stderr: '' }; } });
      expect(result.merged).toBe(false);
      expect(result.reason).toMatch(/Not merged: SonarQube gate is pending/);
      expect(ghCalled).toBe(false);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('merges when gate passed', async () => {
    const root = await tempRoot();
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      const state = { started: new Date().toISOString(), hours: 1, candidates: [{ id: 'one', record: { file: 'a', line: 1, owner: 'o', repo: 'r', number: 1, kind: 'issue', signal: 'strong' }, status: 'done', pr: { branch: 'b', url: 'https://example.com/pr/1', number: 1 } }] };
      await writeFile(join(root, '.temporary', 'night.json'), JSON.stringify(state, null, 2) + '\n', 'utf8');
      let ghCalled = false;
      let ghArgs: string[] | undefined;
      const result = await mergeIfGatePassed(root, 1, 'key', { readGate: async () => ({ status: 'passed' }), runGh: async (cmd, args) => { ghCalled = true; ghArgs = args; return { stdout: '', stderr: '' }; } });
      expect(result.merged).toBe(true);
      expect(ghCalled).toBe(true);
      expect(ghArgs).toEqual(['pr', 'merge', 'https://example.com/pr/1', '--squash']);
      const stateFile = JSON.parse(await readFile(join(root, '.temporary', 'night.json'), 'utf8'));
      expect(stateFile.candidates[0].pr.merged).toBe(true);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('returns not found for unknown pr', async () => {
    const root = await tempRoot();
    try {
      await mkdir(join(root, '.temporary'), { recursive: true });
      const state = { started: new Date().toISOString(), hours: 1, candidates: [] };
      await writeFile(join(root, '.temporary', 'night.json'), JSON.stringify(state, null, 2) + '\n', 'utf8');
      const result = await mergeIfGatePassed(root, 99, 'key', { readGate: async () => ({ status: 'passed' }), runGh: async () => { return { stdout: '', stderr: '' }; } });
      expect(result.merged).toBe(false);
      expect(result.reason).toMatch(/No pull request 99 in this night's state/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
