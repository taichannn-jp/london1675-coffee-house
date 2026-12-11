import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MacroStatsEngine } from './macroStats.js';
import { SoundEngine } from './audio.js';
import { NotebookSystem, FACT_CATALOG } from './notebook.js';
import { loadAndBuildWorld } from './worldBuilder.js';
import { NPCSystem, applyCharacterPose } from './npcBubble.js';
import { createThreeLOD } from './worldBuilder.js';
import { AREAS, SLOTS, CHARACTERS, CHARACTER_PLACEMENT, ENDINGS, slotLabel } from './story.js';

/**
 * 1675 London Phase 1 — Main Application
 */

const params = new URLSearchParams(window.location.search);
const IS_DEBUG = params.get('debug') === '1';

const statsEngine = new MacroStatsEngine({
  V: params.has('V') ? Number(params.get('V')) : 55,
  R: params.has('R') ? Number(params.get('R')) : 25,
  P: params.has('P') ? Number(params.get('P')) : 35,
  D: params.has('D') ? Number(params.get('D')) : 30,
  A: params.has('A') ? Number(params.get('A')) : 40,
});

const sound = new SoundEngine();

const ui = {
  loading: document.getElementById('loading-overlay'),
  openingCue: document.getElementById('opening-cue'),
  promptPill: document.getElementById('context-prompt'),
  subtitleBox: document.getElementById('subtitle-box'),
  subtitleSpeaker: document.getElementById('subtitle-speaker'),
  subtitleText: document.getElementById('subtitle-text'),
  toastBox: document.getElementById('toast-box'),
  noticeOverlay: document.getElementById('notice-overlay'),
  noticeContentEl: document.getElementById('notice-overlay-body'),
  noticeCloseBtn: document.getElementById('notice-close-btn'),
  qaPanel: document.getElementById('qa-debug-panel'),
  qaReadout: document.getElementById('qa-readout'),
};

let toastTimer = null;
function showToast(msg) {
  if (!ui.toastBox) return;
  ui.toastBox.textContent = msg;
  ui.toastBox.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toastBox.classList.remove('visible'), 3600);
}

const notebook = new NotebookSystem({ sound, statsEngine, onStateChange: () => {} });

function recordFactWithToast(factId) {
  const added = notebook.collectFact(factId);
  if (added) {
    const fact = FACT_CATALOG[factId];
    showToast(`手帳に記録：${fact.title}`);
  }
}

// ---------------------------------------------------------------------------
// Renderer, Scene, Sky, IBL & Fixed Light Pool
// ---------------------------------------------------------------------------

const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap; // r186+ standard

const scene = new THREE.Scene();
const SKY_COLOR = 0x5c6b7a;
scene.background = new THREE.Color(SKY_COLOR);
scene.fog = new THREE.FogExp2(SKY_COLOR, 0.0155);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.15, 160);

// PMREM Environment for wet cobblestone & brass specular reflections
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new RoomEnvironment();
const envRT = pmrem.fromScene(envScene, 0.04);
scene.environment = envRT.texture;
envScene.dispose();
pmrem.dispose();

// Fixed light pool created at startup (no dynamic add/remove or visible toggle)
const hemiLight = new THREE.HemisphereLight(0x9eb2c7, 0x3b3129, 0.85);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xd9e4f0, 1.35);
dirLight.position.set(16, 26, 18);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(1024, 1024);
dirLight.shadow.camera.near = 2;
dirLight.shadow.camera.far = 75;
dirLight.shadow.camera.left = -22;
dirLight.shadow.camera.right = 22;
dirLight.shadow.camera.top = 24;
dirLight.shadow.camera.bottom = -20;
dirLight.shadow.bias = -0.0008;
scene.add(dirLight);

// Warm interior coffee house lights + porch lamps (fixed pool)
const hearthLight = new THREE.PointLight(0xff8c3a, 5.8, 13, 1.6);
hearthLight.position.set(-3.6, 1.2, -9.2);
scene.add(hearthLight);

const interiorLampA = new THREE.PointLight(0xffb45c, 4.6, 13, 1.5);
interiorLampA.position.set(-1.5, 3.2, -5.0);
scene.add(interiorLampA);

const interiorLampB = new THREE.PointLight(0xffb45c, 4.2, 13, 1.5);
interiorLampB.position.set(3.2, 3.2, -6.5);
scene.add(interiorLampB);

const porchLampL = new THREE.PointLight(0xffaa4f, 3.2, 11, 1.6);
porchLampL.position.set(-2.4, 3.0, 0.2);
scene.add(porchLampL);

const porchLampR = new THREE.PointLight(0xffaa4f, 3.2, 11, 1.6);
porchLampR.position.set(2.4, 3.0, 0.2);
scene.add(porchLampR);

const boardLamp = new THREE.PointLight(0xffaa4f, 2.8, 10, 1.6);
boardLamp.position.set(6.9, 3.0, 7.4);
scene.add(boardLamp);

// ---------------------------------------------------------------------------
// Game State, Player Controller & Interactions
// ---------------------------------------------------------------------------

let worldData = null;
let npcSystem = null;
let playerLOD = null;

const playerState = {
  pos: new THREE.Vector3(0, 0, -158),
  rotY: Math.PI, // Facing -Z toward coffee house & square
  walkPhase: 0,
  mode: 'walk', // 'walk' | 'sit' | 'inspect_board'
  indoors: false,
  moveSpeed: 4.3,
  radius: 0.36,
};

const camState = {
  yaw: 0.0, // 0 looks toward -Z
  pitch: 0.28,
  distance: 4.8,
  targetPos: new THREE.Vector3(0, 1.35, -158),
};

const keys = new Set();
const touchInput = { moveX: 0, moveY: 0, activeLookId: null, lastLookX: 0, lastLookY: 0 };

// Eavesdropping dialogue scripts
const TABLE_DIALOGUE = [
  { speaker: '商人', text: 'このまま閉鎖令が出れば、東インドの船便も保険の取り決めも止まる。オランダに海の主導権を奪われるぞ！' },
  { speaker: '新聞発行者', text: 'ならば俺の新聞で王室の横暴を書き立ててやろう。人々が議論する場まで潰させるものか！' },
  { speaker: '商人', text: '声を落とせ！ それより今朝、波止場で「東インド船沈没」の偽相場が流れた件……お前の新聞社は関係ないな？', fact: 'fact_merchant_fear' },
  { speaker: '新聞発行者', text: 'とぼけるな。昨晩あの偽相場を最初に囁いていたのは、この店の奥にいたお前の貿易仲間じゃないか。', fact: 'fact_publisher_rumor' },
  { speaker: '商人', text: '……っ！ 競合を揺さぶる内輪の計略で、大事にするつもりはなかったんだ。仲間の名は書くな！' },
  { speaker: '新聞発行者', text: '安心しろ、俺が欲しいのは売れる号外だ。「王宮の陰謀が波止場を乱した」と書けば部数は倍になる。' },
];

const COUNTER_DIALOGUE = [
  { speaker: '常連客', text: '聞いたか？ 今朝の偽相場のせいで、波止場の小さな仲買商が二軒も破産したらしいぜ。' },
  { speaker: '常連客', text: 'その裏で、値崩れした積荷を買い叩いて大儲けした有力商人がいるって話だ。まったく世知辛いね。', fact: 'fact_counter_bankrupt' },
];

const dialogueState = {
  active: false,
  script: null,
  index: 0,
  timer: 0,
  lineDuration: 4.0,
  onEnd: null,
  auto: false,
};

function startDialogue(script, onEnd = null, auto = false) {
  dialogueState.active = true;
  dialogueState.script = [...script];
  dialogueState.index = 0;
  dialogueState.timer = 0;
  dialogueState.onEnd = onEnd;
  dialogueState.auto = auto;
  showDialogueLine();
}

function stopDialogue() {
  const cb = dialogueState.onEnd;
  dialogueState.active = false;
  dialogueState.script = null;
  dialogueState.onEnd = null;
  if (ui.subtitleBox) ui.subtitleBox.classList.remove('visible');
  const cb2 = document.getElementById('choice-box');
  if (cb2) { cb2.classList.remove('open'); cb2.innerHTML = ''; }
  if (cb) cb();
}

