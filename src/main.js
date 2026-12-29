import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { MacroStatsEngine } from './macroStats.js';
import { SoundEngine } from './audio.js';
import { NotebookSystem, FACT_CATALOG } from './notebook.js';
import { loadAndBuildWorld } from './worldBuilder.js';
import { NPCSystem, applyCharacterPose } from './npcBubble.js';
import { createThreeLOD } from './worldBuilder.js';
import { AREAS, SLOTS, CHARACTERS, CHARACTER_PLACEMENT, ENDINGS, EPILOGUE_SCENES, slotLabel } from './story.js';
import { playGeneratedVideo } from './videoMovie.js';
import { generateReply } from './aiClient.js';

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

const notebook = new NotebookSystem({ sound, statsEngine, onStateChange: () => {}, onConnect: (link) => playFlashback(link) });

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
const SKY_COLOR = 0x62707e;
scene.background = new THREE.Color(SKY_COLOR);
scene.fog = new THREE.FogExp2(SKY_COLOR, 0.0085);

const camera = new THREE.PerspectiveCamera(54, window.innerWidth / window.innerHeight, 0.15, 320);

// Atmospheric 1675 London sky dome (horizon mist + drifting overcast clouds + low December sun scatter)
const skyUniforms = {
  uTopColor: { value: new THREE.Color(0x415266) },
  uHorizonColor: { value: new THREE.Color(0x9ea1a0) },
  uSunDir: { value: new THREE.Vector3(0.55, 0.22, 0.80).normalize() },
  uSunColor: { value: new THREE.Color(0xf8d7a6) },
  uTime: { value: 0.0 },
};
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(285, 28, 18),
  new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTopColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uTime;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos - cameraPosition);
        float h = clamp(dir.y * 1.45 + 0.06, 0.0, 1.0);
        vec3 col = mix(uHorizonColor, uTopColor, pow(h, 0.68));
        // Subtle drifting winter cloud bands (cheap trig, zero texture fetch)
        vec2 cuv = dir.xz / (max(0.18, dir.y + 0.14));
        float cloud = sin(cuv.x * 1.4 + uTime * 0.04) * cos(cuv.y * 1.1 - uTime * 0.03)
                    + 0.5 * sin(cuv.x * 3.1 - cuv.y * 2.2 + uTime * 0.07);
        float cmask = smoothstep(0.15, 1.15, cloud) * smoothstep(0.05, 0.45, dir.y);
        col = mix(col, mix(uHorizonColor, uSunColor, 0.32), cmask * 0.22);
        // Low December sun glow & warm atmospheric haze near horizon
        float sunAmt = max(dot(dir, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sunAmt, 16.0) * 0.38 + pow(sunAmt, 3.2) * 0.12);
        float band = exp(-abs(dir.y) * 9.0);
        col = mix(col, mix(uHorizonColor, uSunColor, 0.20), band * 0.32);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  })
);
skyDome.renderOrder = -10;
scene.add(skyDome);

// Subtle coal-smoke & Thames river-mist particles (1 draw call)
const mistSystem = (() => {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(225,228,232,0.42)');
  grad.addColorStop(0.55, 'rgba(205,210,218,0.16)');
  grad.addColorStop(1, 'rgba(195,200,208,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);

  const count = 130;
  const pos = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const isChimney = i < 40;
    const isRiver = i >= 40 && i < 85;
    if (isChimney) {
      const bases = [[-3.8, 9.5, -9.8], [4.6, 9.5, -7.2], [-62, 11.2, -14], [-58, 10.5, -68], [22, 13.0, 74]];
      const b = bases[i % bases.length];
      pos[i * 3] = b[0] + (((i * 17) % 10) - 5) * 0.3;
      pos[i * 3 + 1] = b[1] + (i % 7) * 0.9;
      pos[i * 3 + 2] = b[2] + (((i * 23) % 10) - 5) * 0.3;
    } else if (isRiver) {
      pos[i * 3] = (((i * 37) % 100) - 50) * 1.1;
      pos[i * 3 + 1] = 0.6 + (i % 5) * 0.5;
      pos[i * 3 + 2] = 100 + ((i * 19) % 24);
    } else {
      pos[i * 3] = (((i * 53) % 140) - 70);
      pos[i * 3 + 1] = 1.0 + (i % 6) * 0.6;
      pos[i * 3 + 2] = (((i * 41) % 160) - 70);
    }
    seeds[i] = (i * 1.37) % (Math.PI * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: tex, size: 7.5, transparent: true, opacity: 0.24, depthWrite: false, color: 0xd6dce2,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return { pts, pos, seeds, count, basePos: new Float32Array(pos) };
})();

// PMREM Environment for wet cobblestone & brass specular reflections
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new RoomEnvironment();
const envRT = pmrem.fromScene(envScene, 0.04);
scene.environment = envRT.texture;
// RoomEnvironment is a bright studio; keep it low so overcast London keeps its colours.
scene.environmentIntensity = 0.38;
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

// Fixed district warm street lanterns / palace braziers (pooled at startup)
for (const [lx, ly, lz, col, inten, dist] of [
  [-62, 3.2, 2, 0xffaa52, 3.4, 15],
  [-58, 3.0, -56, 0xff9a44, 3.8, 16],
  [64, 3.4, -9.5, 0xff8a36, 4.4, 18],
  [-4, 3.2, 82, 0xffb35c, 3.2, 16],
]) {
  const pl = new THREE.PointLight(col, inten, dist, 1.5);
  pl.position.set(lx, ly, lz);
  scene.add(pl);
}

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
// ---------------------------------------------------------------------------
// Hackney carriage (辻馬車): the era's vehicle. One carriage waits at a stand
// near each district; boarding lets the player choose a destination and ride
// there along the streets (camera follows, Space skips to arrival).
// ---------------------------------------------------------------------------
const CARRIAGE_STANDS = {
  coffee: { x: 5, z: 18 },
  print: { x: -54, z: 9 },
  wharf: { x: 5, z: 78 },
  palace: { x: 56, z: -3 },
  tavern: { x: -50, z: -50 },
};
// street routes from each stand to the plaza hub
const CARRIAGE_ROUTES = {
  coffee: [[5, 18], [2, 10]],
  print: [[-54, 9], [-54, 6], [-6, 6], [0, 8]],
  wharf: [[5, 78], [3, 44], [3, 18], [2, 10]],
  palace: [[56, -3], [56, -6], [8, -6], [2, 2], [2, 10]],
  tavern: [[-50, -50], [-38, -38], [-20, -16], [-5, 2], [2, 10]],
};
const carriage = {
  group: null, wheels: [], legs: [], horse: null,
  pos: new THREE.Vector3(CARRIAGE_STANDS.coffee.x, 0, CARRIAGE_STANDS.coffee.z),
  yaw: 0, stand: 'coffee', riding: false, path: [], seg: 0, speed: 0, dest: null, trot: 0,
};

function buildCarriage() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.85 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x23202b, roughness: 0.55, metalness: 0.15 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xc9a24d, roughness: 0.4, metalness: 0.7 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x2c3e46, roughness: 0.15, metalness: 0.4, emissive: 0x1a1408 });
  const horseMat = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 0.9 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.95 });
  const box = (mat, w, h, d, x, y, z, parent = g) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m;
  };
  // cabin (forward = +Z, horse ahead)
  box(cabinMat, 1.5, 1.25, 1.9, 0, 1.55, -0.7);
  box(cabinMat, 1.62, 0.14, 2.05, 0, 2.24, -0.7); // roof
  box(trim, 1.54, 0.06, 1.94, 0, 0.95, -0.7);
  for (const sx of [-1, 1]) {
    box(glass, 0.04, 0.62, 0.8, sx * 0.76, 1.78, -0.7); // side windows
    box(trim, 0.05, 0.05, 0.9, sx * 0.77, 1.44, -0.7);
  }
  box(glass, 0.9, 0.55, 0.04, 0, 1.8, 0.27); // front window
  box(wood, 1.3, 0.1, 0.5, 0, 1.28, 0.62); // driver bench
  box(wood, 1.3, 0.55, 0.08, 0, 1.05, 0.88); // footboard
  // driver: cloaked figure with a tricorn-ish hat
  const driver = new THREE.Group(); driver.position.set(0, 1.33, 0.6); g.add(driver);
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.42, 4, 10),
    new THREE.MeshStandardMaterial({ color: 0x33402e, roughness: 0.95 }));
  torso.position.y = 0.42; torso.castShadow = true; driver.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xc9a07c, roughness: 0.8 }));
  head.position.y = 0.88; driver.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.05, 14), darkMat);
  hat.position.y = 1.0; driver.add(hat);
  const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.16, 0.16, 12), darkMat);
  hatTop.position.y = 1.09; driver.add(hatTop);
  // shafts to the horse
  for (const sx of [-1, 1]) {
    const shaft = box(wood, 0.06, 0.06, 1.9, sx * 0.55, 1.02, 1.55);
    shaft.rotation.x = 0.06;
  }
  // wheels
  const wheel = (r, x, z) => {
    const w = new THREE.Group(); w.position.set(x, r, z);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, 22), wood);
    rim.rotation.y = Math.PI / 2; rim.castShadow = true; w.add(rim);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, r * 2 - 0.06, 6), wood);
      spoke.rotation.x = (i / 6) * Math.PI; w.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 10), trim);
    hub.rotation.z = Math.PI / 2; w.add(hub);
    g.add(w); carriage.wheels.push({ g: w, r }); return w;
  };
  wheel(0.72, -0.85, -1.25); wheel(0.72, 0.85, -1.25);
  wheel(0.5, -0.8, 0.55); wheel(0.5, 0.8, 0.55);
  // horse
  const horse = new THREE.Group(); horse.position.set(0, 0, 3.1); g.add(horse);
  carriage.horse = horse;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.05, 6, 12), horseMat);
  body.rotation.x = Math.PI / 2; body.position.y = 1.32; body.castShadow = true; horse.add(body);
  const neck = box(horseMat, 0.34, 0.85, 0.42, 0, 1.72, 0.78, horse); neck.rotation.x = -0.62;
  const skull = box(horseMat, 0.3, 0.34, 0.78, 0, 2.02, 1.18, horse); skull.rotation.x = 0.5;
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), darkMat);
    ear.position.set(sx * 0.1, 2.24, 0.94); horse.add(ear);
  }
  const mane = box(darkMat, 0.1, 0.8, 0.3, 0, 1.86, 0.62, horse); mane.rotation.x = -0.62;
  const tail = box(darkMat, 0.14, 0.85, 0.14, 0, 1.15, -0.95, horse); tail.rotation.x = 0.35;
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.09, 8, 16), darkMat);
  collar.position.set(0, 1.5, 0.62); collar.rotation.x = 0.5; horse.add(collar);
  for (const [lx, lz] of [[-0.24, 0.62], [0.24, 0.62], [-0.24, -0.62], [0.24, -0.62]]) {
    const hip = new THREE.Group(); hip.position.set(lx, 1.12, lz); horse.add(hip);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, 1.12, 8), horseMat);
    leg.position.y = -0.56; leg.castShadow = true; hip.add(leg);
    const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.1, 8), darkMat);
    hoof.position.y = -1.1; hip.add(hoof);
    carriage.legs.push(hip);
  }
  g.position.copy(carriage.pos);
  scene.add(g);
  carriage.group = g;
}
buildCarriage();

