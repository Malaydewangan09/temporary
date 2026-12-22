import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { runRemovalTest } from '../src/trial/index.js';

const execFileAsync = promisify(execFile);

async function createRepo(testSource = "import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './value.js';\ntest('value', () => assert.equal(1, value));\n") {
  const root = await mkdtemp(join(tmpdir(), 'temporary-trial-test-'));
  await writeFile(join(root, 'package.json'), JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }));
  await writeFile(join(root, 'value.js'), 'export default 1;\n');
  await writeFile(join(root, 'test.js'), testSource);
  await mkdir(join(root, 'packages', 'a'), { recursive: true });
  await writeFile(join(root, 'packages', 'a', '.gitkeep'), '');
  await execFileAsync('git', ['init', '-q', root]);
  await execFileAsync('git', ['-C', root, 'config', 'user.email', 'test@example.invalid']);
  await execFileAsync('git', ['-C', root, 'config', 'user.name', 'Test']);
  await execFileAsync('git', ['-C', root, 'add', '.']);
  await execFileAsync('git', ['-C', root, 'commit', '-qm', 'initial']);
  return root;
}

async function cleanup(root: string): Promise<void> {
  await rm(root, { recursive: true, force: true });
}

const removablePatch = `diff --git a/value.js b/value.js
index 4f2e7e4..e69de29 100644
--- a/value.js
+++ b/value.js
@@ -1 +1 @@
-export default 1;
+export default 1; // no longer needed
`;
const breakingPatch = removablePatch.replace('export default 1; // no longer needed', 'export default 2;');

