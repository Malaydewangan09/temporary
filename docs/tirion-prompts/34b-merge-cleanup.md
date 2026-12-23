Clean up the merge change. Run `npm run build && npm test` (72 tests must still pass), then commit with one line: `refactor: tidy the gated merge`. No AI attribution.

In `src/merge/index.ts`:
1. `PullRequestState` already has `merged?: boolean`. Remove both `as any` casts and the line `if (!candidate.pr) candidate.pr = ...` (the candidate was found by `pr.number`, so `pr` always exists). Set `candidate.pr.merged = true` directly, with `candidate.pr!` only if TypeScript needs it.
2. Default `readGate` to `readQualityGate` from `../gate/index.js` instead of a rejecting stub. Default `runGh` to `execFile` from `node:child_process` (promisified, no shell). Remove the unused `k` and `n` parameters.
3. Save the state with the existing `writeState` from `../night/index.js` instead of `writeFile`, so the write stays atomic.
4. Return the PR url on success: `{ merged: true, url }`.

In `src/cli.ts`, the merge branch:
5. Call `mergeIfGatePassed(root, prNumber, key)` with no options, and print `Merged ${result.url} after the SonarQube gate passed.` from the returned url. Remove the second read of night.json, the `// find url to print` comment, the local `execFileAsync` and `runGh`, and the `execFile`/`promisify` imports if nothing else uses them.
6. Change `catch (error: any)` to `catch (error)` and use `error instanceof Error ? error.message : String(error)`.

Touch nothing else.
