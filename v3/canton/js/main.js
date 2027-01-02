// 広州1839の画面と操作。町の規則は sim.js にある。
import * as THREE from 'three';
import { Engine, TOUCH } from '../../eras/js/engine.js';
import { Game, $, wait, V } from '../../eras/js/story.js';
import * as G from './sim.js';
import { Show, oneLines } from './show.js';
import { Globe, PLACE } from './globe.js';
import { Book, portraits } from './book.js';
import { cardOf, byName } from './people.js';
import { pv, prologue, arrival } from './opening.js';
import { meanwhile } from './british.js';
import { storyboard } from './storyboard.js';
import { Action } from './action.js';
import { Soundscape } from './soundscape.js';
import { chain, stepsOf, DEST } from './why.js';

const SAVE = 'canton-save', RUNS = 'canton-runs';
const store = { get: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set: (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* 保存できない環境では続きから遊べないだけ */ } } };
const ENV = ['winter', 'clear', 'night'];
const EXTRA = ['c_hero', 'c_soldier', 'c_town', 'c_town2', 'c_townw', 'stranger'], MODERN = ['m_woman', 'm_man', 'm_elder', 'm_clerk', 'm_patrol'];
const RING = [[0, 0], [1.6, -.3], [-1.6, -.3], [.8, -1.5], [-.9, -1.6], [2.6, -1.2], [-2.6, -1.2], [0, -2.6]];
const ARRIVE = { factory: 1.3, clinic: 1.2, studio: 1.2, humen: 1.2 };
// 出来事を映す構図。目印からのずれで [カメラ x, y, z, 見る先 x, y, z]
const VIEWS = { siege: [3.5, 2.8, 7, 0, -.4, -1], cargo: [3.6, 2.7, -5.6, -.4, -.7, 2], humen: [4.5, 3.4, 7, 0, -.6, -2.5], raid: [2.6, 2.5, 5.4, 0, -.5, -1.5], incident: [2.4, 3.0, -6.4, 0, -.7, 1], letter: [3, 2.7, 6.2, 0, -.2, -2], shore: [-8.2, 3.2, 2.2, 1.4, -.1, -.4] };
// 置き換わった出来事は、同じ場所の構図を使う
Object.assign(VIEWS, { emptyFactory: VIEWS.siege, noOrder: VIEWS.siege, depot: VIEWS.humen, offshore: VIEWS.humen, openSale: VIEWS.siege, bond: VIEWS.incident, smugglers: VIEWS.incident, fleet: VIEWS.incident });

// 力を使う場面の設定。名前のない人は、兵か町の人として扱う
const KIND = { guan: 'fighter', elliot: 'pistol', dent: 'pistol', thomas: 'pistol', cheng: 'fighter', wu: 'official', hai: 'fighter', john: 'fighter' };
// 力を使う前に置く言葉。訳はユネスコ憲章が文部科学省の訳、ほかはこのゲームの訳
const LESSONS = {
  pen: ['「剣を取り上げよ。国は、剣がなくても救える」', '戯曲『リシュリュー』　1839年3月にロンドンで初演。「ペンは剣よりも強し」の出どころ［史実］', '力で守るほかないのか、という問いへの言葉'],
  mind: ['「戦争は人の心の中で生れるものであるから、人の心の中に平和のとりでを築かなければならない」', 'ユネスコ憲章の前文　二つの大きな戦争のあと、1945年［史実］', '憲章は、相手の風習と暮らしを知らないことが、疑いと不信を生んできたとも書いている'],
  heart: ['「力で従わせても、心から従ったのではない。力が足りないから、従っているだけだ」', '『孟子』公孫丑上　二千年以上前の中国の書［史実］', '力で人を従わせることと、納得してもらうことの違いを説いた言葉'],
};
const REASONS = ['守りたい人がいる', '腹が立った', 'ほかに手がないと思う', '試してみたい'];
class Town extends Game {
  // 地図で選んだ場所へ歩いている間は、足を止めさせない。方向の入力があれば手で歩く
  update(dt) {
    const pl = this.player, e = this.e; if (!pl) return;
    const manual = Math.hypot(e.stick.x, e.stick.y) > .12 || ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some((k) => e.keys.has(k));
    if (pl.path && (manual || this.busy)) pl.stop('idle');
    if (pl.path) {
      const want = pl.yaw + Math.PI; e.cam.yaw += Math.atan2(Math.sin(want - e.cam.yaw), Math.cos(want - e.cam.yaw)) * Math.min(1, dt * 2.5);
      for (const f of [...this.tickers]) f(dt); this.updateHud(); return;
    }
    super.update(dt);
  }
  /** options: {label, note, off, danger}。off は選べない理由 */
  async menu(who, text, options) {
    const was = this.busy; this.busy = true;
    const box = $('#talk'); box.classList.add('on');
    const parts = oneLines(text, 42);
    for (const s of parts.slice(0, -1)) await show.line(who, s);
    const last = parts.at(-1) || '';
    box.classList.remove('narration'); show.speaker(who, who === 'あなた' || who === '時間を進める' ? '' : 'あなた'); $('#talk-text').textContent = last; $('#talk-next').style.display = 'none';
    const list = $('#talk-choices'); list.innerHTML = '';
    const i = await new Promise((res) => {
      const choose = (k) => { const o = options[k]; if (!o) return; if (o.off) { this.e.sound.bad(); $('#talk-text').textContent = `選べない理由：${o.off}`; return; } res(k); };
      options.forEach((o, k) => {
        const b = document.createElement('button'); b.className = `${o.off ? 'off' : ''} ${o.danger ? 'danger' : ''}`;
        const head = document.createElement('b'); head.textContent = `${k + 1}. ${o.label}`; b.append(head);
        const sub = o.off || o.note; if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
        b.onclick = (ev) => { ev.stopPropagation(); choose(k); }; list.append(b);
      });
      this.pick = choose; box.scrollTop = 0;
    });
    this.pick = null; list.innerHTML = ''; box.classList.remove('on'); this.busy = was;
    return i;
  }
  async say(lines, actor = null) {
    const was = this.busy; this.busy = true;
    await stage(lines, actor);
    this.busy = was;
  }
  toggleNote(force, tab) {
    const open = force ?? !$('#note').classList.contains('on');
    if (!open) return book.close();
    $('#btn-note').classList.remove('new'); book.open(S, tab);
  }
}

const engine = new Engine($('#view'));
engine.sound = new Soundscape();
let game, show, globe, book, action, C, sentries = [], shutters = [], signboard = null, chaseAfter = 0, S = null, running = false, last = performance.now(), where = 'modern', actors = {}, labels = [], signs = null;
document.body.classList.toggle('touch', TOUCH);
$('#t-how').textContent = TOUCH ? '人を押すと話しかける。地図を押すと場所まで歩く。左側を指で倒して歩き、右側をなぞって見回す。' : '人をクリックすると話しかける。矢印キーかWASDで歩く。ドラッグで見回す。Eで話す。Mで地図、Nで手帳。';

// ---- 看板と名札 ----
function textPlane(text, w, h, { vertical = false, bg = '#3a1c10', fg = '#f3d58a' } = {}) {
  const c = document.createElement('canvas'), s = 128; c.width = Math.round(w * s); c.height = Math.round(h * s);
  const g = c.getContext('2d'); g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(6, 6, c.width - 12, c.height - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const n = text.length, size = vertical ? Math.min(c.width * .7, (c.height - 30) / n) : Math.min(c.height * .66, (c.width - 30) / n);
  g.font = `700 ${size}px "Hiragino Mincho ProN",serif`;
  [...text].forEach((ch, i) => (vertical ? g.fillText(ch, c.width / 2, c.height / 2 + (i - (n - 1) / 2) * size) : g.fillText(ch, c.width / 2 + (i - (n - 1) / 2) * size, c.height / 2)));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: t, roughness: .8 }));
}
const shopAt = () => { const a = engine.map.anchors.market; const p = V(a[0] - 2.4, a[1] + .6); engine.collide(p, .4); return p; };
function buildSigns() {
  engine.use('canton', 'clear');
  signs = new THREE.Group();
  const put = (text, x, y, z, w, h, o) => { const m = textPlane(text, w, h, o); m.position.set(x, y, z); signs.add(m); };
  const v = { vertical: true };
  put('行商會所', -6.1, 2.1, -8.6, .5, 1.9, v); put('茶樓', 4.6, 2.1, -8.6, .55, 1.5, v); put('兌換銀錢', 13.6, 2.1, -8.6, .5, 1.9, v);
  put('衙門', 28, 4.55, -9.0, 2.4, .8, { bg: '#10182c' }); { const m = shopAt(); put('古衣', m.x, 1.55, m.z - .7, .9, .45); } put('煙館', 14.4, 1.9, -25.6, .55, 1.4, v); put('眼科醫局', -7.1, 2.1, -21.6, .5, 1.9, v); put('畫室', -17.5, 2.1, -21.6, .5, 1.3, v);
  engine.scene.add(signs);
}
function nameTag(name, role, actor) {
  const c = document.createElement('canvas'); c.width = 320; c.height = 104; const g = c.getContext('2d');
  g.fillStyle = 'rgba(20,14,10,.78)'; g.beginPath(); g.roundRect(2, 2, 316, 100, 16); g.fill();
  g.textAlign = 'center'; g.fillStyle = '#ffe3a6'; g.font = '700 46px "Hiragino Mincho ProN",serif'; g.fillText(name, 160, 52);
  g.fillStyle = '#e8dcc0'; g.font = '26px "Hiragino Mincho ProN",serif'; g.fillText(role, 160, 90);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, toneMapped: false })); s.scale.set(1.05, .34, 1);
  engine.scene.add(s); labels.push({ s, actor });
}