// The exact index values are irrelevant to git apply, but the context is real.
describe('runRemovalTest', () => {
  it('reports removable when the patched tests pass', async () => {
    const root = await createRepo();
    try {
      await expect(runRemovalTest(root, removablePatch)).resolves.toMatchObject({ status: 'removable', testCommand: 'npm test' });
    } finally {
      await cleanup(root);
    }
  });

  it('keeps large successful test output from turning a removable workaround into a failure', async () => {
    const root = await createRepo("import test from 'node:test';\nconsole.log('x'.repeat(150 * 1024));\ntest('value', () => {});\n");
    try {
      await expect(runRemovalTest(root, removablePatch)).resolves.toMatchObject({ status: 'removable' });
    } finally {
      await cleanup(root);
    }
  });

  it('resolves relative roots and links node_modules into the copy', async () => {
    const root = await createRepo("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './value.js';\nimport dependency from 'fixture-package';\ntest('value', () => assert.equal(value + dependency, 2));\n");
    try {
      await mkdir(join(root, 'node_modules', 'fixture-package'), { recursive: true });
      await writeFile(join(root, 'node_modules', 'fixture-package', 'package.json'), JSON.stringify({ type: 'module', exports: './index.js' }));
      await writeFile(join(root, 'node_modules', 'fixture-package', 'index.js'), 'export default 1;\n');
      const previous = process.cwd();
      process.chdir(root);
      try {
        const relative = await runRemovalTest('.', removablePatch);
        const absolute = await runRemovalTest(root, removablePatch);
        expect(relative).toMatchObject({ status: 'removable', testCommand: 'npm test' });
        expect(relative.status).toBe(absolute.status);
      } finally {
        process.chdir(previous);
      }
    } finally {
      await cleanup(root);
    }
  });

  it('links package node_modules directories without linking nested node_modules separately', async () => {
    const root = await createRepo();
    try {
      await mkdir(join(root, 'packages', 'a', 'node_modules', 'x', 'node_modules'), { recursive: true });
      const command = 'node --input-type=module -e "import { lstatSync } from \'node:fs\'; if (!lstatSync(\'packages/a/node_modules\').isSymbolicLink() || lstatSync(\'packages/a/node_modules/x/node_modules\').isSymbolicLink()) process.exit(1)"';
      await expect(runRemovalTest(root, removablePatch, command)).resolves.toMatchObject({ status: 'removable' });
    } finally {
      await cleanup(root);
    }
  });

  it('includes the exit code for a fast baseline failure with little output', async () => {
    const root = await createRepo();
    try {
      await expect(runRemovalTest(root, removablePatch, 'node -e process.exit(7)')).resolves.toMatchObject({
        status: 'inconclusive',
        reason: 'tests already fail without any change (exit code 7)',
      });
    } finally {
      await cleanup(root);
    }
  });

  it('runs setup so tests can use generated files', async () => {
    const root = await createRepo("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './generated.js';\ntest('generated value', () => assert.equal(1, value));\n");
    try {
      await writeFile(join(root, 'setup.js'), "import { writeFileSync } from 'node:fs'; writeFileSync('generated.js', 'export default 1;\\n');\n");
      await execFileAsync('git', ['-C', root, 'add', 'setup.js']);
      await execFileAsync('git', ['-C', root, 'commit', '-qm', 'add setup']);
      const withoutSetup = await runRemovalTest(root, removablePatch);
      expect(withoutSetup.status).toBe('inconclusive');
      await expect(runRemovalTest(root, removablePatch, undefined, { setupCommand: 'node setup.js' })).resolves.toMatchObject({ status: 'removable' });
    } finally {
      await cleanup(root);
    }
  });

  it('reports needed when setup fails after applying the patch', async () => {
    const root = await createRepo("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './generated.js';\ntest('generated value', () => assert.equal(1, value));\n");
    try {
      await writeFile(join(root, 'setup.js'), "import { writeFileSync } from 'node:fs'; writeFileSync('generated.js', 'export default 1;\\n');\n");
      await execFileAsync('git', ['-C', root, 'add', 'setup.js']);
      await execFileAsync('git', ['-C', root, 'commit', '-qm', 'add setup']);
      const patch = `diff --git a/setup.js b/setup.js\n--- a/setup.js\n+++ b/setup.js\n@@ -1 +1 @@\n-import { writeFileSync } from 'node:fs'; writeFileSync('generated.js', 'export default 1;\\n');\n+process.exit(1);\n`;
      await expect(runRemovalTest(root, patch, undefined, { setupCommand: 'node setup.js', expectedPath: 'setup.js' })).resolves.toMatchObject({ status: 'needed', reason: 'setup failed: command failed' });
    } finally {
      await cleanup(root);
    }
  });

  it('reports needed and includes failing output', async () => {
    const root = await createRepo();
    try {
      const result = await runRemovalTest(root, breakingPatch);
      expect(result.status).toBe('needed');
      expect(result.failingOutput).toContain('AssertionError');
    } finally {
      await cleanup(root);
    }
  });

  it('rejects unsafe paths, does not apply an invalid patch, and stops on a failing baseline', async () => {
    const root = await createRepo();
    try {
      await expect(runRemovalTest(root, '--- a/../outside.txt\n+++ b/../outside.txt\n')).resolves.toMatchObject({ status: 'inconclusive' });
      await expect(runRemovalTest(root, breakingPatch.replace('export default 1;', 'not the context'))).resolves.toMatchObject({ status: 'inconclusive' });
      await writeFile(join(root, 'test.js'), "import test from 'node:test'; test('fails', () => { throw new Error('baseline'); });\n");
      await execFileAsync('git', ['-C', root, 'add', 'test.js']);
      await execFileAsync('git', ['-C', root, 'commit', '-qm', 'failing baseline']);
      const result = await runRemovalTest(root, removablePatch);
      expect(result).toMatchObject({ status: 'inconclusive', reason: 'tests already fail without any change' });
    } finally {
      await cleanup(root);
    }
  });

  it('recounts incorrect hunk line counts and returns the applied diff', async () => {
    const root = await createRepo();
    try {
      const patch = removablePatch.replace('@@ -1 +1 @@', '@@ -1,2 +1,2 @@');
      const result = await runRemovalTest(root, patch, undefined, { expectedPath: 'value.js' });
      expect(result).toMatchObject({ status: 'removable', applyMode: 'recount' });
      expect(result.appliedDiff).toContain('+export default 1; // no longer needed');
    } finally {
      await cleanup(root);
    }
  });

  it('applies a bare hunk header with index line and locates the old side uniquely', async () => {
    const root = await createRepo();
    try {
      const barePatch = `diff --git a/value.js b/value.js
index 0000000..1111111 100644
--- a/value.js
+++ b/value.js
@@
-export default 1;
+export default 1; // no longer needed
`;
      const result = await runRemovalTest(root, barePatch, undefined, { expectedPath: 'value.js' });
      expect(result).toMatchObject({ status: 'removable' });
      expect(result.appliedDiff).toContain('+export default 1; // no longer needed');
    } finally {
      await cleanup(root);
    }
  });

  it('reports inconclusive when a bare hunk old side appears twice', async () => {
    const root = await createRepo();
    try {
      await writeFile(join(root, 'value.js'), 'export default 1;\nexport default 1;\n');
      const barePatch = `diff --git a/value.js b/value.js
@@
-export default 1;
+export default 2;
`;
      const result = await runRemovalTest(root, barePatch, undefined, { expectedPath: 'value.js' });
      expect(result).toMatchObject({ status: 'inconclusive' });
    } finally {
      await cleanup(root);
    }
  });

  it('applies a zero-context hunk in the middle of a file', async () => {
    const root = await createRepo("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './value.js';\nconst unused = 3;\ntest('value', () => assert.equal(1, value));\n");
    try {
      const patch = `diff --git a/test.js b/test.js\n--- a/test.js\n+++ b/test.js\n@@ -4 +3,0 @@\n-const unused = 3;\n`;
      const result = await runRemovalTest(root, patch, undefined, { expectedPath: 'test.js' });
      expect(result).toMatchObject({ status: 'removable', applyMode: 'zero-context' });
      expect(result.appliedDiff).toContain('-const unused = 3;');
    } finally {
      await cleanup(root);
    }
  });

  it('applies a zero-context hunk with wrong header counts using recount', async () => {
    const root = await createRepo("import test from 'node:test';\nimport assert from 'node:assert/strict';\nimport value from './value.js';\nconst unused = 3;\ntest('value', () => assert.equal(1, value));\n");
    try {
      const patch = `diff --git a/test.js b/test.js\n--- a/test.js\n+++ b/test.js\n@@ -4,2 +3,0 @@\n-const unused = 3;\n`;
      const result = await runRemovalTest(root, patch, undefined, { expectedPath: 'test.js' });
      expect(result).toMatchObject({ status: 'removable', applyMode: 'zero-context' });
      expect(result.appliedDiff).toContain('-const unused = 3;');
    } finally {
      await cleanup(root);
    }
  });

  it('leaves diffs with proper headers untouched', async () => {
    const root = await createRepo();
    try {
      const result = await runRemovalTest(root, removablePatch, undefined, { expectedPath: 'value.js' });
      expect(result).toMatchObject({ status: 'removable' });
    } finally {
      await cleanup(root);
    }
  });

  it('rejects an applied diff that changes another file', async () => {
    const root = await createRepo();
    try {
      await writeFile(join(root, 'test.js'), "import test from 'node:test'; // changed\nimport assert from 'node:assert/strict';\nimport value from './value.js';\ntest('value', () => assert.equal(1, value));\n");
      const secondFilePatch = (await execFileAsync('git', ['-C', root, 'diff', '--', 'test.js'])).stdout;
      const result = await runRemovalTest(root, `${removablePatch}${secondFilePatch}`, undefined, { expectedPath: 'value.js' });
      expect(result).toMatchObject({ status: 'inconclusive', reason: 'applied patch changes a file other than the candidate file' });
    } finally {
      await cleanup(root);
    }
  });

  it('times out and leaves only the main worktree', async () => {
    const root = await createRepo("import test from 'node:test'; test('slow', async () => await new Promise(() => {}));\n");
    try {
      const result = await runRemovalTest(root, removablePatch, undefined, { timeoutMs: 25 });
      expect(result).toMatchObject({ status: 'inconclusive', reason: 'tests timed out' });
      const worktrees = await execFileAsync('git', ['-C', root, 'worktree', 'list', '--porcelain']);
      expect(worktrees.stdout.trim().split('\n\n')).toHaveLength(1);
    } finally {
      await cleanup(root);
    }
  });
});
