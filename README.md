# temporary

It finds old workarounds and helps remove the ones whose upstream bugs are fixed.

Nothing lasts longer than a temporary fix.

## Why

Every codebase has a `// workaround for <link>` that outlives its bug. `temporary` finds those comments, checks the linked issue, and tests whether the workaround can go.

## How a night works

The crew scans the repository, checks the linked issue, and asks the Omega agent to write the removal or say `KEEP`. A removal test proves the change in a throwaway copy. `temporary` opens PRs on your fork and checks the SonarQube gate. In the morning it writes a letter. Nothing merges without a person.

## Results

### Last real run

<!-- results -->

## Commands

```sh
npx temporary scan <directory>
npx temporary try <directory> --patch <file.diff> [--test "<command>"]
TEMPORARY_BACKEND=groq TEMPORARY_MODEL=openai/gpt-oss-120b npx temporary night <directory> [--hours 6]
npx temporary night --queue <file> [--hours 6]
npx temporary prs <directory>
npx temporary prs --queue <file>
npx temporary letter <directory>
npx temporary letter --queue <file>
```

Environment variables:
- `TEMPORARY_BACKEND`: Backend provider for Omega (default: `openai`).
- `TEMPORARY_MODEL`: Model name for Omega (default: `gpt-5.6-terra`).

Requirements: Node 22.18+, git, `gh` signed in, and Omega signed in.

## Safety

Commands run without a shell. Patch paths are checked. Runs happen only in throwaway copies. PRs are opened only on repositories you own, never upstream.

## Built with

Tirion is the main build tool; every feature was built from prompts in `docs/tirion-prompts/`. Omega is the remover agent. SonarQube Cloud is the quality gate on this repo and on every PR. Claude Code is a side tool for planning and review. One exception: after Tirion on gemini-3.5-flash-lite failed repeatedly to write a correct test for the zero-context apply step, Claude Code wrote that one test (`applies a zero-context hunk in the middle of a file` in `test/trial.test.ts`). The fix itself came from Tirion.

## Limits, honestly

A removal is only as safe as the project's tests. Agents often say `KEEP` when unsure. Projects whose tests depend on git state (for example, `np`) come back inconclusive.
