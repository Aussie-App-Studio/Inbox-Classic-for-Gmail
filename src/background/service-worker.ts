import { loadOptions, saveOptions } from '../shared/storage';
import type { RuntimeMessage } from '../shared/types';

async function fetchBimiLogoUrl(domain: string): Promise<string | null> {
  const cleanDomain = domain.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '');
  if (!cleanDomain || !cleanDomain.includes('.')) return null;

  const dnsUrl = `https://dns.google/resolve?name=${encodeURIComponent(`default._bimi.${cleanDomain}`)}&type=TXT`;
  try {
    const res = await fetch(dnsUrl, {
      method: 'GET',
      headers: { Accept: 'application/dns-json' },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { Answer?: Array<{ data?: string }> };
    if (!Array.isArray(data.Answer)) return null;

    for (const ans of data.Answer) {
      const txt = (ans.data ?? '').replace(/"/g, '');
      const match = txt.match(/(?:^|[;\s])l=(https:\/\/[^\s;]+)/i);
      if (match?.[1]) return match[1];
    }
    return null;
  } catch {
    return null;
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message?.type === 'GET_OPTIONS') {
    loadOptions()
      .then((options) => sendResponse({ ok: true, options }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'SAVE_OPTIONS') {
    saveOptions(message.options)
      .then((options) => sendResponse({ ok: true, options }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }

  if (message?.type === 'FETCH_BIMI_LOGO') {
    fetchBimiLogoUrl(message.domain)
      .then((url) => sendResponse({ ok: true, url }))
      .catch(() => sendResponse({ ok: false, url: null }));
    return true;
  }

  return false;
});
