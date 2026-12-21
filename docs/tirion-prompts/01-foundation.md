We are building `temporary`: a night crew that finds temporary workarounds in a codebase whose upstream bug is already closed, proves whether each one is still needed, and proposes removing the ones that are not.

This first task sets up the project and builds the first two pieces of real logic. Do not build agents or the Omega workflow yet.

## Stack
- TypeScript on Node 22.18 or later, ES modules, strict mode.
- Vitest with coverage written as lcov to `coverage/lcov.info`.
- No framework. Keep dependencies to what is needed.

## 1. Finder (`src/finder/`)
Given a directory, find comments that say a piece of code is a workaround to remove once an upstream issue is resolved.
- Match comments that contain a GitHub issue or pull request link (`github.com/<owner>/<repo>/issues/<n>` or `/pull/<n>`) AND removal wording, such as: "remove this once", "remove when", "can be removed when", "temporary workaround", "workaround for", "TODO: remove".
- Scan .js, .jsx, .ts, .tsx, .mjs, .cjs, .go, .py files. Skip node_modules, vendor, dist, build, .git and minified files.
- Return one record per match: file path relative to the root, line number, the full comment text, the linked owner/repo/number, and whether it is an issue or pull request.
- A comment block that spans several lines counts once.

## 2. Issue checker (`src/issues/`)
Given a record, ask the GitHub REST API for the linked issue or pull request and classify it:
- `fixed`: closed as completed, or a merged pull request.
- `not-fixed`: closed as not planned, or a pull request closed without merging.
- `open`: still open.
- `unknown`: not found, private, or the request failed.
Include `closed_at` when present. Read an optional `GITHUB_TOKEN` from the environment and never log it. Handle rate limits by returning `unknown` with the reason, not by throwing.

## 3. CLI
`npx temporary scan <dir>` prints the records with their classification as JSON, one object per line.

## 4. Tests
- Finder: fixtures covering a matching line comment, a matching block comment, a link with no removal wording (no match), removal wording with no link (no match), and a skipped folder.
- Issue checker: mock fetch. Cover each of the four classifications, a 404 and a rate limit response.
- No tests for trivial code.

## 5. SonarQube
- Add `sonar-project.properties` with `sonar.organization=malaydewangan09`, `sonar.projectKey=Malaydewangan09_temporary`, sources `src`, tests `test`, and the lcov path.
- Add a GitHub Actions workflow that runs on pushes to main and on pull requests: install, test with coverage, then `SonarSource/sonarqube-scan-action` using the `SONAR_TOKEN` secret. Pin actions to a version.

## 6. README
A short README: what it does in one sentence, how to run the scan, and a "Built with" section that lists Tirion as the main build tool, Omega for the agents, SonarQube Cloud for checks, and Claude Code as a side tool for planning and review. Mark it as work in progress. Plain language, no hype.

## Rules
- No secrets in code, tests or logs.
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary of the files and the test result when done.