function showDialogueLine() {
  if (!dialogueState.active || !dialogueState.script) return;
  const line = dialogueState.script[dialogueState.index];
  if (!line) {
    stopDialogue();
    return;
  }
  if (ui.subtitleSpeaker) ui.subtitleSpeaker.textContent = line.speaker;
  if (ui.subtitleText) ui.subtitleText.textContent = line.text;
  if (ui.subtitleBox) ui.subtitleBox.classList.add('visible');
  if (line.fact) {
    recordFactWithToast(line.fact);
  }
  const choiceBox = document.getElementById('choice-box');
  if (choiceBox) {
    choiceBox.innerHTML = '';
    if (line.choices) {
      choiceBox.classList.add('open');
      line.choices.forEach((ch, i) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'choice-btn';
        btn.dataset.choiceIndex = String(i);
        btn.innerHTML = `${ch.label}${ch.hint ? `<span class="choice-hint">${ch.hint}</span>` : ''}`;
        btn.addEventListener('click', () => chooseDialogue(i));
        choiceBox.appendChild(btn);
      });
    } else {
      choiceBox.classList.remove('open');
    }
  }
}

function chooseDialogue(i) {
  const line = dialogueState.script?.[dialogueState.index];
  const ch = line?.choices?.[i];
  if (!ch) return;
  if (ch.effect) ch.effect();
  const insert = ch.lines ? [...ch.lines] : [];
  dialogueState.script.splice(dialogueState.index + 1, 0, ...insert);
  dialogueState.index += 1;
  dialogueState.timer = 0;
  if (dialogueState.index >= dialogueState.script.length) stopDialogue();
  else showDialogueLine();
}

function advanceDialogue() {
  if (!dialogueState.active) return;
  if (dialogueState.script?.[dialogueState.index]?.choices) return; // must choose
  dialogueState.index += 1;
  dialogueState.timer = 0;
  if (dialogueState.index >= dialogueState.script.length) {
    // Loop gently from line 0 or finish cleanly
    stopDialogue();
  } else {
    showDialogueLine();
  }
}

// ---------------------------------------------------------------------------
// Notice Board Overlay Inspection
// ---------------------------------------------------------------------------

function openNoticeInspection() {
  playerState.mode = 'inspect_board';
  sound.playPaper();
  renderNoticeOverlay();
  if (ui.noticeOverlay) ui.noticeOverlay.classList.add('open');
  recordFactWithToast('fact_proclamation');
  recordFactWithToast('fact_broadsheet');
}

function closeNoticeInspection() {
  if (playerState.mode === 'inspect_board') {
    playerState.mode = 'walk';
  }
  if (ui.noticeOverlay) ui.noticeOverlay.classList.remove('open');
}

function renderNoticeOverlay() {
  if (!ui.noticeContentEl) return;
  const n = statsEngine.getNoticeContent();
  ui.noticeContentEl.innerHTML = `
    <div class="notice-sheet royal">
      <h3>${n.royalTitle}</h3>
      ${n.royalLines.map((l) => `<p>${l}</p>`).join('')}
    </div>
    <div class="notice-sheet flyer">
      <h3>${n.flyerTitle}</h3>
      ${n.flyerLines.map((l) => `<p>${l}</p>`).join('')}
    </div>
  `;
}

if (ui.noticeCloseBtn) {
  ui.noticeCloseBtn.addEventListener('click', closeNoticeInspection);
}

// ---------------------------------------------------------------------------
// Collision Resolution (Circle vs 2D AABB with smooth sliding)
// ---------------------------------------------------------------------------

function resolveCollisions(pos, radius) {
  if (!worldData) return;
  const { colliders, worldBounds } = worldData;

  pos.x = Math.max(worldBounds.minX + radius, Math.min(worldBounds.maxX - radius, pos.x));
  pos.z = Math.max(worldBounds.minZ + radius, Math.min(worldBounds.maxZ - radius, pos.z));

  for (let pass = 0; pass < 2; pass++) {
    for (const box of colliders) {
      const closestX = Math.max(box.minX, Math.min(pos.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(pos.z, box.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          pos.x += (dx / dist) * push;
          pos.z += (dz / dist) * push;
        } else {
          // Center inside box: push along minimum penetration axis
          const penLeft = Math.abs(pos.x - box.minX);
          const penRight = Math.abs(box.maxX - pos.x);
          const penTop = Math.abs(pos.z - box.minZ);
          const penBot = Math.abs(box.maxZ - pos.z);
          const minPen = Math.min(penLeft, penRight, penTop, penBot);
          if (minPen === penLeft) pos.x = box.minX - radius;
          else if (minPen === penRight) pos.x = box.maxX + radius;
          else if (minPen === penTop) pos.z = box.minZ - radius;
          else pos.z = box.maxZ + radius;
        }
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Contextual Actions
// ---------------------------------------------------------------------------

function getCurrentContextAction() {
  if (!worldData) return null;
  if (playerState.mode === 'sit') {
    return { type: 'stand', label: '[E] 席を立つ' };
  }
  if (playerState.mode === 'inspect_board') {
    return { type: 'close_board', label: '[E] 張り紙から離れる' };
  }

  const storyIt = nearestStoryInteractable();
  if (storyIt) return { type: 'story', label: storyIt.label, action: storyIt.action };

  const distSeat = playerState.pos.distanceTo(worldData.eavesdropSeat.position);
  if (distSeat < 2.2) {
    return { type: 'sit_eavesdrop', label: '[E] 隣席に座って立ち聞きする' };
  }

  const distBoard = playerState.pos.distanceTo(worldData.noticeSpot);
  if (distBoard < 2.4) {
    return { type: 'inspect_board', label: '[E] 張り紙を覗き込む' };
  }

  const distCounter = playerState.pos.distanceTo(worldData.counterSpot.position);
  if (distCounter < 2.2) {
    return { type: 'listen_counter', label: '[E] カウンター脇で耳を傾ける' };
  }

  return null;
}

function triggerContextAction() {
  sound.unlock();
  const act = getCurrentContextAction();
  if (!act) return;

  if (act.type === 'story') {
    act.action();
  } else if (act.type === 'sit_eavesdrop') {
    playerState.mode = 'sit';
    playerState.pos.copy(worldData.eavesdropSeat.position);
    playerState.rotY = worldData.eavesdropSeat.rotY;
    camState.yaw = 0.72;
    camState.pitch = 0.24;
    sound.playFootstep('wood');
    const script = statsEngine.stats.A >= 75
      ? [TABLE_DIALOGUE[0], L('', '店の外を衛兵が巡回している。二人は声を落とし、聞き取りにくい。'), ...TABLE_DIALOGUE.slice(1)]
      : TABLE_DIALOGUE;
    startDialogue(script, () => {
      if (story.phase === 'slots' && story.slot === 1) {
        playerState.mode = 'walk';
        playerState.pos.set(-0.2, 0, -5.2);
        advanceSlot({ IR: 3 });
      }
    });
  } else if (act.type === 'stand') {
    playerState.mode = 'walk';
    playerState.pos.set(-0.2, 0, -5.2);
    stopDialogue();
  } else if (act.type === 'inspect_board') {
    openNoticeInspection();
  } else if (act.type === 'close_board') {
    closeNoticeInspection();
  } else if (act.type === 'listen_counter') {
    startDialogue(COUNTER_DIALOGUE);
  }
}

if (ui.promptPill) {
  ui.promptPill.addEventListener('click', () => triggerContextAction());
}
if (ui.subtitleBox) {
  ui.subtitleBox.addEventListener('click', () => advanceDialogue());
}
const restartBtn = document.getElementById('ending-restart-btn');
if (restartBtn) restartBtn.addEventListener('click', () => window.location.reload());

// ---------------------------------------------------------------------------
// Input Handlers (PC WASD + Mouse Drag/Wheel + Mobile Virtual Stick & Swipe)
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  sound.unlock();
  const k = e.key.toLowerCase();
  keys.add(k);

  if (k === 'n' || k === 'tab') {
    e.preventDefault();
    if (story.notebookUnlocked) notebook.toggle();
    return;
  }
  if (['1', '2', '3'].includes(k) && dialogueState.active) {
    chooseDialogue(Number(k) - 1);
    return;
  }
  if (k === 'escape') {
    if (notebook.isOpen) notebook.close();
    else if (playerState.mode === 'inspect_board') closeNoticeInspection();
    else if (playerState.mode === 'sit') triggerContextAction();
    return;
  }
  if (k === 'e') {
    triggerContextAction();
    return;
  }
  if (k === ' ' && dialogueState.active) {
    e.preventDefault();
    advanceDialogue();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.key.toLowerCase());
});

let isDragging = false;
let lastPointerX = 0;
let lastPointerY = 0;

canvas.addEventListener('mousedown', (e) => {
  sound.unlock();
  isDragging = true;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
});

window.addEventListener('mousemove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  camState.yaw -= dx * 0.0065;
  camState.pitch = Math.max(-0.15, Math.min(1.05, camState.pitch + dy * 0.0055));
});

window.addEventListener('mouseup', () => {
  isDragging = false;
});

canvas.addEventListener('wheel', (e) => {
  camState.distance = Math.max(2.8, Math.min(8.5, camState.distance + e.deltaY * 0.003));
}, { passive: true });

// Touch controls: Virtual joystick + right-side swipe orbit
const joyEl = document.getElementById('touch-joystick');
const joyKnob = document.getElementById('touch-joystick-knob');
if (joyEl && joyKnob) {
  let joyTouchId = null;
  const updateJoy = (t) => {
    const rect = joyEl.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = rect.width * 0.42;
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    joyKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    touchInput.moveX = dx / maxR;
    touchInput.moveY = dy / maxR;
  };
  joyEl.addEventListener('touchstart', (e) => {
    sound.unlock();
    const t = e.changedTouches[0];
    joyTouchId = t.identifier;
    updateJoy(t);
    e.preventDefault();
  }, { passive: false });
  window.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) {
        updateJoy(t);
      } else if (t.identifier === touchInput.activeLookId) {
        const dx = t.clientX - touchInput.lastLookX;
        const dy = t.clientY - touchInput.lastLookY;
        touchInput.lastLookX = t.clientX;
        touchInput.lastLookY = t.clientY;
        camState.yaw -= dx * 0.007;
        camState.pitch = Math.max(-0.15, Math.min(1.05, camState.pitch + dy * 0.0055));
      }
    }
  }, { passive: true });
  window.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) {
        joyTouchId = null;
        touchInput.moveX = 0;
        touchInput.moveY = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      } else if (t.identifier === touchInput.activeLookId) {
        touchInput.activeLookId = null;
      }
    }
  });
}

