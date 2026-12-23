The two handoff tests do not exist yet: `test/night.test.ts` has no test that mentions `handoff` or `editor`, and the suite still has 66 tests. Add them now, then delete `test/added-night-tests.md`. Run `npm run build && npm test` (expect 68 tests), then amend nothing: make a new commit with one line `test: add omega to tirion handoff tests`. No AI attribution.

Add these two tests inside the existing `describe('runNight', ...)` block, after the test named 'keeps the agent diff when removal testing is inconclusive'. Follow that test's exact shape (tempRoot, runNight with find, check, age, agent, removalTest, then rm in finally):

1. `it('hands an omega plan to the tirion editor and tests its diff', ...)`
   - `agent: async () => ({ kind: 'plan' as const, plan: 'Remove the workaround on line 3.' })`
   - `editor: async () => ({ kind: 'diff' as const, diff: patch })`
   - `removalTest: async () => ({ status: 'removable' as const, testCommand: 'fake' })`
   - expect `result.candidates[0].result` toMatchObject `{ status: 'removable', plan: 'Remove the workaround on line 3.' }`
   - read `.temporary/night.log.jsonl` the same way line 31 does, and expect one entry with `event === 'handoff'` and one with `event === 'tirion_finished'`.

2. `it('marks a plan unusable when the tirion editor makes no change', ...)`
   - same agent as above
   - `editor: async () => ({ kind: 'unusable' as const, reason: 'tirion made no change' })`
   - expect `result.candidates[0].result` toMatchObject `{ status: 'unusable', plan: 'Remove the workaround on line 3.' }`

Touch no other file.
