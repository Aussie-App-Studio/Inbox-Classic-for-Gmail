import type { ExtensionOptions } from './types';

/** Classic Google Inbox settings enforced when Classic Preset is toggled on */
export const CLASSIC_PRESET_KEYS: Array<keyof ExtensionOptions> = [
  'dateGrouping',
  'hideRowDates',
  'pinnedToggle',
  'rowHoverActions',
  'hideAiInbox',
  'hideAllMail',
  'emailBundling',
  'bundleSingleEmails',
  'bundlePurchases',
  'bundleTravel',
  'bundleFinance',
  'showAvatars',
  'photoThumbnails',
];

export const CLASSIC_PRESET_VALUES: Pick<
  ExtensionOptions,
  | 'dateGrouping'
  | 'hideRowDates'
  | 'pinnedToggle'
  | 'rowHoverActions'
  | 'hideAiInbox'
  | 'hideAllMail'
  | 'emailBundling'
  | 'bundleSingleEmails'
  | 'bundlePurchases'
  | 'bundleTravel'
  | 'bundleFinance'
  | 'showAvatars'
  | 'photoThumbnails'
> = {
  dateGrouping: true,
  hideRowDates: true,
  pinnedToggle: true,
  rowHoverActions: true,
  hideAiInbox: true,
  hideAllMail: true,
  emailBundling: true,
  bundleSingleEmails: true,
  bundlePurchases: true,
  bundleTravel: true,
  bundleFinance: true,
  showAvatars: true,
  photoThumbnails: true,
};

export const DEFAULT_OPTIONS: ExtensionOptions = {
  classicPreset: true,
  darkMode: false,
  themeMode: 'light',
  emailViewMode: 'smart',
  inlineCardExpand: true,
  ...CLASSIC_PRESET_VALUES,
  bundleInToday: false,
  bundleQuietHours: false,
  trashOnSweep: true,
  hideMeetChat: false,
  reminderTreatment: 'containing-word',
  quickReminderMode: 'gmail-sync',
  gravatar: false,
};

export function mergeOptions(stored?: Partial<ExtensionOptions> | null): ExtensionOptions {
  const merged: ExtensionOptions = {
    ...DEFAULT_OPTIONS,
    ...(stored ?? {}),
  };
  if (stored && !stored.themeMode && stored.darkMode) {
    merged.themeMode = 'dark';
  }
  merged.darkMode = merged.themeMode === 'dark';

  if (stored && !stored.emailViewMode && stored.inlineCardExpand === true) {
    merged.emailViewMode = 'inline';
  }
  if (stored && !stored.emailViewMode && stored.inlineCardExpand === false) {
    merged.emailViewMode = 'full';
  }
  if (
    merged.emailViewMode !== 'smart' &&
    merged.emailViewMode !== 'inline' &&
    merged.emailViewMode !== 'side' &&
    merged.emailViewMode !== 'full'
  ) {
    merged.emailViewMode = 'smart';
  }
  merged.inlineCardExpand = merged.emailViewMode !== 'full';

  if (merged.classicPreset) {
    Object.assign(merged, CLASSIC_PRESET_VALUES);
  }
  return merged;
}
