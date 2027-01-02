// 章を進める道具。台本(eras/*.js)は async 関数で、ここの動詞を順に呼ぶだけで1章になる。
import * as THREE from 'three';
import { TOUCH } from './engine.js';

export const V = (x, z) => new THREE.Vector3(x, 0, z);
export const $ = (s) => document.querySelector(s);
export const rand = (a, b) => a + Math.random() * (b - a);
export const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Game {
  constructor(engine) {
    this.e = engine; this.facts = new Map(); this.tickers = new Set(); this.things = [];
    this.busy = true; this.holding = false; this.suspicion = 0; this.peek = false; this.stepT = 0; this.markers = []; this.walkers = [];
    this.label = ''; this.solve = null; this.player = null; this.carrying = false;
    this.walkN = TOUCH ? 10 : 18; this.answer = null;
  }

  // ---- 地図と人 ----
  A(n) { const a = this.e.map.anchors[n]; if (!a) throw new Error('目印がない: ' + n); return V(a[0], a[1]); }
  yaw(n) { return this.e.map.anchors[n][2] || 0; }
  R(n) { return this.e.map.routes[n]; }
  npc(model, at, anim = 'idle') { const p = this.A(at); return this.e.actor(model, p.x, p.z, this.yaw(at), anim); }
  spawn(model, at = 'spawn') {
    const p = this.A(at), yaw = this.yaw(at);
    this.player = this.e.actor(model, p.x, p.z, yaw); this.e.cam.yaw = yaw + Math.PI; this.e.cam.pitch = .14; this.e.cam.fixed = null;
    return this.player;
  }
  crowd(models, count) {
    // 通行人の道も壁を回るように引き直す(町ごとに一度)
    const loops = (this.e.world.loops ||= this.e.map.walk.map((r) => this.e.route([...r, r[0]]))); this.walkers = [];
    for (let i = 0; i < count; i++) {
      const r = loops[i % loops.length], k = i % r.length, from = r[k], to = r[(k + 1) % r.length], t = (i * .37) % 1;
      const w = this.e.actor(models[(i * 3 + 1) % models.length], from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t);
      w.follow([...r.slice(k + 1), ...r.slice(0, k + 1)], rand(.75, 1.25), { loop: true }); this.walkers.push(w);
    }
  }
  chatter(lines, who = '町の人') {
    this.walkers.forEach((w, i) => this.add(w, '通行人に話す', () => this.say([[who, lines[i % lines.length]]], w), { r: 1.6, chat: true }));
  }
  /** 足元に置く小さな手がかり */
  prop(kind, x, z, color = 0xd8cfae) {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color, roughness: .9 });
    const add = (geo, px, py, pz, ry = 0, mat = m) => { const o = new THREE.Mesh(geo, mat); o.position.set(px, py, pz); o.rotation.y = ry; o.castShadow = true; g.add(o); return o; };
    if (kind === 'paper') { add(new THREE.BoxGeometry(.34, .012, .46), 0, .02, 0, .4); for (let i = 0; i < 5; i++) add(new THREE.BoxGeometry(.24, .004, .025), .0, .03, -.14 + i * .07, .4, new THREE.MeshStandardMaterial({ color: 0x2a2018 })); }
    else if (kind === 'bread') { add(new THREE.SphereGeometry(.22, 14, 10), 0, .12, 0).scale.y = .55; add(new THREE.SphereGeometry(.16, 10, 8), .3, .08, .1).scale.y = .5; }
    else if (kind === 'bowl') { add(new THREE.CylinderGeometry(.17, .1, .11, 16), 0, .06, 0); for (let i = 0; i < 7; i++) add(new THREE.TorusGeometry(.07, .006, 4, 10, 4), rand(.15, .4), .012, rand(-.2, .2), rand(0, 6)).rotation.x = Math.PI / 2; }
    else if (kind === 'tablet') { add(new THREE.BoxGeometry(.28, .04, .38), 0, .03, 0, .3, new THREE.MeshStandardMaterial({ color: 0x6b4a2a })); add(new THREE.BoxGeometry(.21, .006, .3), 0, .053, 0, .3, new THREE.MeshStandardMaterial({ color: 0x2b2418 })); }
    else if (kind === 'jar') { add(new THREE.SphereGeometry(.2, 12, 10), 0, .2, 0); add(new THREE.CylinderGeometry(.06, .08, .2, 10), 0, .44, 0); }
    g.position.set(x, 0, z); this.e.scene.add(g); (this.props ||= []).push(g); return g;
  }

  // ---- 画面 ----
  toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(this.toastT); this.toastT = setTimeout(() => t.classList.remove('on'), 3000); }
  objective(title, text) { $('#obj-title').textContent = title; $('#obj-text').textContent = text; }
  clockText(s) { this.label = s; $('#clock').textContent = s; }
  learn(id, title, text) {
    if (this.facts.has(id)) return;
    this.facts.set(id, [title, text]); this.e.sound.good(); $('#note-count').textContent = this.facts.size; this.toast(`手帳に記録：${title}`);
  }
  toggleNote(force) {
    const n = $('#note'), open = force ?? !n.classList.contains('on'); n.classList.toggle('on', open);
    if (open) $('#note-list').innerHTML = [...this.facts.values()].map(([t, d]) => `<li><b>${t}</b><span>${d}</span></li>`).join('') || '<li><span>まだ何も書いていない。</span></li>';
  }
  async say(lines, actor = null) {
    const was = this.busy; this.busy = true;
    const box = $('#talk'); box.classList.add('on');
    let prev, path;
    if (actor) { path = actor.paused; actor.paused = true; actor.face(this.player.pos, 9); prev = actor.anim; if (!String(prev).startsWith('sit')) actor.play('talk'); this.player.face(actor.pos, 9); }
    for (const [who, text] of lines) {
      $('#talk-who').textContent = who; $('#talk-text').textContent = text; $('#talk-next').style.display = '';
      this.e.sound.tone(330, .07, .05, 'triangle');
      await new Promise((r) => { this.advance = r; });
    }
    this.advance = null; box.classList.remove('on');
    if (actor) { actor.paused = path; actor.play(prev || 'idle'); }
    this.busy = was;
  }
  async choose(who, text, options) {
    const was = this.busy; this.busy = true;
    const box = $('#talk'); box.classList.add('on');
    $('#talk-who').textContent = who; $('#talk-text').textContent = text; $('#talk-next').style.display = 'none';
    const list = $('#talk-choices'); list.innerHTML = '';
    const i = await new Promise((res) => {
      options.forEach(([label, note], k) => { const b = document.createElement('button'); b.innerHTML = `<b>${k + 1}. ${label}</b>${note ? `<small>${note}</small>` : ''}`; b.onclick = (ev) => { ev.stopPropagation(); res(k); }; list.appendChild(b); });
      this.pick = (k) => k < options.length && res(k); this.options = options;
    });
    this.pick = null; this.options = null; list.innerHTML = ''; box.classList.remove('on'); this.busy = was;
    return i;
  }
  async fade(mid) { const f = $('#fade'); f.classList.add('on'); await wait(.6); await mid(); await wait(.25); f.classList.remove('on'); }

  // ---- 調べる、話す ----
  add(at, label, run, { r = 2.3, chat = false } = {}) { const t = { at, label, run, r, chat }; this.things.push(t); return t; }
  drop(t) { const i = this.things.indexOf(t); if (i >= 0) this.things.splice(i, 1); }
  nearest() {
    let best = null, bd = 1e9;
    for (const t of this.things) { const p = t.at.pos || t.at, d = dist(p, this.player.pos) + (t.chat ? 1.2 : 0); if (d < t.r + (t.chat ? 1.2 : 0) && d < bd) { best = t; bd = d; } }
    return best;
  }
  async act() {
    if (this.advance) { this.advance(); return; }
    if (this.busy || this.holding) return;
    const t = this.nearest(); if (!t) return;
    this.busy = true; await t.run(); this.busy = false;
  }
  /** いくつかの用事を、好きな順に全部済ませる */
  async tasks(list, { need = list.length } = {}) {
    let left = need;
    await new Promise((done) => {
      const made = list.map((k) => {
        const t = this.add(k.at, k.label, async () => {
          const ok = await k.run(); if (ok === false) return;
          this.drop(t); this.markers = this.markers.filter((m) => m !== t);
          if (ok === 'empty') return; // 空振り: 場所だけ消して数えない
          if (--left <= 0) { for (const o of made) { this.drop(o); this.markers = this.markers.filter((m) => m !== o); } setTimeout(done, 0); }
        }, { r: k.r || 2.4 });
        this.markers.push(t); return t;
      });
      this.busy = false;
    });
    this.busy = true;
  }
  task(at, label, run, r) { return this.tasks([{ at, label, run, r }]); }
  /** ある場所まで歩く */
  async reach(at, r = 2.2) {
    const m = { at }; this.markers = [m]; this.busy = false;
    await new Promise((done) => { const tick = () => { if (!this.busy && dist(at.pos || at, this.player.pos) < r) { this.tickers.delete(tick); done(); } }; this.tickers.add(tick); });
    this.markers = []; this.busy = true;
  }

  // ---- 追う ----
  async chase(actor, route, { speed = 4.1, title = '追いかける' } = {}) {
    this.objective(title, TOUCH ? '丸を端まで倒すと走る。見失わないように。' : 'Shiftで走って追いつく。');
    let stops = 0, since = 0, rest = 0; this.mode = 'chase'; this.busy = false; this.markers = [{ at: actor }];
    const path = this.e.route([...route, route[0]]); // 壁を回る道順。一周して続ける
    actor.pos.set(path[0][0], 0, path[0][1]);
    const run = () => actor.follow(path.slice(1), speed, { anim: 'run', done: run }); run();
    await new Promise((done) => {
      const tick = (dt) => {
        if (rest > 0) { rest -= dt; if (rest <= 0) actor.paused = false; } else if ((since += dt) > 5 && stops < 4) { stops++; since = 0; rest = 1.5; actor.paused = true; actor.play('crouch'); }
        if (dist(actor.pos, this.player.pos) < 1.5) { this.tickers.delete(tick); actor.stop('idle'); actor.paused = false; this.e.sound.good(); done(); }
      };
      this.tickers.add(tick);
    });
    this.markers = []; this.mode = null; this.busy = true;
  }

  // ---- 尾行 ----
  async tail(actor, route, { title = '尾行する', looks = [2, 4], speed = 1.5 } = {}) {
    this.objective(title, `相手が振り返る時は離れるか、しゃがむ(${TOUCH ? '右の「しゃがむ」' : 'Cキー'})か、人のそばに紛れる。`);
    this.toast('近すぎず、見失わず');
    const from = actor.pos.clone(), startYaw = actor.yaw, home = this.player.pos.clone();
    for (;;) {
      this.suspicion = 0; this.mode = 'tail'; this.target = actor; this.busy = false; this.markers = [{ at: actor }];
      const fail = await new Promise((done) => {
        let looking = 0, lost = 0, warned = -1, grace = 5, finished = false;
        const end = (r) => { this.tickers.delete(tick); done(r); };
        actor.follow(route, speed, { done: () => { finished = true; } });
        const tick = (dt) => {
          if (finished) return end(null);
          if (this.busy) return;
          const p = this.player.pos, dx = p.x - actor.pos.x, dz = p.z - actor.pos.z, d = Math.hypot(dx, dz), i = actor.path?.i ?? 0;
          if (looks.includes(i) && warned !== i) { warned = i; looking = 4.2; actor.paused = true; this.toast('相手が足を止めた……振り返るぞ'); }
          this.peek = false;
          if (looking > 0) {
            looking -= dt;
            if (looking < 3.1) {
              const prev = route[i - 1] || [from.x, from.z]; actor.face({ x: prev[0], z: prev[1] }, dt); actor.play('idle');
              const front = (Math.sin(actor.yaw) * dx + Math.cos(actor.yaw) * dz) / (d || 1) > .45;
              const sight = this.e.rayHit(actor.pos.x, actor.pos.z, p.x, p.z, .7, 0) >= 1;
              const crowd = this.walkers.some((w) => w.pos.distanceTo(p) < 1.7);
              if (front && sight && d < (this.player.crouched ? 6 : crowd ? 7.5 : 15)) { this.suspicion += dt * (this.player.crouched ? 30 : 55); this.peek = true; }
            }
            if (looking <= 0) actor.paused = false;
          } else {
            this.suspicion = Math.max(0, this.suspicion - dt * 8); grace -= dt;
            if (d < 2.6 && grace <= 0) this.suspicion += dt * 60;
          }
          lost = d > 25 ? lost + dt : 0;
          if (this.suspicion >= 100) end('気づかれた。今度は距離を取ろう。'); else if (lost > 6) end('見失った。初めからやり直そう。');
        };
        this.tickers.add(tick);
      });
      this.busy = true; this.markers = [];
      if (!fail) break;
      actor.path = null; actor.paused = false; this.e.sound.bad();
      await this.say([['あなた', fail]]);
      await this.fade(async () => { this.player.pos.copy(home); actor.pos.copy(from); actor.yaw = startYaw; actor.play('idle'); this.suspicion = 0; });
    }
    this.suspicion = 0; this.mode = null; this.peek = false; actor.play('talk');
  }

  // ---- 盗み聞き ----
  async listen(watcher, partner, lines, { hide = 'hide', view } = {}) {
    this.objective('密談を聞く', '物陰に回り込み、身をひそめる。');
    watcher.face(partner.pos, 9); partner.face(watcher.pos, 9); watcher.play('talk');
    await this.reach(this.A(hide), 2);
    const h = this.A(hide); this.player.pos.copy(h); this.player.crouched = true; this.player.face(watcher.pos, 9);
    const mid = watcher.pos.clone().add(partner.pos).multiplyScalar(.5);
    this.e.cam.fixed = this.e.peekView(h, mid);
    if (innerHeight < 500) this.e.cam.fixed.look.y = .35; // 低い画面では板の上に相手が見えるように下を向く
    const hud = $('#listen'), bar = $('#listen-bar i'), warn = $('#listen-warn'), btn = $('#listen-btn'), text = $('#listen-text');
    hud.classList.add('on'); this.holding = true;
    let hold = false; const up = () => { hold = false; };
    btn.onpointerdown = (ev) => { ev.preventDefault(); hold = true; }; addEventListener('pointerup', up);
    this.holdKey = (v) => { hold = v; };
    let auto = false; this.solve = () => { auto = true; };
    for (const line of lines) {
      let prog = 0, alarm = 0, next = rand(1.4, 3.2), lookT = 0; text.textContent = '……(声が小さい)';
      await new Promise((res) => {
        const tick = (dt) => {
          next -= dt;
          if (next <= 0 && lookT <= 0) { lookT = 2.3; next = rand(3.5, 5.5); }
          const looking = lookT > 0 && lookT < 1.5; if (auto) hold = !looking;
          if (lookT > 0) { lookT -= dt; warn.textContent = looking ? 'こちらを見ている！ 手を離す' : '肩が動いた……'; watcher.face(looking ? this.player.pos : partner.pos, dt); if (looking && hold) alarm += dt; }
          else { warn.textContent = 'ボタンを押し続けて耳をすます'; watcher.face(partner.pos, dt); }
          if (hold && !looking) prog += dt / 2.3; else if (!hold) prog = Math.max(0, prog - dt * .05);
          bar.style.width = `${Math.min(1, prog) * 100}%`; hud.classList.toggle('danger', lookT > 0);
          if (alarm > .55) { alarm = 0; prog = 0; this.e.sound.bad(); this.toast('物音を立てた。聞き直しだ'); }
          if (prog >= 1) { this.tickers.delete(tick); res(); }
        };
        this.tickers.add(tick);
      });
      text.textContent = `${line[0]}「${line[1]}」`; this.e.sound.good(); await wait(auto ? .3 : 2.8);
    }
    removeEventListener('pointerup', up); this.holdKey = null; this.holding = false; this.solve = null;
    hud.classList.remove('on'); await wait(.4);
    await this.fade(async () => { this.e.cam.fixed = null; this.player.crouched = false; });
  }

  // ---- 手帳の手がかりを繋ぐ ----
  async link(question, pair, { hint, wrong = 'それでは筋が通らない。' } = {}) {
    this.objective('手帳を繋ぐ', question); this.answer = pair;
    for (let miss = 0; ; miss++) {
      const ids = [...this.facts.keys()], opts = ids.map((i) => this.facts.get(i));
      const a = await this.choose('手帳を繋ぐ ― 1つ目', question + (miss > 1 && hint ? `（手がかり：${hint}）` : ''), opts);
      const rest = ids.filter((_, k) => k !== a);
      const b = await this.choose('手帳を繋ぐ ― 2つ目', `「${opts[a][0]}」と繋がるのは？`, rest.map((i) => this.facts.get(i)));
      const got = [ids[a], rest[b]];
      if (pair.every((p) => got.includes(p))) { this.e.sound.good(); $('#fade').classList.add('flash'); await wait(.25); $('#fade').classList.remove('flash'); this.answer = null; return; }
      this.e.sound.bad(); await this.say([['あなた', wrong]]);
    }
  }

  // ---- 情景 ----
  async montage(shots) {
    this.busy = true; const hidden = this.player.hidden; this.player.hidden = true; $('#hud').classList.add('cinema');
    for (const [i, text] of shots.entries()) {
      const p = this.e.map.anchors[`shot${i + 1}`], l = this.e.map.anchors[`look${i + 1}`];
      const from = new THREE.Vector3(...p), look = new THREE.Vector3(...l), side = look.clone().sub(from).cross(new THREE.Vector3(0, 1, 0)).normalize();
      // 通りの高さの絵は、横へ流すと家の中に入るので少しだけ動かす
      const slide = from.y < 8 ? .12 : .5, start = from.y < 8 ? .3 : 2.5;
      this.e.camera.position.copy(from); this.e.cam.fixed = { pos: from.clone().addScaledVector(side, start), look };
      let k = 0; const drift = (dt) => { k += dt; this.e.cam.fixed.pos = from.clone().addScaledVector(side, start + Math.min(k, 8) * slide).addScaledVector(look.clone().sub(from).normalize(), Math.min(k, 8) * slide * .5); };
      this.tickers.add(drift);
      await this.say([['あなた', text]]);
      this.tickers.delete(drift);
    }
    this.e.cam.fixed = null; this.player.hidden = hidden; $('#hud').classList.remove('cinema');
  }
  view(pos, look) { this.e.cam.fixed = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look) } : null; }

  // ---- 時間内に何か所か回る ----
  async rounds(spots, { seconds, title, text, onTime }) {
    this.objective(title, text);
    for (;;) {
      let left = seconds, done = 0; const el = $('#timer'); el.classList.add('on');
      const made = [];
      const ok = await new Promise((res) => {
        const tick = (dt) => { if (!this.busy) left -= dt; el.textContent = `残り ${Math.max(0, Math.ceil(left))} 秒　${done}/${spots.length}`; el.classList.toggle('danger', left < 15); if (left <= 0) finish(false); };
        const finish = (v) => { this.tickers.delete(tick); el.classList.remove('on'); for (const t of made) this.drop(t); this.markers = []; res(v); };
        for (const s of spots) {
          const t = this.add(s.at, s.label, async () => { await s.run(); this.drop(t); this.markers = this.markers.filter((m) => m !== t); if (++done >= spots.length) setTimeout(() => finish(true), 0); }, { r: 2.6 });
          made.push(t); this.markers.push(t);
        }
        this.tickers.add(tick); this.busy = false;
      });
      this.busy = true;
      if (ok) return;
      await this.say([['あなた', onTime]]);
    }
  }

  // ---- 毎フレーム ----
  marker(i) {
    if (!this.sprites) this.sprites = [];
    if (!this.sprites[i]) {
      const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.translate(32, 32); g.rotate(Math.PI / 4);
      g.fillStyle = '#ffd36a'; g.strokeStyle = '#3a2408'; g.lineWidth = 5; g.fillRect(-15, -15, 30, 30); g.strokeRect(-15, -15, 30, 30);
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false, fog: false }));
      s.scale.setScalar(.03); s.renderOrder = 10; this.e.scene.add(s); this.sprites[i] = s;
    }
    return this.sprites[i];
  }
  updateHud() {
    const t = this.busy || this.holding ? null : this.nearest(), pr = $('#prompt');
    pr.classList.toggle('on', !!t); if (t) pr.textContent = TOUCH ? t.label : `E  ${t.label}`;
    let near = Infinity;
    const show = this.busy ? [] : this.markers;
    for (let i = 0; i < Math.max(show.length, this.sprites?.length || 0); i++) {
      const s = this.marker(i), m = show[i]; s.visible = !!m;
      if (m) { const p = m.at.pos || m.at; s.position.set(p.x, m.at.pos ? 2.3 : 2.1, p.z); near = Math.min(near, dist(p, this.player.pos)); }
    }
    $('#obj-dist').textContent = near < Infinity ? `目印まで ${Math.round(near)}m` : '';
    const mt = $('#meter'); mt.classList.toggle('on', this.suspicion > 1); $('#meter i').style.width = `${Math.min(100, this.suspicion)}%`; $('#meter span').textContent = this.peek ? '見られている' : '怪しまれ度';
    $('#btn-crouch').classList.toggle('active', !!this.player.crouched);
  }
  update(dt) {
    const e = this.e, pl = this.player; if (!pl) return;
    let ix = e.stick.x, iy = e.stick.y;
    if (e.keys.has('w') || e.keys.has('arrowup')) iy -= 1; if (e.keys.has('s') || e.keys.has('arrowdown')) iy += 1;
    if (e.keys.has('a') || e.keys.has('arrowleft')) ix -= 1; if (e.keys.has('d') || e.keys.has('arrowright')) ix += 1;
    const mag = Math.min(1, Math.hypot(ix, iy)), free = !this.busy && !this.holding && !$('#note').classList.contains('on');
    if (free && mag > .12) {
      const run = (e.keys.has('shift') || Math.hypot(e.stick.x, e.stick.y) > .92) && !pl.crouched && !this.carrying;
      const speed = pl.crouched ? 1.25 : run ? 4.6 : 2.1, n = Math.hypot(ix, iy), s = Math.sin(e.cam.yaw), c = Math.cos(e.cam.yaw);
      const wx = (ix * c + iy * s) / n, wz = (-ix * s + iy * c) / n;
      pl.pos.x += wx * speed * dt; pl.pos.z += wz * speed * dt; e.collide(pl.pos, .28);
      pl.face({ x: pl.pos.x + wx, z: pl.pos.z + wz }, dt * 1.5);
      pl.play(pl.crouched ? 'sneak' : run ? 'run' : 'walk', .18); pl.current.timeScale = speed / (run ? 3.4 : pl.crouched ? 1 : 1.35);
      this.stepT -= dt * speed; if (this.stepT <= 0) { this.stepT = run ? 1.25 : .72; e.sound.step(e.inside(pl.pos)); }
    } else if (!this.busy || this.holding) pl.play(pl.crouched ? 'crouch' : 'idle', .2);
    else if (pl.anim !== 'talk') pl.play('idle');
    for (const a of e.actors) {
      if (a === pl || a.hidden || a.anim?.startsWith('sit')) continue;
      const dx = pl.pos.x - a.pos.x, dz = pl.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d < .55 && d > .001 && free) { pl.pos.x += dx / d * (.55 - d); pl.pos.z += dz / d * (.55 - d); e.collide(pl.pos, .28); }
    }
    for (const f of [...this.tickers]) f(dt);
    this.updateHud();
  }
}