function carriageRoute(from, to) {
  const a = CARRIAGE_ROUTES[from];
  const b = [...CARRIAGE_ROUTES[to]].reverse();
  return [...a, ...b.slice(1)].map(([x, z]) => new THREE.Vector3(x, 0, z));
}

function boardCarriage() {
  const dests = Object.keys(CARRIAGE_STANDS).filter((id) => id !== carriage.stand);
  let chosen = null;
  startDialogue([
    { speaker: '御者', text: '辻馬車だ。どこまで行く？', choices: [
      ...dests.map((id) => ({
        label: AREAS[id].name,
        effect: () => { chosen = id; },
        lines: [{ speaker: '御者', text: `${AREAS[id].name}だな。乗りな。` }],
      })),
      { label: 'やめておく', lines: [{ speaker: '御者', text: 'そうかい。' }] },
    ] },
  ], () => { if (chosen) startCarriageRide(chosen); });
}

function startCarriageRide(dest) {
  carriage.dest = dest;
  carriage.path = carriageRoute(carriage.stand, dest);
  carriage.seg = 1;
  carriage.riding = true;
  carriage.speed = 0;
  if (playerLOD) playerLOD.visible = false;
  camState.distance = 7.2;
  showToast(`辻馬車で${AREAS[dest].name}へ（スペースで到着まで飛ばす）`);
}

function finishCarriageRide() {
  const dest = carriage.dest;
  const stand = CARRIAGE_STANDS[dest];
  carriage.pos.set(stand.x, 0, stand.z);
  carriage.stand = dest;
  carriage.riding = false;
  carriage.speed = 0;
  carriage.group.position.copy(carriage.pos);
  // step down beside the cabin
  const side = new THREE.Vector3(Math.cos(carriage.yaw), 0, -Math.sin(carriage.yaw));
  playerState.pos.copy(carriage.pos).addScaledVector(side, 1.9);
  playerState.pos.y = 0;
  resolveCollisions(playerState.pos, playerState.radius);
  if (playerLOD) playerLOD.visible = true;
  camState.distance = 4.8;
  showToast(`${AREAS[dest].name}に着いた`);
}

