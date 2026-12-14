import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const profileDir = path.join(rootDir, '.dev-profile');

const BROWSER_CANDIDATES = [
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
  `${process.env.LOCALAPPDATA ?? ''}\\BraveSoftware\\Brave-Browser\\Application\\brave.exe`,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  `${process.env.LOCALAPPDATA ?? ''}\\Google\\Chrome\\Application\\chrome.exe`,
];

const browserPath = BROWSER_CANDIDATES.find((p) => p && fs.existsSync(p));
if (!browserPath) {
  console.error('[Inbox Classic] No Brave or Chrome executable found.');
  process.exit(1);
}

if (!fs.existsSync(distDir)) {
  console.error('[Inbox Classic] dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

fs.mkdirSync(profileDir, { recursive: true });

const args = [
  '--remote-debugging-port=9222',
  `--user-data-dir=${profileDir}`,
  `--disable-extensions-except=${distDir}`,
  `--load-extension=${distDir}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--window-size=1440,940',
  'https://mail.google.com/mail/u/0/#inbox',
];

console.log(`[Inbox Classic] Launching dev browser: ${browserPath}`);
console.log(`[Inbox Classic] Profile: ${profileDir}`);
console.log(`[Inbox Classic] Extension: ${distDir}`);

const child = spawn(browserPath, args, {
  stdio: 'inherit',
  windowsHide: false,
});

child.on('exit', (code) => {
  console.log(`[Inbox Classic] Dev browser exited (${code ?? 0}).`);
  process.exit(code ?? 0);
});
