'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const PUBLIC_FILES = ['index.html', 'styles.css', 'data.js', 'app.js', 'MVP_ПРОЄКТУ.md'];

if (fs.existsSync(DIST)) {
  fs.rmSync(DIST, { recursive: true, force: true });
}
fs.mkdirSync(DIST, { recursive: true });

for (const file of PUBLIC_FILES) {
  const src = path.join(ROOT, file);
  const dest = path.join(DIST, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required web file: ${file}`);
  }
  fs.copyFileSync(src, dest);
}

const headersContent = [
  '/*',
  '  X-Content-Type-Options: nosniff',
  '  Referrer-Policy: strict-origin-when-cross-origin',
  '  X-Frame-Options: SAMEORIGIN',
  ''
].join('\n');

fs.writeFileSync(path.join(DIST, '_headers'), headersContent, 'utf8');
console.log(`Built Cloudflare Pages bundle in dist/ (${PUBLIC_FILES.length + 1} files)`);
