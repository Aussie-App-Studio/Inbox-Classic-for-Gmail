export type ReminderTreatment = 'containing-word' | 'all' | 'none';
export type QuickReminderMode = 'gmail-sync' | 'local';
export type ThemeMode = 'light' | 'dark' | 'auto';
export type EmailViewMode = 'smart' | 'inline' | 'side' | 'full';

export interface ExtensionOptions {
  /** One-click Classic Google Inbox preset */
  classicPreset: boolean;
  /** 2-layer Dark Mode (legacy boolean kept in sync with themeMode) */
  darkMode: boolean;
  /** 3-way Theme Mode: Light, Dark, or Auto (Follow OS) */
  themeMode: ThemeMode;
  /** Group inbox rows by Today / Yesterday / This week / etc. */
  dateGrouping: boolean;
  /** Hide per-row dates (classic Inbox relied on date headers) */
  hideRowDates: boolean;
  /** Show Trash button beside Sweep check mark on date headings */
  trashOnSweep: boolean;
  /** Show classic Pinned-only switch in the top header */
  pinnedToggle: boolean;
  /** Classic Inbox hover actions: Pin, Snooze, Trash, Done, More */
  rowHoverActions: boolean;
  /** Hide Gmail AI / Gemini clutter in sidebar and chrome */
  hideAiInbox: boolean;
  /** Hide All Mail in left menu (Done takes its place) */
  hideAllMail: boolean;
  /** Hide Meet & Chat side rail if unused */
  hideMeetChat: boolean;
  /** Which self-emails count as reminders */
  reminderTreatment: ReminderTreatment;
  /** Whether 1-line quick reminders send via Gmail or stay local */
  quickReminderMode: QuickReminderMode;
  /** Phase 2/3 options stored cleanly from day 1 */
  emailBundling: boolean;
  bundleSingleEmails: boolean;
  bundleInToday: boolean;
  bundlePurchases: boolean;
  bundleTravel: boolean;
  bundleFinance: boolean;
  bundleQuietHours: boolean;
  showAvatars: boolean;
  gravatar: boolean;
  photoThumbnails: boolean;
  /** How individual email chains open: inline card, right side pane, or full Gmail page */
  emailViewMode: EmailViewMode;
  /** Legacy boolean kept in sync with emailViewMode !== 'full' */
  inlineCardExpand: boolean;
}

export interface SelectorCheckResult {
  id: string;
  feature: string;
  selector: string;
  matched: boolean;
  count: number;
  skipped: boolean;
  note?: string;
}

export interface DiagnosticsReport {
  url: string;
  hash: string;
  viewId: string;
  viewTitle: string;
  timestamp: number;
  passed: number;
  failed: number;
  skipped: number;
  checks: SelectorCheckResult[];
}

export interface LabelSectionState {
  bundledLabels: Record<string, string[]>;
  unbundledCategories: Record<string, string[]>;
  bundledCollapsed: boolean;
  unbundledCollapsed: boolean;
}

export type RuntimeMessage =
  | { type: 'GET_OPTIONS' }
  | { type: 'SAVE_OPTIONS'; options: Partial<ExtensionOptions> }
  | { type: 'RUN_DIAGNOSTICS' }
  | { type: 'FETCH_BIMI_LOGO'; domain: string };

export type ViewId =
  | 'inbox'
  | 'pinned'
  | 'snoozed'
  | 'done'
  | 'drafts'
  | 'sent'
  | 'starred'
  | 'important'
  | 'scheduled'
  | 'all'
  | 'spam'
  | 'trash'
  | 'travel'
  | 'purchases'
  | 'finance'
  | 'social'
  | 'updates'
  | 'forums'
  | 'promotions'
  | 'label'
  | 'search'
  | 'settings';
