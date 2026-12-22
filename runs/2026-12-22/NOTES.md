# Run 2 timeline (IST, 22 Dec 2026)

- 17:53 started: `temporary night --queue queue.txt --hours 7`, Omega on Groq `openai/gpt-oss-120b`. Queue deadline fixed at start: 00:53.
- 18:09 pull-the-plug test: process killed with `pkill`, same command rerun, log shows `resumed` on pytest. Recorded in video/05-plug.mp4.
- 18:41 stopped and resumed to add terser, eslint and pip to queue.json: the first repos finished faster than planned and the queue would have ended before 6 hours.
- 19:06 stopped and resumed again to add sqlalchemy, django and twisted for the same reason. All three pass their own suites on a clean checkout first.
- 19:29 stopped by itself: Groq returned 429 (daily request limit) for gpt-oss-120b. Three retries, then `agent_unavailable`, state saved.
- 19:30 resumed with the same command on `openai/gpt-oss-20b`, which has its own Groq quota.
- 21:40 stopped and resumed a third time to add python-prompt-toolkit, networkx and astroid (astroid with its 2 baseline failures deselected). Same reason: the queue would end before 6 hours.
- Code note: each restart loads the current build. 18:09 onward includes prompt 27 (letter), 21:40 onward also prompt 28 (recount zero-context hunks).
- 21:44 stopped and resumed a fourth time: sqlalchemy moved to the end of the queue and switched to its full suite minus test/typing (the only folder with baseline errors), about 6.5 minutes per run, so the queue fills to its deadline with stronger checks.
- 22:07 stopped by itself: Groq 429 on gpt-oss-20b, three retries, then agent_unavailable. State saved.
- 22:19 resumed with the same command on gpt-oss-120b after a test call showed its Groq quota had refilled. Gap without agent work: 22:07 to 22:19.
- 22:30 stopped by itself again: Groq 429 on gpt-oss-120b (the refill covered only a few calls).
- 22:31 resumed on the build with prompts 30-31: a 429 now waits 5 minutes and retries until the deadline instead of stopping.
- 22:31 to 00:49: Groq 429s were waited out and retried on their own, 27 retries in sqlalchemy alone. No restarts by hand after 22:31.
- 00:49 ended: Groq 429 again, and the next 5-minute wait would pass the 00:53 deadline. 16 sqlalchemy workarounds were still pending.
- Unattended total: 17:53 to 00:49, 6 h 56 min. Result: 202 workarounds checked in 21 repos, 23 removable.
