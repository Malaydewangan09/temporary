# temporary

> Work in progress.

`temporary` finds code comments that document workarounds for resolved upstream GitHub issues, checks their status, and helps identify workarounds that may be removable.

## Run

```sh
npx temporary scan <directory>
```

## Built with

- Tirion as the main build tool
- Omega for the agents
- SonarQube Cloud, which analyses every push and pull request
- Claude Code as a side tool for planning and review
