The finder and the issue checker work. Next, build the removal test: given a proposed patch that deletes one workaround, prove in a throwaway copy whether the project's tests still pass without it.

This piece is deterministic. It does not decide what to delete. A later agent writes the patch. This task only applies a patch and reports what happened. Do not build agents or the Omega workflow yet.

## 1. Removal test (`src/trial/`)
Input: the project root, a unified diff (the patch), and an optional test command.
1. Make a throwaway copy with `git worktree add --detach <tmpdir> HEAD` under the OS temp folder. If the root is not a git repo, return `inconclusive` with the reason.
2. If the root has `node_modules`, symlink it into the copy. Never run an install.
3. Find the test command when none is given: `npm test` if package.json has a test script, `go test ./...` if go.mod exists, `pytest` if pytest.ini, pyproject.toml or setup.cfg exists. Otherwise `inconclusive`.
4. Run the tests once before the patch (baseline). If the baseline fails, stop with `inconclusive`: "tests already fail without any change".
5. Check the patch with `git apply --check`, then apply it. If it does not apply, return `inconclusive` with the git message.
6. Run the tests again.
7. Always remove the worktree at the end, also on errors and timeouts (`git worktree remove --force`).

Result, one of:
- `removable`: baseline passed, tests pass with the patch.
- `needed`: baseline passed, tests fail with the patch.
- `inconclusive`: anything else, with a one-sentence reason.

Include the test command, the duration of each run in ms, and the last 40 lines of output from the failing run.

## 2. Limits
- Run commands with `execFile` and argument arrays, never a shell string. The patch and file paths come from untrusted input.
- Each test run has a timeout (default 10 minutes, set in one constant). A timeout gives `inconclusive`.
- Cap the captured output at 200 KB per run.
- A patch may only touch files inside the copy. Reject paths with `..` or absolute paths before applying.

## 3. CLI
`npx temporary try <dir> --patch <file.diff> [--test "<command>"]` prints the result as one JSON object.

## 4. Tests
Build small real git repos in a temp folder, with a tiny package whose test runs `node --test`. No network.
- A patch that keeps the tests passing gives `removable`.
- A patch that breaks a test gives `needed`, with the failing output included.
- A patch that does not apply gives `inconclusive`.
- A failing baseline gives `inconclusive` and the patch is never applied.
- A patch touching `../outside.txt` is rejected.
- A test command that runs past a short timeout gives `inconclusive`, and the worktree is gone afterwards.
- After every case the worktree list is back to one entry.

## 5. README
Add a short "Removal test" section: what it proves, the CLI line, and the three results. Plain language.

## Rules
- No secrets in code, tests or logs.
- Keep functions small. Named constants for the timeout and output caps.
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary of the files and the test result when done.
