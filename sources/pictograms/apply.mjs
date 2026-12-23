import fs from 'node:fs'; import { ICONS } from './set.js';
for (const [src, dst] of [['/home/user/poster/poster6b.html', '/home/user/poster/poster6b.html'], ['/home/user/poster/poster7.html', '/home/user/poster/poster7.html']]) {
  let s = fs.readFileSync(src, 'utf8');
  for (const k of Object.keys(ICONS)) {
    const re = new RegExp(`<g id="g-${k}"[\\s\\S]*?</g>(?=\\s*\\n)`); if (!re.test(s)) throw new Error(k + ' ' + src);
    s = s.replace(re, `<g id="g-${k}"><g transform="scale(2)">${ICONS[k].replaceAll('fill="var(--bgc)"', 'style="fill:var(--bgc)"')}</g></g>`);
  }
  if (!s.includes('--bgc')) throw new Error('bgc');
  s = s.replace('.ic svg { width:26px; height:26px; display:block; }', '.ic svg { width:26px; height:26px; display:block; --bgc:#221a12; }');
  fs.writeFileSync(dst, s); console.log('ok', dst);
}
