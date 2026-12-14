import type { ExtensionOptions } from '../shared/types';
import { createEl } from './dom';
import {
  createDoneIcon,
  createFinanceIcon,
  createPromotionsIcon,
  createPurchasesIcon,
  createReminderSidebarIcon,
  createSavedIcon,
  createSnoozedIcon,
  createSomedayIcon,
  createTravelIcon,
  createUpdatesIcon,
} from './icons';
import {
  getSectionState,
  hasUnbundledParent,
  isCategoryName,
  isLabelBundled,
  setLabelBundled,
  setSectionCollapsed,
} from './label-sections';
import { DONE_HASH, FINANCE_HASH, getViewHash, parseGmailRoute, REMINDERS_HASH, TRAVEL_HASH } from './routing';
import { queryFirst, SELECTORS } from './selectors';
import {
  getSavedLinks,
  getSomedayItems,
  openSavedDrawer,
  openSomedayDrawer,
} from './someday-and-saved';

interface CustomNavSpec {
  id:
    | 'snoozed'
    | 'done'
    | 'travel'
    | 'finance'
    | 'reminders'
    | 'purchases'
    | 'updates'
    | 'promotions'
    | 'someday'
    | 'saved';
  label: string;
  hash: string;
  createIcon: () => SVGSVGElement;
  order: number;
  onClick?: () => void;
}

const PRIMARY_EXTRA_ITEMS: CustomNavSpec[] = [
  {
    id: 'snoozed',
    label: 'Snoozed',
    hash: '#snoozed',
    createIcon: () => createSnoozedIcon(22),
    order: 2,
  },
  {
    id: 'done',
    label: 'Done',
    hash: DONE_HASH,
    createIcon: () => createDoneIcon(22),
    order: 3,
  },
  {
    id: 'someday',
    label: 'Someday',
    hash: '#someday',
    createIcon: () => createSomedayIcon(22),
    order: 19,
    onClick: openSomedayDrawer,
  },
  {
    id: 'reminders',
    label: 'Reminders',
    hash: REMINDERS_HASH,
    createIcon: () => createReminderSidebarIcon(22),
    order: 22,
  },
  {
    id: 'saved',
    label: 'Saved',
    hash: '#saved',
    createIcon: () => createSavedIcon(22),
    order: 23,
    onClick: openSavedDrawer,
  },
];

const CATEGORY_EXTRA_ITEMS: CustomNavSpec[] = [
  {
    id: 'travel',
    label: 'Travel',
    hash: TRAVEL_HASH,
    createIcon: () => createTravelIcon(22),
    order: 10,
  },
  {
    id: 'finance',
    label: 'Finance',
    hash: FINANCE_HASH,
    createIcon: () => createFinanceIcon(22),
    order: 12,
  },
];

const BUNDLED_CATEGORY_ITEMS: CustomNavSpec[] = [
  {
    id: 'travel',
    label: 'Travel',
    hash: TRAVEL_HASH,
    createIcon: () => createTravelIcon(22),
    order: 4,
  },
  {
    id: 'purchases',
    label: 'Purchases',
    hash: '#category/purchases',
    createIcon: () => createPurchasesIcon(22),
    order: 5,
  },
  {
    id: 'finance',
    label: 'Finance',
    hash: FINANCE_HASH,
    createIcon: () => createFinanceIcon(22),
    order: 6,
  },
  {
    id: 'updates',
    label: 'Updates',
    hash: '#category/updates',
    createIcon: () => createUpdatesIcon(22),
    order: 7,
  },
  {
    id: 'promotions',
    label: 'Promotions',
    hash: '#category/promotions',
    createIcon: () => createPromotionsIcon(22),
    order: 8,
  },
];

const AHS_NAV_MAP: Array<[string, string, number]> = [
  ['.aHS-bnt', 'inbox', 1],
  ['.aHS-bu1', 'snoozed', 2],
  ['.aHS-bnq', 'drafts', 20],
  ['.aHS-bnu', 'sent', 21],
  ['.aHS-nd', 'scheduled', 22],
  ['.aHS-bnw', 'starred', 23],
  ['.aHS-bns', 'important', 24],
  ['.aHS-aHO', 'all', 25],
  ['.aHS-bnv', 'spam', 26],
  ['.aHS-bnx', 'trash', 27],
  ['.aHS-aHP', 'chats', 28],
];