// ---- 場面の組み立て ----
const spot = (place, i = 0) => { const a = engine.map.anchors[place], [dx, dz] = RING[i % RING.length]; const p = V(a[0] + dx, a[1] + dz); engine.collide(p, .4); return p; };
const arrive = (place) => { const a = engine.map.anchors[place]; const p = V(a[0], a[1] + (ARRIVE[place] ?? 2)); engine.collide(p, .35); return p; };

function clearScene() {
  engine.clearActors(); for (const l of labels) { engine.scene.remove(l.s); l.s.material.map.dispose(); l.s.material.dispose(); } labels = []; actors = {};
  game.things = []; game.markers = []; game.walkers = []; game.tickers.clear(); game.player = null; game.e.cam.fixed = null; sentries = [];
  for (const m of shutters) { engine.scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose(); } shutters = [];
  if (signboard) { engine.scene.remove(signboard); signboard.geometry.dispose(); signboard.material.map.dispose(); signboard.material.dispose(); signboard = null; }
  if (C?.props) { engine.scene.remove(C.props); C.props.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); C.props = null; }
}
/** いまの時間の町を並べる。at は主人公を置く場所 */
function scene(at) {
  const keep = !at && game.player ? game.player.pos.clone() : null, yaw = game.player?.yaw ?? Math.PI;
  clearScene(); where = 'canton'; engine.use('canton', ENV[S.slot]); if (signs) signs.visible = true;
  if (keep && keep.x > 42 && !(S.day === 1 && S.slot === 1)) at = 'wharf';
  const p = at ? arrive(at) : keep || arrive('spawn');
  game.player = engine.actor(G.OUTFITS[G.outfit(S)].model, p.x, p.z, at ? Math.PI : yaw); engine.cam.yaw = game.player.yaw + Math.PI; engine.cam.pitch = .2;
  const count = {}, now = G.eventsNow(S), cast = now.flatMap((ev) => G.castOf(S, ev));
  for (const id of [...G.ORDER].sort((a, b) => cast.includes(b) - cast.includes(a))) {
    const place = G.where(S, id); if (!place) continue;
    const q = spot(place, (count[place] = (count[place] ?? -1) + 1));
    const P = G.PEOPLE[id], a = engine.actor(P.model, q.x, q.z, (count[place] % 3 - 1) * .5); actors[id] = a;
    nameTag(P.name, P.role, a);
    game.add(a, `${P.name}に話しかける`, () => converse(id), { r: 2.1 });
  }
  // 兵は、倒れた数だけ持ち場からいなくなる。夜の外出禁止や軍艦の呼び寄せがあると、別の場所に立つ
  const left = { ...(S.flags.postsDown || {}) };
  const guard = (place, x, z) => { if (left[place] > 0) { left[place]--; return; } sentries.push(engine.actor('c_soldier', x, z, 0)); };
  if (G.head(S)) { guard('yamen', 23.0, -8.6); guard('yamen', 33.0, -8.6); }
  if ((S.day === 0 && G.head(S)) || S.flags.gunboat) for (const x of [-30, -26, -19, -14]) guard('factory', x, 3.6);
  const closedNow = G.closed(S);
  if (S.day === 1 && S.slot === 1 && !closedNow.humen) for (const x of [47, 50, 57, 60]) guard('humen', x, -1.6);
  if (S.flags.curfew && G.head(S)) { const m = engine.map.anchors.market; for (const dx of [-4, 4]) { const q = V(m[0] + dx, m[1] + 2.5); engine.collide(q, .4); guard('market', q.x, q.z); } }
  const crowd = Math.max(0, (S.flags.curfew && S.slot === 2 ? 1 : S.slot === 2 ? 4 : 8) - (S.flags.crowdDown || 0));
  if (crowd) game.crowd(['c_town', 'c_town2', 'c_townw'], crowd);
  for (const [place, why] of Object.entries(closedNow)) {
    if (now.some((ev) => G.EVENTS[ev].place === place) || place === 'humen') continue;
    const a = engine.map.anchors[place], board = textPlane('閉', .62, .62, { bg: '#5a1a14', fg: '#f6e3b0' });
    board.position.set(a[0], 1.35, a[1] - .9); engine.scene.add(board); shutters.push(board);
    game.add(V(a[0], a[1] - .4), `${G.PLACES[place]}は閉まっている`, () => game.toast(`${G.PLACES[place]}は閉まっている。${why}`), { r: 1.8 });
  }
  for (const id of G.eventsNow(S)) {
    const e = G.EVENTS[id], a = engine.map.anchors[e.place], pos = V(a[0], a[1] + 1.1);
    const t = game.add(pos, `出来事に立ち会う：${e.title}`, () => eventScene(id), { r: 2.2 }); game.markers.push(t);
  }
  game.add(shopAt(), '古着屋で服を替える', () => shop(), { r: 1.8 });
  game.tickers.add(watchWanted);
  if (S.day === 1 && S.slot === 1 && !closedNow.humen) {
    game.add(V(3, 19), '舟で虎門の浜へ行く', () => travel('humen_boat'), { r: 2.6 });
    game.add(V(46, 14), '舟で町へ戻る', () => travel('boat'), { r: 2.6 });
  }
  hud();
}
/** 尖沙咀の浜。出来事の間だけ、川下のこの場所に移る */
function shoreSet() {
  clearScene(); where = 'shore'; engine.use('shore', ENV[S.slot]); if (signs) signs.visible = false;
  const c = engine.map.anchors.shore;
  const put = (key, model, dx, dz, name, role) => {
    const p = V(c[0] + dx, c[1] + dz); engine.collide(p, .4);
    const a = engine.actor(model, p.x, p.z, 0);
    if (key) actors[key] = a;
    if (name) nameTag(name, role, a);
    return a;
  };
  game.player = put(null, G.OUTFITS[G.outfit(S)].model, -1.4, -2.6);
  const villager = put('林維喜', 'c_town2', -1.2, 1.2, '林維喜', '尖沙咀の村の人');
  const sailor = put('水兵', 'w_john', 1.0, 1.6, '水兵', '英国の船から上陸した');
  const other = put('水兵2', 'w_thomas', 2.2, 3.0); tint(other, '#27384f');
  const third = put('水兵3', 'w_john', .4, 3.8); tint(third, '#6b5a44');
  put('酒売り', 'c_townw', 7.2, -.4);
  put(null, 'c_town', -5.6, -1.0); put(null, 'c_townw', -4.4, .6);
  if (G.alive(S, 'john')) put('john', G.PEOPLE.john.model, 3.4, 1.4, 'ジョン', G.PEOPLE.john.role);
  if (G.alive(S, 'hai')) put('hai', G.PEOPLE.hai.model, -3.8, 3.6, '阿海', G.PEOPLE.hai.role);
  for (const a of [sailor, other, third]) a.face(villager.pos, 9);
  villager.face(sailor.pos, 9); game.player.face(villager.pos, 9);
  engine.cam.yaw = game.player.yaw + Math.PI; engine.cam.pitch = .2;
}
function hud() {
  game.clockText(`${G.DAYS[S.day]}　${G.SLOTS[S.slot]}　残りの行動 ${'●'.repeat(S.ap)}${'○'.repeat(G.ACTIONS - S.ap)}　銀 ${S.silver}`);
  const ev = G.eventsNow(S);
  if (ev.length) game.objective('この時間の出来事', `${ev.map((id) => `${G.PLACES[G.EVENTS[id].place]}：${G.EVENTS[id].title}`).join('\n')}${ev.length > 1 ? '\n立ち会えるのは一つだけ。' : ''}`);
  else if (S.day === 0 && S.slot === 0) game.objective('町を知る', '人と話し、手伝いをする。地図から場所へ歩ける。済んだら「時間を進める」。');
  else game.objective('町で過ごす', S.ap ? '話す、手伝う、何もしない。どれでもいい。' : 'この時間はもう動けない。話すか、時間を進める。');
  if (G.recognized(S) && G.head(S)) $('#obj-text').textContent += '\n兵はあなたの服を覚えている。市場の古着屋で替えられる。';
  $('#obj-text').style.whiteSpace = 'pre-line';
  syncNotes(true);
  $('#note-count').textContent = S.notes.length;
}
function syncNotes(quiet) {
  for (const x of S.notes) if (!game.facts.has(x.id)) { game.facts.set(x.id, [x.title, x.text]); if (!quiet) { engine.sound.good(); game.toast(`手帳に記録：${x.title}`); } }
  $('#note-count').textContent = S.notes.length;
}
const save = () => store.set(SAVE, S);

async function travel(to) {
  await game.fade(async () => { const p = arrive(to); game.player.pos.copy(p); game.player.yaw = Math.PI; engine.cam.yaw = 0; });
  game.toast(to === 'humen_boat' ? '川を下って、虎門の浜に着いた' : '町に戻った');
}
function walk(place) {
  $('#map').classList.remove('on');
  if (!running || game.busy) return;
  const pl = game.player, over = pl.pos.x > 42;
  if (place === 'humen') { const go = async () => { game.busy = true; if (!over) await travel('humen_boat'); game.busy = false; route('humen'); }; go(); return; }
  if (over) { const back = async () => { game.busy = true; await travel('boat'); game.busy = false; route(place); }; back(); return; }
  route(place);
}
function route(place) {
  const pl = game.player, to = arrive(place), path = engine.route([[pl.pos.x, pl.pos.z], [to.x, to.z]]);
  if (path.length < 2) { pl.pos.copy(to); return; }
  pl.follow(path.slice(1), 5.2, { anim: 'run', done: () => { pl.face(spot(place), 9); engine.cam.yaw = pl.yaw + Math.PI; } });
}
function openMap() {
  if (!running || game.busy || action.active) return;
  const list = $('#map-list'); list.innerHTML = '';
  const ev = G.eventsNow(S);
  for (const [id, name] of Object.entries(G.PLACES)) {
    if (id === 'humen' && !(S.day === 1 && S.slot === 1 && !G.closed(S).humen)) continue;
    const b = document.createElement('button'); b.dataset.place = id; b.textContent = name;
    for (const e of ev) if (G.EVENTS[e].place === id) { const m = document.createElement('b'); m.className = 'ev'; m.textContent = `出来事：${G.EVENTS[e].title}`; b.append(m); }
    const people = G.here(S, id), s = document.createElement('small');
    const shut = ev.some((e) => G.EVENTS[e].place === id) ? null : G.closed(S)[id], who = people.map((p) => (S.met[p] ? G.PEOPLE[p].name : '知らない人')).join('、');
    s.textContent = shut ? `閉まっている：${shut}${who ? `（${who}）` : ''}` : who || '人影はまばら';
    b.append(s); b.onclick = () => walk(id); list.append(b);
  }
  $('#map').classList.add('on');
}

