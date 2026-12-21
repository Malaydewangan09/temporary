Several repos for the 6-hour queue need a step before their tests can run, because the step writes git-ignored files (terser builds `dist/`, jsdom generates `lib/jsdom/living/generated`). The throwaway copy does not have those files, so the baseline fails.

## Change (`src/trial/`, `src/night/`, `src/night/queue.ts`, CLI)
1. An optional setup command per repo. Queue line: `<path> | <test command> | <minutes> | <setup command>`. Empty fields keep their defaults, so `<path> | npm test | | npm run build` works. Single-repo `night` and `try` get `--setup "<command>"`.
2. In the copy: link node_modules, run setup, run the baseline. After applying the patch: run setup again, then the tests. Setup goes through `parseCommand` (no shell) and uses the same time limit as a test run.
3. If setup fails before the baseline: `inconclusive`, reason "setup failed: <first error line>". If setup fails after applying the patch: `needed`, because the removal broke the build.
4. Log a `setup_finished` event with its duration.

## Tests
- A fixture whose test needs a file that setup writes: baseline passes only with setup.
- A patch that makes setup fail after applying gives `needed`.
- A queue line with an empty minutes field and a setup command parses correctly.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
