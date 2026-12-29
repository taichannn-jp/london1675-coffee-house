import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const puppeteer = require('/home/hatch/workspace/rec-tools/node_modules/puppeteer');
const CHROME_PATH = '/home/hatch/workspace/rec-tools/chrome-linux64/chrome';
const BASE_URL = process.env.QA_URL || 'http://127.0.0.1:8941';
const OUT_DIR = path.resolve('recordings/visual-qa');
fs.mkdirSync(OUT_DIR, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-gl=angle', '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader', '--window-size=1280,720', '--mute-audio', '--lang=ja-JP'],
  });
  const consoleErrors = [], pageErrors = [], failedRequests = [];
  const attachErrorWatchers = (page) => {
    page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
    page.on('pageerror', (e) => pageErrors.push(String(e)));
    page.on('requestfailed', (r) => failedRequests.push(`${r.url()} (${r.failure()?.errorText})`));
    page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) failedRequests.push(`${r.status()} ${r.url()}`); });
  };

  try {
    // 1. Desktop 1280x720 visual tour across Trailer, Districts, Interior & Characters
    const page = await browser.newPage();
    attachErrorWatchers(page);
    await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
    await page.goto(BASE_URL + '/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_01_trailer_wharf.png') });

    // Step through trailer shots
    for (let i = 0; i < 4; i++) { await page.keyboard.press(' '); await sleep(900); }
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_02_trailer_plaza.png') });

    // Jump to slot 1 (Coffeehouse & Plaza) for full district visual audit
    await page.goto(BASE_URL + '/index.html?qaSlot=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(0, 14); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_03_coffee_plaza.png') });

    // Interior close-up (Merchant, Publisher, Long table, Candle auction)
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(0.2, -3.2); window.__LONDON1675__.setCamYaw(0.45); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_04_coffee_interior.png') });

    // Print Alley
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(-62, 12); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_05_print_alley.png') });

    // Wharf & Market + King/Dockers
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(0, 78); window.__LONDON1675__.setCamYaw(Math.PI); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_06_wharf_market.png') });

    // Whitehall Palace (Slot 8 security chief + guards)
    await page.goto(BASE_URL + '/index.html?qaSlot=8', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(64, -2); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_07_palace.png') });

    // Tavern & Wife (Slot 6)
    await page.goto(BASE_URL + '/index.html?qaSlot=6', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(-56, -46); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_08_tavern_wife.png') });

    // Character close-up (King Charles II at Slot 10)
    await page.goto(BASE_URL + '/index.html?qaSlot=10', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(64, -8.2); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await page.screenshot({ path: path.join(OUT_DIR, 'desk_09_king_closeup.png') });

    // 2. Mobile Portrait (390x844, hasTouch: true)
    const mobPort = await browser.newPage();
    attachErrorWatchers(mobPort);
    await mobPort.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await mobPort.goto(BASE_URL + '/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobPort.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await sleep(1200);
    await mobPort.screenshot({ path: path.join(OUT_DIR, 'mob_port_01_trailer.png') });

    await mobPort.goto(BASE_URL + '/index.html?qaSlot=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobPort.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await mobPort.evaluate(() => { window.__LONDON1675__.setPlayerPos(0, 14); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await mobPort.screenshot({ path: path.join(OUT_DIR, 'mob_port_02_plaza.png') });

    // Open notebook on portrait
    await mobPort.click('#notebook-toggle-btn');
    await sleep(500);
    await mobPort.screenshot({ path: path.join(OUT_DIR, 'mob_port_03_notebook.png') });

    // 3. Mobile Landscape (844x390, hasTouch: true)
    const mobLand = await browser.newPage();
    attachErrorWatchers(mobLand);
    await mobLand.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await mobLand.goto(BASE_URL + '/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobLand.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await sleep(1200);
    await mobLand.screenshot({ path: path.join(OUT_DIR, 'mob_land_01_trailer.png') });

    await mobLand.goto(BASE_URL + '/index.html?qaSlot=1', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await mobLand.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await mobLand.evaluate(() => { window.__LONDON1675__.setPlayerPos(0, 14); window.__LONDON1675__.setCamYaw(0); });
    await sleep(1400);
    await mobLand.screenshot({ path: path.join(OUT_DIR, 'mob_land_02_plaza.png') });

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
    assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

    console.log(JSON.stringify({ ok: true, consoleErrors: 0, pageErrors: 0, failedRequests: 0, outDir: OUT_DIR }));
  } finally {
    await browser.close();
  }
}

run().catch((err) => { console.error('VISUAL MOBILE QA FAILED:', err); process.exit(1); });
