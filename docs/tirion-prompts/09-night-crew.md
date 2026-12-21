The finder, issue checker and removal test work. Now build the night crew: an unattended run that goes through every candidate, asks an Omega agent to write the removal, proves it with the removal test, and survives being killed halfway.

## 1. The remover agent (`agents/remover/omega.agent.json`)
An Omega agent spec. Model left as a placeholder, the backend and model are passed at run time. No tools, no skills, no handoffs.
Instructions, in this order:
- Input: one workaround comment, the linked issue (title, state, closed date), and the code around it with line numbers.
- Must: reply with ONLY a unified diff in git format (`diff --git a/<path> b/<path>`) that removes the workaround and its comment and leaves the plain code the workaround was standing in for. Touch only that file.
- Must: when the code is not a workaround for that issue, or removing it is unsafe or unclear, reply with exactly one line `KEEP: <reason in one sentence>`.
- Must not: rename, reformat or refactor anything else. Never add code.
Validate it with `omega validate --spec`.

## 2. Agent runner (`src/agent/`)
- Build the input from a candidate: the comment, the issue title and closed date, and the file lines from 40 above to 40 below the comment, numbered.
- Run `omega run --spec agents/remover/omega.agent.json --backend openai --model <model> --input <text>` with `execFile` (argument array, no shell). Model from env `TEMPORARY_MODEL`, default `gpt-5.6-terra`. Timeout 5 minutes, a named constant.
- Parse the answer: a `KEEP:` line gives `keep` with the reason. Otherwise take the diff from the first `diff --git` line, also when it sits inside a ``` fence. Anything else gives `unusable`.
- Treat the answer as untrusted. Never apply it here: the removal test already checks paths and applies it in a throwaway copy.
- Take the runner as an injectable function so tests never call Omega.

## 3. Age of each workaround (`src/age/`)
- `git blame --porcelain -L <line>,<line>` on the comment gives the date the workaround was written.
- With the issue `closed_at`, return `writtenAt`, `fixedAt` and `outlivedDays` (days from fix until now). Missing data gives undefined fields, never a throw.

## 4. The night run (`src/night/`)
`npx temporary night <dir> [--hours 6]`
1. Scan with the finder and the issue checker. Keep only `fixed` candidates, strong signal first.
2. Keep a state file at `<dir>/.temporary/night.json`: started time, hours, and every candidate with status `pending`, `done` and its result. Write it atomically (write a temp file, then rename) after every change.
3. If the state file exists, resume: keep the results already done, start again from the first candidate not done. Do not rescan.
4. For each candidate: age, then the agent, then the removal test when the agent returned a diff. Result is one of `removable`, `needed`, `inconclusive`, `keep`, `unusable`, with the reason, the diff when there is one, and the age fields.
5. Append every event to `<dir>/.temporary/night.log.jsonl`, one JSON object per line with an ISO timestamp: run started or resumed, candidate started, agent answered (kind and duration), test result, run finished. A heartbeat line every 5 minutes while a test runs.
6. Stop starting new candidates once `--hours` have passed. Finish the current one, then write `finished`.
7. Ctrl+C or a kill leaves the state file valid. The next start resumes.
Add `.temporary/` to the scanned repo's results only. Never commit it there.

## 5. Tests
- Agent parsing: a fenced diff, a bare diff, a KEEP line, and junk giving `unusable`.
- Night run with a fake agent and a fake removal test over three candidates: results recorded in order, one log line per event.
- Resume: a state file with one candidate done gives two new results, not three, and a `resumed` log line.
- Hours limit: with a fake clock, the run stops starting new candidates after the limit.
- Atomic write: the state file is never half written (write then rename).
- Age: a fixture git repo with a known commit date gives the right `writtenAt`.

## 6. README
Add "The night run": the command, where state and log live, that a killed run resumes, and that the agent runs on Omega. Plain language.

## Rules
- No secrets in code, tests or logs. Never log the full agent input, only the candidate id and sizes.
- Functions small, constants named.
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary of the files and the test result when done.
