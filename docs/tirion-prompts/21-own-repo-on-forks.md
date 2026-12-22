On the prettier fork, the finder treated prettier's own links (prettier/prettier#18455, #16913) as upstream workarounds. The own-repo check reads only `origin`, and on a fork `origin` is the user's copy (Malaydewangan09/prettier), not prettier/prettier.

## Change (`src/finder/`)
A repo's own names are: the owner/repo of `origin`, the owner/repo of a remote named `upstream` if present, and the GitHub parent of `origin` if it is a fork (`gh api repos/<owner>/<repo> --jq .parent.full_name`, skipped quietly when `gh` fails or there is no parent). Links to any of these are own-repo links and are skipped, as today.

## Tests
- A fixture with `origin` = a/x and `upstream` = b/x skips a link to b/x#1 and keeps c/y#2.
- When the parent lookup fails, the finder still works with `origin` only.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
