import { describe, expect, it, vi } from 'vitest';

const ids = vi.hoisted(() => {
  // Distinct 64-bit file IDs that round to the same Number, as NTFS IDs can.
  const first = 2n ** 60n + 1n;
  const second = 2n ** 60n + 2n;
  return { '/first': first, '/second': second, '/alias': first } as Record<string, bigint>;
});

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    statSync: (path: string, options?: { bigint?: boolean }) => options?.bigint
      ? { dev: 1n, ino: ids[path] }
      : { dev: 1, ino: Number(ids[path]) },
  };
});

const { isSameFile } = await import('./paths.js');

describe('isSameFile', () => {
  it('distinguishes file IDs that collide when converted to Number', () => {
    expect(Number(ids['/first'])).toBe(Number(ids['/second']));
    expect(isSameFile('/first', '/second')).toBe(false);
  });

  it('matches the same file ID', () => {
    expect(isSameFile('/first', '/alias')).toBe(true);
  });
});
