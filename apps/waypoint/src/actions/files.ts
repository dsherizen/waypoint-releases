/** Backup, restore, and Markdown export, as the Settings dialog runs them. */

import { fileTimestamp } from '@shared/domain/time';
import { APP_VERSION } from '@shared/platform/env';
import { deriveBoard } from '@checklist/domain/board';
import { boardToMarkdown } from '@checklist/domain/markdown';
import { buildWaypointBackup, serializeWaypointBackup } from '../data/backup';
import { restoreWaypointBackup, validateWaypointBackup } from '../data/restore';
import type { WaypointServices } from '../services';

/** Returns a status line for the user, or `null` when they cancelled. */
export async function exportBackup(services: WaypointServices): Promise<string | null> {
  const now = services.clock.now();
  const envelope = await buildWaypointBackup(services.db, {
    exportedAtMs: now,
    appVersion: APP_VERSION,
  });
  const path = await services.platform.saveTextFile({
    suggestedName: `waypoint-backup-${fileTimestamp(now)}.json`,
    contents: serializeWaypointBackup(envelope),
    filterName: 'Waypoint backup',
    extensions: ['json'],
  });
  return path === null ? null : `Backup saved to ${path}.`;
}

export async function exportMarkdown(services: WaypointServices): Promise<string | null> {
  const now = services.clock.now();
  const snapshot = await services.repositories.checklist.loadSnapshot();
  const path = await services.platform.saveTextFile({
    suggestedName: `waypoint-checklist-${fileTimestamp(now)}.md`,
    contents: boardToMarkdown(deriveBoard(snapshot, now), new Date(now)),
    filterName: 'Markdown',
    extensions: ['md'],
  });
  return path === null ? null : `Checklist exported to ${path}.`;
}

/**
 * Picks a file, validates it, asks before replacing anything, then restores.
 * Returns a status line, or `null` when the user cancelled at either step.
 */
export async function restoreFromFile(services: WaypointServices): Promise<string | null> {
  const file = await services.platform.openTextFile({
    filterName: 'Waypoint backup',
    extensions: ['json'],
  });
  if (file === null) return null;
  const check = validateWaypointBackup(file.contents);
  if (!check.ok) return `Nothing was changed. ${check.problems.join(' ')}`;

  const items = check.counts.find((entry) => entry.table === 'items')?.count ?? 0;
  const sure = await services.platform.confirm({
    title: 'Restore backup',
    message: `Replace everything in Waypoint with this backup from ${new Date(check.envelope.exportedAt).toLocaleString()} (${items} ${items === 1 ? 'item' : 'items'})? Your current list is lost unless you back it up first.`,
    confirmLabel: 'Replace',
    cancelLabel: 'Cancel',
    kind: 'warning',
  });
  if (!sure) return null;

  const outcome = await restoreWaypointBackup(services.db, check.envelope);
  switch (outcome.status) {
    case 'restored':
      return `Restored ${items} ${items === 1 ? 'item' : 'items'} from the backup.`;
    case 'failed-rolled-back':
      return `The restore failed and your list was put back as it was. (${outcome.message})`;
    case 'failed-not-rolled-back':
      return `The restore failed and the previous list could not be put back. Restore a backup from the backups folder. (${outcome.message})`;
  }
}
