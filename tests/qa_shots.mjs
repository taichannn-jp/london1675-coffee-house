// 絞った目視撮影。使い方: node tests/qa_shots.mjs <名前...>  (ローカル配信 8941)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const puppeteer = createRequire(import.meta.url)('/home/hatch/workspace/rec-tools/node_modules/puppeteer');
const OUT = 'recordings/visual-qa'; fs.mkdirSync(OUT, { recursive: true });
const PORT = { width: 390, height: 844, isMobile: true, hasTouch: true };
const LAND = { width: 844, height: 390, isMobile: true, hasTouch: true };
const DESK = { width: 960, height: 540 };
const SHOTS = {
  port_trailer: [PORT, ''], land_trailer: [LAND, ''],
  port_plaza: [PORT, '?qaSlot=1', [0, 14, 0]], land_plaza: [LAND, '?qaSlot=1', [0, 14, 0]],
  desk_plaza: [DESK, '?qaSlot=1', [0, 14, 0]], desk_wharf: [DESK, '?qaSlot=1', [0, 78, Math.PI]],
  desk_king: [DESK, '?qaSlot=10', [64, -8.2, 0]], port_king: [PORT, '?qaSlot=10', [64, -8.2, 0]],
  desk_arch: [DESK, '?qaSlot=1', [-26, 6, -Math.PI / 2 + Math.PI]],
  desk_desk: [DESK, '?qaSlot=8', [64, -2, 0]],
  desk_interior: [DESK, '?qaSlot=1', [-0.2, -3.5, 0.35]], desk_tavern: [DESK, '?qaSlot=6', [-56, -46, 0]],
  desk_print: [DESK, '?qaSlot=3', [-62, 16, 0]],
  desk_night: [DESK, '?qaSlot=5', [0, 14, 0]],
};
const browser = await puppeteer.launch({ executablePath: '/home/hatch/workspace/rec-tools/chrome-linux64/chrome', headless: 'new', protocolTimeout: 300000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--lang=ja-JP'] });
let bad = 0;
for (const name of process.argv.slice(2)) {
  const [vp, q, pos] = SHOTS[name];
  const page = await browser.newPage(); const errs = [];
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('requestfailed', (r) => errs.push(r.url() + ' ' + r.failure()?.errorText));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errs.push(r.status() + ' ' + r.url()); });
  await page.setViewport(vp);
  await page.goto('http://127.0.0.1:8941/index.html' + q, { waitUntil: 'domcontentloaded', timeout: 120000 });
  await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 180000 });
  if (pos) await page.evaluate(([x, z, y]) => { window.__LONDON1675__.setPlayerPos(x, z); window.__LONDON1675__.setCamYaw(y); }, pos);
  await new Promise((r) => setTimeout(r, 2500));
  await page.screenshot({ path: `${OUT}/${name}.png` });
  if (name.endsWith('_trailer')) for (let i = 2; i <= 6; i++) { // トレーラー全6カット
    await page.keyboard.press(' '); await new Promise((r) => setTimeout(r, 1800));
    await page.screenshot({ path: `${OUT}/${name}_${i}.png` });
  }
  console.log(name, 'errors=' + errs.length, errs.slice(0, 3).join(' | '));
  bad += errs.length; await page.close();
}
await browser.close(); process.exit(bad ? 1 : 0);
