import { isInstanceActive } from './instance';

type PassCallback = () => void;

/**
 * Event-driven DOM scheduler.
 * Replaces continuous setInterval polling with a rAF-debounced MutationObserver
 * that pauses automatically while the tab is hidden or while our own code mutates the DOM.
 */
export class DomScheduler {
  private observer: MutationObserver | null = null;
  private rafId: number | null = null;
  private suppressedDepth = 0;
  private running = false;
  private readonly callbacks = new Set<PassCallback>();

  add(cb: PassCallback): () => void {
    this.callbacks.add(cb);
    return () => this.callbacks.delete(cb);
  }

  /** Run a DOM mutation without re-triggering the scheduler */
  withoutObserving<T>(fn: () => T): T {
    this.suppressedDepth++;
    try {
      return fn();
    } finally {
      // Clear any mutations queued synchronously during fn()
      this.observer?.takeRecords();
      this.suppressedDepth--;
    }
  }

  schedule(): void {
    if (!isInstanceActive()) {
      this.stop();
      return;
    }
    if (document.visibilityState === 'hidden') return;
    if (this.rafId !== null) return;

    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      this.flush();
    });
  }

  flush(): void {
    if (!isInstanceActive()) {
      this.stop();
      return;
    }
    if (this.running) return;
    this.running = true;
    try {
      this.withoutObserving(() => {
        for (const cb of this.callbacks) {
          try {
            cb();
          } catch (err) {
            console.warn('[Inbox Classic] Pass error:', err);
          }
        }
      });
    } finally {
      this.running = false;
    }
  }

  start(): void {
    if (this.observer) return;

    const attach = (): void => {
      if (!document.body || this.observer) return;
      this.observer = new MutationObserver((mutations) => {
        if (this.suppressedDepth > 0 || this.running) return;
        // Ignore mutations exclusively inside our own injected controls
        const hasRelevantMutation = mutations.some((m) => {
          const target = m.target instanceof Element ? m.target : m.target.parentElement;
          return !target?.closest('[data-ic-owned="true"]');
        });
        if (hasRelevantMutation) {
          this.schedule();
        }
      });
      this.observer.observe(document.body, {
        childList: true,
        subtree: true,
      });
      this.schedule();
    };

    if (document.body) {
      attach();
    } else {
      document.addEventListener('DOMContentLoaded', attach, { once: true });
    }

    window.addEventListener('hashchange', this.onHashChange);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.observer?.disconnect();
    this.observer = null;
    window.removeEventListener('hashchange', this.onHashChange);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
  }

  private readonly onHashChange = (): void => {
    this.schedule();
    // Gmail sometimes finishes rendering the new view's rows a beat after hashchange
    setTimeout(() => this.schedule(), 120);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState === 'visible') {
      this.schedule();
    }
  };
}
