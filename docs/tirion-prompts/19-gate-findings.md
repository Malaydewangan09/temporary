SonarQube Cloud fails the quality gate on main with two security findings, both in the `gate` branch of `src/cli.ts`:
- tssecurity:S8707 (line 60), path traversal: the directory argument is used as is to build `.temporary/night.json`.
- tssecurity:S8689 (line 63), sensitive data in logs: the whole night state, including agent diffs and test output, is printed.

## Fix
1. Resolve the directory with `path.resolve` like the other commands, and build the state path with `path.join`. Refuse to run if the resolved state file is not inside `<root>/.temporary/`.
2. Print only a summary: one line per pull request with candidate id, PR URL and gate status. Never print diffs, test output or the full state.
3. Check the other commands for the same two patterns and fix any you find.

## Tests
- `gate` with a relative directory reads the right state file.
- The printed output contains PR URLs and gate status, and no diff text.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