function updateCarriage(dt) {
  if (!carriage.riding) return;
  const target = carriage.path[carriage.seg];
  if (!target) { finishCarriageRide(); return; }
  const to = target.clone().sub(carriage.pos); to.y = 0;
  const dist = to.length();
  const last = carriage.seg >= carriage.path.length - 1;
  const cruise = last && dist < 7 ? Math.max(2.2, dist * 1.1) : 10.5;
  carriage.speed += (cruise - carriage.speed) * Math.min(1, dt * 0.9);
  if (dist < 0.6) { carriage.seg += 1; return; }
  const dir = to.normalize();
  const targetYaw = Math.atan2(dir.x, dir.z);
  let diff = targetYaw - carriage.yaw;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  carriage.yaw += diff * Math.min(1, dt * 2.2);
  const step = Math.min(dist, carriage.speed * dt);
  carriage.pos.addScaledVector(dir, step);
  carriage.group.position.copy(carriage.pos);
  carriage.group.position.y = Math.abs(Math.sin(carriage.trot * 2)) * 0.03;
  carriage.group.rotation.y = carriage.yaw;
  carriage.trot += dt * carriage.speed * 1.15;
  for (const w of carriage.wheels) w.g.rotation.x += (step / w.r);
  carriage.legs.forEach((hip, i) => {
    hip.rotation.x = Math.sin(carriage.trot + (i % 2 === 0 ? 0 : Math.PI) + (i > 1 ? 0.5 : 0)) * 0.55;
  });
  if (carriage.horse) carriage.horse.position.y = Math.abs(Math.sin(carriage.trot)) * 0.05;
  playerState.pos.copy(carriage.pos);
  playerState.rotY = carriage.yaw;
}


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
// Cinematic engine: letterbox + camera shots + subtitles. Always skippable.
// shot: { cam:[x,y,z], look:[x,y,z], speaker, text, dur, title, subtitle, alert, onStart }
// ---------------------------------------------------------------------------
const cine = { active: false, shots: [], index: 0, t: 0, onDone: null, fromCam: null, fromLook: null, name: '' };
// 離れた地点どうしを直線で飛ぶと建物を突き抜けるので、カットして短く寄る
const CINE_CUT_DIST = 12;
function cutTo(shot) {
  cine.fromLook = new THREE.Vector3(...shot.look);
  cine.fromCam = new THREE.Vector3(...shot.cam).lerp(cine.fromLook, -0.04);
}
function playCinematic(name, shots, onDone = null) {
  if (!shots?.length) { onDone?.(); return; }
  cine.active = true; cine.name = name; cine.shots = shots; cine.index = 0; cine.t = 0; cine.onDone = onDone;
  cine.fromCam = camera.position.clone();
  cine.fromLook = camState.targetPos.clone();
  if (cine.fromCam.distanceTo(new THREE.Vector3(...shots[0].cam)) > CINE_CUT_DIST) cutTo(shots[0]);
  document.body.classList.add('cinematic');
  if (ui.subtitleBox) ui.subtitleBox.classList.remove('visible');
  showCineShot();
}
function showCineShot() {
  const shot = cine.shots[cine.index];
  if (!shot) { endCinematic(); return; }
  cine.t = 0;
  if (cine.index > 0) {
    const prev = cine.shots[cine.index - 1];
    cine.fromCam = new THREE.Vector3(...prev.cam);
    cine.fromLook = new THREE.Vector3(...prev.look);
    if (cine.fromCam.distanceTo(new THREE.Vector3(...shot.cam)) > CINE_CUT_DIST) cutTo(shot);
  }
  shot.onStart?.();
  const titleEl = document.getElementById('cine-title');
  if (titleEl) {
    titleEl.querySelector('.t1').textContent = shot.title || '';
    titleEl.querySelector('.t2').textContent = shot.subtitle || '';
    titleEl.classList.toggle('alert', !!shot.alert);
    titleEl.classList.toggle('visible', !!shot.title);
  }
  if (shot.text) {
    if (ui.subtitleSpeaker) ui.subtitleSpeaker.textContent = shot.speaker || '';
    if (ui.subtitleText) ui.subtitleText.textContent = shot.text;
    if (ui.subtitleBox) ui.subtitleBox.classList.add('visible');
  } else if (ui.subtitleBox) ui.subtitleBox.classList.remove('visible');
}
function nextCineShot() {
  cine.index += 1;
  if (cine.index >= cine.shots.length) endCinematic();
  else showCineShot();
}
function endCinematic() {
  if (!cine.active) return;
  cine.active = false;
  document.body.classList.remove('cinematic');
  const titleEl = document.getElementById('cine-title');
  if (titleEl) titleEl.classList.remove('visible');
  if (ui.subtitleBox) ui.subtitleBox.classList.remove('visible');
  // run any skipped shots' world changes so skipping never breaks the story
  for (let i = cine.index; i < cine.shots.length; i++) cine.shots[i].onStart?.();
  const cb = cine.onDone; cine.onDone = null; cine.shots = [];
  camState.targetPos.set(playerState.pos.x, 1.42, playerState.pos.z);
  if (cb) cb();
}
function updateCinematic(dt) {
  if (!cine.active) return;
  const shot = cine.shots[cine.index];
  if (!shot) return;
  cine.t += dt;
  const p = Math.min(1, cine.t / Math.max(0.6, shot.dur));
  const ease = p * p * (3 - 2 * p);
  let cam;
  let look;
  if (shot.camEnd) {
    // Dedicated cinematic pan/dolly within the shot
    cam = new THREE.Vector3(...shot.cam).lerp(new THREE.Vector3(...shot.camEnd), ease);
    const lEnd = shot.lookEnd || shot.look;
    look = new THREE.Vector3(...shot.look).lerp(new THREE.Vector3(...lEnd), ease);
  } else {
    const k = Math.min(1, cine.t / Math.max(0.6, shot.dur * 0.55));
    const e = k * k * (3 - 2 * k);
    cam = cine.fromCam.clone().lerp(new THREE.Vector3(...shot.cam), e);
    look = cine.fromLook.clone().lerp(new THREE.Vector3(...shot.look), e);
    cam.lerp(look, Math.min(0.12, cine.t * 0.02));
  }
  camera.position.copy(cam);
  camera.lookAt(look);
  if (cine.t >= shot.dur) nextCineShot();
}
document.getElementById('cine-skip')?.addEventListener('click', () => endCinematic());
function playFlashback(link) {
  // 2-3s memory flash when two facts connect (notebook stays open underneath)
  const fl = document.getElementById('flash-overlay');
  if (fl) { fl.style.opacity = '0.85'; setTimeout(() => { fl.style.opacity = '0'; }, 140); }
  showToast(`因果がつながった：${link.title}`);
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
  if (!worldData || cine.active) return null;
  if (playerState.mode === 'sit') {
    return { type: 'stand', label: '[E] 席を立つ' };
  }
  if (playerState.mode === 'inspect_board') {
    return { type: 'close_board', label: '[E] 張り紙から離れる' };
  }

  if (story.phase === 'slots' && !carriage.riding &&
      playerState.pos.distanceTo(carriage.pos) < 3.4) {
    return { type: 'board_carriage', label: '[E] 辻馬車に乗る' };
  }

  const storyIt = nearestStoryInteractable();
  if (storyIt) return { type: 'story', label: storyIt.label, action: storyIt.action };

  const distSeat = playerState.pos.distanceTo(worldData.eavesdropSeat.position);
  if (distSeat < 2.2) {
    return { type: 'sit_eavesdrop', label: '[E] 隣の席に座る' };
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

  if (act.type === 'board_carriage') {
    boardCarriage();
  } else if (act.type === 'story') {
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
const trailerBtn = document.getElementById('trailer-replay-btn');
if (trailerBtn) {
  trailerBtn.addEventListener('click', () => {
    if (cine.active || dialogueState.active) return;
    playStandaloneTrailer(() => { updateObjective(); });
  });
}


// ---------------------------------------------------------------------------
// 実AI会話: 近くの住民にTキーで話しかける。判断・返答は実AI。
// 失敗時はテンプレートで誤魔化さず、明示して再試行できる。
// ---------------------------------------------------------------------------
const aiChat = { open: false, target: null, history: [], busy: false, lastText: '' };
const aiChatEl = {
  panel: document.getElementById('ai-chat'),
  name: document.getElementById('ai-chat-name'),
  log: document.getElementById('ai-chat-log'),
  input: document.getElementById('ai-chat-input'),
  send: document.getElementById('ai-chat-send'),
  close: document.getElementById('ai-chat-close'),
};

function nearestTalkTarget() {
  if (!npcSystem) return null;
  let best = null; let bestD = 4.5;
  for (const c of npcSystem.citizens) {
    if (!c.materialized) continue;
    const d = Math.hypot(c.x - playerState.pos.x, c.z - playerState.pos.z);
    if (d < bestD) { bestD = d; best = { name: c.occupation, occupation: c.occupation, goal: c.goal }; }
  }
  for (const h of npcSystem.heroNPCs) {
    const d = Math.hypot(h.mesh.position.x - playerState.pos.x, h.mesh.position.z - playerState.pos.z);
    if (d < bestD) { bestD = d; best = { name: h.role, occupation: h.role, goal: 'コーヒーハウスで過ごしている' }; }
  }
  return best;
}

function aiChatAdd(cls, text) {
  const div = document.createElement('div');
  div.className = `ai-msg ${cls}`;
  div.textContent = text;
  aiChatEl.log.appendChild(div);
  aiChatEl.log.scrollTop = aiChatEl.log.scrollHeight;
  return div;
}

function openAiChat(target) {
  aiChat.open = true;
  aiChat.target = target;
  aiChat.history = [];
  aiChatEl.name.textContent = target.name;
  aiChatEl.log.innerHTML = '';
  aiChatEl.panel.classList.add('open');
  keys.clear();
  aiChatEl.input.focus();
}

function closeAiChat() {
  aiChat.open = false;
  aiChatEl.panel.classList.remove('open');
  aiChatEl.input.blur();
}

async function sendAiChat(text) {
  if (!text || aiChat.busy) return;
  aiChat.busy = true;
  aiChat.lastText = text;
  aiChatAdd('me', text);
  const thinking = aiChatAdd('them', '…');
  const t = aiChat.target;
  const system = [
    'あなたは1675年12月のロンドンに暮らす' + t.occupation + 'です。',
    '今の用事: ' + t.goal + '。',
    '時代背景: チャールズ2世の治世。コーヒーハウスが流行し、新聞や噂が集まる場所になっている。王がコーヒーハウスを閉鎖するという噂も流れている。大ペスト（1665年）と大火（1666年）の記憶がまだ新しい。',
    '現代の知識・技術・言葉は知りません。知らないことは知らないと答えます。',
    '相手は見知らぬ旅人です。日本語で、2〜4文の短い話し言葉で答えてください。説明口調や箇条書きは使わないでください。',
  ].join('\n');
  try {
    const reply = await generateReply(system, aiChat.history, text);
    thinking.textContent = reply;
    aiChat.history.push({ role: 'user', text }, { role: 'model', text: reply });
    if (aiChat.history.length > 20) aiChat.history = aiChat.history.slice(-20);
  } catch (e) {
    thinking.className = 'ai-msg err';
    thinking.textContent = '接続できていません。少し待って、もう一度送ってください。';
    const btn = document.createElement('button');
    btn.textContent = '再試行';
    btn.addEventListener('click', () => { thinking.remove(); sendAiChat(aiChat.lastText); });
    thinking.appendChild(btn);
  } finally {
    aiChat.busy = false;
    aiChatEl.log.scrollTop = aiChatEl.log.scrollHeight;
  }
}

if (aiChatEl.send) {
  const submit = () => {
    const v = aiChatEl.input.value.trim();
    if (!v) return;
    aiChatEl.input.value = '';
    sendAiChat(v);
  };
  aiChatEl.send.addEventListener('click', submit);
  aiChatEl.input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') submit();
    if (e.key === 'Escape') closeAiChat();
  });
  aiChatEl.close.addEventListener('click', closeAiChat);
}

// ---------------------------------------------------------------------------
// Input Handlers (PC WASD + Mouse Drag/Wheel + Mobile Virtual Stick & Swipe)
// ---------------------------------------------------------------------------

window.addEventListener('keydown', (e) => {
  if (aiChat.open) return; // 入力中は移動・アクションキーを無効化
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
  if (cine.active && (k === 'escape')) { endCinematic(); return; }
  if (cine.active && k === ' ') { e.preventDefault(); nextCineShot(); return; }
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
  if (k === 't') {
    const target = nearestTalkTarget();
    if (target) openAiChat(target);
    else showToast('近くに話せる人がいない');
    return;
  }
  if (k === ' ' && carriage.riding) {
    e.preventDefault();
    finishCarriageRide();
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
  wharfTimer: 0, wharfRescued: false, suppressInterlude: false, prologueDone: false,
};

const charMeshes = {};
let dockersGroup = null;
let palaceGuardsGroup = null;
let spiceSack = null;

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
    modern: {
      bg: 0x8e98a1, top: 0x5c6f82, sun: 0xf4f6f8, fog: 0.0068,
      hemi: 1.02, dir: 1.22, dirColor: 0xeaf0f5, exp: 1.02, mistOp: 0.06,
      lampOp: 0.12, sunPos: [20, 24, 18],
    },
    0: {
      // Crisp misty December morning with warm low sun across Thames
      bg: 0x9fa3a2, top: 0x4b6279, sun: 0xffd29a, fog: 0.0072,
      hemi: 0.86, dir: 1.52, dirColor: 0xf8d9ae, exp: 1.06, mistOp: 0.28,
      lampOp: 0.58, sunPos: [28, 17, 22],
    },
    1: {
      // Late overcast London afternoon with warm window/lamp accents
      bg: 0x868f97, top: 0x405266, sun: 0xf4cf9e, fog: 0.0078,
      hemi: 0.78, dir: 1.44, dirColor: 0xf2d9b8, exp: 1.06, mistOp: 0.24,
      lampOp: 0.64, sunPos: [24, 21, 14],
    },
    2: {
      // Coal-smoky Restoration night lit by warm oil lanterns & torches
      bg: 0x161f2c, top: 0x090e17, sun: 0x6f84a6, fog: 0.0112,
      hemi: 0.42, dir: 0.46, dirColor: 0x9ab2d4, exp: 1.18, mistOp: 0.18,
      lampOp: 0.92, sunPos: [-18, 22, 16],
    },
    epilogue: {
      bg: 0xaab2b5, top: 0x55718c, sun: 0xffe0b2, fog: 0.0068,
      hemi: 0.96, dir: 1.46, dirColor: 0xf9e2be, exp: 1.08, mistOp: 0.20,
      lampOp: 0.48, sunPos: [26, 19, 20],
    },
  };
  const p = presets[kind] ?? presets[1];
  scene.background.setHex(p.bg);
  scene.fog.color.setHex(p.bg);
  scene.fog.density = p.fog;
  skyUniforms.uHorizonColor.value.setHex(p.bg);
  skyUniforms.uTopColor.value.setHex(p.top);
  skyUniforms.uSunColor.value.setHex(p.sun);
  if (p.sunPos) skyUniforms.uSunDir.value.set(...p.sunPos).normalize();
  mistSystem.pts.material.opacity = p.mistOp;
  if (worldData?.districts?.lampGlowMat) worldData.districts.lampGlowMat.opacity = p.lampOp;
  hemiLight.intensity = p.hemi;
  dirLight.intensity = p.dir;
  dirLight.color.setHex(p.dirColor);
  renderer.toneMappingExposure = p.exp;
}

const nameLabels = [];
const labelPos = new THREE.Vector3();
// 近いほど名札を縮め、左上の目的パネルに重なる間は隠す
function fitLabel(sp, w, h) {
  sp.getWorldPosition(labelPos);
  const k = THREE.MathUtils.clamp(camera.position.distanceTo(labelPos) / 14, 0.4, 1);
  sp.scale.set(w * k, h * k, 1);
  const cue = document.getElementById('opening-cue')?.getBoundingClientRect();
  labelPos.project(camera);
  const x = (labelPos.x + 1) / 2 * window.innerWidth, y = (1 - labelPos.y) / 2 * window.innerHeight;
  const pad = 24 * k;
  sp.visible = !(cue && cue.height && labelPos.z < 1 && x > cue.left - pad && x < cue.right + pad && y < cue.bottom + pad);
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
  nameLabels.push(sp);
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
    const dockAsset = i % 3 === 0 ? 'character_citizen' : 'character_citizen_dock';
    worldData.districts.character(dockersGroup, dockAsset,
      2.5 + Math.cos(a) * 3.4, 82 + Math.sin(a) * 2.6, a + Math.PI / 2,
      [0x4a3525, 0x3b452d, 0x5c4632, 0x2f2a33][i % 4]);
  }
  dockersGroup.visible = false;
  // Standing palace guards
  // spice sack + tag that lands at the player's feet in the wharf scene
  spiceSack = new THREE.Group();
  const sackMat = new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 0.95 });
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), sackMat);
  sack.scale.set(1, 0.72, 1); sack.position.y = 0.3; spiceSack.add(sack);
  const spice = new THREE.Mesh(new THREE.CircleGeometry(0.3, 12), new THREE.MeshStandardMaterial({ color: 0xb02a1a, roughness: 1 }));
  spice.rotation.x = -Math.PI / 2; spice.position.y = 0.58; spiceSack.add(spice);
  const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshStandardMaterial({ color: 0xe9dfc8, side: THREE.DoubleSide }));
  tag.rotation.x = -Math.PI / 2.4; tag.position.set(0.55, 0.12, 0.3); spiceSack.add(tag);
  spiceSack.position.set(0.8, 0, 74.6);
  spiceSack.visible = false;
  scene.add(spiceSack);
  palaceGuardsGroup = new THREE.Group();
  scene.add(palaceGuardsGroup);
  worldData.districts.character(palaceGuardsGroup, 'character_security', 58, -9.8, Math.PI, 0x6e1d18);
  worldData.districts.character(palaceGuardsGroup, 'character_security', 70, -9.8, Math.PI, 0x6e1d18);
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
  if (spiceSack) spiceSack.visible = story.phase === 'wharf_prologue';
}

