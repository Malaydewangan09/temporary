Fix three things in the morning letter, `src/letter/index.ts`. Run `npm run build && npm test`, then commit with one line: `fix: letter ages count from the fix and needed results stay one line`. No AI attribution.

1. Wrong age. The letter says "It stayed 0 years 0 months after it stopped being needed" for remarkjs/remark#315, fixed October 2020. `outlived()` is called with `(writtenAt, fixedAt)`, but the time a workaround outlived its bug runs from `fixedAt` to now. Use `result.age.outlivedDays` (already computed in `src/age/index.ts` as now minus fixedAt) and render it as `N years M months`. Use it in both `renderMarkdown` and `renderQueueMarkdown`, and sort by it as today.

2. Wrong label. `writtenAt` comes from `git blame`, which is the last time the line was touched, not when the workaround was written. Rename the text only: the line starts `Line last touched <Month Year>.` instead of `<Month Year>.`. When `writtenAt` is missing, leave that sentence out.

3. The `Still holding something up` section prints the raw `failingOutput`, which can be dozens of lines of test output. Print one line per candidate: `- owner/repo#N (file:line): tests failed without it.` followed by the first non-empty line of `failingOutput` that contains `fail`, `error` or `assert` (case-insensitive), cut to 120 characters. If none matches, stop after `tests failed without it.`

Also replace the `N keep: reason; reason; ...` lines with counts only, one line: `Also checked: 17 keep, 4 inconclusive.` (only statuses with a count above zero).

Add tests in `test/letter.test.ts` for: the age of a candidate fixed 2020-10-13 with now 2026-12-22 reads `6 years 2 months`, a needed candidate with 30 lines of output renders as a single line, and the `Line last touched` sentence is left out when `writtenAt` is missing. Touch nothing else.
