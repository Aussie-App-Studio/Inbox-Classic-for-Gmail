import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
const isWatch = process.argv.includes('--watch');

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function runBuild() {
  fs.mkdirSync(distDir, { recursive: true });
  copyDir(publicDir, distDir);

  const watchOption = isWatch ? {} : null;

  // 1. Content script (IIFE) + bundled content.css
  await build({
    root: rootDir,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: isWatch ? 'inline' : false,
      minify: !isWatch,
      watch: watchOption,
      cssCodeSplit: false,
      lib: {
        entry: path.resolve(rootDir, 'src/content/main.ts'),
        name: 'InboxClassicContent',
        formats: ['iife'],
        fileName: () => 'content.js',
      },
      rollupOptions: {
        output: {
          assetFileNames: (assetInfo) => {
            if (assetInfo.name?.endsWith('.css')) return 'content.css';
            return 'assets/[name][extname]';
          },
        },
      },
    },
  });

  // 2. MAIN-world Gmail category bridge (IIFE)
  await build({
    root: rootDir,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: isWatch ? 'inline' : false,
      minify: !isWatch,
      watch: watchOption,
      lib: {
        entry: path.resolve(rootDir, 'src/page/gmail-bridge.ts'),
        name: 'InboxClassicBridge',
        formats: ['iife'],
        fileName: () => 'gmail-bridge.js',
      },
    },
  });

  // 3. Background service worker (ES module)
  await build({
    root: rootDir,
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: isWatch ? 'inline' : false,
      minify: !isWatch,
      watch: watchOption,
      lib: {
        entry: path.resolve(rootDir, 'src/background/service-worker.ts'),
        formats: ['es'],
        fileName: () => 'service-worker.js',
      },
    },
  });

  // 3. Extension Popup UI (HTML + JS + CSS)
  await build({
    root: path.resolve(rootDir, 'src'),
    base: './',
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      sourcemap: isWatch ? 'inline' : false,
      minify: !isWatch,
      watch: watchOption,
      rollupOptions: {
        input: {
          popup: path.resolve(rootDir, 'src/popup/index.html'),
        },
      },
    },
  });

  if (isWatch) {
    console.log('[Inbox Classic] Watching for changes -> dist/');
  } else {
    console.log('[Inbox Classic] Built MV3 extension -> dist/');
  }
}

runBuild().catch((err) => {
  console.error(err);
  process.exit(1);
});
