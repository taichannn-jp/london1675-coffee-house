// 見せ方の道具。一言ずつの台詞、カメラの切り替え、人の出入り、紹介の札、時が変わる画面効果。
// 町の規則(sim.js)は知らない。
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const SKIP = Symbol('skip');
const $ = (s) => document.querySelector(s);
const V3 = (a) => (a.isVector3 ? a.clone() : new THREE.Vector3(...a));
const ease = (k) => k * k * (3 - 2 * k);

/** 一度に出すのは一文だけ。長い文は読点で切る */
export function oneLines(text, max = 30) {
  const out = [];
  for (const row of String(text).split('\n')) {
    for (let s of row.match(/[^。！？]+[。！？]*[」』）］]*|[。！？]+/g) || []) {
      while (s.length > max) {
        let cut = s.lastIndexOf('、', max - 1);
        if (cut < 7) cut = s.indexOf('、', 7);
        if (cut < 0 || cut >= s.length - 2) break;
        out.push(s.slice(0, cut + 1)); s = s.slice(cut + 1);
      }
      if (s.trim()) out.push(s);
    }
  }
  return out;
}

// 画面を渦にして、色をずらし、横にちぎる。k は強さ、gray は時が止まった色
const WARP = {
  uniforms: { tDiffuse: { value: null }, k: { value: 0 }, gray: { value: 0 }, t: { value: 0 }, asp: { value: 1 }, sc: { value: new THREE.Vector2(.5, .5) }, sr: { value: 0 }, sa: { value: 0 }, inv: { value: 0 }, flash: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float k, gray, t, asp, sr, sa, inv, flash; uniform vec2 sc; varying vec2 vUv;
  void main(){
    vec2 p = vUv - .5; p.x *= asp; float r = length(p), a = atan(p.y, p.x) + k * k * 2.6 * (1. - smoothstep(0., .9, r));
    float rr = r * (1. + k * .07 * sin(r * 38. - t * 14.));
    vec2 q = vec2(cos(a), sin(a)) * rr; q.x /= asp; q += .5;
    float band = floor(vUv.y * 26.), n = fract(sin(band * 91.7 + floor(t * 13.) * 7.3) * 43758.5453);
    q.x += step(.74, n) * (n - .87) * .4 * k;
    // 時が止まる瞬間の波。起きた所から、輪の形にゆがみが広がる
    vec2 sp = vUv - sc; sp.x *= asp; float sd = length(sp), ring = exp(-pow((sd - sr) * 11., 2.));
    vec2 off = sp / max(sd, 1e-4) * ring * sa; off.x /= asp; q -= off;
    vec2 d = (vUv - .5) * .03 * k + off * .35;
    vec3 c = vec3(texture2D(tDiffuse, q + d).r, texture2D(tDiffuse, q).g, texture2D(tDiffuse, q - d).b);
    float l = dot(c, vec3(.299, .587, .114));
    c = mix(c, vec3(l) * vec3(.82, .9, 1.08), gray);
    c += vec3(.55, .7, 1.) * pow(k, 4.) * .9 + vec3(.6, .75, 1.) * ring * sa * 4.;
    c = mix(c, max(vec3(0.), 1. - c), inv);
    c += vec3(.6, .72, .95) * flash;
    gl_FragColor = vec4(c, 1.);
  }`,
};

export class Show {
  constructor(engine) {
    this.e = engine; this.jobs = new Set(); this.skipped = false; this.cinema = false;
    this.typing = null; this.next = null; this.time = 0; this.streak = 0;
    this.worldScale = 1; this.worldTime = 0; this.props = new Set();   // 町の時間。0 なら止まっている
    this.parts = []; this.seen = new Set();
    this.photos = Object.fromEntries(['night', 'village', 'lease', 'fort', 'smuggle', 'qingport'].map((k) => [k, Object.assign(new Image(), { src: `./assets/photo/${k}.jpg` })]));
    this.ready = Promise.all(Object.values(this.photos).map((im) => im.decode()));
    this.pass = new ShaderPass(WARP); this.pass.enabled = false;
    if (engine.composer) engine.composer.insertPass(this.pass, engine.composer.passes.length - 1);
    this.fx = $('#fx').getContext('2d');
    $('#skip').onclick = (ev) => { ev.stopPropagation(); this.skip(); };
    $('#cine-tap').onclick = () => this.tap();
  }

  // ---- 時間。画面の更新に合わせて進む ----
  job(tick) {
    return new Promise((res, rej) => {
      if (this.skipped) return rej(SKIP);
      const j = { tick, res: () => { this.jobs.delete(j); res(); }, rej: () => { this.jobs.delete(j); rej(SKIP); } };
      this.jobs.add(j);
    });
  }
  wait(s) { let left = s; return this.job((dt, end) => { if ((left -= dt) <= 0) end(); }); }
  tween(s, fn) { let t = 0; return this.job((dt, end) => { t = Math.min(1, t + dt / s); fn(ease(t), t); if (t >= 1) end(); }); }
  update(dt) {
    this.time += dt; this.worldTime += dt * this.worldScale;
    for (const p of this.props) p(dt * this.worldScale, dt);
    for (const j of [...this.jobs]) j.tick(dt, j.res);
    this.pass.uniforms.t.value = this.time; this.pass.uniforms.asp.value = innerWidth / innerHeight;
    this.stepParts(dt); this.drawStreaks();
    if (this.typing) {
      const u = this.typing; u.n = Math.min(u.text.length, u.n + dt * u.speed);
      const n = Math.floor(u.n);
      if (n !== u.shown) { u.el.textContent = u.text.slice(0, n); if (n % 2 === 0 && u.pitch && this.e.sound.settings?.typing) this.e.sound.tone(u.pitch * (1 + Math.random() * .06), .045, .022, 'square'); u.shown = n; }
      if (n >= u.text.length) this.typing = null;
    }
  }
  skip() { if (!this.skippable) return; this.skipped = true; for (const j of [...this.jobs]) j.rej(); }
  /** 画面や台詞を押した時。文字が出ている途中なら出し切り、出し切っていれば次へ */
  tap() {
    if (this.typing) { const u = this.typing; u.el.textContent = u.text; this.typing = null; return; }
    this.next?.();
  }
  type(el, text, { speed = 34, pitch = 0 } = {}) {
    if (this.skipped) return;
    el.textContent = ''; this.typing = { el, text, n: 0, shown: 0, speed, pitch };
  }

  // ---- 映画のような見せ方の場面。黒い帯を出し、操作の表示を隠す ----
  async scene(skippable, fn) {
    const was = this.cinema;
    this.skipped = false; this.skippable = skippable; this.cinema = true;
    document.body.classList.add('cinema'); $('#skip').classList.toggle('on', skippable);
    try { await fn(); } catch (err) { if (err !== SKIP) throw err; }
    finally {
      this.cinema = was; this.skipped = false; this.skippable = false; this.typing = null; this.next = null;
      $('#skip').classList.remove('on'); if (!was) document.body.classList.remove('cinema');
      this.hideCaption(); this.hideCard(); this.chapterOff(); this.photo(null); this.warpOff();
      $('#talk').classList.remove('on'); $('#talk-choices').innerHTML = '';
    }
  }

  // ---- 文字 ----
  /** 画面の下に大きく一言。auto 秒たつか、押すと次へ */
  async caption(text, { auto = 0, big = false, sound = true } = {}) {
    const box = $('#caption'), p = box.querySelector('p');
    box.className = `on${big ? ' big' : ''}`;
    if (sound) this.e.sound.tone(196, .5, .05, 'sine');
    this.type(p, text, { speed: 26 });
    await this.waitTap(auto ? auto + text.length / 26 : 0);
  }
  hideCaption() { $('#caption').className = ''; }
  /** 理由の図。cols は [見出し, 図] の並び。押すまで残る */
  async cause(title, cols, note = 'つながり方は、このゲームの考え方') {
    const box = $('#cause');
    box.querySelector('h3').textContent = title; box.querySelector('small').textContent = note;
    box.querySelector('.cols').replaceChildren(...cols.map(([head, fig]) => { const d = document.createElement('div'); if (head) { const b = document.createElement('b'); b.textContent = head; d.append(b); } d.append(fig); return d; }));
    $('#talk').classList.remove('on');
    box.classList.remove('on'); void box.offsetWidth; box.classList.add('on');
    this.e.sound.tone(392, .5, .05, 'sine');
    try { await this.waitTap(0); } finally { box.classList.remove('on'); }
  }
  waitTap(auto) {
    let left = auto;
    return this.job((dt, end) => {
      if (!this.next) this.next = () => { this.next = null; end(); };
      if (auto && !this.typing && (left -= dt) <= 0) { this.next = null; end(); }
    }).finally(() => { this.next = null; });
  }
  /** 章の区切り。まん中に大きく出す */
  async chapter(title, sub = '', hold = 1.6) {
    const box = $('#chapter'); box.querySelector('h2').textContent = title; box.querySelector('p').textContent = sub; box.classList.add('on');
    this.e.sound.tone(147, 1.4, .1, 'sine'); this.e.sound.tone(294, 1.0, .05, 'triangle', .08);
    await this.waitTap(hold); this.chapterOff(); await this.wait(.15);
  }
  chapterOff() { $('#chapter').classList.remove('on'); }
  /** 人の紹介の札 */
  card({ name, role, line, tag }) {
    const c = $('#namecard');
    c.querySelector('h3').textContent = name; c.querySelector('.role').textContent = role; c.querySelector('.line').textContent = line || '';
    c.querySelector('.tag').textContent = tag || ''; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on');
    this.e.sound.burst?.(1800, .18, .12, 'bandpass'); this.e.sound.tone(523, .25, .05, 'triangle', .04);
  }
  hideCard() { $('#namecard').classList.remove('on'); }
  blipPitch(who) { let h = 0; for (const ch of who) h = (h * 31 + ch.charCodeAt(0)) % 97; return who ? 260 + h * 4 : 0; }
  /** 話す人の名前と、誰に対して言っているか */
  speaker(who, to) {
    const box = $('#talk-who'); box.textContent = who;
    if (who && to) { const s = document.createElement('span'); s.className = 'to'; s.textContent = to === 'ひとりごと' ? '（ひとりごと）' : `（${to}に対して）`; box.append(s); }
  }
  /** 会話の板に一言。押すまで待つ。場面の中でなくても使える */
  line(who, text, to = '') {
    const box = $('#talk'); box.classList.add('on');
    this.speaker(who, to); $('#talk-next').style.display = '';
    box.classList.toggle('narration', !who);
    this.type($('#talk-text'), text, { speed: 36, pitch: this.blipPitch(who) });
    if (this.skipped) return Promise.reject(SKIP);
    if (this.cinema) return this.waitTap(0);
    return new Promise((res) => { this.next = () => { this.next = null; res(); }; });
  }

  // ---- カメラ ----
  cut(pos, look) {
    const f = this.e.cam.fixed = { pos: V3(pos), look: V3(look) };
    this.e.camera.position.copy(f.pos); this.e.camera.lookAt(f.look);
    return f;
  }
  /** from=[位置,見る先] から to へ、ゆっくり動かす。待たずに流してよい */
  pan(from, to, s) {
    const f = this.cut(from[0], from[1]), p0 = V3(from[0]), l0 = V3(from[1]), p1 = V3(to[0]), l1 = V3(to[1]);
    return this.tween(s, (k) => { if (this.e.cam.fixed !== f) return; f.pos.lerpVectors(p0, p1, k); f.look.lerpVectors(l0, l1, k); this.e.camera.position.copy(f.pos); }).catch(() => {});
  }
  /** 話す人の寄り。聞く人の肩ごしに、顔が画面の上寄りに来るように撮る */
  close(a, other, { dist = 2.1, turn = .6 } = {}) {
    const tall = innerWidth < innerHeight;
    let dx = other ? other.pos.x - a.pos.x : Math.sin(a.yaw), dz = other ? other.pos.z - a.pos.z : Math.cos(a.yaw);
    const low = String(a.anim).startsWith('sit') ? .34 : 0;   // 座っている人は、低い位置から
    const base = Math.atan2(dx, dz), d = tall ? dist * 1.12 : dist, look = new THREE.Vector3(a.pos.x, 1.12 - low, a.pos.z);
    let pos = null;
    for (const off of [turn, -turn, turn * 1.8, -turn * 1.8, 0, Math.PI]) {
      const p = new THREE.Vector3(a.pos.x + Math.sin(base + off) * d, 1.72 - low, a.pos.z + Math.cos(base + off) * d);
      const q = p.clone(); this.e.collide(q, .25);
      if (q.distanceTo(p) < .05 && this.e.rayHit(p.x, p.z, a.pos.x, a.pos.z, 1.2, .1) >= 1) { pos = p; break; }
    }
    pos ||= new THREE.Vector3(a.pos.x + Math.sin(base) * d, 1.9, a.pos.z + Math.cos(base) * d);
    return this.cut(pos, look);
  }

  // ---- 人の出入り ----
  /** 歩いて(走って)そこまで行く。とばした時は、着いた所に置く */
  walk(a, x, z, { speed = 1.35, anim = 'walk', yaw = null } = {}) {
    const land = () => { a.path = null; a.pos.set(x, 0, z); if (yaw !== null) a.yaw = yaw; a.play('idle'); };
    if (this.skipped) { land(); return Promise.reject(SKIP); }
    const r = this.e.route([[a.pos.x, a.pos.z], [x, z]]).slice(1, -1);
    a.follow([...r, [x, z]], speed, { anim });
    let left = 9;
    return this.job((dt, end) => { if (!a.path || (left -= a.freeMove ? dt : dt * this.worldScale) <= 0) { land(); end(); } }).catch((err) => { land(); throw err; });
  }
  turn(a, to) { a.face(to.pos || to, 9); }
  /** 主な一人だけ動かし、ほかは立ち止まらせる */
  speak(a, others) {
    for (const o of others) if (o !== a && o.anim === 'talk') o.play('idle');
    if (a && !a.path) { if (a.anim === 'sit') a.play('sittalk'); else if (a.anim !== 'sittalk') a.play('talk'); }
  }

  // ---- 時が変わる ----
  warp(k) { this.pass.uniforms.k.value = k; this.streak = k; this.passState(); }
  warpOff() { const u = this.pass.uniforms; u.sa.value = u.inv.value = u.flash.value = 0; this.warp(0); }
  /** 画面の波と光。hit=1 で、始めの一瞬だけ色が反転する */
  async shock(point, { s = .9, amp = .05, hit = 1 } = {}) {
    const u = this.pass.uniforms, p = point.clone().project(this.e.camera);
    u.sc.value.set(p.x * .5 + .5, p.y * .5 + .5);
    const off = () => { u.sa.value = u.sr.value = u.inv.value = u.flash.value = 0; this.passState(); };
    try {
      await this.tween(s, (_, k) => {
        const t = k * s;
        u.sr.value = k * 1.5; u.sa.value = amp * (1 - k);
        u.inv.value = hit && t < .09 ? 1 : 0; u.flash.value = hit && t >= .09 ? Math.max(0, 1 - (t - .09) / .25) * .7 : 0;
        this.passState();
      });
    } finally { off(); }
  }
  /** 効果の用意。初めて使う瞬間に画面が引っかからないよう、暗転中に一度描いておく */
  warm() { this.pass.uniforms.sa.value = .002; this.passState(); this.e.render(0); this.pass.uniforms.sa.value = 0; this.passState(); }
  passState() {
    const u = this.pass.uniforms, on = u.k.value > .001 || u.gray.value > .001 || u.sa.value > .001 || u.inv.value > 0 || u.flash.value > .001;
    this.pass.enabled = on;
    // スマホは効果が要る間だけ、重ねがけの描画に切り替える
    if (!this.e.composer && on) {
      if (!this.own) {
        this.own = new EffectComposer(this.e.renderer);
        this.own.addPass(new RenderPass(this.e.scene, this.e.camera)); this.own.addPass(this.pass); this.own.addPass(new OutputPass());
      }
      this.own.setSize(innerWidth, innerHeight); this.e.composer = this.own; this.borrowed = true;
    } else if (this.borrowed && !on) { this.e.composer = null; this.borrowed = false; }
  }
  sweep(up = true) {
    for (let i = 0; i < 7; i++) { const k = up ? i : 6 - i; this.e.sound.tone(220 * Math.pow(2, k / 4), .3, .035, 'sine', i * .15); }
    this.e.sound.burst?.(900, 1.4, .09, 'bandpass');
  }
  /** 渦をまいて時を移る。年の数字が回る。mid で場面を入れ替える */
  async jump(from, to, mid, { label = '', unit = '年', s = 1.25 } = {}) {
    const y = $('#year'), num = y.querySelector('b'), sub = y.querySelector('span');
    let done = false;
    const swap = async () => { if (!done) { done = true; await mid(); } };
    try {
      sub.textContent = label; y.querySelector('i').textContent = unit; num.textContent = from; y.classList.add('on'); this.sweep(from > to ? false : true);
      await this.tween(s, (k) => { this.warp(k); num.textContent = Math.round(from + (to - from) * k * .5); });
      await swap(); this.e.sound.tone(72, 1.2, .25, 'sine');
      await this.tween(s, (k) => { this.warp(1 - k); num.textContent = Math.round(from + (to - from) * (.5 + k * .5)); });
      this.e.sound.tone(880, .9, .09, 'triangle'); await this.wait(.6);
    } catch (err) { await swap(); throw err; }
    finally { y.classList.remove('on'); this.warpOff(); }
  }
  drawStreaks() {
    const c = this.fx.canvas, k = this.streak;
    c.classList.toggle('on', k > .02);
    if (k <= .02) return;
    if (c.width !== innerWidth) c.width = innerWidth;
    if (c.height !== innerHeight) c.height = innerHeight;
    const g = this.fx, W = c.width, H = c.height, R = Math.hypot(W, H) / 2;
    g.clearRect(0, 0, W, H); g.lineCap = 'round';
    for (let i = 0; i < 90; i++) {
      const a = i * 2.39996 + this.time * .25, u = (i * .137 + this.time * (.5 + (i % 7) * .09)) % 1;
      const r0 = R * (.06 + u * u * .95), r1 = r0 + R * .18 * k * u;
      g.strokeStyle = `rgba(${i % 5 ? '190,214,255' : '255,214,140'},${k * u * .85})`; g.lineWidth = 1 + u * 2.6;
      g.beginPath(); g.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0); g.lineTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1); g.stroke();
    }
  }

  // ---- 消える、現れる ----
  burstParts(a, { inward = false, color = 0xcfe0ff, s = 1.7, h = 1.7 } = {}) {
    const n = 420, pos = new Float32Array(n * 3), home = [], vel = [];
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(Math.random()) * .28, q = Math.random() * Math.PI * 2;
      home.push(a.pos.x + Math.cos(q) * r, Math.random() * h, a.pos.z + Math.sin(q) * r);
      vel.push((Math.random() - .5) * 1.1, .25 + Math.random() * 1.1, (Math.random() - .5) * 1.1);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const mat = new THREE.PointsMaterial({ color, size: .045, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    const pts = new THREE.Points(geo, mat); pts.frustumCulled = false; this.e.scene.add(pts);
    this.parts.push({ pts, home, vel, t: 0, s, inward });
    this.stepParts(0);
  }
  stepParts(dt) {
    this.parts = this.parts.filter((p) => {
      p.t = Math.min(1, p.t + dt / p.s);
      const k = p.inward ? 1 - p.t : p.t, arr = p.pts.geometry.attributes.position.array;
      for (let i = 0; i < arr.length; i++) arr[i] = p.home[i] + p.vel[i] * k * k * 1.8;
      p.pts.geometry.attributes.position.needsUpdate = true; p.pts.material.opacity = 1 - (p.inward ? Math.max(0, p.t - .7) / .3 : p.t * p.t);
      if (p.t < 1) return true;
      this.e.scene.remove(p.pts); p.pts.geometry.dispose(); p.pts.material.dispose(); return false;
    });
  }
  async vanish(a) {
    this.e.sound.tone(660, 1.6, .08, 'sine'); this.e.sound.tone(445, 1.8, .07, 'sine', .15);
    if (!this.skipped) this.burstParts(a);
    a.hidden = true; a.root.visible = false;
    await this.wait(1.5);
  }
  async appear(a) {
    this.e.sound.tone(523, .8, .08, 'triangle'); this.e.sound.tone(784, .9, .07, 'triangle', .2);
    a.hidden = true; a.root.visible = false;
    try { this.burstParts(a, { inward: true, s: 1.1 }); await this.wait(1.0); }
    finally { a.hidden = false; }
  }

  // ---- 写真。香港の行き先は6通り。画は blender/photo.py で描いた6枚。p=0 で from、p=1 で to ----
  drawPhoto(p, from = 'night', to = 'village', c = $('#photo canvas')) {
    const g = c.getContext('2d'), W = c.width, H = c.height, a = this.photos[from], b = this.photos[to];
    g.globalAlpha = 1; g.drawImage(a, 0, 0, W, H);
    // 左の列から順に、町が入れ替わる
    let seed = 7; const r = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const n = 64, w = W / n, sw = b.naturalWidth / n;
    for (let i = 0; i < n; i++) {
      const gone = Math.min(1, Math.max(0, (p * 1.5 - (i / n) * .9 - r() * .2) * 2.6));
      if (!gone) continue;
      g.globalAlpha = gone; g.drawImage(b, i * sw, 0, sw, b.naturalHeight, i * w, 0, w, H);
    }
    g.globalAlpha = 1;
    // 変わっている最中は、横にちぎれる
    const tear = Math.sin(Math.PI * p);
    if (tear > .05) for (let i = 0; i < 16; i++) { const y = Math.random() * H, hh = 4 + Math.random() * 28; g.drawImage(c, 0, y, W, hh, (Math.random() - .5) * 120 * tear * (W / 1280), y, W, hh); }
  }
  photo(kind, caption = '') {
    const box = $('#photo');
    if (!kind) { box.classList.remove('on'); return; }
    this.drawPhoto(0, kind, kind); box.querySelector('p').textContent = caption; box.classList.add('on');
  }
  async morphPhoto(caption, s = 2.6, from = 'night', to = 'village') {
    const box = $('#photo'); box.classList.add('on', 'changing'); let last = -1;
    try { await this.tween(s, (k) => { this.drawPhoto(k, from, to); const n = Math.floor(k * 14); if (n !== last) { last = n; this.e.sound.tone(900 - n * 48, .12, .05, 'square'); } }); }
    finally { this.drawPhoto(1, from, to); box.classList.remove('changing'); box.querySelector('p').textContent = caption; }
  }
}
