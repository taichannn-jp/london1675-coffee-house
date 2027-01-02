// 力を使う場面。攻撃、よける、銃を奪う・拾う・撃つ。血は描かない。
// 町の記録は書き換えない。勝った・捕まった・引き下がった、を返すだけで、反映は呼んだ側がする。
import * as THREE from 'three';

const KINDS = {
  soldier: { hp: 3, arm: 'grab', official: true, speed: 2.7 },
  gunner: { hp: 3, arm: 'gun', gun: 'long', official: true, speed: 2.2 },
  official: { hp: 3, arm: 'grab', official: true, speed: 2.6 },
  pistol: { hp: 2, arm: 'gun', gun: 'short', speed: 2.3 },
  fighter: { hp: 3, arm: 'punch', speed: 2.6 },
  civilian: { hp: 2, arm: 'flee', speed: 2.6 },
};
const MAX_HP = 5;
const UP = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), ident = new THREE.Quaternion();
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angle = (x) => Math.atan2(Math.sin(x), Math.cos(x));

// ---- 体の動き。用意された動きにないので、骨を直接向ける ----
function hook(a) {
  if (a.bones) return;
  const bones = (a.bones = {}), saved = (a.saved = []), orig = a.update.bind(a);
  a.root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  a.update = (dt) => {
    for (const [b, q] of saved) b.quaternion.copy(q);
    saved.length = 0;
    orig(dt);
    a.pose?.(a);
  };
}
function unhook(a) {
  if (!a.bones) return;
  for (const [b, q] of a.saved) b.quaternion.copy(q);
  delete a.update; a.bones = a.saved = a.pose = null;
}
function turnBone(a, bone, delta) {
  bone.parent.getWorldQuaternion(q2);
  const local = q2.clone().invert().multiply(delta).multiply(q2);
  a.saved.push([bone, bone.quaternion.clone()]); bone.quaternion.premultiply(local);
}
/** 骨 name を、世界の向き dir へ weight の分だけ向ける */
function point(a, name, child, dir, weight) {
  const b = a.bones[name], c = a.bones[child];
  if (!b || !c || weight <= 0) return;
  a.root.updateMatrixWorld(true);
  b.getWorldPosition(v1); c.getWorldPosition(v2);
  q1.setFromUnitVectors(v2.sub(v1).normalize(), dir.clone().normalize());
  turnBone(a, b, ident.identity().slerp(q1, weight).clone());
}
const dirs = (yaw) => {
  const f = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), r = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
  return { f, r, mix: (df, dr, dy) => f.clone().multiplyScalar(df).addScaledVector(r, dr).addScaledVector(UP, dy) };
};
const arm = (a, side, up, low, w) => { point(a, `upperarm_${side}`, `lowerarm_${side}`, up, w); point(a, `lowerarm_${side}`, `hand_${side}`, low, w); };
const POSE = {
  punch(a, k) {
    const { r, mix } = dirs(a.yaw), w = Math.sin(Math.PI * k);
    if (a.bones.spine_02) { a.root.updateMatrixWorld(true); turnBone(a, a.bones.spine_02, new THREE.Quaternion().setFromAxisAngle(UP, .4 * w)); }
    arm(a, 'r', mix(1, -.1, -.05), mix(1, -.1, .05), w);
    arm(a, 'l', mix(.4, -.2, -.8), mix(.4, .3, .9), w * .8);
    return r;
  },
  aim(a, w, long) {
    const { mix } = dirs(a.yaw);
    arm(a, 'r', mix(1, .1, long ? -.35 : -.05), mix(1, -.15, .02), w);
    arm(a, 'l', mix(1, .55, long ? -.2 : -.45), mix(1, .5, 0), long ? w : w * .5);
  },
  grab(a, w) {
    const { mix } = dirs(a.yaw);
    arm(a, 'r', mix(1, .2, -.2), mix(1, -.2, 0), w); arm(a, 'l', mix(1, -.2, -.2), mix(1, .2, 0), w);
  },
  flinch(a, k) {
    const { r } = dirs(a.yaw), w = Math.sin(Math.PI * k);
    if (!a.bones.spine_01) return;
    a.root.updateMatrixWorld(true); turnBone(a, a.bones.spine_01, new THREE.Quaternion().setFromAxisAngle(r, .45 * w));
  },
};

