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
        // Create BGM elements synchronously inside the user gesture so the
        // browser grants playback; sources are filled in asynchronously.
        this._bgmMood = 'street';
        this._bgmEls = { street: new Audio(), tension: new Audio() };
        for (const el of Object.values(this._bgmEls)) { el.loop = true; el.volume = 0; }
        this._armBgmRetry();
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

  // --- BGM: free-material orchestral tracks (Kevin MacLeod, CC BY 4.0,
  // incompetech.com). Street/indoors = "Heroic Age", tension = "Five Armies".
  // Files ship as .mp3.b64 text and are decoded at runtime.
  // Autoplay policy: the async fetch+decode of .mp3.b64 can finish after
  // the unlocking gesture expires, so play() gets rejected and BGM never
  // starts. Retry on every subsequent gesture until playback succeeds.
  _armBgmRetry() {
    if (this._bgmRetryArmed) return;
    this._bgmRetryArmed = true;
    const retry = () => {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      this._bgmApply();
    };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
      window.addEventListener(ev, retry, { passive: true });
    }
    this._bgmRetryOff = () => {
      for (const ev of ['pointerdown', 'keydown', 'touchstart']) {
        window.removeEventListener(ev, retry);
      }
      this._bgmRetryArmed = false;
    };
  }

  async _setupBgm() {
    if (!this._bgmEls) { this._bgmMood = 'street'; this._bgmEls = {}; }
    for (const [mood, file] of [['street', 'bgm-street'], ['tension', 'bgm-tension']]) {
      try {
        const res = await fetch(`./assets/audio/${file}.mp3.b64`);
        if (!res.ok) continue;
        const b64 = (await res.text()).trim();
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
        const el = this._bgmEls[mood] || new Audio();
        el.loop = true; el.volume = 0;
        el.src = url;
        this._bgmEls[mood] = el;
      } catch { /* BGM is optional */ }
    }
    this._bgmApply();
  }

  _bgmApply() {
    if (!this._bgmEls) return;
    const target = this._bgmMood === 'tension' ? 'tension' : 'street';
    for (const [mood, el] of Object.entries(this._bgmEls)) {
      if (mood === target) {
        if (el.src && el.paused) {
          el.play().then(() => this._bgmRetryOff?.()).catch(() => this._armBgmRetry());
        }
        this._fadeEl(el, this.muted ? 0 : 0.32);
      } else {
        this._fadeEl(el, 0, () => el.pause());
      }
    }
  }

  _fadeEl(el, to, done) {
    const from = el.volume, t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 1800);
      el.volume = Math.min(1, Math.max(0, from + (to - from) * k));
      if (k < 1) requestAnimationFrame(step);
      else if (done) done();
    };
    requestAnimationFrame(step);
  }

  setBgmMood(mood) {
    if (this._bgmMood === mood) return;
    this._bgmMood = mood;
    this._bgmApply();
  }

  setAmbience(indoors, tensionBand = 'low') {
    this.setBgmMood(tensionBand === 'high' ? 'tension' : 'street');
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
