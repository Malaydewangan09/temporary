import { describe, expect, it, vi } from 'vitest';
import { checkIssue } from '../src/issues/index.js';
import type { WorkaroundRecord } from '../src/finder/types.js';

const issue: WorkaroundRecord = { file: 'x.ts', line: 1, comment: '// x', owner: 'acme', repo: 'widgets', number: 42, kind: 'issue' };
const pull: WorkaroundRecord = { ...issue, kind: 'pull-request' };

function response(body: object, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('checkIssue', () => {
  it('classifies a completed issue as fixed', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ state: 'closed', state_reason: 'completed', closed_at: '2025-01-01T00:00:00Z' }));
    await expect(checkIssue(issue, fetcher)).resolves.toEqual({ classification: 'fixed', closed_at: '2025-01-01T00:00:00Z' });
  });

  it('classifies a merged pull request as fixed', async () => {
    await expect(checkIssue(pull, vi.fn().mockResolvedValue(response({ state: 'closed', merged: true, closed_at: '2025-01-02T00:00:00Z' })))).resolves.toMatchObject({ classification: 'fixed' });
  });

  it('classifies an open item as open', async () => {
    await expect(checkIssue(issue, vi.fn().mockResolvedValue(response({ state: 'open' })))).resolves.toEqual({ classification: 'open' });
  });

  it('classifies unplanned and unmerged closures as not-fixed', async () => {
    await expect(checkIssue(issue, vi.fn().mockResolvedValue(response({ state: 'closed', state_reason: 'not_planned', closed_at: '2025-01-03' })))).resolves.toMatchObject({ classification: 'not-fixed' });
    await expect(checkIssue(issue, vi.fn().mockResolvedValue(response({ state: 'closed', state_reason: null, closed_at: '2025-01-04' })))).resolves.toMatchObject({ classification: 'closed' });
    await expect(checkIssue(pull, vi.fn().mockResolvedValue(response({ state: 'closed', merged: false })))).resolves.toMatchObject({ classification: 'not-fixed' });
  });

  it('returns unknown for not found and rate limits', async () => {
    await expect(checkIssue(issue, vi.fn().mockResolvedValue(response({ message: 'Not Found' }, 404)))).resolves.toEqual({ classification: 'unknown', reason: 'Not Found' });
    await expect(checkIssue(issue, vi.fn().mockResolvedValue(response({ message: 'API rate limit exceeded' }, 429)))).resolves.toEqual({ classification: 'unknown', reason: 'API rate limit exceeded' });
  });

  it('reuses a result for duplicate records in one scan', async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ state: 'open' }));
    const { createIssueChecker } = await import('../src/issues/index.js');
    const check = createIssueChecker(fetcher);
    await Promise.all([check(issue), check({ ...issue, comment: '// duplicate' })]);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('returns unknown when the request fails', async () => {
    await expect(checkIssue(issue, vi.fn().mockRejectedValue(new Error('network down')))).resolves.toEqual({ classification: 'unknown', reason: 'network down' });
  });
});
