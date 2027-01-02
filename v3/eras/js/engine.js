// 8時代版の土台。人物と音はロンドン版(../../js/engine.js)のものを使う。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Actor, Sound, TOUCH } from '../../js/engine.js';
export { TOUCH };
const rand = (a, b) => a + Math.random() * (b - a);
// 通信が一度切れても読み直す
async function retry(load, times = 4) {
  for (let i = 1; ; i++) { try { return await load(); } catch (err) { if (i >= times) throw err; await new Promise((r) => setTimeout(r, 300 * i)); } }
}
const LONDON = new Set(['hero', 'hero_modern', 'gentleman', 'merchant', 'stationer', 'officer', 'king', 'porter', 'waterman', 'watchman', 'stranger', 'woman', 'goodwife', 'lady', 'boy']);

export const ENV = {
  modern: { sky: 'day', sun: [1, .94, .84], si: 2.8, hemi: [.8, .85, .95], hi: .9, env: .85, bg: .9, fog: [.52, .57, .64], fd: .004, exp: .95, lit: .05 },
  winter: { sky: 'day', sun: [1, .82, .62], si: 2.7, hemi: [.72, .76, .86], hi: .75, env: .72, bg: .66, fog: [.24, .23, .24], fd: .0058, exp: .92, lit: .35 },
  clear: { sky: 'day', sun: [1, .9, .74], si: 3.0, hemi: [.82, .84, .9], hi: .75, env: .75, bg: .72, fog: [.34, .39, .48], fd: .0028, exp: .84, lit: 0 },
  dusk: { sky: 'dusk', sun: [1, .62, .36], si: 2.0, hemi: [.55, .5, .62], hi: .6, env: .7, bg: .75, fog: [.2, .14, .14], fd: .0058, exp: 1.0, lit: 1.3 },
  night: { sky: 'dusk', sun: [.5, .62, 1], si: .8, hemi: [.34, .42, .66], hi: .55, env: .24, bg: .13, fog: [.022, .03, .055], fd: .008, exp: 1.25, lit: 2.2 },
  fire: { sky: 'dusk', sun: [1, .45, .2], si: 1.5, hemi: [.7, .36, .22], hi: .65, env: .42, bg: .34, fog: [.2, .07, .03], fd: .009, exp: 1.05, lit: 1.6 },
  ash: { sky: 'day', sun: [.75, .66, .55], si: 1.2, hemi: [.52, .47, .42], hi: .8, env: .45, bg: .22, fog: [.15, .125, .1], fd: .016, exp: 1.05, lit: 1.2 },
};

function wetGround(mat, mud, wet) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vW;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.3) * .3 + vn(p * 5.7) * .15; }
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
float mudK = smoothstep(.52, .74, fb(vW.xz * .28 + 17.)) * ${mud.toFixed(2)};
float wetK = smoothstep(.68, .75, fb(vW.xz * .42)) * ${wet.toFixed(2)};
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.55, .45, .34), mudK);
diffuseColor.rgb *= 1. - wetK * .5;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .05, wetK);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, wetK));');
  };
  mat.customProgramCacheKey = () => `wet${mud}_${wet}`;
  return mat;
}

