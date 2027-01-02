// 時代に依存しない土台。街の読み込み、光、人物、移動、カメラ、音。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const TOUCH = matchMedia('(pointer: coarse)').matches;
const rand = (a, b) => a + Math.random() * (b - a);

/** 泥と水たまりは世界の座標で決めるので、同じ模様がくり返さない */
function wetGround(mat, mudAmount) {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `varying vec3 vW;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ return vn(p) * .55 + vn(p * 2.3) * .3 + vn(p * 5.7) * .15; }
` + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
float mudK = smoothstep(.52, .74, fb(vW.xz * .28 + 17.)) * ${mudAmount.toFixed(2)};
float wetK = smoothstep(.68, .75, fb(vW.xz * .42));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.13, .088, .05), mudK * .75);
diffuseColor.rgb *= 1. - wetK * .5;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .05, wetK);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, wetK));');
  };
  mat.customProgramCacheKey = () => 'wet' + mudAmount;
  return mat;
}

export class Engine {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.3 : 1.6));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.12, 900);
    this.loader = new GLTFLoader();
    this.actors = [];
    this.colliders = [];
    this.time = 14; this.targetTime = 14;
    this.cam = { yaw: 0, pitch: 0.16, dist: 3.9, fixed: null };
    this.keys = new Set(); this.stick = { x: 0, y: 0 };
    this.sound = new Sound();
    addEventListener('resize', () => this.resize());
  }

  async load(base, chars, onProgress) {
    let done = 0; const total = chars.length + 12;
    const tick = (v) => { onProgress?.(++done / total); return v; };
    const tl = new THREE.TextureLoader();
    const tex = async (name, srgb) => {
      const t = tick(await tl.loadAsync(`${base}tex/${name}.jpg`));
      t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const set = async (n) => Promise.all([tex(n + '_d', true), tex(n + '_n'), tex(n + '_r')]);
    const [atlas, cobble, mud, hdr, city, map] = await Promise.all([
      set('atlas'), set('cobble'), set('mud'),
      new HDRLoader().setDataType(THREE.FloatType).loadAsync(`${base}sky.hdr`).then(tick),
      this.loader.loadAsync(`${base}city/city.glb`).then(tick),
      fetch(`${base}city/map.json`).then((r) => r.json()).then(tick),
    ]);
    this.map = map; this.colliders = map.colliders;
    this.setupSky(hdr);
    const std = (s, extra = {}) => new THREE.MeshStandardMaterial({ map: s[0], normalMap: s[1], roughnessMap: s[2], roughness: 1, vertexColors: true, ...extra });
    this.mats = {
      atlas: std(atlas, { side: THREE.DoubleSide }),
      lit: std(atlas, { emissiveMap: atlas[0], emissive: new THREE.Color(1, .55, .2), emissiveIntensity: 0, side: THREE.DoubleSide }),
      cobble: wetGround(std(cobble), 1), mud: wetGround(std(mud), .35),
      flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, .5) }),
    };
    city.scene.traverse((o) => {
      if (!o.isMesh) return;
      const kind = o.name.split('_')[0];
      o.material = this.mats[kind] || this.mats.atlas;
      o.castShadow = kind === 'atlas' || kind === 'lit';
      o.receiveShadow = kind !== 'flame';
      o.matrixAutoUpdate = false; o.updateMatrix();
    });
    this.scene.add(city.scene);
    this.models = {};
    await Promise.all(chars.map(async (n) => { this.models[n] = tick(await this.loader.loadAsync(`${base}chars/${n}.glb`)); }));
    this.setupWater(); this.setupLights(); this.setupSmoke();
    this.setupPost(); this.resize();
  }

  setupSky(hdr) {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const { data, width, height } = hdr.image;
    let best = -1, bi = 0, bj = 0;
    for (let j = 0; j < height / 2; j += 2) for (let i = 0; i < width; i += 2) {
      const k = (j * width + i) * 4, l = data[k] + data[k + 1] + data[k + 2];
      if (l > best) { best = l; bi = i; bj = j; }
    }
    const az0 = ((bi + .5) / width - .5) * Math.PI * 2;
    const want = new THREE.Vector3(-.62, 0, .78); // 南西に沈む冬の太陽
    const rot = az0 - Math.atan2(want.z, want.x);
    this.scene.background = hdr; this.scene.environment = hdr;
    this.scene.backgroundRotation.set(0, rot, 0); this.scene.environmentRotation.set(0, rot, 0);
    this.sunEl = Math.max(.12, Math.PI / 2 - (bj + .5) / height * Math.PI);
    this.scene.fog = new THREE.FogExp2(0x9b949a, 0.0062);
  }

  setupLights() {
    this.sun = new THREE.DirectionalLight(0xffc58a, 3);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.setScalar(TOUCH ? 1024 : 2048);
    Object.assign(s.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 170 });
    s.bias = -0.0004; s.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbfc8da, 0x4a3b2c, 0.6); this.scene.add(this.hemi);
    this.lampPool = Array.from({ length: TOUCH ? 4 : 7 }, () => { const l = new THREE.PointLight(0xff9a40, 0, 11, 1.8); this.scene.add(l); return l; });
    this.fire = new THREE.PointLight(0xff7a28, 14, 14, 1.6); this.fire.position.fromArray(this.map.fires[0]).y = .9; this.scene.add(this.fire);
    this.fireGlow = [0, 1].map((i) => { const l = new THREE.PointLight(0xffb060, 3.5, 7, 1.8); const c = this.map.candles[i * 2]; l.position.set(c[0] + 1.1, 2.1, c[2]); this.scene.add(l); return l; });
    const flameGeo = new THREE.ConeGeometry(.018, .06, 6);
    for (const c of this.map.candles) { const m = new THREE.Mesh(flameGeo, this.mats.flame); m.position.set(c[0], c[1] + .02, c[2]); this.scene.add(m); }
    const logs = new THREE.InstancedMesh(new THREE.ConeGeometry(.09, .38, 6), this.mats.flame, 9);
    this.flames = logs; this.scene.add(logs);
  }

  setupWater() {
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), img = g.createImageData(n, n);
    const h = (x, y) => [[3, 1, 1], [1, 4, .7], [7, 5, .35], [11, -8, .2], [-5, 13, .18]].reduce((s, [a, b, w]) => s + Math.sin((a * x + b * y) / n * Math.PI * 2 + a * b) * w, 0);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = h(x + 1, y) - h(x - 1, y), dy = h(x, y + 1) - h(x, y - 1), k = (y * n + x) * 4, l = Math.hypot(dx * 3, dy * 3, 1);
      img.data.set([128 - dx * 3 / l * 127, 128 - dy * 3 / l * 127, 128 + 127 / l, 255], k);
    }
    g.putImageData(img, 0, 0);
    const nm = new THREE.CanvasTexture(c); nm.wrapS = nm.wrapT = THREE.RepeatWrapping; nm.repeat.set(36, 9);
    this.waterNormal = nm;
    const water = new THREE.Mesh(new THREE.PlaneGeometry(400, 98), new THREE.MeshStandardMaterial({ color: 0x2b2a22, roughness: .12, metalness: .35, normalMap: nm, normalScale: new THREE.Vector2(.45, .45), envMapIntensity: 1.3 }));
    water.rotation.x = -Math.PI / 2; water.position.set(0, -1.75, 101); this.scene.add(water);
  }

  setupSmoke() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    const map = new THREE.CanvasTexture(c);
    const src = this.map.smoke.filter(([x, , z]) => Math.abs(x) < 110 && Math.abs(z) < 90);
    this.smoke = [];
    for (let i = 0; i < Math.min(150, src.length * 4); i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x6d6668, transparent: true, depthWrite: false, opacity: 0 }));
      s.userData = { src: src[(i * 7) % src.length], age: Math.random() }; this.scene.add(s); this.smoke.push(s);
    }
  }

  setupPost() {
    if (TOUCH) return;
    const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(512, 512), .32, .55, 1.15));
    this.composer.addPass(new OutputPass());
  }

  resize() {
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.fov = innerWidth < innerHeight ? 72 : 58;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(innerWidth, innerHeight);
    this.composer?.setSize(innerWidth, innerHeight);
  }

  // ---- 人物 ----
  actor(model, x, z, yaw = 0, anim = 'idle') {
    const a = new Actor(this.models[model], model);
    a.pos.set(x, 0, z); a.yaw = yaw; a.play(anim);
    this.scene.add(a.root); this.actors.push(a);
    return a;
  }
  remove(a) { this.scene.remove(a.root); this.actors.splice(this.actors.indexOf(a), 1); }

  // ---- 当たり判定 ----
  collide(p, r, minSize = 0) {
    for (const [x0, z0, x1, z1] of this.colliders) {
      if (minSize && (Math.max(x1 - x0, z1 - z0) < minSize || Math.abs(Math.min(x1 - x0, z1 - z0) - 1) < .01)) continue;
      if (p.x < x0 - r || p.x > x1 + r || p.z < z0 - r || p.z > z1 + r) continue;
      const cx = Math.max(x0, Math.min(p.x, x1)), cz = Math.max(z0, Math.min(p.z, z1));
      const dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz);
      if (d > 1e-5) { if (d < r) { p.x = cx + dx / d * r; p.z = cz + dz / d * r; } }
      else { // 中に入った時は一番近い辺へ出す
        const out = [[p.x - x0 + r, -1, 0], [x1 - p.x + r, 1, 0], [p.z - z0 + r, 0, -1], [z1 - p.z + r, 0, 1]].sort((a, b) => a[0] - b[0])[0];
        p.x += out[1] * out[0]; p.z += out[2] * out[0];
      }
    }
  }
  /** 線分が壁に当たる割合(0..1)。視線とカメラに使う */
  rayHit(ax, az, bx, bz, minSize = 2.4, pad = .15) {
    let best = 1;
    for (const [x0, z0, x1, z1] of this.colliders) {
      const w = x1 - x0, h = z1 - z0;
      if (Math.max(w, h) < minSize || Math.abs(Math.min(w, h) - 1) < .01) continue;
      let t0 = 0, t1 = 1, ok = true;
      for (const [a, d, lo, hi] of [[ax, bx - ax, x0 - pad, x1 + pad], [az, bz - az, z0 - pad, z1 + pad]]) {
        if (Math.abs(d) < 1e-8) { if (a < lo || a > hi) ok = false; continue; }
        let u = (lo - a) / d, v = (hi - a) / d; if (u > v) [u, v] = [v, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, v);
      }
      if (ok && t0 <= t1 && t0 < best && t0 > 0) best = t0;
    }
    return best;
  }
  inside(p) { const [x0, z0, x1, z1] = this.map.anchors.interior; return p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1; }

  updateCamera(player, dt) {
    if (this.cam.fixed) {
      const { pos, look } = this.cam.fixed;
      this.camera.position.lerp(pos, 1 - Math.exp(-dt * 4));
      this.camera.lookAt(look); return;
    }
    const inside = this.inside(player.pos);
    const head = player.crouched ? 1.05 : 1.55;
    const want = inside ? 2.5 : this.cam.dist;
    const cp = Math.cos(this.cam.pitch), fx = -Math.sin(this.cam.yaw), fz = -Math.cos(this.cam.yaw);
    const rx = -fz, rz = fx;
    let side = inside ? .25 : .5; // 壁ぎわでは肩越しのずらしを減らす
    side *= Math.max(0, this.rayHit(player.pos.x, player.pos.z, player.pos.x + rx * .9, player.pos.z + rz * .9, 2.4, .2) - .2);
    const tx = player.pos.x + rx * side, tz = player.pos.z + rz * side;
    const ex = tx - fx * want * cp, ez = tz - fz * want * cp;
    const t = Math.max(.42, this.rayHit(tx, tz, ex, ez, 2.4, .2) - .04);
    let y = head + Math.sin(this.cam.pitch) * want * t + .12;
    if (inside) y = Math.min(y, 3.0);
    this.camera.position.set(tx + (ex - tx) * t, Math.max(.35, y), tz + (ez - tz) * t);
    this.collide(this.camera.position, .34, 2.4);
    this.camera.lookAt(tx + fx * 1.5, head - Math.sin(this.cam.pitch) * .6 - .05, tz + fz * 1.5);
  }

  // ---- 時刻(12月のロンドンは午後4時前に日が沈む) ----
  setTime(t) { this.targetTime = t; }
  updateSky(dt) {
    this.time += (this.targetTime - this.time) * Math.min(1, dt * .25);
    const k = Math.max(0, Math.min(1, (this.time - 14) / 2)); // 0=14時 1=16時
    const sc = this.scene;
    this.sun.color.setRGB(1, .80 - k * .34, .60 - k * .4);
    this.sun.intensity = 3.0 - k * 2.3;
    this.hemi.intensity = .75 - k * .4;
    this.hemi.color.setRGB(.75 - k * .45, .78 - k * .46, .86 - k * .36);
    sc.environmentIntensity = .72 - k * .36;
    sc.backgroundIntensity = .66 - k * .34;
    sc.fog.color.setRGB(.24 - k * .19, .22 - k * .175, .23 - k * .165);
    this.renderer.toneMappingExposure = .88 + k * .22;
    this.mats.lit.emissiveIntensity = .25 + k * 2.1;
    this.dusk = k;
  }

  updateEffects(dt, t, center) {
    const near = this.map.lamps.map((l) => [(l[0] - center.x) ** 2 + (l[2] - center.z) ** 2, l]).sort((a, b) => a[0] - b[0]);
    this.lampPool.forEach((light, i) => { const l = near[i]?.[1]; if (!l) return; light.position.set(l[0], l[1], l[2]); light.intensity = (2 + this.dusk * 14) * (.93 + Math.sin(t * 9 + i * 7) * .07); });
    this.fire.intensity = 16 + Math.sin(t * 13) * 2.2 + Math.sin(t * 23) * 1.6;
    const [fx, , fz] = this.map.fires[0], m = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) {
      const s = .5 + Math.abs(Math.sin(t * (5 + i) + i * 3)) * .8;
      m.makeScale(1, s, 1).setPosition(fx - .18 + (i % 3) * .1, .28 + s * .16, fz - .5 + i * .125);
      this.flames.setMatrixAt(i, m);
    }
    this.flames.instanceMatrix.needsUpdate = true;
    for (const s of this.smoke) {
      const u = s.userData; u.age = (u.age + dt * .075) % 1;
      s.position.set(u.src[0] + u.age * u.age * 9 + Math.sin(t * .4 + u.src[2]) * u.age, u.src[1] + u.age * 6.5, u.src[2] - u.age * 3);
      s.scale.setScalar(.7 + u.age * 5);
      s.material.opacity = Math.sin(Math.PI * u.age) * .42;
    }
    this.waterNormal.offset.set(t * .006, t * .011);
  }

  render(dt) {
    for (const a of this.actors) {
      const d = a.pos.distanceTo(this.camera.position);
      a.root.visible = !a.hidden && d < (TOUCH ? 55 : 80);
      if (a.root.visible) { a.setDetail(d); a.update(dt); }
    }
    this.sun.target.position.set(this.camera.position.x, 0, this.camera.position.z);
    const e = this.sunEl + .1;
    this.sun.position.set(this.sun.target.position.x - .62 * Math.cos(e) * 80, Math.sin(e) * 80, this.sun.target.position.z + .78 * Math.cos(e) * 80);
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
  }
}

