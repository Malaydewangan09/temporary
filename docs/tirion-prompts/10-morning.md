The night run works. Now turn its results into pull requests on the user's fork, gate them with SonarQube Cloud, and write the morning letter the user reads over coffee.

## 1. Pull requests (`src/prs/`)
`npx temporary prs <dir>` reads `<dir>/.temporary/night.json`. For every `removable` result:
1. Branch `temporary/<owner>-<repo>-<number>` from the default branch, apply the diff, commit with a one-line message: `chore: remove workaround for <owner>/<repo>#<number>, fixed <date>`.
2. Push the branch to `origin` and open a pull request with `gh pr create` against the fork itself (`--repo` set to the fork from `git remote get-url origin`). Never open pull requests on any other repository.
3. Body, short: the comment that was removed, the issue link and when it was closed, how long the workaround outlived the fix, the test command and both durations.
4. Skip results that already have an open PR for the same branch. Record the PR URL in the state file.
All git and gh calls with `execFile` and argument arrays.

## 2. SonarQube gate (`src/gate/`)
For each PR, read the quality gate from SonarQube Cloud: `GET https://sonarcloud.io/api/qualitygates/project_status?projectKey=<key>&pullRequest=<n>`. The project key comes from `--sonar-key`. Use `SONAR_TOKEN` from env only if set, never log it.
Status: `passed`, `failed`, or `pending` when no analysis exists yet. Poll every 30 seconds for at most 10 minutes per PR, then leave it `pending`. A failed request gives `pending` with the reason, never a throw.

## 3. Morning letter (`src/letter/`)
`npx temporary letter <dir>` writes `<dir>/.temporary/morning.md` and `morning.html` from the state file.
- Opening line, counted from results: "While you slept, temporary checked N workarounds. K can go."
- One entry per `removable` result, oldest outlived first: "Temporary since <month year>. The bug was fixed <month year>. It stayed <n years m months> after it stopped being needed. Tests pass without it. PR #<n>, SonarQube gate <status>." Then the one-line diff summary and the PR link.
- A short section for `needed` ("still holding something up") with the failing test line, and a one-line count for `keep`, `inconclusive` and `unusable` with their reasons.
- The run facts at the bottom: started, finished, hours, candidates, from the log.
- The HTML version is one self-contained file, plain and readable, no external assets.
- Nothing is merged automatically. The letter ends with the command to merge one: `gh pr merge <url> --squash`. A person decides.

## 4. Tests
- PRs: fake git/gh runner, two removable results give two branches and two `gh pr create` calls aimed at the fork, an existing PR is skipped.
- Gate: mocked fetch for passed, failed, no analysis yet, and a network error.
- Letter: a fixture state file gives the right opening counts, oldest outlived first, and the "stayed 3 years 2 months" wording.

## 5. README
Add "In the morning": the prs, gate and letter commands, and that nothing merges without a person.

## Rules
- No secrets in code, tests or logs.
- Functions small, constants named.
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary of the files and the test result when done.
