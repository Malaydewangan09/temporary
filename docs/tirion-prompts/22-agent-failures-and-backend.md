Two problems in the remover agent call. Fix both with the smallest change, add tests, run `npm run build && npm test`, then commit with one line: `fix: retry a failed agent call and stop the night instead of skipping candidates`. No AI attribution in the commit.

1. A failed Omega call is recorded as a finished candidate.

Today `runRemoverAgent` in `src/agent/index.ts` turns any error from `omega run` (rate limit, network, auth) into `{ kind: 'unusable' }`, and `runNight` in `src/night/index.ts` marks the candidate `done`. When the model provider returned 429 for every call, a 7-hour night finished in 15 minutes and 107 candidates were marked done without the agent ever reading them.

Change it so that:
- `AgentAnswer` gets a new kind, `failed`, for an `omega run` process error (non-zero exit, timeout, spawn error). `unusable` stays only for a reply that is neither a diff nor a KEEP line.
- `runNight` retries a `failed` answer up to 3 more times for the same candidate, waiting 60s, 120s, 240s. Make the waits injectable through `NightRunOptions` so tests do not sleep. Log each retry as an `agent_retry` event with `candidateId`, `attempt` and `reason`.
- If the last attempt still fails, the candidate stays `pending`, `runNight` logs an `agent_unavailable` event with the reason, writes state, and stops the night (no `finished` timestamp on the state, so a rerun of the same command resumes at that candidate). The queue runner must also stop instead of moving to the next repo, and log the same event at queue level.
- The deadline check still applies before each retry wait: never wait past the deadline.
- The failure reason is the last non-empty line of stderr, not the first. Omega prints a long skill-loading notice on the first line, and the real error (for example `Model provider ... failed: 429 ...`) is the last line. Keep the existing sanitising of the input and the 200 character cap.

2. The backend is hardcoded to `openai`.

Read the backend from `TEMPORARY_BACKEND`, default `openai`, the same way the model is read from `TEMPORARY_MODEL`. Document both variables in the README in one line each, with `TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b` as the example.

Tests (each must fail before the fix):
- a `failed` answer followed by a diff answer on retry: the candidate is tested and marked done, one `agent_retry` event logged.
- four `failed` answers: candidate stays pending, `agent_unavailable` logged, later candidates untouched, state has no `finished`.
- queue: a repo stopping with `agent_unavailable` does not start the next repo.
- the stderr reason picks the last non-empty line.

Do not change verdict logic, the removal test, the finder, or the PR step.
