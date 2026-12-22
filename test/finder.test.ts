import { execFile } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { findWorkarounds } from '../src/finder/index.js';

const execFileAsync = promisify(execFile);

const fixture = new URL('./fixtures/finder', import.meta.url).pathname;

describe('findWorkarounds', () => {
  it('finds linked comments, signals wording, skips own issues, and skips excluded files', async () => {
    await expect(findWorkarounds(fixture)).resolves.toEqual([
      {
        file: 'pkg/core.py',
        line: 1,
        comment: '# temporary workaround for https://github.com/acme/widgets/issues/202',
        owner: 'acme',
        repo: 'widgets',
        number: 202,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'python.py',
        line: 4,
        comment: '# temporary workaround for https://github.com/acme/widgets/issues/43\n# remove this once the issue is fixed',
        owner: 'acme',
        repo: 'widgets',
        number: 43,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'recall.js',
        line: 1,
        comment: '// Keep TypeScript 6 until typescript-eslint supports TypeScript 7.\n// https://github.com/typescript-eslint/typescript-eslint/issues/10940',
        owner: 'typescript-eslint',
        repo: 'typescript-eslint',
        number: 10940,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'source.js',
        line: 1,
        comment: '// Temporary workaround for https://github.com/acme/widgets/issues/42 and https://github.com/acme/widgets/pull/51; remove this once fixed.',
        owner: 'acme',
        repo: 'widgets',
        number: 42,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'source.js',
        line: 1,
        comment: '// Temporary workaround for https://github.com/acme/widgets/issues/42 and https://github.com/acme/widgets/pull/51; remove this once fixed.',
        owner: 'acme',
        repo: 'widgets',
        number: 51,
        kind: 'pull-request',
        signal: 'strong',
      },
      {
        file: 'source.js',
        line: 3,
        comment: '/*\n * TODO: remove when https://github.com/acme/widgets/pull/7 is merged.\n */',
        owner: 'acme',
        repo: 'widgets',
        number: 7,
        kind: 'pull-request',
        signal: 'strong',
      },
      {
        file: 'source.js',
        line: 7,
        comment: '// See https://github.com/acme/widgets/issues/99 and https://github.com/acme/widgets/pull/8, but no removal wording.\n// TODO: remove this workaround, but there is no link.',
        owner: 'acme',
        repo: 'widgets',
        number: 8,
        kind: 'pull-request',
        signal: 'strong',
      },
      {
        file: 'source.js',
        line: 7,
        comment: '// See https://github.com/acme/widgets/issues/99 and https://github.com/acme/widgets/pull/8, but no removal wording.\n// TODO: remove this workaround, but there is no link.',
        owner: 'acme',
        repo: 'widgets',
        number: 99,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'z-component.tsx',
        line: 2,
        comment: '// temporary workaround for https://github.com/acme/widgets/issues/52; remove this once fixed',
        owner: 'acme',
        repo: 'widgets',
        number: 52,
        kind: 'issue',
        signal: 'strong',
      },
      {
        file: 'recall.js',
        line: 6,
        comment: '// https://github.com/acme/widgets/issues/100',
        owner: 'acme',
        repo: 'widgets',
        number: 100,
        kind: 'issue',
        signal: 'weak',
      },
    ]);
  });

  it('skips links to both origin and upstream repositories', async () => {
    const root = await createRepository([
      ['origin', 'https://github.com/a/x.git'],
      ['upstream', 'https://github.com/b/x.git'],
    ], [
      '// workaround for https://github.com/a/x/issues/1',
      '// workaround for https://github.com/b/x/issues/1',
      '// workaround for https://github.com/c/y/issues/2',
    ].join('\n'));
    try {
      await expect(findWorkarounds(root)).resolves.toMatchObject([
        { owner: 'c', repo: 'y', number: 2 },
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('continues with origin when the parent lookup fails', async () => {
    const root = await createRepository([
      ['origin', 'https://github.com/a/x.git'],
    ], [
      '// workaround for https://github.com/a/x/issues/1',
      '// workaround for https://github.com/c/y/issues/2',
    ].join('\n'));
    const bin = join(root, 'bin');
    await mkdir(bin);
    await writeFile(join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const previousPath = process.env.PATH;
    process.env.PATH = `${bin}:${previousPath ?? ''}`;
    try {
      await expect(findWorkarounds(root)).resolves.toMatchObject([
        { owner: 'c', repo: 'y', number: 2 },
      ]);
    } finally {
      process.env.PATH = previousPath;
      await rm(root, { recursive: true, force: true });
    }
  });
});

async function createRepository(remotes: [string, string][], source: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'temporary-finder-test-'));
  await writeFile(join(root, 'source.js'), `${source}\n`);
  await execFileAsync('git', ['init', '-q', root]);
  for (const [name, url] of remotes) await execFileAsync('git', ['-C', root, 'remote', 'add', name, url]);
  return root;
}
