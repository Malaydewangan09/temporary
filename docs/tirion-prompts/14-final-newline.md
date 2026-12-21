Measured on a real prettier candidate: the agent's diff has no final newline, and `git apply` rejects it as "corrupt patch" in every mode. With a final newline added, it applies exactly.

## Fix
1. In `src/agent/` (`parseAgentAnswer`), make sure an extracted diff always ends with exactly one `\n`. Also strip a trailing ``` fence line if one is left.
2. In `src/night/`, keep the agent's diff in the result as `agentDiff` also when the removal test is inconclusive, so failures can be read later.

## Tests
- A diff without a final newline is returned with one, and `git apply --check` accepts it in a fixture repo.
- An inconclusive result keeps `agentDiff`.

## Rules
- Run the tests and make sure they pass before you finish.
- Do not commit or push. Show me a summary and the test result when done.