canvas.addEventListener('touchstart', (e) => {
  sound.unlock();
  const t = e.changedTouches[0];
  if (touchInput.activeLookId === null) {
    touchInput.activeLookId = t.identifier;
    touchInput.lastLookX = t.clientX;
    touchInput.lastLookY = t.clientY;
  }
}, { passive: true });

// ---------------------------------------------------------------------------
// Story engine: prologue (modern -> 1675 wharf) -> 15 slots -> final advice
// -> epilogue. Free roaming between beats; story never auto-starts.
// ---------------------------------------------------------------------------

const story = {
  phase: 'modern', // modern | wharf_prologue | slots | epilogue_london | epilogue_modern | ended
  slot: 0,
  examined: new Set(),
  evidence: new Set(),
  missed: [],
  patrolVisited: new Set(),
  witness: new Set(),
  crisisShown: new Set(),
  notebookUnlocked: false,
  ending: null,
  persuasion: 'weak',
  currentArea: 'modern',
};

const charMeshes = {};
let dockersGroup = null;
let palaceGuardsGroup = null;

function setObjective(title, text) {
  const t = document.getElementById('objective-title');
  const b = document.getElementById('objective-text');
  if (t) t.textContent = title;
  if (b) b.textContent = text;
}

function showAreaLabel(name) {
  const el = document.getElementById('area-label');
  if (!el) return;
  el.textContent = name;
  el.classList.add('visible');
  clearTimeout(showAreaLabel._t);
  showAreaLabel._t = setTimeout(() => el.classList.remove('visible'), 2600);
}

function fadeTo(midpoint) {
  const el = document.getElementById('fade-overlay');
  if (!el) { midpoint(); return; }
  el.classList.add('black');
  setTimeout(() => {
    midpoint();
    setTimeout(() => el.classList.remove('black'), 350);
  }, 950);
}

function teleport(x, z, yaw = 0) {
  playerState.mode = 'walk';
  playerState.pos.set(x, 0, z);
  playerState.rotY = Math.PI + yaw;
  camState.yaw = yaw;
  camState.targetPos.set(x, 1.35, z);
  resolveCollisions(playerState.pos, playerState.radius);
}

function setLighting(kind) {
  // kind: modern | 0 morning | 1 afternoon | 2 night | epilogue
  const presets = {
    modern: { bg: 0x8d979f, fog: 0.011, hemi: 1.05, dir: 1.15, dirColor: 0xe8edf2, exp: 1.02 },
    0: { bg: 0x7d8b96, fog: 0.014, hemi: 0.95, dir: 1.25, dirColor: 0xf0dfc2, exp: 1.08 },
    1: { bg: 0x5c6b7a, fog: 0.0155, hemi: 0.85, dir: 1.35, dirColor: 0xd9e4f0, exp: 1.08 },
    2: { bg: 0x141c26, fog: 0.019, hemi: 0.38, dir: 0.35, dirColor: 0x8fa8c8, exp: 1.12 },
    epilogue: { bg: 0x93a3ad, fog: 0.012, hemi: 1.0, dir: 1.3, dirColor: 0xf2e3c4, exp: 1.1 },
  };
  const p = presets[kind] ?? presets[1];
  scene.background.setHex(p.bg);
  scene.fog.color.setHex(p.bg);
  scene.fog.density = p.fog;
  hemiLight.intensity = p.hemi;
  dirLight.intensity = p.dir;
  dirLight.color.setHex(p.dirColor);
  renderer.toneMappingExposure = p.exp;
}

function nameSprite(name) {
  const c = document.createElement('canvas');
  c.width = 384; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(20,16,12,0.72)';
  g.beginPath(); g.roundRect(42, 18, 300, 58, 16); g.fill();
  g.strokeStyle = 'rgba(214,162,75,0.8)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#f5e5c6'; g.font = 'bold 36px sans-serif'; g.textAlign = 'center';
  g.fillText(name, 192, 59);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(2.3, 0.58, 1);
  sp.position.y = 2.45;
  return sp;
}

function buildCharacters() {
  for (const ch of Object.values(CHARACTERS)) {
    const mesh = worldData.districts.character(scene, ch.asset, 0, -300, 0, ch.tint);
    mesh.add(nameSprite(ch.name));
    mesh.visible = false;
    charMeshes[ch.id] = mesh;
  }
  // Dockers surrounding the king in the prologue
  dockersGroup = new THREE.Group();
  scene.add(dockersGroup);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    worldData.districts.character(dockersGroup, 'character_citizen',
      2.5 + Math.cos(a) * 3.4, 82 + Math.sin(a) * 2.6, a + Math.PI / 2,
      [0x4a3525, 0x3b452d, 0x5c4632, 0x2f2a33][i % 4]);
  }
  dockersGroup.visible = false;
  // Standing palace guards
  palaceGuardsGroup = new THREE.Group();
  scene.add(palaceGuardsGroup);
  worldData.districts.character(palaceGuardsGroup, 'character_citizen', 58, -9.8, Math.PI, 0x6e1d18);
  worldData.districts.character(palaceGuardsGroup, 'character_citizen', 70, -9.8, Math.PI, 0x6e1d18);
}

function placeCharacters() {
  const placement = CHARACTER_PLACEMENT[Math.min(story.slot, 14)] || {};
  for (const [id, mesh] of Object.entries(charMeshes)) {
    const spot = story.phase === 'wharf_prologue'
      ? (id === 'king' ? [2.5, 82] : null)
      : placement[id];
    if (Array.isArray(spot)) {
      mesh.position.set(spot[0], spot[0] > 40 && spot[1] < -9 ? 1.0 : 0, spot[1]);
      mesh.rotation.y = Math.PI;
      mesh.visible = true;
    } else {
      mesh.visible = false;
    }
  }
  // Seated merchant/publisher heroes only during the day-1 coffeehouse slot
  if (npcSystem) {
    for (const h of npcSystem.heroNPCs) {
      if (h.id === 'merchant' || h.id === 'publisher') h.mesh.visible = story.slot === 1 && story.phase === 'slots';
    }
  }
  if (dockersGroup) dockersGroup.visible = story.phase === 'wharf_prologue';
}

