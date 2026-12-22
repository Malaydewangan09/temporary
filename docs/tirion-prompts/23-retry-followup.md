Follow-up to the last commit (bc5bf68). Fix these, run `npm run build && npm test`, commit with one line: `fix: keep agent timings in the log and stop the queue on agent_unavailable`. No AI attribution.

1. `runNight` now logs `durationMs: 0` in `agent_answered`. Log the real duration of the last agent call, as before.
2. Remove the comments `// sleep waitMs (or test helper wait)` and `// stop the night (no finished timestamp on state)`.
3. In `runQueue`, when a repo stops because its night logged `agent_unavailable` (candidates still pending and the deadline not reached), log a queue-level `agent_unavailable` event with the repo path before stopping. Do not log it when the repo stopped because the deadline passed.
4. Add the two missing tests, each must fail without the change:
   - queue: a repo whose agent keeps failing stops the queue, the next repo is never started, and the queue log has `agent_unavailable`.
   - `runRemoverAgent` failure reason is the last non-empty stderr line (use a fake `omega` on PATH in a temp dir that prints two stderr lines and exits 1).
Touch nothing else.
