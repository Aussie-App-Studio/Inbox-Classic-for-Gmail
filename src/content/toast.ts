export interface ToastOptions {
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void;
}

const TOAST_ID = 'ic-material-toast';
let hideTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Displays a classic Material dark snackbar toast at the bottom-left of the viewport,
 * with an optional clickable action button (e.g. Undo).
 */
export function showToast(message: string, durationOrOptions?: number | ToastOptions): void {
  if (!message || typeof document === 'undefined') return;

  const opts: ToastOptions =
    typeof durationOrOptions === 'number'
      ? { durationMs: durationOrOptions }
      : (durationOrOptions ?? {});
  const durationMs = opts.durationMs ?? (opts.actionLabel ? 4800 : 2400);

  let toast = document.getElementById(TOAST_ID);
  if (!toast) {
    toast = document.createElement('div');
    toast.id = TOAST_ID;
    toast.className = 'ic-toast';
    toast.setAttribute('data-ic-owned', 'true');
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }

  toast.replaceChildren();
  const textSpan = document.createElement('span');
  textSpan.className = 'ic-toast-msg';
  textSpan.textContent = message;
  toast.appendChild(textSpan);

  if (opts.actionLabel && opts.onAction) {
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'ic-toast-action';
    actionBtn.textContent = opts.actionLabel;
    actionBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (hideTimer !== null) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      toast?.classList.remove('is-visible');
      opts.onAction?.();
    });
    toast.appendChild(actionBtn);
  }

  toast.classList.add('is-visible');

  if (hideTimer !== null) {
    clearTimeout(hideTimer);
  }
  hideTimer = setTimeout(() => {
    toast?.classList.remove('is-visible');
    hideTimer = null;
  }, durationMs);
}

/**
 * Triggers Gmail's native Undo link when present in the DOM.
 */
export function triggerGmailNativeUndo(): boolean {
  const undoEl =
    document.getElementById('link_undo') ??
    document.querySelector<HTMLElement>('[role="alert"] [role="link"], .vh [role="link"]');
  if (!undoEl) return false;
  undoEl.click();
  return true;
}

/**
 * Convenience toast with a built-in Undo button wired to Gmail's native Undo action.
 */
export function showUndoToast(message: string, onUndo?: () => void): void {
  showToast(message, {
    durationMs: 5000,
    actionLabel: 'Undo',
    onAction: () => {
      if (onUndo) {
        onUndo();
      } else if (!triggerGmailNativeUndo()) {
        showToast('Nothing to undo');
      }
    },
  });
}
