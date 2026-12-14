import type { ReminderTreatment, ViewId } from '../shared/types';

export interface ParsedRoute {
  viewId: ViewId;
  title: string;
  headerHref: string;
  isInboxList: boolean;
  isPinned: boolean;
  isSweepable: boolean;
  labelName?: string;
}

export const PINNED_QUERIES: Record<ReminderTreatment, string> = {
  none: 'in:inbox is:starred',
  all: 'in:inbox (is:starred OR (from:me to:me))',
  'containing-word': 'in:inbox (is:starred OR (from:me to:me subject:reminder))',
};

export const DONE_HASH = '#search/-in%3Ainbox+-in%3Asnoozed+-in%3Adraft+-in%3Aspam+-in%3Atrash';
export const FINANCE_HASH = '#search/category%3Afinance';
export const TRAVEL_HASH = '#category/travel';
export const REMINDERS_HASH = '#search/from%3Ame+to%3Ame+subject%3Areminder';

const VIEW_TITLES: Record<ViewId, string> = {
  inbox: 'Inbox',
  pinned: 'Pinned',
  snoozed: 'Snoozed',
  done: 'Done',
  drafts: 'Drafts',
  sent: 'Sent',
  starred: 'Starred',
  important: 'Important',
  scheduled: 'Scheduled',
  all: 'All Mail',
  spam: 'Spam',
  trash: 'Trash',
  travel: 'Travel',
  purchases: 'Purchases',
  finance: 'Finance',
  social: 'Social',
  updates: 'Updates',
  forums: 'Forums',
  promotions: 'Promotions',
  label: 'Label',
  search: 'Search',
  settings: 'Settings',
};

export function toSearchHash(query: string): string {
  return '#search/' + encodeURIComponent(query).replace(/%20/g, '+');
}

export function getViewHash(rawHash = window.location.hash): string {
  return (rawHash || '#inbox').split('?')[0];
}

const THREAD_ID_SEGMENT_RE = /^(?:[0-9a-f]{16}|[A-Za-z0-9_-]{24,})$/i;

/**
 * Builds a thread URL hash that preserves the user's current list view
 * (e.g. #search/foo/<id>, #label/CRCA/<id>, #snoozed/<id>, #inbox/<id>),
 * stripping any already-open thread ID (crucial in Gmail's Reading Pane) or page suffix.
 */
export function buildThreadHash(legacyId: string, rawHash = window.location.hash): string {
  const parts = getViewHash(rawHash).replace(/\/+$/, '').split('/');
  while (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (/^p\d+$/.test(last) || THREAD_ID_SEGMENT_RE.test(last)) {
      parts.pop();
    } else {
      break;
    }
  }
  const clean = parts.join('/');
  if (!clean || clean === '#' || clean.startsWith('#settings')) {
    return `#inbox/${legacyId}`;
  }
  return `${clean}/${legacyId}`;
}

export function getPinnedHash(treatment: ReminderTreatment): string {
  return toSearchHash(PINNED_QUERIES[treatment] ?? PINNED_QUERIES['containing-word']);
}

export function decodeHashSegment(segment: string): string {
  try {
    return decodeURIComponent(segment.replace(/\+/g, ' '));
  } catch {
    return segment;
  }
}

export function isPinnedHash(hash: string): boolean {
  const clean = getViewHash(hash);
  const pinnedHashes = Object.values(PINNED_QUERIES).map(toSearchHash);
  if (pinnedHashes.includes(clean)) return true;

  // Also match decoded form in case Gmail re-encodes characters
  const decoded = decodeHashSegment(clean);
  return Object.values(PINNED_QUERIES).some((q) => decoded === `#search/${q}`);
}

export function isDoneHash(hash: string): boolean {
  const clean = getViewHash(hash);
  if (clean === '#archive' || clean === DONE_HASH) return true;
  const decoded = decodeHashSegment(clean);
  return decoded === '#search/-in:inbox -in:snoozed -in:draft -in:spam -in:trash';
}

export function isInboxListHash(hash: string): boolean {
  const clean = getViewHash(hash);
  return /^#(inbox|category\/\w+)(\/p\d+)?$/.test(clean);
}

export function isBundleSearchHash(hash: string): boolean {
  const clean = getViewHash(hash);
  return /^#search\/in%3Ainbox\+(label%3A|category%3A|%7Bcategory%3A)/.test(clean);
}

