import type { ExtensionOptions, ReminderTreatment } from '../shared/types';
import { createEl, getMyEmailAddress } from './dom';
import { createDoneIcon, createPinIcon, createReminderIcon } from './icons';
import { buildThreadHash, getViewHash, isInboxListHash, isPinnedHash } from './routing';
import { getVisibleThreadListContainers, queryAllFirst, SELECTORS } from './selectors';
import { getRowLegacyThreadId } from './thread-preview';

export interface LocalReminder {
  id: string;
  text: string;
  pinned: boolean;
  createdAt: number;
  /** Optional epoch ms when this reminder should surface (dormant until dueAt) */
  dueAt?: number;
  /** Optional Gmail legacy thread ID linked to this reminder */
  threadId?: string;
  /** 'followup' for Reply Boomerang reminders, default 'reminder' */
  kind?: 'reminder' | 'followup';
  /** Baseline message count when boomerang was scheduled */
  baselineMessageCount?: number;
}

const LOCAL_REMINDERS_KEY = 'icLocalReminders';
const REMINDER_ATTR = 'data-ic-reminder';
const LOCAL_REMINDER_CLASS = 'ic-local-reminder-row';

let localReminders: LocalReminder[] = [];
let storeInitialized = false;

function getStorageArea(): chrome.storage.StorageArea | null {
  if (typeof chrome === 'undefined' || !chrome.storage) return null;
  return chrome.storage.sync ?? chrome.storage.local ?? null;
}

async function persistLocalReminders(next: LocalReminder[]): Promise<void> {
  localReminders = next;
  const area = getStorageArea();
  if (!area) return;
  try {
    await area.set({ [LOCAL_REMINDERS_KEY]: next });
  } catch {
    await chrome.storage.local.set({ [LOCAL_REMINDERS_KEY]: next }).catch(() => {});
  }
}

export async function initRemindersStore(onChange: () => void): Promise<void> {
  if (storeInitialized) return;
  storeInitialized = true;

  const area = getStorageArea();
  if (area) {
    try {
      const res = await area.get(LOCAL_REMINDERS_KEY);
      if (Array.isArray(res[LOCAL_REMINDERS_KEY])) {
        localReminders = res[LOCAL_REMINDERS_KEY] as LocalReminder[];
      }
    } catch {
      // Ignore storage errors
    }
  }

  if (typeof chrome !== 'undefined' && chrome.storage?.onChanged) {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if ((areaName === 'sync' || areaName === 'local') && changes[LOCAL_REMINDERS_KEY]) {
        const val = changes[LOCAL_REMINDERS_KEY].newValue;
        localReminders = Array.isArray(val) ? (val as LocalReminder[]) : [];
        onChange();
      }
    });
  }
}

export function getLocalReminders(): readonly LocalReminder[] {
  return localReminders;
}

export async function addLocalReminder(text: string): Promise<LocalReminder | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const item: LocalReminder = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: trimmed,
    pinned: false,
    createdAt: Date.now(),
  };
  await persistLocalReminders([item, ...localReminders]);
  return item;
}

export async function addTimedReminder(
  text: string,
  dueAt: number,
  threadId?: string,
): Promise<LocalReminder | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const item: LocalReminder = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: trimmed,
    pinned: false,
    createdAt: Date.now(),
    dueAt,
    ...(threadId ? { threadId } : {}),
    kind: 'reminder',
  };
  await persistLocalReminders([item, ...localReminders]);
  return item;
}