export class Actor {
  constructor(gltf, model) {
    this.model = model;
    this.root = SkeletonUtils.clone(gltf.scene);
    this.pos = this.root.position; this.yaw = 0; this.speed = 1.2; this.path = null; this.hidden = false;
    this.root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      if (o.material.alphaTest > 0 || o.material.transparent) { o.material.transparent = false; o.material.alphaTest = .35; o.material.side = THREE.DoubleSide; o.castShadow = false; }
    });
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = Object.fromEntries(gltf.animations.map((c) => [c.name, this.mixer.clipAction(c)]));
    this.current = null;
    this.meshes = []; this.root.traverse((o) => o.isMesh && this.meshes.push(o));
    this.fine = this.meshes.filter((o) => /^(eyes|brow|lash)/.test(o.material.name));
    this.casters = this.meshes.filter((o) => o.castShadow);
  }
  /** 遠い人は、目や眉と影を省いて軽くする */
  setDetail(d) {
    const fine = d < 13, shade = d < (TOUCH ? 14 : 26);
    if (fine !== this.lastFine) { this.lastFine = fine; for (const m of this.fine) m.visible = fine; }
    if (shade !== this.lastShade) { this.lastShade = shade; for (const m of this.casters) m.castShadow = shade; }
  }
  play(name, fade = .25) {
    const next = this.actions[name] || this.actions.idle;
    if (next === this.current) return;
    next.reset().play();
    if (this.current) next.crossFadeFrom(this.current, fade, false);
    else next.time = rand(0, next.getClip().duration);
    this.current = next; this.anim = name;
  }
  follow(points, speed = 1.2, { loop = false, anim = 'walk', done = null } = {}) {
    this.path = { points, i: 0, loop, done }; this.speed = speed; this.moveAnim = anim;
  }
  stop(anim = 'idle') { this.path = null; this.play(anim); }
  face(p, dt = 1) {
    const want = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 8);
  }
  update(dt) {
    if (this.path && !this.paused) {
      const [x, z] = this.path.points[this.path.i];
      const dx = x - this.pos.x, dz = z - this.pos.z, d = Math.hypot(dx, dz), step = this.speed * dt;
      if (d <= step + .02) {
        this.pos.x = x; this.pos.z = z; this.path.i++;
        if (this.path.i >= this.path.points.length) {
          if (this.path.loop) this.path.i = 0;
          else { const done = this.path.done; this.stop(); done?.(); }
        }
      } else {
        this.pos.x += dx / d * step; this.pos.z += dz / d * step; this.face({ x, z }, dt);
        this.play(this.moveAnim);
        if (this.current) this.current.timeScale = this.speed / (this.moveAnim === 'run' ? 3.4 : this.moveAnim === 'sneak' ? 1.0 : 1.35);
      }
    }
    this.root.rotation.y = this.yaw;
    this.mixer.update(dt);
  }
}

