// 手帳。聞いたこと、人物図鑑、関係図、背景の図。
import * as THREE from 'three';
import { Actor } from '../../js/engine.js';
import * as G from './sim.js';
import { SIDES, BIO, ABOVE, AT, LINKS, realTag } from './people.js';
import { BEDS, WALLA, LEVELS } from './soundscape.js';
import { chain as causeChain, stepsOf, DEST } from './why.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs, parent, text) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text !== undefined) e.textContent = text; parent?.append(e); return e; };

/** 人物の顔の絵を、読み込んだ模型から撮る */
export function portraits(engine, models, size = 160) {
  const r = engine.renderer, out = {}, scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(26, 1, .05, 10);
  scene.background = new THREE.Color('#d8c79f');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x6a5238, 2.2));
  const sun = new THREE.DirectionalLight(0xfff0dc, 1.8); sun.position.set(.6, 1.2, 1.4); scene.add(sun);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'), pr = r.getPixelRatio(), exposure = r.toneMappingExposure, head = new THREE.Vector3();
  r.toneMappingExposure = 1;
  for (const model of models) {
    const a = new Actor(engine.models[model], model); a.play('idle'); a.mixer.setTime(.3); scene.add(a.root); a.root.updateMatrixWorld(true);
    const bone = a.root.getObjectByName('head'); if (bone) bone.getWorldPosition(head); else head.set(0, 1.55, 0);
    cam.position.set(head.x + .1, head.y + .08, head.z + 1.0); cam.lookAt(head.x, head.y + .045, head.z);
    r.setViewport(0, 0, size, size); r.setScissor(0, 0, size, size); r.setScissorTest(true); r.render(scene, cam);
    g.drawImage(r.domElement, 0, r.domElement.height - size * pr, size * pr, size * pr, 0, 0, size, size);
    out[model] = c.toDataURL('image/jpeg', .86);
    scene.remove(a.root);
  }
  const full = r.getSize(new THREE.Vector2());
  r.setScissorTest(false); r.setViewport(0, 0, full.x, full.y); r.toneMappingExposure = exposure;
  return out;
}