function updateObjective() {
  if (story.phase === 'modern') {
    const n = story.examined.size;
    setObjective('現代の街 — 何かが足りない',
      n < 3
        ? `閉まった喫茶店、新聞のない売店、静まり返った広場。気になる場所を調べよう（${n}/3）。`
        : 'この街には、人々が集まって語り合う場所がない。広場の奥の記念碑を調べよう。');
  } else if (story.phase === 'wharf_prologue') {
    const n = story.evidence.size;
    setObjective('1日目 朝 — テムズ川波止場',
      n < 2
        ? `荷役夫たちが「東インド船が沈んだ」と騒ぎ、身なりの良い男を取り囲んでいる。積荷と船の記録を確かめよう（${n}/2）。`
        : '積荷は無事で、船も入港している。取り囲まれた男のもとへ行き、群衆に食い違いを指摘しよう。');
  } else if (story.phase === 'slots') {
    const slot = SLOTS[story.slot];
    setObjective(`${slotLabel(slot)} — ${slot.title}`, slot.objective);
  } else if (story.phase === 'epilogue_london') {
    setObjective('数年後のロンドン',
      `自分の選択の結果を、広場の3か所で目撃しよう（${story.witness.size}/3）。`);
  } else if (story.phase === 'epilogue_modern') {
    setObjective('現代へ帰還',
      `現代の街がどう変わったか、3か所で確かめよう（${story.witness.size}/3）。`);
  }
}

function checkCrisis() {
  const s = statsEngine.stats;
  const d = worldData.districts.crisis;
  const slot = story.slot;
  if (s.R >= 60 && slot >= 6) {
    d.printCrowd.visible = true;
    if (!story.crisisShown.has('print')) {
      story.crisisShown.add('print');
      showToast('印刷所の前に群衆が集まり、石が投げられているらしい');
    }
  }
  if (s.A >= 75 && slot >= 8) {
    d.palaceGuards.visible = true;
    if (!story.crisisShown.has('palace')) {
      story.crisisShown.add('palace');
      showToast('ホワイトホールは厳戒態勢に入った。立ち聞きも難しくなる');
    }
  }
  if (s.D >= 85 && slot >= 6) {
    d.riot.visible = true;
    if (!story.crisisShown.has('riot')) {
      story.crisisShown.add('riot');
      showToast('酒場と長屋のあたりで暴動が起きている');
    }
  }
}

function advanceSlot(interventions = {}, missedText = null) {
  if (missedText) story.missed.push(missedText);
  statsEngine.step(interventions);
  story.slot += 1;
  const slot = SLOTS[story.slot];
  if (slot) {
    setLighting(slot.phase);
    showToast(`${slotLabel(slot)} — ${slot.title}`);
  }
  placeCharacters();
  checkCrisis();
  updateObjective();
}

function unlockNotebook() {
  story.notebookUnlocked = true;
  const btn = document.getElementById('notebook-toggle-btn');
  if (btn) btn.style.display = 'flex';
}

const L = (speaker, text, extra = {}) => ({ speaker, text, ...extra });

function endSlotDialogue(lines, interventions, missedText = null) {
  startDialogue(lines, () => advanceSlot(interventions, missedText));
}

// ---- prologue ----
function examineModern(id, lines) {
  startDialogue(lines, () => {
    story.examined.add(id);
    if (story.examined.size >= 3) recordFactWithToast('fact_modern_missing');
    updateObjective();
  });
}

function startWharfPrologue() {
  story.phase = 'wharf_prologue';
  story.slot = 0;
  setLighting(0);
  teleport(0, 72, Math.PI);
  placeCharacters();
  showAreaLabel('1675年12月 — テムズ川波止場');
  updateObjective();
  startDialogue([
    L('', '気がつくと、石畳と川の匂いの中にいた。1675年12月、コーヒーハウス閉鎖令の5日前のロンドンだ。'),
    L('荷役夫たち', '東インド船が沈んだってのに、宮殿は知らん顔か！ 俺たちの賃金はどうなる！'),
    L('', '荷役夫たちが、身なりの良い男を取り囲んでいる。噂が本当かどうか、積荷と船の記録を自分の目で確かめよう。'),
  ]);
}

function confrontCrowd() {
  startDialogue([
    L('荷役夫', 'なんだお前は！ 船が沈んで俺たちが路頭に迷うってのに、宮殿の味方か！'),
    L('', 'どう切り出す？', {
      choices: [
        {
          label: '積荷と船の記録を示す',
          hint: '茶葉の木箱は無傷で、船は入港済みだった',
          lines: [
            L('あなた', '待ってくれ。あそこの茶葉の木箱を見たか。海水に浸かった形跡はない。船の記録にも「入港済み」とある。'),
            L('あなた', '船は沈んでいない。誰かが、沈んだという噂だけを流したんだ。'),
            L('荷役夫', '……本当だ、木箱は乾いてる。じゃあ、あの噂は誰が……？'),
            L('', '群衆の怒りが、戸惑いに変わっていく。', { fact: 'fact_false_rumor' }),
          ],
        },
        {
          label: '「落ち着け」と声を張る',
          hint: '根拠なしに鎮めようとする',
          effect: () => statsEngine.step({ IR: 3, ID: 2 }),
          lines: [
            L('あなた', '落ち着け！ 騒いでも何も解決しない！'),
            L('荷役夫', 'うるせえ！ 根拠もなしに何を言う！'),
            L('', '逆に火に油を注いだ。やはり、噂と実態の食い違いを具体的に示すしかない。'),
            L('あなた', '……いや、聞いてくれ。積荷の木箱は無傷で、船の記録にも入港済みとある。船は沈んでいない。噂だけが流されたんだ。'),
            L('荷役夫', '……木箱が、乾いてる。本当だ。じゃあ噂は誰が流したんだ？'),
            L('', '群衆の怒りが、戸惑いに変わっていく。', { fact: 'fact_false_rumor' }),
          ],
        },
      ],
    }),
    L('身なりの良い男', '見事だ。噂に流されず、実態を確かめてから口を開く。……実は私はチャールズ2世。お忍びで波止場を見に来ていた。'),
    L('チャールズ2世', 'コーヒーハウスを閉じるかどうか、5日後に決める。だが利害の絡む者ばかりで、誰の言葉も信用できん。'),
    L('チャールズ2世', 'お前に5日間の特別調査を任せる。商人、発行者、治安責任者、市民——全員の表と裏を調べ、最終日に私へ直接進言せよ。'),
    L('', '王の身分証と、整理用ノートを受け取った。集めた事実は手帳に記録され、関連する記録同士を結ぶと裏事情が見えてくる。', { fact: 'fact_king_mission' }),
    L('チャールズ2世', 'まずは昼、コーヒーハウスへ行け。今朝の偽相場は、昨晩あの店から流れたという話だ。'),
  ], () => {
    unlockNotebook();
    story.phase = 'slots';
    advanceSlot({ IR: -4, ID: -3 });
  });
}