const HASH_NAV_MAP: Array<[RegExp, string, number]> = [
  [/^#inbox/i, 'inbox', 1],
  [/^#snoozed/i, 'snoozed', 2],
  [/^#category\/purchases/i, 'purchases', 11],
  [/^#category\/social/i, 'social', 13],
  [/^#category\/updates/i, 'updates', 14],
  [/^#category\/forums/i, 'forums', 15],
  [/^#category\/promotions/i, 'promotions', 16],
  [/^#drafts/i, 'drafts', 20],
  [/^#sent/i, 'sent', 21],
  [/^#scheduled/i, 'scheduled', 22],
  [/^#starred/i, 'starred', 23],
  [/^#imp/i, 'important', 24],
  [/^#all/i, 'all', 25],
  [/^#spam/i, 'spam', 26],
  [/^#trash/i, 'trash', 27],
];

const TOOLTIP_NAV_MAP: Record<string, [string, number]> = {
  Inbox: ['inbox', 1],
  Snoozed: ['snoozed', 2],
  Purchases: ['purchases', 11],
  Purchased: ['purchases', 11],
  Social: ['social', 13],
  Updates: ['updates', 14],
  Forums: ['forums', 15],
  Promotions: ['promotions', 16],
  Drafts: ['drafts', 20],
  Sent: ['sent', 21],
  Scheduled: ['scheduled', 22],
  Starred: ['starred', 23],
  Important: ['important', 24],
  'All Mail': ['all', 25],
  Spam: ['spam', 26],
  Trash: ['trash', 27],
  'AI Inbox': ['ai-inbox', 29],
};

function buildNavRow(spec: CustomNavSpec): HTMLElement {
  const iconWrap = createEl('span', `ic-nav-icon ic-nav-icon-${spec.id}`, {}, [spec.createIcon()]);
  const labelSpan = createEl('span', 'ic-nav-label', {}, [spec.label]);
  const link = createEl(
    'a',
    'ic-nav-link',
    {
      href: spec.hash,
      'aria-label': spec.label,
    },
    [iconWrap, labelSpan],
  );

  link.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (spec.onClick) {
      spec.onClick();
    } else {
      window.location.hash = spec.hash;
    }
  });

  return createEl(
    'div',
    `aim ic-nav-row ic-nav-${spec.id}`,
    {
      'data-ic-owned': 'true',
      'data-ic-nav': spec.id,
      style: `order: ${spec.order};`,
    },
    [link],
  );
}

function resolveNavSpec(row: HTMLElement): [string, number] | null {
  for (const [selector, id, order] of AHS_NAV_MAP) {
    if (row.querySelector(selector)) return [id, order];
  }

  const link = row.querySelector<HTMLAnchorElement>('a[href*="#"]');
  const href = link?.getAttribute('href') ?? '';
  const hash = href.includes('#') ? href.slice(href.indexOf('#')) : '';
  for (const [re, id, order] of HASH_NAV_MAP) {
    if (re.test(hash)) return [id, order];
  }

  const tooltip =
    row.querySelector<HTMLElement>('[data-tooltip]')?.getAttribute('data-tooltip') ??
    row.getAttribute('data-tooltip') ??
    '';
  if (tooltip && TOOLTIP_NAV_MAP[tooltip]) {
    return TOOLTIP_NAV_MAP[tooltip];
  }

  return null;
}

/**
 * Tags each native Gmail sidebar icon wrapper (.qj or SVG parent inside .TN)
 * with data-ic-icon="<navId>" so CSS can paint theme-independent mask icons.
 */
export function normalizeSidebarIcons(root: ParentNode = document): void {
  const rows = root.querySelectorAll<HTMLElement>('.wT .aim:not([data-ic-owned="true"])');
  for (const row of rows) {
    const navId = row.dataset.icGmailNav;
    if (!navId) continue;

    const tn = row.querySelector<HTMLElement>('.TN');
    if (!tn) continue;

    let iconWrap = tn.querySelector<HTMLElement>('.qj');
    if (!iconWrap) {
      const svgParent = Array.from(tn.children).find(
        (el): el is HTMLElement =>
          el instanceof HTMLElement && el.firstElementChild?.tagName.toLowerCase() === 'svg',
      );
      if (svgParent) {
        svgParent.classList.add('qj');
        iconWrap = svgParent;
      }
    }

    if (iconWrap && iconWrap.dataset.icIcon !== navId) {
      iconWrap.dataset.icIcon = navId;
    }
  }
}

function tagGmailNavRows(container: HTMLElement): void {
  const rows = container.querySelectorAll<HTMLElement>('.aim:not([data-ic-owned="true"])');
  for (const row of rows) {
    const spec = resolveNavSpec(row);
    if (!spec) continue;
    const [navId, order] = spec;
    if (row.dataset.icGmailNav !== navId) {
      row.dataset.icGmailNav = navId;
    }
    if (row.style.order !== String(order)) {
      row.style.order = String(order);
    }
  }
}

function extractLabelNameFromRow(row: HTMLElement): string {
  const link = row.querySelector<HTMLAnchorElement>('a[href*="#label/"]');
  if (link) {
    const href = link.getAttribute('href') ?? '';
    const idx = href.indexOf('#label/');
    if (idx !== -1) {
      try {
        return decodeURIComponent(href.slice(idx + '#label/'.length).replace(/\+/g, ' '));
      } catch {
        // Fallback to tooltip
      }
    }
  }
  return (
    row.querySelector<HTMLElement>('.TO[data-tooltip]')?.getAttribute('data-tooltip') ??
    row.querySelector<HTMLElement>('.nU')?.textContent?.trim() ??
    ''
  );
}

function createSectionHeader(
  section: 'bundled' | 'unbundled',
  title: string,
  collapsed: boolean,
  onToggle: () => void,
  onDropLabel: (labelName: string) => void,
): HTMLElement {
  const chevron = createEl('span', 'ic-section-chevron', {}, ['▾']);
  const left = createEl('span', 'ic-section-header-left', {}, [chevron, title]);
  const header = createEl(
    'div',
    'ic-section-header',
    {
      role: 'button',
      tabindex: '0',
      'aria-expanded': String(!collapsed),
      'data-ic-owned': 'true',
      'data-ic-section-header': section,
      style: section === 'bundled' ? 'order: 1;' : 'order: 50;',
    },
    [left],
  );

  const flip = (e: Event): void => {
    e.preventDefault();
    e.stopPropagation();
    void setSectionCollapsed(section, !collapsed).then(onToggle);
  };

  header.addEventListener('click', flip);
  header.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') flip(e);
  });

  header.addEventListener('dragover', (e) => {
    e.preventDefault();
    header.classList.add('ic-section-dropzone');
  });
  header.addEventListener('dragleave', () => {
    header.classList.remove('ic-section-dropzone');
  });
  header.addEventListener('drop', (e) => {
    e.preventDefault();
    header.classList.remove('ic-section-dropzone');
    const labelName = e.dataTransfer?.getData('text/plain');
    if (labelName) onDropLabel(labelName);
  });

  return header;
}

function syncLabelSectionsInSidebar(
  options: ExtensionOptions,
  onSectionsChange: () => void,
): void {
  const labelList = document.querySelector<HTMLElement>('.wT .zw > .TK');
  if (!labelList) return;

  if (!options.emailBundling) {
    labelList.querySelectorAll('.ic-section-header, .ic-label-toggle-btn, .ic-bundled-cat-row').forEach((el) => el.remove());
    labelList.querySelectorAll<HTMLElement>('.aim').forEach((row) => {
      row.classList.remove('ic-section-hidden');
      row.style.order = '';
    });
    return;
  }

  labelList.classList.add('ic-sidebar-list');
  const state = getSectionState();

  // Ensure Bundled / Unbundled headers exist
  let bundledHeader = labelList.querySelector<HTMLElement>('[data-ic-section-header="bundled"]');
  if (!bundledHeader) {
    bundledHeader = createSectionHeader(
      'bundled',
      'Bundled in the inbox',
      state.bundledCollapsed,
      onSectionsChange,
      (name) => void setLabelBundled(name, true).then(onSectionsChange),
    );
    labelList.appendChild(bundledHeader);
  } else {
    bundledHeader.setAttribute('aria-expanded', String(!state.bundledCollapsed));
  }

  let unbundledHeader = labelList.querySelector<HTMLElement>('[data-ic-section-header="unbundled"]');
  if (!unbundledHeader) {
    unbundledHeader = createSectionHeader(
      'unbundled',
      'Unbundled',
      state.unbundledCollapsed,
      onSectionsChange,
      (name) => void setLabelBundled(name, false).then(onSectionsChange),
    );
    labelList.appendChild(unbundledHeader);
  } else {
    unbundledHeader.setAttribute('aria-expanded', String(!state.unbundledCollapsed));
  }

  let bundledCount = 0;
  const labelRows = labelList.querySelectorAll<HTMLElement>('.aim:not([data-ic-owned="true"])');
  for (const row of labelRows) {
    const labelName = extractLabelNameFromRow(row);
    if (!labelName || isCategoryName(labelName)) continue;

    const bundled = isLabelBundled(labelName, options);
    if (bundled) bundledCount++;
    const section = bundled ? 'bundled' : 'unbundled';
    row.dataset.icSection = section;
    row.style.order = bundled ? '10' : '60';
    row.classList.toggle(
      'ic-section-hidden',
      (bundled && state.bundledCollapsed) || (!bundled && state.unbundledCollapsed),
    );

    // Draggable top-level labels (skip nested & Unbundled/*)
    const canToggle = !labelName.includes('/') && !hasUnbundledParent(labelName);
    if (canToggle) {
      row.draggable = true;
      if (!row.dataset.icDragBound) {
        row.dataset.icDragBound = 'true';
        row.addEventListener('dragstart', (e) => {
          e.dataTransfer?.setData('text/plain', labelName);
        });
      }

      const toEl = row.querySelector<HTMLElement>('.TO');
      if (toEl) {
        let btn = toEl.querySelector<HTMLButtonElement>('.ic-label-toggle-btn');
        if (!btn) {
          btn = createEl('button', 'ic-label-toggle-btn', {
            type: 'button',
            'data-ic-owned': 'true',
          });
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const currentlyBundled = row.dataset.icSection === 'bundled';
            void setLabelBundled(labelName, !currentlyBundled).then(onSectionsChange);
          });
          toEl.appendChild(btn);
        }
        btn.textContent = bundled ? '↓' : '↑';
        btn.title = bundled ? 'Move to Unbundled' : 'Move to Bundled in the inbox';
        btn.setAttribute('aria-label', btn.title);
      }
    }
  }

  // Inject classic bundled category rows inside "Bundled in the inbox"
  for (const spec of BUNDLED_CATEGORY_ITEMS) {
    let catRow = labelList.querySelector<HTMLElement>(`.ic-bundled-cat-row[data-ic-nav="${spec.id}"]`);
    if (!catRow) {
      catRow = buildNavRow(spec);
      catRow.classList.add('ic-bundled-cat-row');
      labelList.appendChild(catRow);
    }
    catRow.classList.toggle('ic-section-hidden', state.bundledCollapsed);
  }

  // Remove empty-state hint when categories or bundled labels exist in "Bundled in the inbox"
  labelList.querySelector<HTMLElement>('.ic-section-empty-hint')?.remove();
}

export function syncSidebar(
  options?: ExtensionOptions,
  onSectionsChange: () => void = () => {},
): void {
  const listContainer = queryFirst(SELECTORS.sidebarPrimaryList);
  if (!listContainer) return;

  const wtRoot = listContainer.closest<HTMLElement>('.wT') ?? listContainer;
  for (const listEl of wtRoot.querySelectorAll<HTMLElement>('.byl, .byl .TK')) {
    if (!listEl.classList.contains('ic-sidebar-list')) {
      listEl.classList.add('ic-sidebar-list');
    }
  }

  const tkList =
    wtRoot.querySelector<HTMLElement>('.aHS-bnt')?.closest<HTMLElement>('.TK') ??
    listContainer.querySelector<HTMLElement>(':scope > .TK') ??
    listContainer;

  tagGmailNavRows(wtRoot);

  const primarySpecs = options?.emailBundling
    ? PRIMARY_EXTRA_ITEMS
    : [...PRIMARY_EXTRA_ITEMS, ...CATEGORY_EXTRA_ITEMS];

  if (options?.emailBundling) {
    for (const spec of CATEGORY_EXTRA_ITEMS) {
      tkList.querySelector(`.ic-nav-row[data-ic-nav="${spec.id}"]`)?.remove();
    }
  }

  for (const spec of primarySpecs) {
    if (!tkList.querySelector(`[data-ic-nav="${spec.id}"]`)) {
      tkList.appendChild(buildNavRow(spec));
    }
  }

  normalizeSidebarIcons(document);

  if (options) {
    syncLabelSectionsInSidebar(options, onSectionsChange);
  }

  // Sync live count pills on Someday & Saved sidebar rows
  const syncBadge = (navId: string, count: number): void => {
    const link = wtRoot.querySelector<HTMLElement>(`.ic-nav-row[data-ic-nav="${navId}"] .ic-nav-link`);
    if (!link) return;
    let badge = link.querySelector<HTMLElement>('.ic-nav-badge');
    if (count <= 0) {
      badge?.remove();
      return;
    }
    if (!badge) {
      badge = createEl('span', 'ic-nav-badge', { 'aria-label': `${count} items` });
      link.appendChild(badge);
    }
    const text = count > 99 ? '99+' : String(count);
    if (badge.textContent !== text) {
      badge.textContent = text;
    }
  };
  syncBadge('someday', getSomedayItems().length);
  syncBadge('saved', getSavedLinks().length);

  // Update active highlight for our custom rows
  const route = parseGmailRoute(getViewHash());
  for (const row of wtRoot.querySelectorAll<HTMLElement>('.ic-nav-row')) {
    const active = row.dataset.icNav === route.viewId;
    row.classList.toggle('ic-nav-active', active);
  }
}
