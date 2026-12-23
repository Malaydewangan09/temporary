# temporary

It finds old workarounds and helps remove the ones whose upstream bugs are fixed.

Nothing lasts longer than a temporary fix.

Site: [temporary-fix.vercel.app](https://temporary-fix.vercel.app) · Demo video: [youtu.be/EVRfJX44rK8](https://youtu.be/EVRfJX44rK8) · SonarQube Cloud: [Malaydewangan09_temporary](https://sonarcloud.io/project/overview?id=Malaydewangan09_temporary)

![Run 3: Omega hands each plan to Tirion, the tests decide, and PRs merge only after the SonarQube gate passed](docs/handoff.gif)

- 202 workarounds checked in 21 repos over 6 h 56 min, unattended. 23 can be removed.
- An Omega agent writes the plan, Tirion makes the edit, the project's own tests decide.
- Nothing merges until SonarQube passes, and a person runs the merge.

### Check it yourself

- A real Omega to Tirion handoff: [line 3 of the run 3 log](https://github.com/Malaydewangan09/temporary/blob/main/runs/2026-12-23/repos/aiohttp/night.log.jsonl#L3)
- The unattended run, 12:23 to 19:19 UTC: [first](https://github.com/Malaydewangan09/temporary/blob/main/runs/2026-12-22/queue.log.jsonl#L1) and [last](https://github.com/Malaydewangan09/temporary/blob/main/runs/2026-12-22/queue.log.jsonl#L778) line of the queue log
- The pull-the-plug resume: [the `resumed` event](https://github.com/Malaydewangan09/temporary/blob/main/runs/2026-12-22/queue.log.jsonl#L63)
- Merged only after the gate passed: [PR #1](https://github.com/Malaydewangan09/prettier/pull/1) and [PR #2](https://github.com/Malaydewangan09/prettier/pull/2) on the prettier fork
- The gate on main: [SonarQube Cloud](https://sonarcloud.io/project/overview?id=Malaydewangan09_temporary)
- What went wrong, in plain words: [the run report](https://temporary-fix.vercel.app/report/)

## Why

Every codebase has a `// workaround for <link>` that outlives its bug. `temporary` finds those comments, checks the linked issue, and tests whether the workaround can go.

## Quick start

```sh
git clone https://github.com/Malaydewangan09/temporary && cd temporary
npm ci && npm run build && npm link

# 1. Find workarounds whose bug is closed (about 15 seconds, no model needed)
git clone --depth 1 https://github.com/terser/terser /tmp/terser
GITHUB_TOKEN=$(gh auth token) temporary scan /tmp/terser

# 2. One night on it, with the Omega agent (needs `omega login`)
cd /tmp/terser && npm ci
TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b \
  temporary night . --hours 1 --test "npm test" --setup "npm run build"
temporary letter .
```

scan prints one JSON line per workaround with the linked issue's state and closed date. `night` writes its log to `.temporary/night.log.jsonl` and can be stopped and rerun, it resumes where it stopped.

## How a night works

The crew scans the repository, checks the linked issue, and asks the Omega agent to write the removal or say `KEEP`. A removal test proves the change in a throwaway copy. `temporary` opens PRs on your fork and checks the SonarQube gate. In the morning it writes a letter. Nothing merges without a person.

## The agents

- **Scanner** (`src/finder`, `src/issues`, no model): finds comments that link to an issue or PR and asks GitHub if it is closed as fixed.
- **Remover** (`agents/remover/omega.agent.json`, Omega): gets the comment, the code around it and the issue, and replies with a `PLAN` (which lines to delete or replace) or `KEEP` when unsure. It does not write code. `temporary night` runs it once per workaround with `omega run --spec agents/remover/omega.agent.json`.
- **Editor** (`src/editor`, Tirion): Omega hands every plan to Tirion, which makes the edit in a throwaway git worktree. Only the diff of that one file comes back. The log records a `handoff` and a `tirion_finished` event for each one.
- **Removal test** (`src/trial`, no model): applies the diff in a throwaway copy and runs the project's own tests before and after.
- **PR and gate** (`src/prs`, `src/gate`): opens a pull request on your fork for each removable result and reads its SonarQube quality gate.
- **Merge** (`src/merge`): `temporary merge` reads the gate fresh and merges only when it passed. It refuses on `failed` or `pending`. The night never calls it, a person does.
- **Letter** (`src/letter`): writes the morning summary. A person decides what merges.

To run the remover on its own, outside a night: `omega run --spec agents/remover/omega.agent.json --backend groq --model openai/gpt-oss-120b --input "<the comment, the code around it and the issue, as text>"`.

## Results

### Last real run

<!-- results -->
Run 2, 22 Dec 2026, 17:53 to 00:49 IST, unattended. Omega on Groq `openai/gpt-oss-120b` and `gpt-oss-20b`. Logs, queue state and the morning letter are in [`runs/2026-12-22/`](runs/2026-12-22/).

| | count |
|---|---|
| Workarounds checked | 202 in 21 repos |
| Removable (tests pass without it) | 23 |
| Needed (tests fail without it) | 19 |
| Inconclusive (the tests gave no clear answer: already failing, timed out, or setup failed) | 87 |
| Keep (the agent said keep) | 47 |
| Unusable (agent answer could not be applied) | 10 |
| Not reached before the deadline | 16 |

What went wrong: Groq rate limits stopped it three times (19:29, 22:07, 22:30). It was restarted by hand eight times: once for the pull-the-plug test, four times to add repos to the queue, three times after those rate limits. Every restart is in [`NOTES.md`](runs/2026-12-22/NOTES.md). After 22:31 it waited out every 429 by itself. It ended at 00:49 on a 429 that would have run past the deadline. No pull requests were opened in this run. [PR #1](https://github.com/Malaydewangan09/prettier/pull/1) on the prettier fork is from run 1.

### Run 3: Omega plans, Tirion edits

23 Dec 2026, 11:36 to 11:56 IST, aiohttp, pylint and poetry. Omega on Groq, Tirion on Vercel `openai/gpt-5-mini`. 16 workarounds: 6 handed to Tirion, 2 removable, 1 needed, 13 keep. Logs in [`runs/2026-12-23/`](runs/2026-12-23/). Afterwards `temporary merge` merged [PR #1](https://github.com/Malaydewangan09/prettier/pull/1) and [PR #2](https://github.com/Malaydewangan09/prettier/pull/2) on the prettier fork, each after its SonarQube gate passed.

### Earlier run

Run 1, 21 Dec 2026, six repos, shorter than six hours: 126 workarounds, 25 removable, 29 needed, 13 inconclusive, 59 keep. It produced PR #1. Logs in [`runs/2026-12-21/`](runs/2026-12-21/).

## Commands

```sh
temporary scan <directory>
temporary try <directory> --patch <file.diff> [--test "<command>"]
TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b temporary night <directory> [--hours 6]
temporary night --queue <file> [--hours 6]
temporary prs <directory>
temporary prs --queue <file>
temporary gate <directory> --sonar-key <key>
temporary merge <directory> --sonar-key <key> --pr <number>
temporary letter <directory>
temporary letter --queue <file>
```

Environment variables:
- `TEMPORARY_BACKEND`: Backend provider for Omega (default: `openai`).
- `TEMPORARY_MODEL`: Model name for Omega (default: `gpt-5.6-terra`).
- `TEMPORARY_TIRION_PROFILE`: Tirion provider profile for the editor (default: `google`).
- `TEMPORARY_TIRION_MODEL`: Tirion model for the editor (default: `gemini-3.5-flash-lite`).

Requirements: Node 22.18+, git, `gh` signed in, Omega signed in, and Tirion with a provider profile.

## Safety

Commands run without a shell. Patch paths are checked. Runs happen only in throwaway copies. PRs are opened only on repositories you own, never upstream.

## Built with

Tirion is the main build tool; every feature was built from prompts in `docs/tirion-prompts/`. Omega is the remover agent. SonarQube Cloud is the quality gate on this repo and on every PR. Claude Code is a side tool for planning and review. One exception: after Tirion on gemini-3.5-flash-lite failed repeatedly to write a correct test for the zero-context apply step, Claude Code wrote that one test (`applies a zero-context hunk in the middle of a file` in `test/trial.test.ts`). The fix itself came from Tirion. Claude Code also copied the run 2 logs into `runs/` unchanged and wrote the Results section above from them, because Tirion's model quota was used up that night. Outside this repo, Claude Code built the landing page and cut the demo video. Models used: Gemini (through Tirion), and Groq `gpt-oss-120b` / `gpt-oss-20b` (through Omega).

## Limits, honestly

A removal is only as safe as the project's tests. Agents often say `KEEP` when unsure. Projects whose tests depend on git state (for example, `np`) come back inconclusive.