export class Engine {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.3 : 1.6));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 900);
    this.loader = new GLTFLoader(); this.actors = []; this.colliders = []; this.worlds = {}; this.models = {}; this.kits = {};
    this.cam = { yaw: 0, pitch: .16, dist: 3.9, fixed: null };
    this.keys = new Set(); this.stick = { x: 0, y: 0 }; this.sound = new Sound(); this.shake = 0;
    addEventListener('resize', () => this.resize());
  }

  async load(worldIds, chars, onProgress) {
    let done = 0; const total = chars.length + worldIds.length + 2;
    const tick = (v) => { onProgress?.(Math.min(1, ++done / total)); return v; };
    const hdr = new HDRLoader().setDataType(THREE.FloatType);
    this.skies = {};
    for (const n of ['day', 'dusk']) this.skies[n] = this.analyseSky(tick(await retry(() => hdr.loadAsync(`./assets/sky/${n}.hdr`))));
    for (const id of worldIds) { this.worlds[id] = tick(await this.loadWorld(id)); }
    const queue = [...new Set(chars)];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let n; (n = queue.shift());) this.models[n] = tick(await retry(() => this.loader.loadAsync(`${LONDON.has(n) ? '../assets' : './assets'}/chars/${n}.glb`)));
    }));
    this.setupLights(); this.setupPost(); this.resize();
  }

  async kit(name) {
    if (this.kits[name]) return this.kits[name];
    const tl = new THREE.TextureLoader();
    const tex = async (n, srgb) => { const t = await retry(() => tl.loadAsync(`./assets/tex/${name}/${n}.jpg`)); t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const set = (n) => Promise.all([tex(n + '_d', true), tex(n + '_n'), tex(n + '_r')]);
    const [atlas, cobble, mud] = await Promise.all([set('atlas'), set('cobble'), set('mud')]);
    const std = (s, extra = {}) => new THREE.MeshStandardMaterial({ map: s[0], normalMap: s[1], roughnessMap: s[2], roughness: 1, vertexColors: true, ...extra });
    const wet = { eu: 1, jp: .25, ro: 0, md: .25 }[name];
    return (this.kits[name] = {
      atlas: std(atlas, { side: THREE.DoubleSide }),
      lit: std(atlas, { emissiveMap: atlas[0], emissive: new THREE.Color(1, .6, .26), emissiveIntensity: 0, side: THREE.DoubleSide }),
      cobble: wetGround(std(cobble), name === 'ro' ? .5 : .8, wet), mud: wetGround(std(mud), .35, wet * .6),
      flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 4, 1.2) }),
    });
  }

  async loadWorld(id) {
    const [city, map] = await Promise.all([retry(() => this.loader.loadAsync(`./assets/w/${id}/city.glb`)), retry(() => fetch(`./assets/w/${id}/map.json`).then((r) => r.json()))]);
    const mats = await this.kit(map.kit);
    const group = new THREE.Group(), tags = {};
    city.scene.updateMatrixWorld(true);
    for (const o of [...city.scene.children]) group.add(o);
    group.traverse((o) => {
      if (!o.isMesh) return;
      const [head] = o.name.split('_'); const [kind, ...tag] = head.split('-');
      o.material = mats[kind] || mats.atlas;
      o.castShadow = kind === 'atlas' || kind === 'lit'; o.receiveShadow = kind !== 'flame';
      o.matrixAutoUpdate = false; o.updateMatrix();
      if (tag.length) (tags[tag.join('-')] ||= []).push(o);
    });
    for (const [x, z, w, d, y] of map.water || []) group.add(this.water(x, z, w, d, y));
    const flameGeo = new THREE.ConeGeometry(.018, .06, 6);
    for (const c of map.candles) { const m = new THREE.Mesh(flameGeo, mats.flame); m.position.set(c[0], c[1] + .02, c[2]); group.add(m); }
    group.visible = false; this.scene.add(group);
    return { id, group, map, tags, mats };
  }

  water(x, z, w, d, y) {
    if (!this.waterNormal) {
      const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
      const g = c.getContext('2d'), img = g.createImageData(n, n);
      const h = (px, py) => [[3, 1, 1], [1, 4, .7], [7, 5, .35], [11, -8, .2], [-5, 13, .18]].reduce((s, [a, b, k]) => s + Math.sin((a * px + b * py) / n * Math.PI * 2 + a * b) * k, 0);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dx = h(i + 1, j) - h(i - 1, j), dy = h(i, j + 1) - h(i, j - 1), l = Math.hypot(dx * 3, dy * 3, 1);
        img.data.set([128 - dx * 3 / l * 127, 128 - dy * 3 / l * 127, 128 + 127 / l, 255], (j * n + i) * 4);
      }
      g.putImageData(img, 0, 0);
      this.waterNormal = new THREE.CanvasTexture(c); this.waterNormal.wrapS = this.waterNormal.wrapT = THREE.RepeatWrapping;
    }
    const nm = this.waterNormal.clone(); nm.repeat.set(w / 11, d / 11); (this.waterMaps ||= []).push(nm);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: 0x25302c, roughness: .12, metalness: .35, normalMap: nm, normalScale: new THREE.Vector2(.45, .45), envMapIntensity: .7 }));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); return m;
  }

  analyseSky(hdr) {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const { data, width, height } = hdr.image; let best = -1, bi = 0, bj = 0;
    for (let j = 0; j < height / 2; j += 2) for (let i = 0; i < width; i += 2) { const k = (j * width + i) * 4, l = data[k] + data[k + 1] + data[k + 2]; if (l > best) { best = l; bi = i; bj = j; } }
    const az0 = ((bi + .5) / width - .5) * Math.PI * 2;
    // 太陽の向きを調べた後で明るさに上限をかける。にじみが画面を白く覆うのを防ぐ(日差しは別の灯りが担う)
    for (let i = 0; i < data.length; i++) if (data[i] > 4) data[i] = 4;
    return { hdr, rot: az0 - Math.atan2(.78, -.62), el: Math.max(.2, Math.PI / 2 - (bj + .5) / height * Math.PI) };
  }

  setEnv(name) {
    const e = ENV[name], sky = this.skies[e.sky], sc = this.scene; this.envName = name;
    sc.background = sky.hdr; sc.environment = sky.hdr;
    sc.backgroundRotation.set(0, sky.rot, 0); sc.environmentRotation.set(0, sky.rot, 0);
    sc.fog = new THREE.FogExp2(new THREE.Color(...e.fog), e.fd);
    sc.backgroundIntensity = e.bg; sc.environmentIntensity = e.env; this.renderer.toneMappingExposure = e.exp;
    this.sun.color.setRGB(...e.sun); this.sun.intensity = e.si; this.hemi.color.setRGB(...e.hemi); this.hemi.intensity = e.hi;
    this.sunEl = sky.el + .12; this.night = e.lit;
    for (const k of Object.values(this.kits)) k.lit.emissiveIntensity = e.lit;
  }

  use(id, env) {
    for (const w of Object.values(this.worlds)) w.group.visible = w.id === id;
    this.world = this.worlds[id]; this.map = this.world.map; this.colliders = this.map.colliders;
    this.setEnv(env); this.setupFires(); this.setupSmoke(); this.clearFx();
  }

  // ---- 台本が足す大きな煙、炎、降る灰 ----
  clearFx() { for (const f of this.fx || []) { this.scene.remove(f.obj); f.obj.traverse?.((o) => o.material?.dispose()); } this.fx = []; }
  addFx(obj, tick) { this.scene.add(obj); this.fx.push({ obj, tick }); return obj; }
  /** 遠くの噴煙や大火の煙 */
  plume([x, y, z], { n = 40, size = 10, rise = 60, drift = 30, color = 0x4a4340, opacity = .75, speed = .03, fog = true } = {}) {
    const root = new THREE.Group();
    const list = Array.from({ length: n }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeMap, color, transparent: true, depthWrite: false, fog })); s.userData = { age: i / n, k: rand(-1, 1), j: rand(-1, 1) }; root.add(s); return s; });
    return this.addFx(root, (dt, t) => {
      for (const s of list) {
        const u = s.userData; u.age = (u.age + dt * speed) % 1;
        s.position.set(x + u.k * size * (.3 + u.age * 1.6) + drift * u.age * u.age, y + rise * u.age, z + u.j * size * (.3 + u.age));
        s.scale.setScalar(size * (.8 + u.age * 3)); s.material.opacity = Math.min(1, u.age * 8) * (1 - u.age * u.age) * opacity;
      }
    });
  }
  /** 燃えている家。[x, z, 高さ] の一覧 */
  blaze(list, strength = 1) {
    const root = new THREE.Group(), per = TOUCH ? 7 : 12, flames = [];
    for (const [x, z, h] of list) for (let i = 0; i < per; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeMap, color: new THREE.Color(1.6, rand(.45, .8), .12), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      s.userData = { x, z, h, age: Math.random(), dx: rand(-2.6, 2.6), dz: rand(-2.6, 2.6) }; root.add(s); flames.push(s);
    }
    const light = new THREE.PointLight(0xff6a20, 60 * strength, 45, 1.6); light.position.set(list[0][0], 6, list[0][1]); root.add(light);
    return this.addFx(root, (dt, t) => {
      for (const s of flames) {
        const u = s.userData; u.age = (u.age + dt * .7) % 1;
        s.position.set(u.x + u.dx + Math.sin(t * 3 + u.dx) * u.age, u.h * .55 + u.age * 5.5, u.z + u.dz);
        s.scale.set(3.2 * (1 - u.age * .6), 4.6 * (1 - u.age * .5), 1); s.material.opacity = Math.sin(Math.PI * u.age) * .85 * strength;
      }
      light.intensity = (55 + Math.sin(t * 11) * 10 + Math.sin(t * 23) * 7) * strength;
    });
  }
  /** 灰や火の粉。カメラのまわりに降る */
  fall({ n = 900, color = 0xb8b0a4, size = .06, speed = .9, up = false } = {}) {
    const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set([rand(-18, 18), rand(0, 12), rand(-18, 18)], i * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color, size, transparent: true, opacity: .85, depthWrite: false })); pts.frustumCulled = false;
    return this.addFx(pts, (dt, t) => {
      const c = this.camera.position;
      for (let i = 0; i < n; i++) {
        pos[i * 3] += Math.sin(t + i) * dt * .25; pos[i * 3 + 1] += (up ? 1 : -1) * speed * dt * (.6 + (i % 5) * .2);
        if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] += 12; else if (pos[i * 3 + 1] > 12) pos[i * 3 + 1] -= 12;
      }
      geo.attributes.position.needsUpdate = true; pts.position.set(c.x, 0, c.z);
    });
  }

  setupLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const s = this.sun.shadow; s.mapSize.setScalar(TOUCH ? 1024 : 2048);
    Object.assign(s.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 170 }); s.bias = -.0004; s.normalBias = .05;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x4a3b2c, .6); this.scene.add(this.hemi);
    this.lampPool = Array.from({ length: TOUCH ? 3 : 6 }, () => { const l = new THREE.PointLight(0xff9a40, 0, 11, 1.8); this.scene.add(l); return l; });
    this.fireLights = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xff7a28, 0, 16, 1.6); this.scene.add(l); return l; });
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(.09, .38, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 4, 1.2) }), 45);
    this.flames.frustumCulled = false; this.scene.add(this.flames);
  }
  setupFires() {
    const f = this.map.fires;
    this.fireLights.forEach((l, i) => { l.visible = true; l.userData.on = !!f[i]; if (f[i]) l.position.set(f[i][0], .9, f[i][2]); else l.intensity = 0; });
    this.flames.count = Math.min(45, f.length * 9);
  }

  setupSmoke() {
    for (const s of this.smoke || []) this.scene.remove(s);
    if (!this.smokeMap) {
      const c = document.createElement('canvas'); c.width = c.height = 64;
      const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
      r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
      this.smokeMap = new THREE.CanvasTexture(c);
    }
    const src = this.map.smoke; this.smoke = [];
    for (let i = 0; i < Math.min(110, src.length * 4); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeMap, color: 0x6d6668, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData = { src: src[(i * 7) % src.length], age: Math.random() }; this.scene.add(s); this.smoke.push(s);
    }
  }

  setupPost() {
    if (TOUCH) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), .34, .5, 3.3));
    this.composer.addPass(new OutputPass());
  }
  resize() {
    this.camera.aspect = innerWidth / innerHeight; this.camera.fov = innerWidth < innerHeight ? 72 : 58; this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight); this.composer?.setSize(innerWidth, innerHeight);
  }

  actor(model, x, z, yaw = 0, anim = 'idle') {
    const a = new Actor(this.models[model], model); a.pos.set(x, 0, z); a.yaw = yaw; a.play(anim);
    this.scene.add(a.root); this.actors.push(a); return a;
  }
  remove(a) { this.scene.remove(a.root); const i = this.actors.indexOf(a); if (i >= 0) this.actors.splice(i, 1); }
  clearActors() { for (const a of [...this.actors]) this.remove(a); }

  collide(p, r, minSize = 0) {
    for (const [x0, z0, x1, z1] of this.colliders) {
      if (minSize && (Math.max(x1 - x0, z1 - z0) < minSize || Math.abs(Math.min(x1 - x0, z1 - z0) - 1) < .01)) continue;
      if (p.x < x0 - r || p.x > x1 + r || p.z < z0 - r || p.z > z1 + r) continue;
      const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1)), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d > 1e-5) { if (d < r) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } }
      else { const out = [[p.x - x0 + r, -1, 0], [x1 - p.x + r, 1, 0], [p.z - z0 + r, 0, -1], [z1 - p.z + r, 0, 1]].sort((a, b) => a[0] - b[0])[0]; p.x += out[1] * out[0]; p.z += out[2] * out[0]; }
    }
  }
  rayHit(ax, az, bx, bz, minSize = 2.4, pad = .15) {
    let best = 1;
    for (const [x0, z0, x1, z1] of this.colliders) {
      if (Math.max(x1 - x0, z1 - z0) < minSize || Math.abs(Math.min(x1 - x0, z1 - z0) - 1) < .01) continue;
      let t0 = 0, t1 = 1, ok = true;
      for (const [a, d, lo, hi] of [[ax, bx - ax, x0 - pad, x1 + pad], [az, bz - az, z0 - pad, z1 + pad]]) {
        if (Math.abs(d) < 1e-8) { if (a < lo || a > hi) ok = false; continue; }
        let u = (lo - a) / d, v = (hi - a) / d; if (u > v) [u, v] = [v, u]; t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      }
      if (ok && t0 <= t1 && t0 < best && t0 > 0) best = t0;
    }
    return best;
  }
  /** 物陰 h から相手 mid をのぞくカメラ。壁の中に入らず、壁に視線を切られない側を選ぶ */
  peekView(h, mid) {
    const away = h.clone().sub(mid).setY(0).normalize(), side = new THREE.Vector3(-away.z, 0, away.x);
    const look = mid.clone().lerp(h, .25).setY(1.15);
    const tries = [[1.6, 1.9], [1.6, -1.9], [1.6, 1], [1.6, -1], [.6, 1], [.6, -1], [.2, 0]];
    const at = ([a, b]) => h.clone().addScaledVector(away, a).addScaledVector(side, b).setY(2.1);
    const free = (p) => !this.colliders.some(([x0, z0, x1, z1]) => p.x > x0 - .35 && p.x < x1 + .35 && p.z > z0 - .35 && p.z < z1 + .35);
    const best = tries.map(at).find((p) => free(p) && this.rayHit(p.x, p.z, mid.x, mid.z, 2.4, .1) >= 1) || at(tries.at(-1));
    return { pos: best, look };
  }
  /** 通過点を順に結ぶ、壁を通らない道順 */
  route(points, r = .35, step = .4) {
    const W = 320, H = 280, ox = -64, oz = -56;
    const solid = new Uint8Array(W * H);
    for (const [x0, z0, x1, z1] of this.colliders) {
      for (let j = Math.max(0, Math.ceil((z0 - r - oz) / step)); j <= Math.min(H - 1, Math.floor((z1 + r - oz) / step)); j++)
        for (let i = Math.max(0, Math.ceil((x0 - r - ox) / step)); i <= Math.min(W - 1, Math.floor((x1 + r - ox) / step)); i++) solid[j * W + i] = 1;
    }
    const cell = (x, z) => Math.round((z - oz) / step) * W + Math.round((x - ox) / step);
    const pos = (c) => [ox + (c % W) * step, oz + Math.floor(c / W) * step];
    const near = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]];
    const snap = (c) => { const q = [c], seen = new Set(q); for (let k = 0; k < q.length; k++) { if (!solid[q[k]]) return q[k]; for (const [dx, dz] of near) { const n = q[k] + dx + dz * W; if (n >= 0 && n < W * H && !seen.has(n)) { seen.add(n); q.push(n); } } } return c; };
    const clear = (a, b) => { const [ax, az] = pos(a), [bx, bz] = pos(b), n = Math.ceil(Math.hypot(bx - ax, bz - az) / (step / 2)) || 1; for (let k = 0; k <= n; k++) if (solid[cell(ax + (bx - ax) * k / n, az + (bz - az) * k / n)]) return false; return true; };
    const find = (a, b) => {
      const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), heap = [[0, a]]; g[a] = 0;
      const h = (c) => Math.hypot(c % W - b % W, Math.floor(c / W) - Math.floor(b / W));
      const push = (v) => { heap.push(v); for (let i = heap.length - 1; i > 0;) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const pop = () => { const top = heap[0], end = heap.pop(); if (heap.length) { heap[0] = end; for (let i = 0; ;) { let m = i; for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[m][0]) m = k; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
      while (heap.length) {
        const [, c] = pop(); if (c === b) break;
        for (const [dx, dz, w] of near) { const n = c + dx + dz * W; if (n < 0 || n >= W * H || solid[n]) continue; const d = g[c] + w; if (d < g[n]) { g[n] = d; from[n] = c; push([d + h(n), n]); } }
      }
      const out = []; for (let c = b; c >= 0; c = from[c]) out.push(c);
      return out.reverse();
    };
    const out = [];
    for (let k = 0; k + 1 < points.length; k++) {
      const path = find(snap(cell(...points[k])), snap(cell(...points[k + 1])));
      for (let i = 0; i < path.length - 1;) { let j = path.length - 1; while (j > i + 1 && !clear(path[i], path[j])) j--; if (!out.length) out.push(pos(path[i])); out.push(pos(path[j])); i = j; }
    }
    return out;
  }
  inside(p) { const b = this.map.anchors.interior; return !!b && p.x > b[0] && p.x < b[2] && p.z > b[1] && p.z < b[3]; }

  updateCamera(player, dt) {
    if (this.cam.fixed) { const { pos, look } = this.cam.fixed; this.camera.position.lerp(pos, 1 - Math.exp(-dt * 4)); this.camera.lookAt(look); }
    else {
      const inside = this.inside(player.pos), head = player.crouched ? 1.05 : 1.55, want = inside ? 2.5 : this.cam.dist;
      const cp = Math.cos(this.cam.pitch), fx = -Math.sin(this.cam.yaw), fz = -Math.cos(this.cam.yaw), rx = -fz, rz = fx;
      let side = inside ? .25 : .5;
      side *= Math.max(0, this.rayHit(player.pos.x, player.pos.z, player.pos.x + rx * .9, player.pos.z + rz * .9, 2.4, .2) - .2);
      const tx = player.pos.x + rx * side, tz = player.pos.z + rz * side, ex = tx - fx * want * cp, ez = tz - fz * want * cp;
      const t = Math.max(.42, this.rayHit(tx, tz, ex, ez, 2.4, .2) - .04);
      let y = head + Math.sin(this.cam.pitch) * want * t + .12; if (inside) y = Math.min(y, 3);
      this.camera.position.set(tx + (ex - tx) * t, Math.max(.35, y), tz + (ez - tz) * t);
      this.collide(this.camera.position, .34, 2.4);
      this.camera.lookAt(tx + fx * 1.5, head - Math.sin(this.cam.pitch) * .6 - .05, tz + fz * 1.5);
    }
    if (this.shake > 0) { const k = this.shake * .06; this.camera.position.x += rand(-k, k); this.camera.position.y += rand(-k, k); this.shake = Math.max(0, this.shake - dt * .5); }
  }

  updateEffects(dt, t, center) {
    const dark = Math.max(0, Math.min(1, this.night / 2));
    const near = this.map.lamps.map((l) => [(l[0] - center.x) ** 2 + (l[2] - center.z) ** 2, l]).sort((a, b) => a[0] - b[0]);
    this.lampPool.forEach((light, i) => { const l = near[i]?.[1]; if (!l) { light.intensity = 0; return; } light.position.set(...l); light.intensity = (.5 + dark * 14) * (.93 + Math.sin(t * 9 + i * 7) * .07); });
    this.fireLights.forEach((l, i) => { if (l.userData.on) l.intensity = 12 + dark * 8 + Math.sin(t * 13 + i) * 2.2 + Math.sin(t * 23) * 1.6; });
    const m = new THREE.Matrix4();
    for (let i = 0; i < this.flames.count; i++) {
      const [fx, , fz] = this.map.fires[Math.floor(i / 9)], k = i % 9, s = .5 + Math.abs(Math.sin(t * (5 + k) + i * 3)) * .8;
      m.makeScale(1, s, 1).setPosition(fx - .12 + (k % 3) * .12, .2 + s * .16, fz - .14 + Math.floor(k / 3) * .14); this.flames.setMatrixAt(i, m);
    }
    this.flames.instanceMatrix.needsUpdate = true;
    for (const s of this.smoke) {
      const u = s.userData; u.age = (u.age + dt * .075) % 1;
      s.position.set(u.src[0] + u.age * u.age * 9 + Math.sin(t * .4 + u.src[2]) * u.age, u.src[1] + u.age * 6.5, u.src[2] - u.age * 3);
      s.scale.setScalar(.7 + u.age * 5); s.material.opacity = Math.sin(Math.PI * u.age) * .42;
    }
    for (const nm of this.waterMaps || []) nm.offset.set(t * .006, t * .011);
    for (const f of this.fx || []) f.tick(dt, t);
  }

  render(dt) {
    for (const a of this.actors) {
      const d = a.pos.distanceTo(this.camera.position);
      a.root.visible = !a.hidden && d < (TOUCH ? 48 : 75);
      if (a.root.visible) { a.setDetail(d); a.update(dt); } else if (a.path) a.update(dt);
    }
    this.sun.target.position.set(this.camera.position.x, 0, this.camera.position.z);
    const e = this.sunEl;
    this.sun.position.set(this.sun.target.position.x - .62 * Math.cos(e) * 80, Math.sin(e) * 80, this.sun.target.position.z + .78 * Math.cos(e) * 80);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}
