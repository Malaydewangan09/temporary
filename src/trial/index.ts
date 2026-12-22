import { execFile } from 'node:child_process';
import { access, mkdtemp, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const TEST_TIMEOUT_MS = 10 * 60 * 1000;
const OUTPUT_CAP_BYTES = 200 * 1024;
const TEST_PROCESS_OUTPUT_CAP_BYTES = 32 * 1024 * 1024;

export type TrialStatus = 'removable' | 'needed' | 'inconclusive';

export interface TrialResult {
  status: TrialStatus;
  testCommand: string;
  baselineDurationMs?: number;
  patchedDurationMs?: number;
  reason?: string;
  failingOutput?: string;
  applyMode?: 'exact' | 'recount' | 'loose' | 'zero-context';
  appliedDiff?: string;
}

type Command = TestCommand;

export interface RemovalTestOptions {
  timeoutMs?: number;
  expectedPath?: string;
  setupCommand?: string;
  onSetupFinished?: (phase: 'baseline' | 'patched', durationMs: number) => void | Promise<void>;
}

export interface TestCommand {
  executable: string;
  args: string[];
  display: string;
}

interface TestRun {
  passed: boolean;
  timedOut: boolean;
  outputTooLarge: boolean;
  durationMs: number;
  output: string;
  exitCode?: number;
}

export async function runRemovalTest(root: string, patch: string, testCommand?: string, options: RemovalTestOptions = {}): Promise<TrialResult> {
  root = resolve(root);
  const command = testCommand ? parseCommand(testCommand) : await discoverTestCommand(root);
  const display = command?.display ?? testCommand ?? '';
  if (!command) return { status: 'inconclusive', testCommand: display, reason: 'no test command found' };
  const setup = options.setupCommand ? parseCommand(options.setupCommand) : undefined;
  if (options.setupCommand && !setup) return { status: 'inconclusive', testCommand: command.display, reason: 'invalid setup command' };

  const paths = getPatchPaths(patch);
  if (paths.some((path) => !isSafePatchPath(path))) {
    return { status: 'inconclusive', testCommand: command.display, reason: 'patch contains a path outside the project' };
  }

  let parent: string | undefined;
  let copy: string | undefined;
  let worktreeAdded = false;
  try {
    await runGit(root, ['rev-parse', '--is-inside-work-tree']);
    parent = await mkdtemp(join(tmpdir(), 'temporary-trial-'));
    copy = join(parent, 'copy');
    await runGit(root, ['worktree', 'add', '--detach', copy, 'HEAD']);
    worktreeAdded = true;

    await linkNodeModules(root, copy);
    if (await exists(join(root, 'node_modules')) && !(await isDirectory(join(copy, 'node_modules')))) {
      return { status: 'inconclusive', testCommand: command.display, reason: 'node_modules link is broken' };
    }

    const timeoutMs = options.timeoutMs ?? TEST_TIMEOUT_MS;
    if (setup) {
      const setupResult = await runSetup(copy, setup, timeoutMs, 'baseline', options.onSetupFinished);
      if (!setupResult.passed) {
        return {
          status: 'inconclusive',
          testCommand: command.display,
          reason: setupFailureReason(setupResult),
          failingOutput: lastLines(setupResult.output),
        };
      }
    }

    const baseline = await runTest(copy, command, timeoutMs);
    if (!baseline.passed) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        reason: baseline.outputTooLarge ? 'test output too large' : baseline.timedOut ? 'tests timed out' : baselineFailureReason(baseline),
        failingOutput: lastLines(baseline.output),
      };
    }

    const patchFile = join(parent, 'proposed.diff');
    let preparedPatch: string;
    try {
      preparedPatch = await preparePatch(copy, patch);
    } catch (error) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        reason: error instanceof Error ? error.message : String(error),
      };
    }
    await writeFile(patchFile, preparedPatch);
    const applySteps = [
      { mode: 'exact' as const, args: [] },
      { mode: 'recount' as const, args: ['--recount', '--ignore-whitespace'] },
      { mode: 'loose' as const, args: ['--recount', '--ignore-whitespace', '-C1'] },
      { mode: 'zero-context' as const, args: ['--unidiff-zero'] },
      { mode: 'zero-context' as const, args: ['--unidiff-zero', '--recount'] },
    ];
    let applyMode: TrialResult['applyMode'];
    let applyError: unknown;
    for (const step of applySteps) {
      try {
        await runGit(copy, ['apply', '--check', ...step.args, patchFile]);
        await runGit(copy, ['apply', ...step.args, patchFile]);
        applyMode = step.mode;
        break;
      } catch (error) {
        applyError = error;
      }
    }
    if (!applyMode) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        reason: gitMessage(applyError),
      };
    }

    const appliedDiff = await runGit(copy, ['diff', '--no-ext-diff']);
    const appliedPaths = [...new Set(getPatchPaths(appliedDiff))];
    const expectedPath = options.expectedPath ? stripPrefix(options.expectedPath, options.expectedPath.startsWith('a/') ? 'a/' : 'b/') : undefined;
    if (!appliedDiff.trim()) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        reason: 'applied patch is empty',
        applyMode,
        appliedDiff,
      };
    }
    if (expectedPath && (appliedPaths.length !== 1 || appliedPaths[0] !== expectedPath)) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        reason: 'applied patch changes a file other than the candidate file',
        applyMode,
        appliedDiff,
      };
    }

    if (setup) {
      const setupResult = await runSetup(copy, setup, timeoutMs, 'patched', options.onSetupFinished);
      if (!setupResult.passed) {
        return {
          status: 'needed',
          testCommand: command.display,
          baselineDurationMs: baseline.durationMs,
          reason: setupFailureReason(setupResult),
          applyMode,
          appliedDiff,
          failingOutput: lastLines(setupResult.output),
        };
      }
    }

    const patched = await runTest(copy, command, timeoutMs);
    if (patched.timedOut || patched.outputTooLarge) {
      return {
        status: 'inconclusive',
        testCommand: command.display,
        baselineDurationMs: baseline.durationMs,
        patchedDurationMs: patched.durationMs,
        reason: patched.outputTooLarge ? 'test output too large' : 'tests timed out',
        applyMode,
        appliedDiff,
        failingOutput: lastLines(patched.output),
      };
    }
    return {
      status: patched.passed ? 'removable' : 'needed',
      testCommand: command.display,
      baselineDurationMs: baseline.durationMs,
      patchedDurationMs: patched.durationMs,
      applyMode,
      appliedDiff,
      ...(patched.passed ? {} : { failingOutput: lastLines(patched.output) }),
    };
  } catch (error) {
    return {
      status: 'inconclusive',
      testCommand: command.display,
      reason: gitMessage(error),
    };
  } finally {
    if (worktreeAdded && copy) {
      try {
        await runGit(root, ['worktree', 'remove', '--force', copy]);
      } catch {
        // Cleanup is best effort; the original result is more useful than a cleanup error.
      }
    }
    if (parent) await rm(parent, { recursive: true, force: true });
  }
}