// 画面の人を押すと、そばまで歩いて話しかける
function onScreen(id) {
  const a = actors[id]; if (!a || a.hidden) return null;
  const p = new THREE.Vector3(a.pos.x, 1.1, a.pos.z), far = p.distanceTo(engine.camera.position); p.project(engine.camera);
  if (p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1 || far > 26) return null;
  return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, far };
}
function approach(id) {
  if (!running || game.busy || where !== 'canton') return;
  const a = actors[id], pl = game.player;
  const talkNow = () => guard((async () => { if (game.busy) return; game.busy = true; await converse(id); game.busy = false; })());
  const dx = pl.pos.x - a.pos.x, dz = pl.pos.z - a.pos.z, d = Math.hypot(dx, dz);
  if (d < 2.2) return talkNow();
  const to = V(a.pos.x + dx / d * 1.3, a.pos.z + dz / d * 1.3); engine.collide(to, .35);
  const path = engine.route([[pl.pos.x, pl.pos.z], [to.x, to.z]]);
  pl.follow(path.slice(1), 4.6, { anim: 'run', done: talkNow });
}
function tap(x, y) {
  if (action?.active) return;
  let best = null, bd = TOUCH ? 56 : 44;
  for (const id of Object.keys(actors)) { const s = onScreen(id); if (!s) continue; const d = Math.hypot(s.x - x, s.y - y) + s.far * .2; if (d < bd) { best = id; bd = d; } }
  if (best && G.PEOPLE[best]) approach(best);
}

// ---- 話す、出来事、時間 ----
// 名札は近い人から置く。画面で重なる遠い名札は隠し、話している間は相手の名札だけ出す
let talking = null, keepTags = false;
const tagPoint = new THREE.Vector3();
function placeLabels() {
  const cam = engine.camera, focal = innerHeight / (2 * Math.tan(cam.fov * Math.PI / 360)), shown = [];
  const near = labels.map((lb) => ({ lb, d: lb.actor.pos.distanceTo(cam.position) })).sort((x, y) => x.d - y.d);
  for (const { lb, d } of near) {
    const k = Math.min(1, Math.max(.3, d / 8)) * (innerWidth < innerHeight ? .72 : 1);
    lb.s.position.set(lb.actor.pos.x, 2.12, lb.actor.pos.z); lb.s.scale.set(1.05 * k, .34 * k, 1);
    let on = !lb.actor.hidden && !lb.actor.down && (!action.active || !!lb.actor.foe) && d < 15 && (!talking || lb.actor === talking) && (!show?.cinema || keepTags);
    if (on) {
      tagPoint.copy(lb.s.position).project(cam);
      const x = (tagPoint.x + 1) / 2 * innerWidth, y = (1 - tagPoint.y) / 2 * innerHeight, w = 1.05 * k * focal / d, h = .34 * k * focal / d;
      on = !shown.some((r) => Math.abs(r.x - x) < (r.w + w) / 2 && Math.abs(r.y - y) < (r.h + h) / 2);
      if (on) shown.push({ x, y, w, h });
    }
    lb.s.visible = on;
  }
}
// 話している間は、相手と自分が入る位置から映す。下は会話の板が隠すので、少し下を向く
function frame(a) {
  const pl = game.player, tall = innerWidth < innerHeight, dx = a.pos.x - pl.pos.x, dz = a.pos.z - pl.pos.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  const back = tall ? 3.0 : 2.2, side = tall ? .7 : 1.2;
  const pos = new THREE.Vector3(pl.pos.x - ux * back - uz * side, 2.15, pl.pos.z - uz * back + ux * side);
  engine.collide(pos, .3);
  return { pos, look: new THREE.Vector3(a.pos.x, .55, a.pos.z) };
}
async function converse(id) {
  const view = (engine.cam.fixed = frame(actors[id]));
  talking = actors[id];
  S.cards ||= {};
  if (!S.cards[id]) { S.cards[id] = true; show.card(cardOf(id)); }
  try { await talkWith(id); }
  finally { show.hideCard(); ctx(''); talking = null; if (engine.cam.fixed === view) { engine.cam.fixed = null; engine.cam.yaw = game.player.yaw + Math.PI; } }
}
/** 一対一の会話では、宛先のない台詞は、あなたと相手が向き合って言っている */
const facing = (lines, name) => lines.map(([who, text, to]) => [who, text, to || (!who || who.startsWith('ハル') ? '' : who === 'あなた' ? name : 'あなた')]);
/** 台詞の上に出す、場面の一行 */
function ctx(text) { $('#talk-ctx').textContent = text ? `（${text}）` : ''; }
async function talkWith(id) {
  const P = G.PEOPLE[id], a = actors[id];
  ctx(G.sceneLine(S, id));
  let t = G.talk(S, id); save(); syncNotes();
  await game.say(facing(t.lines, P.name), a);
  for (;;) {
    t = G.talk(S, id);
    if (!t.options.length) break;
    const opts = [...t.options, { label: '立ち去る' }];
    show.hideCard();
    const i = await game.menu(P.name, P.role, opts);
    if (i === t.options.length) break;
    const o = opts[i];
    if (o.id === 'strike') { if (await brawl(a, id)) return; ctx(G.sceneLine(S, id)); continue; }
    const gone = Object.keys(S.gone), before = G.future(S);
    const r = G.act(S, id, o.id); save();
    await game.say(facing(r.lines, P.name), a); syncNotes(); if (r.toast) game.toast(r.toast); hud();
    await farewell(gone);
    await photoShake(before);
    if (r.pulled) return pulled();
    if (S.gone[id]) break;
  }
  hud();
}

/** 台詞を一言ずつ。場面の中では、話す人にカメラを寄せる */
async function stage(lines, actor = null, goneBefore = null) {
  let prevPause, prev = actor ? game.player : null;
  if (actor) { prevPause = actor.paused; actor.paused = true; actor.face(game.player.pos, 9); game.player.face(actor.pos, 9); }
  const everyone = () => [...Object.values(actors), game.player].filter(Boolean);
  for (const [said, text, toward] of lines) {
    // いなくなった人の台詞は、代わりの人が言う。この場面で連れて行かれる人は、そのまま話せる
    const stand = (name) => (name && S && (!goneBefore || goneBefore.includes(byName(name))) ? G.speaker(S, name) : name);
    const who = stand(said), to = stand(toward);
    const id = byName(who);
    const a = who === 'あなた' ? game.player : actors[id] || actors[who] || (S && who === G.officialName(S) ? actors.wu : null);
    if (a && !a.hidden && !a.down) {
      if (show.cinema && a !== prev) {
        const other = prev && !prev.hidden ? prev : a === game.player ? Object.values(actors).find((x) => !x.hidden) : game.player;
        if (other) { a.face(other.pos, 9); show.close(a, other); }
      }
      show.speak(a, everyone());
      prev = a;
    }
    if (show.cinema) {
      S.cards ||= {};
      if (id && !S.cards[id]) { S.cards[id] = true; show.card(cardOf(id)); } else show.hideCard();
    }
    for (const s of oneLines(text)) await show.line(who, s, to);
    if (a && a.anim === 'talk') a.play('idle');
  }
  $('#talk').classList.remove('on'); if (show.cinema) show.hideCard();
  if (actor) { actor.paused = prevPause; actor.play('idle'); }
}

/** 町で何かが決まるたびに、写真の行き先がどう変わったかを見せる。before は決まる前の future */
async function photoShake(before) {
  if (!S || S.over) return;
  const after = G.future(S), fresh = after.reasons.filter((r) => !before.reasons.some((x) => x.key === r.key));
  if (!fresh.length) return;
  const name = G.FUTURES[after.id].name;
  await show.scene(false, async () => {
    show.photo(before.id, '友達の写真');
    if (!S.flags.photoTold) { S.flags.photoTold = true; await show.line('ハル（声）', '写真が揺れています。町で起きたことが、今に届いたんです。'); }
    await show.morphPhoto(`いまの行き先：${name}`, 1.6, before.id, after.id);
    // 何が起きて、なぜそれが戦や密輸に効くのかを、段ごとに
    show.photo(null);
    for (const r of fresh.slice(0, 2)) { const c = stepsOf(r, G.effectWords); await show.cause('なぜ、写真が揺れたのか', [['', chain(c.steps, { last: c.last || null })]]); }
    // 行き先が変わった時と、初めての時は、その写真になる道すじも見せる
    if (before.id !== after.id || !S.flags.destShown) { S.flags.destShown = true; await show.cause(`だから写真は「${name}」になる`, [['', chain(DEST[after.id], { tone: after.id === 'night' ? '' : 'changed' })]]); }
    show.photo(after.id, '友達の写真');
    await show.line('', before.id === after.id ? `写真の行き先は、「${name}」のまま。` : `写真の行き先が、「${name}」に変わった。`);
  });
  save();
}

