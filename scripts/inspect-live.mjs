import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const shotsDir = path.join(rootDir, 'debug-shots');
fs.mkdirSync(shotsDir, { recursive: true });

const shouldReloadExt = process.argv.includes('--reload-ext');
const shouldReloadPage = process.argv.includes('--reload') || shouldReloadExt;

const browser = await chromium.connectOverCDP('http://127.0.0.1:9222');
const context = browser.contexts()[0];
if (!context) {
  console.error('[inspect:live] No browser context found on port 9222.');
  process.exit(1);
}

if (shouldReloadExt) {
  const extPage = await context.newPage();
  await extPage.goto('chrome://extensions/', { waitUntil: 'domcontentloaded' });
  await extPage.waitForTimeout(500);
  await extPage.evaluate(async () => {
    const dev = chrome.developerPrivate;
    if (!dev) return;
    await dev.updateProfileConfiguration({ inDeveloperMode: true });
    const exts = await dev.getExtensionsInfo();
    const mine = exts.find((e) => e.name.includes('Inbox Classic'));
    if (mine) {
      await dev.reload(mine.id, { failQuietly: false });
    }
  });
  await extPage.waitForTimeout(1200);
  await extPage.close();
  console.log('[inspect:live] Reloaded extension via developerPrivate');
}

const gmailPage = context.pages().find((p) => p.url().includes('mail.google.com'));
if (!gmailPage) {
  console.error('[inspect:live] No mail.google.com tab open.');
  console.log(
    'Open pages:',
    context.pages().map((p) => p.url()),
  );
  process.exit(1);
}

await gmailPage.bringToFront();

if (shouldReloadPage) {
  await gmailPage.reload({ waitUntil: 'domcontentloaded' });
  await gmailPage.waitForSelector('.ic-fab-stack', { timeout: 12000 }).catch(() => {});
  await gmailPage.waitForTimeout(1000);
}

const diagnostics = await gmailPage.evaluate(() => {
  return window.__inboxClassicDiagnostics?.() ?? null;
});

const styleAudit = await gmailPage.evaluate(() => {
  const sample = (sel, limit = 8) =>
    Array.from(document.querySelectorAll(sel))
      .slice(0, limit)
      .map((el) => {
        const cs = getComputedStyle(el);
        return {
          tag: el.tagName,
          className: el.className,
          text: (el.textContent ?? '').trim().slice(0, 40),
          color: cs.color,
          textShadow: cs.textShadow,
          backgroundColor: cs.backgroundColor,
          backgroundImage: cs.backgroundImage !== 'none' ? cs.backgroundImage.slice(0, 80) : 'none',
          filter: cs.filter,
          opacity: cs.opacity,
          display: cs.display,
        };
      });

  return {
    url: location.href,
    htmlClasses: document.documentElement.className,
    sidebarNavRows: sample('.aeN .aim .TO .nU a, .aeN .aim .TO .n0', 10),
    sidebarUserLabels: sample('.zw .TO .nU a, .zw .TO .n0', 8),
    sidebarTitles: sample('.aAv, .aAw span, .CJ, .CK', 6),
    sidebarIcons: sample('.aeN .qj', 10),
    leftRail: sample('.aeN.WR.a6o.anZ [role="button"], .aeN.WR.a6o.anZ span', 6),
    bundleRows: sample('tr.ic-bundle-row', 8),
  };
});

console.log('=== LIVE DIAGNOSTICS ===');
console.log(JSON.stringify(diagnostics, null, 2));
console.log('=== COMPUTED STYLE AUDIT ===');
console.log(JSON.stringify(styleAudit, null, 2));

const wasDark = await gmailPage.evaluate(() => document.documentElement.classList.contains('ic-dark-mode'));

// Light mode screenshot
if (wasDark) {
  await gmailPage.evaluate(() => document.documentElement.classList.remove('ic-dark-mode'));
  await gmailPage.waitForTimeout(250);
}
const lightPath = path.join(shotsDir, 'live-light.png');
await gmailPage.screenshot({ path: lightPath });
console.log('[inspect:live] Saved:', lightPath);

// Dark mode screenshot
await gmailPage.evaluate(() => document.documentElement.classList.add('ic-dark-mode'));
await gmailPage.waitForTimeout(250);
const darkPath = path.join(shotsDir, 'live-dark.png');
await gmailPage.screenshot({ path: darkPath });
console.log('[inspect:live] Saved:', darkPath);

// Restore prior dark mode state
if (!wasDark) {
  await gmailPage.evaluate(() => document.documentElement.classList.remove('ic-dark-mode'));
}

await browser.close();
