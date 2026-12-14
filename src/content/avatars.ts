import type { ExtensionOptions } from '../shared/types';
import { createEl, getMyEmailAddress } from './dom';
import { getVisibleThreadListContainers, queryAllFirst, SELECTORS } from './selectors';

const AVATAR_CLASS = 'ic-avatar';
const AVATAR_DONE_ATTR = 'data-ic-avatar';
const CONTACT_PHOTOS_KEY = 'icContactPhotos';
const AVATAR_CACHE_KEY = 'icAvatarCache';
const MAX_STORED_PHOTOS = 1000;
const MAX_CACHED_AVATARS = 2000;
const FOUND_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const MAX_PARALLEL = 6;

interface AvatarCacheEntry {
  url: string | null;
  kind: 'photo' | 'icon' | null;
  withGravatar: boolean;
  at: number;
}

/** Balanced Material Design 26-color palette (A-Z) that reads well in Light & Dark mode */
const LETTER_PALETTE = [
  '#1bbc9b', '#16a086', '#c9a227', '#cf861d', '#2f9e5b',
  '#27ae61', '#d93939', '#d25400', '#3598db', '#297fb8',
  '#e84c3d', '#c1392b', '#9a59b5', '#8d44ad', '#78909c',
  '#34495e', '#2d3e50', '#607d8b', '#546e7a', '#ec407a',
  '#ab47bc', '#ef6c00', '#689f38', '#8d6e63', '#00897b',
  '#a94136',
];

const PERSONAL_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'yahoo.com', 'ymail.com', 'outlook.com',
  'hotmail.com', 'live.com', 'msn.com', 'icloud.com', 'me.com', 'mac.com',
  'aol.com', 'proton.me', 'protonmail.com', 'fastmail.com', 'hey.com',
  'gmx.com', 'gmx.net', 'zoho.com', 'yandex.com',
]);

const SKIP_DOMAINS = new Set(['gmail.com', 'google.com', 'googleusercontent.com']);

const contactPhotos = new Map<string, string>();
const avatarCache = new Map<string, AvatarCacheEntry>();
const pendingCacheWrites = new Map<string, AvatarCacheEntry>();
const inflightLookups = new Map<string, Promise<{ url: string; kind: 'photo' | 'icon' } | null>>();
let cacheFlushTimer: ReturnType<typeof setTimeout> | null = null;
let storesLoaded = false;

let activeLookups = 0;
const lookupQueue: Array<() => void> = [];

function runQueued<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const start = (): void => {
      activeLookups++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeLookups--;
          lookupQueue.shift()?.();
        });
    };
    if (activeLookups < MAX_PARALLEL) start();
    else lookupQueue.push(start);
  });
}

