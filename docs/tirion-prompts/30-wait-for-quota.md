One change in the night runner. Run `npm run build && npm test`, then commit with one line: `fix: wait for the model quota to refill instead of stopping the night`. No AI attribution.

Run 2 stopped twice at night because Groq returned `429 Rate limit reached` (a daily request limit that refills over time). Today `runNight` retries a `failed` answer 3 times (60s, 120s, 240s) and then logs `agent_unavailable` and stops. A test call 12 minutes later worked again, so the night should have waited.

Change it so that when the failure reason contains `429` or `rate limit` (case-insensitive), the runner keeps retrying the same candidate with waits of 5 minutes, logging `agent_retry` each time with the attempt number, until it succeeds or the next wait would pass the deadline. Only then log `agent_unavailable` and stop as today. Other failures keep the current 3 retries.

Keep the waits injectable through the existing options so tests do not sleep. Add tests: a 429 failure that succeeds on the 6th attempt finishes the candidate, and a 429 failure that never succeeds stops with `agent_unavailable` before the deadline. Touch nothing else.
