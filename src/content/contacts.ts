import { getMyEmailAddress } from './dom';
import { getViewHash } from './routing';
import { queryAllFirst, SELECTORS } from './selectors';

export interface RecentContact {
  email: string;
  name: string;
  photo?: string;
}

const CONTACTS_KEY = 'icRecentContacts';
const BRIDGE_SOURCE = 'inbox-classic-bridge';
const MAX_RECENT_CONTACTS = 3;
const MAX_SENT_RECIPIENTS = 50;
const RECIPIENT_CHIP_SEL = '[role="option"][data-hovercard-id*="@"]';

let recentContacts: RecentContact[] = [];
let contactsLoaded = false;
let watchersBound = false;
let bridgeBound = false;
let sentSynced = false;

export function getRecentContacts(): readonly RecentContact[] {
  return recentContacts;
}

async function saveRecentContacts(next: RecentContact[]): Promise<void> {
  recentContacts = next;
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  try {
    await chrome.storage.local.set({ [CONTACTS_KEY]: next });
  } catch {
    // Ignore storage error
  }
}

export async function rememberRecentContacts(
  incoming: RecentContact[],
  replace = false,
): Promise<void> {
  const myEmail = getMyEmailAddress().toLowerCase();
  const filtered = incoming.filter((c) => c.email && c.email.toLowerCase() !== myEmail);
  if (filtered.length === 0) return;

  const merged: RecentContact[] = [];
  for (const item of replace ? filtered : [...filtered, ...recentContacts]) {
    const email = item.email.toLowerCase();
    if (merged.some((c) => c.email === email)) continue;
    const known = recentContacts.find((c) => c.email === email);
    merged.push({
      email,
      name: item.name || known?.name || email,
      photo: item.photo || known?.photo || '',
    });
    if (merged.length >= MAX_RECENT_CONTACTS) break;
  }

  if (JSON.stringify(merged) !== JSON.stringify(recentContacts)) {
    await saveRecentContacts(merged);
  }
}

export async function initContactsStore(onChange: () => void): Promise<void> {
  if (contactsLoaded) return;
  contactsLoaded = true;

  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    try {
      const res = await chrome.storage.local.get(CONTACTS_KEY);
      if (Array.isArray(res[CONTACTS_KEY])) {
        recentContacts = (res[CONTACTS_KEY] as RecentContact[]).slice(0, MAX_RECENT_CONTACTS);
      }
    } catch {
      // Ignore
    }

    chrome.storage.onChanged?.addListener((changes, area) => {
      if (area === 'local' && changes[CONTACTS_KEY]) {
        const val = changes[CONTACTS_KEY].newValue;
        recentContacts = Array.isArray(val)
          ? (val as RecentContact[]).slice(0, MAX_RECENT_CONTACTS)
          : [];
        onChange();
      }
    });
  }
}

function findComposeRoot(el: Element): HTMLElement | null {
  for (let node: HTMLElement | null = el as HTMLElement; node && node !== document.body; node = node.parentElement) {
    if (node.querySelector(RECIPIENT_CHIP_SEL)) return node;
  }
  return null;
}

function readComposeRecipients(compose: HTMLElement): RecentContact[] {
  return Array.from(compose.querySelectorAll<HTMLElement>(RECIPIENT_CHIP_SEL)).map((chip) => {
    const imgSrc = chip.querySelector<HTMLImageElement>('img')?.src ?? '';
    return {
      email: chip.getAttribute('data-hovercard-id') ?? '',
      name: chip.getAttribute('data-name') || chip.textContent?.split('\n')[0].trim() || '',
      photo: imgSrc.startsWith('https://') ? imgSrc : '',
    };
  });
}

export function bindSentContactWatcher(onUpdate: () => void): void {
  if (watchersBound) return;
  watchersBound = true;

  const record = (target: Element): void => {
    const compose = findComposeRoot(target);
    if (!compose) return;
    const recipients = readComposeRecipients(compose);
    if (recipients.length > 0) {
      void rememberRecentContacts(recipients).then(onUpdate);
    }
  };

  document.addEventListener(
    'mousedown',
    (e) => {
      const sendBtn = (e.target as Element | null)?.closest('.T-I.aoO');
      if (sendBtn) record(sendBtn);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || target.matches('input, textarea'))) {
        record(target);
      }
    },
    true,
  );
}

export function syncContactsFromSentView(onUpdate: () => void): void {
  if (getViewHash() !== '#sent') {
    sentSynced = false;
    return;
  }
  if (sentSynced) return;

  const rows = Array.from(document.querySelectorAll<HTMLElement>('.oy8Mbf tr.zA')).filter(
    (row) => row.querySelector('.yW')?.firstChild?.nodeType === Node.TEXT_NODE,
  );
  if (rows.length === 0) return;

  sentSynced = true;
  const recipients: RecentContact[] = [];
  for (const row of rows.slice(0, 10)) {
    for (const span of queryAllFirst(SELECTORS.rowParticipants, row)) {
      const email = span.getAttribute('email') ?? '';
      const name = span.getAttribute('name') ?? '';
      if (email) recipients.push({ email, name });
    }
  }
  if (recipients.length > 0) {
    void rememberRecentContacts(recipients, true).then(onUpdate);
  }
}

export function bindSentBridge(onUpdate: () => void): void {
  if (!bridgeBound) {
    bridgeBound = true;
    window.addEventListener('message', (e) => {
      if (e.source !== window || e.data?.source !== BRIDGE_SOURCE) return;
      if (e.data.type !== 'sent' || !Array.isArray(e.data.recipients)) return;

      const recipients: RecentContact[] = (e.data.recipients as unknown[])
        .slice(0, MAX_SENT_RECIPIENTS)
        .filter(
          (r): r is { email: string; name?: unknown } =>
            Boolean(r && typeof r === 'object' && typeof (r as { email?: unknown }).email === 'string' && ((r as { email: string }).email).includes('@')),
        )
        .map((r) => ({
          email: r.email,
          name: typeof r.name === 'string' ? r.name : '',
        }));

      if (recipients.length > 0) {
        void rememberRecentContacts(recipients, true).then(onUpdate);
      }
    });
  }

  window.postMessage({ source: BRIDGE_SOURCE, type: 'wantSent' }, window.location.origin);
}
