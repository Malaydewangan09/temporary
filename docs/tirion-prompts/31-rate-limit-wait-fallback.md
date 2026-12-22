One line in `src/night/index.ts`. Run `npm run build && npm test`, then commit with one line: `fix: reuse the last injected wait for long rate-limit retries`. No AI attribution.

In the retry loop, a rate-limit retry with injected `options.retryWaits` reads `retryWaits[attempts - 1]`, which is `undefined` once attempts pass the array length. Use `retryWaits[Math.min(attempts, retryWaits.length) - 1]` for that case. Add one test: injected waits `[0, 0]` and a 429 failure that succeeds on the 4th attempt finishes the candidate. Touch nothing else.
