# Inbox Classic for Gmail

Bring the calm, focused triage workflow of classic **Google Inbox (2014–2019)** back on top of live Gmail — built from scratch as a lightweight Manifest V3 extension for **Brave, Chrome, Edge, and other Chromium browsers**.

---

## Quick Download & Install (2 Minutes — No Coding Needed)

1. **Download** the latest release zip from the **[Releases page](https://github.com/Aussie-App-Studio/Inbox-Classic-for-Gmail/releases/latest)** (`inbox-classic-for-gmail-v0.1.0.zip`).
2. **Unzip** the downloaded file into a permanent folder on your computer (for example, `Documents/Inbox-Classic-for-Gmail`).
3. Open your browser's extensions page:
   - **Brave:** `brave://extensions`
   - **Chrome:** `chrome://extensions`
   - **Edge:** `edge://extensions`
4. Turn on **Developer mode** (top-right switch).
5. Click **Load unpacked** and select the unzipped folder.
6. Open or refresh **[Gmail](https://mail.google.com)** — you're ready to go!

---

## Setting Up Bundles & Auto-Sorting

Inbox Classic groups related emails into clean, expandable inline bundles directly inside your Inbox. You can set this up in three ways depending on your account:

### 1. Built-in Smart Bundles (Everyone — 30 Seconds)
**Purchases, Travel, Finance, Updates, and Promotions** work automatically out of the box:
1. Open Gmail **Settings** (gear icon) → **See all settings** → **Inbox**.
2. Under **Categories**, uncheck **Promotions**, **Social**, **Updates**, and **Forums** (leaving only **Primary** checked).
3. Click **Save Changes**.

Those categories will now flow straight into your main Inbox as classic expandable bundles.

### 2. Custom Bundles on Free Gmail (Standard Gmail Filters)
Works on **any** Gmail account (no paid subscription needed):
1. Create a Gmail label for the bundle you want (for example, `Newsletters` or `Receipts`).
2. Hover over that label in the left sidebar and click the **`↑`** arrow (or drag it) to move it into **Bundled in the inbox**.
3. Create a Gmail filter in **Settings → Filters and Blocked Addresses → Create a new filter**:
   - Example for Newsletters: **Has the words** `unsubscribe` → **Create filter** → check **Apply the label:** `Newsletters` (leave *Skip the Inbox* **unchecked** so emails appear in the inline bundle!).

### 3. AI Auto-Sorting with Google Workspace Studio *(Optional — Paid Workspace / Education)*
If you use a paid **Google Workspace** (Business / Enterprise) or **Education** account, **Google Workspace Studio** is included at no extra Gemini add-on cost (as long as your admin has Studio & Gemini enabled). *Standard free `@gmail.com` accounts do not include Workspace Studio — use Option 2 (Gmail Filters) instead.*

To auto-sort incoming mail into your custom bundles using Gemini AI:
1. Create your target label in Gmail (e.g. `Newsletters`, `Financial`, `Education`) and move it into **Bundled in the inbox** in the sidebar.
2. Click the **Google Workspace Studio** button in Gmail's top-right header (or visit [studio.workspace.google.com](https://studio.workspace.google.com)).
3. Click **New flow** and describe your sorting rule in plain English, for example:
   - **Starter:** *When I receive an email in Gmail*
   - **Step 1 (Gemini):** *Decide if this email is a newsletter, marketing digest, or mailing list announcement*
   - **Step 2 (Gmail):** *Apply label `Newsletters`* (keep it in Inbox — do not archive)
4. Turn the flow **On**. Every matching email will be labeled server-side by Gemini and automatically grouped into its inline bundle in Inbox Classic.

---

## Key Features

- **Classic Google Inbox Look & Feel:** Per-view colored App Bar, clean card-slice email rows, push-pin toggle, and Today / Yesterday / This week / This month date headers with **Sweep (✓✓)** and quick **Trash**.
- **Smart (Auto) Email Opening (4 Modes):**
  - **Smart (Auto)** *(default)* — Opens automated emails (newsletters, receipts, notifications, OTPs) inline as crisp cards with a prominent **Reply** button, while real human emails and active conversations open straight into Gmail's native composer.
  - **Classic Inbox card (Full Gmail)**, **Inline quick-peek**, or **Right side pane** — switch anytime from the popup or `Ctrl+K`.
- **Inline Expandable Bundles:** Purchases, Travel, Finance, Updates, Promotions, and your own bundled labels with bulk actions and optional quiet hours.
- **Fast Triage & Reading:**
  - Auto-mark as read on inline/side-pane open, collapsed older messages in long threads, 1-click **Unsubscribe** pill, clickable attachment chips + image/PDF lightbox, and clickable 2FA code / order / meeting link highlights.
  - Trackpad swipe right for **Done** / left for **Snooze**, **Send & Done** in Gmail reply boxes, and a Material **Undo** snackbar.
  - **Someday**, **Saved Links**, **Quick Reminders** (FAB), and **Focus Triage Sprint** (`Shift+Space`).
- **3-Way Theme:** Light, Dark (2-layer dark mode with light-mode copy preservation), or Auto (Follow OS).
- **Command Palette (`Ctrl+K`):** Jump to any view/label, switch reading modes or themes, or fall back directly to Gmail search.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Open Command Palette / Quick Search |
| `Shift+Space` | Start Focus Triage Sprint |
| `I` | Toggle Pinned-only view |
| `P` | Pin / Unpin hovered or open email |
| `T` | New Quick Reminder |
| `Z` | Toggle Focus / Zen Mode |
| `J` / `K` or `↓` / `↑` | Step to next / previous email (when card/pane is open) |
| `E` / `S` / `U` / `R` | Done / Snooze / Mark unread / Reply (when card/pane is open) |
| `Esc` | Close open card, side pane, lightbox, or conversation |

---

## Build From Source (Developers)

Requires **Node.js 20+**.

```bash
git clone https://github.com/Aussie-App-Studio/Inbox-Classic-for-Gmail.git
cd Inbox-Classic-for-Gmail
npm install
npm run verify
```

Then open `brave://extensions` (or `chrome://extensions`), enable **Developer mode**, click **Load unpacked**, and select the generated `dist/` folder.
