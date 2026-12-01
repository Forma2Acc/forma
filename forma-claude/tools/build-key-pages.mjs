#!/usr/bin/env node
/**
 * Static key pages generator (§4.2).
 * Zero framework runtime, zero external requests except the API.
 * Outputs:
 *   dist/key-pages/get-key/index.html
 *   dist/key-pages/get-key/checkpoint/index.html
 *   dist/key-pages/get-key/success/index.html
 *   dist/key-pages/get-key/expired/index.html
 *   dist/key-pages/get-key/revoked/index.html
 *   dist/key-pages/download/index.html
 *   dist/key-pages/error/index.html
 *   dist/key-pages/404.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  keyPage,
  stepPage,
  resultPage,
  expiredPage,
  revokedPage,
  downloadPage,
  errorPage,
  notFoundPage,
} from '../server/pages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, '..', 'dist', 'key-pages');

const files = [
  ['get-key/index.html', keyPage({ checkpoint: 'linkvertise', steps: 2 })],
  ['get-key/checkpoint/index.html', stepPage({ completedSteps: 1, totalSteps: 2, nextUrl: '/get-key/start' })],
  [
    'get-key/success/index.html',
    resultPage('FORMA1.eyJ2IjoxLCJpZCI6InByZXZpZXcta2V5In0.c2lnbmF0dXJlLXByZXZpZXctb25seQ', {
      expiresAt: Date.now() + 5 * 3600_000,
      installation: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      tier: 'Standard',
    }),
  ],
  ['get-key/expired/index.html', expiredPage()],
  ['get-key/revoked/index.html', revokedPage()],
  ['download/index.html', downloadPage({ version: '2.1.15' })],
  ['error/index.html', errorPage('The license service could not be reached.', 'Retry in a few seconds.')],
  ['404.html', notFoundPage()],
];

for (const [rel, html] of files) {
  const dest = path.join(OUT_DIR, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, html, 'utf8');
}

console.log(`Generated ${files.length} static key pages in ${OUT_DIR}`);