// ---- slot events ----
function slotEvent(id) {
  const connected = (linkId) => notebook.connectedIds.includes(linkId);
  switch (id) {
    case 'security_talk':
      endSlotDialogue([
        L('治安責任者', '特別調査員か。ならば聞け。コーヒーハウスは内戦の火種だ。父王の時代、集会から反乱が育った。'),
        L('治安責任者', '根拠なき噂、王政批判、陰謀論。あの店を即刻閉じなければ、ロンドンは再び血を見る。'),
        L('', '治安責任者の主張は筋が通っている。だが、彼の目には別の野心も宿っているように見えた。', { fact: 'fact_security_claim' }),
        L('', 'その頃、酒場では家庭が壊れたという女性が訴えていたらしい。今夜はもう回れない。'),
      ], { IA: 3 }, '1日目夜：酒場で妻の訴えを直接聞く機会を見逃した');
      break;
    case 'wife_talk':
      endSlotDialogue([
        L('恨む市民の妻', 'あんたが調査員かい。聞いておくれ、夫がコーヒーハウスに入り浸って、家には一銭も入れないんだ。'),
        L('恨む市民の妻', 'あんな店、潰してしまえばいい。あたしたちみたいな家庭が、どれだけ壊れたことか。'),
        L('', '訴えは切実だ。だが夫が店で何をしているのか、まだ確かめていない。', { fact: 'fact_wife_claim' }),
        L('', 'その頃、宮殿では治安責任者が閉鎖論を訴えていたらしい。今夜はもう回れない。'),
      ], { ID: 3 }, '1日目夜：宮殿で治安責任者の閉鎖論を直接聞く機会を見逃した');
      break;
    case 'funding_witness':
      endSlotDialogue([
        L('', '印刷所の路地裏。発行者が、顔を隠した相手から分厚い金袋を受け取っている。'),
        L('資金の相手', '号外はもっと煽れ。「カトリックの陰謀」だ。街が騒ぐほど、宮殿は閉鎖に動く。'),
        L('新聞発行者', '……分かってる。部数も伸びるしな。だが、やりすぎれば俺の首も危ない。'),
        L('', '言論の自由を掲げる発行者の裏で、資金が流れていた。', { fact: 'fact_publisher_funding' }),
      ], { IR: 4 });
      break;
    case 'ledger':
      endSlotDialogue([
        L('船員', 'あんた、帳簿が見たいのかい。偽相場の朝、値崩れした茶葉を買い叩いたのは有力商人の仲間だよ。'),
        L('小商人', '俺は噂を信じて積荷を手放した。あいつらは噂が嘘だと知っていたんだ……。'),
        L('', '帳簿の数字と証言が一致した。偽相場はライバル潰しの道具だった。', { fact: 'fact_ledger' }),
      ], { IP: 3, ID: 3 });
      break;
    case 'husband_talk':
      endSlotDialogue([
        L('日雇いを探す夫', '……見られたか。俺はここで日雇いの仕事と、借金の相談先を探してるんだ。'),
        L('日雇いを探す夫', '家に帰れば妻に責められる。だがこの店がなきゃ、仕事の口も、金の相談も、どこへ行けばいい。'),
        L('', '「入り浸って家庭が壊れた」という訴えと、実態が食い違っている。', { fact: 'fact_husband_job' }),
      ], { ID: -2 });
      break;
    case 'wife_confront': {
      const ready = connected('link_husband_truth');
      endSlotDialogue([
        L('恨む市民の妻', 'また来たのかい。店を潰す話なら聞くけどね。'),
        L('あなた', ready
          ? '夫は店で仕事と借金の相談先を探していた。入り浸りじゃなかった。……それでも店を潰せと言うのか。'
          : '夫は店で仕事を探していたようだ。訴えと食い違うんじゃないか。'),
        L('恨む市民の妻', '……っ。あたしだって、最初は店のせいだなんて思ってなかった。'),
        L('恨む市民の妻', '生活費を援助するから、閉鎖を求める嘆願書に署名してくれって、持ちかけられたんだよ。金に困って、断れなかった。'),
        L('', '訴えの裏には、生活費と引き換えの嘆願書という取引があった。', { fact: 'fact_wife_bargain' }),
      ], { ID: -3, IR: -2 });
      break;
    }
    case 'merchant_confront': {
      const ready = connected('link_ledger_proof') || connected('link_merchant_bankruptcy');
      endSlotDialogue([
        L('商人', '調査員か。店の存続を王に進言してくれるんだろうな。'),
        L('あなた', ready
          ? '帳簿を見た。偽相場で小商人を破産させ、積荷を買い叩いたのはあんたの仲間だ。知っていたはずだ。'
          : '偽相場で得をしたのがあんたの仲間だという話を聞いた。'),
        L('商人', '……認めよう。仲間の計略を知りながら、黙っていた。店の信用が傷つけば、閉鎖論に口実を与えるからだ。'),
        L('商人', 'だが本音も聞いてくれ。この店が消えれば、船便も保険も止まり、オランダに海の主導権を奪われる。それだけは本当なんだ。'),
        L('', '不正の隠蔽と、貿易競争への本物の恐怖。商人の表と裏が両方見えた。', { fact: 'fact_merchant_confession' }),
      ], { IV: 2, IR: -3 });
      break;
    }
    case 'arrest_list':
      endSlotDialogue([
        L('', '治安責任者の執務机。書類の束の中に、名前の並んだ紙があった。'),
        L('', '「議会派有力者 一覧 — 閉鎖令布告と同時に拘束」。治安責任者は、政敵の逮捕リストを用意していた。', { fact: 'fact_arrest_list' }),
        L('治安責任者', '……何を見ている。内戦を防ぐための備えだ。お前には関係ない。'),
        L('', '「内戦防止」の主張の裏に、権力拡大の狙いが見えた。'),
      ], { IA: 4 });
      break;
    case 'publisher_confront': {
      const ready = connected('link_funding_broadsheet') || connected('link_funding_arrest');
      endSlotDialogue([
        L('新聞発行者', 'おう、調査員。俺の新聞は言論の自由を守ってるんだぜ。'),
        L('あなた', ready
          ? '路地裏で資金を受け取るのを見た。号外の陰謀論は、部数と資金のために煽っていたんだろう。'
          : '路地裏で金を受け取っていたな。号外の話はどこまで本当なんだ。'),
        L('新聞発行者', '……ちっ。認めるよ。根拠のないスキャンダルも、カトリック陰謀論も、売れるから書いた。資金ももらった。'),
        L('新聞発行者', 'だがな、俺の新聞がなきゃ、宮殿の横暴を誰が暴く。嘘も真実も、同じ印刷機から出てくるんだ。'),
        L('', '煽動の裏側と、それでも残る言論の役割。発行者の表と裏が見えた。', { fact: 'fact_publisher_confront' }),
      ], { IR: -4, IV: 1 });
      break;
    }
    case 'king_mid':
      endSlotDialogue([
        L('チャールズ2世', '中間報告を聞こう。……いや、その前に私の話も聞け。'),
        L('チャールズ2世', '父王は、集まった民衆の前で処刑された。集会というものが、私は今も恐ろしい。'),
        L('チャールズ2世', 'だが商人の税がなければ財政は回らん。店を閉じれば経済が止まり、開けば噂が暴れる。どちらも地獄だ。'),
        L('', '王の恐怖と、財政の現実。その板挟みが、閉鎖令を巡る判断の核心だった。', { fact: 'fact_king_fear' }),
        L('チャールズ2世', '明日の進言、楽しみにしている。証拠の線を、できるだけ多く結んでこい。'),
      ], { IA: -2 });
      break;
    case 'evidence_recovery':
      endSlotDialogue([
        L('', '印刷所の路地で、捨てられた原稿の束を回収した。陰謀論の号外の下書きと、資金の覚書だ。'),
        L('', '証拠はさらに固まった。だがその頃、広場では市民と衛兵が衝突寸前だったらしい。'),
      ], { IR: -3 }, '4日目夜：市民と衛兵の衝突仲裁を見逃した');
      break;
    case 'mediate':
      endSlotDialogue([
        L('市民', '衛兵が店の客を連行しようとしてるんだ！ 何もしてないのに！'),
        L('衛兵', '不穏な集会は取り締まる決まりだ。抵抗すれば拘束する。'),
        L('あなた', '待て。明日の進言で店の扱いが決まる。今夜ここで血を流せば、その判断自体が歪む。双方、下がってくれ。'),
        L('', 'にらみ合いは、かろうじて収まった。噂と取り締まりが互いを煽る連鎖を、肌で感じた。', { fact: 'fact_crisis' }),
        L('', 'その頃、印刷所の路地に残っていた証拠は、誰かに持ち去られたらしい。'),
      ], { ID: -5, IA: -3 }, '4日目夜：印刷所の証拠回収を見逃した');
      break;
  }
}

function finalAudience() {
  const summary = notebook.getSummary();
  story.persuasion = summary.persuasion;
  const weak = story.persuasion === 'weak';
  const intro = [
    L('チャールズ2世', '5日間、ご苦労だった。治安責任者も、商人代表も来ている。進言を聞こう。'),
    L('治安責任者', '調査員、街の混乱は目に見えているはずだ。即刻閉鎖しかあるまい。'),
    L('商人', '店が消えれば経済が止まる。どうか存続を。'),
    ...(weak
      ? [L('チャールズ2世', '……だがお前の手帳は、まだ線が細いな。因果の裏付けが薄い進言は、重みも薄くなるぞ。')]
      : [L('チャールズ2世', '手帳の線が、よく結ばれている。誰の表と裏も、見えてきたようだな。')]),
    L('', `手帳の記録 ${summary.factCount}件、結んだ因果 ${summary.connectionCount}件。これを根拠に進言する。`, {
      choices: Object.values(ENDINGS).map((e) => ({
        label: e.choiceLabel,
        hint: e.choiceHint,
        effect: () => { story.ending = e.id; },
        lines: [
          L('あなた', `私の進言は——${e.choiceLabel}、です。`),
          ...(weak
            ? [L('チャールズ2世', '証拠の線が細い分、私の裁量で条件を厳しくする。……だが、進言そのものは受け入れよう。')]
            : [L('チャールズ2世', '因果が見えた。誰か一人の言い分ではなく、街全体の仕組みとしてな。進言を受け入れる。')]),
          L('', '王の判断が下された。数年後、この街はどうなっているだろうか。'),
        ],
      })),
    }),
  ];
  startDialogue(intro, () => startEpilogue());
}