export function parseLabelFromHash(hash: string, knownLabels: ReadonlySet<string>): string {
  const parts = getViewHash(hash)
    .slice('#label/'.length)
    .split('/')
    .filter(Boolean);

  for (let len = parts.length; len > 0; len--) {
    const candidate = decodeHashSegment(parts.slice(0, len).join('/'));
    if (knownLabels.has(candidate)) return candidate;
  }

  const isPageOrMessageId = (part: string): boolean =>
    /^p\d+$/.test(part) || /^[A-Za-z0-9_-]{16,}$/.test(part);

  while (parts.length > 1 && isPageOrMessageId(parts[parts.length - 1])) {
    parts.pop();
  }
  return decodeHashSegment(parts.join('/'));
}

export function parseGmailRoute(
  rawHash: string,
  knownLabels: ReadonlySet<string> = new Set(),
): ParsedRoute {
  const hash = getViewHash(rawHash);
  const decoded = decodeHashSegment(hash);

  if (isPinnedHash(hash)) {
    return {
      viewId: 'pinned',
      title: VIEW_TITLES.pinned,
      headerHref: '#inbox',
      isInboxList: false,
      isPinned: true,
      isSweepable: true,
    };
  }

  if (isDoneHash(hash)) {
    return {
      viewId: 'done',
      title: VIEW_TITLES.done,
      headerHref: DONE_HASH,
      isInboxList: false,
      isPinned: false,
      isSweepable: false,
    };
  }

  if (isBundleSearchHash(hash)) {
    return {
      viewId: 'inbox',
      title: VIEW_TITLES.inbox,
      headerHref: '#inbox',
      isInboxList: false,
      isPinned: false,
      isSweepable: true,
    };
  }

  if (hash.startsWith('#category/')) {
    const cat = hash.slice('#category/'.length).split('/')[0].toLowerCase();
    const categoryViews: Record<string, ViewId> = {
      social: 'social',
      updates: 'updates',
      forums: 'forums',
      promotions: 'promotions',
      purchases: 'purchases',
      travel: 'travel',
    };
    const viewId = categoryViews[cat] ?? 'inbox';
    return {
      viewId,
      title: VIEW_TITLES[viewId],
      headerHref: `#category/${cat}`,
      isInboxList: isInboxListHash(hash),
      isPinned: false,
      isSweepable: isInboxListHash(hash),
    };
  }

  if (/^#search\/category:finance(\/|$)/i.test(decoded)) {
    return {
      viewId: 'finance',
      title: VIEW_TITLES.finance,
      headerHref: FINANCE_HASH,
      isInboxList: false,
      isPinned: false,
      isSweepable: false,
    };
  }

  if (/^#search\/\{category:travel [^}]*\}(\/|$)/i.test(decoded)) {
    return {
      viewId: 'travel',
      title: VIEW_TITLES.travel,
      headerHref: TRAVEL_HASH,
      isInboxList: false,
      isPinned: false,
      isSweepable: false,
    };
  }

  if (hash.startsWith('#label/')) {
    const fullLabel = parseLabelFromHash(hash, knownLabels);
    const leaf = fullLabel.split('/').pop()?.trim() || fullLabel || 'Label';
    return {
      viewId: 'label',
      title: leaf,
      headerHref: hash,
      isInboxList: false,
      isPinned: false,
      isSweepable: false,
      labelName: fullLabel,
    };
  }

  const root = hash.replace(/^#/, '').split('/')[0].toLowerCase();
  const rootMap: Record<string, ViewId> = {
    '': 'inbox',
    inbox: 'inbox',
    snoozed: 'snoozed',
    drafts: 'drafts',
    sent: 'sent',
    starred: 'starred',
    imp: 'important',
    scheduled: 'scheduled',
    all: 'all',
    spam: 'spam',
    trash: 'trash',
    settings: 'settings',
  };

  const viewId = rootMap[root] ?? 'search';
  return {
    viewId,
    title: VIEW_TITLES[viewId],
    headerHref: root ? `#${root}` : '#inbox',
    isInboxList: viewId === 'inbox' && isInboxListHash(hash),
    isPinned: false,
    isSweepable: viewId === 'inbox' && isInboxListHash(hash),
  };
}
