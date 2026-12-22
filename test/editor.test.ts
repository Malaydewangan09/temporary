import { describe, it, expect, vi } from 'vitest';
import { runTirionEditor } from '../src/editor/index.js';

describe('runTirionEditor', () => {
  it('returns a diff when tirion changes the file', async () => {
    const fakeRunner = vi.fn()
      .mockResolvedValueOnce({ stdout: 'sha123\n', stderr: '' }) // rev-parse
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // worktree add
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // tirion
      .mockResolvedValueOnce({ stdout: 'diff --git a/test.ts b/test.ts\n--- a/test.ts\n+++ b/test.ts\n@@ -1 +1 @@\n-old\n+new', stderr: '' }) // git diff
      .mockResolvedValueOnce({ stdout: '', stderr: '' }); // worktree remove

    const result = await runTirionEditor('/root', 'test.ts', 'replace old with new', fakeRunner as any);
    expect(result).toEqual({ kind: 'diff', diff: 'diff --git a/test.ts b/test.ts\n--- a/test.ts\n+++ b/test.ts\n@@ -1 +1 @@\n-old\n+new' });
  });

  it('returns unusable when tirion makes no change', async () => {
    const fakeRunner = vi.fn()
      .mockResolvedValueOnce({ stdout: 'sha123\n', stderr: '' }) // rev-parse
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // worktree add
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // tirion
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // git diff
      .mockResolvedValueOnce({ stdout: '', stderr: '' }); // worktree remove

    const result = await runTirionEditor('/root', 'test.ts', 'do nothing', fakeRunner as any);
    expect(result).toEqual({ kind: 'unusable', reason: 'tirion made no change' });
  });

  it('returns failed when tirion throws', async () => {
    const fakeRunner = vi.fn()
      .mockResolvedValueOnce({ stdout: 'sha123\n', stderr: '' }) // rev-parse
      .mockResolvedValueOnce({ stdout: '', stderr: '' }) // worktree add
      .mockRejectedValueOnce({ stderr: 'some error' }); // tirion

    const result = await runTirionEditor('/root', 'test.ts', 'cause failure', fakeRunner as any);
    expect(result).toEqual({ kind: 'failed', reason: 'some error' });
  });
});