function gunMesh(long) {
  const g = new THREE.Group(), iron = new THREE.MeshStandardMaterial({ color: 0x2b2b30, roughness: .35, metalness: .8 }), wood = new THREE.MeshStandardMaterial({ color: 0x5a3418, roughness: .7 });
  const len = long ? .95 : .26;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(.018, .022, len, 8), iron); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, .045, len / 2);
  const stock = new THREE.Mesh(new THREE.BoxGeometry(.04, .055, long ? .6 : .14), wood); stock.position.set(0, .01, long ? .08 : .02);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(.035, .13, .05), wood); grip.position.set(0, -.04, long ? -.2 : -.03); grip.rotation.x = .4;
  g.add(barrel, stock, grip); g.userData.len = len;
  return g;
}

export class Action {
  constructor({ engine, game }) {
    this.engine = engine; this.game = game; this.active = false;
    const el = (this.el = document.createElement('div')); el.id = 'act';
    el.innerHTML = `<div id="act-top"><div id="act-goal"></div><div id="act-hp"></div><div id="act-msg"></div></div>
<button id="act-quit">やめて引き下がる</button>
<div id="act-btns"><button id="act-shot"><b>撃つ</b><small>L</small></button><button id="act-take"><b>拾う</b><small>E</small></button><button id="act-dodge"><b>よける</b><small>K</small></button><button id="act-hit"><b>攻撃</b><small>J</small></button></div>
<div id="act-over"><div><p></p><button id="act-retry">もう一度</button><button id="act-back">引き下がる</button></div></div>
<div id="act-hurt"></div>`;
    document.body.append(el);
    const press = (id, fn) => this.$(id).addEventListener('pointerdown', (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(); });
    press('#act-hit', () => this.punch()); press('#act-dodge', () => this.dodge()); press('#act-take', () => this.take()); press('#act-shot', () => this.shoot());
    this.$('#act-quit').onclick = () => this.finish(this.quitAs);
    this.$('#act-retry').onclick = () => this.reset();
    this.$('#act-back').onclick = () => this.finish(this.quitAs);
  }
  $(s) { return this.el.querySelector(s); }
  key(k) {
    if (!this.active || this.phase === 'over') return false;
    if (k === 'j' || k === ' ' || k === 'enter') this.punch(); else if (k === 'k') this.dodge(); else if (k === 'e') this.take(); else if (k === 'l' || k === 'f') this.shoot(); else return false;
    return true;
  }

  /** foes: [{actor, kind, name, temp}]。temp はこの戦いのためだけに現れた人。reinforce() は応援の役人を返す */
  run({ foes, goal, reinforce = null, escape = 0, quitAs = 'quit', quitLabel = 'やめて引き下がる' }) {
    const e = this.engine, pl = this.game.player;
    this.pl = pl; this.goal = goal; this.reinforce = reinforce; this.escape = escape; this.quitAs = quitAs;
    this.$('#act-quit').textContent = quitLabel; this.$('#act-back').textContent = quitAs === 'quit' ? '引き下がる' : quitLabel;
    this.start = foes.map((f) => ({ ...f, x: f.actor.pos.x, z: f.actor.pos.z, yaw: f.actor.yaw }));
    this.home = { x: pl.pos.x, z: pl.pos.z, yaw: pl.yaw };
    this.saved = { dist: e.cam.dist, pitch: e.cam.pitch, busy: this.game.busy, things: this.game.things, markers: this.game.markers };
    this.game.things = []; this.game.markers = []; e.cam.fixed = null; e.cam.dist = innerWidth < innerHeight ? 4.6 : 4; e.cam.pitch = .42;
    const c = foes[0].actor.pos; e.cam.yaw = Math.atan2(-(c.x - pl.pos.x), -(c.z - pl.pos.z));
    pl.stop(); hook(pl);
    this.added = []; this.objects = []; this.foes = [];
    this.active = true; this.game.busy = false;
    document.body.classList.add('acting'); this.el.classList.add('on');
    this.tick = (dt) => this.update(Math.min(.05, dt));
    this.game.tickers.add(this.tick);
    this.reset();
    return new Promise((res) => (this.done = res));
  }

