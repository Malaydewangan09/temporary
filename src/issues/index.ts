import type { WorkaroundRecord } from '../finder/types.js';

export type IssueClassification = 'fixed' | 'not-fixed' | 'closed' | 'open' | 'unknown';

export interface IssueResult {
  classification: IssueClassification;
  title?: string;
  closed_at?: string | null;
  reason?: string;
}

interface GitHubResponse {
  state?: string;
  state_reason?: string | null;
  merged?: boolean;
  merged_at?: string | null;
  closed_at?: string | null;
  message?: string;
  title?: string;
}

export function createIssueChecker(fetcher: typeof fetch = fetch): (record: WorkaroundRecord) => Promise<IssueResult> {
  const results = new Map<string, Promise<IssueResult>>();
  return (record) => {
    const key = `${record.kind}:${record.owner}/${record.repo}/${record.number}`;
    const existing = results.get(key);
    if (existing) return existing;
    const result = checkIssue(record, fetcher);
    results.set(key, result);
    return result;
  };
}

export async function checkIssue(record: WorkaroundRecord, fetcher: typeof fetch = fetch): Promise<IssueResult> {
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(record.owner)}/${encodeURIComponent(record.repo)}/${record.kind === 'issue' ? 'issues' : 'pulls'}/${record.number}`;
  const headers: HeadersInit = { Accept: 'application/vnd.github+json' };
  const token = process.env.GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  try {
    const response = await fetcher(endpoint, { headers });
    const data = await response.json() as GitHubResponse;
    if (response.status === 403 || response.status === 429) {
      return { classification: 'unknown', reason: data.message ?? 'GitHub rate limit exceeded' };
    }
    if (response.status === 404) return { classification: 'unknown', reason: data.message ?? 'Not found' };
    if (!response.ok) return { classification: 'unknown', reason: data.message ?? `GitHub request failed (${response.status})` };
    if (record.kind === 'pull-request') {
      if (data.merged === true || data.merged_at) return { classification: 'fixed', ...(data.title ? { title: data.title } : {}), closed_at: data.closed_at };
      if (data.state === 'open') return { classification: 'open', ...(data.title ? { title: data.title } : {}) };
      return { classification: 'not-fixed', ...(data.title ? { title: data.title } : {}), closed_at: data.closed_at };
    }
    if (data.state === 'open') return { classification: 'open', ...(data.title ? { title: data.title } : {}) };
    if (data.state === 'closed' && data.state_reason === 'completed') return { classification: 'fixed', ...(data.title ? { title: data.title } : {}), closed_at: data.closed_at };
    if (data.state === 'closed' && data.state_reason === 'not_planned') return { classification: 'not-fixed', ...(data.title ? { title: data.title } : {}), closed_at: data.closed_at };
    if (data.state === 'closed') return { classification: 'closed', ...(data.title ? { title: data.title } : {}), closed_at: data.closed_at };
    return { classification: 'unknown', reason: 'Unexpected GitHub issue state' };
  } catch (error) {
    return { classification: 'unknown', reason: error instanceof Error ? error.message : 'GitHub request failed' };
  }
}