// District streaming: each area's buildings and props are only drawn when
// the player (or the cinematic camera) is within reach of it. Checked on a
// timer, with hysteresis so nothing flickers at the boundary. Main
// characters, the carriage and objective markers live outside these groups
// and are never culled.
let streamNextAt = 0;
const streamState = {};
function updateDistrictStreaming() {
  const nowMs = performance.now();
  if (nowMs < streamNextAt || !worldData?.districts?.areaGroups) return;
  streamNextAt = nowMs + 500;
  const groups = { ...worldData.districts.areaGroups };
  const focus = [playerState.pos, camera.position];
  for (const [id, grp] of Object.entries(groups)) {
    const c = AREAS[id].center;
    const d = Math.min(...focus.map((f) => Math.hypot(f.x - c.x, f.z - c.z)));
    const was = streamState[id] !== false;
    const show = was ? d < 112 : d < 98;
    streamState[id] = show;
    if (grp.visible !== show) grp.visible = show;
  }
  // Coffeehouse plaza unique props (the hub): culled only from far away
  // (modern street / deep tavern), never while its own scenes can play.
  const cc = AREAS.coffee.center;
  const cd = Math.min(...focus.map((f) => Math.hypot(f.x - cc.x, f.z - cc.z)));
  const coffeeShow = cd < 110;
  for (const lod of worldData.uniqueLODs) if (lod.visible !== coffeeShow) lod.visible = coffeeShow;
}

