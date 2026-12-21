Review fixes for the scan. Fix each one, add a test that fails before the fix, and keep everything else as it is.

1. Old issues are misclassified. GitHub only records `state_reason` for issues closed since 2022, so many closed issues have `state_reason: null`. Today they become `not-fixed`. Add a fifth classification, `closed`, for a closed issue with no reason recorded. `not-fixed` is only for `not_planned` (GitHub's real value, with an underscore) or a pull request closed without merging. A `closed` item is still a candidate to check later.

2. Python comments are never found. The scanner only reads `//` and `/* */`. For `.py` files read `#` comments, and treat consecutive `#` lines as one comment block. Do not match `#` inside Python strings.

3. Repeated requests. Several comments often link the same issue. Look up each owner/repo/number once per scan and reuse the result.

4. A comment with several GitHub links only checks the first. Return one record per linked issue or pull request in the comment.

5. In the GitHub Actions workflow, set `fetch-depth: 0` on checkout so SonarQube can tell new code from old.

Run the tests and the build. Do not commit or push. Show me a summary and the test result.
