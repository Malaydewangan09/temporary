Add a merge command that refuses unless SonarQube passed. Run `npm run build && npm test`, then commit with one line: `feat: merge a pull request only after its sonarqube gate passes`. No AI attribution.

New CLI command in `src/cli.ts`: `temporary merge <dir> --sonar-key <key> --pr <number>`.
1. Read `.temporary/night.json` in `<dir>`. Find the candidate whose `pr.number` equals `--pr`. If none, print `No pull request <n> in this night's state.` and exit 1.
2. Read the gate fresh with `readQualityGate(key, n)` from `src/gate/index.ts`.
3. If the gate is not `passed`, print `Not merged: SonarQube gate is <status><: reason if any>.` and exit 1. Never merge in this case.
4. If it passed, run `gh pr merge <pr url> --squash` with execFile (no shell), print `Merged <url> after the SonarQube gate passed.`, and save `pr.merged = true` in the state.

Put the logic in a new `src/merge/index.ts` exporting `mergeIfGatePassed(state, prNumber, key, options)` with injectable `readGate` and `runGh` so tests do not call the network. The night run never calls this. A person runs it.

Tests in `test/merge.test.ts`: gate `failed` does not call `gh` and returns a refusal. Gate `pending` does not call `gh`. Gate `passed` calls `gh pr merge` with the PR url and `--squash`. Unknown PR number returns not found. Add the command to the usage line. Touch nothing else.
