import { mergeOptions } from './defaults';
import type { ExtensionOptions, LabelSectionState } from './types';

const OPTIONS_KEY = 'inboxClassicOptions';
const SECTIONS_KEY = 'inboxClassicLabelSections';
const FULL_CONV_MIGRATION_KEY = 'icMigratedFullConvV1';

export const DEFAULT_SECTION_STATE: LabelSectionState = {
  bundledLabels: {},
  unbundledCategories: {},
  bundledCollapsed: false,
  unbundledCollapsed: false,
};

function getStorageArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined' || !chrome.storage) return null;
  return chrome.storage.sync ?? chrome.storage.local ?? null;
}

export async function loadOptions(): Promise<ExtensionOptions> {
  const area = getStorageArea();
  if (!area) return mergeOptions();
  try {
    const result = await area.get(OPTIONS_KEY);
    const raw = result[OPTIONS_KEY] as Partial<ExtensionOptions> | undefined;
    // One-time migration: switch previously auto-defaulted 'inline' profiles to native Gmail Classic Inbox card ('full')
    if (raw && raw.emailViewMode === 'inline' && chrome.storage?.local) {
      const mig = await chrome.storage.local.get(FULL_CONV_MIGRATION_KEY).catch(() => ({}));
      if (!(mig as Record<string, unknown>)[FULL_CONV_MIGRATION_KEY]) {
        const updated = mergeOptions({ ...raw, emailViewMode: 'full', inlineCardExpand: false });
        await chrome.storage.local.set({ [FULL_CONV_MIGRATION_KEY]: true }).catch(() => {});
        await area.set({ [OPTIONS_KEY]: updated }).catch(() => {});
        return updated;
      }
    }
    return mergeOptions(raw);
  } catch {
    try {
      const local = await chrome.storage.local.get(OPTIONS_KEY);
      return mergeOptions(local[OPTIONS_KEY] as Partial<ExtensionOptions> | undefined);
    } catch {
      return mergeOptions();
    }
  }
}

export async function saveOptions(partial: Partial<ExtensionOptions>): Promise<ExtensionOptions> {
  const current = await loadOptions();
  const next = mergeOptions({ ...current, ...partial });
  const area = getStorageArea();
  if (area) {
    try {
      await area.set({ [OPTIONS_KEY]: next });
    } catch {
      await chrome.storage.local.set({ [OPTIONS_KEY]: next });
    }
  }
  return next;
}

export function onOptionsChanged(callback: (options: ExtensionOptions) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if ((areaName === 'sync' || areaName === 'local') && changes[OPTIONS_KEY]) {
      const next = mergeOptions(
        changes[OPTIONS_KEY].newValue as Partial<ExtensionOptions> | undefined,
      );
      callback(next);
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}

export async function loadSectionState(): Promise<LabelSectionState> {
  const area = getStorageArea();
  if (!area) return { ...DEFAULT_SECTION_STATE };
  try {
    const result = await area.get(SECTIONS_KEY);
    const raw = (result[SECTIONS_KEY] as Partial<LabelSectionState> | undefined) ?? {};
    return {
      bundledLabels: raw.bundledLabels ?? {},
      unbundledCategories: raw.unbundledCategories ?? {},
      bundledCollapsed: raw.bundledCollapsed === true,
      unbundledCollapsed: raw.unbundledCollapsed === true,
    };
  } catch {
    return { ...DEFAULT_SECTION_STATE };
  }
}

export async function saveSectionState(next: LabelSectionState): Promise<void> {
  const area = getStorageArea();
  if (!area) return;
  try {
    await area.set({ [SECTIONS_KEY]: next });
  } catch {
    await chrome.storage.local.set({ [SECTIONS_KEY]: next });
  }
}

export function onSectionStateChanged(callback: (state: LabelSectionState) => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener = (
    changes: Record<string, chrome.storage.StorageChange>,
    areaName: string,
  ): void => {
    if ((areaName === 'sync' || areaName === 'local') && changes[SECTIONS_KEY]) {
      const raw = (changes[SECTIONS_KEY].newValue as Partial<LabelSectionState> | undefined) ?? {};
      callback({
        bundledLabels: raw.bundledLabels ?? {},
        unbundledCategories: raw.unbundledCategories ?? {},
        bundledCollapsed: raw.bundledCollapsed === true,
        unbundledCollapsed: raw.unbundledCollapsed === true,
      });
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