/** 音は全部その場で合成する(外部の音源ファイルを使わない) */
export class Sound {
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const c = this.ctx = new AudioContext();
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0, last = 0; i < d.length; i++) { last = last * .6 + (Math.random() * 2 - 1) * .4; d[i] = last; }
    this.master = c.createGain(); this.master.gain.value = .8; this.master.connect(c.destination);
    for (const [f, q, vol, rate] of [[420, 1.4, .09, .23], [900, 2.2, .045, .61], [180, .8, .07, .11]]) { // 人のざわめきと川風
      const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const g = c.createGain(); g.gain.value = vol;
      const lfo = c.createOscillator(); lfo.frequency.value = rate; const lg = c.createGain(); lg.gain.value = vol * .55; lfo.connect(lg).connect(g.gain); lfo.start();
      s.connect(bp).connect(g).connect(this.master); s.start(0, Math.random());
    }
  }
  burst(freq, dur, vol, type = 'lowpass') {
    const c = this.ctx; if (!c) return;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq;
    const g = c.createGain(); g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(.001, c.currentTime + dur);
    s.connect(f).connect(g).connect(this.master); s.start(0, Math.random() * 1.5, dur);
  }
  tone(freq, dur, vol, type = 'sine', delay = 0) {
    const c = this.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  }
  step(inside) { this.burst(inside ? rand(240, 330) : rand(600, 900), inside ? .1 : .08, inside ? .35 : .22); }
  bell(n = 1) { for (let k = 0; k < n; k++) for (const [m, v] of [[1, .16], [2.01, .07], [2.76, .05], [4.07, .025]]) this.tone(311 * m, 3.2, v, 'sine', k * 1.1); }
  good() { [523, 659, 784].forEach((f, i) => this.tone(f, .5, .12, 'triangle', i * .09)); }
  bad() { [220, 185].forEach((f, i) => this.tone(f, .45, .14, 'sawtooth', i * .14)); }
}
