import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { NightCandidate, NightState } from '../night/index.js';
import { readQueueStateForFile, type QueueState } from '../night/queue.js';

export async function writeMorningLetter(root: string): Promise<{ markdown: string; html: string }> {
  const state = JSON.parse(await readFile(join(root, '.temporary', 'night.json'), 'utf8')) as NightState;
  const facts = await readRunFacts(root);
  const markdown = renderMarkdown(state, facts);
  const html = renderHtml(markdown);
  await writeFile(join(root, '.temporary', 'morning.md'), markdown, 'utf8');
  await writeFile(join(root, '.temporary', 'morning.html'), html, 'utf8');
  return { markdown, html };
}

export async function writeQueueMorningLetter(queueFile: string): Promise<{ markdown: string; html: string }> {
  const queue = await readQueueStateForFile(queueFile);
  const states = await Promise.all(queue.repos.map(async (repo) => ({ repo, state: await readNightStateOrEmpty(repo.path) })));
  const candidates = states.flatMap(({ state }) => state.candidates);
  const markdown = renderQueueMarkdown(queue, states.map(({ repo, state }) => ({ path: repo.path, state })), candidates);
  const html = renderHtml(markdown);
  const directory = join(dirname(queueFile), '.temporary-queue');
  await writeFile(join(directory, 'morning.md'), markdown, 'utf8');
  await writeFile(join(directory, 'morning.html'), html, 'utf8');
  return { markdown, html };
}

async function readNightStateOrEmpty(root: string): Promise<NightState> {
  try { return JSON.parse(await readFile(join(root, '.temporary', 'night.json'), 'utf8')) as NightState; }
  catch { return { started: '', hours: 0, candidates: [] }; }
}

interface RunFacts { started?: string; finished?: string; }

async function readRunFacts(root: string): Promise<RunFacts> {
  try {
    const events = (await readFile(join(root, '.temporary', 'night.log.jsonl'), 'utf8')).trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line) as { event?: string; timestamp?: string });
    return { started: events.find((event) => event.event === 'started')?.timestamp, finished: [...events].reverse().find((event) => event.event === 'finished')?.timestamp };
  } catch { return {}; }
}

function renderQueueMarkdown(queue: QueueState, groups: { path: string; state: NightState }[], allCandidates: NightCandidate[]): string {
  const removable = allCandidates.filter((candidate) => candidate.result?.status === 'removable');
  const lines = [`While you slept, temporary checked ${allCandidates.length} workarounds. ${removable.length} can go.`, ''];
  for (const group of groups) {
    lines.push(`## ${group.path}`);
    const found = group.state.candidates.filter((candidate) => candidate.result?.status === 'removable');
    if (!found.length) lines.push('No workarounds can go from this repo.', '');
    for (const candidate of found) {
      const result = candidate.result!;
      lines.push(`- ${candidate.record.owner}/${candidate.record.repo}#${candidate.record.number}: ${outlived(result.age.writtenAt, result.age.fixedAt)} after the fix; PR #${candidate.pr?.number ?? '?'}; SonarQube gate ${candidate.pr?.gate?.status ?? 'pending'}.`);
    }
    lines.push('');
  }
  const ageNotes = [...new Set(allCandidates.map((candidate) => candidate.result?.age.ageNote).filter((note): note is string => Boolean(note)))];
  if (ageNotes.length) lines.push('', ...ageNotes.map((note) => `Age note: ${note}.`));
  lines.push(`Queue hours: ${queue.hours}.`, '', 'Nothing is merged automatically. A person decides.', '');
  return lines.join('\n');
}

