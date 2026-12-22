# temporary

It finds old workarounds and helps remove the ones whose upstream bugs are fixed.

Nothing lasts longer than a temporary fix.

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

## Results

### Last real run

<!-- results -->
Run 2, 22 Dec 2026, 17:53 to 00:49 IST, unattended. Omega on Groq `openai/gpt-oss-120b` and `gpt-oss-20b`. Logs, queue state and the morning letter are in [`runs/2026-12-22/`](runs/2026-12-22/).

| | count |
|---|---|
| Workarounds checked | 202 in 21 repos |
| Removable (tests pass without it) | 23 |
| Needed (tests fail without it) | 19 |
| Inconclusive (suite failed before the change, or timed out) | 87 |
| Keep (the agent said keep) | 47 |
| Unusable (agent answer could not be applied) | 10 |
| Not reached before the deadline | 16 |

What went wrong: Groq rate limits stopped it three times (19:29, 22:07, 22:30). It was restarted by hand eight times: once for the pull-the-plug test, four times to add repos to the queue, three times after those rate limits. Every restart is in [`NOTES.md`](runs/2026-12-22/NOTES.md). After 22:31 it waited out every 429 by itself. It ended at 00:49 on a 429 that would have run past the deadline. No pull requests were opened in this run. [PR #1](https://github.com/Malaydewangan09/prettier/pull/1) on the prettier fork is from run 1.

## Commands

```sh
temporary scan <directory>
temporary try <directory> --patch <file.diff> [--test "<command>"]
TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b temporary night <directory> [--hours 6]
temporary night --queue <file> [--hours 6]
temporary prs <directory>
temporary prs --queue <file>
temporary letter <directory>
temporary letter --queue <file>
```

Environment variables:
- `TEMPORARY_BACKEND`: Backend provider for Omega (default: `openai`).
- `TEMPORARY_MODEL`: Model name for Omega (default: `gpt-5.6-terra`).

Requirements: Node 22.18+, git, `gh` signed in, and Omega signed in.

## Safety

Commands run without a shell. Patch paths are checked. Runs happen only in throwaway copies. PRs are opened only on repositories you own, never upstream.

## Built with

Tirion is the main build tool; every feature was built from prompts in `docs/tirion-prompts/`. Omega is the remover agent. SonarQube Cloud is the quality gate on this repo and on every PR. Claude Code is a side tool for planning and review. One exception: after Tirion on gemini-3.5-flash-lite failed repeatedly to write a correct test for the zero-context apply step, Claude Code wrote that one test (`applies a zero-context hunk in the middle of a file` in `test/trial.test.ts`). The fix itself came from Tirion. Claude Code also copied the run 2 logs into `runs/` unchanged and wrote the Results section above from them, because Tirion's model quota was used up that night.

## Limits, honestly

A removal is only as safe as the project's tests. Agents often say `KEEP` when unsure. Projects whose tests depend on git state (for example, `np`) come back inconclusive.
