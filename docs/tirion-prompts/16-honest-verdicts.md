A real prettier night gave 3 `removable` results. Two are real removals. One only deleted a comment that links to a babel PR as a reference ("Similar to babel"). That is not a workaround, and a PR for it would be noise. Separately, every "temporary since" date was wrong because the clone was shallow, so git blame put every line on the one commit it had.

## 1. Comment-only removals are not removals (`src/night/`)
After a `removable` result, look at `appliedDiff`. If every removed line is a comment (`//`, `#`, `/*`, `*`, `*/`, `<!--`) or blank and nothing is added, record the result as `keep` with reason "only a reference comment, nothing to remove". No PR for it.

## 2. Shallow clones (`src/age/`)
Before running blame, check `git rev-parse --is-shallow-repository`. If it prints `true`, leave out `writtenAt` and add `ageNote: "shallow clone, run git fetch --unshallow for dates"`. The letter then prints "temporary since an unknown date" and shows the note once at the end. `fixedAt` and the "stayed after the fix" time stay as they are (they come from the issue, not from blame).

## Tests
- A removable result whose diff only deletes comment lines becomes `keep` with that reason.
- In a shallow fixture repo (`git clone --depth 1 file://...`), age has no `writtenAt` and has the note.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
