We are switching SonarQube Cloud to its Automatic Analysis, which already analyses every push and pull request. The scan step in GitHub Actions is no longer needed.

1. In `.github/workflows/ci.yml`, remove the `SonarSource/sonarqube-scan-action` step. Keep checkout, setup-node, `npm ci --ignore-scripts` and the tests. Rename the job to `test`. `fetch-depth: 0` is no longer needed.
2. Delete `sonar-project.properties`. Automatic Analysis does not read it.
3. Add `.sonarcloud.properties` with `sonar.sources=src` and `sonar.tests=test`, so test fixtures are not analysed as source code.
4. In the README, say SonarQube Cloud analyses every push and pull request.

Change nothing else. Run the tests. Do not commit or push.