function startEpilogue() {
  story.phase = 'epilogue_london';
  story.slot = 14;
  story.witness.clear();
  const e = ENDINGS[story.ending];
  worldData.districts.endings[story.ending].visible = true;
  for (const mesh of Object.values(charMeshes)) mesh.visible = false;
  if (npcSystem) for (const h of npcSystem.heroNPCs) h.mesh.visible = h.id === 'patron' && story.ending !== 'closure';
  setLighting('epilogue');
  fadeTo(() => {
    teleport(0, 14, 0);
    showAreaLabel(e.londonTitle);
    updateObjective();
    startDialogue(e.londonLines.map((t) => L('', t)));
  });
}

function startModernEpilogue() {
  story.phase = 'epilogue_modern';
  story.witness.clear();
  if (story.ending !== 'closure') worldData.districts.modernOpen.visible = true;
  if (story.ending === 'free') worldData.districts.modernFree.visible = true;
  setLighting('modern');
  fadeTo(() => {
    teleport(0, -158, 0);
    showAreaLabel(ENDINGS[story.ending].modernTitle);
    updateObjective();
    startDialogue(ENDINGS[story.ending].modernLines.map((t) => L('', t)));
  });
}

function showEndingPanel() {
  story.phase = 'ended';
  const e = ENDINGS[story.ending];
  const summary = notebook.getSummary();
  const title = document.getElementById('ending-title');
  const body = document.getElementById('ending-body');
  if (title) title.textContent = `結末 — ${e.title}`;
  if (body) {
    body.innerHTML = `
      <p class="gain">得られたもの：${e.benefit}</p>
      <p class="loss">失われたもの：${e.sacrifice}</p>
      ${story.persuasion === 'weak' ? '<p>手帳の因果が薄かったため、王の裁量で条件は厳しくなった。もっと線を結んでいれば、進言の重みは増していただろう。</p>' : ''}
      <p>調査の記録：事実 ${summary.factCount}/${summary.totalFacts}件、結んだ因果 ${summary.connectionCount}件。</p>
      ${story.missed.length ? `<p>見逃したこと：<br>${story.missed.map((m) => `・${m}`).join('<br>')}</p>` : '<p>見逃したことはなかった。</p>'}
      <p>正解のない選択だった。別の進言をすれば、別の街が待っている。</p>`;
  }
  const panel = document.getElementById('ending-panel');
  if (panel) panel.classList.add('open');
  setObjective('1675年ロンドン — 終わり', '別の選択の結末も見てみよう。');
}

// ---- interactables ----
function freeTalk(id) {
  const lines = {
    king: [L('チャールズ2世', '調査は進んでいるか。誰の言葉も鵜呑みにするな。')],
    merchant: [L('商人', '店の存続を頼むぞ。船便の知らせは、ここから広がるんだ。')],
    publisher: [L('新聞発行者', '号外は売れてなんぼだ。だが真実も、たまには売れる。')],
    security: [L('治安責任者', '集会は火種だ。それだけは忘れるな。')],
    wife: [L('恨む市民の妻', '生活が苦しいのは本当なんだよ。店のせいかどうかは、別としてね。')],
    husband: [L('日雇いを探す夫', '仕事の口を探してる。心当たりはないかい。')],
  }[id];
  if (lines) startDialogue(lines);
}

function getStoryInteractables() {
  const list = [];
  const add = (id, x, z, label, action, radius = 2.6) => list.push({ id, pos: new THREE.Vector3(x, 0, z), label, action, radius });
  const slot = story.slot;

  if (story.phase === 'modern') {
    add('cafe', -10.4, -168, '[E] 閉まった喫茶店を調べる', () => examineModern('cafe', [
      L('', 'シャッターの降りた喫茶店。「閉店」の貼り紙が色褪せている。'),
      L('', 'この街には、人々が集まって語り合う場所が、ひとつもない。'),
    ]));
    add('kiosk', 8.8, -166, '[E] 売店を調べる', () => examineModern('kiosk', [
      L('', '売店の棚に新聞はない。「新聞は扱っていません」の札だけが掛かっている。'),
      L('', '自由なニュースというものが、この街から消えている。'),
    ]));
    add('plaza', 0, -161, '[E] 静かな広場を見回す', () => examineModern('plaza', [
      L('', '広場に人の姿はまばらで、誰も誰とも話していない。'),
      L('', '議論も、噂話も、集まる場所もない。静かで、空っぽな街だ。'),
    ]), 3.2);
    if (story.examined.size >= 3) {
      add('plaque', 0, -182.4, '[E] 記念碑を読む', () => {
        startDialogue([
          L('', '「この地にコーヒーハウスがあった」——1675年、閉鎖令の審議の末に消えた、と刻まれている。'),
          L('', 'あの時、判断が違っていたら。この街の日常は、まだあったのかもしれない。'),
          L('', '記念碑に触れた瞬間、石畳と川の匂いが押し寄せてきた——。'),
        ], () => fadeTo(startWharfPrologue));
      });
    }
    return list;
  }

  if (story.phase === 'wharf_prologue') {
    add('cargo', 5.2, 93.6, '[E] 積荷の木箱を調べる', () => {
      startDialogue([
        L('', '茶葉の木箱は無傷で、潮の匂いもしない。沈没した船の積荷ではありえない。'),
      ], () => { story.evidence.add('cargo'); recordFactWithToast('fact_cargo_intact'); updateObjective(); });
    });
    add('manifest', -0.5, 92.6, '[E] 船の記録を読む', () => {
      startDialogue([
        L('', '記録板には「東インド船 入港済み」とある。沈没の知らせは、どこにもない。'),
      ], () => { story.evidence.add('manifest'); recordFactWithToast('fact_cargo_intact'); updateObjective(); });
    });
    add('crowd', 2.5, 78.6, story.evidence.size >= 2 ? '[E] 群衆に食い違いを指摘する' : '[E] 群衆の様子を見る', () => {
      if (story.evidence.size >= 2) confrontCrowd();
      else startDialogue([L('', '荷役夫たちが身なりの良い男を取り囲んでいる。まず積荷と船の記録を確かめよう。')]);
    }, 3.0);
    return list;
  }

  if (story.phase === 'epilogue_london') {
    const spots = story.ending === 'closure'
      ? [['door', 0, 1.5, '板の打ち付けられた扉を見る'], ['plaza', 5, 9, '静かな広場を見る'], ['board', 5.0, 8.6, '掲示板を見る']]
      : story.ending === 'conditional'
        ? [['door', 2.5, 1.5, '営業許可の札と衛兵を見る'], ['plaza', -3, 6, '議論する人々を見る'], ['board', 5.0, 8.6, '掲示板を見る']]
        : [['door', 0, 2.5, 'ビラの貼られた店先を見る'], ['plaza', 2, 8, '沸き立つ群衆を見る'], ['fire', 8.6, 4.2, '焼けた荷車を見る']];
    for (const [id, x, z, label] of spots) {
      if (!story.witness.has(id)) add(`wit_${id}`, x, z, `[E] ${label}`, () => {
        story.witness.add(id);
        const e = ENDINGS[story.ending];
        startDialogue([L('', e.londonLines[Math.min(story.witness.size - 1, 2)])], updateObjective);
      });
    }
    if (story.witness.size >= 3) {
      add('to_modern', 0, 18, '[E] 現代へ帰る', () => startModernEpilogue(), 3.0);
    }
    return list;
  }

  if (story.phase === 'epilogue_modern') {
    const spots = [['cafe', -10.4, -168, '喫茶店だった場所を見る'], ['kiosk', 8.8, -166, '売店を見る'], ['plaza', 0, -161, '広場を見る']];
    for (const [id, x, z, label] of spots) {
      if (!story.witness.has(id)) add(`mwit_${id}`, x, z, `[E] ${label}`, () => {
        story.witness.add(id);
        const e = ENDINGS[story.ending];
        startDialogue([L('', e.modernLines[Math.min(story.witness.size - 1, 2)])], () => {
          updateObjective();
          if (story.witness.size >= 3) showEndingPanel();
        });
      });
    }
    return list;
  }

  if (story.phase !== 'slots') return list;

  // Main slot events
  const main = {
    2: [
      ['security_talk', 60, -0.6, '[E] 治安責任者の話を聞く（宮殿）'],
      ['wife_talk', -56, -50.6, '[E] 妻の訴えを聞く（酒場）'],
    ],
    3: [['funding_witness', -67, 17.5, '[E] 路地裏の様子を窺う']],
    4: [['ledger', -14, 80.5, '[E] 帳簿と船員の証言を集める']],
    5: [['husband_talk', 1.8, -2.9, '[E] 夫に話しかける']],
    6: [['wife_confront', -56, -50.6, '[E] 妻に事実を突きつける']],
    7: [['merchant_confront', -2.6, -2.1, '[E] 商人を追及する']],
    8: [['arrest_list', 68.5, -11.2, '[E] 執務机の書類を調べる']],
    9: [['publisher_confront', -62, 3.4, '[E] 発行者を追及する']],
    10: [['king_mid', 64, -8.6, '[E] 王と中間報告をする']],
    11: [
      ['evidence_recovery', -67, 17.5, '[E] 証拠を回収する（印刷所）'],
      ['mediate', 6, 10.5, '[E] 市民と衛兵の間に入る（広場）'],
    ],
    13: [['final', 64, -8.6, '[E] 最終進言をする']],
  }[slot] || [];
  for (const [id, x, z, label] of main) {
    add(id, x, z, label, () => { if (id === 'final') finalAudience(); else slotEvent(id); }, 2.9);
  }

  // Day-5 morning patrol: witness any two districts
  if (slot === 12) {
    for (const [areaId, x, z] of [['coffee', 0, 8], ['print', -62, 8], ['wharf', 0, 86], ['palace', 64, -2], ['tavern', -58, -54]]) {
      if (!story.patrolVisited.has(areaId)) {
        add(`patrol_${areaId}`, x, z, `[E] ${AREAS[areaId].name}の様子を見る`, () => {
          story.patrolVisited.add(areaId);
          const s = statsEngine.stats;
          const mood = s.R >= 60 ? '噂が渦巻き、人々の声が荒い。' : s.A >= 65 ? '衛兵の姿が目立ち、市民は口を閉ざしている。' : '人々は進言の行方を気にしながら、日常を続けている。';
          if (story.patrolVisited.size >= 2) {
            endSlotDialogue([L('', mood), L('', '街の空気は確かめた。宮殿へ向かい、進言の時間だ。')], {});
          } else {
            startDialogue([L('', mood), L('', 'もう1か所、街の様子を見てから宮殿へ向かおう。')], updateObjective);
          }
        }, 3.4);
      }
    }
  }

  // Free talks with present main characters (not the slot's main event)
  const placement = CHARACTER_PLACEMENT[slot] || {};
  const mainIds = new Set(main.map((m) => m[0]));
  for (const [cid, spot] of Object.entries(placement)) {
    if (!Array.isArray(spot)) continue;
    if ([...mainIds].some((m) => m.startsWith(cid))) continue;
    add(`talk_${cid}`, spot[0], spot[1] + 1.4, `[E] ${CHARACTERS[cid].name}に話しかける`, () => freeTalk(cid));
  }

  // Free investigation points in each district (activity everywhere)
  const freePoints = [
    ['press', -62, -3.6, '[E] 印刷機を調べる', '印刷機はまだ温かい。今朝の号外が、ここで刷られた。'],
    ['stall', -9, 78.4, '[E] 市場の値札を見る', statsEngine.stats.P >= 55 ? 'パンの値札が書き直され、昨日より高い。物価の上昇が家計を圧迫している。' : '市場の値札は落ち着いている。船便が続けば、この平穏も続く。'],
    ['terrace', 64, -11.5, '[E] 宮殿のテラスから街を見る', 'テラスからは、コーヒーハウスの灯りと波止場の帆が見える。王の判断ひとつで、この景色が変わる。'],
    ['well', -58, -47.8, '[E] 井戸端の話を聞く', '「店が閉じたら、仕事の口はどこで探せばいいんだろうね」長屋の女性たちが囁いている。'],
    ['ship', 4, 97.5, '[E] 東インド船を眺める', '茶葉と珈琲を積んだ船が停泊している。この交易の知らせが集まる場所こそ、コーヒーハウスだった。'],
  ];
  for (const [id, x, z, label, text] of freePoints) {
    add(`free_${id}`, x, z, label, () => startDialogue([L('', text)]));
  }
  return list;
}

