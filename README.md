# temporary

> Work in progress.

`temporary` finds code comments that document workarounds for resolved upstream GitHub issues, checks their status, and helps identify workarounds that may be removable.

## Run

```sh
npx temporary scan <directory>
```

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
