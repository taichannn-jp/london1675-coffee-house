// 時が止まる場面。順番は「町が動いている → 一瞬の引っかかり(違和感) → 前ぶれ → 減速 → 止まる(決定的な一枚)
// → 無音 → 秒針が止まっている → カメラだけが動く → 自分は動ける → 戻る」。
// 止まったと分かるのは、直前まで動いていた物が宙に残るから。ここでは、その「動いている物」と音と色を受け持つ。
import * as THREE from 'three';

/** 色が抜ける輪。中心から広がり、戻る時はしぼむ */
const FZ = { uFzC: { value: new THREE.Vector3() }, uFzR: { value: 0 }, uFzAmt: { value: 0 } };
function patchMaterial(m) {
  if (!m || m.userData.fz || m.userData.free || m.isShaderMaterial || m.isSpriteMaterial || m.isPointsMaterial) return;
  m.userData.fz = true;
  const before = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, FZ);
    sh.vertexShader = 'varying vec3 vFzW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 fzP = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  fzP = instanceMatrix * fzP;
#endif
  vFzW = (modelMatrix * fzP).xyz; }`);
    sh.fragmentShader = 'varying vec3 vFzW; uniform vec3 uFzC; uniform float uFzR, uFzAmt;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
{ float d = distance(vFzW, uFzC);
  float g = (1.0 - smoothstep(uFzR - 0.3, uFzR, d)) * uFzAmt;
  float l = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  #ifdef TONE_MAPPING
  vec3 tint = vec3(0.90, 0.95, 1.06);
#else
  vec3 tint = vec3(0.78, 0.90, 1.14);
#endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(l) * tint, g);
  float rim = exp(-pow((d - uFzR) * 2.4, 2.0)) * uFzAmt * smoothstep(0.8, 3.0, uFzR) * step(uFzR, 38.0);
  gl_FragColor.rgb += vec3(0.40, 0.62, 1.0) * rim * 1.3; }`);
  };
  m.customProgramCacheKey = () => `${key.call(m)}|fz`;
  m.needsUpdate = true;
}

const FLOOR = .03;   // 今の町の歩道の高さ。これより下に置くと地面に埋まる
const mat = (color, rough = .8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, ...extra });
const ease = (k) => k * k * (3 - 2 * k);
let seed = 1;
const rnd = (a = 0, b = 1) => { seed = (seed * 48271) % 2147483647; return a + (b - a) * (seed / 2147483647); };

export class TimeStop {
  constructor(C) {
    const { engine, show } = C;
    this.C = C; this.engine = engine; this.show = show; seed = 1839;
    this.g = new THREE.Group(); engine.scene.add(this.g);
    this.tau = null; this.wrapped = []; this.timers = [];
    this.buildCup(); this.buildSpill(); this.buildPigeons(); this.buildLeaves(); this.buildSteam(); this.buildCar(); this.buildClock();
    this.buildSound();
    this.tick = (dtw, dt) => this.update(dtw, dt);
    show.props.add(this.tick);
  }

