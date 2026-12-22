The real night run found 10 "removable" workarounds in pip, and 6 were in `src/pip/_vendor/`, code copied in from other projects. A project never edits vendored code by hand, so a PR there is wrong.

## Change (`src/finder/`)
Skip files under any folder named `_vendor`, `vendor`, `vendored`, `third_party`, `third-party`, `extern` or `node_modules`, at any depth. Keep the existing test and fixture folder rules.

## Change (`src/prs/`)
Before opening a PR, skip a candidate whose file is under one of those folders, with reason "vendored code", so results already recorded are also safe.

## Tests
- A workaround in `src/pkg/_vendor/lib.py` is not found, and one in `src/pkg/core.py` is.
- The PR step skips a recorded removable candidate in a vendored path.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
