const BRIDGE_SOURCE = 'inbox-classic-bridge';
const MAX_PREVIEW_CACHE = 60;

export interface ParsedPreviewMessage {
  sender: string;
  date: string;
  bodyHtml: string;
  recipients?: string[];
}

export interface ParsedAttachment {
  name: string;
  url: string;
  inlineUrl: string;
  kind: 'image' | 'pdf' | 'file';
}

export interface ParsedThreadPreview {
  subject: string;
  messages: ParsedPreviewMessage[];
  imageUrls: string[];
  attachments: ParsedAttachment[];
  unsubscribeUrl?: string;
}

let gmailIk = '';
let bridgeBound = false;
const previewCache = new Map<string, ParsedThreadPreview>();
const inflightPreviews = new Map<string, Promise<ParsedThreadPreview | null>>();

export function getMailBasePath(): string {
  const m = window.location.pathname.match(/^\/mail\/u\/\d+/);
  return m ? m[0] : '/mail/u/0';
}

export function getGmailIk(): string {
  return gmailIk;
}

export function buildAttachmentUrl(
  legacyThreadId: string,
  attIndex = 0,
  disp: 'thd' | 'inline' | 'safe' | 'attd' = 'inline',
): string {
  const base = getMailBasePath();
  const params = new URLSearchParams({
    ui: '2',
    view: 'att',
    th: legacyThreadId,
    attid: `0.${attIndex + 1}`,
    disp,
  });
  if (gmailIk) params.set('ik', gmailIk);
  return `${base}/?${params.toString()}`;
}

export function buildAttachmentThumbUrl(legacyThreadId: string, attIndex = 0): string {
  return buildAttachmentUrl(legacyThreadId, attIndex, 'thd');
}

export function getRowLegacyThreadId(row: Element): string | null {
  const direct = row.getAttribute('data-legacy-thread-id');
  if (direct) return direct;
  const child = row.querySelector('[data-legacy-thread-id]');
  return child?.getAttribute('data-legacy-thread-id') ?? null;
}

export function initThreadPreviewBridge(): void {
  if (!bridgeBound) {
    bridgeBound = true;
    window.addEventListener('message', (e) => {
      if (e.source !== window || e.data?.source !== BRIDGE_SOURCE) return;
      if (e.data.type === 'ik' && typeof e.data.ik === 'string' && e.data.ik) {
        gmailIk = e.data.ik;
      }
    });
  }
  window.postMessage({ source: BRIDGE_SOURCE, type: 'wantIk' }, window.location.origin || '*');
}

function sanitizeNodeTree(root: Element, mailBase: string): void {
  const blocked = root.querySelectorAll('script, style, iframe, object, embed, form, meta, link');
  for (const el of blocked) el.remove();

  const all = [root, ...Array.from(root.querySelectorAll('*'))];
  for (const el of all) {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.trim();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === 'href' || name === 'src') && /^javascript:/i.test(val)) {
        el.removeAttribute(attr.name);
        continue;
      }
      if ((name === 'href' || name === 'src') && val.startsWith('?')) {
        el.setAttribute(attr.name, `${mailBase}/${val}`);
      }
    }
    if (el.tagName === 'A') {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener noreferrer');
    }
  }
}

function isTinyIcon(img: Element): boolean {
  const wAttr = Number(img.getAttribute('width') ?? '');
  const hAttr = Number(img.getAttribute('height') ?? '');
  if ((Number.isFinite(wAttr) && wAttr > 0 && wAttr < 48) || (Number.isFinite(hAttr) && hAttr > 0 && hAttr < 48)) {
    return true;
  }
  return false;
}

function classifyAttachmentKind(name: string): 'image' | 'pdf' | 'file' {
  if (/\.pdf$/i.test(name)) return 'pdf';
  if (/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(name)) return 'image';
  return 'file';
}

function toInlineAttUrl(absUrl: string): string {
  try {
    const u = new URL(absUrl, 'https://mail.google.com');
    u.searchParams.set('disp', 'inline');
    return u.pathname + u.search;
  } catch {
    return absUrl.replace(/([?&])disp=[^&]+/, '$1disp=inline');
  }
}