function nearestStoryInteractable() {
  if (dialogueState.active) return null;
  let best = null;
  let bestDist = Infinity;
  for (const it of getStoryInteractables()) {
    const d = playerState.pos.distanceTo(it.pos);
    if (d < it.radius && d < bestDist) { best = it; bestDist = d; }
  }
  return best;
}


// ---------------------------------------------------------------------------
// QA / Debug Panel (?debug=1 ONLY)
// ---------------------------------------------------------------------------

function setupDebugPanel() {
  if (!IS_DEBUG || !ui.qaPanel) return;
  ui.qaPanel.style.display = 'block';
  ui.qaPanel.querySelectorAll('[data-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      statsEngine.applyPreset(btn.dataset.preset);
    });
  });
  const stepBtn = document.getElementById('qa-step-btn');
  if (stepBtn) {
    stepBtn.addEventListener('click', () => statsEngine.step());
  }
}

statsEngine.onChange(() => {
  if (worldData) {
    worldData.noticeRenderer.updateFromStats(statsEngine.getNoticeContent());
    if (playerState.mode === 'inspect_board') renderNoticeOverlay();
  }
  notebook.render();
});

// ---------------------------------------------------------------------------
// Camera Update with Interior Wall Clamping
// ---------------------------------------------------------------------------

function updateCamera(dt) {
  const focus = new THREE.Vector3(
    playerState.pos.x,
    playerState.mode === 'sit' ? 1.15 : 1.42,
    playerState.pos.z
  );
  camState.targetPos.lerp(focus, Math.min(1, dt * 10));

  let desiredDist = camState.distance;
  if (playerState.indoors) {
    desiredDist = Math.min(desiredDist, 3.6);
  }

  const sinY = Math.sin(camState.yaw);
  const cosY = Math.cos(camState.yaw);
  const cosP = Math.cos(camState.pitch);
  const sinP = Math.sin(camState.pitch);

  const offset = new THREE.Vector3(
    sinY * cosP * desiredDist,
    sinP * desiredDist + 0.35,
    cosY * cosP * desiredDist
  );

  const camPos = camState.targetPos.clone().add(offset);

  // Keep camera inside coffee house ceiling & walls when indoors
  if (playerState.indoors) {
    camPos.x = Math.max(-6.4, Math.min(6.4, camPos.x));
    camPos.z = Math.max(-10.4, Math.min(-1.6, camPos.z));
    camPos.y = Math.max(0.6, Math.min(3.85, camPos.y));
  } else {
    camPos.y = Math.max(0.5, camPos.y);
  }

  camera.position.copy(camPos);
  camera.lookAt(camState.targetPos);
}

// ---------------------------------------------------------------------------
// Main Initialization & Loop
// ---------------------------------------------------------------------------

const _projScreen = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
let instLodCounts = {};
let cueDismissed = false;

