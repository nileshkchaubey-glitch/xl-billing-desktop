import { describe, expect, it, vi } from 'vitest';
import { createAppUpdateService, type UpdateSource } from './app-updater';

function setup({
  destination = 'D:/Backups' as string | null,
  picked = null as string | null,
  backupFails = false,
  update = {
    version: '0.1.16',
    body: 'Faster reports',
  } as Partial<UpdateSource> | null,
} = {}) {
  const order: string[] = [];
  const install = vi.fn(async () => {
    order.push('install');
  });
  const api = {
    backupStatus: vi.fn(async () => ({
      destination,
      lastBackup: null,
      automaticStatus: '',
    })),
    selectBackupFolder: vi.fn(async () => picked),
    createManualBackup: vi.fn(async () => {
      order.push('backup');
      if (backupFails) throw new Error('Disk full');
      return {} as never;
    }),
  };
  const find = vi.fn(async () =>
    update
      ? ({ ...update, downloadAndInstall: install } as UpdateSource)
      : null,
  );
  return {
    service: createAppUpdateService(api as never, find),
    api,
    install,
    order,
  };
}

describe('app updates', () => {
  it('reports the newer version, or null when up to date', async () => {
    expect(await setup().service.check()).toEqual({
      version: '0.1.16',
      notes: 'Faster reports',
    });
    expect(await setup({ update: null }).service.check()).toBeNull();
  });

  it('saves a checked backup before installing', async () => {
    const { service, api, order } = setup();
    await service.check();
    const steps: string[] = [];
    await service.install((step) => steps.push(step));
    expect(api.createManualBackup).toHaveBeenCalledWith('D:/Backups');
    expect(order).toEqual(['backup', 'install']);
    expect(steps[0]).toMatch(/backup/i);
  });

  it('never installs when the backup fails', async () => {
    const { service, install } = setup({ backupFails: true });
    await service.check();
    await expect(service.install(() => {})).rejects.toThrow('Disk full');
    expect(install).not.toHaveBeenCalled();
  });

  it('asks for a folder when none is saved, and stops if none is chosen', async () => {
    const chosen = setup({ destination: null, picked: 'E:/Pendrive' });
    await chosen.service.install(() => {});
    expect(chosen.api.createManualBackup).toHaveBeenCalledWith('E:/Pendrive');

    const cancelled = setup({ destination: null, picked: null });
    await expect(cancelled.service.install(() => {})).rejects.toThrow(
      /backup folder/,
    );
    expect(cancelled.install).not.toHaveBeenCalled();
    expect(cancelled.api.createManualBackup).not.toHaveBeenCalled();
  });

  it('does nothing when there is no update', async () => {
    const { service, api } = setup({ update: null });
    await expect(service.install(() => {})).rejects.toThrow(/No update/);
    expect(api.createManualBackup).not.toHaveBeenCalled();
  });
});
