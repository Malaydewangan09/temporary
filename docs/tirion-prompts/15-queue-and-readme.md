The night run works on one repo. A real night is 6 hours and one repo can finish in under an hour. Let the crew work through a queue of repos, then finish the README.

## 1. Queue (`src/night/`)
`npx temporary night --queue <file> [--hours 6]`
- The file lists one local repo path per line (forks with dependencies already installed). Blank lines and `#` comments are ignored.
- Work through the repos in order with the existing per-repo night run, sharing one deadline: the run stops starting new candidates once `--hours` have passed since the queue started.
- Queue state in `<queue file dir>/.temporary-queue/queue.json`: started time, hours, and per repo `pending`, `running`, `done`. Write it atomically. Each repo keeps its own `.temporary/night.json` as today, so resume works per repo.
- On restart the queue resumes: done repos are skipped, the running repo resumes from its own state.
- One combined log at `<queue file dir>/.temporary-queue/night.log.jsonl`, the same events as today plus `repo_started` and `repo_finished`, each line with the repo path.
- `npx temporary letter --queue <file>` writes one morning letter covering every repo, grouped by repo, with the opening counted over all of them, to `<queue file dir>/.temporary-queue/morning.md` and `.html`.
- `npx temporary prs --queue <file>` runs the existing PR step for each repo.
- The single-repo commands keep working unchanged.

## 2. README (rewrite, plain language, no hype)
Sections, in order:
1. One line: what it does. Then "Nothing lasts longer than a temporary fix."
2. Why: every codebase has a `// workaround for <link>` that outlives its bug. One short paragraph.
3. How a night works: scan, check the issue, Omega agent writes the removal or says KEEP, the removal test proves it in a throwaway copy, PRs on your fork, SonarQube gate, morning letter. Nothing merges without a person.
4. Results: leave a heading "Last real run" with a placeholder line `<!-- results -->` that will be filled from the real run log.
5. Commands: scan, try, night (single and queue), prs, letter. Requirements: Node 22.18+, git, gh signed in, Omega signed in.
6. Safety: commands run without a shell, patch paths checked, runs only in throwaway copies, PRs only on repos you own, never upstream.
7. Built with: Tirion as the main build tool (every feature was built from the prompts in `docs/tirion-prompts/`), Omega for the remover agent, SonarQube Cloud for the quality gate on this repo and on every PR, Claude Code as a side tool for planning and review.
8. Limits, honestly: a removal is only as safe as the project's tests; agents often say KEEP when unsure; projects whose tests depend on git state (for example np) come back inconclusive.

## 3. Tests
- Queue: two fake repos, a shared deadline stops the second repo early; resume skips a done repo; combined log has repo events.
- Queue letter groups by repo and counts across all.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
