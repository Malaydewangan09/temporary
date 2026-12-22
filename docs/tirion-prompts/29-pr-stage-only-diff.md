One fix in `src/prs/index.ts`. Run `npm run build && npm test`, then commit with one line: `fix: stage only the removal in the pull request commit`. No AI attribution.

`createOne` runs `git apply` and then `git add --all`. That also stages the untracked `.temporary/` folder, so the first real pull request (prettier fork PR #1) carried `.temporary/night.json` next to the one-line removal.

Replace the two steps with a single `git apply --index <patch>`, which applies the diff and stages exactly the files it touches. Remove the `git add --all` call.

Update the test in `test/prs.test.ts` that records the commands: it must expect `git apply --index` and must not contain `add --all`. Touch nothing else.
