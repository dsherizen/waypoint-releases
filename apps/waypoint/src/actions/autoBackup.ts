/**
 * The backup nobody has to remember: once per calendar day at start-up, into a
 * `backups` folder beside the database, newest fourteen kept, silent both ways.
 * Rotation only touches files matching its own naming pattern. The snapshot is
 * in clear, so that folder must never be cloud-synced.
 */

import { localDayKey } from '@shared/domain/time';
import { reportFailure } from '@shared/platform/logger';
import { APP_VERSION } from '@shared/platform/env';
import { buildWaypointBackup, serializeWaypointBackup } from '../data/backup';
import type { WaypointServices } from '../services';

export const AUTO_BACKUP_DIR = 'backups';
export const AUTO_BACKUP_KEEP = 14;

const NAME = /^auto-backup-(\d{4}-\d{2}-\d{2})\.json$/;

export function autoBackupFilename(dayKey: string): string {
  return `auto-backup-${dayKey}.json`;
}

export async function runDailyAutoBackup(
  services: WaypointServices,
): Promise<{ wrote: boolean; pruned: string[] }> {
  try {
    const today = autoBackupFilename(localDayKey(services.clock.now()));
    const existing = await services.platform.listAppDataFiles(AUTO_BACKUP_DIR);
    if (existing.includes(today)) return { wrote: false, pruned: [] };

    const envelope = await buildWaypointBackup(services.db, {
      exportedAtMs: services.clock.now(),
      appVersion: APP_VERSION,
    });
    await services.platform.writeAppDataFile(
      `${AUTO_BACKUP_DIR}/${today}`,
      serializeWaypointBackup(envelope),
    );

    const kept = [...existing.filter((name) => NAME.test(name)), today].sort();
    const surplus = kept.slice(0, Math.max(0, kept.length - AUTO_BACKUP_KEEP));
    for (const name of surplus) {
      await services.platform.removeAppDataFile(`${AUTO_BACKUP_DIR}/${name}`);
    }
    return { wrote: true, pruned: surplus };
  } catch (error) {
    reportFailure('write the daily automatic backup', error);
    return { wrote: false, pruned: [] };
  }
}
