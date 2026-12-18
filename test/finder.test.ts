import { describe, expect, it } from 'vitest';
import { findWorkarounds } from '../src/finder/index.js';

const fixture = new URL('./fixtures/finder', import.meta.url).pathname;

describe('findWorkarounds', () => {
  it('finds linked removal comments and skips excluded files', async () => {
    await expect(findWorkarounds(fixture)).resolves.toEqual([
      {
        file: 'python.py',
        line: 4,
        comment: '# temporary workaround for https://github.com/acme/widgets/issues/43\n# remove this once the issue is fixed',
        owner: 'acme',
        repo: 'widgets',
        number: 43,
        kind: 'issue',
      },
      {
        file: 'source.js',
        line: 1,
        comment: '// Temporary workaround for https://github.com/acme/widgets/issues/42 and https://github.com/acme/widgets/pull/51; remove this once fixed.',
        owner: 'acme',
        repo: 'widgets',
        number: 42,
        kind: 'issue',
      },
      {
        file: 'source.js',
        line: 1,
        comment: '// Temporary workaround for https://github.com/acme/widgets/issues/42 and https://github.com/acme/widgets/pull/51; remove this once fixed.',
        owner: 'acme',
        repo: 'widgets',
        number: 51,
        kind: 'pull-request',
      },
      {
        file: 'source.js',
        line: 3,
        comment: '/*\n * TODO: remove when https://github.com/acme/widgets/pull/7 is merged.\n */',
        owner: 'acme',
        repo: 'widgets',
        number: 7,
        kind: 'pull-request',
      },
      {
        file: 'z-component.tsx',
        line: 2,
        comment: '// temporary workaround for https://github.com/acme/widgets/issues/52; remove this once fixed',
        owner: 'acme',
        repo: 'widgets',
        number: 52,
        kind: 'issue',
      },
    ]);
  });
});
