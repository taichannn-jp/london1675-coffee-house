import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MacroStatsEngine } from './macroStats.js';
import { SoundEngine } from './audio.js';
import { NotebookSystem, FACT_CATALOG } from './notebook.js';
import { loadAndBuildWorld } from './worldBuilder.js';
import { NPCSystem, applyCharacterPose } from './npcBubble.js';
import { createThreeLOD } from './worldBuilder.js';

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

const notebook = new NotebookSystem({
  sound,
  statsEngine,
  onStateChange: (summary) => {
    if (summary.phase1Complete) {
      showToast('手帳に手がかりと因果が記録された（このまま街を歩き続けることもできる）');
    }
  },
});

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
  pos: new THREE.Vector3(0, 0, 11.8),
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
  targetPos: new THREE.Vector3(0, 1.35, 11.8),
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
};

function startDialogue(script) {
  dialogueState.active = true;
  dialogueState.script = script;
  dialogueState.index = 0;
  dialogueState.timer = 0;
  showDialogueLine();
}

function stopDialogue() {
  dialogueState.active = false;
  dialogueState.script = null;
  if (ui.subtitleBox) ui.subtitleBox.classList.remove('visible');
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
}

function advanceDialogue() {
  if (!dialogueState.active) return;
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

  if (act.type === 'sit_eavesdrop') {
    playerState.mode = 'sit';
    playerState.pos.copy(worldData.eavesdropSeat.position);
    playerState.rotY = worldData.eavesdropSeat.rotY;
    camState.yaw = 0.72;
    camState.pitch = 0.24;
    sound.playFootstep('wood');
    startDialogue(TABLE_DIALOGUE);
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

// ---------------------------------------------------------------------------
// Input Handlers (PC WASD + Mouse Drag/Wheel + Mobile Virtual Stick & Swipe)
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  sound.unlock();
  const k = e.key.toLowerCase();
  keys.add(k);

  if (k === 'n' || k === 'tab') {
    e.preventDefault();
    notebook.toggle();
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
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    setPlayerPos: (x, z) => {
      playerState.mode = 'walk';
      playerState.pos.set(x, 0, z);
      resolveCollisions(playerState.pos, playerState.radius);
    },
    triggerContextAction,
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

    const moving = (ix * ix + iz * iz) > 0.02 && !notebook.isOpen;

    if (moving) {
      if (!cueDismissed && ui.openingCue) {
        cueDismissed = true;
        setTimeout(() => ui.openingCue?.classList.add('faded'), 2500);
      }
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
    if (dialogueState.active) {
      dialogueState.timer += dt;
      if (dialogueState.timer >= dialogueState.lineDuration) {
        advanceDialogue();
      }
    } else if (playerState.mode === 'walk' && !notebook.isOpen) {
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
