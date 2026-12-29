import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

const require = createRequire(import.meta.url);
const puppeteer = require('/home/hatch/workspace/rec-tools/node_modules/puppeteer');
const CHROME_PATH = '/home/hatch/workspace/rec-tools/chrome-linux64/chrome';
const BASE_URL = process.env.QA_URL || 'http://127.0.0.1:8941';
const OUT_DIR = path.resolve('recordings');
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
  const page = await browser.newPage();
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('requestfailed', (r) => failedRequests.push(`${r.url()} (${r.failure()?.errorText})`));
  page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) failedRequests.push(`${r.status()} ${r.url()}`); });

  const metrics = () => page.evaluate(() => window.__LONDON1675__.getMetrics());
  const shot = (name) => page.screenshot({ path: path.join(OUT_DIR, name) });

  async function advanceAll(choiceIndex = 0) {
    for (let i = 0; i < 80; i++) {
      const videoOn = await page.evaluate(() => document.getElementById('gen-video-overlay')?.classList.contains('on'));
      if (videoOn) { await page.keyboard.press('Escape'); await sleep(350); continue; }
      const m = await metrics();
      if (m.story.cinematic) { await page.click('#cine-skip'); await sleep(350); continue; }
      if (!m.story.dialogueActive) return;
      if (m.story.choices > 0) {
        await page.click(`.choice-btn[data-choice-index="${choiceIndex}"]`);
      } else {
        await page.keyboard.press(' ');
      }
      await sleep(220);
    }
    throw new Error('dialogue did not finish');
  }
  async function interactAt(x, z, choiceIndex = 0) {
    await advanceAll(choiceIndex);
    await page.evaluate(([px, pz]) => window.__LONDON1675__.setPlayerPos(px, pz), [x, z]);
    await sleep(350);
    await page.keyboard.press('e');
    await sleep(400);
    await advanceAll(choiceIndex);
    await sleep(250);
  }
  async function connectFacts(a, b, rel) {
    await page.keyboard.press('n');
    await sleep(400);
    await page.click(`.fact-card[data-fact-id="${a}"]`);
    await sleep(200);
    await page.click(`.fact-card[data-fact-id="${b}"]`);
    await sleep(350);
    await page.click(`.relation-picker button[data-rel="${rel}"]`); // 因果は a→b の向き
    await sleep(350);
    await page.keyboard.press('n');
    await sleep(300);
  }

  try {
    await page.goto(BASE_URL + '/index.html', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
    await sleep(1000);

    const uiCheck = await page.evaluate(() => ({
      qaVisible: getComputedStyle(document.getElementById('qa-debug-panel')).display !== 'none',
      forbidden: ['LOD', 'バブル', 'Three.js', 'AI会話'].filter((w) => document.body.innerText.includes(w)),
    }));
    assert.equal(uiCheck.qaVisible, false);
    assert.deepEqual(uiCheck.forbidden, []);

    // --- Prologue v2: modern daily life -> change -> HQ comms -> transfer ---
    let m = await metrics();
    assert.equal(m.story.phase, 'modern');
    assert.equal(m.story.cinematic, true, 'prologue cinematic must start');
    await sleep(600);
    await shot('01_modern_daily.png');
    for (let i = 0; i < 7; i++) { await page.keyboard.press(' '); await sleep(300); }
    await shot('01b_hq_comms.png');
    await page.click('#cine-skip'); await sleep(500);
    await advanceAll(0); // approve transfer choice
    await page.waitForFunction(() => window.__LONDON1675__.getMetrics().story.phase === 'wharf_prologue', { timeout: 90000 });
    await sleep(600);
    await shot('02_wharf_prologue.png');
    await advanceAll(); // skip wharf cinematic
    // real WASD movement at the wharf
    const beforeWalk = await metrics();
    await page.mouse.click(640, 300); await page.keyboard.down('w'); await sleep(9000); await page.keyboard.up('w');
    const walked = await metrics();
    assert.ok(Math.hypot(walked.player.x - beforeWalk.player.x, walked.player.z - beforeWalk.player.z) > 0.05, `WASD must move player ${JSON.stringify({beforeWalk: beforeWalk.player, walked: walked.player})}`);

    // --- Day 1 morning: spice sack + ship, then confront the crowd ---
    await interactAt(0.8, 74.6);   // spice sack & tag at feet
    await interactAt(0, 85);       // ship behind the crowd
    m = await metrics();
    assert.equal(m.story.evidence, 2);
    await interactAt(2.5, 78.6, 0); // confront -> king contract cinematic -> coffee scene
    await advanceAll(); // skip any remaining cinematic
    m = await metrics();
    assert.equal(m.story.phase, 'slots');
    assert.equal(m.story.slot, 1, 'prologue must advance to day1 afternoon');
    assert.ok(m.notebook.factCount >= 4);

    // --- Day 1 afternoon: notice board + eavesdrop in coffeehouse ---
    await page.evaluate(() => window.__LONDON1675__.setPlayerPos(0, 12));
    await sleep(600);
    await shot('03_coffee_plaza.png');
    await interactAt(5.0, 9.4); // notice board (overlay)
    await page.keyboard.press('e'); await sleep(300); // close overlay
    await interactAt(-0.7, -5.0); // sit & eavesdrop -> advances slot
    m = await metrics();
    assert.equal(m.story.slot, 2);
    assert.ok(m.notebook.glowPairCount >= 1);
    await connectFacts('fact_merchant_fear', 'fact_publisher_rumor', 'proof');
    await page.keyboard.press('n'); await sleep(400);
    await shot('04_notebook.png');
    await page.keyboard.press('n'); await sleep(300);

    // --- Day 1 night: choose wife (miss security) ---
    await page.evaluate(() => window.__LONDON1675__.teleportArea('tavern'));
    await sleep(700);
    await shot('05_tavern.png');
    await interactAt(-56, -50.6);
    m = await metrics();
    assert.equal(m.story.slot, 3);
    assert.equal(m.story.missed.length, 1, 'choosing one night event must record the missed other');

    // --- Day 2 morning: print alley funding ---
    await page.evaluate(() => window.__LONDON1675__.teleportArea('print'));
    await sleep(700);
    await shot('06_print_alley.png');
    await interactAt(-67, 17.5);
    m = await metrics(); assert.equal(m.story.slot, 4);

    // --- Day 2 afternoon: wharf ledger ---
    await page.evaluate(() => { window.__LONDON1675__.setPlayerPos(-6, 76); window.__LONDON1675__.setCamYaw(Math.PI - 0.35); });
    await sleep(700);
    await shot('07_wharf_market.png');
    await interactAt(-14, 80.5);
    m = await metrics(); assert.equal(m.story.slot, 5);

    // counter gossip (free) then husband at night
    await interactAt(2.2, -7.2);
    await interactAt(1.8, -2.9);
    m = await metrics(); assert.equal(m.story.slot, 6);
    await connectFacts('fact_husband_job', 'fact_wife_claim', 'contradiction');
    await connectFacts('fact_ledger', 'fact_counter_bankrupt', 'proof');

    // --- Day 3: wife confront, merchant confront, arrest list ---
    await interactAt(-56, -50.6);
    m = await metrics(); assert.equal(m.story.slot, 7);
    await interactAt(-2.6, -2.1);
    m = await metrics(); assert.equal(m.story.slot, 8);
    await page.evaluate(() => window.__LONDON1675__.teleportArea('palace'));
    await sleep(700);
    await shot('08_palace.png');
    await interactAt(68.5, -11.2);
    m = await metrics(); assert.equal(m.story.slot, 9);
    await connectFacts('fact_publisher_funding', 'fact_broadsheet', 'cause');

    // --- Day 4: publisher confront, king mid-report, hideout raid ---
    await interactAt(-62, 3.4);
    m = await metrics(); assert.equal(m.story.slot, 10);
    await interactAt(64, -8.6);
    m = await metrics(); assert.equal(m.story.slot, 11);
    await interactAt(-70, 21.4); // hideout raid (interferer)
    m = await metrics(); assert.equal(m.story.slot, 12);
    assert.equal(m.story.missed.length, 2);

    // --- Day 5 morning patrol (2 districts), then final advice ---
    await interactAt(0, 8);
    await interactAt(-62, 8);
    m = await metrics(); assert.equal(m.story.slot, 13);
    const beforeFinal = m.notebook;
    assert.ok(beforeFinal.connectionCount >= 4, `expected >=4 connections, got ${beforeFinal.connectionCount}`);
    await interactAt(64, -8.6, 1); // choose conditional survival
    console.log('after-final', JSON.stringify(await page.evaluate(() => { const m = window.__LONDON1675__.getMetrics(); return { story: m.story, player: m.player, sub: document.getElementById('subtitle-box')?.innerText, prompt: document.getElementById('context-prompt')?.textContent }; })));
    await page.waitForFunction(() => window.__LONDON1675__.getMetrics().story.phase === 'epilogue_london', { timeout: 90000 });
    await sleep(2200); await advanceAll();
    await page.evaluate(() => window.__LONDON1675__.setPlayerPos(0, 12));
    await sleep(700);
    await shot('09_epilogue_conditional.png');
    for (const [x, z] of [[0, 3], [-62, 8], [0, 86], [64, -2], [-58, -54]]) await interactAt(x, z); // all 5 districts
    await interactAt(0, 18); // return to modern
    await page.waitForFunction(() => window.__LONDON1675__.getMetrics().story.phase === 'epilogue_modern', { timeout: 90000 });
    await sleep(2200); await advanceAll();
    await page.evaluate(() => window.__LONDON1675__.setPlayerPos(0, -160));
    await sleep(600);
    await shot('10_modern_epilogue.png');
    await interactAt(-10.4, -168);
    await interactAt(8.8, -166);
    await interactAt(0, -161);
    const endingVisible = await page.evaluate(() => document.getElementById('ending-panel').classList.contains('open'));
    assert.equal(endingVisible, true, 'ending panel must show after modern epilogue');
    await shot('11_ending_panel.png');

    // LOD bands + NPC bubble still active
    const lodTotals = Object.values(m.instancing).reduce((acc, c) => {
      acc.LOD0 += c.bandLOD0 || 0; acc.LOD1 += c.bandLOD1 || 0; acc.LOD2 += c.bandLOD2 || 0; return acc;
    }, { LOD0: 0, LOD1: 0, LOD2: 0 });
    assert.ok(lodTotals.LOD0 > 0 && lodTotals.LOD1 > 0 && lodTotals.LOD2 > 0, 'all LOD bands active');
    assert.ok(m.npc.totalRecords >= 24);

    // --- Other two endings reachable (QA jump) ---
    for (const [ending, shotName] of [['closure', '12_epilogue_closure.png'], ['free', '13_epilogue_free.png']]) {
      await page.goto(`${BASE_URL}/index.html?qaEnding=${ending}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      await page.waitForFunction(() => window.__LONDON1675__?.isReady === true, { timeout: 120000 });
      await page.waitForFunction(() => window.__LONDON1675__.getMetrics().story.phase === 'epilogue_london', { timeout: 90000 });
      await sleep(2200); await advanceAll();
      await page.evaluate(() => window.__LONDON1675__.setPlayerPos(0, 12));
      await sleep(700);
      await shot(shotName);
      const em = await metrics();
      assert.equal(em.story.ending, ending);
    }

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('; ')}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('; ')}`);
    assert.equal(failedRequests.length, 0, `Failed requests: ${failedRequests.join('; ')}`);

    console.log(JSON.stringify({
      ok: true, consoleErrors: 0, pageErrors: 0, failedRequests: 0,
      notebookBeforeFinal: beforeFinal, missed: m.story.missed,
      lodTotals, npcRecords: m.npc.totalRecords, drawCalls: m.drawCalls, triangles: m.triangles,
      endingsChecked: ['conditional (full playthrough)', 'closure', 'free'],
    }, null, 2));
  } finally {
    await browser.close();
  }
}

run().catch((err) => { console.error('QA E2E FAILED:', err); process.exit(1); });
