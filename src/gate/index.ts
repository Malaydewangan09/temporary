import type { NightState } from '../night/index.js';

const SONAR_URL = 'https://sonarcloud.io/api/qualitygates/project_status';
const POLL_MS = 30_000;
const MAX_WAIT_MS = 10 * 60_000;
export type GateStatus = 'passed' | 'failed' | 'pending';
export interface GateResult { status: GateStatus; reason?: string; }
export interface GateOptions { fetcher?: typeof fetch; sleep?: (ms: number) => Promise<void>; pollMs?: number; maxWaitMs?: number; }

export async function readQualityGate(projectKey: string, pullRequest: number, options: GateOptions = {}): Promise<GateResult> {
  const fetcher = options.fetcher ?? fetch;
  const token = process.env.SONAR_TOKEN;
  const headers: HeadersInit = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const started = Date.now();
  while (true) {
    try {
      const response = await fetcher(`${SONAR_URL}?projectKey=${encodeURIComponent(projectKey)}&pullRequest=${pullRequest}`, { headers });
      if (!response.ok) return { status: 'pending', reason: `SonarQube request failed (${response.status})` };
      const data = await response.json() as { projectStatus?: { status?: string } };
      const status = data.projectStatus?.status;
      if (status === 'OK') return { status: 'passed' };
      if (status === 'ERROR') return { status: 'failed' };
      if (!status || status === 'NONE') return { status: 'pending', reason: 'no analysis exists yet' };
      if (Date.now() - started >= (options.maxWaitMs ?? MAX_WAIT_MS)) return { status: 'pending', reason: 'quality gate still pending after 10 minutes' };
      await (options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))))(options.pollMs ?? POLL_MS);
    } catch (error) {
      return { status: 'pending', reason: error instanceof Error ? error.message : 'SonarQube request failed' };
    }
  }
}

export async function gatePullRequests(state: NightState, projectKey: string, options: GateOptions = {}): Promise<NightState> {
  for (const candidate of state.candidates) {
    if (candidate.pr?.number === undefined) continue;
    candidate.pr.gate = await readQualityGate(projectKey, candidate.pr.number, options);
  }
  return state;
}

export { MAX_WAIT_MS, POLL_MS };