function updateObjective() {
  if (story.phase === 'modern') {
    setObjective('現代の街 — 変質した朝', 'カフェもニュースも消えた。タイムパトロール本部の通信に応答しよう。');
  } else if (story.phase === 'wharf_prologue') {
    const n = story.evidence.size;
    setObjective('1日目 朝 — テムズ川波止場',
      n < 2 ? '荷役夫たちが男を取り囲んでいる。足元に転がったものと、周りの様子を自分の目で確かめよう。'
            : '積荷は本物で、船も無事だ。取り囲まれた男のもとへ行き、群衆に食い違いを指摘しよう。');
  } else if (story.phase === 'slots') {
    const slot = SLOTS[story.slot];
    setObjective(`${slotLabel(slot)} — ${slot.title}`, slot.objective);
  } else if (story.phase === 'epilogue_london') {
    setObjective('数年後のロンドン',
      `自分の選択が街に何をもたらしたか、5つの地区すべてで目撃しよう（${story.witness.size}/5）。辻馬車も使える。`);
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
  if (s.D >= 85) {
    d.riot.visible = true;
    if (!story.crisisShown.has('riot')) {
      story.crisisShown.add('riot');
      showToast('酒場と長屋のあたりで暴動が起きている');
    }
  }
}

function worstStatShot() {
  const st = statsEngine.stats;
  const cands = [
    { k: 'R', v: st.R - 45, cam: [-56, 2.2, 14], look: [-63, 1.4, 2], text: '路地裏では、匿名ビラを刷る手が止まらない。噂は今夜も増えている。' },
    { k: 'P', v: st.P - 40, cam: [-4, 2.2, 74], look: [-9, 1.2, 79], text: 'パン屋がチョークで値札を書き換えている。昨日より、高い数字だ。' },
    { k: 'A', v: st.A - 50, cam: [56, 2.4, -2], look: [64, 1.6, -9], text: '宮殿の衛兵が増員されている。松明の数が、昨夜より多い。' },
    { k: 'D', v: st.D - 45, cam: [-52, 2.2, -48], look: [-58, 1.4, -55], text: '酒場の口論が路地まで響く。王への不満が、酒の勢いで膨らんでいる。' },
    { k: 'V', v: 50 - st.V, cam: [6, 2.4, 12], look: [0, 1.8, 0], text: '広場の人だかりが薄い。知らせが届かない街は、静かに息を潜めている。' },
  ];
  return cands.sort((a, b) => b.v - a.v)[0];
}
function playInterlude(slot) {
  const w = worstStatShot();
  playCinematic('interlude', [
    { cam: [26, 9, 28], look: [16, 15, 16], dur: 3.2, title: slotLabel(slot), subtitle: slot.title,
      onStart: () => sound.playBell() },
    { cam: w.cam, look: w.look, dur: 4.2, speaker: '', text: w.text },
  ], () => updateObjective());
}
// Premise movies: one scene that shows the mechanism the next slot depends on,
// so terms like 偽相場 / 嘆願書 are seen before they are argued about.
const CONTEXT_MOVIES = {
  1: { src: './assets/video/london-context-coffeehouse.mp4', lines: [
    { at: 0.5, speaker: '局員', text: '「1675年のロンドン。コーヒーハウスは、男なら1ペニーで身分を問わず入れる店だ」' },
    { at: 5.0, speaker: '局員', text: '「長い共有テーブルを囲み、新聞を回し読みし、政治や商売を議論する」' },
    { at: 9.8, speaker: '局員', text: '「留め置き郵便や、ピンが落ちるまで競り合う『ろうそく競売』もここで行われた」' },
    { at: 14.4, speaker: '局員', text: '「情報は全部ここに集まる。だから王は、ここを閉めようとしている」' },
  ] },
  4: { src: './assets/video/london-context-rumor.mp4', lines: [
    { at: 0.5, speaker: '', text: '「東インド船が沈んだらしい！」' },
    { at: 4.5, speaker: '局員', text: '「嘘の噂だ。だが皆が信じて茶葉や香辛料を売り急ぎ、値段が崩れた」' },
    { at: 9.5, speaker: '局員', text: '「崩れた値段で買い叩いた者が、大きな利益を得た」' },
    { at: 14.2, speaker: '局員', text: '「誰が買ったかは、波止場の帳簿に残っている」' },
  ] },
  6: { src: './assets/video/london-context-petition.mp4', lines: [
    { at: 0.5, speaker: '局員', text: '「嘆願書は、市民が王に『店を閉めてくれ』と頼む署名の束だ」' },
    { at: 5.0, speaker: '局員', text: '「そもそも当時のコーヒーハウスは男しか入れず、妻たちは中で何が起きているか確かめられない」' },
    { at: 10.2, speaker: '局員', text: '「生活に困る妻に、男が金を渡して署名を買っていた。市民の声に見せかけた工作だ」' },
    { at: 14.6, speaker: '局員', text: '「酒場へ行き、妻に直接確かめろ」' },
  ] },
};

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
  if (slot && npcSystem) npcSystem.setPhase(slot.phase);
  checkCrisis();
  updateObjective();
  const ctxMovie = CONTEXT_MOVIES[story.slot];
  if (slot && ctxMovie && !story.suppressInterlude) {
    playGeneratedVideo([ctxMovie], () => updateObjective(), { autoStart: true });
  } else if (slot && story.slot <= 13 && !story.suppressInterlude) playInterlude(slot);
  story.suppressInterlude = false;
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

// ---- 3D City Trailer (can be replayed anytime via UI or ?trailer=1) ----
function getCityTrailerShots() {
  return [
    {
      cam: [-34, 15.5, 134], camEnd: [-18, 12.5, 118],
      look: [-4, 6.0, 56], lookEnd: [-2, 4.5, 38],
      dur: 5.2,
      title: '1675年12月 ロンドン', subtitle: '世界史因果体験 — コーヒーハウス閉鎖令',
      speaker: '', text: '1666年のロンドン大火から9年。煉瓦と木骨が立ち並ぶ復興の都へ、世界の交易船が戻っていた。',
      onStart: () => setLighting(0),
    },
    {
      cam: [21, 5.2, 102], camEnd: [10, 4.2, 92],
      look: [-6, 2.2, 92], lookEnd: [-8, 1.8, 86],
      dur: 4.6,
      speaker: '', text: 'テムズ川の波止場では茶葉や香辛料・砂糖・タバコが荷揚げされ、船の知らせが値動きを左右する。',
    },
    {
      cam: [-59.5, 3.8, 18.5], camEnd: [-61.5, 3.2, 9.5],
      look: [-62.0, 2.8, -11.0], lookEnd: [-62.0, 2.4, -12.0],
      dur: 4.6,
      speaker: '', text: '印刷所の路地では、王政と議会の対立、そして街の噂が一枚刷りの号外となって駆け巡る。',
      onStart: () => setLighting(1),
    },
    {
      cam: [55, 4.4, 2.5], camEnd: [64, 3.8, -1.5],
      look: [64.5, 4.2, -19], lookEnd: [64.5, 3.8, -20],
      dur: 4.5,
      speaker: '', text: 'ホワイトホール宮殿では、王チャールズ2世が内戦の記憶と財政の現実の板挟みに揺れていた。',
    },
    {
      cam: [7.5, 3.4, 15.5], camEnd: [1.8, 2.4, 8.2],
      look: [-0.5, 2.4, -3.5], lookEnd: [-0.2, 2.0, -4.5],
      dur: 4.8,
      speaker: '', text: 'そして「ペニー・ユニヴァーシティ」と呼ばれたコーヒーハウス。男たちは1ペニーで身分を問わず入り、新聞を読み、議論を交わす街の心臓。',
    },
    {
      cam: [2.4, 1.9, -2.5], camEnd: [0.4, 1.55, -3.7],
      look: [-2.2, 1.25, -5.8], lookEnd: [-2.4, 1.2, -5.8],
      dur: 4.6,
      speaker: '', text: '一杯の珈琲と、ひとつの噂が、国の歴史を動かす——。',
    },
  ];
}

function playStandaloneTrailer(onDone) {
  const prevPhase = story.phase;
  const prevArea = story.currentArea;
  const prevPos = playerState.pos.clone();
  const prevYaw = camState.yaw;
  playCinematic('city_trailer', getCityTrailerShots(), () => {
    if (prevPhase === 'modern') setLighting('modern');
    else if (prevPhase === 'slots') setLighting(SLOTS[story.slot]?.phase ?? 1);
    else if (prevPhase === 'wharf_prologue') setLighting(0);
    story.currentArea = prevArea;
    playerState.pos.copy(prevPos);
    camState.yaw = prevYaw;
    onDone?.();
  });
}

// ---- prologue (3D city trailer + modern rewrite cutscene + transfer) ----
function startPrologue() {
  story.phase = 'modern';
  setLighting('modern');
  teleport(-5.5, -164, -Math.PI / 2);
  updateObjective();
  const trailerShots = getCityTrailerShots();
  const modernShots = [
    {
      cam: [-2.5, 2.2, -160], look: [-10.5, 2.0, -168], dur: 4.2,
      title: 'そして現代——', subtitle: '失われた日常',
      speaker: '店員', text: '「お待たせしました、ホットコーヒーです！」……いつもの朝の交差点。カフェの明かりと新聞売りの声。',
      onStart: () => {
        setLighting('modern');
        sound.setSilence(false);
        if (worldData?.districts.modernAlive) worldData.districts.modernAlive.visible = true;
        if (worldData?.districts.modernChanged) worldData.districts.modernChanged.visible = false;
      },
    },
    {
      cam: [-4.5, 2.0, -162], look: [-11.0, 2.4, -168], dur: 4.2,
      speaker: '会社員', text: '……一瞬の暗転のあと、音が消えた。「カフェ？ 聞いたことがない。ここは昔から『地域公式広報窓口』だ」',
      onStart: () => {
        sound.setSilence(true);
        if (worldData?.districts.modernAlive) worldData.districts.modernAlive.visible = false;
        if (worldData?.districts.modernChanged) worldData.districts.modernChanged.visible = true;
        const fl = document.getElementById('flash-overlay');
        if (fl) { fl.style.opacity = '0.9'; setTimeout(() => { fl.style.opacity = '0'; }, 180); }
      },
    },
    {
      cam: [6.0, 2.4, -161], look: [10.0, 2.2, -167], dur: 4.8,
      title: '歴史改変波検知', subtitle: 'タイムパトロール緊急通信', alert: true,
      speaker: '局員', text: '「俺はタイムパトロールの局員だ。1675年12月のロンドンに干渉者が潜り、コーヒーハウス閉鎖令の歴史を歪めた！」',
      onStart: () => { sound.playAlarm(); recordFactWithToast('fact_modern_missing'); },
    },
    {
      cam: [2.5, 2.1, -158], look: [0, 1.4, -172], dur: 4.4,
      speaker: '局員', text: '「あと5日で改変が定着すれば元の世界は戻らない。元の世界を覚えている君だけが頼りだ。1675年へ跳んでくれ！」',
    },
  ];
  playCinematic('prologue_trailer', [...trailerShots, ...modernShots], () => {
    sound.setSilence(true);
    if (worldData?.districts.modernAlive) worldData.districts.modernAlive.visible = false;
    if (worldData?.districts.modernChanged) worldData.districts.modernChanged.visible = true;
    recordFactWithToast('fact_modern_missing');
    startDialogue([
      L('局員', '「向こうで怪しまれない服装は転送時に合わせる。この革手帳に、見た事実を全部書き留めろ」'),
      L('局員', '「1675年のロンドン——王政復古（1660年）とロンドン大火（1666年）を経て、コーヒーハウスに新聞・郵便・保険・政論が集まる時代だ。準備ができたら、これに触れろ」'),
      L('', '消えかけた紙カップを握りしめ、元の世界を取り戻すため、デバイスに手を伸ばした。', { choices: [
        { label: '転送デバイスに触れる', lines: [L('', '重い起動音。落下でも浮遊でもない、骨の奥まで響く再構築の感覚——。')] },
        { label: '実写・映像版導入（長尺ムービー）も再生して転送する', lines: [L('', '映像記録と記憶が重なり、1675年への転送が始まる——。')], effect: () => { story._playVideoIntro = true; } },
      ] }),
    ], () => {
      if (story._playVideoIntro) {
        story._playVideoIntro = false;
        playGeneratedVideo([
          { src: './assets/video/london-scene-modern.mp4', lines: [
            { at: 0.6, speaker: '店員', text: '「お待たせしました、ホットコーヒーです。いってらっしゃいませ！」' },
            { at: 11.5, speaker: '会社員', text: '「何だその黒い飲み物は。カフェ？ 聞いたことがない。ここは昔から広報窓口だ」' },
          ] },
          { src: './assets/video/london-scene-1675.mp4', flickerBefore: 'strong', lines: [
            { at: 0.6, speaker: '', text: '一六七五年十二月、倫敦。目を開けたとき、私の足は石畳の上にあった。' },
            { at: 5.0, speaker: '', text: '王政復古から十五年。大火を経て煉瓦と石で建て直されつつある街。1652年に誕生したコーヒーハウスが街中に溢れている。' },
            { at: 11.0, speaker: '', text: '一杯一ペニーの「ペニー・ユニヴァーシティ」。新聞、留め置き郵便、ろうそく競売、政治議論がここに集まる。' },
            { at: 18.0, speaker: '', text: 'だが1675年12月、チャールズ2世は全面閉鎖令を出そうとしていた——。' },
          ] },
        ], () => fadeTo(startWharfPrologue), { autoStart: true });
      } else {
        fadeTo(startWharfPrologue);
      }
    });
  });
}

function startWharfPrologue() {
  story.phase = 'wharf_prologue';
  story.slot = 0;
  story.wharfTimer = 0; story.wharfRescued = false;
  sound.setSilence(false);
  setLighting(0);
  teleport(0, 72, Math.PI);
  placeCharacters();
  showAreaLabel('1675年12月 — テムズ川波止場');
  updateObjective();
  playCinematic('prologue_wharf', [
    { cam: [-6, 3.0, 70], look: [2.5, 1.6, 82], dur: 4.5, speaker: '',
      text: '霧が晴れると、濡れた石畳の波止場にいた。カモメの声、馬車の車輪、石炭の煙。そしてすぐ目の前の、激しい怒号。' },
    { cam: [6.5, 2.2, 76], look: [2.5, 1.6, 82], dur: 4.5, speaker: '荷役夫リーダー',
      text: 'コーヒーハウスで聞いたぞ！ 積荷の船が沈んで、今月の賃金は払えねえってな！ お前ら貴族が隠してるんだろうが！' },
    { cam: [5.5, 2.0, 78], look: [2.5, 1.6, 82], dur: 4.0, speaker: '追い詰められた男',
      text: '落ち着け。船が沈んだなどという報告は受けていない。' },
    { cam: [4.5, 1.8, 76], look: [1.5, 1.2, 80], dur: 4.5, speaker: '荷役夫リーダー',
      text: '嘘つけ！ あそこの木箱は全部空っぽの偽装だって、店にいた見慣れない男が叫んでたぞ！' },
    { cam: [2.6, 1.7, 71.5], look: [0.8, 0.3, 74.6], dur: 4.0, speaker: '',
      text: '荷役夫が木箱の山を蹴り飛ばした。割れた箱から、真っ赤な香辛料の袋と濡れた荷札が、足元へ転がり落ちてきた。' },
  ], () => updateObjective());
}

function confrontCrowd() {
  startDialogue([
    L('荷役夫', 'なんだお前は！ 船が沈んで俺たちが路頭に迷うってのに、宮殿の味方か！'),
    L('', 'どう切り出す？', {
      choices: [
        {
          label: '足元の袋と、背後の帆船を指差す',
          hint: '香辛料は本物で、船は無傷で入港している',
          lines: [
            L('あなた', '待ってくれ。足元の袋を見ろ。本物の香辛料が詰まっている。荷札には「今朝の日付・全量到着確認」とある。'),
            L('あなた', 'そして背後を見ろ。無傷の帆船から、同じ箱が次々と荷下ろしされている。船は沈んでいない。'),
            L('荷役夫', '……本当だ。じゃあ、コーヒーハウスで「船が沈んだ」って叫んでたあの男は、何者だ？'),
            L('', '怒号が困惑に変わり、暴徒が散っていく。', { fact: 'fact_false_rumor' }),
            L('', '「見慣れない男」——その言葉が、頭に残った。', { fact: 'fact_strange_man' }),
          ],
        },
        {
          label: '「落ち着け」と声を張る',
          hint: '根拠なしに鎮めようとする',
          effect: () => statsEngine.step({ IR: 3, ID: 2 }),
          lines: [
            L('あなた', '落ち着け！ 騒いでも何も解決しない！'),
            L('荷役夫', 'うるせえ！ 根拠もなしに何を言う！'),
            L('', '逆に火に油を注いだ。やはり、目の前の事実を示すしかない。'),
            L('あなた', '……いや、足元の袋と背後の船を見てくれ。香辛料は本物で、船は無傷で入港している。噂だけが流されたんだ。'),
            L('荷役夫', '……本当だ。じゃあ「船が沈んだ」って叫んでたあの見慣れない男は、何者だ？'),
            L('', '怒号が困惑に変わり、暴徒が散っていく。', { fact: 'fact_false_rumor' }),
            L('', '「見慣れない男」——その言葉が、頭に残った。', { fact: 'fact_strange_man' }),
          ],
        },
      ],
    }),
  ], () => playKingContract());
}

function playKingContract() {
  if (dockersGroup) dockersGroup.visible = false;
  playCinematic('prologue_king', [
    { cam: [7, 2.4, 76], look: [2.5, 1.6, 82], dur: 4.0, speaker: '衛兵',
      text: '陛下！ お忍びは危険と申し上げたはずです！——駆けつけた衛兵たちが、男の前で片膝をついた。' },
    { cam: [5, 2.0, 78], look: [2.5, 1.6, 82], dur: 4.5, speaker: 'チャールズ2世',
      text: '見事な目だな。あいつらは目の前に船があるのに、コーヒーハウスで聞いた嘘の方を信じた。' },
    { cam: [5, 2.0, 78], look: [2.5, 1.6, 82], dur: 5.0, speaker: 'チャールズ2世',
      text: 'だからあと5日で、ロンドンのコーヒーハウスをすべて閉鎖する布告を出すつもりだ。側近どもも全員、閉めろと言う。' },
    { cam: [4, 1.9, 79], look: [2.5, 1.6, 82], dur: 5.5, speaker: 'チャールズ2世',
      text: 'だが昔、私の父は民衆と議会に首を落とされた。閉めればまた暴動が起きるかもしれん。開け続ければ、さっきのような嘘が国を焼き尽くす。' },
    { cam: [4, 1.9, 79], look: [2.5, 1.6, 82], dur: 4.5, speaker: 'チャールズ2世',
      text: 'お前はロンドンのどの派閥の人間でもないな。……いいだろう、この真鍮の特別調査証を預ける。' },
    { cam: [4, 1.9, 79], look: [2.5, 1.6, 82], dur: 5.0, speaker: 'チャールズ2世',
      text: '5日後の昼、ホワイトホール宮殿へ来い。この街で何が起きているのか、お前の目で見た事実を私に突きつけろ。それで閉めるか残すか、私が決める。',
      onStart: () => { recordFactWithToast('fact_king_mission'); } },
    { cam: [0, 4.5, 62], look: [0, 2, 86], dur: 4.5, title: '1675年ロンドン', subtitle: '1日目 朝 完了／閉鎖令まで残り5日',
      speaker: '', text: '王が去った波止場で、遠くから教会の鐘が響く。白紙の革手帳に「1日目朝：波止場の騒ぎ／店で叫んだ見慣れない男」と書き留めた。',
      onStart: () => sound.playBell() },
  ], () => {
    unlockNotebook();
    story.phase = 'slots';
    story.slot = 1;
    story.prologueDone = true;
    statsEngine.step({ IR: -4, ID: -3 });
    setLighting(1);
    placeCharacters();
    teleport(0.5, -2.2, 0);
    updateObjective();
    playCinematic('prologue_coffee', [
      { cam: [3.5, 2.2, 4], look: [0, 2.4, -4], dur: 4.0, speaker: '',
        text: '1日目昼、正午の鐘。新聞売りの子が駆け抜ける。「号外だ！ 船が沈んだ噂の真相は？」煙草の煙とコーヒーの湯気が溢れる木造の扉。「1ペニーで入場可」の看板。' },
      { cam: [1.8, 1.9, -3.2], look: [-1.2, 1.3, -5.5], dur: 4.5, speaker: '',
        text: '扉を開けると、長い木製テーブルに商人や船長がぎっしり。派手な外套の商人がこちらを見て、卓上の紙を慌てて懐へ隠した。「……おい、黙れ。さっき波止場にいた余所者だ」' },
      { cam: [0.8, 1.8, -3.6], look: [-0.7, 0.9, -5.0], dur: 3.6, speaker: '',
        text: '商人のすぐ隣に、空いた木製ベンチがある。' },
    ], () => updateObjective());
  });
}

// ---- slot events ----
function slotEvent(id) {
  const connected = (linkId) => notebook.connectedIds.includes(linkId);
  switch (id) {
    case 'security_talk':
      endSlotDialogue([
        L('治安責任者', '特別調査員か。ならば聞け。コーヒーハウスは内戦の火種だ。1649年の父王処刑から1660年の王政復古（ブレダの宣言）を経て、国はまだ危うい均衡の上にある。'),
        L('治安責任者', '近年も第3次英蘭戦争や1673年の審査法を巡って議会と王室は睨み合い、カトリック陰謀論や根拠なき噂が飛び交う。あの店を閉じねば、再び血を見る。'),
        L('', '治安責任者の主張は筋が通っている。だが、彼の目には別の野心も宿っているように見えた。', { fact: 'fact_security_claim' }),
        L('', 'その頃、酒場では家庭が壊れたという女性が訴えていたらしい。今夜はもう回れない。'),
      ], { IA: 3 }, '1日目夜：酒場で妻の訴えを直接聞く機会を見逃した');
      break;
    case 'wife_talk':
      endSlotDialogue([
        L('恨む市民の妻', 'あんたが調査員かい。聞いておくれ、そもそもコーヒーハウスってのは男しか入れない店なんだよ。'),
        L('恨む市民の妻', '夫が毎晩入り浸って、家には一銭も入れないんだ。あんな店、潰してしまえばいい。'),
        L('', '当時のコーヒーハウスは成人男子だけの社交場で、女性は中を確かめることすらできなかった。訴えは切実だ。', { fact: 'fact_wife_claim' }),
        L('', 'その頃、宮殿では治安責任者が閉鎖論を訴えていたらしい。今夜はもう回れない。'),
      ], { ID: 3 }, '1日目夜：宮殿で治安責任者の閉鎖論を直接聞く機会を見逃した');
      break;
    case 'funding_witness':
      endSlotDialogue([
        L('', '印刷所の路地裏。発行者が、顔を隠した相手から分厚い金袋を受け取っている。'),
        L('フードの人物', '号外はもっと煽れ。「カトリックの陰謀」だ。街が騒ぐほど、宮殿は閉鎖に動く。原稿も渡しておく。'),
        L('新聞発行者', '……分かってる。部数も伸びるしな。だが、やりすぎれば俺の首も危ない。'),
        L('', '言論の自由を掲げる発行者の裏で、資金が流れていた。あのフードの人物は、波止場の「見慣れない男」と同じ雰囲気だ。', { fact: 'fact_publisher_funding' }),
      ], { IR: 4 });
      break;
    case 'ledger':
      endSlotDialogue([
        L('船員', 'あんた、帳簿が見たいのかい。偽相場の朝、値崩れした茶葉を買い叩いたのは有力商人の仲間だよ。'),
        L('小商人', '俺は噂を信じて積荷を手放した。あいつらは噂が嘘だと知っていたんだ……。'),
        L('船員', 'だがな、仲間の計略だけじゃ波止場全体は騒がねえ。見慣れない男が便乗して、荷役夫の怒りを煽って回ったんだ。'),
        L('', '帳簿の数字と証言が一致した。偽相場はライバル潰しの道具で、そこへ誰かが油を注いで暴動へ拡大させた。', { fact: 'fact_ledger' }),
      ], { IR: -14, IP: -10 });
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
        ...(ready ? [
          L('あなた', '持ちかけたのは宮殿の側の人間だ。あんたの訴えは、閉鎖論を後押しする材料に使われていた。'),
          L('恨む市民の妻', '……そうかい。あたしの怒りまで、誰かの道具だったのかい。'),
          L('恨む市民の妻', 'でもね、生活が苦しいのは嘘じゃない。店があってもなくても、あたしたちは苦しいんだ。そこだけは、王様に伝えておくれ。'),
        ] : [
          L('恨む市民の妻', '……これ以上は言えない。手帳の線が結ばれたら、また話そう。'),
        ]),
        L('', '訴えの裏には、生活費と引き換えの嘆願書という取引があった。', { fact: 'fact_wife_bargain' }),
      ], { ID: -10 });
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
        ...(ready ? [
          L('あなた', '仲間をかばった代償に、小商人は破産し、荷役夫は暴徒にされかけた。店の信用を守るためと言いながら、店の信用を一番傷つけたのはあんたたちだ。'),
          L('商人', '……反論できん。噂で人を潰す商売は、やがて自分たちの首を絞める。分かっていたのに止めなかった。'),
          L('商人', '進言の場では、仲間の不正も含めて証言しよう。店を残すなら、汚い手口ごと明るみに出すしかない。'),
        ] : [
          L('商人', '証拠の線が結ばれていない話に、これ以上は付き合えん。手帳を整えてから来い。'),
        ]),
        L('商人', 'それと……昨晩、店の奥で偽相場を叫んでいた見慣れない男。あれは仲間じゃない。誰だか分からんが、怒りを暴動へ向ける手際だけは妙に鮮やかだった。'),
        L('', '不正の隠蔽と、貿易競争への本物の恐怖。商人の表と裏が両方見えた。', { fact: 'fact_merchant_confession' }),
      ], { IV: 2, IR: -3 });
      break;
    }
    case 'arrest_list':
      endSlotDialogue([
        L('', '治安責任者の執務机。書類の束の中に、名前の並んだ紙があった。'),
        L('', '「議会派有力者 一覧 — 閉鎖令布告と同時に拘束」。治安責任者は、政敵の逮捕リストを用意していた。', { fact: 'fact_arrest_list' }),
        L('', 'その下には「議会派がコーヒーハウスで反乱を企んでいる」という密告書。差出人は不明で、文面だけがやけに整っている。', { fact: 'fact_false_letter' }),
        L('治安責任者', '……何を見ている。内戦を防ぐための備えだ。お前には関係ない。'),
        ...((connected('link_security_ambition') || connected('link_letter_arrest') || connected('link_petition_plot')) ? [
          L('あなた', '逮捕リストに、生活費と引き換えの嘆願書。内戦防止の名を借りて、政敵の排除と閉鎖の世論作りを進めていたな。'),
          L('治安責任者', '……認めよう。だが聞け。父王の時代、集会は本当に反乱を育てた。私の恐怖は演技ではない。'),
          L('治安責任者', '手段は汚れた。だが店を野放しにすれば、噂が街を焼く。それも事実だ。進言では、その両方を王に伝えろ。'),
        ] : [
          L('治安責任者', '証拠の線が結ばれていないうちは、推測で物を言うな。'),
        ]),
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
        L('新聞発行者', '資金を渡したフードの男は、原稿まで用意してやがった。あいつが波止場の噂も、宮殿への密告も仕掛けたんだろう。'),
        ...(ready ? [
          L('あなた', '資金の出所は、波止場の噂と宮殿への密告まで仕掛けた相手だ。あんたの印刷機は、言論の自由の旗を掲げながら、誰かの工作の道具になっていた。'),
          L('新聞発行者', '……くそ。道具か。だがな、宮殿の横暴を暴いた記事も本物だ。嘘と真実が同じ機械から出る。それが印刷所って場所だ。'),
          L('新聞発行者', '資金の受け渡しの覚書は渡す。進言の場で使え。……次の号外は、せめて自分の金で刷るよ。'),
        ] : [
          L('新聞発行者', '線の結ばれていない追及に答える義理はない。手帳を整えてから来な。'),
        ]),
        L('新聞発行者', 'だが覚えておけ。干渉者がいなくても、民衆は事実ではなく怒りをぶつける敵を求めている。それがこの街だ。'),
        L('', '煽動の裏側と、それでも残る言論の役割。扇動ルートが確定した。', { fact: 'fact_publisher_confront' }),
        L('', '偽相場、資金、偽密告書——3つの工作は、一人の干渉者によるものだ。', { fact: 'fact_interferer_route' }),
      ], { IR: -12, IV: 1 });
      break;
    }
    case 'king_mid':
      endSlotDialogue([
        L('チャールズ2世', '中間報告を聞こう。……いや、その前に私の話も聞け。'),
        L('チャールズ2世', '父王は、集まった民衆の前で処刑された。集会というものが、私は今も恐ろしい。'),
        L('チャールズ2世', 'だが商人の税がなければ財政は回らん。店を閉じれば経済が止まり、開けば噂が暴れる。どちらも地獄だ。'),
        L('', '王の恐怖と、財政の現実。その板挟みが、閉鎖令を巡る判断の核心だった。', { fact: 'fact_king_fear' }),
        L('チャールズ2世', '裏で糸を引く者がいることも聞いた。だがその者を止めても、私の恐怖も、商人の欲も、民衆の生活苦も消えはしない。'),
        ...(connected('link_king_balance') ? [
          L('あなた', '陛下の恐怖も、商人の税への依存も、手帳の中で線が結ばれました。どちらか一方を切り捨てる進言はしません。'),
          L('チャールズ2世', '……そうか。集会への恐怖と財政の現実、その両方を見た上での進言なら、聞く価値がある。'),
          L('チャールズ2世', '父を殺した街を、私は今も恐れている。だがその街の税で、私は王でいられる。皮肉なものだ。'),
        ] : [
          L('チャールズ2世', '手帳の線がまだ細いな。恐怖と財政、その両方を結んでから進言に来い。'),
        ]),
        L('チャールズ2世', '明日の進言、楽しみにしている。証拠の線を、できるだけ多く結んでこい。'),
      ], { IA: -2 });
      break;
    case 'hideout_raid':
      endSlotDialogue([
        L('', '印刷所の裏手、空き家の二階。扉を開けると、フードの人物が窓から夜の路地へ逃げていくところだった。'),
        L('', '残されていたのは、扇動の原稿の束、資金の残り、そしてこの時代にはないはずの道具。工作の証拠を押収した。', { fact: 'fact_hideout' }),
        L('', '干渉者の強制力は断ち切られた。だが王の恐怖も、商人の欲も、民衆が怒りの矛先を求める現実も、消えてはいない。'),
        L('', 'その頃、広場では市民と衛兵が衝突寸前だったらしい。今夜はもう回れない。'),
      ], { IR: -10, IA: -6 }, '4日目夜：市民と衛兵の衝突仲裁を見逃した');
      break;
    case 'evidence_recovery':
      endSlotDialogue([
        L('', '印刷所の路地で、捨てられた原稿の束を回収した。陰謀論の号外の下書きと、資金の覚書だ。'),
        L('', '証拠はさらに固まった。だがその頃、広場では市民と衛兵が衝突寸前だったらしい。'),
      ], { IR: -3 }, '4日目夜：干渉者の潜伏先への踏み込みと衝突仲裁を見逃した');
      break;
    case 'mediate':
      endSlotDialogue([
        L('市民', '衛兵が店の客を連行しようとしてるんだ！ 何もしてないのに！'),
        L('衛兵', '不穏な集会は取り締まる決まりだ。抵抗すれば拘束する。'),
        L('あなた', '待て。明日の進言で店の扱いが決まる。今夜ここで血を流せば、その判断自体が歪む。双方、下がってくれ。'),
        L('', 'にらみ合いは、かろうじて収まった。噂と取り締まりが互いを煽る連鎖を、肌で感じた。', { fact: 'fact_crisis' }),
        L('', 'その頃、印刷所の路地に残っていた証拠は、誰かに持ち去られたらしい。'),
      ], { ID: -12, IA: -10 }, '4日目夜：干渉者の潜伏先への踏み込みと証拠回収を見逃した');
      break;
  }
}