async function init() {
  setupDebugPanel();
  worldData = await loadAndBuildWorld(scene, statsEngine);

  playerLOD = createThreeLOD(worldData.loaded.character_protagonist, 'player');
  playerLOD.position.copy(playerState.pos);
  playerLOD.rotation.y = playerState.rotY;
  scene.add(playerLOD);

  npcSystem = new NPCSystem(scene, worldData.loaded, statsEngine);
  buildCharacters();
  const nbBtn = document.getElementById('notebook-toggle-btn');
  if (nbBtn) nbBtn.style.display = 'none';
  setLighting('modern');
  updateObjective();
  placeCharacters();
  // QA jumps (hidden, not part of player UI): ?qaSlot=N / ?qaEnding=closure|conditional|free
  if (params.has('qaEnding') && ENDINGS[params.get('qaEnding')]) {
    story.ending = params.get('qaEnding');
    story.notebookUnlocked = true;
    unlockNotebook();
    startEpilogue();
  } else if (params.has('qaSlot')) {
    story.phase = 'slots';
    story.slot = Math.max(0, Math.min(13, Number(params.get('qaSlot')) || 0));
    unlockNotebook();
    setLighting(SLOTS[story.slot].phase);
    const area = SLOTS[story.slot].area || 'coffee';
    teleport(AREAS[area].center.x, AREAS[area].center.z + 8, 0);
    placeCharacters();
    updateObjective();
  }

  // Initial camera placement & shader pre-warm (Playbook ch. 9/10)
  updateCamera(1.0);
  for (const lod of worldData.uniqueLODs) lod.update(camera);
  for (const g of Object.values(worldData.instGroups)) g.update(camera.position, null);
  npcSystem.update(0.016, playerState.pos, camera);

  await renderer.compileAsync(scene, camera);

  if (ui.loading) ui.loading.classList.add('hidden');
  window.__LONDON1675__ = {
    isReady: true,
    statsEngine,
    notebook,
    playerState,
    getMetrics: () => ({
      player: { x: +playerState.pos.x.toFixed(2), z: +playerState.pos.z.toFixed(2), mode: playerState.mode, indoors: playerState.indoors },
      stats: statsEngine.getSnapshot(),
      npc: npcSystem.getMetrics(),
      instancing: instLodCounts,
      notebook: notebook.getSummary(),
      story: {
        phase: story.phase, slot: story.slot, area: story.currentArea,
        examined: story.examined.size, evidence: story.evidence.size,
        missed: [...story.missed], ending: story.ending,
        witness: story.witness.size, patrol: story.patrolVisited.size,
        dialogueActive: dialogueState.active,
        choices: dialogueState.script?.[dialogueState.index]?.choices?.length || 0,
      },
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    setPlayerPos: (x, z) => {
      playerState.mode = 'walk';
      playerState.pos.set(x, 0, z);
      resolveCollisions(playerState.pos, playerState.radius);
    },
    triggerContextAction,
    story,
    teleportArea: (id) => { const a = AREAS[id]; if (a) teleport(a.center.x, a.center.z + 8, 0); },
    setCamYaw: (yaw) => { camState.yaw = yaw; },
  };

  let lastTime = performance.now();
  let lodFrame = 0;

  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    const moveDt = Math.min(0.25, (now - lastTime) / 1000); // keep walking speed real-time on low-fps devices
    lastTime = now;

    // Input movement vector
    let ix = touchInput.moveX;
    let iz = touchInput.moveY;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;

    const moving = (ix * ix + iz * iz) > 0.02 && !notebook.isOpen && !dialogueState.active;

    if (moving) {
      if (playerState.mode === 'sit') {
        playerState.mode = 'walk';
        playerState.pos.set(-0.2, 0, -5.2);
        stopDialogue();
      } else if (playerState.mode === 'inspect_board') {
        closeNoticeInspection();
      }

      const len = Math.hypot(ix, iz);
      const nx = ix / len;
      const nz = iz / len;
      const sinY = Math.sin(camState.yaw);
      const cosY = Math.cos(camState.yaw);
      const worldX = nx * cosY + nz * sinY;
      const worldZ = -nx * sinY + nz * cosY;

      playerState.pos.x += worldX * playerState.moveSpeed * moveDt;
      playerState.pos.z += worldZ * playerState.moveSpeed * moveDt;
      resolveCollisions(playerState.pos, playerState.radius);

      const targetYaw = Math.atan2(worldX, worldZ);
      let diff = targetYaw - playerState.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerState.rotY += diff * Math.min(1, dt * 12);

      playerState.walkPhase += dt * 10.5;
      sound.playFootstep(playerState.indoors ? 'wood' : 'stone');
    }

    // Track indoor state
    playerState.indoors =
      playerState.pos.x > -7.1 &&
      playerState.pos.x < 7.1 &&
      playerState.pos.z > -11.1 &&
      playerState.pos.z < -0.9;

    sound.setAmbience(playerState.indoors, statsEngine.getTensionBand());

    // Player rig pose
    if (playerState.mode === 'sit') {
      playerLOD.position.set(playerState.pos.x, -0.30, playerState.pos.z);
      playerLOD.rotation.y = playerState.rotY;
      applyCharacterPose(playerLOD, 'sit', now * 0.001);
    } else {
      playerLOD.position.set(playerState.pos.x, 0, playerState.pos.z);
      playerLOD.rotation.y = playerState.rotY;
      applyCharacterPose(playerLOD, moving ? 'walk' : 'idle', playerState.walkPhase);
    }
    playerLOD.update(camera);

    // Subtle warm fireplace flicker
    hearthLight.intensity = 5.5 + Math.sin(now * 0.008) * 0.65 + Math.cos(now * 0.017) * 0.35;

    // Eavesdrop dialogue progression & ambient whispers
    if (dialogueState.active && dialogueState.auto) {
      dialogueState.timer += dt;
      if (dialogueState.timer >= dialogueState.lineDuration) {
        advanceDialogue();
      }
    } else if (!dialogueState.active && playerState.mode === 'walk' && !notebook.isOpen && story.phase === 'slots') {
      const whisper = npcSystem.getNearbyWhisper(playerState.pos, now * 0.001);
      if (whisper && ui.subtitleBox && ui.subtitleSpeaker && ui.subtitleText) {
        ui.subtitleSpeaker.textContent = '街の声';
        ui.subtitleText.textContent = whisper;
        ui.subtitleBox.classList.add('visible');
      } else if (ui.subtitleBox) {
        ui.subtitleBox.classList.remove('visible');
      }
    }

    // Contextual action pill
    const act = !notebook.isOpen ? getCurrentContextAction() : null;
    if (ui.promptPill) {
      if (act) {
        ui.promptPill.textContent = act.label;
        ui.promptPill.classList.add('visible');
      } else {
        ui.promptPill.classList.remove('visible');
      }
    }

    updateCamera(dt);

    // Update LODs & InstancedMesh LOD buckets + frustum culling
    lodFrame += 1;
    if (lodFrame % 2 === 0) {
      camera.updateMatrixWorld();
      _projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      _frustum.setFromProjectionMatrix(_projScreen);

      for (const lod of worldData.uniqueLODs) lod.update(camera);
      const summary = {};
      for (const [k, g] of Object.entries(worldData.instGroups)) {
        summary[k] = g.update(camera.position, _frustum);
      }
      instLodCounts = summary;
    }

    npcSystem.update(dt, playerState.pos, camera);

    // Update QA panel if ?debug=1
    if (IS_DEBUG && ui.qaReadout && lodFrame % 10 === 0) {
      const s = statsEngine.getSnapshot();
      const nm = npcSystem.getMetrics();
      const lodTotals = Object.values(instLodCounts).reduce(
        (acc, c) => {
          acc.LOD0 += c.LOD0 || 0;
          acc.LOD1 += c.LOD1 || 0;
          acc.LOD2 += c.LOD2 || 0;
          acc.culled += c.culled || 0;
          return acc;
        },
        { LOD0: 0, LOD1: 0, LOD2: 0, culled: 0 }
      );
      ui.qaReadout.textContent =
        `Pos:(${playerState.pos.x.toFixed(1)},${playerState.pos.z.toFixed(1)}) ${playerState.indoors ? 'IN' : 'OUT'}\n` +
        `Stats V:${s.V.toFixed(1)} R:${s.R.toFixed(1)} P:${s.P.toFixed(1)} D:${s.D.toFixed(1)} A:${s.A.toFixed(1)} [${s.tensionBand}]\n` +
        `NPCs: ${nm.materializedCount}/${nm.totalRecords} (near:${nm.nearCount} mid:${nm.midCount} far:${nm.farCount} avoid:${nm.avoidingCount})\n` +
        `InstLOD: 0:${lodTotals.LOD0} 1:${lodTotals.LOD1} 2:${lodTotals.LOD2} cull:${lodTotals.culled}\n` +
        `DrawCalls:${renderer.info.render.calls} Tris:${renderer.info.render.triangles}`;
    }

    // Area detection & label
    let nearestArea = story.currentArea;
    let nearestDist = Infinity;
    for (const a of Object.values(AREAS)) {
      const d = Math.hypot(playerState.pos.x - a.center.x, playerState.pos.z - a.center.z);
      if (d < a.radius && d < nearestDist) { nearestArea = a.id; nearestDist = d; }
    }
    if (nearestArea !== story.currentArea) {
      story.currentArea = nearestArea;
      if (story.phase === 'slots') showAreaLabel(AREAS[nearestArea].name);
    }
    for (const mesh of Object.values(charMeshes)) {
      if (mesh.visible) { mesh.update(camera); applyCharacterPose(mesh, 'idle', now * 0.001); }
    }
    if (dockersGroup?.visible) dockersGroup.children.forEach((m, i) => { m.update(camera); applyCharacterPose(m, 'idle', now * 0.001 + i); });
    dirLight.position.set(playerState.pos.x + 16, 26, playerState.pos.z + 18);
    dirLight.target.position.copy(playerState.pos);
    dirLight.target.updateMatrixWorld();

    renderer.render(scene, camera);
  }

  requestAnimationFrame(animate);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

init().catch((err) => {
  console.error('Initialization failed:', err);
  if (ui.loading) {
    ui.loading.textContent = '読み込みに失敗しました。ページを再読み込みしてください。';
  }
});
