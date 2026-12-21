import { describe, expect, it } from 'vitest';
import { findWorkarounds } from '../src/finder/index.js';

const fixture = new URL('./fixtures/finder', import.meta.url).pathname;

describe('findWorkarounds', () => {
  it('finds linked comments, signals wording, skips own issues, and skips excluded files', async () => {
    await expect(findWorkarounds(fixture)).resolves.toEqual([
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
});
