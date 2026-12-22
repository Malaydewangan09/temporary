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

  it('renders age using outlivedDays fixed October 2020 with now 2026-12-22 as 6 years 2 months', () => {
    const fixedAt = '2020-10-13T00:00:00.000Z';
    const now = new Date('2026-12-22T00:00:00.000Z');
    const outlivedDays = Math.floor((now.getTime() - new Date(fixedAt).getTime()) / (24 * 60 * 60 * 1000));
    const state = {
      started: '2025-01-01T00:00:00Z',
      candidates: [
        {
          id: 'test',
          status: 'done' as const,
          record: { owner: 'a', repo: 'r', number: 1, comment: '// comment', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const },
          issue: { classification: 'fixed' as const, closed_at: fixedAt },
          result: {
            status: 'removable' as const,
            age: { writtenAt: '2020-01-01T00:00:00.000Z', fixedAt, outlivedDays },
            diff: '-old\n+new',
          },
        },
      ],
    };
    const letter = renderMarkdown(state);
    expect(letter).toContain('stayed 6 years 2 months');
  });

  it('prints one line per candidate with failing output matching keyword and cut to 120 chars', () => {
    const linesOfOutput = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n') + '\nERROR: assertion failed: expected true to be false ' + 'x'.repeat(200);
    const state = {
      started: '2025-01-01T00:00:00Z',
      candidates: [
        {
          id: 'needed',
          status: 'done' as const,
          record: { owner: 'a', repo: 'r', number: 1, comment: '// comment', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const },
          issue: { classification: 'fixed' as const },
          result: {
            status: 'needed' as const,
            age: {},
            failingOutput: linesOfOutput,
          },
        },
      ],
    };
    const letter = renderMarkdown(state);
    const problemLines = letter.split('\n').filter((l) => l.startsWith('- a/r#1'));
    expect(problemLines).toHaveLength(1);
    expect(problemLines[0].length).toBeLessThanOrEqual(155);
    expect(problemLines[0]).toContain('ERROR: assertion failed');
  });

  it('leaves out Line last touched when writtenAt is missing', () => {
    const state = {
      started: '2025-01-01T00:00:00Z',
      candidates: [
        {
          id: 'shallow',
          status: 'done' as const,
          record: { owner: 'a', repo: 'r', number: 1, comment: '// comment', file: 'a', line: 1, kind: 'issue' as const, signal: 'strong' as const },
          issue: { classification: 'fixed' as const, closed_at: '2024-01-01T00:00:00Z' },
          result: {
            status: 'removable' as const,
            age: { fixedAt: '2024-01-01T00:00:00Z', outlivedDays: 100 },
            diff: '-old\n+new',
          },
        },
      ],
    };
    const letter = renderMarkdown(state);
    expect(letter).not.toContain('Line last touched');
    expect(letter).toContain('The bug was fixed');
  });
});
