import { afterEach, describe, expect, it } from 'vitest';
import { DAY_MS } from '@shared/domain/time';
import { createServices } from '../test/renderWaypoint';
import { AUTO_BACKUP_KEEP, autoBackupFilename, runDailyAutoBackup } from './autoBackup';

let close: (() => void) | null = null;
afterEach(() => {
  close?.();
  close = null;
});

describe('daily automatic backup', () => {
  it('writes once a day and keeps the newest fourteen', async () => {
    const { db, services, platform, clock } = createServices();
    close = () => {
      db.close();
    };
    platform.appFiles.set('backups/keep-me.json', '{}');

    expect((await runDailyAutoBackup(services)).wrote).toBe(true);
    expect((await runDailyAutoBackup(services)).wrote).toBe(false);

    for (let day = 1; day <= AUTO_BACKUP_KEEP + 2; day += 1) {
      clock.set(clock.now() + DAY_MS);
      await runDailyAutoBackup(services);
    }
    const names = await platform.listAppDataFiles('backups');
    expect(names.filter((name) => name.startsWith('auto-backup-'))).toHaveLength(AUTO_BACKUP_KEEP);
    expect(names).toContain('keep-me.json');
    expect(names).not.toContain(autoBackupFilename('2026-12-14'));
  });
});
