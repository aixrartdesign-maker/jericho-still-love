import { chromium } from '/usr/local/lib/node_modules/playwright/index.mjs';
import { ICONS } from './set.js';
const cell = (k, n) => `<div class="c"><svg viewBox="0 0 24 24" width="${n}" height="${n}">${ICONS[k]}</svg></div>`;
const html = `<body style="margin:0;background:#2a2119;--bgc:#2a2119;color:#e3b857;font-family:sans-serif"><div style="display:flex;gap:30px;padding:24px;justify-content:center">${Object.keys(ICONS).map((k) => cell(k, 110)).join('')}</div><div style="display:flex;gap:46px;padding:10px;justify-content:center">${Object.keys(ICONS).map((k) => cell(k, 26)).join('')}</div></body>`;
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 900, height: 230 } }); await p.setContent(html); await p.screenshot({ path: 'prev.png' }); await b.close();
