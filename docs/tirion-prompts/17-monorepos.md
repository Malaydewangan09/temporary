The 6-hour queue needs monorepos (storybook, typescript-eslint, jest, babel, vue core, react-router). Their packages each have a `node_modules` folder. The removal test only links the root one into the throwaway copy, so their tests fail before any change.

## 1. Link every node_modules (`src/trial/`)
After creating the worktree, find every `node_modules` directory in the original project that is not inside another `node_modules` (and not inside `.git`), and symlink each one to the same relative path in the copy. Use absolute targets. Cap the search depth at 6. Skip a path whose parent folder does not exist in the copy.

## 2. Test command per repo in the queue file (`src/night/queue.ts`)
A queue line may be `<path>` or `<path> | <test command>`. The command goes through the existing `parseCommand` (no shell). The single-repo night gets `--test "<command>"` for the same.

## 3. Time limit per test run
Keep the existing limit, but let the queue line set it: `<path> | <command> | <minutes>`. Default stays as today.

## Tests
- A fixture with `packages/a/node_modules/x` gets the link in the copy, and a nested `node_modules/y/node_modules` is not linked separately.
- Queue lines with a command and with a command plus minutes parse correctly, and a bare path still works.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
