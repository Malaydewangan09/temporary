Wire the Tirion editor into the night run. Run `npm run build && npm test`, then commit with one line: `feat: night hands each omega plan to tirion`. No AI attribution.

In `src/night/index.ts`, when the agent answer is `{ kind: 'plan' }`:
1. Log a `handoff` event with `candidateId`, `from: 'omega'`, `to: 'tirion'`.
2. Call the editor: `options.editor ?? runTirionEditor` from `src/editor/index.ts`, with `(root, candidate.record.file, answer.plan)`. Add `editor` to `NightRunOptions` with the same signature so tests can inject it.
3. Log `tirion_finished` with `candidateId`, `kind` and `durationMs`.
4. If the editor returns `diff`, continue exactly as a diff answer does today (removal test in a throwaway copy, same result fields). Store the plan on the result as `plan`.
5. If the editor returns `unusable`, the result is `unusable` with its reason and the plan.
6. If the editor returns `failed`, treat it the same way as a failed agent answer: the existing retry loop (including the rate-limit wait) applies to the whole agent plus editor step, and after the last retry the night logs `agent_unavailable` and stops as today.

Add `plan?: string` to `NightResult`. Diff answers from the agent keep working unchanged.

Tests in `test/night.test.ts`: a plan answer with an injected editor that returns a diff ends as a tested result with `plan` set and logs `handoff` and `tirion_finished`. A plan answer whose editor returns `unusable` ends as `unusable`. Touch nothing else.

Also clean up two things from the previous change:
- Remove the `'plan'` value from `NightResult.status` and the early `if (answer.kind === 'plan') return { status: 'plan', ... }` in `makeResult`. A plan answer must go through the editor as described above.
- In `src/editor/index.ts`, remove the temp directory with `rm(tmpDir, { recursive: true, force: true })` in the outer `finally`.
