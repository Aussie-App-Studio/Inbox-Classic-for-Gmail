import { queryFirst, SELECTORS } from './selectors';

export function createEl<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  attrs: Record<string, string> = {},
  children: Array<Node | string> = [],
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, v);
  }
  if (children.length > 0) el.append(...children);
  return el;
}

/**
 * Clicks a Gmail UI control realistically (mousedown -> mouseup -> click),
 * since Gmail's Closure widgets respond to mousedown/mouseup rather than click alone.
 */
export function simulateClick(el: Element): void {
  for (const type of ['mousedown', 'mouseup', 'click'] as const) {
    el.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
      }),
    );
  }
}

export function getMyEmailAddress(): string {
  const el = queryFirst(SELECTORS.accountButton);
  const label = el?.getAttribute('aria-label') ?? '';
  const parenMatch = label.match(/\(([^()\s]+@[^()\s]+)\)/);
  if (parenMatch) return parenMatch[1];
  const anyEmail = label.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  return anyEmail ? anyEmail[0] : '';
}

export function getMyDisplayName(): string {
  const el = queryFirst(SELECTORS.accountButton);
  const label = el?.getAttribute('aria-label') ?? '';
  const match = label.match(/^Google Account:\s*([^(\n]+)/i);
  return match ? match[1].trim() : '';
}

export interface ParticipantInfo {
  name: string;
  email: string;
}

/**
 * Parses a sender header such as "Alex Rivera <alex@example.org>"
 * or "alex@example.org" into separate display name and email address.
 */
export function parseSenderHeader(raw: string): ParticipantInfo {
  const trimmed = raw.replace(/\s+/g, ' ').trim();
  if (!trimmed) return { name: '', email: '' };

  const angleMatch = trimmed.match(/^(.*?)<([^<>\s]+@[^<>\s]+)>/);
  if (angleMatch) {
    const name = angleMatch[1].replace(/^["']|["']$/g, '').trim();
    const email = angleMatch[2].trim();
    return { name: name || email, email };
  }

  const emailOnly = trimmed.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i);
  if (emailOnly) {
    return { name: trimmed, email: emailOnly[0] };
  }

  return { name: trimmed, email: '' };
}

/**
 * Collects all email addresses belonging to the current user for a given thread row,
 * including Send-mail-as aliases that Gmail labels as "me" on the row.
 */
export function getSelfEmailsForRow(
  row?: Element | null,
  myEmail = getMyEmailAddress(),
): Set<string> {
  const selfEmails = new Set<string>();
  const norm = myEmail.trim().toLowerCase();
  if (norm) selfEmails.add(norm);

  if (row) {
    for (const el of row.querySelectorAll<HTMLElement>('.yP, .zF, span[email]')) {
      const text = el.textContent?.trim() ?? '';
      const email = el.getAttribute('email')?.trim().toLowerCase() ?? '';
      if (email && /^me$/i.test(text)) {
        selfEmails.add(email);
      }
    }
  }
  return selfEmails;
}

function isSelfParticipant(
  name: string,
  email: string,
  selfEmails: ReadonlySet<string>,
  myDisplayNameLower: string,
): boolean {
  if (email && selfEmails.has(email.toLowerCase())) return true;
  if (/^me$/i.test(name.trim())) return true;
  if (myDisplayNameLower && name.trim().toLowerCase() === myDisplayNameLower) return true;
  return false;
}

/**
 * Picks the primary external participant (preferring the latest non-"me" sender)
 * from a Gmail thread list row, falling back to the first participant for self-threads.
 */
export function pickPrimaryParticipant(
  row: Element,
  myEmail = getMyEmailAddress(),
): ParticipantInfo {
  const selfEmails = getSelfEmailsForRow(row, myEmail);
  const myNameLower = getMyDisplayName().toLowerCase();
  const candidates: ParticipantInfo[] = [];

  for (const el of row.querySelectorAll<HTMLElement>('.yP, .zF, span[email]')) {
    const email = el.getAttribute('email')?.trim() ?? '';
    const attrName = el.getAttribute('name')?.trim() ?? '';
    const textName = el.textContent?.trim() ?? '';
    const name = textName || attrName || email;
    if (!name && !email) continue;
    const prev = candidates[candidates.length - 1];
    if (prev && prev.name === name && prev.email === email) continue;
    candidates.push({ name, email });
  }

  for (let i = candidates.length - 1; i >= 0; i--) {
    if (!isSelfParticipant(candidates[i].name, candidates[i].email, selfEmails, myNameLower)) {
      return candidates[i];
    }
  }

  return candidates[0] ?? { name: '', email: '' };
}

/**
 * Picks the latest non-"me" sender from parsed print-view messages.
 */
export function pickReplyTargetFromMessages(
  messages: ReadonlyArray<{ sender: string }>,
  myEmail = getMyEmailAddress(),
  extraSelfEmails?: ReadonlySet<string>,
): ParticipantInfo | null {
  const selfEmails = new Set<string>(extraSelfEmails ?? []);
  const norm = myEmail.trim().toLowerCase();
  if (norm) selfEmails.add(norm);
  const myNameLower = getMyDisplayName().toLowerCase();

  let fallback: ParticipantInfo | null = null;

  for (let i = messages.length - 1; i >= 0; i--) {
    const parsed = parseSenderHeader(messages[i].sender);
    if (!parsed.name && !parsed.email) continue;
    if (!fallback) fallback = parsed;
    if (!isSelfParticipant(parsed.name, parsed.email, selfEmails, myNameLower)) {
      return parsed;
    }
  }

  return fallback;
}

/**
 * Collects all unique external participants across a thread row and parsed messages
 * (including To/Cc recipients), ordered with the latest external sender first.
 */
export function collectExternalParticipants(
  row: Element | null,
  messages: ReadonlyArray<{ sender: string; recipients?: string[] }> = [],
  myEmail = getMyEmailAddress(),
): ParticipantInfo[] {
  const selfEmails = getSelfEmailsForRow(row, myEmail);
  const myNameLower = getMyDisplayName().toLowerCase();
  const byKey = new Map<string, ParticipantInfo>();

  const add = (info: ParticipantInfo): void => {
    const email = info.email.trim();
    const rawName = info.name.replace(/^[\s,;:|]+|[\s,;:|]+$/g, '').trim();
    const name = /[a-z0-9]/i.test(rawName) ? rawName : email;
    if (!name && !email) return;
    if (!email && !/[a-z0-9]/i.test(name)) return;
    if (isSelfParticipant(name, email, selfEmails, myNameLower)) return;
    const key = (email || name).toLowerCase();
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { name, email });
    } else if ((!existing.name || existing.name === existing.email) && name && name !== email) {
      byKey.set(key, { name, email: existing.email || email });
    }
  };

  // Prefer latest message senders first, then recipients, then row spans
  for (let i = messages.length - 1; i >= 0; i--) {
    add(parseSenderHeader(messages[i].sender));
    for (const rec of messages[i].recipients ?? []) {
      add(parseSenderHeader(rec));
    }
  }

  if (row) {
    const rowNodes = Array.from(row.querySelectorAll<HTMLElement>('.yP, .zF, span[email]'));
    for (let i = rowNodes.length - 1; i >= 0; i--) {
      const el = rowNodes[i];
      const email = el.getAttribute('email')?.trim() ?? '';
      const name = el.textContent?.trim() || el.getAttribute('name')?.trim() || email;
      add({ name, email });
    }
  }

  return Array.from(byKey.values());
}

/**
 * Isolates an element injected inside Gmail's thread list table so Gmail's
 * mousedown/click/contextmenu/keyboard handlers do not block text selection,
 * input focus, link clicks, or right-click copy.
 */
export function isolateFromGmailList(
  el: HTMLElement,
  opts: { allowEscape?: boolean } = {},
): void {
  const stop = (e: Event): void => {
    e.stopPropagation();
  };

  for (const type of [
    'mousedown',
    'mouseup',
    'pointerdown',
    'pointerup',
    'click',
    'dblclick',
    'contextmenu',
    'selectstart',
    'dragstart',
    'copy',
    'cut',
    'paste',
  ] as const) {
    el.addEventListener(type, stop);
  }

  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    el.addEventListener(type, (e) => {
      const ke = e as KeyboardEvent;
      if (opts.allowEscape && ke.key === 'Escape') return;
      const target = ke.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        ke.stopPropagation();
      }
    });
  }
}