export async function addFollowUpReminder(params: {
  threadId: string;
  subject: string;
  recipient: string;
  days: number;
  baselineMessageCount?: number;
}): Promise<LocalReminder | null> {
  const days = Math.max(1, Math.round(params.days));
  const cleanRecipient = params.recipient.trim() || 'recipient';
  const cleanSubject = params.subject.trim() || '(No subject)';
  const text = `Follow up with ${cleanRecipient}: ${cleanSubject}`;
  const dueAt = Date.now() + days * 24 * 60 * 60 * 1000;
  // Replace any existing boomerang for the same thread so duplicates don't pile up
  const filtered = localReminders.filter(
    (r) => !(r.kind === 'followup' && r.threadId === params.threadId),
  );
  const item: LocalReminder = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    pinned: false,
    createdAt: Date.now(),
    dueAt,
    threadId: params.threadId,
    kind: 'followup',
    baselineMessageCount: params.baselineMessageCount,
  };
  await persistLocalReminders([item, ...filtered]);
  return item;
}

export function getDueReminders(now = Date.now()): LocalReminder[] {
  return localReminders.filter((r) => !r.dueAt || r.dueAt <= now);
}

export async function togglePinLocalReminder(id: string): Promise<void> {
  const next = localReminders.map((r) => (r.id === id ? { ...r, pinned: !r.pinned } : r));
  await persistLocalReminders(next);
}

export async function completeLocalReminder(id: string): Promise<void> {
  const next = localReminders.filter((r) => r.id !== id);
  await persistLocalReminders(next);
}

export function isReminderRow(
  row: Element,
  myEmailAddress: string,
  treatment: ReminderTreatment,
): boolean {
  if (treatment === 'none') return false;
  if (!myEmailAddress) return false;

  const normalizedMe = myEmailAddress.toLowerCase();
  const participants = queryAllFirst(SELECTORS.rowParticipants, row);
  if (participants.length === 0) return false;

  const allMe = participants.every(
    (p) => (p.getAttribute('email') ?? '').toLowerCase() === normalizedMe,
  );
  if (!allMe) return false;

  if (treatment === 'all') return true;

  const subject = row.querySelector<HTMLElement>('.y6')?.textContent ?? '';
  return /\breminder\b/i.test(subject);
}

function applySelfEmailReminderStyle(row: HTMLElement): void {
  row.setAttribute(REMINDER_ATTR, 'true');

  const avatarCell = row.querySelector<HTMLElement>('.oZ-x3');
  if (avatarCell && !avatarCell.querySelector('.ic-reminder-avatar')) {
    avatarCell.querySelector('.ic-avatar')?.remove();
    const icon = createEl('div', 'ic-avatar ic-reminder-avatar', { 'data-ic-owned': 'true' }, [
      createReminderIcon(18),
    ]);
    avatarCell.appendChild(icon);
  }

  const subjectCell = row.querySelector<HTMLElement>('.y6');
  if (subjectCell && !subjectCell.querySelector('.ic-reminder-badge')) {
    const badge = createEl('span', 'ic-reminder-badge', { 'data-ic-owned': 'true' }, [
      'Reminder',
    ]);
    subjectCell.prepend(badge);
  }
}