/** いなくなった人を、粒にして見送る */
async function farewell(before) {
  const lost = Object.keys(S.gone).filter((k) => !before.includes(k));
  if (!lost.length) return;
  await show.scene(false, async () => {
    const leaving = lost.filter((id) => S.gone[id].type === 'left');
    for (const id of lost) {
      const a = actors[id];
      if (a && !a.hidden) { show.close(a, game.player, { dist: 2.4 }); await show.vanish(a); }
      game.things = game.things.filter((x) => x.at !== a);
      labels = labels.filter((l) => { if (l.actor !== a) return true; engine.scene.remove(l.s); return false; });
      if (S.gone[id].type !== 'left') await show.chapter(`${G.PEOPLE[id].name}は、もう町にいない`, S.gone[id].why, 2.2);
    }
    if (leaving.length) await show.chapter('英国の人は、町からいなくなった', leaving.map((id) => G.PEOPLE[id].name).join('、'), 2.6);
  });
  engine.cam.fixed = talking && !talking.hidden ? frame(talking) : null;
}

async function eventScene(id) {
  const e = G.EVENTS[id], v = VIEWS[id];
  let at = engine.map.anchors[e.place];
  const wide = () => show.cut([at[0] + v[0], v[1] + (innerWidth < innerHeight ? .5 : 0), at[1] + v[2] * (innerWidth < innerHeight ? 1.25 : 1)], [at[0] + v[3], v[4], at[1] + v[5]]);
  const gone = Object.keys(S.gone), before = G.future(S), context = G.eventCtx(S, id), ask = G.eventAsk(S, id);
  let r, way = null, answer = null, pick = null, fight = null, res = null;
  await show.scene(false, async () => {
    if (id === 'shore') { $('#fade').classList.add('on'); await wait(.6); shoreSet(); at = engine.map.anchors.shore; $('#fade').classList.remove('on'); }
    const cast = G.castOf(S, id).map((c) => actors[c]).filter(Boolean), home = cast.map((a) => a.pos.clone());
    // 当事者は、少し離れた所から歩いて集まる
    cast.forEach((a, i) => { const p = V(a.pos.x + (i - (cast.length - 1) / 2) * 1.6 + (i % 2 ? 2.4 : -2.4), a.pos.z + 1.8); engine.collide(p, .4); a.pos.set(p.x, 0, p.z); });
    wide();
    await show.chapter(e.title, `${e.where || G.PLACES[e.place]}　［${G.eventKind(S, id)}］`, 2);
    const instead = typeof e.instead === 'function' ? e.instead(S) : e.instead;
    if (instead) await stage([['ハル（声）', `この時間は、もう元の歴史と違います。${instead}`]]);
    await Promise.all(cast.map((a, i) => show.walk(a, home[i].x, home[i].z, { speed: 1.5 + i * .2 })));
    for (const a of cast) a.face(game.player.pos, 9);
    wide();
    ctx(context);
    await stage(e.intro(S), null, gone);
    const plot = G.plotFor(S, id);
    if (plot) await stage(plot.intro, null, gone);
    for (;;) {
      pick = null; way = null; fight = null; answer = null;
      wide(); ctx(context);
      if (plot) {
        pick = await game.menu('阿海', 'どうする', plot.ways.map(([label, note], k) => ({ label, note, danger: k === 0 })));
        if (pick === 0) { if (!(await ethics())) continue; fight = plot.fight; break; }
      }
      const ways = G.eventWays(S, id);
      way = ways[await game.menu('あなた', ask, ways.map((w) => ({ label: w.label, off: w.off, danger: w.danger })))];
      if (way.fight) { if (!(await ethics())) continue; fight = way.fight; }
      if (way.ask) answer = await askMore(way.ask);
      break;
    }
    ctx('');
  });
  if (fight) {
    engine.cam.fixed = null;
    if (id === 'shore') for (const k of ['水兵', '水兵2', '水兵3']) actors[k].hidden = true; // ここからは、戦う相手として出し直す
    res = await action.run({ foes: eventFoes(fight.foes), goal: fight.goal, reinforce: pick === 0 ? officers(2) : null });
    if (res.result === 'quit') { // 引き下がったら、見ているだけになる。その先に問いがあれば聞く
      res = null; way = G.eventWays(S, id).find((w) => w.id === 'watch'); if (pick === 0) pick = 3;
      if (way.ask) await show.scene(false, async () => { answer = await askMore(way.ask); });
    } else answer = res.result;
  }
  await show.scene(false, async () => {
    r = G.decide(S, id, way?.id, answer, pick);
    let felled = null;
    if (res) {
      // 取り押さえるのが目的の相手は、倒れた数に入れない
      felled = fell(res, e.place, gone, { cargo: ['cheng'], incident: ['john'] }[id] || []);
      res.cleanup(res.down.map((f) => f.actor));
    }
    save();
    wide();
    await stage(r.lines, null, gone); syncNotes();
    if (felled?.length) await stage(felled);
    await farewell(gone);
    wide();
    const rec = S.events[id];
    await show.chapter(rec.head, `町の記録［${rec.kind}］`, 2);
    await stage([['', rec.text]]);
  });
  engine.cam.fixed = null;
  if (id === 'shore') scene('boat');
  await photoShake(before);
  if (res?.result === 'arrested') { G.arrest(S); save(); return caught(); }
  if (r.pulled) return pulled();
  await next();
  if (res?.down.length && !S.over) await changeClothes('兵が、あなたの服を覚えています。');
}

/** 途中でもう一度聞かれる問い。[問い, [[答え, 添え書き]], 聞き手] */
const askMore = ([text, answers, who = '役人']) => game.menu(who, text, answers.map(([label, note]) => ({ label, note })));

/** 水兵の事件が起きる日の朝に、ハルが先に知らせる */
async function foretell() {
  if (S.day !== 2 || S.events.shore || S.flags.shoreTold || !S.flags.shoreKnown || !G.britainHere(S) || !G.alive(S, 'john')) return;
  S.flags.shoreTold = true; save();
  const ask = [G.alive(S, 'hai') && '船頭の阿海', '水兵のジョン', G.headName(S)].filter(Boolean).join('、');
  await show.line('ハル（声）', '一つ、先にお伝えします。', 'あなた');
  await show.line('ハル（声）', '元の歴史では、今日の昼、川下の尖沙咀の村で、水兵が村の人を打って死なせます。', 'あなた');
  await show.line('ハル（声）', `昼までに${ask}と話すと、備えができます。浜へは、舟着き場から向かえます。`, 'あなた');
  $('#talk').classList.remove('on');
}

