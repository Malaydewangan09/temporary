Add a hand-off from the Omega agent to Tirion. Run `npm run build && npm test`, then commit with one line: `feat: omega plans the removal and tirion edits the code`. No AI attribution.

Today the Omega remover returns a unified diff, and weak models often return broken diffs. Change it so Omega decides and describes the removal, and Tirion makes the code change.

1. `agents/remover/omega.agent.json`: change the instructions. Omega must reply either with exactly one line `KEEP: <reason in one sentence>`, or with `PLAN:` followed by plain instructions for an editor: which lines of the file to delete or replace and what the code should look like after. It must not write a diff. Keep the same rules: remove only the workaround and its comment, never add code, never touch other files.

2. `src/agent/index.ts`: add `{ kind: 'plan'; plan: string }` to `AgentAnswer`. `parseAgentAnswer` returns `plan` when the text contains a line starting with `PLAN:` (the plan is everything after `PLAN:`, trimmed, can be several lines). Keep the existing diff and KEEP parsing.

3. New `src/editor/index.ts` exporting `runTirionEditor(root: string, file: string, plan: string): Promise<EditorAnswer>` where `EditorAnswer` is `{ kind: 'diff'; diff: string } | { kind: 'unusable'; reason: string } | { kind: 'failed'; reason: string }`.
   - Record `git rev-parse HEAD` in `root`. Make a temp dir with `mkdtemp`, add a detached worktree there with `git worktree add --detach <copy> HEAD`.
   - Write a prompt file in the temp dir: `Edit only ${file}. ${plan} Do not change any other file. Do not run tests. Do not commit.`
   - Run `tirion -C <copy> --mode build --access workspace --build-provider-profile <p> --build-base-model <m> --prompt @<promptfile>` with execFile (no shell), timeout 15 minutes. `<p>` is `TEMPORARY_TIRION_PROFILE` or `google`, `<m>` is `TEMPORARY_TIRION_MODEL` or `gemini-3.5-flash-lite`.
   - If tirion exits non-zero, return `failed` with the last non-empty stderr line, capped at 200 characters. If stderr contains `RESOURCE_EXHAUSTED`, `quota` or `rate limit` (case-insensitive), the reason must start with `429 rate limit: ` so the night's existing rate-limit wait applies.
   - Take the diff with `git -C <copy> diff <recorded sha> -- <file>` so it works even if Tirion committed. Empty diff returns `unusable` with reason `tirion made no change`.
   - Always remove the worktree (`git worktree remove --force`) and the temp dir in `finally`.
   - Make the command runner injectable through an optional fourth argument so tests do not call tirion.

4. Tests in `test/editor.test.ts`: with a fake runner that edits the file in the copy, the result is a diff of that file. With a fake runner that changes nothing, the result is `unusable`. With a fake runner that throws, the result is `failed`. Add a test in the agent tests that a `PLAN:` reply parses as `plan`.

Do not change `src/night/` in this prompt.
