A real night run on prettier found a bug: run as `temporary night .`, every removal test failed its baseline in about 100 ms with no output.

## Cause
The root stays relative ("."). In `src/trial/index.ts`, `symlink(join(root, 'node_modules'), join(copy, 'node_modules'))` then creates a relative link `node_modules -> node_modules` inside the copy, a link to itself. The test runner cannot load anything and exits at once. With an absolute root the same test passes.

## Fix
1. Resolve the root with `path.resolve` once at every CLI entry (`scan`, `try`, `night`, `prs`, `letter`) and again at the top of `runRemovalTest`, so library callers are safe too.
2. Add a check after creating the link: if `node_modules` in the copy does not resolve to a directory, return `inconclusive` with "node_modules link is broken".
3. When a baseline fails in under 2 seconds with almost no output, add the exit code to the reason, so this kind of failure is visible in the log.

## Tests
- `runRemovalTest('.', patch)` from inside a fixture repo with a `node_modules` folder gives the same result as with the absolute path, and the link in the copy points to the real folder.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