function createLocalReminderRow(
  item: LocalReminder,
  onMutate: () => void,
): HTMLTableRowElement {
  const avatar = createEl('div', 'ic-avatar ic-reminder-avatar', {}, [createReminderIcon(18)]);
  const badgeText = item.kind === 'followup' ? 'Follow-up' : 'Reminder';
  const badge = createEl(
    'span',
    `ic-reminder-badge${item.kind === 'followup' ? ' ic-followup-badge' : ''}`,
    {},
    [badgeText],
  );
  const textEl = createEl('span', 'ic-local-reminder-text', {}, [item.text]);

  const pinBtn = createEl(
    'button',
    `ic-local-reminder-btn ic-local-reminder-pin${item.pinned ? ' is-pinned' : ''}`,
    {
      type: 'button',
      title: item.pinned ? 'Unpin reminder' : 'Pin reminder',
      'aria-label': item.pinned ? 'Unpin reminder' : 'Pin reminder',
    },
    [createPinIcon(16)],
  );
  pinBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void togglePinLocalReminder(item.id).then(onMutate);
  });

  const doneBtn = createEl(
    'button',
    'ic-local-reminder-btn ic-local-reminder-done',
    {
      type: 'button',
      title: 'Complete & remove reminder',
      'aria-label': 'Mark reminder done',
    },
    [createDoneIcon(18)],
  );
  doneBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    void completeLocalReminder(item.id).then(onMutate);
  });

  const inner = createEl('div', 'ic-local-reminder-inner', {}, [
    avatar,
    badge,
    textEl,
    createEl('div', 'ic-local-reminder-actions', {}, [pinBtn, doneBtn]),
  ]);

  const td = createEl('td', '', { colspan: '99' }, [inner]);
  const tr = createEl(
    'tr',
    LOCAL_REMINDER_CLASS,
    {
      'data-ic-owned': 'true',
      'data-ic-reminder-id': item.id,
    },
    [td],
  );
  for (const type of ['mousedown', 'mouseup'] as const) {
    tr.addEventListener(type, (e) => e.stopPropagation());
  }
  if (item.threadId) {
    tr.style.cursor = 'pointer';
    tr.title = 'Click to open linked conversation';
    tr.addEventListener('click', (e) => {
      if ((e.target as Element | null)?.closest('button')) return;
      e.preventDefault();
      e.stopPropagation();
      window.location.hash = buildThreadHash(item.threadId!);
    });
  }
  return tr;
}

function getRowMessageCount(row: Element): number {
  const numText = row.querySelector<HTMLElement>('.bx0')?.textContent?.trim();
  if (!numText) return 1;
  const parsed = Number(numText.replace(/[^\d]/g, ''));
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

export function syncReminders(options: ExtensionOptions, onMutate: () => void): void {
  // 1. Style self-email reminders non-destructively & auto-clear replied boomerangs
  const myEmail = getMyEmailAddress();
  const containers = getVisibleThreadListContainers();
  const followUpIdsToClear: string[] = [];
  const activeFollowUps = localReminders.filter((r) => r.kind === 'followup' && r.threadId);

  for (const tbody of containers) {
    for (const row of tbody.querySelectorAll<HTMLElement>(':scope > tr.zA')) {
      if (isReminderRow(row, myEmail, options.reminderTreatment)) {
        applySelfEmailReminderStyle(row);
      }

      if (activeFollowUps.length > 0) {
        const legacyId = getRowLegacyThreadId(row);
        if (legacyId) {
          const match = activeFollowUps.find((r) => r.threadId === legacyId);
          if (match) {
            const isUnread = row.classList.contains('zE');
            const msgCount = getRowMessageCount(row);
            const hasMoreMessages =
              typeof match.baselineMessageCount === 'number' &&
              msgCount > match.baselineMessageCount + 1;
            if (isUnread || hasMoreMessages) {
              followUpIdsToClear.push(match.id);
            }
          }
        }
      }
    }
  }

  if (followUpIdsToClear.length > 0) {
    const clearSet = new Set(followUpIdsToClear);
    void persistLocalReminders(localReminders.filter((r) => !clearSet.has(r.id)));
  }

  // 2. Render due local reminders at the top of Inbox (or Pinned view if pinned)
  for (const existing of document.querySelectorAll(`tr.${LOCAL_REMINDER_CLASS}`)) {
    existing.remove();
  }

  const hash = getViewHash();
  const showAll = isInboxListHash(hash);
  const showPinnedOnly = isPinnedHash(hash);
  if (!showAll && !showPinnedOnly) return;

  const dueItems = getDueReminders();
  const visibleItems = showPinnedOnly
    ? dueItems.filter((r) => r.pinned)
    : dueItems;
  if (visibleItems.length === 0) return;

  const firstTbody = containers[0];
  if (!firstTbody) return;

  const anchor = firstTbody.firstElementChild;
  for (let i = visibleItems.length - 1; i >= 0; i--) {
    const tr = createLocalReminderRow(visibleItems[i], onMutate);
    firstTbody.insertBefore(tr, anchor);
  }
}
