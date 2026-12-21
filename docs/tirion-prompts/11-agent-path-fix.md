A real night run on sindresorhus/np found a bug: every agent call failed in 0.3 seconds and was logged only as `unusable`.

## Cause
`src/agent/index.ts` resolves the spec as `join(root, 'agents/remover/omega.agent.json')`, where `root` is the repo being scanned. The spec lives in temporary's own folder, not in the scanned repo.

## Fix
1. Resolve the spec from temporary's install location: `fileURLToPath(new URL('../../agents/remover/omega.agent.json', import.meta.url))`, so it works from `dist/agent/index.js`. Check the relative path from the built file and from the source file in tests.
2. Make sure `agents/` ships with the package (`files` in package.json if it exists).
3. When the agent call fails, keep a short reason: the first line of stderr, or the error message, at most 200 characters. Never include the agent input. Put it in the result and in the `agent_answered` log line as `reason`.
4. Before the first candidate, check once that the spec file exists and that `omega --version` runs. If not, stop the run with a clear one-sentence error instead of marking every candidate `unusable`.

## Guard in `src/prs/`
5. Before pushing anything, check that `origin` is owned by the signed-in GitHub user (`gh api user --jq .login` must equal the owner in the origin URL, case-insensitive). If not, stop with: "origin is <owner>/<repo>, not your fork. Fork it and point origin at the fork first." Nothing is pushed and no PR is opened.

## Tests
- `prs` with an origin owned by someone else pushes nothing and opens no PR.
- The resolved spec path exists when running from source.
- A failing agent call gives `unusable` with the stderr first line as reason, and the log line carries it.
- A missing spec stops the run before any candidate starts.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