async function discoverTestCommand(root: string): Promise<Command | undefined> {
  try {
    const packageJson = JSON.parse(await readFile(join(root, 'package.json'), 'utf8')) as { scripts?: { test?: unknown } };
    if (typeof packageJson.scripts?.test === 'string') return makeCommand(['npm', 'test'], 'npm test');
  } catch {
    // Try the other project markers when package.json is absent or invalid.
  }
  for (const [file, command] of [['go.mod', ['go', 'test', './...']], ['pytest.ini', ['pytest']], ['pyproject.toml', ['pytest']], ['setup.cfg', ['pytest']]] as const) {
    if (await exists(join(root, file))) return makeCommand(command, command.join(' '));
  }
  return undefined;
}

function makeCommand(parts: readonly string[], display: string): Command {
  return { executable: parts[0], args: parts.slice(1), display };
}

export function parseCommand(value: string): TestCommand | undefined {
  const parts: string[] = [];
  let current = '';
  let quote = '';
  let escaped = false;
  for (const character of value.trim()) {
    if (escaped) {
      current += character;
      escaped = false;
    } else if (character === '\\' && quote !== "'") {
      escaped = true;
    } else if (quote) {
      if (character === quote) quote = '';
      else current += character;
    } else if (character === '"' || character === "'") {
      quote = character;
    } else if (/\s/.test(character)) {
      if (current) {
        parts.push(current);
        current = '';
      }
    } else {
      current += character;
    }
  }
  if (escaped || quote) return undefined;
  if (current) parts.push(current);
  return parts.length ? makeCommand(parts, value.trim()) : undefined;
}

async function preparePatch(root: string, patch: string): Promise<string> {
  const lines = patch.split(/\r?\n/);
  const cleaned: string[] = [];
  let currentFile: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('index ')) continue;
    const fileMatch = line.match(/^\+\+\+ b\/(.+)$/);
    if (fileMatch) currentFile = fileMatch[1];
    if (line === '@@') {
      const oldLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && !lines[j].startsWith('@@') && !lines[j].startsWith('diff --git ') && !lines[j].startsWith('--- ')) {
        const l = lines[j];
        if (l.startsWith('-') || l.startsWith(' ')) {
          oldLines.push(l.slice(1));
        }
        j++;
      }
      if (!currentFile) {
        throw new Error('hunk could not be located');
      }
      let targetContent: string;
      try {
        targetContent = await readFile(join(root, currentFile), 'utf8');
      } catch {
        throw new Error('hunk could not be located');
      }
      const targetLines = targetContent.split(/\r?\n/);
      let matchCount = 0;
      let matchedStart = -1;
      for (let s = 0; s <= targetLines.length - oldLines.length; s++) {
        let matches = true;
        for (let k = 0; k < oldLines.length; k++) {
          if (targetLines[s + k] !== oldLines[k]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          matchCount++;
          matchedStart = s + 1;
        }
      }
      if (matchCount !== 1) {
        throw new Error('hunk could not be located');
      }
      let oldCount = 0;
      let newCount = 0;
      for (let k = i + 1; k < j; k++) {
        const l = lines[k];
        if (l.startsWith('-') || l.startsWith(' ')) oldCount++;
        if (l.startsWith('+') || l.startsWith(' ')) newCount++;
      }
      cleaned.push(`@@ -${matchedStart},${oldCount} +${matchedStart},${newCount} @@`);
    } else {
      cleaned.push(line);
    }
  }
  return cleaned.join('\n');
}

