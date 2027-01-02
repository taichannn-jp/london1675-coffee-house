// はじまりの説明の画面。左に映像か人物、右に四角で囲った図、下に一言。どれも押すまで進まない。
import { chain } from './why.js';

const $ = (s) => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
export const face = (who) => `./assets/video/face_${who}.jpg`;

// 映像は一度だけ取り寄せる。手元のサーバーは部分読み込みに対応しないので、丸ごと受け取ってから流す
const films = new Map();
const film = (name) => {
  if (!films.has(name)) films.set(name, fetch(`./assets/video/${name}.mp4`).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then((b) => URL.createObjectURL(b)));
  return films.get(name);
};

export function storyboard(show) {
  const box = $('#story'), video = box.querySelector('video'), card = box.querySelector('.st-card'), fig = box.querySelector('.st-fig'), cap = box.querySelector('.st-cap');
  let now = null;
  const open = (mode) => { box.className = `on ${mode}`; };
  return {
    /** 左の枠に映像を流す */
    film(name) {
      open('film');
      if (now === name) return;
      now = name; video.removeAttribute('src'); video.load();
      film(name).then((url) => { if (now !== name) return; video.src = url; video.play().catch(() => {}); }).catch((e) => console.warn(`映像を読めない: ${name}`, e));
    },
    /** 右の枠の図。同じ見出しのまま段を足すと、下に伸びる */
    boxes(title, steps, { last = null, tone = '', note = '' } = {}) { fig.replaceChildren(el('h4', '', title), chain(steps, { last, tone })); if (note) fig.append(el('small', 'st-note', note)); },
    /** 右の枠に、好きな図を置く */
    figure(title, ...nodes) { fig.replaceChildren(el('h4', '', title), ...nodes); },
    /** 左の枠に人物を大きく出して、その人の言葉を聞く */
    async person({ who, name, note, to, line }) {
      open('card'); video.pause(); now = null;
      const img = el('img'); img.src = face(who); img.alt = name;
      const head = el('div', 'st-name'); head.append(el('b', '', name), el('small', '', note));
      card.replaceChildren(img, head, el('span', 'to', to === 'ひとりごと' ? '（ひとりごと）' : `（${to}に対して）`));
      show.e.sound.tone(330, .25, .04, 'triangle');
      await this.say(`「${line}」`);
    },
    /** 右の枠を空にする */
    bare() { fig.replaceChildren(); },
    /** 下の一言。押すまで残る */
    async say(text) {
      show.e.sound.tone(196, .4, .035, 'sine');
      show.type(cap, text, { speed: 30 });
      await show.waitTap(0);
    },
    close() { box.className = ''; video.pause(); now = null; cap.textContent = ''; fig.replaceChildren(); card.replaceChildren(); },
  };
}

/** 言い分ごとに四角で囲んだ図。groups は [見出し, [[顔, 名前], ...]] */
export function sides(groups) {
  const box = el('div', 'st-sides');
  for (const [title, people] of groups) {
    const g = el('div', 'side'); g.append(el('b', '', title));
    const row = el('div', 'faces');
    for (const [who, name] of people) { const s = el('span'), img = el('img'); img.src = face(who); img.alt = ''; s.append(img, name); row.append(s); }
    g.append(row); box.append(g);
  }
  return box;
}
