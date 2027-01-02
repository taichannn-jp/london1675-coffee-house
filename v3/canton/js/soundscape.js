// 町の音。穏やかな海と、人の雑踏。大きさと種類は手帳の「音」で選ぶ。
// 8時代版の Sound(風に近いざわめき)は使わず、環境音と効果音の出口を分けて作り直す。
import { Sound } from '../../js/engine.js';

const KEY = 'canton-sound';
export const BEDS = { both: '海と雑踏', sea: '海だけ', crowd: '雑踏だけ' };
export const WALLA = { china: '中国の町の通り', walk: '静かめの歩行者の通り', busy: '人の多い通り' };
const CROWD_GAIN = .35;
export const LEVELS = ['なし', '小', '中', '大'];
const AMB = [0, .55, 1, 1.7], SFX = [0, .4, .7, 1];
export const DEFAULTS = { bed: 'both', walla: 'china', amb: 1, sfx: 1, typing: false };
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export class Soundscape extends Sound {
  constructor() { super(); this.prefs = { ...DEFAULTS, ...load() }; }
  get settings() { return this.prefs; }
  choose(key, value) {
    this.prefs[key] = value;
    try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* 保存できない環境では、この回だけ効く */ }
    this.apply();
    if (key === 'walla' && this.ctx) this.crowdBed();
  }
  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    this.build(new AudioContext());
  }
  /** 出口は2つ。効果音は master → sfxOut、環境音は air → ambOut。時が止まる場面は master と air を絞る */
  build(c) {
    this.ctx = c;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0, last = 0; i < d.length; i++) { last = last * .6 + (Math.random() * 2 - 1) * .4; d[i] = last; }
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    this.sfxOut = gain(1, c.destination); this.ambOut = gain(1, c.destination);
    this.master = gain(1, this.sfxOut); this.air = gain(1, this.ambOut);
    this.beds = { sea: gain(1, this.air), crowd: gain(1, this.air) };
    this.sea(); this.apply(); this.crowdBed();
  }
  /** 穏やかな海。低い波の音が、ゆっくり寄せて引く */
  sea() {
    const c = this.ctx, long = c.createBuffer(1, c.sampleRate * 11, c.sampleRate), d = long.getChannelData(0);
    for (let i = 0, last = 0; i < d.length; i++) { last = last * .86 + (Math.random() * 2 - 1) * .14; d[i] = last * 2.2; }
    const layer = (type, freq, q, vol, rate, depth, at) => {
      const s = c.createBufferSource(); s.buffer = long; s.loop = true;
      const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = vol;
      const lfo = c.createOscillator(); lfo.frequency.value = rate;
      const lg = c.createGain(); lg.gain.value = depth; lfo.connect(lg).connect(g.gain); lfo.start(c.currentTime + at);
      s.connect(f).connect(g).connect(this.beds.sea); s.start(0, Math.random() * 10);
    };
    layer('lowpass', 380, .5, .085, .11, .06, 0);        // 寄せる波
    layer('lowpass', 250, .5, .05, .071, .035, 1.7);     // 間の違う波を重ねて、同じ繰り返しに聞こえなくする
    layer('bandpass', 1300, .7, .01, .11, .009, 1.1);    // 砂を引く泡の音
  }
  /** 人の雑踏は、実際の街で録った音(出典は assets/audio/出典.md)。選び直すと、その場で差し替える */
  crowdBed() {
    const c = this.ctx, name = WALLA[this.prefs.walla] ? this.prefs.walla : DEFAULTS.walla;
    if (this.playing === name) return;
    this.playing = name;
    this.loops ||= {};
    this.loops[name] ||= fetch(`./assets/audio/crowd_${name}.m4a`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((a) => c.decodeAudioData(a));
    this.loops[name].then((buf) => {
      if (this.playing !== name) return;
      this.crowdSource?.stop();
      const s = c.createBufferSource(), g = c.createGain();
      s.buffer = buf; s.loop = true; s.loopStart = .25; s.loopEnd = .25 + 45;   // 前後の余白は、つなぎ目をなくすため
      g.gain.setValueAtTime(0, c.currentTime); g.gain.linearRampToValueAtTime(CROWD_GAIN, c.currentTime + 1.2);
      s.connect(g).connect(this.beds.crowd); s.start(0, .25); this.crowdSource = s;
    }).catch((e) => { delete this.loops[name]; this.playing = null; console.warn(`雑踏の音を読めない: ${name}`, e); });
  }
  apply() {
    if (!this.ctx) return;
    const v = this.prefs;
    this.sfxOut.gain.value = SFX[v.sfx] ?? SFX[1]; this.ambOut.gain.value = AMB[v.amb] ?? AMB[1];
    this.beds.sea.gain.value = v.bed === 'crowd' ? 0 : 1; this.beds.crowd.gain.value = v.bed === 'sea' ? 0 : 1;
  }
}
