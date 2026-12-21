import { execFile } from 'node:child_process';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { parseAgentAnswer, REMOVER_SPEC_PATH } from '../src/agent/index.js';

const execFileAsync = promisify(execFile);

describe('remover agent', () => {
  it('resolves the packaged spec from the source module', async () => {
    await expect(access(REMOVER_SPEC_PATH)).resolves.toBeUndefined();
  });

  describe('parseAgentAnswer', () => {
    it('accepts fenced and bare diffs with exactly one final newline', () => {
      expect(parseAgentAnswer('```diff\ndiff --git a/x.js b/x.js\n@@ -1 +1 @@\n-a\n+b\n```')).toEqual({ kind: 'diff', diff: 'diff --git a/x.js b/x.js\n@@ -1 +1 @@\n-a\n+b\n' });
      expect(parseAgentAnswer('diff --git a/x.js b.js\n@@ -1 +1 @@\n-a\n+b\n\n')).toMatchObject({ kind: 'diff', diff: expect.stringMatching(/\n$/) });
    });

    it('returns a patch accepted by git apply --check', async () => {
      const root = await mkdtemp(join(tmpdir(), 'temporary-agent-test-'));
      try {
        await execFileAsync('git', ['init', '-q', root]);
        await writeFile(join(root, 'source.js'), 'old\n');
        const answer = parseAgentAnswer('```diff\ndiff --git a/source.js b/source.js\n--- a/source.js\n+++ b/source.js\n@@ -1 +1 @@\n-old\n+new\n```');
        expect(answer.kind).toBe('diff');
        if (answer.kind !== 'diff') throw new Error('expected diff');
        const patchPath = join(root, 'change.diff');
        await writeFile(patchPath, answer.diff);
        await expect(execFileAsync('git', ['-C', root, 'apply', '--check', patchPath])).resolves.toBeDefined();
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });

    it('accepts KEEP and rejects junk', () => {
      expect(parseAgentAnswer('KEEP: this is still required')).toEqual({ kind: 'keep', reason: 'this is still required' });
      expect(parseAgentAnswer('not a patch')).toEqual({ kind: 'unusable', reason: expect.any(String) });
    });
  });
});
