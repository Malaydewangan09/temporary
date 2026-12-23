import { execFile } from 'node:child_process';
import { mkdtemp, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export type EditorAnswer =
  | { kind: 'diff'; diff: string }
  | { kind: 'unusable'; reason: string }
  | { kind: 'failed'; reason: string };

export type CommandRunner = (
  file: string,
  args: string[],
  options: { cwd: string; timeout: number }
) => Promise<{ stdout: string; stderr: string }>;

export async function runTirionEditor(
  root: string,
  file: string,
  plan: string,
  runCommand: CommandRunner = async (cmd, args, options) => {
    const { stdout, stderr } = await execFileAsync(cmd, args, options);
    return { stdout, stderr };
  }
): Promise<EditorAnswer> {
  const tmpDir = await mkdtemp(join(tmpdir(), 'tirion-editor-'));
  try {
    // Record current SHA
    const { stdout: sha } = await runCommand('git', ['rev-parse', 'HEAD'], { cwd: root, timeout: 10_000 });
    const currentSha = sha.trim();

    // Create worktree
    const copyDir = join(tmpDir, 'copy');
    await runCommand('git', ['worktree', 'add', '--detach', copyDir, currentSha], { cwd: root, timeout: 60_000 });

    try {
      // Write prompt
      const promptPath = join(tmpDir, 'prompt.md');
      await writeFile(promptPath, `Edit only ${file}. ${plan} Do not change any other file. Do not run tests. Do not commit.`);

      // Run Tirion
      const profile = process.env.TEMPORARY_TIRION_PROFILE ?? 'google';
      const model = process.env.TEMPORARY_TIRION_MODEL ?? 'gemini-3.5-flash-lite';
      
      try {
        await runCommand('tirion', [
          '-C', copyDir,
          '--mode', 'build',
          '--access', 'workspace',
          '--build-provider-profile', profile,
          '--build-base-model', model,
          '--prompt', `@${promptPath}`
        ], { cwd: copyDir, timeout: 15 * 60 * 1000 });
      } catch (error: any) {
        const stderr = error.stderr ?? '';
        if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(stderr)) {
            return { kind: 'failed', reason: `429 rate limit: ${stderr.slice(0, 200)}` };
        }
        return { kind: 'failed', reason: stderr.slice(0, 200) || error.message?.slice(0, 200) || 'editor failed' };
      }

      // Get diff
      const { stdout: diff } = await runCommand('git', ['-C', copyDir, 'diff', currentSha, '--', file], { cwd: copyDir, timeout: 60_000 });
      
      if (!diff.trim()) {
        return { kind: 'unusable', reason: 'tirion made no change' };
      }

      return { kind: 'diff', diff };
    } finally {
      await runCommand('git', ['worktree', 'remove', '--force', copyDir], { cwd: root, timeout: 60_000 });
    }
  } finally {
    // Do not delete the temp directory here; the OS or caller should clean it up.
  }
}
