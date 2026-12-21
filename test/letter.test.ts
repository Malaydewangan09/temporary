import { describe, expect, it } from 'vitest';
import { outlived, renderMarkdown } from '../src/letter/index.js';

describe('morning letter', () => {
  it('counts results and puts the oldest removable workaround first', () => {
    const state = {
      started: '2025-01-01T00:00:00Z', finished: '2025-01-01T06:00:00Z', hours: 6,
      candidates: [
        { id: 'new', status: 'done' as const, record: { owner: 'a', repo: 'r', number: 2, comment: '// new', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const }, issue: { classification: 'fixed' as const, closed_at: '2024-01-01T00:00:00Z' }, result: { status: 'removable' as const, age: { writtenAt: '2023-01-01T00:00:00Z', fixedAt: '2024-01-01T00:00:00Z' }, diff: '-new\n+newer' }, pr: { branch: 'b', number: 2 } },
        { id: 'old', status: 'done' as const, record: { owner: 'a', repo: 'r', number: 1, comment: '// old', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const }, issue: { classification: 'fixed' as const, closed_at: '2024-01-01T00:00:00Z' }, result: { status: 'removable' as const, age: { writtenAt: '2020-01-01T00:00:00Z', fixedAt: '2021-03-01T00:00:00Z' }, diff: '-old\n+older' }, pr: { branch: 'b', number: 1 } },
        { id: 'needed', status: 'done' as const, record: { owner: 'a', repo: 'r', number: 3, comment: '// needed', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const }, issue: { classification: 'fixed' as const }, result: { status: 'needed' as const, age: {}, failingOutput: 'FAIL line' } },
      ],
    };
    const letter = renderMarkdown(state);
    expect(letter).toContain('checked 3 workarounds. 2 can go.');
    expect(letter.indexOf('a/r#1')).toBeLessThan(letter.indexOf('a/r#2'));
    expect(letter).toContain('stayed 1 years 2 months');
    expect(letter).toContain('FAIL line');
  });

  it('prints each age note once at the end', () => {
    const state = {
      started: '2025-01-01T00:00:00Z', hours: 6,
      candidates: [1, 2].map((number) => ({ id: String(number), status: 'done' as const, record: { owner: 'a', repo: 'r', number, comment: '// workaround', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const }, issue: { classification: 'fixed' as const }, result: { status: 'keep' as const, age: { ageNote: 'shallow clone, run git fetch --unshallow for dates' }, reason: 'needed' } })),
    };
    const letter = renderMarkdown(state);
    expect(letter.match(/Age note: shallow clone, run git fetch --unshallow for dates\./g)).toHaveLength(1);
  });

  it('calculates calendar months', () => { expect(outlived('2020-01-01', '2023-03-01')).toBe('3 years 2 months'); });
});