function getPatchPaths(patch: string): string[] {
  const paths: string[] = [];
  for (const line of patch.split(/\r?\n/)) {
    const match = line.match(/^diff --git (\S+) (\S+)$/);
    if (match) paths.push(stripPrefix(match[1], 'a/'), stripPrefix(match[2], 'b/'));
    const marker = line.match(/^(?:---|\+\+\+) (\S+)/);
    if (marker && marker[1] !== '/dev/null') paths.push(stripPrefix(marker[1], marker[1].startsWith('a/') ? 'a/' : 'b/'));
  }
  return paths;
}

function stripPrefix(value: string, prefix: string): string {
  return value.startsWith(prefix) ? value.slice(prefix.length) : value;
}

function isSafePatchPath(value: string): boolean {
  return value !== '' && !isAbsolute(value) && !/^[A-Za-z]:[\\/]/.test(value) && !value.split(/[\\/]/).includes('..');
}

async function runGit(cwd: string, args: string[]): Promise<string> {
  const result = await execFileAsync('git', args, { cwd, encoding: 'utf8', maxBuffer: OUTPUT_CAP_BYTES });
  return result.stdout;
}

async function runSetup(cwd: string, command: Command, timeoutMs: number, phase: 'baseline' | 'patched', onFinished?: RemovalTestOptions['onSetupFinished']): Promise<TestRun> {
  const result = await runTest(cwd, command, timeoutMs);
  await onFinished?.(phase, result.durationMs);
  return result;
}

async function runTest(cwd: string, command: Command, timeoutMs: number): Promise<TestRun> {
  const started = Date.now();
  try {
    const result = await execFileAsync(command.executable, command.args, {
      cwd,
      encoding: 'utf8',
      timeout: timeoutMs,
      maxBuffer: TEST_PROCESS_OUTPUT_CAP_BYTES,
    });
    return { passed: true, timedOut: false, outputTooLarge: false, durationMs: Date.now() - started, output: outputOf(result.stdout, result.stderr) };
  } catch (error) {
    const failure = error as { killed?: boolean; signal?: string; stdout?: string; stderr?: string; code?: number | string };
    return {
      passed: false,
      timedOut: failure.killed === true || failure.signal === 'SIGTERM',
      outputTooLarge: (error as { code?: string }).code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER',
      durationMs: Date.now() - started,
      output: outputOf(failure.stdout, failure.stderr),
      exitCode: typeof failure.code === 'number' ? failure.code : undefined,
    };
  }
}

function setupFailureReason(setup: TestRun): string {
  if (setup.timedOut) return 'setup failed: timed out';
  return `setup failed: ${setup.output.trim().split(/\\r?\\n/)[0] || 'command failed'}`;
}

function baselineFailureReason(baseline: TestRun): string {
  const minimalOutput = baseline.output.trim().length < 100;
  if (baseline.durationMs < 2000 && minimalOutput && baseline.exitCode !== undefined) {
    return `tests already fail without any change (exit code ${baseline.exitCode})`;
  }
  return 'tests already fail without any change';
}

function outputOf(stdout: unknown, stderr: unknown): string {
  const output = `${typeof stdout === 'string' ? stdout : ''}${typeof stderr === 'string' ? stderr : ''}`;
  return output.slice(-OUTPUT_CAP_BYTES);
}

function lastLines(output: string): string {
  return output.split(/\r?\n/).slice(-40).join('\n');
}

function gitMessage(error: unknown): string {
  const value = error as { stderr?: string; message?: string };
  return (typeof value.stderr === 'string' ? value.stderr : value.message ?? 'git command failed').trim();
}

async function linkNodeModules(root: string, copy: string): Promise<void> {
  async function visit(directory: string, relative: string, depth: number): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const entryPath = join(directory, entry.name);
      const entryRelative = relative ? join(relative, entry.name) : entry.name;
      if (entry.name === 'node_modules' && entry.isDirectory()) {
        if (depth + 1 > 6) continue;
        const destination = join(copy, entryRelative);
        if (await isDirectory(join(destination, '..')) && !(await exists(destination))) {
          await symlink(resolve(entryPath), destination, 'junction');
        }
        continue;
      }
      if (entry.isDirectory()) await visit(entryPath, entryRelative, depth + 1);
    }
  }
  await visit(root, '', 0);
}

async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch {
    return false;
  }
}

async function exists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

export { TEST_TIMEOUT_MS };
