import { createEl } from './dom';

export interface LightboxItem {
  name: string;
  url: string;
  inlineUrl?: string;
  kind: 'image' | 'pdf';
}

const BACKDROP_CLASS = 'ic-lightbox-backdrop';

let activeBackdrop: HTMLElement | null = null;
let activeItems: LightboxItem[] = [];
let activeIndex = 0;
let keyHandler: ((e: KeyboardEvent) => void) | null = null;

export function isAttachmentLightboxOpen(): boolean {
  return Boolean(activeBackdrop?.isConnected);
}

export function closeAttachmentLightbox(): void {
  if (keyHandler) {
    document.removeEventListener('keydown', keyHandler, true);
    keyHandler = null;
  }
  if (activeBackdrop) {
    activeBackdrop.remove();
    activeBackdrop = null;
  }
  activeItems = [];
  activeIndex = 0;
}

function renderStage(
  stage: HTMLElement,
  titleEl: HTMLElement,
  counterEl: HTMLElement,
  openLink: HTMLAnchorElement,
  downloadLink: HTMLAnchorElement,
  prevBtn: HTMLButtonElement,
  nextBtn: HTMLButtonElement,
): void {
  const item = activeItems[activeIndex];
  if (!item) return;

  titleEl.textContent = item.name || (item.kind === 'pdf' ? 'PDF Document' : 'Image');
  counterEl.textContent = activeItems.length > 1 ? `${activeIndex + 1} / ${activeItems.length}` : '';
  counterEl.hidden = activeItems.length <= 1;

  openLink.href = item.inlineUrl ?? item.url;
  downloadLink.href = item.url;
  downloadLink.setAttribute('download', item.name || 'attachment');

  prevBtn.hidden = activeItems.length <= 1;
  nextBtn.hidden = activeItems.length <= 1;
  prevBtn.disabled = activeIndex === 0;
  nextBtn.disabled = activeIndex >= activeItems.length - 1;

  stage.replaceChildren();

  if (item.kind === 'pdf') {
    const frame = createEl('iframe', 'ic-lightbox-pdf', {
      src: item.inlineUrl ?? item.url,
      title: item.name || 'PDF Preview',
    }) as HTMLIFrameElement;
    stage.appendChild(frame);
    return;
  }

  const img = createEl('img', 'ic-lightbox-img', {
    src: item.inlineUrl ?? item.url,
    alt: item.name || 'Image attachment',
  }) as HTMLImageElement;
  img.title = 'Click to toggle zoom';
  img.addEventListener('click', (e) => {
    e.stopPropagation();
    img.classList.toggle('is-zoomed');
  });
  stage.appendChild(img);
}

export function openAttachmentLightbox(items: LightboxItem[], startIndex = 0): void {
  if (items.length === 0) return;
  closeAttachmentLightbox();

  activeItems = items;
  activeIndex = Math.max(0, Math.min(startIndex, items.length - 1));

  const titleEl = createEl('span', 'ic-lightbox-title');
  const counterEl = createEl('span', 'ic-lightbox-counter');
  const titleGroup = createEl('div', 'ic-lightbox-title-group', {}, [titleEl, counterEl]);

  const openLink = createEl(
    'a',
    'ic-lightbox-btn',
    {
      target: '_blank',
      rel: 'noopener noreferrer',
      title: 'Open in new tab',
      'aria-label': 'Open in new tab',
    },
    ['↗'],
  ) as HTMLAnchorElement;

  const downloadLink = createEl(
    'a',
    'ic-lightbox-btn',
    {
      target: '_blank',
      rel: 'noopener noreferrer',
      title: 'Download',
      'aria-label': 'Download',
    },
    ['↓'],
  ) as HTMLAnchorElement;

  const closeBtn = createEl(
    'button',
    'ic-lightbox-btn ic-lightbox-close',
    { type: 'button', title: 'Close (Esc)', 'aria-label': 'Close preview' },
    ['✕'],
  ) as HTMLButtonElement;
  closeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeAttachmentLightbox();
  });

  const topBar = createEl('div', 'ic-lightbox-topbar', {}, [
    titleGroup,
    createEl('div', 'ic-lightbox-actions', {}, [openLink, downloadLink, closeBtn]),
  ]);

  const stage = createEl('div', 'ic-lightbox-stage');

  const prevBtn = createEl(
    'button',
    'ic-lightbox-nav ic-lightbox-prev',
    { type: 'button', title: 'Previous (←)', 'aria-label': 'Previous attachment' },
    ['‹'],
  ) as HTMLButtonElement;
  const nextBtn = createEl(
    'button',
    'ic-lightbox-nav ic-lightbox-next',
    { type: 'button', title: 'Next (→)', 'aria-label': 'Next attachment' },
    ['›'],
  ) as HTMLButtonElement;

  const sync = (): void =>
    renderStage(stage, titleEl, counterEl, openLink, downloadLink, prevBtn, nextBtn);

  prevBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeIndex > 0) {
      activeIndex--;
      sync();
    }
  });
  nextBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeIndex < activeItems.length - 1) {
      activeIndex++;
      sync();
    }
  });

  const body = createEl('div', 'ic-lightbox-body', {}, [prevBtn, stage, nextBtn]);
  const backdrop = createEl(
    'div',
    BACKDROP_CLASS,
    {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': 'Attachment preview',
      'data-ic-owned': 'true',
    },
    [topBar, body],
  );

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target === body || e.target === stage) {
      closeAttachmentLightbox();
    }
  });

  keyHandler = (e: KeyboardEvent): void => {
    if (!isAttachmentLightboxOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeAttachmentLightbox();
      return;
    }
    if (e.key === 'ArrowLeft' && activeIndex > 0) {
      e.preventDefault();
      e.stopImmediatePropagation();
      activeIndex--;
      sync();
      return;
    }
    if (e.key === 'ArrowRight' && activeIndex < activeItems.length - 1) {
      e.preventDefault();
      e.stopImmediatePropagation();
      activeIndex++;
      sync();
    }
  };
  document.addEventListener('keydown', keyHandler, true);

  document.body.appendChild(backdrop);
  activeBackdrop = backdrop;
  sync();
}
