/**
 * MAIN-world Gmail category bridge.
 * Observes both XMLHttpRequest and fetch for Gmail's /sync/ session headers and
 * list request body, then runs Purchases / Travel / Finance searches in parallel.
 */
(() => {
  const win = window as unknown as Record<string, unknown>;
  if (win.__inboxClassicBridgeLoaded) return;
  win.__inboxClassicBridgeLoaded = true;

  const SOURCE = 'inbox-classic-bridge';
  const SYNC_URL_RE = /\/sync\/u\/\d+\/i\/(?:bv|s|fd)(?=\?|$)/;
  const LIST_URL_RE = /\/sync\/u\/\d+\/i\/bv(?=\?|$)/;
  const QUERY_IN_BODY_RE = /^(\[\[\d+,\d+,null,)"(?:[^"\\]|\\.)*"/;
  const SEARCH_VIEW_RE = /^\[\[123,/;
  const KNOWN_CATEGORIES = ['purchases', 'travel', 'finance'] as const;
  const QUERY_SHAPE_RE = /^\{category:[a-z]+(?: label:[^\s{}"()]{1,200}){1,50}\}$/;

  const accountSlot = /\/u\/(\d+)\//.exec(location.pathname)?.[1] ?? '0';
  const BODY_KEY = 'inboxClassic.listRequestBody';
  const THREADS_KEY = `inboxClassic.categoryThreads.${accountSlot}`;
  const MAX_CACHED_THREADS = 500;
  const MIN_GAP_MS = 10_000;
  const POLL_MS = 90_000;
  const SEARCH_TIMEOUT_MS = 25_000;
  const MAX_FAILURE_WAIT_MS = 30 * 60_000;
  const PAGE_SIZE_IN_BODY_RE = /\[\[\[2,\d+\]\]\]/;
  const SENT_THREADS = 10;

  interface SessionInfo {
    url: string;
    headers: Record<string, string>;
  }

  let session: SessionInfo | null = null;
  let capturedBody: string | null = null;
  let wanted: string[] = [];
  let customQueries: Record<string, string> = {};
  let lastRun = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let pending = false;
  let failures = 0;
  let warned = false;
  let sentWanted = false;
  let sentLookedUp = false;

  const isSearchBody = (text: string): boolean =>
    QUERY_IN_BODY_RE.test(text) && SEARCH_VIEW_RE.test(text);

  const builtInBody = (): string => {
    const now = Date.now();
    const zone = -new Date().getTimezoneOffset() * 60_000;
    return (
      `[[123,100,null,"",[null,null,null,null,0,null,null,null,null,null,null,${now},${zone},` +
      'null,null,null,null,null,null,null,null,null,null,0,0,0,0],"itemlist-ViewType(123)-2",' +
      '1,2000,null,0,null,null,null,1,null,[1,0,0,null,null,null,1,null,null,1,null,null,1,' +
      'null,1,null,null,null,null,null,0],null,null,1,null,null,0,1,0,[[[2,100]]],0,0,null,' +
      `null,null,null,null,[${now},null,null,150]],null,[0,5,null,null,1,1,1]]`
    );
  };

  try {
    const saved = localStorage.getItem(BODY_KEY);
    if (saved && isSearchBody(saved)) capturedBody = saved;
  } catch {
    // Ignore storage block
  }

  const readCachedThreads = (): Record<string, string[]> | null => {
    try {
      const raw = JSON.parse(localStorage.getItem(THREADS_KEY) || 'null') as Record<
        string,
        unknown
      > | null;
      if (!raw || typeof raw !== 'object') return null;
      const out: Record<string, string[]> = {};
      for (const name of KNOWN_CATEGORIES) {
        const arr = raw[name];
        if (Array.isArray(arr)) {
          out[name] = arr
            .filter((id): id is string => typeof id === 'string' && /^[0-9a-f]{1,32}$/.test(id))
            .slice(0, MAX_CACHED_THREADS);
        }
      }
      return Object.keys(out).length ? out : null;
    } catch {
      return null;
    }
  };

  const writeCachedThreads = (threads: Record<string, string[]>): void => {
    try {
      const trimmed = Object.fromEntries(
        Object.entries(threads).map(([k, v]) => [k, v.slice(0, MAX_CACHED_THREADS)]),
      );
      localStorage.setItem(THREADS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore storage block
    }
  };

  const forgetCachedThreads = (): void => {
    try {
      localStorage.removeItem(THREADS_KEY);
    } catch {
      // Ignore
    }
  };

  const nextAllowedAt = (): number =>
    failures > 0 ? lastRun + Math.min(MIN_GAP_MS * 2 ** failures, MAX_FAILURE_WAIT_MS) : 0;

  const schedule = (delayMs: number): void => {
    if (!wanted.length) return;
    if (timer) clearTimeout(timer);
    const now = Date.now();
    const wait = Math.max(delayMs, lastRun + MIN_GAP_MS - now, nextAllowedAt() - now);
    timer = setTimeout(() => {
      void refresh();
    }, wait);
  };

  const recordSyncRequest = (
    method: string,
    url: string,
    headers: Record<string, string>,
    bodyText: unknown,
    onDone?: () => void,
  ): void => {
    if (method.toUpperCase() !== 'POST' || !SYNC_URL_RE.test(url)) return;
    const hadSession = Boolean(session);
    session = {
      url: url.replace(SYNC_URL_RE, (path) => path.replace(/[^/]+$/, 'bv')),
      headers: { ...headers },
    };

    if (LIST_URL_RE.test(url) && typeof bodyText === 'string' && isSearchBody(bodyText)) {
      capturedBody = bodyText;
      try {
        localStorage.setItem(
          BODY_KEY,
          bodyText.replace(QUERY_IN_BODY_RE, (_, head: string) => `${head}""`),
        );
      } catch {
        // Ignore
      }
      onDone?.();
    }

    if (!hadSession) {
      schedule(0);
      setTimeout(() => {
        void lookUpSent();
      }, 400);
    }
  };

  // 1. Observe XMLHttpRequest
  const proto = XMLHttpRequest.prototype;
  const origOpen = proto.open;
  const origSetHeader = proto.setRequestHeader;
  const origSend = proto.send;
  const OWN = Symbol('icOwnXhr');
  const XHR_META = Symbol('icXhrMeta');

  type TrackedXhr = XMLHttpRequest & {
    [OWN]?: boolean;
    [XHR_META]?: { method: string; url: string; headers: Record<string, string> } | null;
  };

  proto.open = function (this: TrackedXhr, method: string, url: string | URL) {
    const href = String(url);
    this[XHR_META] = SYNC_URL_RE.test(href) ? { method, url: href, headers: {} } : null;
    return origOpen.apply(this, arguments as unknown as Parameters<typeof origOpen>);
  };

  proto.setRequestHeader = function (this: TrackedXhr, name: string, value: string) {
    if (this[XHR_META]) this[XHR_META].headers[name] = value;
    return origSetHeader.apply(this, arguments as unknown as Parameters<typeof origSetHeader>);
  };

  proto.send = function (this: TrackedXhr, bodyArg?: Document | XMLHttpRequestBodyInit | null) {
    const meta = this[XHR_META];
    if (meta && !this[OWN]) {
      recordSyncRequest(meta.method, meta.url, meta.headers, bodyArg, () => {
        this.addEventListener('load', () => schedule(1200));
      });
    }
    return origSend.apply(this, arguments as unknown as Parameters<typeof origSend>);
  };

  // 2. Observe window.fetch as well
  const origFetch = window.fetch.bind(window);
  window.fetch = function (input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    if (SYNC_URL_RE.test(url) && method.toUpperCase() === 'POST') {
      const headers: Record<string, string> = {};
      if (init?.headers) {
        new Headers(init.headers).forEach((v, k) => {
          headers[k] = v;
        });
      }
      const resPromise = origFetch(input, init);
      recordSyncRequest(method, url, headers, init?.body, () => {
        void resPromise.then(() => schedule(1200)).catch(() => {});
      });
      return resPromise;
    }
    return origFetch(input, init);
  };

  const runSearch = (query: string, pageSize?: number): Promise<string> =>
    new Promise((resolve, reject) => {
      if (!session) {
        reject(new Error('No Gmail sync session yet'));
        return;
      }
      const xhr = new XMLHttpRequest() as TrackedXhr;
      xhr[OWN] = true;
      origOpen.call(xhr, 'POST', session.url, true);
      for (const [k, v] of Object.entries(session.headers)) {
        origSetHeader.call(xhr, k, v);
      }
      xhr.timeout = SEARCH_TIMEOUT_MS;
      xhr.onload = () =>
        xhr.status === 200 ? resolve(xhr.responseText) : reject(new Error(`HTTP ${xhr.status}`));
      xhr.onerror = () => reject(new Error('network error'));
      xhr.ontimeout = () => reject(new Error('timed out'));
      xhr.onabort = () => reject(new Error('aborted'));

      let payload = (capturedBody || builtInBody()).replace(
        QUERY_IN_BODY_RE,
        (_, head: string) => head + JSON.stringify(query),
      );
      if (pageSize) {
        payload = payload.replace(PAGE_SIZE_IN_BODY_RE, `[[[2,${pageSize}]]]`);
      }
      origSend.call(xhr, payload);
    });

  const extractThreadPeople = (text: string): Array<{ email: string; name: string }> => {
    const people: Array<{ email: string; name: string }> = [];
    const walk = (node: unknown): void => {
      if (!Array.isArray(node)) return;
      if (typeof node[3] === 'string' && /^thread-[a-z]:/.test(node[3])) {
        const pairs = Array.isArray((node[14] as unknown[] | undefined)?.[0])
          ? ((node[14] as unknown[])[0] as unknown[])
          : [];
        for (const pair of pairs) {
          if (Array.isArray(pair) && typeof pair[1] === 'string' && pair[1].includes('@')) {
            people.push({
              email: pair[1],
              name: typeof pair[0] === 'string' ? pair[0] : '',
            });
          }
        }
        return;
      }
      for (const child of node) walk(child);
    };
    try {
      walk(JSON.parse(text.replace(/^\)\]\}'\s*/, '')));
    } catch {
      // Ignore malformed response
    }
    return people;
  };

  const lookUpSent = async (): Promise<void> => {
    if (!sentWanted || sentLookedUp || !session) return;
    sentLookedUp = true;
    try {
      const text = await runSearch('in:sent', SENT_THREADS);
      const recipients = extractThreadPeople(text);
      if (recipients.length > 0) {
        window.postMessage({ source: SOURCE, type: 'sent', recipients }, location.origin);
      }
    } catch {
      // Sent list fallback still works
    }
  };

  const extractThreadIds = (text: string): string[] => {
    const ids = new Set<string>();
    for (const match of text.matchAll(/"thread-f:(\d+)"/g)) {
      try {
        ids.add(BigInt(match[1]).toString(16));
      } catch {
        // Ignore invalid IDs
      }
    }
    return Array.from(ids);
  };

  const refresh = async (): Promise<void> => {
    if (!session || !wanted.length) return;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    lastRun = Date.now();
    try {
      // Parallel category queries (3x faster than sequential)
      const entries = await Promise.all(
        wanted.map(async (name) => {
          const query = `in:inbox ${customQueries[name] || `category:${name}`}`;
          const text = await runSearch(query);
          return [name, extractThreadIds(text)] as const;
        }),
      );
      const threads = Object.fromEntries(entries);
      window.postMessage({ source: SOURCE, type: 'threads', threads }, location.origin);
      writeCachedThreads(threads);
      failures = 0;
    } catch (err) {
      failures++;
      if (!warned) {
        warned = true;
        console.warn('[Inbox Classic] Category search failed:', err);
      }
    } finally {
      running = false;
      if (pending) {
        pending = false;
        schedule(0);
      }
    }
  };

  setInterval(() => {
    const now = Date.now();
    if (
      document.visibilityState === 'visible' &&
      wanted.length > 0 &&
      now - lastRun >= POLL_MS &&
      now >= nextAllowedAt()
    ) {
      void refresh();
    }
  }, 15_000);

  const postIk = (): void => {
    try {
      const globals = win.GLOBALS as unknown[] | undefined;
      const ik = typeof globals?.[9] === 'string' ? globals[9] : '';
      if (ik) {
        window.postMessage({ source: SOURCE, type: 'ik', ik }, location.origin);
      }
    } catch {
      // Ignore missing GLOBALS
    }
  };
  postIk();

  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.source !== SOURCE) return;
    if (e.data.type === 'wantIk') {
      postIk();
      return;
    }
    if (e.data.type === 'wantSent') {
      sentWanted = true;
      void lookUpSent();
      return;
    }
    if (e.data.type !== 'want') return;

    const requested = Array.isArray(e.data.categories) ? (e.data.categories as unknown[]) : [];
    wanted = KNOWN_CATEGORIES.filter((name) => requested.includes(name));

    const sentQueries =
      e.data.queries && typeof e.data.queries === 'object'
        ? (e.data.queries as Record<string, unknown>)
        : {};
    customQueries = {};
    for (const name of KNOWN_CATEGORIES) {
      const q = sentQueries[name];
      if (typeof q === 'string' && QUERY_SHAPE_RE.test(q) && q.startsWith(`{category:${name} `)) {
        customQueries[name] = q;
      }
    }

    if (!wanted.length) {
      forgetCachedThreads();
      return;
    }

    const cached = readCachedThreads();
    if (cached) {
      window.postMessage({ source: SOURCE, type: 'threads', threads: cached }, location.origin);
    }
    schedule(0);
  });
})();