// ---- 力を使う ----
async function lesson(key) {
  const [words, from, after] = LESSONS[key];
  $('#talk').classList.remove('on');
  await show.chapter(words, from, 8);
  G.note(S, `words-${key}`, '力と言葉', `${words.slice(1, -1)}。${from.replace('［史実］', '')}`);
  await stage([['ハル（声）', `${after}。`]]);
  $('#talk').classList.remove('on'); syncNotes(true);
}
/** 力を使う前の問いかけ。やめるなら false */
async function ethics() {
  const first = !S.flags.askedForce;
  ctx('');
  if (first) {
    await stage([
      ['ハル（声）', '待ってください。'], ['ハル（声）', 'ここで倒れた人は、二度と戻りません。'],
      ['あなた', '時は越えられるのに、どうして戻せないんだ。'],
      ['ハル（声）', 'あなたがここに立った時、この時間はあなたの今とつながりました。'],
      ['ハル（声）', '倒されたら、わたしが直前まで引き戻します。'],
      ['ハル（声）', 'でも、人を倒したまま先へ進んだら、もう書き直せません。'],
      ['ハル（声）', '力と言葉については、残っている言葉があります。'],
    ]);
    await lesson('pen'); await lesson('mind');
  } else if (!S.flags.heardMencius) { S.flags.heardMencius = true; await lesson('heart'); }
  const i = await game.menu('ハル（声）', first ? '力で押せば、相手も力で返します。それでも使うなら、理由を選んでください。' : '倒れた人は戻りません。それでも使う理由は？', [{ label: 'やめる' }, ...REASONS.map((x) => ({ label: `それでも力を使う：${x}`, danger: true }))]);
  S.flags.askedForce = true;
  if (i) (S.flags.reasons ||= []).push(REASONS[i - 1]);
  save();
  return i > 0;
}
/** center から dist の距離で、間に建物のない場所 */
function around(c, dist, base = 0) {
  for (let i = 0; i < 12; i++) {
    const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * .52, p = V(c.x + Math.sin(a) * dist, c.z + Math.cos(a) * dist), q = p.clone();
    engine.collide(q, .35);
    if (q.distanceTo(p) < .1 && engine.rayHit(c.x, c.z, p.x, p.z) >= 1) return p;
  }
  const p = V(c.x, c.z + 2); engine.collide(p, .35); return p;
}
const soldier = (p, gun) => ({ actor: engine.actor('c_soldier', p.x, p.z, 0), kind: gun ? 'gunner' : 'soldier', name: gun ? '鉄砲の兵' : '兵', temp: true });
/** 倒したあとに駆けつける役人 */
const officers = (n) => () => Array.from({ length: n }, (_, i) => soldier(around(game.player.pos, 9, game.player.yaw + Math.PI + i * 1.3), i === 0 && n > 1));
function eventFoes(list) {
  const pl = game.player, ahead = engine.cam.yaw + Math.PI;
  let n = 0;
  return list.map((f) => {
    const [id, arm] = f.split(':');
    // 名前のある人は本人が相手。兵や水兵や荷の男は、下で出し直す
    if (G.PEOPLE[id] && !S.gone[id]) {
      const P = G.PEOPLE[id];
      let a = actors[id];
      if (!a) { const p = around(pl.pos, 4, ahead); a = engine.actor(P.model, p.x, p.z, 0); }
      return { id, actor: a, kind: KIND[id] || 'civilian', name: P.name };
    }
    n++;
    const p = around(pl.pos, 4.5 + n * .8, ahead + (n - 2) * .7);
    // 兵ではない相手: 荷を運ぶ男(thug)と、英国の船員(sailor)
    if (id === 'thug' || id === 'sailor') {
      const sailor = id === 'sailor';
      return { actor: engine.actor(sailor ? 'w_john' : 'c_town2', p.x, p.z, 0), kind: arm === 'gun' ? 'pistol' : 'fighter', name: sailor ? '英国の船員' : '荷の男', sailor, temp: true };
    }
    return soldier(p, arm === 'gun');
  });
}
/** 戦いの結果を町に書き込み、町がどう動いたかの文を返す。spare の人は、倒れても町に残る。goneBefore は戦う前にいなかった人 */
function fell(res, place, goneBefore, spare = []) {
  for (const f of res.down) if (f.id && !spare.includes(f.id) && !S.gone[f.id]) G.act(S, f.id, 'strike');
  // この場面の中で倒れた人(襲撃の問いで倒れた大臣も含む)
  const ids = Object.keys(S.gone).filter((k) => !goneBefore.includes(k) && S.gone[k].type === 'fell');
  const others = res.down.filter((f) => !f.id);
  const sailors = others.filter((f) => f.sailor).length, soldiers = others.filter((f) => !f.sailor && ['soldier', 'gunner'].includes(f.kind)).length, crowd = others.length - sailors - soldiers;
  G.harm(S, others.length, place);
  if (res.down.length) G.seen(S);
  const lines = ids.map((k) => ['', `${G.PEOPLE[k].name}は倒れ、起き上がらなかった。`]);
  if (others.length) lines.push(['', `${soldiers ? '兵や町の人' : sailors ? '船の者' : '町の男'}、${others.length}人も倒れた。`]);
  if (lines.length) lines.push(['あなた', '……もう、戻せない。', 'ひとりごと']);
  return [...lines, ...G.react(S, { ids, soldiers, crowd, sailors, caught: res.result === 'arrested', place })];
}
const nearPlace = (p) => Object.keys(G.PLACES).reduce((best, k) => (Math.hypot(engine.map.anchors[k][0] - p.x, engine.map.anchors[k][1] - p.z) < Math.hypot(engine.map.anchors[best][0] - p.x, engine.map.anchors[best][1] - p.z) ? k : best));
/** 町の中で力を使う。やめた時は false */
async function brawl(target, id) {
  const place = (id && G.where(S, id)) || nearPlace(target.pos);
  const isSoldier = target.model === 'c_soldier', name = id ? G.PEOPLE[id].name : isSoldier ? '兵' : '町の人';
  let go = false;
  const view = engine.cam.fixed;
  await show.scene(false, async () => { go = await ethics(); });
  if (!go) { engine.cam.fixed = view; return false; }
  show.hideCard(); talking = null; engine.cam.fixed = null;
  const official = ['lin', 'deng', 'guan', 'wu'].includes(id);
  const foes = [id ? { id, actor: target, kind: KIND[id] || 'civilian', name } : { actor: target, kind: isSoldier ? 'soldier' : 'civilian', name, temp: true }];
  // 役人や兵のいる所では、守りに入る兵がいる
  const guards = !G.head(S) ? 0 : official ? 2 : G.GUARDED.includes(place) ? 1 : 0;
  const nearby = sentries.filter((a) => a !== target && a.pos.distanceTo(target.pos) < 14);
  for (let i = 0; i < guards; i++) {
    if (nearby[i]) foes.push({ actor: nearby[i], kind: i ? 'soldier' : 'gunner', name: i ? '兵' : '鉄砲の兵', temp: true });
    else foes.push(soldier(around(target.pos, 6, i * 2.4), i === 0));
  }
  // 指図する人がいなければ、応援の兵は来ない
  const res = await action.run({ foes, goal: `${name}を倒す。相手も抵抗する`, reinforce: G.head(S) ? officers(official ? 2 : 1) : null });
  await aftermath(res, place);
  return true;
}
async function aftermath(res, place) {
  if (res.result === 'quit') { scene(); game.toast('引き下がった。町は何も変わっていない'); return; }
  const gone = Object.keys(S.gone), before = G.future(S);
  const lines = fell(res, place, gone);
  res.cleanup(res.down.map((f) => f.actor));
  await show.scene(false, async () => {
    if (lines.length) await stage(lines);
    await farewell(gone);
  });
  save(); syncNotes();
  await photoShake(before);
  if (res.result === 'arrested') { G.arrest(S); save(); return caught(); }
  scene();
  await changeClothes('兵が、あなたの服を覚えています。');
}
/** 役人に捕まる。時が飛び、戻る前に服を替えるか決める */
async function caught() {
  const held = G.head(S) ? ['後ろから腕をつかまれた。役人に捕まった。', '牢へ引かれる途中で、景色がゆがんだ。'] : ['後ろから腕をつかまれた。町の人に取り押さえられた。', '突き出す役所もないまま縛られ、景色がゆがんだ。'];
  await show.scene(false, async () => { await stage(held.map((t) => ['', t])); });
  await pulled();
  if (!S.over) await changeClothes('役人は、さっきの服を覚えています。');
}
async function changeClothes(lead) {
  if (!G.recognized(S) || !G.head(S)) return;
  chaseAfter = performance.now() + 9000;
  const others = Object.keys(G.OUTFITS).filter((k) => k !== G.outfit(S));
  const i = await game.menu('ハル（声）', `${lead}次は見つからないように、服を替えておきませんか。`, [...others.map((k) => ({ label: `${G.OUTFITS[k].name}に着替える` })), { label: 'このままでいい', note: '兵に見つかると追われる' }]);
  if (i < others.length) { G.setOutfit(S, others[i]); save(); scene(); game.toast(`${G.OUTFITS[others[i]].name}に着替えた`); }
}
async function shop() {
  const ids = Object.keys(G.OUTFITS);
  const i = await game.menu('古着屋の主人', '服を替えるかい。', [...ids.map((k) => ({ label: G.OUTFITS[k].name, note: S.flags.wanted === k ? '兵に覚えられている服' : '', off: k === G.outfit(S) ? 'いま着ている' : null })), { label: 'やめておく' }]);
  if (i < ids.length) { G.setOutfit(S, ids[i]); save(); scene(); game.toast(`${G.OUTFITS[ids[i]].name}に着替えた`); }
}
/** 覚えられた服で兵のそばを通ると、追われる */
function watchWanted() {
  if (!running || game.busy || action.active || where !== 'canton' || !G.recognized(S) || !G.head(S) || performance.now() < chaseAfter) return;
  const pl = game.player, s = sentries.find((g) => g.pos.distanceTo(pl.pos) < 4.2 && engine.rayHit(g.pos.x, g.pos.z, pl.pos.x, pl.pos.z) >= 1);
  if (!s) return;
  game.busy = true; pl.stop();
  guard(chase(s).finally(() => { game.busy = false; }));
}
async function chase(sentry) {
  await show.scene(false, async () => {
    ctx(`兵は、${G.OUTFITS[G.outfit(S)].name}の若者を探している。`);
    show.close(sentry, game.player);
    await stage([['兵', 'おい、待て。その服、覚えがあるぞ！', 'あなた']]);
    ctx('');
  });
  engine.cam.fixed = null;
  const res = await action.run({ foes: [{ actor: sentry, kind: 'soldier', name: '兵', temp: true }, soldier(around(sentry.pos, 2.5), true)], goal: TOUCH ? '走って振り切る。左の丸を端まで倒す' : 'Shiftを押しながら走って振り切る', escape: 14, quitAs: 'arrested', quitLabel: 'おとなしく捕まる' });
  chaseAfter = performance.now() + 20000;
  await aftermath(res, nearPlace(sentry.pos));
}
/** 画面のボタン。そばにいる人に力を使う */
function forceNearest() {
  if (!running || game.busy || action.active || where !== 'canton') return;
  const pl = game.player;
  const list = [...Object.entries(actors).map(([id, a]) => ({ id, a })), ...[...sentries, ...game.walkers].map((a) => ({ id: null, a }))];
  const near = list.filter(({ a }) => !a.hidden && a.pos.distanceTo(pl.pos) < 4 && engine.rayHit(a.pos.x, a.pos.z, pl.pos.x, pl.pos.z) >= 1).sort((x, y) => x.a.pos.distanceTo(pl.pos) - y.a.pos.distanceTo(pl.pos))[0];
  if (!near) return game.toast('そばに相手がいない。人の近くで押す');
  game.busy = true; pl.stop();
  guard(brawl(near.a, near.id).finally(() => { hud(); game.busy = false; }));
}

async function newsCard(news) {
  if (news.length) await game.say([['町の動き', news.join('\n')]]);
}
const month = (day) => +G.DAYS[day].match(/(\d+)月/)[1];
async function next() {
  const from = S.day, gone = Object.keys(S.gone), before = G.future(S);
  let news;
  await show.scene(false, async () => {
    $('#fade').classList.add('on'); await wait(.6);
    news = G.advance(S); save();
    if (S.over) return;
    scene();
    if (S.day !== from) await show.jump(month(from), month(S.day), async () => $('#fade').classList.remove('on'), { label: '1839年　月日が流れる', unit: '月' });
    else $('#fade').classList.remove('on');
    await show.chapter(`${G.DAYS[S.day]}　${G.SLOTS[S.slot]}`, '', 1.4);
  });
  if (S.over) return ending();
  syncNotes();
  const lost = Object.keys(S.gone).filter((k) => !gone.includes(k));
  if (lost.length) await show.scene(false, async () => { for (const id of lost) await show.chapter(`${G.PEOPLE[id].name}は、もう町にいない`, S.gone[id].why, 2.4); });
  await newsCard(news);
  await photoShake(before);
  if (S.day !== from) await london(S.day === 1 ? 'spring' : 'summer');
  await show.scene(false, foretell);
}

