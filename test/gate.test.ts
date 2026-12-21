import { describe, expect, it, vi } from 'vitest';
import { readQualityGate } from '../src/gate/index.js';

const response = (value: unknown, ok = true, status = 200) => ({ ok, status, json: async () => value }) as Response;

describe('readQualityGate', () => {
  it.each([
    [{ projectStatus: { status: 'OK' } }, 'passed'],
    [{ projectStatus: { status: 'ERROR' } }, 'failed'],
    [{ projectStatus: { status: 'NONE' } }, 'pending'],
  ])('maps SonarQube status', async (body, expected) => {
    const fetcher = vi.fn(async () => response(body));
    await expect(readQualityGate('project', 7, { fetcher })).resolves.toMatchObject({ status: expected });
  });

  it('turns network errors into pending', async () => {
    await expect(readQualityGate('project', 7, { fetcher: async () => { throw new Error('offline'); } })).resolves.toEqual({ status: 'pending', reason: 'offline' });
  });
});
