import './styles/tokens.css';
import './styles/header.css';
import './styles/sidebar.css';
import './styles/list.css';
import './styles/bundles.css';
import './styles/reminders.css';
import './styles/calendar.css';
import './styles/highlights.css';
import './styles/thumbnails.css';
import './styles/inline-card.css';
import './styles/someday-and-saved.css';
import './styles/trips.css';
import './styles/now-shelf.css';
import './styles/command-palette.css';
import './styles/triage-flow.css';
import './styles/fab.css';
import './styles/dark-mode.css';

import { DEFAULT_OPTIONS } from '../shared/defaults';
import { loadOptions, onOptionsChanged } from '../shared/storage';
import type { ExtensionOptions, RuntimeMessage } from '../shared/types';
import { initAvatarStore, syncAvatars } from './avatars';
import {
  bindBundleBridge,
  bindCategoryDrops,
  clearExpandedBundles,
  requestSmartCategories,
  syncBundles,
} from './bundles';
import { syncCalendarCards } from './calendar';
import { bindCommandPalette } from './command-palette';
import {
  bindSentBridge,
  bindSentContactWatcher,
  initContactsStore,
  syncContactsFromSentView,
} from './contacts';
import { initDarkModeEarly, setThemeMode } from './dark-mode';
import { syncDateGroups } from './dates';
import { syncFab } from './fab';
import { bindHeaderShortcuts, syncHeader } from './header';
import { syncHighlights } from './highlights';
import { bindInlineCardExpand, collapseInlineCard, syncEmailViewMode } from './inline-card';
import { initInstanceGuard, isInstanceActive } from './instance';
import { initLabelSections } from './label-sections';
import { syncNowShelf } from './now-shelf';
import { initRemindersStore, syncReminders } from './reminders';
import { bindRowHoverActions, syncConversationEnhancements } from './row-actions';
import { DomScheduler } from './scheduler';
import { runDiagnostics } from './selectors';
import { bindSenderMiniCard, initVipStore, syncVipRowBadges } from './sender-card';
import { syncSidebar } from './sidebar';
import { initSomedayAndSaved } from './someday-and-saved';
import { initThreadPreviewBridge } from './thread-preview';
import { syncThumbnails } from './thumbnails';
import { bindTriageFlow, syncTriageHeaderButton } from './triage-flow';
import { syncTrips } from './trips';

initInstanceGuard();
initDarkModeEarly();

let currentOptions: ExtensionOptions = { ...DEFAULT_OPTIONS };
const scheduler = new DomScheduler();

function applyOptionClasses(opts: ExtensionOptions): void {
  const root = document.documentElement;
  setThemeMode(opts.themeMode);
  root.classList.toggle('ic-show-avatars', opts.showAvatars);
  root.classList.toggle('ic-hide-row-dates', opts.hideRowDates);
  root.classList.toggle('ic-trash-on-sweep', opts.trashOnSweep);
  root.classList.toggle('ic-hide-ai', opts.hideAiInbox);
  root.classList.toggle('ic-hide-all-mail', opts.hideAllMail);
  root.classList.toggle('ic-hide-meet-chat', opts.hideMeetChat);
  root.classList.toggle('ic-email-bundling', opts.emailBundling);
}

function runPass(): void {
  if (!isInstanceActive()) return;
  const reschedule = (): void => scheduler.schedule();
  syncHeader(currentOptions);
  syncTriageHeaderButton();
  syncSidebar(currentOptions, reschedule);
  requestSmartCategories(currentOptions);
  syncBundles(currentOptions, reschedule);
  syncTrips();
  syncNowShelf(reschedule);
  syncDateGroups(currentOptions);
  syncAvatars(currentOptions);
  syncVipRowBadges();
  syncReminders(currentOptions, reschedule);
  syncCalendarCards();
  syncHighlights();
  syncThumbnails(currentOptions);
  syncContactsFromSentView(reschedule);
  syncConversationEnhancements();
  syncFab(() => currentOptions, reschedule);
}

scheduler.add(runPass);

// Expose DevTools diagnostics helper
declare global {
  interface Window {
    __inboxClassicDiagnostics?: () => ReturnType<typeof runDiagnostics>;
  }
}
window.__inboxClassicDiagnostics = runDiagnostics;

// Respond to popup Diagnostics requests without reloading the page
if (typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  chrome.runtime.onMessage.addListener((msg: RuntimeMessage, _sender, sendResponse) => {
    if (!isInstanceActive()) return false;
    if (msg?.type === 'RUN_DIAGNOSTICS') {
      sendResponse({ ok: true, report: runDiagnostics() });
      return false;
    }
    return false;
  });
}

async function bootstrap(): Promise<void> {
  if (!isInstanceActive()) return;

  const reschedule = (): void => scheduler.schedule();
  await Promise.all([
    initAvatarStore(),
    initLabelSections(reschedule),
    initRemindersStore(reschedule),
    initContactsStore(reschedule),
    initSomedayAndSaved(reschedule),
    initVipStore(reschedule),
  ]);
  currentOptions = await loadOptions();
  applyOptionClasses(currentOptions);

  onOptionsChanged((next) => {
    if (!isInstanceActive()) return;
    currentOptions = next;
    applyOptionClasses(currentOptions);
    syncEmailViewMode(currentOptions.emailViewMode);
    scheduler.schedule();
  });

  window.addEventListener('hashchange', () => {
    clearExpandedBundles();
    collapseInlineCard();
  });

  initThreadPreviewBridge();
  bindBundleBridge(reschedule);
  bindCategoryDrops();
  bindSentBridge(reschedule);
  bindSentContactWatcher(reschedule);
  bindHeaderShortcuts(() => currentOptions);
  bindCommandPalette(() => currentOptions);
  bindInlineCardExpand(() => currentOptions);
  bindRowHoverActions(() => currentOptions);
  bindTriageFlow();
  bindSenderMiniCard();
  scheduler.start();
}

void bootstrap();