// ---- その頃、そちらでは ----
/** ロンドンの様子をはさむ。とばせる。同じ話は一度だけ */
async function london(part, info) {
  S.flags.london ||= {};
  if (S.flags.london[part]) return;
  S.flags.london[part] = true; save();
  const story = meanwhile(S, part, info), st = storyboard(show);
  await show.scene(true, async () => {
    try {
      // 結末の直前は画面が暗いままなので、明けてから見せる
      $('#talk').classList.remove('on'); $('#fade').classList.remove('on');
      await show.chapter('その頃、そちらでは', story.sub, 2.2);
      let onGlobe = false;
      for (const [kind, a, b, c] of story.steps) {
        // 地図の直後の一言は、地図の上に出す(説明の画面は閉じている)
        if (onGlobe && kind === 'say') { await show.caption(a); continue; }
        if (onGlobe) { leaveGlobe(); onGlobe = false; }
        if (kind === 'film') st.film(a);
        else if (kind === 'card') { st.bare(); await st.person(a); }
        else if (kind === 'boxes') { st.boxes(a, b, c); await st.say('この図を読んだら、次へ。'); }
        else if (kind === 'say') await st.say(a);
        else if (kind === 'route') { st.close(); onGlobe = true; await voyage(a); }
      }
    } finally { st.close(); show.typing = null; leaveGlobe(); }
  });
}
function leaveGlobe() {
  if (!C.globeOn) return;
  show.hideCaption(); globe.clear(); C.globeOn = false;
}
/** 地球儀の上で、手紙や軍艦が進むのを見る */
async function voyage({ routes, ships, stops }) {
  C.globeOn = true; globe.clear(); globe.paint(null);
  globe.label('london', 'ロンドン', PLACE.london); globe.label('canton', '広州', PLACE.canton);
  Object.assign(globe.now, { lon: stops[0][1][0], lat: stops[0][1][1], dist: 5.2, x: 0, y: 0 }); Object.assign(globe.want, globe.now);
  for (const [i, kind] of routes.entries()) globe.flow(kind, { ships, dur: 7, limit: stops[0][0], name: i ? '' : undefined, height: .02 });
  for (const [limit, at, text] of stops) {
    for (const kind of routes) globe.advance(kind, limit);
    globe.look(at[0], at[1], 4.3);
    await show.caption(text);
  }
}
async function pulled() {
  let news;
  const before = G.future(S), from = S.day;
  const year = new Date().getFullYear();
  await show.scene(false, async () => {
    await show.jump(1839, year, async () => { modern([['m_man']]); $('#fade').classList.remove('on'); }, { label: '時の扉が開いた' });
    await stage([['', '気がつくと、いつもの喫茶店だった。']]);
    await show.line('ハル（声）', '今のは、危なかったですね。'); await show.line('ハル（声）', 'もう一度、扉を開きます。');
    $('#talk').classList.remove('on');
    news = G.pullBack(S); save();
    if (S.over) return;
    await show.jump(year, 1839, async () => scene('spawn'), { label: '清　広州へ' });
    await stage([['', '広州の時間は、先へ進んでいた。']]);
  });
  if (S.over) return ending();
  await newsCard(news);
  await photoShake(before);
  if (S.day !== from) await london(S.day === 1 ? 'spring' : 'summer');
}
async function waitTurn() {
  if (!running || game.busy) return;
  game.busy = true;
  const ev = G.eventsNow(S);
  const i = await game.menu('時間を進める', ev.length ? `この時間の出来事「${ev.map((x) => G.EVENTS[x].title).join('」「')}」は、あなた抜きで進みます。` : 'この時間の残りは使わずに、次へ進みます。', [{ label: 'まだここにいる' }, { label: '進める' }]);
  if (i === 1) await next();
  game.busy = false;
}

// ---- 現代 ----
const NOW = { m_woman: ['ナオ', '友達', [-8.5, 4.6, .35], 0xff9ab0], m_man: ['柏木さん', '喫茶店の人', [-7, 4.1, 0], 0xc9a06a], m_elder: ['隣のおばあさん', '毎朝あいさつする人', [-5.5, 4.6, -.35], 0xb79ae0] };
function tint(actor, color) {
  for (const m of actor.meshes) if (/suit/.test(m.material.name)) { m.material = m.material.clone(); m.material.color.set(color); }
}
function modern(people) {
  clearScene(); where = 'modern'; engine.use('modern', 'modern'); if (signs) signs.visible = false;
  game.player = engine.actor('m_clerk', -8.9, 6.7, 2.6);
  for (const [model, turned] of people) {
    const [name, role, [x, z, yaw], color] = NOW[model];
    const a = engine.actor(model, x, z, turned ? Math.PI : yaw); actors[model] = a; tint(a, color);
    nameTag(turned ? '？' : name, turned ? '知らない顔' : role, a);
  }
  engine.cam.fixed = { pos: new THREE.Vector3(-5.6, 2.1, 9.8), look: new THREE.Vector3(-7.2, 2.0, 4.4) };
  engine.camera.position.copy(engine.cam.fixed.pos);
}
async function ending() {
  game.busy = true; store.set(SAVE, null);
  const year = new Date().getFullYear(), three = [['m_woman', 'mei'], ['m_man', 'he'], ['m_elder', 'hai']];
  let sum, fut, voices, sent;
  await show.scene(false, async () => {
    // 軍艦を出すかは、ここまでの出来事で決まる。議会の採決は、あなたの知らせを受けたあと
    const send = G.future(S).war >= 2;
    await london('autumn', { send });
    await show.jump(1839, year, async () => { modern([]); $('#fade').classList.remove('on'); }, { label: '今へ戻る' });
    if (S.flags.confessed) await show.line('ハル（声）', '裁きが始まる前に、あなたを引き戻しました。');
    await show.line('ハル（声）', '戻る前に、一つだけ。');
    await show.line('ハル（声）', '元の歴史では、1840年の議会で、戦争を責める案が、たった9票の差で退けられました。');
    // 知らせられる話がない時は、選ばせない
    const list = G.evidenceList(S);
    if (list.length > 1) {
      await show.line('ハル（声）', 'その採決の前に、あなたが見たことを一つだけ、議会へ知らせられます。');
      sent = list[await game.menu('あなた', '戦争をするか決める議会に、何を知らせますか。', list.map((e) => ({ label: e.label, note: e.note })))];
    } else {
      await show.line('ハル（声）', '議会へ知らせられる話は、この旅では集まりませんでした。');
      sent = list[0];
    }
    S.flags.evidence = sent.id;
    fut = G.future(S); sum = G.summary(S);
    $('#talk').classList.remove('on');
    await london('vote', { send, war: fut.war >= 2 });
    const info = G.FUTURES[fut.id];

    // 写真が、ここまでの積み重ねどおりになる
    modern(three.map(([m]) => [m, false])); keepTags = true;
    show.photo('village', '旅の前に見た写真');
    await show.line('', '写真を開く。');
    $('#talk').classList.remove('on');
    await show.morphPhoto(info.name, 2.8, 'village', fut.id);
    await show.line('', fut.id === 'village' ? '写真は、静かな漁村のままだった。' : `写真に写っていたのは、「${info.name}」だった。`);
    await show.line('', info.line);
    await show.line('ハル（声）', 'こうなった理由を、順に言いますね。');
    for (const r of fut.reasons) await show.line('ハル（声）', `${r.text}。${r.there ? '' : 'あなたがいない間のことです。'}`);
    show.photo(null); $('#talk').classList.remove('on');
    await show.cause(`積み重ねると、「${info.name}」になる`, [['', chain(DEST[fut.id], { tone: fut.id === 'night' ? '' : 'changed' })]]);
    const forced = [...new Set(S.flags.reasons || [])];
    if (forced.length) await stage([['ハル（声）', `あなたは力を使いました。理由は「${forced.join('」「')}」でしたね。`]]);

    // 世界がどう変わったかを、遠い所から順に
    await show.line('ハル（声）', '香港の外は、どうなったのか。順に見ていきましょう。');
    $('#talk').classList.remove('on');
    await worldCards(fut.id, G.WORLD_KEYS.slice(0, 4));
    await worldCards(fut.id, G.WORLD_KEYS.slice(4), 4);
    signboard = textPlane(G.WORLD[fut.id].sign, 3.2, .62, { bg: '#17324a', fg: '#fff1c9' });
    signboard.position.set(-7.2, 3.0, 2.6); engine.scene.add(signboard);
    show.cut([-6.4, 2.1, 8.6], [-7.2, 2.3, 3.4]);
    await show.line('', `通りの旅行店には「${G.WORLD[fut.id].sign}」の看板が出ている。`);
    $('#talk').classList.remove('on');

    // 3人を一人ずつ確かめる
    const f = sum.fates;
    for (const [model, key] of three) {
      const a = actors[model], [name] = NOW[model];
      engine.cam.fixed = null; show.cut([a.pos.x + 1.2, 1.9, a.pos.z + 3.4], [a.pos.x, 1.2, a.pos.z]);
      await show.line('', `${name}は――`);
      $('#talk').classList.remove('on');
      if (f[key] === 'gone') {
        labels = labels.filter((l) => { if (l.actor !== a) return true; engine.scene.remove(l.s); return false; });
        await show.vanish(a);
      } else if (f[key] === 'changed') {
        await show.tween(.5, (k) => show.warp(Math.sin(k * Math.PI) * .7)); a.yaw = Math.PI; show.warpOff();
        labels = labels.filter((l) => { if (l.actor !== a) return true; engine.scene.remove(l.s); return false; }); nameTag('？', '知らない顔', a);
        await show.wait(.5);
      }
      await stage([['', G.ANCESTORS[key][f[key]][0]]]);
    }
    keepTags = false;
    const moved = Object.values(f).some((x) => x !== 'same');
    await show.line('ハル（声）', moved ? '広州の3人は、あなたの知り合いの、ご先祖さまでした。' : '言っていませんでしたが、あの3人は、知り合いのご先祖さまです。');
    await show.line('ハル（声）', '小梅はナオさんの。老何は柏木さんの。');
    await show.line('ハル（声）', '阿海は、隣のおばあさんの。');
    if (!moved) await show.line('ハル（声）', '3人とも、無事につながりました。');
    // 出会った人に、この先がどう残ったか。選ぶ場面ではなく、誰なのかを添えて順に聞く
    voices = endingVoices(fut);
    await show.line('ハル（声）', '最後に、あの町にいた人たちの、その後を聞いてください。');
    for (const v of voices) {
      ctx(v.about);
      await show.line(v.who, v.line, v.who ? 'あなた' : '');
      ctx('');
    }
    $('#talk').classList.remove('on');
  });
  finish(sum, fut, sent, voices);
}

