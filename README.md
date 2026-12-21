# temporary

> Work in progress.

`temporary` finds code comments that document workarounds for resolved upstream GitHub issues, checks their status, and helps identify workarounds that may be removable.

## Run

```sh
npx temporary scan <directory>
```

## The night run

Run the unattended crew with `npx temporary night <dir> [--hours 6]`. It saves its state in `<dir>/.temporary/night.json` and its event log in `<dir>/.temporary/night.log.jsonl`. If the process is killed, the next run resumes completed work instead of rescanning. Each candidate is handled by an Omega agent and checked with the removal test.

## In the morning

After the night run, create pull requests, check their SonarQube Cloud gates, and write the morning letter:

```sh
npx temporary prs <directory>
npx temporary gate <directory> --sonar-key <key>
npx temporary letter <directory>
```

Pull requests target the fork configured as `origin`. Nothing merges automatically; a person decides when to run `gh pr merge <url> --squash`.

## Removal test

The removal test applies a proposed patch in a throwaway Git worktree and compares the project tests before and after it. Run it with:

```sh
npx temporary try <dir> --patch <file.diff> [--test "<command>"]
```

It reports `removable` when tests still pass, `needed` when the patch breaks them, or `inconclusive` when the test cannot be decided.

## Built with

- Tirion as the main build tool
- Omega for the agents
- SonarQube Cloud, which analyses every push and pull request
- Claude Code as a side tool for planning and review
