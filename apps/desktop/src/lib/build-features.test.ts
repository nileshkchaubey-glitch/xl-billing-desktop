import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

it.each([undefined, 'false', 'TRUE', '1', 'true'])(
  'enables manual Drive only for the exact true build flag (%s)',
  async (value) => {
    vi.stubEnv('VITE_ENABLE_MANUAL_DRIVE_BACKUP', value);
    vi.resetModules();
    const { MANUAL_DRIVE_BACKUP_ENABLED } = await import('./build-features');
    expect(MANUAL_DRIVE_BACKUP_ENABLED).toBe(value === 'true');
  },
);