export function parsePrintViewHtml(html: string, mailBase = '/mail/u/0'): ParsedThreadPreview {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const subject =
    doc.querySelector('.maincontainer font[size="+1"] b, h2')?.textContent?.trim() ?? '';

  const messages: ParsedPreviewMessage[] = [];
  const imageUrls: string[] = [];
  const seenImages = new Set<string>();
  const attachments: ParsedAttachment[] = [];
  const seenAttKeys = new Set<string>();
  let unsubscribeUrl: string | undefined;
  let fallbackUnsubUrl: string | undefined;

  const msgTables = doc.querySelectorAll('table.message');
  const containers = msgTables.length > 0 ? Array.from(msgTables) : [doc.body].filter(Boolean);

  for (const msg of containers) {
    // Extract sender, date, and optional To/Cc recipients from header rows
    const rows = msg.querySelectorAll(':scope > tbody > tr');
    let sender = '';
    let date = '';
    const recipients: string[] = [];
    if (rows.length >= 1) {
      const tds = rows[0].querySelectorAll('td');
      sender = tds[0]?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      date = tds[1]?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    }
    if (rows.length >= 3) {
      const recipText = rows[1].textContent ?? '';
      const headerMatches = recipText.matchAll(/(?:^|\n)\s*(?:To|Cc):\s*([^\n]+)/gi);
      for (const m of headerMatches) {
        for (const part of m[1].split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
          const cleaned = part.replace(/\s+/g, ' ').trim();
          if (cleaned) recipients.push(cleaned);
        }
      }
    }

    // Extract images before sanitizing/serializing
    for (const img of msg.querySelectorAll('img')) {
      const rawSrc = img.getAttribute('src')?.trim() ?? '';
      if (!rawSrc || rawSrc.includes('logo_gmail_server')) continue;
      if (!rawSrc.includes('view=fimg') && !rawSrc.includes('view=att')) continue;
      if (isTinyIcon(img)) continue;
      const absSrc = rawSrc.startsWith('?') ? `${mailBase}/${rawSrc}` : rawSrc;
      if (!seenImages.has(absSrc)) {
        seenImages.add(absSrc);
        imageUrls.push(absSrc);
      }
    }

    // Extract attachment links and one-click unsubscribe links
    for (const link of msg.querySelectorAll('a[href]')) {
      const rawHref = link.getAttribute('href')?.trim() ?? '';
      if (!rawHref || /^javascript:/i.test(rawHref)) continue;

      if (!rawHref.includes('view=att')) {
        if (/^https?:\/\//i.test(rawHref)) {
          const linkText = link.textContent?.replace(/\s+/g, ' ').trim() ?? '';
          if (!unsubscribeUrl && /\b(unsubscribe|opt[- ]?out)\b/i.test(linkText)) {
            unsubscribeUrl = rawHref;
          } else if (
            !fallbackUnsubUrl &&
            (/\b(manage\s+(?:preferences|subscriptions)|email\s+preferences)\b/i.test(linkText) ||
              /unsubscribe/i.test(rawHref))
          ) {
            fallbackUnsubUrl = rawHref;
          }
        }
        continue;
      }

      const absHref = rawHref.startsWith('?') ? `${mailBase}/${rawHref}` : rawHref;
      const name =
        link.textContent?.replace(/\s+/g, ' ').trim() ||
        link.getAttribute('download')?.trim() ||
        '';
      if (!name || /^(download|view|open)$/i.test(name)) continue;
      const kind = classifyAttachmentKind(name);
      const dedupKey = `${name.toLowerCase()}|${kind}`;
      if (!seenAttKeys.has(dedupKey)) {
        seenAttKeys.add(dedupKey);
        attachments.push({
          name,
          url: absHref,
          inlineUrl: toInlineAttUrl(absHref),
          kind,
        });
      }
    }

    // Body container is typically the last row inside table.message, or fallback to whole node
    const bodyCell =
      rows.length >= 2 ? rows[rows.length - 1].querySelector('td') ?? rows[rows.length - 1] : msg;
    const clone = bodyCell.cloneNode(true) as Element;
    sanitizeNodeTree(clone, mailBase);

    const bodyHtml = clone.innerHTML.trim();
    if (bodyHtml) {
      messages.push(recipients.length > 0 ? { sender, date, bodyHtml, recipients } : { sender, date, bodyHtml });
    }
  }

  const finalUnsub = unsubscribeUrl ?? fallbackUnsubUrl;
  return finalUnsub
    ? { subject, messages, imageUrls, attachments, unsubscribeUrl: finalUnsub }
    : { subject, messages, imageUrls, attachments };
}

export async function fetchThreadPreview(legacyThreadId: string): Promise<ParsedThreadPreview | null> {
  if (!legacyThreadId) return null;

  const cached = previewCache.get(legacyThreadId);
  if (cached) return cached;

  const existing = inflightPreviews.get(legacyThreadId);
  if (existing) return existing;

  const promise = (async (): Promise<ParsedThreadPreview | null> => {
    if (!gmailIk) {
      window.postMessage({ source: BRIDGE_SOURCE, type: 'wantIk' }, window.location.origin || '*');
      await new Promise((r) => setTimeout(r, 120));
    }

    const base = getMailBasePath();
    const params = new URLSearchParams({
      ui: '2',
      view: 'pt',
      search: 'all',
      th: legacyThreadId,
    });
    if (gmailIk) params.set('ik', gmailIk);

    try {
      const res = await fetch(`${base}/?${params.toString()}`, { credentials: 'same-origin' });
      if (!res.ok) return null;
      const html = await res.text();
      const parsed = parsePrintViewHtml(html, base);
      if (previewCache.size >= MAX_PREVIEW_CACHE) {
        const oldest = previewCache.keys().next().value;
        if (oldest) previewCache.delete(oldest);
      }
      previewCache.set(legacyThreadId, parsed);
      return parsed;
    } catch {
      return null;
    } finally {
      inflightPreviews.delete(legacyThreadId);
    }
  })();

  inflightPreviews.set(legacyThreadId, promise);
  return promise;
}
