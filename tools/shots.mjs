// Screenshot the stage at fixed loop times to check orientation, framing and the glitch passes.
// Usage: npm i -D playwright && npx playwright install chromium && node tools/shots.mjs http://localhost:5173 "0.5,2.0,3.2" [extra query like nose=-z]
import { chromium } from 'playwright';
const base = process.argv[2] || 'http://localhost:5173';
const times = (process.argv[3] || '0.5,2.0,3.2').split(',');
const extra = process.argv[4] ? '&' + process.argv[4] : '';
const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 752, height: 948 }, deviceScaleFactor: 1 });
const logs = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) logs.push(m.text()); }); p.on('pageerror', e => logs.push('PAGEERROR ' + e.message));
for (const t of times) {
  await p.goto(`${base}/?t=${t}${extra}`);
  await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  await p.waitForTimeout(600);
  await (await p.$('#stage')).screenshot({ path: `shot_${t}.png` });
  console.log('saved', `shot_${t}.png`);
}
console.log(logs.length ? 'LOGS:\n' + logs.slice(0, 20).join('\n') : 'no console errors');
await b.close();
