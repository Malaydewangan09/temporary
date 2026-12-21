The first run on real projects found three bugs. Fix each one with a test that fails before the fix.

1. Python: a comment containing an apostrophe hides every comment after it. In seaborn, `seaborn/utils.py` line 73 has `# ... but it's currently triggered`. The string masker treats that apostrophe as the start of a string, so the workaround comment at line 838-839 (linking mwaskom/seaborn#2914) is never found. Replace the masker with one pass over the file that tracks state: outside a string, `#` starts a comment that runs to the end of the line; quotes only open a string when they are not inside a comment. Handle single, double and triple quotes, escapes, and string prefixes such as r, b, f.

2. JavaScript and TypeScript: the hand-written regex can be fooled by an apostrophe in JSX text or a quote inside a regular expression literal, which then hides later comments. Use the TypeScript compiler's scanner (`ts.createScanner`, with the right language variant for .jsx/.tsx) to read comment tokens, instead of the regex. Move `typescript` from devDependencies to dependencies.

3. The build writes the CLI to `dist/src/cli.js`, but `package.json` points `bin` to `dist/cli.js`, so `npx temporary scan` fails. Set `rootDir` to `src` so the output is `dist/cli.js`, and make sure `npm run build && node dist/cli.js scan test/fixtures/finder` works.

Add fixtures: a Python file with an apostrophe in an earlier comment followed by a matching workaround comment, and a .tsx file with JSX text like `don't` before a matching comment.

Run the tests and the build. Do not commit or push. Show me a summary and the test result.
