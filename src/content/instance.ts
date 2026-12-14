const INSTANCE_ATTR = 'data-inbox-classic-instance';
const instanceToken = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
let retired = false;

function stamp(): void {
  const html = document.documentElement;
  if (html) {
    html.setAttribute(INSTANCE_ATTR, instanceToken);
  }
}

export function initInstanceGuard(): void {
  if (document.documentElement) {
    stamp();
    return;
  }
  const obs = new MutationObserver(() => {
    if (!document.documentElement) return;
    stamp();
    obs.disconnect();
  });
  obs.observe(document, { childList: true });
}

export function isInstanceActive(): boolean {
  if (retired) return false;
  if (typeof chrome !== 'undefined' && chrome.runtime && !chrome.runtime.id) {
    retired = true;
    return false;
  }
  const current = document.documentElement?.getAttribute(INSTANCE_ATTR);
  if (current && current !== instanceToken) {
    retired = true;
    return false;
  }
  return true;
}