function renderMarkdown(state: NightState, facts: RunFacts = {}): string {
  const candidates = state.candidates;
  const removable = candidates.filter((candidate) => candidate.result?.status === 'removable').sort((a, b) => daysOutlived(b) - daysOutlived(a));
  const lines = [`While you slept, temporary checked ${candidates.length} workarounds. ${removable.length} can go.`, ''];
  for (const candidate of removable) {
    const result = candidate.result!;
    const touchLine = result.age.writtenAt ? `Line last touched ${monthYear(result.age.writtenAt)}.` : '';
    const ageString = result.age.outlivedDays !== undefined ? outlivedFromDays(result.age.outlivedDays) : outlived(result.age.writtenAt, result.age.fixedAt);
    lines.push(`## ${candidate.record.owner}/${candidate.record.repo}#${candidate.record.number}`);
    const prefix = touchLine ? `${touchLine} ` : '';
    lines.push(`${prefix}The bug was fixed ${monthYear(result.age.fixedAt)}. It stayed ${ageString} after it stopped being needed. Tests pass without it. PR #${candidate.pr?.number ?? '?'}; SonarQube gate ${candidate.pr?.gate?.status ?? 'pending'}.`);
    lines.push(`Diff: ${diffSummary(result.appliedDiff, candidate.record.comment)}`);
    if (candidate.pr?.url) lines.push(candidate.pr.url);
    lines.push('');
  }
  addProblemSection(lines, candidates, 'needed', 'Still holding something up');
  const counts: Record<string, number> = {};
  for (const status of ['keep', 'inconclusive', 'unusable'] as const) {
    const found = candidates.filter((candidate) => candidate.result?.status === status);
    if (found.length) counts[status] = found.length;
  }
  const countParts = (['keep', 'inconclusive', 'unusable'] as const)
    .filter((status) => counts[status] > 0)
    .map((status) => `${counts[status]} ${status}`);
  if (countParts.length) {
    lines.push(`Also checked: ${countParts.join(', ')}.`);
  }
  const started = facts.started ?? state.started;
  const finished = facts.finished ?? state.finished ?? new Date().toISOString();
  const ageNotes = [...new Set(candidates.map((candidate) => candidate.result?.age.ageNote).filter((note): note is string => Boolean(note)))];
  if (ageNotes.length) lines.push('', ...ageNotes.map((note) => `Age note: ${note}.`));
  lines.push('', `Run facts: started ${started}; finished ${finished}; hours ${elapsedHours(started, finished)}; candidates ${candidates.length}.`, '', 'Nothing is merged automatically. A person decides.', 'Merge one with:', '```sh', 'gh pr merge <url> --squash', '```', '');
  return lines.join('\n');
}

function addProblemSection(lines: string[], candidates: NightCandidate[], status: 'needed', title: string): void {
  const found = candidates.filter((candidate) => candidate.result?.status === status);
  if (!found.length) return;
  lines.push(`## ${title}`);
  for (const candidate of found) {
    const result = candidate.result!;
    const header = `- ${candidate.record.owner}/${candidate.record.repo}#${candidate.record.number}: tests failed without it`;
    const output = result.failingOutput ?? result.reason;
    if (output) {
      const match = output.split(/\r?\n/).find((line) => /fail|error|assert/i.test(line));
      if (match) {
        const trimmed = match.trim();
        const truncated = trimmed.length > 120 ? trimmed.slice(0, 120) : trimmed;
        lines.push(`${header}. ${truncated}`);
        continue;
      }
    }
    lines.push(`${header}.`);
  }
  lines.push('');
}
function daysOutlived(candidate: NightCandidate): number {
  if (candidate.result?.age.outlivedDays !== undefined) return candidate.result.age.outlivedDays;
  const written = candidate.result?.age.writtenAt;
  const fixed = candidate.result?.age.fixedAt;
  return written && fixed ? Math.max(0, new Date(fixed).getTime() - new Date(written).getTime()) : -1;
}
function monthYear(value?: string): string { if (!value) return 'unknown'; return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(value)); }
function outlived(written?: string, fixed?: string): string { if (!written || !fixed) return 'an unknown time'; const start = new Date(written); const end = new Date(fixed); let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth(); if (end.getUTCDate() < start.getUTCDate()) months--; return `${Math.max(0, Math.floor(months / 12))} years ${Math.max(0, months % 12)} months`; }
function outlivedFromDays(days: number): string {
  const totalMonths = Math.floor(days / 30.436875);
  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  return `${years} years ${months} months`;
}
function diffSummary(diff: string | undefined, fallback: string): string {
  const changes = (diff ?? '').split(/\r?\n/).filter((line) => /^[+-](?![-+])/.test(line)).map((line) => line.slice(1).trim()).filter(Boolean);
  return oneLine(changes.join(' → ') || fallback);
}
function oneLine(value: string): string { return value.replace(/^\s*\/[/!*]?\s*/, '').replace(/\s+/g, ' ').trim(); }
function elapsedHours(start: string, end: string): string { const value = (new Date(end).getTime() - new Date(start).getTime()) / 3600000; return Number.isFinite(value) ? value.toFixed(1) : 'unknown'; }
function renderHtml(markdown: string): string { return `<!doctype html><html><head><meta charset="utf-8"><title>Morning letter</title><style>body{font:16px system-ui;max-width:760px;margin:3rem auto;padding:0 1rem;line-height:1.5}pre{background:#f4f4f4;padding:1rem}</style></head><body><pre>${escapeHtml(markdown)}</pre></body></html>`; }
function escapeHtml(value: string): string { return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
export { renderMarkdown, renderQueueMarkdown, outlived };
