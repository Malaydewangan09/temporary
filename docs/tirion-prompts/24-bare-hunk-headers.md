The remover now runs on Groq `openai/gpt-oss-120b`. It writes correct changes but often with a bare `@@` hunk header (no line ranges), and sometimes a fake `index 0000000..1111111` line. `git apply` rejects these with "patch with only garbage", so every removal comes back unusable.

Real example the agent returned for prettier:

    diff --git a/src/language-markdown/print/list.js b/src/language-markdown/print/list.js
    index 0000000..1111111 100644
    --- a/src/language-markdown/print/list.js
    +++ b/src/language-markdown/print/list.js
    @@
    -        return (node.isAligned ||
    -          /* workaround for https://github.com/remarkjs/remark/issues/315 */ node.hasIndentedCodeblock) &&
    -          node.ordered
    -          ? alignListPrefix(rawPrefix, options)
    -          : rawPrefix;
    +        return (node.isAligned && node.ordered)
    +          ? alignListPrefix(rawPrefix, options)
    +          : rawPrefix;

Fix with the smallest change, in the removal test's patch preparation (before the exact/recount/loose apply steps):
- Drop any `index ...` line from the agent diff.
- For each hunk whose header has no line ranges, find the hunk's old side (context and `-` lines, in order) in the target file. If it appears exactly once, write the real header `@@ -start,oldCount +start,newCount @@`. If it appears zero or several times, the result is inconclusive with a reason saying the hunk could not be located, the same way a patch that does not apply is handled today.
- Leave diffs with proper headers untouched.

Also add one rule to `agents/remover/omega.agent.json` instructions: hunk headers must carry line numbers (`@@ -a,b +c,d @@`), using the line numbers shown in the input.

Tests (each must fail before the fix): the prettier example above against a fixture file applies and gives the expected file, a bare hunk whose old side appears twice is inconclusive, a diff with proper headers is unchanged.

Run `npm run build && npm test`, commit with one line: `fix: rebuild bare hunk headers from the target file before applying`. No AI attribution. Touch nothing else.

Second fix in the same commit: in `runQueue` (`src/night/queue.ts`), the queue-level `agent_unavailable` event is logged whenever a candidate is still pending, which includes the normal stop at the deadline. Log it only when the repo's night actually logged `agent_unavailable`: have `runNight` record it on the returned state (for example `stoppedReason: 'agent_unavailable'`) and check that. Add a test: a queue that stops at the deadline with pending candidates logs no `agent_unavailable`.
