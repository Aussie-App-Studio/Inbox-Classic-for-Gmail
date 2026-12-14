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

> **Optional Gmail Tip for Classic Bundles:** In Gmail **Settings → Inbox**, uncheck Gmail's native *Promotions*, *Social*, and *Updates* category tabs so those categories flow into your main Inbox as classic expandable inline bundles.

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
