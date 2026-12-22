One small fix in `src/trial/index.ts`. Run `npm run build && npm test`, then commit with one line: `fix: recount zero-context hunks before applying`. No AI attribution.

The Groq model returns zero-context hunks whose header counts are wrong, for example `@@ -194,2 +194,2 @@` followed by one `-` line and one `+` line. The only zero-context apply step is `git apply --unidiff-zero`, which fails with `corrupt patch` because it trusts the counts. Run 2 lost 5 candidates to this.

In `applySteps`, after the existing `{ mode: 'zero-context', args: ['--unidiff-zero'] }`, add `{ mode: 'zero-context', args: ['--unidiff-zero', '--recount'] }`.

Add one test in `test/trial.test.ts` next to `applies a zero-context hunk in the middle of a file`: the same fixture, with the header `@@ -4,2 +3,0 @@` and a single `-const unused = 3;` line. It must come back `removable` with `applyMode: 'zero-context'`. Touch nothing else.
