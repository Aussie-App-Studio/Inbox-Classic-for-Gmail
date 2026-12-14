import {
  DEFAULT_SECTION_STATE,
  loadSectionState,
  onSectionStateChanged,
  saveSectionState,
} from '../shared/storage';
import type { ExtensionOptions, LabelSectionState } from '../shared/types';
import { getMyEmailAddress } from './dom';

export const CATEGORY_ORDER = [
  'Travel',
  'Purchases',
  'Finance',
  'Social',
  'Updates',
  'Forums',
  'Promotions',
] as const;

export type CategoryName = (typeof CATEGORY_ORDER)[number];

const SMART_CATEGORY_OPTIONS: Partial<Record<CategoryName, keyof ExtensionOptions>> = {
  Travel: 'bundleTravel',
  Purchases: 'bundlePurchases',
  Finance: 'bundleFinance',
};

let sectionState: LabelSectionState = { ...DEFAULT_SECTION_STATE };
let sectionInitialized = false;

export function getSectionAccount(): string {
  return getMyEmailAddress().toLowerCase() || 'default';
}

export async function initLabelSections(onChange: () => void): Promise<void> {
  if (sectionInitialized) return;
  sectionInitialized = true;
  sectionState = await loadSectionState();
  onSectionStateChanged((next) => {
    sectionState = next;
    onChange();
  });
}

export function getSectionState(): LabelSectionState {
  return sectionState;
}

export function isCategoryName(name: string): name is CategoryName {
  return (CATEGORY_ORDER as readonly string[]).includes(name);
}

export function hasUnbundledParent(label: string): boolean {
  return label === 'Unbundled' || label.startsWith('Unbundled/');
}

export function isCategoryBundled(name: CategoryName, options: ExtensionOptions): boolean {
  const account = getSectionAccount();
  const unbundled = sectionState.unbundledCategories[account] ?? [];
  if (unbundled.includes(name)) return false;

  const optKey = SMART_CATEGORY_OPTIONS[name];
  if (optKey && !options[optKey]) return false;
  return true;
}

export function isLabelBundled(label: string, options: ExtensionOptions): boolean {
  if (!label) return false;
  if (isCategoryName(label)) return isCategoryBundled(label, options);
  if (hasUnbundledParent(label)) return false;

  const account = getSectionAccount();
  const bundled = new Set(sectionState.bundledLabels[account] ?? []);
  // Nested labels inherit their parent's bundled state
  const parts = label.split('/');
  for (let i = 1; i <= parts.length; i++) {
    if (bundled.has(parts.slice(0, i).join('/'))) return true;
  }
  return false;
}

export async function setLabelBundled(name: string, bundled: boolean): Promise<void> {
  const account = getSectionAccount();
  if (isCategoryName(name)) {
    const current = new Set(sectionState.unbundledCategories[account] ?? []);
    if (bundled) current.delete(name);
    else current.add(name);
    sectionState = {
      ...sectionState,
      unbundledCategories: {
        ...sectionState.unbundledCategories,
        [account]: Array.from(current).sort(),
      },
    };
  } else {
    const current = new Set(sectionState.bundledLabels[account] ?? []);
    if (bundled) current.add(name);
    else current.delete(name);
    sectionState = {
      ...sectionState,
      bundledLabels: {
        ...sectionState.bundledLabels,
        [account]: Array.from(current).sort(),
      },
    };
  }
  await saveSectionState(sectionState);
}

export async function setSectionCollapsed(
  section: 'bundled' | 'unbundled',
  collapsed: boolean,
): Promise<void> {
  sectionState = {
    ...sectionState,
    ...(section === 'bundled'
      ? { bundledCollapsed: collapsed }
      : { unbundledCollapsed: collapsed }),
  };
  await saveSectionState(sectionState);
}
