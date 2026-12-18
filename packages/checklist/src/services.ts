/**
 * What the checklist needs from outside itself. The application's services
 * satisfy this structurally, and tests substitute any part of it.
 */

import type { Clock } from '@shared/domain/time';
import type { PlatformServices } from '@shared/platform/services';
import type { ChecklistRepository } from './data/checklistRepository';
import type { SettingsRepository } from './data/settingsRepository';

export interface ChecklistServices {
  repositories: {
    checklist: ChecklistRepository;
    settings: SettingsRepository;
  };
  platform: PlatformServices;
  clock: Clock;
  createId: () => string;
}
