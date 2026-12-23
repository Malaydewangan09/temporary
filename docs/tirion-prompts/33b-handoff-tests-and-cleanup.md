Finish the previous change. Run `npm run build && npm test`, then commit with one line: `test: cover the omega to tirion handoff`. No AI attribution.

1. In `test/night.test.ts`, add two tests using the existing helpers and an injected `editor` option:
   - The agent returns `{ kind: 'plan', plan: '...' }` and the editor returns `{ kind: 'diff', diff }` with a diff that removes the workaround. The candidate ends with a tested result (`removable` or `needed`) that has `plan` set, and the log contains a `handoff` event and a `tirion_finished` event for that candidate.
   - The agent returns a plan and the editor returns `{ kind: 'unusable', reason: 'tirion made no change' }`. The result status is `unusable` and `plan` is set.
2. In `src/editor/index.ts`, import `rm` from `node:fs/promises` and replace the empty outer `finally` with `await rm(tmpDir, { recursive: true, force: true });`. Remove the comment there.
3. In `src/night/index.ts`, remove the three `as any` casts. Narrow with `currentAnswer.kind === 'failed'` so TypeScript knows `reason` exists.

Touch nothing else.
