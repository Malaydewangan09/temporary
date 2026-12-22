import { execFile } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import * as ts from 'typescript';
import type { WorkaroundRecord } from './types.js';

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.go', '.py']);
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'vendor', '_vendor', 'vendored', 'third_party', 'third-party', 'extern', 'dist', 'build', '.git', '.temporary', 'test', 'tests', '__tests__', 'fixtures', 'examples']);
const LINK_PATTERN = /https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/(issues|pull)\/(\d+)/gi;
const STRONG_SIGNAL_PATTERN = /remove|once|until|workaround|hack|temporary|bug\s+in|upstream|opt-out/i;
const execFileAsync = promisify(execFile);
interface CommentMatch {
  text: string;
  index: number;
}

export async function findWorkarounds(root: string): Promise<WorkaroundRecord[]> {
  const records: WorkaroundRecord[] = [];
  const scannedRepositories = await getScannedRepositories(root);
  await visit(root, root, records, scannedRepositories);
  return records.sort((left, right) => (left.signal === right.signal ? 0 : left.signal === 'strong' ? -1 : 1) || left.file.localeCompare(right.file) || left.line - right.line || left.number - right.number);
}

async function visit(directory: string, root: string, records: WorkaroundRecord[], scannedRepositories: Set<string>): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) await visit(join(directory, entry.name), root, records, scannedRepositories);
      continue;
    }
    const extension = entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase();
    if (!SOURCE_EXTENSIONS.has(extension) || entry.name.endsWith('.min' + extension)) continue;
    const path = join(directory, entry.name);
    const content = await readFile(path, 'utf8');
    const comments = extension === '.py' ? extractPythonComments(content) : groupLineComments(extractTypeScriptComments(content, extension), content);
    for (const commentMatch of comments) {
      const comment = commentMatch.text;
      if (extension !== '.py' && !comment.startsWith('//') && !comment.startsWith('/*')) continue;
      const signal = STRONG_SIGNAL_PATTERN.test(comment) ? 'strong' : 'weak';
      const linkedIssues = new Set<string>();
      for (const link of comment.matchAll(LINK_PATTERN)) {
        const issueKey = `${link[1].toLowerCase()}/${link[2].toLowerCase()}/${link[3].toLowerCase()}/${link[4]}`;
        if (linkedIssues.has(issueKey)) continue;
        linkedIssues.add(issueKey);
        if (scannedRepositories.has(`${link[1].toLowerCase()}/${link[2].toLowerCase()}`)) continue;
        records.push({
          file: relative(root, path),
          line: content.slice(0, commentMatch.index).split('\n').length,
          comment,
          owner: link[1],
          repo: link[2],
          number: Number(link[4]),
          kind: link[3].toLowerCase() === 'issues' ? 'issue' : 'pull-request',
          signal,
        });
      }
    }
  }
}

function extractTypeScriptComments(content: string, extension: string): CommentMatch[] {
  const variant = extension === '.jsx' || extension === '.tsx' ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard;
  const scanner = ts.createScanner(ts.ScriptTarget.Latest, false, variant, content);
  const comments: CommentMatch[] = [];
  let token = scanner.scan();
  while (token !== ts.SyntaxKind.EndOfFileToken) {
    if (token === ts.SyntaxKind.SingleLineCommentTrivia || token === ts.SyntaxKind.MultiLineCommentTrivia) {
      comments.push({ text: scanner.getTokenText(), index: scanner.getTokenPos() });
    }
    token = scanner.scan();
  }
  return comments;
}

function groupLineComments(comments: CommentMatch[], content: string): CommentMatch[] {
  const grouped: CommentMatch[] = [];
  for (const comment of comments) {
    const previous = grouped[grouped.length - 1];
    if (previous?.text.startsWith('//') && comment.text.startsWith('//')) {
      const between = content.slice(previous.index + previous.text.length, comment.index);
      if (/^[ \t]*\r?\n[ \t]*$/.test(between)) {
        previous.text += between + comment.text;
        continue;
      }
    }
    grouped.push({ ...comment });
  }
  return grouped;
}

function extractPythonComments(content: string): CommentMatch[] {
  const comments: CommentMatch[] = [];
  let index = 0;
  while (index < content.length) {
    const character = content[index];
    if (character === '#') {
      const start = index;
      let end = consumePythonCommentLine(content, index);
      while (end < content.length) {
        const nextLine = end + (content[end] === '\r' && content[end + 1] === '\n' ? 2 : 1);
        let nextComment = nextLine;
        while (nextComment < content.length && (content[nextComment] === ' ' || content[nextComment] === '\t')) nextComment++;
        if (content[nextComment] !== '#') break;
        end = consumePythonCommentLine(content, nextComment);
      }
      comments.push({ text: content.slice(start, end), index: start });
      index = end;
    } else if (character === '\'' || character === '"') {
      const delimiter = content.slice(index, index + 3) === character.repeat(3) ? character.repeat(3) : character;
      index += delimiter.length;
      while (index < content.length) {
        if (content[index] === '\\') {
          index += 2;
        } else if (content.slice(index, index + delimiter.length) === delimiter) {
          index += delimiter.length;
          break;
        } else {
          index++;
        }
      }
    } else {
      index++;
    }
  }
  return comments;
}

function consumePythonCommentLine(content: string, start: number): number {
  let index = start;
  while (index < content.length && content[index] !== '\r' && content[index] !== '\n') index++;
  return index;
}

async function getScannedRepositories(root: string): Promise<Set<string>> {
  const repositories = new Set<string>();
  const origin = await getRemoteRepository(root, 'origin');
  if (origin) {
    repositories.add(origin);
    const parent = await getParentRepository(origin, root);
    if (parent) repositories.add(parent);
  }
  const upstream = await getRemoteRepository(root, 'upstream');
  if (upstream) repositories.add(upstream);
  return repositories;
}

async function getRemoteRepository(root: string, remoteName: string): Promise<string | undefined> {
  try {
    const result = await execFileAsync('git', ['remote', 'get-url', remoteName], { cwd: root, encoding: 'utf8' });
    return parseGitHubRepository(result.stdout);
  } catch {
    return undefined;
  }
}

async function getParentRepository(origin: string, root: string): Promise<string | undefined> {
  try {
    const result = await execFileAsync('gh', ['api', `repos/${origin}`, '--jq', '.parent.full_name'], { cwd: root, encoding: 'utf8' });
    return parseRepositoryName(result.stdout);
  } catch {
    return undefined;
  }
}

function parseGitHubRepository(remote: string): string | undefined {
  return parseRepositoryName(remote.trim().replace(/\.git$/, '').match(/github\.com[/:]([^/]+\/[^/]+)$/i)?.[1]);
}

function parseRepositoryName(value: string | undefined): string | undefined {
  const match = value?.trim().match(/^([^/]+)\/([^/]+)$/);
  return match ? `${match[1].toLowerCase()}/${match[2].toLowerCase()}` : undefined;
}

export type { WorkaroundRecord } from './types.js';
