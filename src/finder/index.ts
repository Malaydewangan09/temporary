import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import * as ts from 'typescript';
import type { WorkaroundRecord } from './types.js';

const SOURCE_EXTENSIONS = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.go', '.py']);
const SKIPPED_DIRECTORIES = new Set(['node_modules', 'vendor', 'dist', 'build', '.git']);
const LINK_PATTERN = /https?:\/\/github\.com\/([^/\s]+)\/([^/\s]+)\/(issues|pull)\/(\d+)/gi;
const REMOVAL_PATTERN = /remove\s+(?:this\s+)?(?:once|when)|can\s+be\s+removed\s+(?:once|when)|temporary\s+workaround|workaround\s+for|TODO\s*:\s*remove/i;
interface CommentMatch {
  text: string;
  index: number;
}

export async function findWorkarounds(root: string): Promise<WorkaroundRecord[]> {
  const records: WorkaroundRecord[] = [];
  await visit(root, root, records);
  return records.sort((left, right) => left.file.localeCompare(right.file) || left.line - right.line || left.number - right.number);
}

async function visit(directory: string, root: string, records: WorkaroundRecord[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRECTORIES.has(entry.name)) await visit(join(directory, entry.name), root, records);
      continue;
    }
    const extension = entry.name.slice(entry.name.lastIndexOf('.')).toLowerCase();
    if (!SOURCE_EXTENSIONS.has(extension) || entry.name.endsWith('.min' + extension)) continue;
    const path = join(directory, entry.name);
    const content = await readFile(path, 'utf8');
    const comments = extension === '.py' ? extractPythonComments(content) : extractTypeScriptComments(content, extension);
    for (const commentMatch of comments) {
      const comment = commentMatch.text;
      if (extension !== '.py' && !comment.startsWith('//') && !comment.startsWith('/*')) continue;
      if (!REMOVAL_PATTERN.test(comment)) continue;
      for (const link of comment.matchAll(LINK_PATTERN)) {
        records.push({
          file: relative(root, path),
          line: content.slice(0, commentMatch.index).split('\n').length,
          comment,
          owner: link[1],
          repo: link[2],
          number: Number(link[4]),
          kind: link[3].toLowerCase() === 'issues' ? 'issue' : 'pull-request',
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

export type { WorkaroundRecord } from './types.js';