  reset() {
    const pl = this.pl;
    for (const f of this.foes) this.release(f);
    for (const o of this.objects) this.engine.scene.remove(o);
    for (const a of this.added) this.engine.remove(a);
    this.objects = []; this.added = []; this.drops = [];
    pl.pos.set(this.home.x, 0, this.home.z); pl.yaw = this.home.yaw; this.stand(pl);
    this.foes = this.start.map((s) => this.foe(s));
    this.engine.cam.pitch = .42;
    this.hp = MAX_HP; this.grabbed = 0; this.gun = null; this.reload = 0; this.phase = 'fight'; this.clock = 0;
    this.cool = 0; this.anim = null; this.endDash(); this.game.busy = false; this.anyDown = false; this.called = false;
    this.$('#act-over').classList.remove('on'); this.say('');
    this.$('#act-goal').textContent = this.goal; this.draw();
  }
  foe(s) {
    const k = KINDS[s.kind] || KINDS.civilian, a = s.actor;
    hook(a); this.stand(a); a.stop(); a.paused = false;
    a.pos.set(s.x, 0, s.z); a.yaw = s.yaw;
    const f = { ...s, ...k, hp: k.hp, state: 'idle', t: .6 + Math.random() * .6, down: false };
    a.pose = () => this.poseFoe(f);
    if (k.arm === 'gun') { f.mesh = gunMesh(k.gun === 'long'); this.engine.scene.add(f.mesh); this.objects.push(f.mesh); }
    a.foe = true; f.pin = this.pin(); this.objects.push(f.pin);
    return f;
  }
  release(f) { unhook(f.actor); f.actor.foe = false; }
  /** 敵の頭の上の赤い印。味方や見ている人と見分ける */
  pin() {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.fillStyle = '#e0442c'; g.strokeStyle = '#2a0c06'; g.lineWidth = 6; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(10, 14); g.lineTo(54, 14); g.lineTo(32, 52); g.closePath(); g.stroke(); g.fill();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, sizeAttenuation: false, fog: false, toneMapped: false }));
    s.scale.setScalar(.035); s.renderOrder = 11; this.engine.scene.add(s); return s;
  }
  stand(a) {
    a.root.rotation.order = 'YXZ'; a.root.rotation.x = 0; a.pos.y = 0; a.down = false;
    if (a.current) a.current.paused = false;
    a.current = null; a.mixer.stopAllAction(); a.play('idle');
  }

  // ---- 毎フレーム ----
  update(dt) {
    if (!this.active) return;
    const pl = this.pl, e = this.engine;
    for (const f of this.foes) if (f.down && f.fall < 1) this.falling(f, dt);
    this.holdGuns();
    for (const f of this.foes) { f.pin.visible = !f.down; f.pin.position.set(f.actor.pos.x, 2.5, f.actor.pos.z); }
    if (this.phase === 'over') { if (this.downed < 1) { this.downed += dt * 1.8; pl.root.rotation.x = -Math.min(1, this.downed) * Math.PI / 2; pl.pos.y = Math.min(1, this.downed) * .14; } return; }
    this.clock += dt; this.cool = Math.max(0, this.cool - dt); this.reload = Math.max(0, this.reload - dt);
    if (this.anim && (this.anim.t += dt / this.anim.dur) >= 1) this.anim = null;
    pl.pose = (a) => {
      if (this.anim?.kind === 'punch') POSE.punch(a, this.anim.t);
      else if (this.anim?.kind === 'flinch') POSE.flinch(a, this.anim.t);
      else if (this.gun) POSE.aim(a, this.anim?.kind === 'shot' ? 1 : .8, this.gun === 'long');
    };
    if (this.dash) {
      this.dash.t += dt; pl.pos.x += this.dash.x * 8 * dt; pl.pos.z += this.dash.z * 8 * dt; e.collide(pl.pos, .28);
      if (this.dash.t > .28) this.endDash();
    }
    for (const f of this.foes) if (!f.down) this.think(f, dt);
    this.separate();
    this.watchGoal();
    this.watchCamera(dt);
    this.draw();
  }

  think(f, dt) {
    const a = f.actor, pl = this.pl, e = this.engine, d = flat(a.pos, pl.pos), want = Math.atan2(pl.pos.x - a.pos.x, pl.pos.z - a.pos.z);
    f.t -= dt;
    if (f.hit) { f.hit += dt / .3; if (f.hit >= 1) f.hit = 0; }
    const turn = (to, rate = 8) => (a.yaw += angle(to - a.yaw) * Math.min(1, dt * rate));
    const go = (yaw, speed) => {
      const x = a.pos.x, z = a.pos.z;
      a.pos.x += Math.sin(yaw) * speed * dt; a.pos.z += Math.cos(yaw) * speed * dt; e.collide(a.pos, .3);
      a.play(speed > 2 ? 'run' : 'walk'); if (a.current) a.current.timeScale = speed / (speed > 2 ? 3.4 : 1.35);
      return Math.hypot(a.pos.x - x, a.pos.z - z) / (speed * dt || 1);
    };
    if (f.state === 'stun') { a.play('idle'); if (f.t <= 0) f.state = 'idle'; return; }
    if (f.arm === 'flee') {
      const far = Math.hypot(a.pos.x - this.home.x, a.pos.z - this.home.z);
      if (d < 4.5 && far < 9) { const away = want + Math.PI + Math.sin(this.clock * 1.7 + a.pos.x) * .5; turn(away); if (go(away, d < 2 ? f.speed * .7 : f.speed) < .3 && d < 1.3 && f.t <= 0) this.shove(f); }
      else { turn(want); a.play('idle'); if (d < 1.2 && f.t <= 0) this.shove(f); }
      return;
    }
    if (f.arm === 'gun') {
      if (f.state === 'aim') {
        f.aim += dt; a.play('idle');
        const lock = f.gun === 'long' ? 1.5 : 1.15;
        if (f.aim < lock - .4) { turn(want); f.lock = a.yaw; }
        this.sight(f, Math.min(1, f.aim / lock));
        if (f.aim >= lock) this.enemyShot(f);
        return;
      }
      turn(want);
      if (d > 11) { go(want, f.speed); return; }
      if (d < 2.4 && f.t > 0) { if (d < 1.4) { if (f.t <= .4) this.shove(f); a.play('idle'); } else go(want + Math.PI, 1.2); return; }
      if (f.t <= 0 && e.rayHit(a.pos.x, a.pos.z, pl.pos.x, pl.pos.z) >= 1) { f.state = 'aim'; f.aim = 0; this.blip(1500, .08); }
      else if (e.rayHit(a.pos.x, a.pos.z, pl.pos.x, pl.pos.z) < 1) go(want, f.speed);
      else a.play('idle');
      return;
    }
    // 素手の相手と、捕まえに来る役人
    if (f.state === 'windup') {
      f.wind += dt; turn(want, 4); a.play('idle');
      this.ring(f, Math.min(1, f.wind / (f.arm === 'grab' ? .85 : .65)));
      if (f.wind >= (f.arm === 'grab' ? .85 : .65)) { this.ring(f, 0); f.state = 'strike'; f.swing = 0; }
      return;
    }
    if (f.state === 'strike') {
      const before = f.swing; f.swing += dt / .35;
      if (before < .5 && f.swing >= .5 && flat(a.pos, pl.pos) < 1.5 && !this.dash) (f.arm === 'grab' ? this.caught(f) : this.hurt(1, `${f.name}に殴られた`));
      if (f.swing >= 1) { f.state = 'idle'; f.t = 1 + Math.random() * .7; }
      return;
    }
    turn(want);
    if (d > 1.15) go(want, f.speed * (d > 6 ? 1.15 : 1));
    else { a.play('idle'); if (f.t <= 0) { f.state = 'windup'; f.wind = 0; } }
  }
  poseFoe(f) {
    const a = f.actor;
    if (f.down) return;
    if (f.hit) return POSE.flinch(a, f.hit);
    if (f.arm === 'gun') POSE.aim(a, f.state === 'aim' ? Math.min(1, f.aim * 3) : .35, f.gun === 'long');
    else if (f.state === 'windup') POSE.grab(a, Math.min(1, f.wind * 2) * (f.arm === 'grab' ? 1 : .5));
    else if (f.state === 'strike') (f.arm === 'grab' ? POSE.grab(a, Math.sin(Math.PI * f.swing)) : POSE.punch(a, f.swing));
  }
  separate() {
    const list = this.foes.filter((f) => !f.down);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i].actor.pos, b = list[j].actor.pos, d = flat(a, b);
      if (d > .7 || d < .001) continue;
      const k = (.7 - d) / 2 / d, x = (a.x - b.x) * k, z = (a.z - b.z) * k; a.x += x; a.z += z; b.x -= x; b.z -= z;
    }
  }
  watchGoal() {
    const left = this.foes.filter((f) => !f.down && !f.temp2);
    if (this.phase === 'fight' && !left.length) {
      this.phase = 'flee'; this.escapeAt = this.clock + 1.2; this.from = { x: this.pl.pos.x, z: this.pl.pos.z };
      this.say('');
    }
    // 追われている時は、離れきれば勝ち
    if (this.escape && this.phase === 'fight' && this.clock > 1 && left.every((f) => flat(f.actor.pos, this.pl.pos) > this.escape)) return this.finish('won');
    if (this.phase !== 'flee') return;
    if (!this.called && this.clock >= this.escapeAt) {
      this.called = true;
      const more = this.reinforce?.() || [];
      if (!more.length) return this.finish('won');
      for (const m of more) { this.added.push(m.actor); this.foes.push({ ...this.foe({ ...m, x: m.actor.pos.x, z: m.actor.pos.z, yaw: m.actor.yaw }), temp2: true }); }
      for (const f of this.foes) if (f.temp2) f.actor.pose = () => this.poseFoe(f);
      this.$('#act-goal').textContent = `役人が来た。${document.body.classList.contains('touch') ? '左の丸を端まで倒して' : 'Shiftを押しながら'}走って逃げる`;
    }
    if (!this.called) return;
    if (flat(this.pl.pos, this.from) > 13 || !this.foes.some((f) => f.temp2 && !f.down)) this.finish('won');
  }
  watchCamera(dt) {
    const near = this.nearest(this.phase === 'fight' ? 9 : 0);
    if (!near) return;
    const p = near.actor.pos, cam = this.engine.cam, want = Math.atan2(-(p.x - this.pl.pos.x), -(p.z - this.pl.pos.z)), d = angle(want - cam.yaw);
    if (Math.abs(d) > .9) cam.yaw += d * Math.min(1, dt * 1.6);
  }
  nearest(max = 99, cone = Math.PI) {
    let best = null, score = max;
    for (const f of this.foes) {
      if (f.down) continue;
      const d = flat(f.actor.pos, this.pl.pos), off = Math.abs(angle(Math.atan2(f.actor.pos.x - this.pl.pos.x, f.actor.pos.z - this.pl.pos.z) - this.pl.yaw));
      if (off <= cone && d < score) { best = f; score = d; }
    }
    return best;
  }

  // ---- 自分の動き ----
  punch() {
    if (!this.active || this.phase === 'over' || this.cool > 0 || this.dash) return;
    const pl = this.pl, f = this.nearest(2.6);
    this.cool = .48; this.anim = { kind: 'punch', t: 0, dur: .36 }; this.engine.sound.burst(500, .09, .25);
    if (!f) return;
    pl.yaw = Math.atan2(f.actor.pos.x - pl.pos.x, f.actor.pos.z - pl.pos.z);
    const d = flat(f.actor.pos, pl.pos);
    if (d > 1.9) return;
    setTimeout(() => {
      if (!this.active || f.down || this.phase === 'over') return;
      f.hp -= 1; f.hit = .01; this.engine.sound.burst(260, .12, .7); this.engine.shake = .35;
      const k = .45 / (flat(f.actor.pos, pl.pos) || 1); f.actor.pos.x += (f.actor.pos.x - pl.pos.x) * k; f.actor.pos.z += (f.actor.pos.z - pl.pos.z) * k; this.engine.collide(f.actor.pos, .3);
      if (f.state === 'aim') { this.hideSight(f); f.state = 'stun'; f.t = .7; } else if (f.state === 'windup') { this.ring(f, 0); f.state = 'stun'; f.t = .5; } else f.t = Math.max(f.t, .5);
      if (f.hp <= 0) this.knock(f);
    }, 150);
  }
  dodge() {
    if (!this.active || this.phase === 'over' || this.dash || this.dodgeAt > this.clock) return;
    const e = this.engine, pl = this.pl;
    let ix = e.stick.x, iy = e.stick.y;
    if (e.keys.has('w') || e.keys.has('arrowup')) iy -= 1; if (e.keys.has('s') || e.keys.has('arrowdown')) iy += 1;
    if (e.keys.has('a') || e.keys.has('arrowleft')) ix -= 1; if (e.keys.has('d') || e.keys.has('arrowright')) ix += 1;
    let x, z;
    if (Math.hypot(ix, iy) > .2) { const n = Math.hypot(ix, iy), s = Math.sin(e.cam.yaw), c = Math.cos(e.cam.yaw); x = (ix * c + iy * s) / n; z = (-ix * s + iy * c) / n; }
    else { x = Math.cos(pl.yaw); z = -Math.sin(pl.yaw); } // 向きを決めていなければ、横へ跳ぶ
    this.dash = { x, z, t: 0 }; this.dodgeAt = this.clock + .6; e.sound.burst(900, .15, .2);
    // 町の更新が同じ姿勢を選ぶように、身をかがめた状態にしておく
    this.game.holding = true; pl.crouched = true;
  }
  endDash() { this.dash = null; this.game.holding = false; this.pl.crouched = false; }
  /** 落ちている銃を拾うか、構えている相手から奪う */
  takeable() {
    if (this.gun) return null;
    const pl = this.pl;
    const drop = this.drops.find((d) => flat(d.mesh.position, pl.pos) < 1.5);
    if (drop) return { drop };
    const foe = this.foes.find((f) => !f.down && f.arm === 'gun' && flat(f.actor.pos, pl.pos) < 1.9);
    return foe ? { foe } : null;
  }
  take() {
    if (!this.active || this.phase === 'over') return;
    const t = this.takeable();
    if (!t) return;
    let mesh, long;
    if (t.drop) { this.drops.splice(this.drops.indexOf(t.drop), 1); mesh = t.drop.mesh; long = t.drop.long; this.engine.scene.remove(t.drop.mark); this.say('銃を拾った'); }
    else {
      const f = t.foe; this.hideSight(f); mesh = f.mesh; long = f.gun === 'long'; f.mesh = null;
      f.arm = f.official ? 'grab' : 'punch'; f.state = 'stun'; f.t = 1.4; this.say(`${f.name}の銃を奪った`);
    }
    this.gun = long ? 'long' : 'short'; this.gunMesh = mesh; this.reload = .5; this.engine.sound.burst(1200, .1, .4, 'highpass');
  }
  shoot() {
    if (!this.active || this.phase === 'over' || !this.gun) return;
    if (this.reload > 0) { this.say('火打ち石の銃は、次の弾を込めるのに時間がかかる'); return; }
    const pl = this.pl, f = this.nearest(16, 1.2) || this.nearest(16);
    if (!f) return;
    pl.yaw = Math.atan2(f.actor.pos.x - pl.pos.x, f.actor.pos.z - pl.pos.z);
    this.reload = 4.5; this.anim = { kind: 'shot', t: 0, dur: .4 };
    const clear = this.engine.rayHit(pl.pos.x, pl.pos.z, f.actor.pos.x, f.actor.pos.z) >= 1;
    this.bang(this.gunMesh);
    if (clear) this.knock(f); else this.say('弾は壁に当たった');
  }
  enemyShot(f) {
    const a = f.actor, pl = this.pl;
    this.hideSight(f); this.bang(f.mesh);
    const dx = pl.pos.x - a.pos.x, dz = pl.pos.z - a.pos.z, along = dx * Math.sin(f.lock) + dz * Math.cos(f.lock), off = Math.abs(dx * Math.cos(f.lock) - dz * Math.sin(f.lock));
    if (along > 0 && along < 16 && off < .55 && !this.dash && this.engine.rayHit(a.pos.x, a.pos.z, pl.pos.x, pl.pos.z) >= 1) this.hurt(2, `${f.name}に撃たれた`);
    else this.say('弾は外れた');
    f.state = 'idle'; f.t = f.gun === 'long' ? 5 : 3.8;
  }
  shove(f) {
    const pl = this.pl, k = .5 / (flat(f.actor.pos, pl.pos) || 1);
    pl.pos.x += (pl.pos.x - f.actor.pos.x) * k; pl.pos.z += (pl.pos.z - f.actor.pos.z) * k; this.engine.collide(pl.pos, .28);
    f.t = 2.2; this.engine.sound.burst(300, .1, .4); this.say(f.arm === 'gun' ? `${f.name}に突き飛ばされた` : `${f.name}が必死に突き返した`);
  }
  hurt(n, why) {
    this.hp = Math.max(0, this.hp - n); this.anim = { kind: 'flinch', t: 0, dur: .35 }; this.engine.shake = .8; this.engine.sound.burst(200, .2, .8);
    const h = this.$('#act-hurt'); h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
    this.say(why);
    if (this.hp <= 0) this.lost(why);
  }
  caught(f) {
    this.grabbed++;
    if (this.grabbed >= 2 || this.hp <= 2) return this.finish('arrested');
    this.hp -= 1; this.anim = { kind: 'flinch', t: 0, dur: .4 }; this.engine.shake = .6;
    f.state = 'stun'; f.t = 1.6; this.say(`${f.name}の手を振りほどいた。次につかまれたら終わりだ`);
  }
  lost(why) {
    this.phase = 'over'; this.downed = 0; this.endDash();
    this.game.busy = true; this.pl.stop(); this.pl.pose = null;
    for (const f of this.foes) { this.ring(f, 0); this.hideSight(f); if (!f.down) f.actor.play('idle'); }
    this.engine.cam.pitch = .75; this.engine.cam.dist = 4.2;
    this.$('#act-over p').textContent = `${why}。倒れた。`;
    this.$('#act-over').classList.add('on');
  }

  knock(f) {
    f.down = f.actor.down = true; f.fall = 0; this.anyDown = true; this.hideSight(f); this.ring(f, 0);
    f.actor.pose = null; f.actor.stop(); f.actor.paused = true;
    f.actor.anim = 'sit-down'; // 倒れた人には、ぶつからない
    this.say(`${f.name}が倒れた`); this.engine.sound.burst(120, .35, .9);
    if (f.mesh) {
      const m = f.mesh; f.mesh = null;
      m.position.set(f.actor.pos.x + .6, .06, f.actor.pos.z + .3); m.rotation.set(0, Math.random() * 6, Math.PI / 2);
      const mark = new THREE.Mesh(new THREE.RingGeometry(.3, .38, 24), new THREE.MeshBasicMaterial({ color: 0xffd86a, transparent: true, opacity: .9, side: THREE.DoubleSide }));
      mark.rotation.x = -Math.PI / 2; mark.position.set(m.position.x, .05, m.position.z); this.engine.scene.add(mark); this.objects.push(mark);
      this.drops.push({ mesh: m, mark, long: f.gun === 'long' });
    }
  }
  falling(f, dt) {
    f.fall = Math.min(1, f.fall + dt / .55);
    const k = f.fall * f.fall;
    f.actor.root.rotation.x = -k * Math.PI / 2; f.actor.pos.y = k * .14;
    if (f.fall >= 1 && f.actor.current) f.actor.current.paused = true;
  }

  // ---- 見える合図 ----
  holdGuns() {
    const hold = (a, mesh) => {
      const h = a.bones?.hand_r; if (!h || !mesh) return;
      h.getWorldPosition(mesh.position);
      mesh.rotation.set(0, a.yaw, 0);
    };
    for (const f of this.foes) if (!f.down) hold(f.actor, f.mesh);
    if (this.gun) hold(this.pl, this.gunMesh);
  }
  ring(f, k) {
    if (!f.mark) {
      if (!k) return;
      f.mark = new THREE.Mesh(new THREE.RingGeometry(.55, .7, 32), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
      f.mark.rotation.x = -Math.PI / 2; this.engine.scene.add(f.mark); this.objects.push(f.mark);
    }
    f.mark.visible = k > 0; f.mark.position.set(f.actor.pos.x, .06, f.actor.pos.z); f.mark.scale.setScalar(1.6 - .6 * k); f.mark.material.opacity = .25 + .7 * k;
  }
  /** 撃つ前に、ねらいの線を出す。線の外へ動けば当たらない */
  sight(f, k) {
    if (!f.line) {
      f.line = new THREE.Mesh(new THREE.BoxGeometry(.05, .02, 1), new THREE.MeshBasicMaterial({ color: 0xff3a2a, transparent: true, depthWrite: false }));
      this.engine.scene.add(f.line); this.objects.push(f.line);
    }
    const a = f.actor.pos, len = Math.min(16, flat(a, this.pl.pos) + 2);
    f.line.visible = true; f.line.scale.z = len; f.line.material.opacity = .25 + .65 * k;
    f.line.position.set(a.x + Math.sin(f.lock) * len / 2, .09, a.z + Math.cos(f.lock) * len / 2); f.line.rotation.y = f.lock;
  }
  hideSight(f) { if (f.line) f.line.visible = false; }
  bang(mesh) {
    const s = this.engine.sound; s.burst(2600, .18, .9, 'highpass'); s.burst(170, .5, .9);
    if (!mesh) return;
    const flash = new THREE.Mesh(new THREE.SphereGeometry(.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: .95 }));
    flash.position.set(0, .045, mesh.userData.len + .08); mesh.add(flash);
    setTimeout(() => mesh.remove(flash), 110);
    this.engine.shake = Math.max(this.engine.shake || 0, .5);
  }
  blip(f, v) { this.engine.sound.tone(f, .12, v, 'square'); }
  say(text) {
    this.$('#act-msg').textContent = text; clearTimeout(this.sayT);
    if (text) this.sayT = setTimeout(() => (this.$('#act-msg').textContent = ''), 2600);
  }
  draw() {
    this.$('#act-hp').textContent = `体力 ${'●'.repeat(this.hp)}${'○'.repeat(MAX_HP - this.hp)}`;
    const t = this.takeable(), take = this.$('#act-take'), shot = this.$('#act-shot');
    take.classList.toggle('off', !t); take.querySelector('b').textContent = t?.foe ? '奪う' : '拾う';
    shot.classList.toggle('off', !this.gun || this.reload > 0); shot.querySelector('b').textContent = this.gun && this.reload > 0 ? `装填${Math.ceil(this.reload)}` : '撃つ';
    this.$('#act-quit').hidden = this.anyDown && this.quitAs === 'quit'; // 倒した人がいる時間は、なかったことにできない
  }

  finish(result) {
    if (!this.active) return;
    this.active = false;
    this.game.tickers.delete(this.tick);
    const down = this.foes.filter((f) => f.down), pl = this.pl;
    this.endDash();
    for (const f of this.foes) { this.ring(f, 0); this.hideSight(f); f.actor.foe = false; if (!f.down) { unhook(f.actor); f.actor.stop(); f.actor.pos.set(f.x, 0, f.z); f.actor.yaw = f.yaw; } }
    for (const o of this.objects) this.engine.scene.remove(o);
    pl.pose = null; unhook(pl); this.stand(pl);
    const e = this.engine, s = this.saved;
    e.cam.dist = s.dist; e.cam.pitch = s.pitch; this.game.busy = s.busy; this.game.things = s.things; this.game.markers = s.markers;
    document.body.classList.remove('acting'); this.el.classList.remove('on'); this.$('#act-over').classList.remove('on');
    const foes = this.foes, added = this.added;
    /** 倒れた人のうち、keep に入らない人は起き上がる。応援に来た人は消える */
    const cleanup = (keep = []) => {
      for (const f of foes) {
        if (added.includes(f.actor) || keep.includes(f.actor)) continue;
        unhook(f.actor); this.stand(f.actor); f.actor.paused = false; f.actor.pos.set(f.x, 0, f.z); f.actor.yaw = f.yaw;
      }
      for (const a of added) e.remove(a);
    };
    if (result === 'quit') cleanup();
    this.done({ result, down, cleanup });
  }

  /** 自動で確かめるとき用 */
  state() {
    return this.active ? { phase: this.phase, hp: this.hp, gun: this.gun, pl: [this.pl.pos.x, this.pl.pos.z], foes: this.foes.map((f) => ({ name: f.name, kind: f.kind, x: f.actor.pos.x, z: f.actor.pos.z, hp: f.hp, down: f.down, state: f.state, arm: f.arm, extra: !!f.temp2 })) } : null;
  }
}