  /** この人は、色を失わない */
  free(actor) { for (const m of actor.meshes) { m.material = m.material.clone(); m.material.userData.free = true; } }
  /** 止まる瞬間に画面が引っかからないよう、色が抜ける仕掛けは朝のうちに組み込んでおく */
  prepare(free) {
    for (const a of free) this.free(a);
    this.engine.scene.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) patchMaterial(m); });
  }
  add(obj, parent = this.g) { obj.traverse?.((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); parent.add(obj); return obj; }

  // ---- 落ちるカップ(ナオの手元) ----
  buildCup() {
    const white = mat(0xf4efe4, .3), tea = mat(0x9a3d14, .15);
    white.userData.free = tea.userData.free = true;
    const cup = this.cup = new THREE.Group();
    const part = (geo, m, x, y) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, 0); this.add(o, cup); return o; };
    part(new THREE.CylinderGeometry(.05, .035, .075, 20, 1, true), white, 0, 0).material.side = THREE.DoubleSide;
    part(new THREE.CircleGeometry(.035, 20), white, 0, -.0375).rotation.x = -Math.PI / 2;
    part(new THREE.TorusGeometry(.024, .0065, 8, 16), white, .058, 0);
    this.teaTop = part(new THREE.CircleGeometry(.043, 20), tea, 0, .026); this.teaTop.rotation.x = -Math.PI / 2;
    this.home = new THREE.Vector3(-7.8, .793, 5.66);
    cup.position.copy(this.home); cup.scale.setScalar(1.2); this.add(cup);
    this.tmpE = new THREE.Euler(); this.tmpV = new THREE.Vector3();
    this.shards = new THREE.Group(); this.shards.visible = false; this.add(this.shards);
    for (let i = 0; i < 11; i++) {
      const s = new THREE.Mesh(new THREE.TetrahedronGeometry(rnd(.014, .032)), white);
      s.position.set(-8.02 + rnd(-.2, .2), FLOOR + .014, 6.45 + rnd(-.2, .25)); s.rotation.set(rnd(0, 6), rnd(0, 6), rnd(0, 6)); this.add(s, this.shards);
    }
  }
  /** 落ち始めて t 秒後のカップの場所 */
  cupAt(t, out = new THREE.Vector3()) { return out.set(this.home.x - .55 * t, this.home.y + 1.25 * t - 4.9 * t * t, this.home.z + 1.45 * t); }
  /** 傾き。口が後ろ上を向き、紅茶が尾を引く */
  cupRot(t, out = new THREE.Euler()) { return out.set(-3.1 * t, 1.0 * t, 1.6 * t); }

  /** こぼれる紅茶。丸い粒の集まりでは液体に見えないので、口から伸びる薄い帯 3 本と、先でちぎれる粒で作る */
  buildSpill() {
    const tea = this.teaMat = new THREE.MeshPhysicalMaterial({ color: 0x752804, roughness: .16, clearcoat: .55, clearcoatRoughness: .14, emissive: 0x1d0800, transparent: true, opacity: .92 });
    tea.userData.free = true;
    const N = this.N = 30, M = this.M = 10;
    this.ribbons = [[-.45, .95, -.6, .82], [-.9, .5, -.2, .66], [.1, 1.0, -.45, .56]].map(([x, y, z, sp], i) => {
      const geo = new THREE.BufferGeometry(), idx = [];
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * M * 3), 3));
      for (let j = 0; j < N - 1; j++) for (let m = 0; m < M; m++) { const p = j * M + m, q = j * M + (m + 1) % M; idx.push(p, p + M, q, q, p + M, q + M); }
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, tea), bead = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), tea);
      mesh.frustumCulled = false; mesh.visible = bead.visible = false; this.g.add(mesh, bead);
      return { i, mesh, bead, e: new THREE.Vector3(x, y, z).normalize().multiplyScalar(sp) };
    });
    const n = 110;
    this.drops = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), tea, n); this.drops.frustumCulled = false; this.drops.visible = false;
    this.drop = Array.from({ length: n }, (_, i) => ({ r: i % 3, u: rnd(.25, 1.35), off: new THREE.Vector3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)).multiplyScalar(.2), size: i < 12 ? rnd(.006, .0095) : rnd(.0018, .0048) }));
    this.add(this.drops);
    // 床に広がる紅茶
    const shape = new THREE.Shape();
    for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2, r = .15 * (1 + .11 * Math.sin(a * 2 + 1) + .09 * Math.sin(a * 3 + 4) + .06 * Math.sin(a * 7 + 2)); shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
    const stain = mat(0x4a1f08, .08, { transparent: true, opacity: .78 }); stain.userData.free = true;
    this.puddle = new THREE.Mesh(new THREE.ShapeGeometry(shape), stain); this.puddle.rotation.x = -Math.PI / 2; this.puddle.position.set(-8.04, FLOOR + .006, 6.45); this.puddle.visible = false; this.g.add(this.puddle);
    this.wob = 0; this.wobT = 0;
  }
  /** 口から出て k 秒たった紅茶の場所。同じ重力で落ちるので、カップから見ると、まっすぐ離れていく */
  teaAt(rb, t, k, out) {
    const born = t - k;
    out.set(0, .048, 0).applyEuler(this.cupRot(born, this.tmpE)).add(this.cupAt(t, this.tmpV)).addScaledVector(rb.e, k);
    out.x += Math.sin(k * 21 + rb.i * 2.1) * k * .11; out.z += Math.cos(k * 17 + rb.i) * k * .09;
    if (this.wob > 0) out.y += Math.sin(this.wobT * 22 - k * 30) * .022 * this.wob * Math.min(1, k * 8);
    out.y = Math.max(FLOOR + .008, out.y);
    return out;
  }
  placeSpill(t) {
    const show = t > .012;
    for (const rb of this.ribbons) rb.mesh.visible = rb.bead.visible = show;
    this.drops.visible = show;
    if (!show) return;
    const { N, M } = this, kmax = Math.min(t, .3), grow = Math.min(1, t * 9);
    const pts = Array.from({ length: N }, () => new THREE.Vector3()), T = new THREE.Vector3(), n1 = new THREE.Vector3(), n2 = new THREE.Vector3(), Z = new THREE.Vector3(.3, .1, 1).normalize(), v = new THREE.Vector3();
    for (const rb of this.ribbons) {
      for (let j = 0; j < N; j++) this.teaAt(rb, t, kmax * j / (N - 1), pts[j]);
      const pos = rb.mesh.geometry.attributes.position;
      for (let j = 0; j < N; j++) {
        const u = j / (N - 1);
        T.subVectors(pts[Math.min(N - 1, j + 1)], pts[Math.max(0, j - 1)]).normalize(); n1.crossVectors(T, Z).normalize(); n2.crossVectors(T, n1);
        const r = (.019 * Math.pow(1 - u, .8) * (1 + .4 * Math.sin(u * 19 + rb.i * 3)) + .0028) * grow, wide = r * (1.9 - u), thin = r * .55;
        for (let m = 0; m < M; m++) { const a = m / M * Math.PI * 2; v.copy(pts[j]).addScaledVector(n1, Math.cos(a) * wide).addScaledVector(n2, Math.sin(a) * thin); pos.setXYZ(j * M + m, v.x, v.y, v.z); }
      }
      pos.needsUpdate = true; rb.mesh.geometry.computeVertexNormals();
      rb.bead.position.copy(pts[N - 1]); rb.bead.scale.setScalar(.0105 * grow);
    }
    const mx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), p2 = new THREE.Vector3();
    this.drop.forEach((d, i) => {
      const rb = this.ribbons[d.r], k = d.u * kmax;
      this.teaAt(rb, t, k, p).addScaledVector(d.off, k); this.teaAt(rb, t, k * .9, p2).addScaledVector(d.off, k * .9);
      p.y = Math.max(FLOOR + .007, p.y);
      q.setFromUnitVectors(up, T.subVectors(p, p2).normalize()); s.set(d.size, d.size * 1.55, d.size).multiplyScalar(grow);
      this.drops.setMatrixAt(i, mx.compose(p, q, s));
    });
    this.drops.instanceMatrix.needsUpdate = true;
  }
  /** 床に当たった。帯は消え、粒は平たくつぶれて、水たまりが広がる */
  flatten() {
    for (const rb of this.ribbons) rb.mesh.visible = rb.bead.visible = false;
    const mx = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    this.drop.forEach((d, i) => { this.drops.getMatrixAt(i, mx); p.setFromMatrixPosition(mx); p.y = FLOOR + .008; s.set(d.size * 2.4, d.size * .2, d.size * 2.4); this.drops.setMatrixAt(i, mx.compose(p, q, s)); });
    this.drops.instanceMatrix.needsUpdate = true; this.puddle.visible = true; this.puddle.scale.setScalar(.15);
  }

  // ---- 鳩。飛び立つのが前ぶれ ----
  buildPigeons() {
    const body = mat(0x6f7687), dark = mat(0x3c414e), beak = mat(0xd8a35a);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.06, .24, .012, .02, 0, 0, .07, 0, 0, -.06, .14, .006, -.07, .24, .012, .02], 3));
    wingGeo.computeVertexNormals(); dark.side = THREE.DoubleSide;
    const spots = [[-9.15, 4.35, -1.1], [-8.75, 3.7, -.5], [-9.7, 5.2, -1.3], [-6.1, 3.9, .8], [-5.55, 4.7, 1.2], [-6.55, 3.15, .4], [-8.2, 3.25, -.2]];
    this.birds = spots.map(([x, z, dir], i) => {
      const b = new THREE.Group(), put = (geo, m, px, py, pz) => { const o = new THREE.Mesh(geo, m); o.position.set(px, py, pz); this.add(o, b); return o; };
      put(new THREE.SphereGeometry(.07, 14, 10), body, 0, .085, 0).scale.set(1, .95, 1.55);
      const head = put(new THREE.SphereGeometry(.038, 12, 8), dark, 0, .16, .1);
      put(new THREE.ConeGeometry(.012, .04, 6), beak, 0, .157, .15).rotation.x = Math.PI / 2;
      put(new THREE.BoxGeometry(.055, .012, .1), dark, 0, .085, -.14);
      const wings = [1, -1].map((s) => { const w = put(wingGeo, dark, .045 * s, .11, 0); w.scale.x = s; w.rotation.z = -1.25 * s; return { w, s }; });
      b.position.set(x, 0, z); b.rotation.y = rnd(0, 6); b.scale.setScalar(1.35); this.add(b);
      return { b, head, wings, x, z, dir, phase: rnd(0, 6), up: rnd(1.5, 2.6), out: rnd(1.0, 2.0), fly: null, delay: i * .045 };
    });
  }
  scatter() { for (const p of this.birds) p.fly = -p.delay; this.flap(); }

  buildLeaves() {
    const geo = new THREE.PlaneGeometry(.085, .052), ms = [0xc98a2e, 0xa8561f, 0xd9b23c].map((c) => mat(c, .9, { side: THREE.DoubleSide }));
    this.leaves = Array.from({ length: 56 }, (_, i) => {
      const o = new THREE.Mesh(geo, ms[i % 3]); this.add(o);
      return { o, x: rnd(0, 9), y: rnd(.15, 2.3), z: rnd(3.0, 7.2), sp: rnd(.7, 1.6), ph: rnd(0, 6) };
    });
  }
  buildSteam() {
    const n = 70, pos = new Float32Array(n * 3);
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), r = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,.9)'); r.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = r; x.fillRect(0, 0, 64, 64);
    this.steam = new THREE.Points(geo, new THREE.PointsMaterial({ map: new THREE.CanvasTexture(c), size: .075, transparent: true, opacity: .32, depthWrite: false }));
    this.steam.frustumCulled = false; this.g.add(this.steam);
    this.steamFrom = [[-7.4, .84, 5.66], [-7.52, .93, 5.42]];
  }
  buildCar() {
    const car = this.car = new THREE.Group(), red = mat(0xb23b32, .35, { metalness: .2 }), glass = mat(0x1d2a36, .1, { metalness: .6 }), tyre = mat(0x16161a, .9);
    const put = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); this.add(o, car); return o; };
    put(new THREE.BoxGeometry(3.4, .55, 1.5), red, 0, .62, 0); put(new THREE.BoxGeometry(1.9, .55, 1.4), glass, -.15, 1.15, 0); put(new THREE.BoxGeometry(1.5, .07, 1.44), red, -.2, 1.45, 0);
    for (const x of [-1.15, 1.15]) for (const z of [-.76, .76]) { const w = put(new THREE.CylinderGeometry(.33, .33, .22, 20), tyre, x, .33, z); w.rotation.x = Math.PI / 2; }
    car.position.set(-30, 0, 1.3); this.add(car);
  }
  // ---- 街角の時計。秒針が止まる ----
  buildClock() {
    const c = this.clock = new THREE.Group(), iron = mat(0x23262b, .5, { metalness: .5 }), face = mat(0xf2ecdd, .6), red = mat(0xc22f22, .5);
    const put = (geo, m, x, y, z, parent = c) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); this.add(o, parent); return o; };
    put(new THREE.CylinderGeometry(.04, .06, 2.0, 12), iron, 0, 1.0, 0);
    put(new THREE.CylinderGeometry(.31, .31, .12, 32), iron, 0, 2.28, 0).rotation.x = Math.PI / 2;
    put(new THREE.CircleGeometry(.27, 32), face, 0, 2.28, .062);
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; put(new THREE.BoxGeometry(.012, .045, .004), iron, Math.sin(a) * .22, 2.28 + Math.cos(a) * .22, .066).rotation.z = -a; }
    const hand = (len, w, m, z) => { const p = new THREE.Group(); p.position.set(0, 2.28, z); c.add(p); put(new THREE.BoxGeometry(w, len, .004), m, 0, len / 2 - .02, 0, p); return p; };
    hand(.14, .022, iron, .072).rotation.z = -Math.PI * 2 * 7.9 / 12; hand(.2, .016, iron, .076).rotation.z = -Math.PI * 2 * 48 / 60;
    red.userData.free = true; this.second = hand(.24, .011, red, .082);
    c.position.set(-9.55, 0, 4.55); c.rotation.y = .25; this.add(c);
    this.face = new THREE.Vector3(-9.55, 2.28, 4.55);
    this.sec = -1; this.back = 0;
  }

  // ---- 音。町の音は engine.sound の出口、止まった世界の音は別の出口から出す ----
  buildSound() {
    const s = this.engine.sound, c = s.ctx; if (!c) return;
    this.bus = c.createGain(); this.bus.gain.value = .7; this.bus.connect(s.sfxOut);
    this.chirp = 1.2; this.beat = null;
  }
  blip(freq, dur, vol, { type = 'sine', delay = 0, to = null, out = this.bus } = {}) {
    const c = this.engine.sound.ctx; if (!c) return;
    const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
  }
  hiss(freq, dur, vol, { type = 'lowpass', delay = 0, to = null, out = this.bus } = {}) {
    const s = this.engine.sound, c = s.ctx; if (!c) return;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + delay;
    src.buffer = s.noise; src.loop = true; f.type = type; f.frequency.setValueAtTime(freq, t); if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(.001, t); g.gain.linearRampToValueAtTime(vol, t + .015); g.gain.exponentialRampToValueAtTime(.001, t + dur);
    src.connect(f).connect(g).connect(out); src.start(t); src.stop(t + dur + .02);
  }
  tickSound(pitch = 1) { this.hiss(3200 * pitch, .04, .2, { type: 'bandpass' }); this.blip(1700 * pitch, .045, .025, { type: 'triangle' }); }
  flap() { for (let i = 0; i < 6; i++) this.hiss(1100 + i * 80, .07, .12, { type: 'bandpass', delay: i * .1 }); }
  footstep(vol) { this.hiss(420, .14, vol * .55); this.blip(90, .1, vol * .14); }
  setMaster(v, s = .3) { const snd = this.engine.sound; if (!snd.ctx) return; const t = snd.ctx.currentTime; for (const { gain: g } of [snd.master, snd.air]) { g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); } }

  // ---- 毎フレーム。dtw は町の時間(止まっている間は 0) ----
  update(dtw, dt) {
    const wt = this.show.worldTime;
    // 秒針と時計の音
    const sec = Math.floor(wt);
    if (sec !== this.sec) { this.sec = sec; if (!this.stopped) this.tickSound(.55 + .45 * this.show.worldScale); }
    this.second.rotation.z = -((sec - this.back) % 60) / 60 * Math.PI * 2;
    if (!this.stopped && this.engine.sound.ctx && (this.chirp -= dtw) <= 0) { this.chirp = rnd(3.5, 7); const f = rnd(2600, 3600); for (let i = 0; i < 2; i++) this.blip(f, .07, .02, { delay: i * .11, to: f * 1.2, out: this.engine.sound.master }); }
    // 止まっている間は、自分の心臓の音だけがする
    if (this.stopped && this.beat !== null && (this.beat -= dt) <= 0) { this.beat = 1.5; this.blip(58, .2, .26); this.blip(52, .24, .16, { delay: .2 }); }

    for (const l of this.leaves) {
      const x = -12.2 + (l.x + wt * l.sp) % 9;
      l.o.position.set(x, l.y + Math.sin(wt * 2.1 + l.ph) * .16, l.z + Math.sin(wt * 1.3 + l.ph * 2) * .22);
      l.o.rotation.set(wt * 3 * l.sp + l.ph, wt * 2 + l.ph, l.ph);
      l.o.visible = l.o.position.distanceTo(this.engine.camera.position) > 1.4; // レンズの前を通る葉は、大きな板に見えるので描かない
    }
    const sp = this.steam.geometry.attributes.position;
    for (let i = 0; i < sp.count; i++) {
      const [x, y, z] = this.steamFrom[i % 2], a = (wt * .45 + i / sp.count * 2) % 1;
      sp.setXYZ(i, x + Math.sin(a * 9 + i) * .028 * a, y + a * .34, z + Math.cos(a * 7 + i * 2) * .025 * a);
    }
    sp.needsUpdate = true;
    for (const p of this.birds) {
      if (p.fly === null) { const peck = Math.max(0, Math.sin(wt * 3.1 + p.phase)); p.head.position.y = .16 - peck * .085; p.head.position.z = .1 + peck * .035; continue; }
      p.fly += dtw;
      const k = Math.max(0, p.fly);
      if (!k) continue;
      p.b.position.set(p.x + p.dir * p.out * k, p.up * k + .7 * k * k, p.z - .5 * p.out * k);
      p.b.rotation.set(-.35, Math.atan2(p.dir, -.5), 0);
      for (const { w, s } of p.wings) w.rotation.z = s * Math.sin(k * 24 + p.phase) * .9;
    }
    this.car.position.x += dtw * 7.2;
    if (this.tau === null && this.car.position.x > 18) this.car.position.x = -34;
    const wobbling = this.wob > 0;
    if (wobbling) { this.wob = Math.max(0, this.wob - dt * .7); this.wobT += dt; }
    if (this.tau === null) return;
    this.tau += dtw;
    const t = this.tau;
    if (this.cup.visible) {
      this.cupAt(t, this.cup.position); this.cupRot(t, this.cup.rotation); this.teaTop.visible = t < .03;
      if (t > .1 && this.cup.position.y <= FLOOR + .045) { this.cup.visible = false; this.shards.visible = true; this.flatten(); this.smash(); }
      else if (dtw > 0 || wobbling) this.placeSpill(t);
    } else if (this.puddle.scale.x < 1) this.puddle.scale.setScalar(Math.min(1, this.puddle.scale.x + dtw * 4));
  }
  smash() { for (const [f, d] of [[2900, 0], [4200, .03], [3500, .09]]) this.blip(f, .2, .055, { type: 'triangle', delay: d, out: this.engine.sound.master }); this.hiss(3800, .22, .22, { type: 'bandpass', out: this.engine.sound.master }); }

  /** 前ぶれ: 鳩がいっせいに飛び立ち、車が来る */
  omen() { this.scatter(); this.car.position.x = -13.6; }
  /** カップが肘に当たる */
  knock() { this.tau = 0; this.blip(1900, .09, .09, { type: 'triangle', out: this.engine.sound.master }); this.hiss(900, .16, .15, { type: 'bandpass', out: this.engine.sound.master }); }

  /** この場面の人は、町の時間で動く(自分と黒い外套の男は別) */
  wrap() {
    const show = this.show;
    for (const a of this.engine.actors) if (!a.freeMove && !this.wrapped.includes(a)) { const own = a.update; a.update = (dt) => own.call(a, dt * show.worldScale); this.wrapped.push(a); }
  }
  /** 寄る・引く。k は画角の倍率(1 がふだん) */
  lens(k) { const cam = this.engine.camera; cam.fov = (innerWidth < innerHeight ? 72 : 58) * k; cam.updateProjectionMatrix(); }
  /** 違和感。町が一瞬だけ止まり、秒針が一つ戻って、また動きだす */
  async hiccup() {
    const show = this.show;
    this.wrap(); this.setMaster(0, .02); show.worldScale = 0; this.back = 1;
    this.blip(98, .45, .55, { to: 55 }); this.blip(5400, .5, .025);
    show.shock(this.face, { s: .5, amp: .022, hit: 0 }).catch(() => {});
    try { await show.wait(.55); } finally { this.back = 0; show.worldScale = 1; this.setMaster(1, .05); }
    this.tickSound(1);
  }
  /** 町の時間を dur 秒かけて 0 にする。初めは速く、終わりほどゆっくり */
  async slowDown(dur = 1.7, total = .3) {
    const show = this.show, power = Math.max(1, dur / total - 1);
    this.wrap(); this.setMaster(.12, dur);
    let next = 0, gap = .2;
    await show.tween(dur, (_, k) => {
      show.worldScale = Math.pow(1 - k, power);
      if (k * dur >= next) { this.tickSound(1 - k * .6); this.blip(220 - k * 150, gap, .12, { to: 200 - k * 150 }); next += gap; gap *= 1.45; }
    });
    show.worldScale = 0;
  }
  /** 止まる。音が消え、c を中心に色が抜けていく */
  async stop(center, lens = 1) {
    const { show, engine } = this;
    this.stopped = true; this.beat = null;
    this.setMaster(0, .04);
    this.blip(78, 2.4, .5, { to: 28 }); this.hiss(210, 1.2, .3);
    FZ.uFzC.value.copy(center); FZ.uFzAmt.value = 1; FZ.uFzR.value = 0;
    this.sky = engine.scene.background; this.skyI = engine.scene.backgroundIntensity;
    let swapped = false;
    show.shock(center, { s: 1.0, amp: .075, hit: 1 }).catch(() => {});
    show.tween(.55, (_, k) => this.lens(lens * (1 - .2 * Math.sin(Math.PI * Math.pow(k, .45))))).catch(() => {});
    await show.tween(1.5, (_, k) => {
      FZ.uFzR.value = k * k * 42;
      if (k > .66 && !swapped) { swapped = true; engine.scene.background = new THREE.Color(0x8e97a8); engine.scene.backgroundIntensity = 1; }
    });
    FZ.uFzR.value = 1e4;
    this.beat = .9;
  }
  /** 宙の紅茶に触れる。揺れるだけで、落ちない */
  touch() {
    this.wob = 1; this.wobT = 0;
    this.blip(1320, .9, .09, { to: 1480 }); this.blip(1980, .7, .04, { delay: .06 });
  }
  /** 時が戻る。色が戻り、宙の物がいっせいに落ちる */
  async resume(dur = 1.3) {
    const show = this.show;
    this.stopped = false; this.beat = null;
    this.hiss(200, 1.1, .5, { to: 5000 }); this.blip(60, 1.1, .3, { to: 220 });
    this.restoreSky(); this.setMaster(1, dur);
    FZ.uFzR.value = 36;
    await show.tween(dur, (k) => { FZ.uFzR.value = (1 - ease(k)) * 36; show.worldScale = Math.pow(k, 2.2); });
    show.worldScale = 1; FZ.uFzAmt.value = 0; FZ.uFzR.value = 0;
  }
  restoreSky() { if (this.sky) { this.engine.scene.background = this.sky; this.engine.scene.backgroundIntensity = this.skyI; this.sky = null; } }

  /** とばした時も、町と音を元へ戻す */
  dispose() {
    const { show, engine } = this;
    show.worldScale = 1; FZ.uFzAmt.value = 0; FZ.uFzR.value = 0; this.stopped = false; this.beat = null;
    this.restoreSky(); this.setMaster(1, .2); this.lens(1);
    for (const a of this.wrapped) delete a.update;
    this.wrapped = [];
    show.props.delete(this.tick);
    engine.scene.remove(this.g);
    this.g.traverse((o) => { o.geometry?.dispose(); });
  }
}
