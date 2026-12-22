The Groq remover now writes correct hunk headers, but with no context lines, only `-` and `+` lines. `git apply` assumes a hunk without leading context must sit at the start of the file, so a correct removal fails with "patch does not apply". Checked by hand on prettier `src/language-markdown/print/list.js` line 194: the agent's diff fails with plain `git apply --check` and applies with `git apply --check --unidiff-zero`.

Fix in `src/trial/index.ts`: after the existing exact, recount and loose apply steps, add a last step `zero-context` that runs `git apply --unidiff-zero` with the prepared patch. Record it as the apply mode like the others. Nothing else changes: the changed-paths guard, `appliedDiff` and verdicts stay as they are.

Test (must fail before the fix): a diff with a correct header and no context lines against a fixture file in the middle of the file applies with mode `zero-context` and gives the expected file.

Run `npm run build && npm test`, commit with one line: `fix: apply zero-context hunks from the remover`. No AI attribution. Touch nothing else.
