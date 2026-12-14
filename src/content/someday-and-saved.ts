import { createEl } from './dom';
import { createDoneIcon, createSavedIcon, createSomedayIcon } from './icons';
import { showToast } from './toast';

export interface SomedayItem {
  id: string;
  subject: string;
  sender: string;
  savedAt: number;
}

export interface SavedLinkItem {
  id: string;
  title: string;
  url: string;
  savedAt: number;
}

const SOMEDAY_KEY = 'icSomedayItems';
const SAVED_KEY = 'icSavedLinks';
const DRAWER_ID = 'ic-collection-drawer-backdrop';

let somedayItems: SomedayItem[] = [];
let savedLinks: SavedLinkItem[] = [];
let initialized = false;
let activeDrawerKeyHandler: ((e: KeyboardEvent) => void) | null = null;
let onCollectionsChange: (() => void) | null = null;

export function getSomedayItems(): readonly SomedayItem[] {
  return somedayItems;
}

export function getSavedLinks(): readonly SavedLinkItem[] {
  return savedLinks;
}

async function persistSomeday(next: SomedayItem[]): Promise<void> {
  somedayItems = next;
  onCollectionsChange?.();
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  try {
    await chrome.storage.local.set({ [SOMEDAY_KEY]: next });
  } catch {
    // Ignore storage error
  }
}

async function persistSaved(next: SavedLinkItem[]): Promise<void> {
  savedLinks = next;
  onCollectionsChange?.();
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
  try {
    await chrome.storage.local.set({ [SAVED_KEY]: next });
  } catch {
    // Ignore storage error
  }
}

export async function initSomedayAndSaved(onChange?: () => void): Promise<void> {
  if (onChange) onCollectionsChange = onChange;
  if (initialized || typeof chrome === 'undefined' || !chrome.storage?.local) return;
  initialized = true;
  try {
    const res = await chrome.storage.local.get([SOMEDAY_KEY, SAVED_KEY]);
    if (Array.isArray(res[SOMEDAY_KEY])) somedayItems = res[SOMEDAY_KEY] as SomedayItem[];
    if (Array.isArray(res[SAVED_KEY])) savedLinks = res[SAVED_KEY] as SavedLinkItem[];
  } catch {
    // Ignore storage error
  }
}

export async function saveToSomeday(item: Omit<SomedayItem, 'savedAt'>): Promise<void> {
  const next = [
    { ...item, savedAt: Date.now() },
    ...somedayItems.filter((x) => x.id !== item.id),
  ];
  await persistSomeday(next);
  showToast('Moved to Someday');
}

export async function removeFromSomeday(id: string): Promise<void> {
  await persistSomeday(somedayItems.filter((x) => x.id !== id));
}

export async function saveLinkItem(title: string, rawUrl: string): Promise<SavedLinkItem | null> {
  const trimmedUrl = rawUrl.trim();
  if (!trimmedUrl) return null;
  const normalizedUrl = /^https?:\/\//i.test(trimmedUrl) ? trimmedUrl : `https://${trimmedUrl}`;
  const item: SavedLinkItem = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: title.trim() || normalizedUrl.replace(/^https?:\/\//i, ''),
    url: normalizedUrl,
    savedAt: Date.now(),
  };
  await persistSaved([item, ...savedLinks]);
  showToast('Saved for later');
  return item;
}

export async function removeSavedLink(id: string): Promise<void> {
  await persistSaved(savedLinks.filter((x) => x.id !== id));
}

export function closeCollectionDrawer(): void {
  if (activeDrawerKeyHandler) {
    document.removeEventListener('keydown', activeDrawerKeyHandler);
    activeDrawerKeyHandler = null;
  }
  document.getElementById(DRAWER_ID)?.remove();
}

