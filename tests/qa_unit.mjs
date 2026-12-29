import assert from 'node:assert/strict';
import { MacroStatsEngine, INITIAL_STATS } from '../src/macroStats.js';

const engine = new MacroStatsEngine();
assert.deepEqual(engine.stats, INITIAL_STATS, 'Initial stats must match SPEC ch.3');

const steps = [];
for (let i = 1; i <= 5; i++) {
  const snap = engine.step();
  steps.push({
    step: i,
    V: +snap.V.toFixed(3),
    R: +snap.R.toFixed(3),
    P: +snap.P.toFixed(3),
    D: +snap.D.toFixed(3),
    A: +snap.A.toFixed(3),
    tensionBand: snap.tensionBand,
  });
  for (const k of ['V', 'R', 'P', 'D', 'A']) {
    assert.ok(snap[k] >= 0 && snap[k] <= 100, `${k} out of [0,100] bounds`);
  }
}

// Verify extreme intervention clamping
const clampEngine = new MacroStatsEngine({ V: 99, R: 99, P: 99, D: 99, A: 99 });
const highSnap = clampEngine.step({ IV: 50, IR: 50, IP: 50, ID: 50, IA: 50 });
for (const k of ['V', 'R', 'P', 'D', 'A']) {
  assert.equal(highSnap[k], 100, `${k} must clamp to 100`);
}

// Verify Low / Mid / High band switching for Notice Board, Rumors, and Avoidance
engine.applyPreset('low');
const lowNotice = engine.getNoticeContent();
const lowRumors = engine.getRumorPool();
const lowAvoid = engine.getAvoidanceConfig();
assert.equal(lowNotice.band, 'low');
assert.equal(lowAvoid.level, 'low');

engine.applyPreset('mid');
const midNotice = engine.getNoticeContent();
const midAvoid = engine.getAvoidanceConfig();
assert.equal(midNotice.band, 'mid');
assert.equal(midAvoid.level, 'mid');

engine.applyPreset('high');
const highNotice = engine.getNoticeContent();
const highRumors = engine.getRumorPool();
const highAvoid = engine.getAvoidanceConfig();
assert.equal(highNotice.band, 'high');
assert.equal(highAvoid.level, 'high');
assert.notEqual(lowNotice.royalLines[0], highNotice.royalLines[0]);
assert.notEqual(lowRumors[0], highRumors[0]);

console.log(JSON.stringify({ ok: true, initial: INITIAL_STATS, steps, presetsChecked: ['low', 'mid', 'high'] }, null, 2));

// Story data integrity: 15 slots, 5 areas + modern, 3 endings, placements
import { SLOTS, AREAS, ENDINGS, CHARACTER_PLACEMENT } from '../src/story.js';
assert.equal(SLOTS.length, 15, 'must be 15 slots');
for (let d = 1; d <= 5; d++) {
  assert.deepEqual(SLOTS.filter((s) => s.day === d).map((s) => s.phase), [0, 1, 2], `day ${d} must have morning/afternoon/night`);
}
assert.deepEqual(Object.keys(AREAS).sort(), ['coffee', 'modern', 'palace', 'print', 'tavern', 'wharf']);
assert.deepEqual(Object.keys(ENDINGS).sort(), ['closure', 'conditional', 'free']);
for (const e of Object.values(ENDINGS)) {
  assert.ok(e.benefit && e.sacrifice && e.londonLines.length === 3 && e.modernLines.length === 3);
}
assert.equal(CHARACTER_PLACEMENT.length, 15);
console.log(JSON.stringify({ storyOk: true, slots: SLOTS.length, endings: Object.keys(ENDINGS) }));

// Spec v2: interferer facts/links exist, notebook catalog integrity
import { FACT_CATALOG, CAUSAL_LINKS } from '../src/notebook.js';
for (const id of ['fact_strange_man','fact_false_letter','fact_interferer_route','fact_hideout'])
  assert.ok(FACT_CATALOG[id], `missing ${id}`);
for (const l of CAUSAL_LINKS) for (const f of l.pair) assert.ok(FACT_CATALOG[f], `link ${l.id} references missing ${f}`);
assert.equal(Object.keys(FACT_CATALOG).length, 24);
assert.equal(CAUSAL_LINKS.length, 15);
console.log(JSON.stringify({ specV2Ok: true, facts: 24, links: 15 }));