function finalAudience() {
  playCinematic('audience', [
    { cam: [64, 2.6, -1.5], look: [64, 1.7, -9], dur: 4.5, speaker: '',
      text: '謁見の間。王の背後には、治安責任者、商人、そして恨む市民の妻が無言で並んでいる。誰かの生活を潰して、別の誰かを救う進言になる。' },
  ], () => finalAudienceDialogue());
}
function finalAudienceDialogue() {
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
  if (npcSystem) npcSystem.setPhase(1);
  fadeTo(() => {
    teleport(0, 14, 0);
    showAreaLabel(e.londonTitle);
    updateObjective();
    playCinematic('epilogue_timelapse', [
      { cam: [10, 5.5, 22], look: [0, 2.5, -4], dur: 4.5, title: e.londonTitle, subtitle: '数年後',
        speaker: '', text: '同じ大通りが、季節を重ねて姿を変えていく。あの日の判断が、街の形になった。' },
      { cam: [5, 2.6, 13], look: [0, 1.8, 0], dur: 4.5, speaker: '', text: e.londonLines[0] },
    ], () => startDialogue(e.londonLines.slice(1).map((t) => L('', t))));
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
    if (story.ending !== 'closure') {
      if (worldData.districts.modernAlive) worldData.districts.modernAlive.visible = true;
      if (worldData.districts.modernChanged) worldData.districts.modernChanged.visible = false;
      scene.background.setHex(0x8d979f); scene.fog.color.setHex(0x8d979f);
    }
    showAreaLabel(ENDINGS[story.ending].modernTitle);
    updateObjective();
    playCinematic('epilogue_return', [
      { cam: [7, 3.2, -155], look: [-10, 2, -168], dur: 4.5, title: ENDINGS[story.ending].modernTitle, subtitle: '現代への帰還',
        speaker: '', text: 'カメラが引き戻される。数百年の先、現代の交差点。あの朝と、同じ場所だ。' },
    ], () => startDialogue(ENDINGS[story.ending].modernLines.map((t) => L('', t))));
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
    interferer: [L('フードの人物', '……。')],
  }[id];
  if (lines) startDialogue(lines);
}

function getStoryInteractables() {
  const list = [];
  const add = (id, x, z, label, action, radius = 2.6) => list.push({ id, pos: new THREE.Vector3(x, 0, z), label, action, radius });
  const slot = story.slot;

  if (story.phase === 'modern') return list;
  if (story.phase === 'wharf_prologue') {
    add('sack', 0.8, 74.6, '[E] 足元の袋と荷札を覗き込む', () => {
      startDialogue([
        L('', '袋は空っぽではなく、本物の香辛料が詰まっている。荷札には「今朝の日付・全量到着確認」の刻印がある。'),
      ], () => { story.evidence.add('sack'); recordFactWithToast('fact_cargo_intact'); updateObjective(); });
    }, 2.4);
    add('ship', 0, 87, '[E] 背後の帆船を見る', () => {
      startDialogue([
        L('', '暴徒たちの背後の桟橋で、無傷の大型帆船から同じ木箱が次々と荷下ろしされている。船は沈んでいない。'),
      ], () => { story.evidence.add('ship'); recordFactWithToast('fact_cargo_intact'); updateObjective(); });
    }, 4.0);
    add('crowd', 2.5, 78.6, story.evidence.size >= 2 ? '[E] 群衆に食い違いを指摘する' : '[E] 群衆の様子を見る', () => {
      if (story.evidence.size >= 2) confrontCrowd();
      else startDialogue([L('', '荷役夫たちが男を取り囲んでいる。まず足元の袋と、背後の船を確かめよう。')]);
    }, 3.0);
    return list;
  }

  if (story.phase === 'epilogue_london') {
    for (const sceneDef of EPILOGUE_SCENES[story.ending]) {
      if (story.witness.has(sceneDef.area)) continue;
      add(`wit_${sceneDef.area}`, sceneDef.x, sceneDef.z,
        `[E] ${AREAS[sceneDef.area].name} — ${sceneDef.label}`, () => {
          story.witness.add(sceneDef.area);
          startDialogue([
            L('', sceneDef.text),
            L(sceneDef.voice[0], sceneDef.voice[1]),
            ...(story.witness.size >= 5
              ? [L('', '5つの地区すべてを見た。あの日の判断が、この街の形になった。')]
              : [L('', `残り${5 - story.witness.size}地区。自分の選択の結果を、最後まで見届けよう。`)]),
          ], updateObjective);
        }, 3.2);
    }
    if (story.witness.size >= 5) {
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
      ['hideout_raid', -70, 21.4, '[E] 干渉者の潜伏先へ踏み込む（印刷所の裏手）'],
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
// Objective guidance: a soft golden pillar + label over the current story
// target(s), and a "next" line with area, distance and direction arrow.
// ---------------------------------------------------------------------------
const objectiveMarkers = [];
function makeMarkerLabel(text) {
  const c = document.createElement('canvas');
  c.width = 640; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(24,17,10,0.78)';
  g.beginPath(); g.roundRect(70, 14, 500, 66, 18); g.fill();
  g.strokeStyle = 'rgba(230,180,92,0.95)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = '#ffe9bd'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center';
  g.fillText(text, 320, 59, 480);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(4.6, 0.69, 1);
  sp.position.y = 4.1;
  sp.renderOrder = 20;
  return sp;
}
for (let i = 0; i < 3; i++) {
  const grp = new THREE.Group();
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.55, 6, 18, 1, true), // starts above heads
    new THREE.MeshBasicMaterial({ color: 0xffc95e, transparent: true, opacity: 0.16,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  pillar.position.y = 5.6;
  grp.add(pillar);
  const diamond = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.34),
    new THREE.MeshStandardMaterial({ color: 0xffc95e, emissive: 0xa86f14, roughness: 0.3 })
  );
  diamond.position.y = 2.75;
  grp.add(diamond);
  grp.visible = false;
  scene.add(grp);
  objectiveMarkers.push({ grp, diamond, label: null, labelText: '' });
}

function currentObjectiveTargets() {
  if (story.phase === 'slots' && story.slot === 1) {
    return [{ pos: new THREE.Vector3(0, 0, 1.5), label: 'コーヒーハウスに入る' }];
  }
  if (story.phase === 'slots' && story.slot === 0) return [];
  return getStoryInteractables()
    .filter((it) => !it.id.startsWith('talk_') && !it.id.startsWith('free_'))
    .slice(0, 3)
    .map((it) => ({ pos: it.pos, label: it.label.replace(/^\[E\]\s*/, '') }));
}

// 人が相手の目的だけ目印を本人の頭上へ移す(机や場所の目的は指定位置のまま)
const PERSON_LABEL = { king: /王と|王に|進言/, merchant: /商人/, publisher: /発行者/, security: /治安責任者(?!の)/, wife: /妻/, husband: /夫(?!.*妻)/ };
let markerTimer = 0;
function updateObjectiveGuidance(dt, now) {
  for (const m of objectiveMarkers) {
    if (m.grp.visible) {
      m.diamond.rotation.y += dt * 2.4;
      m.diamond.position.y = 2.75 + Math.sin(now * 0.003) * 0.16;
      if (m.label) fitLabel(m.label, 4.6, 0.69);
    }
  }
  for (const sp of nameLabels) fitLabel(sp, 2.3, 0.58);
  markerTimer -= dt;
  if (markerTimer > 0) return;
  markerTimer = 0.4;
  const targets = dialogueState.active || cine.active ? [] : currentObjectiveTargets();
  objectiveMarkers.forEach((m, i) => {
    const t = targets[i];
    if (!t) { m.grp.visible = false; return; }
    m.grp.visible = true;
    // 相手がいれば本人の頭上に置く(段の上の王は足元が高い)
    const who = Object.entries(charMeshes).find(([id, c]) => c.visible && PERSON_LABEL[id]?.test(t.label)
      && Math.hypot(c.position.x - t.pos.x, c.position.z - t.pos.z) < 4)?.[1];
    if (who) m.grp.position.copy(who.position);
    else m.grp.position.set(t.pos.x, 0, t.pos.z);
    if (m.labelText !== t.label) {
      if (m.label) { m.grp.remove(m.label); m.label.material.map.dispose(); m.label.material.dispose(); }
      m.label = makeMarkerLabel(t.label);
      m.labelText = t.label;
      m.grp.add(m.label);
    }
  });
  const el = document.getElementById('objective-next');
  if (!el) return;
  if (!targets.length) { el.textContent = ''; return; }
  const t = targets
    .map((x) => ({ ...x, d: playerState.pos.distanceTo(x.pos) }))
    .sort((a, b) => a.d - b.d)[0];
  let areaName = '';
  let bestD = Infinity;
  for (const a of Object.values(AREAS)) {
    if (a.id === 'modern') continue;
    const d = Math.hypot(t.pos.x - a.center.x, t.pos.z - a.center.z);
    if (d < bestD) { bestD = d; areaName = a.name; }
  }
  const bearing = Math.atan2(t.pos.x - playerState.pos.x, t.pos.z - playerState.pos.z);
  let rel = bearing - (camState.yaw + Math.PI);
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const arrows = ['↑', '↖', '←', '↙', '↓', '↘', '→', '↗'];
  const arrow = arrows[Math.round(rel / (Math.PI / 4)) & 7];
  el.textContent = t.d < 3.2
    ? `次：${t.label}（目の前）`
    : `次：${arrow} ${t.label}（${areaName}・約${Math.round(t.d)}m）`;
}

// Ledger desk at the wharf so the slot-4 target is a visible object, not a point.
{
  const desk = new THREE.Group();
  desk.position.set(-14, 0, 80.5);
  desk.rotation.y = 0.5;
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a3421, roughness: 0.9 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xf2e6c8, roughness: 0.95 });
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.09, 0.95), wood);
  top.position.y = 0.92; top.castShadow = true; desk.add(top);
  for (const [lx, lz] of [[-0.75, -0.38], [0.75, -0.38], [-0.75, 0.38], [0.75, 0.38]]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.92, 0.09), wood);
    leg.position.set(lx, 0.46, lz); desk.add(leg);
  }
  for (const sx of [-1, 1]) {
    const page = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.025, 0.72), paper);
    page.position.set(sx * 0.27, 1.0, 0);
    page.rotation.z = sx * -0.1;
    desk.add(page);
  }
  const ink = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10),
    new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.4 }));
  ink.position.set(0.68, 1.02, 0.28); desk.add(ink);
  const lampPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.5, 8), wood);
  lampPost.position.set(-0.95, 0.75, -0.3); desk.add(lampPost);
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xffd98a, emissive: 0xcc8a2a, emissiveIntensity: 1.6 }));
  lamp.position.set(-0.95, 1.58, -0.3); desk.add(lamp);
  scene.add(desk);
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
  let pitch = camState.pitch;
  if (playerState.indoors) {
    desiredDist = Math.min(desiredDist, 3.4);
    pitch = Math.min(pitch, 0.44);
  }

  const sinY = Math.sin(camState.yaw);
  const cosY = Math.cos(camState.yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);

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
  const qaJump = params.has('qaEnding') || params.has('qaSlot');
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
    npcSystem.setPhase(SLOTS[story.slot].phase);
    placeCharacters();
    updateObjective();
  }

  if (params.has('trailer')) {
    story.phase = 'slots';
    story.slot = 1;
    unlockNotebook();
    placeCharacters();
    playStandaloneTrailer(() => {
      teleport(0, 12, 0);
      setLighting(1);
      updateObjective();
    });
  } else if (!qaJump) startPrologue();
  // Initial camera placement & shader pre-warm (Playbook ch. 9/10)
  updateCamera(1.0);
  for (const lod of worldData.uniqueLODs) lod.update(camera);
  for (const g of Object.values(worldData.instGroups)) g.update(camera.position, null);
  npcSystem.update(0.016, playerState.pos, camera);

  await renderer.compileAsync(scene, camera);

  if (ui.loading) ui.loading.classList.add('hidden');
  window.__LONDON1675__ = {
    isReady: true,
    sound,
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
        streaming: { ...streamState }, npcPhase: npcSystem.phase ?? null,
        dialogueActive: dialogueState.active, cinematic: cine.active, cinematicName: cine.name,
        carriage: { stand: carriage.stand, riding: carriage.riding, x: +carriage.pos.x.toFixed(1), z: +carriage.pos.z.toFixed(1) },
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
    carriage,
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

    const dashing = keys.has('shift') || Math.hypot(touchInput.moveX, touchInput.moveY) > 0.92;
    const moving = (ix * ix + iz * iz) > 0.02 && !notebook.isOpen && !dialogueState.active && !cine.active && !carriage.riding;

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

      const speed = playerState.moveSpeed * (dashing ? 1.95 : 1);
      playerState.pos.x += worldX * speed * moveDt;
      playerState.pos.z += worldZ * speed * moveDt;
      resolveCollisions(playerState.pos, playerState.radius);

      const targetYaw = Math.atan2(worldX, worldZ);
      let diff = targetYaw - playerState.rotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerState.rotY += diff * Math.min(1, dt * 12);

      playerState.walkPhase += dt * (dashing ? 16.5 : 10.5);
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

    // Subtle warm fireplace flicker, sky cloud drift, river ripple & skiff, atmospheric mist
    hearthLight.intensity = 5.5 + Math.sin(now * 0.008) * 0.65 + Math.cos(now * 0.017) * 0.35;
    skyDome.position.copy(camera.position);
    skyUniforms.uTime.value = now * 0.001;
    if (worldData?.districts?.waterTex) {
      worldData.districts.waterTex.offset.x = (now * 0.00008) % 1;
      worldData.districts.waterTex.offset.y = Math.sin(now * 0.00035) * 0.05;
    }
    if (worldData?.districts?.skiff) {
      const sk = worldData.districts.skiff;
      sk.position.x = Math.sin(now * 0.00009) * 34;
      sk.position.y = -0.18 + Math.sin(now * 0.0015) * 0.05;
      sk.rotation.y = Math.cos(now * 0.00009) >= 0 ? 0 : Math.PI;
    }
    if (lodFrame % 2 === 0) {
      const tSec = now * 0.0006;
      for (let i = 0; i < mistSystem.count; i++) {
        const s = mistSystem.seeds[i];
        mistSystem.pos[i * 3] = mistSystem.basePos[i * 3] + Math.sin(tSec + s) * 1.6;
        mistSystem.pos[i * 3 + 1] = mistSystem.basePos[i * 3 + 1] + (i < 40 ? ((tSec * 1.8 + s) % 4.0) : Math.cos(tSec * 0.8 + s) * 0.25);
      }
      mistSystem.pts.geometry.attributes.position.needsUpdate = true;
    }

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

    if (story.phase === 'wharf_prologue' && !cine.active && !dialogueState.active && story.evidence.size === 0) {
      story.wharfTimer += dt;
      if (story.wharfTimer > 20 && !story.wharfRescued) {
        story.wharfRescued = true;
        startDialogue([L('追い詰められた男', 'そこの君、足元に落ちた荷札を見てくれ！')]);
      }
    }
    // Contextual action pill
    const act = !notebook.isOpen ? getCurrentContextAction() : null;
    if (ui.promptPill) {
      if (act) {
        // タッチ端末ではPCのキー表示を出さない（ピル自体がボタン）
        ui.promptPill.textContent = matchMedia('(pointer: coarse)').matches ? act.label.replace(/^\[E\]\s*/, '') : act.label;
        ui.promptPill.classList.add('visible');
      } else {
        ui.promptPill.classList.remove('visible');
      }
    }

    if (cine.active) updateCinematic(dt); else updateCamera(dt);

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

    updateCarriage(dt);
    updateDistrictStreaming();
    updateObjectiveGuidance(dt, now);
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