// ---- 背景の図 ----
function arrow(root, [x1, y1], [x2, y2], color, label, [lx, ly], dash = false) {
  const a = Math.atan2(y2 - y1, x2 - x1);
  svg('line', { x1, y1, x2: x2 - Math.cos(a) * 6, y2: y2 - Math.sin(a) * 6, stroke: color, 'stroke-width': 4, ...(dash ? { 'stroke-dasharray': '7 5' } : {}) }, root);
  svg('path', { d: `M${x2} ${y2} L${x2 - 12 * Math.cos(a - .42)} ${y2 - 12 * Math.sin(a - .42)} L${x2 - 12 * Math.cos(a + .42)} ${y2 - 12 * Math.sin(a + .42)} Z`, fill: color }, root);
  svg('text', { x: lx, y: ly, class: 'lbl', fill: color }, root, label);
}
function box(root, x, y, w, h, color, title, sub) {
  svg('rect', { x, y, width: w, height: h, rx: 9, fill: '#fffaf0', stroke: color, 'stroke-width': 2.5 }, root);
  svg('text', { x: x + w / 2, y: y + (sub ? h / 2 - 2 : h / 2 + 5), class: 'ttl' }, root, title);
  if (sub) svg('text', { x: x + w / 2, y: y + h / 2 + 14, class: 'sub' }, root, sub);
}
/** 貿易の三角。step 1=茶と銀だけ、2=全部 */
export function triangle(step = 2) {
  const root = svg('svg', { viewBox: '0 0 360 270', class: 'fig' });
  box(root, 8, 14, 116, 52, '#4f86e0', 'イギリス', '茶が欲しい');
  box(root, 236, 14, 116, 52, '#d9642f', '清', '銀で税を集める');
  box(root, 122, 204, 116, 52, '#9a6ac8', 'インド', '英国の会社が支配');
  arrow(root, [236, 30], [124, 30], '#3f8f52', 'お茶', [180, 24]);
  arrow(root, [124, 52], [236, 52], '#6b7a94', '銀', [180, 70]);
  if (step > 1) {
    arrow(root, [52, 66], [140, 204], '#3a6fc0', '綿の布', [62, 144]);
    arrow(root, [218, 204], [308, 66], '#c2482f', 'アヘン', [300, 144]);
    arrow(root, [276, 66], [190, 204], '#6b7a94', '銀', [216, 126], true);
  }
  return root;
}
function chain(rows, color) {
  const root = svg('svg', { viewBox: `0 0 360 ${rows.length * 66 - 14}`, class: 'fig' });
  rows.forEach(([title, sub], i) => {
    box(root, 40, i * 66, 280, 48, color, title, sub);
    if (i) svg('path', { d: `M180 ${i * 66 - 16} v14 m-6 -6 l6 6 l6 -6`, stroke: color, 'stroke-width': 3, fill: 'none' }, root);
  });
  return root;
}
export const figQing = () => chain([['皇帝　道光帝', '北京にいる、いちばん上の人'], ['大臣と長官', '林則徐、鄧廷楨'], ['役人と兵', '町を取り締まる、川を守る'], ['町と村の人', '銅の銭で暮らし、税は銀で納める']], '#d9642f');
export const figBritain = () => chain([['女王　ヴィクトリア', '1837年に18歳で即位'], ['首相と議会', '政治を決める'], ['商人', '自由に売り買いしたい'], ['広州の監督官　エリオット', '商人をまとめ、守る']], '#4f86e0');
const YEARS = [['1757', '清が、欧米との貿易を広州だけにする'], ['1793', 'イギリスの使いが貿易を広げる願いを出し、断られる'], ['1833', '東インド会社だけが清と貿易する決まりをやめると決まる'], ['1837', 'ヴィクトリアが女王になる'], ['1839', '林則徐が広州でアヘンを取り上げる(このゲーム)'], ['1840', '議会で、戦争を責める案が9票差で退けられる'], ['1842', '南京条約。香港島がイギリスに渡る']];
const WORDS = [['アヘン', 'ケシの実から作る薬。吸うとやめられなくなる。清では禁じられていた。'], ['公行', '外国との取引を皇帝に許された、清の商人の組合。'], ['監督官', 'イギリス政府が広州に置いた、商人のまとめ役。'], ['大臣(欽差大臣)', '皇帝から特別な任務と力を任されて、現地へ行く役。'], ['銅銭と銀', '庶民がふだん使うのは銅の銭。税は銀の値で決まる。']];

export class Book {
  constructor(root, faces) {
    this.root = root; this.faces = faces; this.tab = 'notes'; this.pick = 'lin';
    this.body = root.querySelector('#note-body');
    for (const b of root.querySelectorAll('nav button')) b.onclick = () => { this.tab = b.dataset.tab; this.draw(); };
  }
  open(S, tab) { this.S = S; if (tab) this.tab = tab; this.root.classList.add('on'); this.draw(); }
  close() { this.root.classList.remove('on'); }
  draw() {
    for (const b of this.root.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === this.tab);
    this.body.replaceChildren();
    this[this.tab === 'sound' ? 'sound_' : this.tab]();
    this.root.querySelector('.paper').scrollTop = 0;
  }
  known(noteId) { return !noteId || !!this.S?.notes.some((n) => n.id === noteId); }
  linksOf(id) { return LINKS.filter((l) => (l[0] === id || l[1] === id) && this.known(l[3])); }
  person(id) { return id in ABOVE ? ABOVE[id] : { ...G.PEOPLE[id], ...BIO[id] }; }
  face(id) {
    if (id in ABOVE) return el('span', `face blank ${ABOVE[id].side}`, ABOVE[id].name[0]);
    const img = el('img', `face ${this.S?.gone[id] ? 'gone' : ''}`); img.src = this.faces[G.PEOPLE[id].model]; img.alt = G.PEOPLE[id].name; return img;
  }

