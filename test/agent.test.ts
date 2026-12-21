import { describe, expect, it } from 'vitest';
import { parseAgentAnswer } from '../src/agent/index.js';

describe('parseAgentAnswer', () => {
  it('accepts fenced and bare diffs', () => {
    expect(parseAgentAnswer('```diff\ndiff --git a/x.js b/x.js\n@@ -1 +1 @@\n-a\n+b\n```')).toEqual({ kind: 'diff', diff: 'diff --git a/x.js b/x.js\n@@ -1 +1 @@\n-a\n+b' });
    expect(parseAgentAnswer('diff --git a/x.js b/x.js\n@@ -1 +1 @@')).toMatchObject({ kind: 'diff' });
  });

  it('accepts KEEP and rejects junk', () => {
    expect(parseAgentAnswer('KEEP: this is still required')).toEqual({ kind: 'keep', reason: 'this is still required' });
    expect(parseAgentAnswer('not a patch')).toEqual({ kind: 'unusable', reason: expect.any(String) });
  });
});
