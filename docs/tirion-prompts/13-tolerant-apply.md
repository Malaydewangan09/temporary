A real prettier night run: 13 of 18 agent diffs failed with "corrupt patch". Models get hunk line counts and whitespace slightly wrong. Measured on those 13 diffs: `git apply --recount` fixes 10, adding `--ignore-whitespace` fixes 11, adding `-C1` fixes all 13.

## Changes in `src/trial/`
1. Apply in steps, stop at the first that passes `--check`: (a) plain, (b) `--recount --ignore-whitespace`, (c) `--recount --ignore-whitespace -C1`. Record which step worked as `applyMode`: `exact`, `recount`, `loose`.
2. After applying, take the real diff from the copy with `git diff` and return it as `appliedDiff`. The PR and the letter must use `appliedDiff`, never the agent's text.
3. Reject when `appliedDiff` touches any file other than the candidate's file (pass the expected path in), or when it is empty: `inconclusive` with the reason.
4. Keep the existing path safety checks on the agent's diff before any apply.

## Changes elsewhere
- `src/night/`: pass the candidate file to the removal test, store `applyMode` and `appliedDiff` in the result.
- `src/prs/` and `src/letter/`: use `appliedDiff`.

## Tests
- A diff with wrong hunk counts applies in `recount` mode and gives the right `appliedDiff`.
- A diff with wrong context whitespace applies in `loose` mode.
- A diff that, once applied, changes a second file is rejected.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