/** 町にいた人の、その後の言葉。倒れた人や捕らえられた人は、語れないと伝える */
function endingVoices(fut) {
  const war = fut.war >= 2, silent = (id) => ['fell', 'arrested'].includes(S.gone[id]?.type);
  const one = (id, about, line) => (silent(id)
    ? { who: '', about, line: `${G.PEOPLE[id].name}は、その後を語れません。${S.gone[id].why}。` }
    : { who: G.PEOPLE[id].name, about, line });
  const boss = G.head(S), shore = S.events.shore;
  const villager = !shore ? [] : [shore.out === 'killed'
    ? { who: '', about: '尖沙咀の村の林維喜', line: '林維喜は、その後を語れません。水兵に打たれ、翌日に亡くなりました。' }
    : { who: '林維喜', about: '尖沙咀の村の人。あの日、浜にいた', line: war ? 'あの日は助かった。それでも、大きな船はまた来た。' : 'あの日の夜も、いつも通り飯を食べた。それがありがたい。' }];
  return [
    ...villager,
    one('thomas', 'トーマス。茶とアヘンを商っていた、英国の若い商人', G.confiscated(S)
      ? (war ? '取り上げられた荷の代金は、国が戦争で取り返してくれた。' : '取り上げられた荷の代金は、とうとう戻らなかった。')
      : (war ? '荷は一箱も取られなかった。それでも国は、戦争で港を手に入れてくれた。' : '荷は一箱も取られずに済んだ。商いは、前と同じように続いた。')),
    one('chen', '陳さん。税を銀で納めていた農民', '私は紅茶を、一度も見たことがない。それでも、税は重くなった。'),
    boss
      ? one(boss, `${G.PEOPLE[boss].name}。アヘンを取り締まった清の役人`, fut.id === 'lease' ? '法を守らせようとした国が、負けて港を貸すことになった。' : war ? '法を守らせようとした国が、負けて土地を失った。' : fut.smuggle >= 1 ? '戦はなかった。だが、毒は川を上り続けている。' : '戦はなかった。道理は、通じたのだろうか。')
      : { who: '', about: 'アヘンを取り締まった清の役人たち', line: '大臣も長官も倒れました。清の側の言い分を、伝える人はいません。' },
  ];
}

