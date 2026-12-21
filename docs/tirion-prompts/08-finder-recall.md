The finder misses most real workarounds. Fix its recall before we build the night crew.

## What a scan of real repos showed
- vitejs/vite and vercel/next.js: the finder found 0. Yet their comments link 115 issues in other projects, and 78 of those are now closed as fixed or merged.
- Real workarounds rarely say "remove this once". The reason sits on the lines above the link, for example:
  - `// Keep TypeScript 6 until typescript-eslint supports TypeScript 7.` then `// https://github.com/typescript-eslint/typescript-eslint/issues/10940`
  - `* Note that due to a bug in Safari 15.x and below, ...` then `* https://github.com/vitejs/vite/issues/22008`
  - `// NOTE: add '' + to opt-out rolldown's transform: https://github.com/rolldown/rolldown/issues/...`

## Changes to `src/finder/`
1. Group consecutive `//` or `#` line comments into one comment block, the same way block comments already count once.
2. A block is a candidate when it links a GitHub issue or pull request in a DIFFERENT repo than the one being scanned (read the scanned repo's owner/name from `git remote get-url origin` when available). Links to the repo's own issues are skipped. Removal wording is no longer required.
3. Add a `signal` field: `strong` when the block also has wording such as remove, once, until, workaround, hack, temporary, bug in, upstream, opt-out, otherwise `weak`. Strong first in the output.
4. Skip test, tests, `__tests__`, fixtures and examples folders, besides the folders already skipped.
5. Keep one record per linked issue per block. Keep the existing fields.

## Fix in `src/trial/` (review finding)
- `runTest` uses `maxBuffer: STREAM_OUTPUT_CAP_BYTES` (100 KB). A real test suite that prints more than that is killed with ERR_CHILD_PROCESS_STDIO_MAXBUFFER and counted as a failure, so a removable workaround comes back as `needed`. Raise the buffer to a large named cap (for example 32 MB) and keep only the last OUTPUT_CAP_BYTES. If the buffer cap is still exceeded, return `inconclusive` with the reason "test output too large", never `needed`.
- Add a test: a test command that prints more than the old 100 KB and exits 0 must give `removable`.

## Tests
- Two consecutive `//` lines with the reason on line 1 and the link on line 2 give one record with `signal: strong`.
- A link to the scanned repo's own issue gives no record.
- A cross-repo link with no wording gives `signal: weak`.
- A link inside a `__tests__` folder gives no record.
- Update existing tests that relied on removal wording being required.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