  notes() {
    const S = this.S, add = (title, text) => { const d = el('div', 'memo'); d.append(el('b', '', title), el('span', '', text)); this.body.append(d); };
    if (!S) return add('まだ何も書いていない', '町で人に話を聞くと、ここに残る。');
    add('町で確かめること：お茶の代金と村の税は、どうつながるのか', G.CHAIN.map(([id, text, from], i) => `${i + 1}. ${this.known(id) ? text : `まだ聞いていない（${from}が知っていそう）`}`).join('\n'));
    for (const x of [...S.notes].reverse()) add(`${x.title}［${x.kind}］`, x.text);
    for (const r of G.rumorList(S)) add('町の噂', `「${r.text}」　知っている人：${r.knows.join('、') || 'まだいない'}`);
  }

  people() {
    this.body.append(el('p', 'lead', '立場ごとに並べた。顔を押すと、くわしく出る。'));
    for (const [side, info] of Object.entries(SIDES)) {
      const h = el('h3', 'side', info.name); h.style.borderColor = info.color; h.append(el('small', '', info.aim));
      const grid = el('div', 'cards');
      for (const id of G.ORDER.filter((k) => BIO[k].side === side)) {
        const p = this.person(id), card = el('button', 'pcard'), gone = this.S?.gone[id];
        const text = el('div'); text.append(el('b', '', p.name), el('i', '', p.role), el('span', '', p.line));
        const more = el('div', 'more');
        more.append(el('p', '', `守りたいもの：${p.want}`), el('p', '', `${realTag(id)}　${this.S?.met[id] ? '会った' : 'まだ会っていない'}`));
        if (gone) more.append(el('p', 'lost', `もう町にいない。${gone.why}`));
        for (const [a, b, what] of this.linksOf(id)) more.append(el('p', 'rel', `${this.person(a).name} → ${this.person(b).name}：${what}`));
        card.append(this.face(id), text, more); card.onclick = () => card.classList.toggle('open'); grid.append(card);
      }
      this.body.append(h, grid);
    }
  }

  relations() {
    const hidden = LINKS.filter((l) => l[3] && !this.known(l[3])).length;
    this.body.append(el('p', 'lead', `人を押すと、その人のつながりが出る。町で知ると増える線が、あと${hidden}本ある。`));
    const root = svg('svg', { viewBox: '0 0 360 600', class: 'web' });
    const near = new Set([this.pick]);
    for (const [a, b] of this.linksOf(this.pick)) { near.add(a); near.add(b); }
    for (const [a, b, , secret] of LINKS.filter((l) => this.known(l[3]))) {
      const on = a === this.pick || b === this.pick;
      svg('line', { x1: AT[a][0], y1: AT[a][1], x2: AT[b][0], y2: AT[b][1], class: `edge${on ? ' on' : ''}${secret ? ' secret' : ''}` }, root);
    }
    for (const [id, [x, y]] of Object.entries(AT)) {
      const p = this.person(id), side = SIDES[p.side], g = svg('g', { class: `node${near.has(id) ? '' : ' far'}`, tabindex: 0, 'data-id': id }, root);
      svg('circle', { cx: x, cy: y, r: id === this.pick ? 25 : 21, fill: '#fffaf0', stroke: side.color, 'stroke-width': id === this.pick ? 5 : 3 }, g);
      if (id in ABOVE) svg('text', { x, y: y + 6, class: 'ttl' }, g, p.name[0]);
      else {
        const clip = svg('clipPath', { id: `c-${id}` }, g); svg('circle', { cx: x, cy: y, r: 19 }, clip);
        svg('image', { href: this.faces[G.PEOPLE[id].model], x: x - 19, y: y - 19, width: 38, height: 38, 'clip-path': `url(#c-${id})`, ...(this.S?.gone[id] ? { opacity: .3 } : {}) }, g);
      }
      svg('text', { x, y: y + 36, class: 'name' }, g, p.name);
      g.addEventListener('click', () => { this.pick = id; const top = this.root.querySelector('.paper').scrollTop; this.draw(); this.root.querySelector('.paper').scrollTop = top; });
    }
    const info = el('div', 'picked'), p = this.person(this.pick);
    const head = el('div', 'who'); const t = el('div'); t.append(el('b', '', p.name), el('span', '', p.line)); head.append(this.face(this.pick), t); info.append(head);
    for (const [a, b, what] of this.linksOf(this.pick)) info.append(el('p', 'rel', `${this.person(a).name} → ${this.person(b).name}：${what}`));
    const wrap = el('div', 'webwrap'); wrap.append(root, info); this.body.append(wrap);
  }