function isGoogleProfilePhoto(url: string | null | undefined): boolean {
  return Boolean(url && /^https:\/\/lh\d\.googleusercontent\.com\/a-?\//.test(url));
}

function getLetterColor(letter: string): string {
  const code = letter.charCodeAt(0);
  if (code >= 65 && code <= 90) {
    return LETTER_PALETTE[code - 65];
  }
  return '#607d8b';
}

function extractDomain(email: string): string {
  const parts = email.toLowerCase().split('@');
  return parts.length === 2 ? parts[1] : '';
}

function extractRootDomain(domain: string): string {
  const clean = domain.replace(/^www\./, '');
  const segs = clean.split('.');
  if (segs.length <= 2) return clean;
  const multiTlds = ['.com.au', '.co.uk', '.co.nz', '.co.jp', '.com.br', '.co.za'];
  for (const tld of multiTlds) {
    if (clean.endsWith(tld)) {
      const before = clean.slice(0, -tld.length).split('.');
      return `${before[before.length - 1]}${tld}`;
    }
  }
  return segs.slice(-2).join('.');
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text.trim().toLowerCase());
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function testIconUrl(url: string, minWidth = 24): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => {
      img.onload = null;
      img.onerror = null;
      resolve(null);
    }, 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth >= minWidth ? url : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function fetchBimiLogo(domain: string): Promise<string | null> {
  if (!domain || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
  try {
    const resp = (await chrome.runtime.sendMessage({
      type: 'FETCH_BIMI_LOGO',
      domain,
    })) as { ok?: boolean; url?: string | null } | undefined;
    if (!resp?.url) return null;
    return await testIconUrl(resp.url, 16);
  } catch {
    return null;
  }
}

async function fetchGravatar(email: string): Promise<string | null> {
  try {
    const hash = await sha256Hex(email);
    return await testIconUrl(`https://gravatar.com/avatar/${hash}?s=80&d=404`, 16);
  } catch {
    return null;
  }
}

async function fetchFavicon(rootDomain: string): Promise<string | null> {
  if (!rootDomain) return null;
  const url = `https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://${encodeURIComponent(rootDomain)}&size=64`;
  return testIconUrl(url, 24);
}

function getFreshCachedAvatar(
  email: string,
  withGravatar: boolean,
): { url: string; kind: 'photo' | 'icon' } | null | undefined {
  const entry = avatarCache.get(email);
  if (!entry) return undefined;
  if (!entry.url && withGravatar && !entry.withGravatar) return undefined;
  const ttl = entry.url ? FOUND_TTL_MS : MISSING_TTL_MS;
  if (Date.now() - entry.at > ttl) return undefined;
  return entry.url && entry.kind ? { url: entry.url, kind: entry.kind } : null;
}

function writeCacheEntry(
  email: string,
  result: { url: string; kind: 'photo' | 'icon' } | null,
  withGravatar: boolean,
): void {
  const entry: AvatarCacheEntry = {
    url: result?.url ?? null,
    kind: result?.kind ?? null,
    withGravatar,
    at: Date.now(),
  };
  avatarCache.set(email, entry);
  pendingCacheWrites.set(email, entry);

  if (cacheFlushTimer) clearTimeout(cacheFlushTimer);
  cacheFlushTimer = setTimeout(() => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    const batch = new Map(pendingCacheWrites);
    pendingCacheWrites.clear();
    void chrome.storage.local.get(AVATAR_CACHE_KEY).then((res) => {
      const stored = (res[AVATAR_CACHE_KEY] as Record<string, AvatarCacheEntry> | undefined) ?? {};
      for (const [k, v] of batch) {
        delete stored[k];
        stored[k] = v;
      }
      const keys = Object.keys(stored);
      if (keys.length > MAX_CACHED_AVATARS) {
        for (const old of keys.slice(0, keys.length - MAX_CACHED_AVATARS)) {
          delete stored[old];
        }
      }
      return chrome.storage.local.set({ [AVATAR_CACHE_KEY]: stored });
    });
  }, 1000);
}

async function resolveAvatar(
  email: string,
  withGravatar: boolean,
): Promise<{ url: string; kind: 'photo' | 'icon' } | null> {
  const domain = extractDomain(email);
  const rootDomain = extractRootDomain(domain);
  const isCompany =
    Boolean(domain) && !PERSONAL_DOMAINS.has(domain) && !SKIP_DOMAINS.has(rootDomain);
  const knownPhoto = contactPhotos.get(email);

  if (!isCompany && knownPhoto) {
    return { url: knownPhoto, kind: 'photo' };
  }

  const cached = getFreshCachedAvatar(email, withGravatar);
  if (cached !== undefined) {
    if (cached !== null) return cached;
    if (knownPhoto) return { url: knownPhoto, kind: 'photo' };
    return null;
  }

  const inflightKey = `${email}|${withGravatar ? '1' : '0'}`;
  const existing = inflightLookups.get(inflightKey);
  if (existing) return existing;

  const promise = runQueued(async () => {
    const [bimi, gravatar, favicon] = await Promise.all([
      isCompany ? fetchBimiLogo(domain) : Promise.resolve(null),
      withGravatar ? fetchGravatar(email) : Promise.resolve(null),
      isCompany ? fetchFavicon(rootDomain) : Promise.resolve(null),
    ]);

    const resolved: { url: string; kind: 'photo' | 'icon' } | null =
      (bimi && { url: bimi, kind: 'icon' }) ||
      (knownPhoto && { url: knownPhoto, kind: 'photo' }) ||
      (gravatar && { url: gravatar, kind: 'photo' }) ||
      (favicon && { url: favicon, kind: 'icon' }) ||
      null;

    writeCacheEntry(email, resolved, withGravatar);
    return resolved;
  });

  inflightLookups.set(inflightKey, promise);
  return promise;
}

export async function initAvatarStore(): Promise<void> {
  if (storesLoaded || typeof chrome === 'undefined' || !chrome.storage?.local) return;
  storesLoaded = true;
  try {
    const res = await chrome.storage.local.get([CONTACT_PHOTOS_KEY, AVATAR_CACHE_KEY]);
    const photos = (res[CONTACT_PHOTOS_KEY] as Record<string, string> | undefined) ?? {};
    for (const [email, url] of Object.entries(photos)) {
      contactPhotos.set(email, url);
    }
    const cache = (res[AVATAR_CACHE_KEY] as Record<string, AvatarCacheEntry> | undefined) ?? {};
    for (const [email, entry] of Object.entries(cache)) {
      avatarCache.set(email, entry);
    }
  } catch {
    // Ignore storage failures
  }
}

function learnConversationPhotos(): void {
  const imgs = document.querySelectorAll<HTMLImageElement>('img.ajn[data-hovercard-id]');
  const fresh: Array<[string, string]> = [];
  for (const img of imgs) {
    const email = img.getAttribute('data-hovercard-id')?.toLowerCase();
    if (!email || !isGoogleProfilePhoto(img.src)) continue;
    if (contactPhotos.get(email) !== img.src) {
      contactPhotos.set(email, img.src);
      fresh.push([email, img.src]);
    }
  }
  if (fresh.length === 0 || typeof chrome === 'undefined' || !chrome.storage?.local) return;
  void chrome.storage.local.get(CONTACT_PHOTOS_KEY).then((res) => {
    const stored = (res[CONTACT_PHOTOS_KEY] as Record<string, string> | undefined) ?? {};
    for (const [email, url] of fresh) {
      delete stored[email];
      stored[email] = url;
    }
    const keys = Object.keys(stored);
    if (keys.length > MAX_STORED_PHOTOS) {
      for (const oldKey of keys.slice(0, keys.length - MAX_STORED_PHOTOS)) {
        delete stored[oldKey];
      }
    }
    return chrome.storage.local.set({ [CONTACT_PHOTOS_KEY]: stored });
  });
}

function upgradeAvatarWithImage(
  avatarEl: HTMLElement,
  url: string,
  alt: string,
  kind: 'photo' | 'icon',
): void {
  if (!avatarEl.isConnected) return;
  const img = createEl('img', 'ic-avatar-img', {
    src: url,
    alt,
    'data-ic-owned': 'true',
    'data-ic-avatar-kind': kind,
  });
  avatarEl.classList.add('ic-avatar-has-img');
  avatarEl.style.backgroundColor = '#ffffff';
  avatarEl.replaceChildren(img);
}

export function clearAvatars(): void {
  for (const el of document.querySelectorAll(`.${AVATAR_CLASS}`)) {
    el.remove();
  }
  for (const row of document.querySelectorAll(`tr.zA[${AVATAR_DONE_ATTR}]`)) {
    row.removeAttribute(AVATAR_DONE_ATTR);
  }
}

export function syncAvatars(options: ExtensionOptions): void {
  learnConversationPhotos();

  if (!options.showAvatars) {
    clearAvatars();
    return;
  }

  const myEmail = getMyEmailAddress().toLowerCase();
  const containers = getVisibleThreadListContainers();

  for (const tbody of containers) {
    const rows = tbody.querySelectorAll<HTMLElement>(':scope > tr.zA');
    for (const row of rows) {
      const cell = row.querySelector<HTMLElement>('.oZ-x3');
      if (!cell) continue;
      if (cell.querySelector(`.${AVATAR_CLASS}`)) continue;

      const participants = queryAllFirst(SELECTORS.rowParticipants, row);
      if (participants.length === 0) continue;

      const other = participants.find(
        (p) => (p.getAttribute('email') ?? '').toLowerCase() !== myEmail && p.getAttribute('name'),
      );
      const chosen = other ?? participants[0];
      const name = (chosen.getAttribute('name') || chosen.textContent || '?').trim();
      const email = (chosen.getAttribute('email') || '').toLowerCase();
      const letter = (name[0] || '?').toUpperCase();

      const avatar = createEl(
        'div',
        AVATAR_CLASS,
        {
          'data-ic-owned': 'true',
          'aria-hidden': 'true',
          title: name,
          style: `background-color: ${getLetterColor(letter)};`,
        },
        [letter],
      );

      cell.appendChild(avatar);
      row.setAttribute(AVATAR_DONE_ATTR, 'true');

      if (email) {
        void resolveAvatar(email, options.gravatar).then((resolved) => {
          if (resolved) upgradeAvatarWithImage(avatar, resolved.url, name, resolved.kind);
        });
      }
    }
  }
}