export function openSomedayDrawer(): void {
  closeCollectionDrawer();

  const headerIcon = createEl('span', 'ic-drawer-icon ic-drawer-icon-someday', {}, [createSomedayIcon(22)]);
  const header = createEl('div', 'ic-drawer-header', {}, [
    headerIcon,
    createEl('div', 'ic-drawer-title', {}, ['Someday']),
    createEl('button', 'ic-drawer-close', { type: 'button', 'aria-label': 'Close' }, ['✕']),
  ]);
  header.querySelector('.ic-drawer-close')?.addEventListener('click', closeCollectionDrawer);

  const list = createEl('div', 'ic-drawer-list');
  const render = (): void => {
    list.replaceChildren();
    if (somedayItems.length === 0) {
      list.appendChild(
        createEl('div', 'ic-drawer-empty', {}, [
          'Nothing in Someday yet. Open any email card and click Someday to park low-urgency items here.',
        ]),
      );
      return;
    }
    for (const item of somedayItems) {
      const openBtn = createEl('button', 'ic-drawer-item-main', { type: 'button' }, [
        createEl('div', 'ic-drawer-item-title', {}, [item.subject || '(No subject)']),
        createEl('div', 'ic-drawer-item-sub', {}, [item.sender || '']),
      ]);
      openBtn.addEventListener('click', () => {
        closeCollectionDrawer();
        window.location.hash = `#all/${item.id}`;
      });

      const doneBtn = createEl(
        'button',
        'ic-drawer-item-done',
        { type: 'button', title: 'Remove from Someday (email stays archived in All Mail)', 'aria-label': 'Remove from Someday' },
        [createDoneIcon(18)],
      );
      doneBtn.addEventListener('click', () => {
        void removeFromSomeday(item.id).then(render);
      });

      list.appendChild(createEl('div', 'ic-drawer-item', {}, [openBtn, doneBtn]));
    }
  };
  render();

  const panel = createEl('div', 'ic-drawer-panel', { role: 'dialog', 'aria-label': 'Someday' }, [header, list]);
  panel.addEventListener('click', (e) => e.stopPropagation());

  const backdrop = createEl('div', 'ic-drawer-backdrop', { id: DRAWER_ID, 'data-ic-owned': 'true' }, [panel]);
  backdrop.addEventListener('click', closeCollectionDrawer);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeCollectionDrawer();
    }
  };
  activeDrawerKeyHandler = onKey;
  document.addEventListener('keydown', onKey);

  document.body.appendChild(backdrop);
}

export function openSavedDrawer(): void {
  closeCollectionDrawer();

  const headerIcon = createEl('span', 'ic-drawer-icon ic-drawer-icon-saved', {}, [createSavedIcon(22)]);
  const header = createEl('div', 'ic-drawer-header', {}, [
    headerIcon,
    createEl('div', 'ic-drawer-title', {}, ['Saved']),
    createEl('button', 'ic-drawer-close', { type: 'button', 'aria-label': 'Close' }, ['✕']),
  ]);
  header.querySelector('.ic-drawer-close')?.addEventListener('click', closeCollectionDrawer);

  const urlInput = createEl('input', 'ic-drawer-input', {
    type: 'text',
    placeholder: 'Paste a link to save for later…',
    'aria-label': 'Link URL',
  }) as HTMLInputElement;
  const addBtn = createEl('button', 'ic-drawer-add-btn', { type: 'submit' }, ['Save']);
  const form = createEl('form', 'ic-drawer-form', {}, [urlInput, addBtn]);

  const list = createEl('div', 'ic-drawer-list');
  const render = (): void => {
    list.replaceChildren();
    if (savedLinks.length === 0) {
      list.appendChild(
        createEl('div', 'ic-drawer-empty', {}, ['No saved links yet. Paste any URL above to save it for later.']),
      );
      return;
    }
    for (const item of savedLinks) {
      const openBtn = createEl('button', 'ic-drawer-item-main', { type: 'button' }, [
        createEl('div', 'ic-drawer-item-title', {}, [item.title]),
        createEl('div', 'ic-drawer-item-sub', {}, [item.url]),
      ]);
      openBtn.addEventListener('click', () => {
        window.open(item.url, '_blank', 'noopener,noreferrer');
      });

      const doneBtn = createEl(
        'button',
        'ic-drawer-item-done',
        { type: 'button', title: 'Mark done & remove saved link', 'aria-label': 'Remove saved link' },
        [createDoneIcon(18)],
      );
      doneBtn.addEventListener('click', () => {
        void removeSavedLink(item.id).then(render);
      });

      list.appendChild(createEl('div', 'ic-drawer-item', {}, [openBtn, doneBtn]));
    }
  };
  render();

  for (const type of ['keydown', 'keyup', 'keypress'] as const) {
    urlInput.addEventListener(type, (e) => {
      if ((e as KeyboardEvent).key !== 'Escape') e.stopPropagation();
    });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = urlInput.value.trim();
    if (!val) return;
    urlInput.value = '';
    void saveLinkItem('', val).then(render);
  });

  const panel = createEl('div', 'ic-drawer-panel', { role: 'dialog', 'aria-label': 'Saved' }, [
    header,
    form,
    list,
  ]);
  panel.addEventListener('click', (e) => e.stopPropagation());

  const backdrop = createEl('div', 'ic-drawer-backdrop', { id: DRAWER_ID, 'data-ic-owned': 'true' }, [panel]);
  backdrop.addEventListener('click', closeCollectionDrawer);

  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeCollectionDrawer();
    }
  };
  activeDrawerKeyHandler = onKey;
  document.addEventListener('keydown', onKey);

  document.body.appendChild(backdrop);
  urlInput.focus();
}