/** 結末の世界の札。一枚ずつ、押すと次へ */
async function worldCards(fut, keys, from = 0) {
  const box = $('#world');
  try {
    for (const [i, [key, title]] of keys.entries()) {
      const [kind, ...text] = G.WORLD[fut][key];
      box.querySelector('small').textContent = `そのあとの世界　${from + i + 1} / ${G.WORLD_KEYS.length}`;
      box.querySelector('h3').textContent = title;
      box.querySelector('.tag').textContent = kind;
      box.querySelector('div').replaceChildren(...text.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
      box.classList.remove('on'); void box.offsetWidth; box.classList.add('on');
      engine.sound.tone(262 + i * 40, .5, .06, 'sine');
      await show.waitTap(0);
    }
  } finally { box.classList.remove('on'); }
}

// ---- 結果 ----
function finish(sum, fut, sent, voices) {
  const runs = store.get(RUNS) || [], before = runs.at(-1);
  const now = { events: Object.fromEntries(sum.events.map((e) => [e.id, e.head])), fates: sum.fates, future: fut.id };
  store.set(RUNS, [...runs, now].slice(-30));
  const body = $('#end-body'); body.innerHTML = '';
  const add = (tag, text, cls) => { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; body.append(e); return e; };
  const tag = (el, text) => { const s = document.createElement('span'); s.className = 'tag'; s.textContent = text; el.append(s); };
  const info = G.FUTURES[fut.id];
  add('h3', 'あなたが持ち帰った香港');
  const c = add('canvas', '', 'future'); c.width = 1280; c.height = 720; show.drawPhoto(0, fut.id, fut.id, c);
  tag(add('div', `${info.name}：${info.line}`, 'ev'), info.kind);
  add('h3', 'こうなった理由');
  body.append(chain(DEST[fut.id], { tone: fut.id === 'night' ? '' : 'changed' }));
  add('div', '理由を押すと、途中の段が開く。', 'dim');
  for (const r of fut.reasons) { const d = add('details', '', 'why'), b = document.createElement('summary'), c = stepsOf(r, G.effectWords); b.textContent = `${r.text}（${r.there ? 'あなたが立ち会った' : 'あなたがいない間に起きた'}）`; d.append(b, chain(c.steps, { last: c.last || null })); }
  add('div', sent.effect ? `議会へ知らせたこと：${sent.label}` : '議会へは、何も知らせなかった。', 'ev');
  const world = G.WORLD[fut.id];
  add('h3', 'そのあとの世界');
  for (const [key, title] of G.WORLD_KEYS) { const [kind, ...text] = world[key]; const d = add('div', '', 'ev why'), b = document.createElement('b'); b.textContent = title; tag(b, kind); d.append(b, text.join('')); }
  add('div', `手に入ったもの：${world.gain}`, 'ev'); add('div', `失ったもの：${world.loss}`, 'ev');
  add('div', '「有力」は研究から言えること。「憶測」は、このゲームの見立て。', 'ev dim');
  if (S.flags.reasons?.length || S.flags.harmed) {
    add('h3', 'あなたが使った力');
    if (S.flags.reasons?.length) add('div', `理由：${[...new Set(S.flags.reasons)].join('、')}`, 'ev');
    const felled = Object.values(S.gone).filter((x) => ['あなたの力で倒れ、戻らなかった', '処分の浜で襲われて倒れた'].includes(x.why)).length + (S.flags.harmed || 0);
    add('div', `倒れて戻らなかった人：${felled}人。捕まった回数：${S.flags.arrests || 0}回。`, 'ev');
  }
  add('h3', 'あなたの3日間');
  for (const e of sum.events) {
    const d = add('div', `${e.day}　${e.title}：${e.head}`, 'ev'); tag(d, e.kind); tag(d, e.there ? '立ち会った' : e.out ? '町だけで進んだ' : '当事者がいない');
    const extra = (typeof e.instead === 'function' ? e.instead(S) : e.instead) || (e.out ? '' : e.text);
    if (extra) add('div', extra, 'ev dim');
  }
  add('h3', '知り合いの今');
  for (const k of ['mei', 'he', 'hai']) add('div', `${G.ANCESTORS[k].who}：${G.ANCESTORS[k][sum.fates[k]][1]}`, 'ev');
  if (sum.lost.length) { add('h3', '町から失われた人'); for (const l of sum.lost) add('div', `${l.name}：${l.why}`, 'ev'); }
  add('h3', '問いの答え');
  add('div', sum.chain.map((c) => (c.got ? c.text : `□（${c.from}から聞いていない）`)).join(' → '), 'ev');
  add('div', sum.chain.every((c) => c.got) ? 'お茶の代金は銀で払われた。その銀を取り戻すためのアヘンが清の銀を流し出し、村の税は重くなった。' : '抜けている所は、次の回で聞いて埋められる。', 'ev dim');
  add('h3', '町にいた人のその後');
  for (const v of voices) add('div', v.who ? `「${v.line}」　${v.about}` : v.line, 'ev');
  const found = new Set([...runs.map((r) => r.future), fut.id].filter((id) => G.FUTURES[id]));
  add('h3', `見つけた香港　${found.size} / ${Object.keys(G.FUTURES).length}`);
  add('div', Object.entries(G.FUTURES).map(([id, f]) => (found.has(id) ? f.name : '？？？')).join('　／　'), 'ev');
  if (before) {
    add('h3', '前の回と違ったところ');
    const diff = [...(G.FUTURES[before.future] && before.future !== fut.id ? [`香港：${G.FUTURES[before.future].name} → ${info.name}`] : []), ...sum.events.filter((e) => before.events[e.id] !== e.head).map((e) => (before.events[e.id] ? `${e.title}：${before.events[e.id]} → ${e.head}` : `${e.title}：${e.head}（前の回にはなかった出来事）`)), ...['mei', 'he', 'hai'].filter((k) => before.fates[k] !== sum.fates[k]).map((k) => `${G.ANCESTORS[k].who}：${G.ANCESTORS[k][before.fates[k]][1]} → ${G.ANCESTORS[k][sum.fates[k]][1]}`)];
    if (diff.length) for (const d of diff) add('div', d, 'ev'); else add('div', '同じ結末だった。違うやり方を試せる。', 'ev dim');
  }
  add('div', '戦争がよかったとは、このゲームは言わない。台詞は創作。「仮定」は史実でない道。', 'dim');
  $('#end-title').textContent = '広州から帰った';
  $('#end-src').replaceChildren(...[['アヘン戦争（世界史の窓）', 'https://www.y-history.net/appendix/wh1303-027.html'], ['中国の銀の流出（世界史の窓）', 'https://www.y-history.net/appendix/wh1303-017.html'], ['林則徐（世界史の窓）', 'https://www.y-history.net/appendix/wh1303-024.html'], ['林則徐の女王あて書簡 英訳', 'https://sourcebooks.web.fordham.edu/mod/1839lin2.asp']].map(([t, u]) => Object.assign(document.createElement('a'), { textContent: t, href: u, target: '_blank', rel: 'noopener' })));
  $('#end').classList.add('on');
}

// 映像の締めに見せる町
function townView() {
  clearScene(); where = 'canton'; engine.use('canton', 'winter'); signs.visible = true;
  for (const [id, x, z] of [['mei', 8, 7], ['chen', 9.6, 7.6], ['hai', -8, 12], ['howqua', -2, -4], ['lin', 1.5, -1], ['elliot', -20, 1], ['dent', -18.6, 1.6], ['he', 0, -2.6]]) engine.actor(G.PEOPLE[id].model, x, z, Math.random() * 6);
  for (let i = 0; i < 10; i++) engine.actor(['c_town', 'c_town2', 'c_townw'][i % 3], -16 + i * 3.1, 2 + (i % 4) * 1.7, i);
}

// ---- 読み込みと毎フレーム ----
function loop(now) {
  requestAnimationFrame(loop);
  const real = (now - last) / 1000, dt = Math.min(.05, real); last = now;
  show.update(Math.min(.1, real));
  if (C.globeOn) return globe.render(dt);
  const live = running && game.player;
  if (live) game.update(Math.min(.1, real));
  if (engine.cam.fixed && (running || show.cinema)) engine.updateCamera(game.player, dt);
  else if (live && where !== 'modern') engine.updateCamera(game.player, dt);
  else if (!running && !show.cinema) { const p = engine.map.anchors.shot2, l = engine.map.anchors.look2, t = now / 1000; engine.camera.position.set(p[0] + Math.sin(t * .08) * 3, p[1] + 2, p[2]); engine.camera.lookAt(...l); }
  placeLabels();
  engine.updateEffects(dt * show.worldScale, show.worldTime, live && where !== 'modern' ? game.player.pos : engine.camera.position);
  engine.render(dt);
}
async function boot() {
  const chars = [...new Set([...G.ORDER.map((id) => G.PEOPLE[id].model), ...EXTRA, ...MODERN, ...Object.values(G.OUTFITS).map((o) => o.model)])];
  await engine.load(['canton', 'modern', 'shore'], chars, (p) => { $('#load-bar i').style.width = `${p * 100}%`; });
  game = new Town(engine);
  show = new Show(engine);
  await show.ready;
  globe = new Globe(engine.renderer, await fetch('./assets/map/world.json').then((r) => r.json()));
  buildSigns();
  action = new Action({ engine, game });
  book = new Book($('#note'), portraits(engine, G.ORDER.map((id) => G.PEOPLE[id].model)));
  book.show = show; book.sound = engine.sound;
  C = { engine, game, show, globe, people: G.PEOPLE, globeOn: false, wantNext: false, props: null, tint, clear: clearScene, signs: (v) => { signs.visible = v; }, arriveZ: (place) => ARRIVE[place] ?? 2, townView, ctx };
  await engine.renderer.compileAsync(engine.scene, engine.camera);
  $('#load-bar').style.display = 'none'; for (const id of ['#btn-start', '#btn-pv', '#btn-book', '#btn-sound']) $(id).style.display = '';
  const saved = store.get(SAVE);
  if (saved?.v === 2 && !saved.over) $('#btn-continue').style.display = '';
  window.__GAME = {
    ready: true, engine, game, show, sim: G,
    state: () => S,
    onScreen, action,
    info: () => ({ where, busy: game.busy, day: S?.day, slot: S?.slot, pos: game.player ? [+game.player.pos.x.toFixed(1), +game.player.pos.z.toFixed(1)] : null, walking: !!game.player?.path, calls: engine.renderer.info.render.calls, tris: engine.renderer.info.render.triangles }),
  };
  requestAnimationFrame(loop);
}
async function start(saved) {
  $('#title').classList.remove('on'); $('#hud').classList.add('on'); engine.sound.start(); running = true; last = performance.now();
  S = saved || G.newGame(); game.facts.clear(); game.busy = true;
  if (saved) { scene('spawn'); await game.say([['', `${G.DAYS[S.day]}の${G.SLOTS[S.slot]}から続ける。`]]); }
  else {
    await pv(C); await prologue(C); await arrival(C);
    scene('spawn'); $('#btn-note').classList.add('new');
    game.toast(TOUCH ? '人を押すと話しかける。「手帳」で人物と関係を見られる' : '人をクリックすると話しかける。Nで手帳(人物と関係)');
  }
  game.busy = false;
}
/** 題名の画面から、背景の映像だけを見る */
async function watch() {
  const inGame = running, was = game.busy;
  engine.sound.start(); book.close(); game.busy = true;
  if (!inGame) $('#title').classList.remove('on'); else $('#hud').classList.remove('on');
  await pv(C);
  if (!inGame) { clearScene(); engine.use('canton', 'clear'); signs.visible = true; $('#title').classList.add('on'); }
  else { scene('spawn'); $('#hud').classList.add('on'); }
  game.busy = was;
}
const guard = (p) => p.catch((err) => { console.error(err); game.toast('進行が止まりました。再読み込みして「続きから」を選んでください。'); });
$('#btn-start').onclick = () => guard(start(null));
$('#btn-continue').onclick = () => guard(start(store.get(SAVE)));
$('#btn-pv').onclick = () => guard(watch());
$('#btn-book').onclick = () => book.open(S, 'people');
// 題名の画面で開いた時は、ここで音の出口を作って、選んだ音をすぐ聞けるようにする
$('#btn-sound').onclick = () => { engine.sound.start(); book.open(S, 'sound'); };
$('#note').addEventListener('click', (ev) => { if (ev.target.id === 'note-pv') guard(watch()); });
$('#btn-map').onclick = openMap;
$('#map-close').onclick = () => $('#map').classList.remove('on');
$('#btn-next').onclick = () => guard(waitTurn());
$('#btn-note').onclick = () => game?.toggleNote();
$('#btn-force').onclick = forceNearest;
$('#note-close').onclick = () => game?.toggleNote(false);
$('#prompt').onclick = () => guard(game.act());
$('#talk').addEventListener('click', (ev) => { if (!ev.target.closest('button')) show?.tap(); });
$('#end-again').onclick = () => location.reload();
$('#chapter').addEventListener('click', () => show?.tap());

addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase(); engine.keys.add(k);
  if (!show || ev.repeat) return;
  if (action?.active) { if (action.key(k)) ev.preventDefault(); return; }
  if (k === 'e' || k === ' ' || k === 'enter') { ev.preventDefault(); if (show.next || show.typing) return show.tap(); if (running && !show.cinema) guard(game.act()); }
  if (k === 'escape' && show.cinema) return show.skip();
  if (game.pick && /^[1-9]$/.test(k)) return game.pick(+k - 1);
  if (!running || show.cinema) return;
  if (k === 'm') { if ($('#map').classList.contains('on')) $('#map').classList.remove('on'); else openMap(); }
  if (k === 'n') game.toggleNote();
  if (k === 'escape') { game.toggleNote(false); $('#map').classList.remove('on'); }
});
addEventListener('keyup', (ev) => engine.keys.delete(ev.key.toLowerCase()));
addEventListener('blur', () => engine.keys.clear());

// 見回し(ドラッグ)と移動の丸
let look = null, move = null, press = null;
$('#view').addEventListener('pointerdown', (ev) => {
  press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: performance.now() };
  if (ev.pointerType === 'touch' && ev.clientX < innerWidth * .45 && !move) {
    move = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
    const s = $('#stick'); s.style.left = `${ev.clientX}px`; s.style.top = `${ev.clientY}px`; s.classList.add('on');
  } else if (!look) look = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
});
addEventListener('pointermove', (ev) => {
  if (move?.id === ev.pointerId) {
    let dx = (ev.clientX - move.x) / 52, dy = (ev.clientY - move.y) / 52; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
    engine.stick.x = dx; engine.stick.y = dy; $('#stick i').style.transform = `translate(${dx * 34}px, ${dy * 34}px)`;
  } else if (look?.id === ev.pointerId) {
    engine.cam.yaw -= (ev.clientX - look.x) * .0052; engine.cam.pitch = Math.max(-.32, Math.min(.9, engine.cam.pitch + (ev.clientY - look.y) * .0038));
    look.x = ev.clientX; look.y = ev.clientY;
  }
});
const release = (ev) => {
  if (move?.id === ev.pointerId) { move = null; engine.stick.x = engine.stick.y = 0; $('#stick').classList.remove('on'); $('#stick i').style.transform = ''; }
  if (look?.id === ev.pointerId) look = null;
};
addEventListener('pointerup', (ev) => {
  if (press?.id === ev.pointerId && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 9 && performance.now() - press.t < 450) tap(ev.clientX, ev.clientY);
  press = null; release(ev);
});
addEventListener('pointercancel', release);

boot().catch((err) => { console.error(err); $('#load-bar').textContent = '読み込みに失敗しました。再読み込みしてください。'; $('#load-bar').style.cssText = 'width:auto;height:auto;background:none'; });
