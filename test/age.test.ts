import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { describe, expect, it } from 'vitest';
import { getWorkaroundAge } from '../src/age/index.js';

const execFileAsync = promisify(execFile);

describe('getWorkaroundAge', () => {
  it('omits the written date for a shallow clone', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'temporary-age-shallow-test-'));
    try {
      const origin = join(parent, 'origin');
      const clone = join(parent, 'clone');
      await execFileAsync('mkdir', ['-p', origin]);
      await writeFile(join(origin, 'source.js'), '// workaround\\nconst value = 1;\\n');
      await execFileAsync('git', ['init', '-q', origin]);
      await execFileAsync('git', ['-C', origin, 'config', 'user.email', 'test@example.com']);
      await execFileAsync('git', ['-C', origin, 'config', 'user.name', 'Test']);
      await execFileAsync('git', ['-C', origin, 'add', 'source.js']);
      await execFileAsync('git', ['-C', origin, 'commit', '-qm', 'fixture']);
      await execFileAsync('git', ['clone', '-q', '--depth', '1', `file://${origin}`, clone]);
      const age = await getWorkaroundAge(clone, { file: 'source.js', line: 1, comment: '// workaround', owner: 'x', repo: 'y', number: 1, kind: 'issue', signal: 'strong' }, '2025-01-01T00:00:00Z', new Date('2025-01-02T00:00:00Z'));
      expect(age.writtenAt).toBeUndefined();
      expect(age.ageNote).toBe('shallow clone, run git fetch --unshallow for dates');
      expect(age.fixedAt).toBe('2025-01-01T00:00:00.000Z');
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it('reads the workaround commit date from porcelain blame', async () => {
    const root = await mkdtemp(join(tmpdir(), 'temporary-age-test-'));
    try {
      await writeFile(join(root, 'source.js'), '// workaround\nconst value = 1;\n');
      await execFileAsync('git', ['init', '-q', root]);
      await execFileAsync('git', ['-C', root, 'config', 'user.email', 'test@example.com']);
      await execFileAsync('git', ['-C', root, 'config', 'user.name', 'Test']);
      await execFileAsync('git', ['-C', root, 'add', 'source.js']);
      await execFileAsync('git', ['-C', root, 'commit', '-qm', 'fixture'], { env: { ...process.env, GIT_AUTHOR_DATE: '2024-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2024-01-01T00:00:00Z' } });
      const age = await getWorkaroundAge(root, { file: 'source.js', line: 1, comment: '// workaround', owner: 'x', repo: 'y', number: 1, kind: 'issue', signal: 'strong' }, '2025-01-01T00:00:00Z', new Date('2025-01-02T00:00:00Z'));
      expect(age.writtenAt).toBe('2024-01-01T00:00:00.000Z');
      expect(age.fixedAt).toBe('2025-01-01T00:00:00.000Z');
      expect(age.outlivedDays).toBe(1);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
