/**
 * 1675 London — Procedural Web Audio Engine
 * Zero external audio assets; unlocks cleanly on first user gesture.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambGain = null;
    this.ambFilter = null;
    this.unlocked = false;
    this.muted = false;
    this._stepCooldown = 0;
  }

  unlock() {
    if (this.unlocked) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.28;
        this.master.connect(this.ctx.destination);
        this._setupAmbience();
        this._setupBgm();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.unlocked = true;
    } catch {
      // Headless or audio-restricted browser
    }
  }

  _setupAmbience() {
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2) * 0.25;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    this.ambFilter = this.ctx.createBiquadFilter();
    this.ambFilter.type = 'lowpass';
    this.ambFilter.frequency.value = 420;

    this.ambGain = this.ctx.createGain();
    this.ambGain.gain.value = 0.08;

    src.connect(this.ambFilter);
    this.ambFilter.connect(this.ambGain);
    this.ambGain.connect(this.master);
    src.start();
  }

  // --- BGM: slow minor-key string pad + sparse harpsichord-like plucks.
  // Mood follows setAmbience: indoors = warmer/brighter, high tension =
  // darker chord and sparser, lower plucks. No external assets.
  _setupBgm() {
    this.bgmGain = this.ctx.createGain();
    this.bgmGain.gain.value = 0.0;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    this.bgmFilter = lp;
    this.bgmGain.connect(lp); lp.connect(this.master);
    this.bgmGain.gain.setTargetAtTime(0.16, this.ctx.currentTime, 2.5);
    this._bgmMood = 'street';
    this._bgmChordIdx = 0;
    this._bgmTimer = setInterval(() => this._bgmBar(), 4200);
    this._bgmBar();
  }

  _bgmBar() {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + 0.05;
    // D minor progression: Dm - Bb - F - A / tension: Dm - Gm - Dm - A
    const prog = this._bgmMood === 'tension'
      ? [[146.83, 220.0, 293.66], [196.0, 233.08, 293.66], [146.83, 220.0, 349.23], [110.0, 220.0, 277.18]]
      : [[146.83, 220.0, 293.66], [116.54, 174.61, 293.66], [174.61, 220.0, 349.23], [110.0, 164.81, 277.18]];
    const chord = prog[this._bgmChordIdx % prog.length];
    this._bgmChordIdx++;
    for (const f of chord) {
      for (const det of [-4, 3]) {
        const o = this.ctx.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.028, t + 1.6);
        g.gain.setValueAtTime(0.028, t + 3.0);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 4.6);
        o.connect(g); g.connect(this.bgmGain);
        o.start(t); o.stop(t + 4.7);
      }
    }
    // sparse pluck melody (harpsichord-like), pentatonic over D minor
    const scale = [293.66, 349.23, 392.0, 440.0, 523.25, 587.33];
    const n = this._bgmMood === 'tension' ? 1 : 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const at = t + 0.6 + i * 1.35 + Math.random() * 0.3;
      const f = scale[Math.floor(Math.random() * scale.length)] * (this._bgmMood === 'tension' ? 0.5 : 1);
      const o = this.ctx.createOscillator();
      o.type = 'triangle'; o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(0.05, at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
      o.connect(g); g.connect(this.bgmGain);
      o.start(at); o.stop(at + 1.2);
    }
  }

  setBgmMood(mood) { this._bgmMood = mood; }

  setAmbience(indoors, tensionBand = 'low') {
    this._bgmMood = tensionBand === 'high' ? 'tension' : (indoors ? 'indoors' : 'street');
    if (this.bgmFilter) this.bgmFilter.frequency.setTargetAtTime(indoors ? 1300 : 900, this.ctx.currentTime, 0.6);
    if (!this.ctx || !this.ambFilter || !this.ambGain) return;
    const now = this.ctx.currentTime;
    const freq = indoors ? 360 : (tensionBand === 'high' ? 680 : 520);
    const gain = indoors ? 0.11 : 0.07;
    this.ambFilter.frequency.setTargetAtTime(freq, now, 0.4);
    this.ambGain.gain.setTargetAtTime(gain, now, 0.4);
  }

  playFootstep(surface = 'stone') {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;
    if (now < this._stepCooldown) return;
    this._stepCooldown = now + 0.32;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = surface === 'wood' ? 115 + Math.random() * 25 : 195 + Math.random() * 35;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.07);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  playPaper() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;
    const len = Math.floor(this.ctx.sampleRate * 0.12);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(now);
  }

  playRecord() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.07);
      gain.gain.setValueAtTime(0.001, now + idx * 0.07);
      gain.gain.linearRampToValueAtTime(0.14, now + idx * 0.07 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.07 + 0.28);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + idx * 0.07);
      osc.stop(now + idx * 0.07 + 0.30);
    });
  }

  playConnect() {
    if (!this.ctx || !this.unlocked || this.muted) return;
    const now = this.ctx.currentTime;
    [440, 554.37, 659.25, 880].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.001, now + idx * 0.055);
      gain.gain.linearRampToValueAtTime(0.16, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.055 + 0.45);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.48);
    });
  }

  playBell() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    for (const [f, g] of [[392, 0.16], [587, 0.08], [784, 0.05]]) {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const gn = this.ctx.createGain();
      gn.gain.setValueAtTime(g, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);
      o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + 2.5);
    }
  }
  playAlarm() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const o = this.ctx.createOscillator(); o.type = 'square'; o.frequency.value = 880;
      const gn = this.ctx.createGain();
      gn.gain.setValueAtTime(0.05, t + i * 0.28); gn.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.28 + 0.2);
      o.connect(gn); gn.connect(this.master); o.start(t + i * 0.28); o.stop(t + i * 0.28 + 0.22);
    }
  }
  setSilence(on) {
    if (!this.ctx || !this.ambGain) return;
    this.ambGain.gain.setTargetAtTime(on ? 0.0 : 0.08, this.ctx.currentTime, 0.08);
  }
}
