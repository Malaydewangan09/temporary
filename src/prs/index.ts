import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { NightCandidate, NightState, PullRequestState } from '../night/index.js';

const execFileAsync = promisify(execFile);
const DEFAULT_REMOTE = 'origin';
const VENDORED_DIRECTORIES = new Set(['_vendor', 'vendor', 'vendored', 'third_party', 'third-party', 'extern', 'node_modules']);

type CommandRunner = (command: string, args: string[], cwd: string) => Promise<{ stdout: string; stderr: string }>;
export interface PullRequestOptions { run?: CommandRunner; writeState?: (path: string, state: NightState) => Promise<void>; }
export interface PullRequestResult { state: NightState; created: string[]; skipped: string[]; }

export async function createPullRequests(root: string, options: PullRequestOptions = {}): Promise<PullRequestResult> {
  const statePath = join(root, '.temporary', 'night.json');
  const state = JSON.parse(await readFile(statePath, 'utf8')) as NightState;
  const run = options.run ?? ((command, args, cwd) => execFileAsync(command, args, { cwd, encoding: 'utf8' }).then((result) => ({ stdout: result.stdout, stderr: result.stderr })));
  const remote = (await run('git', ['remote', 'get-url', DEFAULT_REMOTE], root)).stdout.trim();
  const fork = parseRepository(remote);
  const owner = fork.split('/')[0];
  const signedInUser = (await run('gh', ['api', 'user', '--jq', '.login'], root)).stdout.trim();
  if (signedInUser.toLowerCase() !== owner.toLowerCase()) {
    throw new Error(`origin is ${fork}, not your fork. Fork it and point origin at the fork first.`);
  }
  const defaultBranch = await getDefaultBranch(run, root);
  const created: string[] = [];
  const skipped: string[] = [];
  for (const candidate of state.candidates.filter(isRemovable)) {
    if (isVendored(candidate.record.file)) {
      skipped.push('vendored code');
      continue;
    }
    const branch = `temporary/${candidate.record.owner}-${candidate.record.repo}-${candidate.record.number}`;
    candidate.pr = { ...(candidate.pr ?? {}), branch } as PullRequestState;
    const existing = await run('gh', ['pr', 'list', '--repo', fork, '--head', branch, '--state', 'open', '--json', 'url,number'], root);
    if (existing.stdout.trim() && JSON.parse(existing.stdout).length > 0) {
      const found = JSON.parse(existing.stdout)[0] as { url?: string; number?: number };
      candidate.pr = { branch, url: found.url, number: found.number };
      skipped.push(branch);
      continue;
    }
    const url = await createOne(root, candidate, branch, defaultBranch, fork, run);
    candidate.pr = { branch, url, number: pullNumber(url) };
    created.push(url);
    await (options.writeState ?? (async (path, value) => (await import('../night/index.js')).writeState(path, value)))(statePath, state);
  }
  await (options.writeState ?? (async (path, value) => (await import('../night/index.js')).writeState(path, value)))(statePath, state);
  return { state, created, skipped };
}

function isRemovable(candidate: NightCandidate): boolean { return candidate.status === 'done' && candidate.result?.status === 'removable'; }
function isVendored(file: string): boolean { return file.split(/[\\\\/]/).some((part) => VENDORED_DIRECTORIES.has(part)); }

async function getDefaultBranch(run: CommandRunner, root: string): Promise<string> {
  try { return (await run('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], root)).stdout.trim().replace(/^origin\//, ''); } catch { return 'main'; }
}

async function createOne(root: string, candidate: NightCandidate, branch: string, base: string, fork: string, run: CommandRunner): Promise<string> {
  const temporary = await mkdtemp(join(tmpdir(), 'temporary-pr-'));
  const patchPath = join(temporary, 'removal.diff');
  try {
    await run('git', ['checkout', '-B', branch, `origin/${base}`], root);
    await writeFile(patchPath, candidate.result?.appliedDiff ?? '', 'utf8');
    await run('git', ['apply', patchPath], root);
    await run('git', ['add', '--all'], root);
    await run('git', ['commit', '-m', `chore: remove workaround for ${candidate.record.owner}/${candidate.record.repo}#${candidate.record.number}, fixed ${formatDate(candidate.issue.closed_at)}`], root);
    await run('git', ['push', '--set-upstream', 'origin', branch], root);
    const title = `chore: remove workaround for ${candidate.record.owner}/${candidate.record.repo}#${candidate.record.number}`;
    const body = makeBody(candidate);
    return (await run('gh', ['pr', 'create', '--repo', fork, '--base', base, '--head', branch, '--title', title, '--body', body], root)).stdout.trim();
  } finally { await rm(temporary, { recursive: true, force: true }); }
}

function makeBody(candidate: NightCandidate): string {
  const result = candidate.result!;
  const record = candidate.record;
  const link = `https://github.com/${record.owner}/${record.repo}/${record.kind === 'issue' ? 'issues' : 'pull'}/${record.number}`;
  return `Removed comment: ${record.comment}\n\nIssue: ${link}\nClosed: ${candidate.issue.closed_at ?? 'unknown'}\nOutlived the fix: ${result.age.outlivedDays ?? 0} days\nTest: ${result.testCommand ?? 'unknown'}\nBaseline duration: ${formatDuration(result.baselineDurationMs)}\nPatched duration: ${formatDuration(result.patchedDurationMs)}`;
}

function formatDate(value?: string | null): string { return value ? value.slice(0, 10) : 'unknown date'; }
function formatDuration(value?: number): string { return value === undefined ? 'unknown' : `${value} ms`; }
function pullNumber(url: string): number | undefined { const match = url.match(/\/pull\/(\d+)(?:\D|$)/); return match ? Number(match[1]) : undefined; }
function parseRepository(remote: string): string {
  const normalized = remote.replace(/\.git$/, '').replace(/^git@github\.com:/, 'https://github.com/');
  const match = normalized.match(/github\.com[/:]([^/]+)\/([^/]+)$/);
  if (!match) throw new Error('origin is not a GitHub repository');
  return `${match[1]}/${match[2]}`;
}

export { makeBody, parseRepository };
