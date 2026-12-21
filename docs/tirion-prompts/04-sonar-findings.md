SonarQube Cloud failed the quality gate on main with two security findings in `.github/workflows/ci.yml`:

1. githubactions:S6505 (line 22): "Omitting --ignore-scripts allows lifecycle scripts to run during package installation." Run `npm ci --ignore-scripts`. Check that the tests and coverage still run without install scripts.

2. githubactions:S7637 (line 24): "Use full commit SHA hash for this dependency." Pin every action in the workflow (checkout, setup-node, sonarqube-scan-action) to the full commit SHA of its current release, with the version in a trailing comment, for example `uses: actions/checkout@<sha> # v4.2.2`. Look up the real SHAs with `gh api repos/<owner>/<repo>/git/ref/tags/<tag>`, and dereference annotated tags to the commit.

Change nothing else. Run the tests and the build. Do not commit or push. Show me the new workflow file.