  /** 写真。香港がいまどこへ向かっているかと、その理由 */
  photo() {
    if (!this.S) return this.body.append(el('p', 'lead', '友達が撮った香港の写真。始めると、あなたの行動で行き先が変わる。'));
    const f = G.future(this.S), info = G.FUTURES[f.id];
    const c = el('canvas', 'future'); c.width = 640; c.height = 360; this.show.drawPhoto(0, f.id, f.id, c);
    this.body.append(el('p', 'lead', 'このまま進むと、写真はこうなる。出来事の結末や、町での行動で変わる。'), c, el('h3', 'side', `${info.name}［${info.kind}］`), el('p', 'lead', info.line));
    for (const [name, state] of G.gauges(f)) { const d = el('div', 'memo gauge'); d.append(el('b', '', name), el('span', '', state)); this.body.append(d); }
    this.body.append(el('h3', 'side', 'なぜ、この写真になるのか'), causeChain(DEST[f.id], { tone: f.id === 'night' ? '' : 'changed' }));
    this.body.append(el('h3', 'side', 'ここまでの理由'));
    if (!f.reasons.length) this.body.append(el('p', 'lead', 'まだ何も起きていない。何もしなければ、元の歴史の道を通る。'));
    for (const r of f.reasons) { const d = el('details', 'why'), c = stepsOf(r, G.effectWords); d.open = f.reasons.length < 3; d.append(el('summary', '', `${r.text}（${r.there ? '立ち会った' : 'あなたがいない間に起きた'}）`), causeChain(c.steps, { last: c.last || null })); this.body.append(d); }
  }

  /** 音の大きさと種類。押すとその場で変わり、次に開いた時も同じ */
  sound_() {
    const snd = this.sound, v = snd.settings;
    const row = (title, note, key, options) => {
      const box = el('div', 'soundrow'), list = el('div', 'opts');
      box.append(el('h3', 'side', title)); if (note) box.append(el('p', 'lead', note));
      for (const [value, label] of options) {
        const b = el('button', v[key] === value ? 'on' : '', label); b.dataset.key = key; b.dataset.value = value;
        b.onclick = () => { snd.choose(key, value); snd.tone(523, .25, .08, 'triangle'); const top = this.root.querySelector('.paper').scrollTop; this.draw(); this.root.querySelector('.paper').scrollTop = top; };
        list.append(b);
      }
      box.append(list); this.body.append(box);
    };
    const levels = LEVELS.map((label, i) => [i, label]);
    row('町の音', 'ずっと流れる音。', 'bed', Object.entries(BEDS));
    row('雑踏の種類', '実際の街で録った、人の行き交う音。', 'walla', Object.entries(WALLA));
    row('町の音の大きさ', '', 'amb', levels);
    row('効果音の大きさ', '足音、戦い、時が止まる場面などの音。', 'sfx', levels);
    row('台詞の文字の音', '文字が出るたびに鳴る、短い音。', 'typing', [[false, 'なし'], [true, 'あり']]);
  }

  back() {
    const h = (text) => this.body.append(el('h3', 'side', text));
    h('お金と物の流れ'); this.body.append(el('p', 'lead', 'はじめは、お茶と銀だけだった。銀が減って困ったイギリス側は、インドのアヘンを清へ運んだ。点線のように、銀が戻っていく。'), triangle(2));
    h('清という国'); this.body.append(el('p', 'lead', '満州の人が建てた王朝。19世紀の初めで、およそ4億人。'), figQing());
    h('そのころのイギリス'); this.body.append(el('p', 'lead', '工場と蒸気で物を大量に作る国になり、お茶を飲む習慣が広まっていた。'), figBritain());
    h('年の流れ'); for (const [y, t] of YEARS) { const d = el('div', 'memo'); d.append(el('b', '', `${y}年`), el('span', '', t)); this.body.append(d); }
    h('言葉'); for (const [w, t] of WORDS) { const d = el('div', 'memo'); d.append(el('b', '', w), el('span', '', t)); this.body.append(d); }
    const again = el('button', 'again', '背景の映像をもう一度見る'); again.id = 'note-pv'; this.body.append(again);
  }
}
