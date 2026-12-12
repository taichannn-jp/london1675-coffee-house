// Generated-video movie player: fullscreen clip(s) + subtitles, always skippable.
// Clips are published as <name>.mp4.b64 (push-files is text-only); locally the
// plain .mp4 is used as fallback.
const urlCache = new Map();

export async function resolveVideoUrl(src) {
  if (urlCache.has(src)) return urlCache.get(src);
  let url = src;
  try {
    const res = await fetch(`${src}.b64`);
    if (res.ok) {
      const b64 = (await res.text()).trim();
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      url = URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }));
    }
  } catch { /* fall back to plain mp4 */ }
  urlCache.set(src, url);
  return url;
}

let overlay = null;
function ensureOverlay() {
  if (overlay) return overlay;
  const style = document.createElement('style');
  style.textContent = `
    #gen-video-overlay{position:fixed;inset:0;background:#000;z-index:60;display:none}
    #gen-video-overlay.on{display:block}
    #gen-video-overlay video{width:100%;height:100%;object-fit:cover}
    #gen-video-overlay .gv-bar{position:absolute;left:0;right:0;height:8vh;background:#000;z-index:2}
    #gen-video-overlay .gv-top{top:0}#gen-video-overlay .gv-bottom{bottom:0}
    #gen-video-sub{position:absolute;left:50%;transform:translateX(-50%);bottom:9.5vh;width:min(760px,92vw);
      color:#f5efe2;z-index:3;text-align:center;pointer-events:none;
      font-size:clamp(14px,2vw,18px);line-height:1.5;letter-spacing:.04em;
      text-shadow:0 1px 3px rgba(0,0,0,.95),0 0 14px rgba(0,0,0,.8);opacity:0;transition:opacity .6s}
    #gen-video-sub.on{opacity:1}
    #gen-video-sub .gv-speaker{font-size:.8em;letter-spacing:.14em;color:#d8b46a;margin-right:.7em}
    #gen-video-start{position:absolute;inset:0;z-index:5;display:none;flex-direction:column;gap:14px;
      align-items:center;justify-content:center;background:#000;color:#f5efe2;cursor:pointer}
    #gen-video-start.on{display:flex}
    #gen-video-start .gv-start-main{font-size:clamp(18px,3vw,26px);letter-spacing:.3em;text-indent:.3em}
    #gen-video-start .gv-start-sub{font-size:13px;opacity:.65;letter-spacing:.18em}
    #gen-video-skip{position:absolute;right:18px;bottom:calc(8vh + 14px);z-index:4;background:rgba(255,255,255,.14);
      color:#fff;border:1px solid rgba(255,255,255,.4);border-radius:999px;padding:7px 16px;font-size:13px;cursor:pointer}
    #gen-video-title{position:absolute;left:50%;transform:translateX(-50%);top:11vh;z-index:3;color:#f5efe2;
      text-align:center;text-shadow:0 2px 14px rgba(0,0,0,.8);letter-spacing:.18em}
    #gen-video-title .t1{font-size:clamp(22px,4.5vw,42px);font-weight:700}
    #gen-video-title .t2{font-size:clamp(12px,2vw,16px);opacity:.9;margin-top:4px}
    #gen-video-flash{position:absolute;inset:0;background:#000;z-index:6;opacity:0;pointer-events:none}
    #gen-video-overlay.glitch video{filter:invert(.85) hue-rotate(90deg) saturate(2.4);transform:translateX(6px) scale(1.03)}
  `;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.id = 'gen-video-overlay';
  el.innerHTML = `
    <video playsinline preload="auto"></video>
    <div class="gv-bar gv-top"></div><div class="gv-bar gv-bottom"></div>
    <div id="gen-video-title"><div class="t1"></div><div class="t2"></div></div>
    <div id="gen-video-sub"></div>
    <div id="gen-video-flash"></div>
    <button id="gen-video-skip" type="button">スキップ (Space / Esc)</button>
    <div id="gen-video-start"><div class="gv-start-main">タップして開始</div><div class="gv-start-sub">音が出ます</div></div>`;
  document.body.appendChild(el);
  overlay = {
    el,
    video: el.querySelector('video'),
    sub: el.querySelector('#gen-video-sub'),
    skip: el.querySelector('#gen-video-skip'),
    title1: el.querySelector('#gen-video-title .t1'),
    title2: el.querySelector('#gen-video-title .t2'),
    start: el.querySelector('#gen-video-start'),
    flash: el.querySelector('#gen-video-flash'),
  };
  return overlay;
}

// clips: [{ src, title, subtitle, lines: [{at, speaker, text}] }]
export function playGeneratedVideo(clips, onDone, opts = {}) {
  const o = ensureOverlay();
  let idx = 0;
  let finished = false;
  let raf = 0;
  o.el.classList.add('on');
  window.__genVideoState = { playing: true, clip: 0 };

  const cleanup = () => {
    clearInterval(raf);
    o.video.pause();
    o.start.classList.remove('on');
    o.el.classList.remove('on');
    window.removeEventListener('keydown', onKey, true);
    o.skip.removeEventListener('click', skipAll);
    o.el.removeEventListener('click', onTap);
    window.__genVideoState = { playing: false, clip: idx };
  };
  const done = () => { if (finished) return; finished = true; cleanup(); onDone?.(); };
  const skipAll = (e) => { e?.stopPropagation?.(); done(); };
  const onTap = (e) => { if (e.target !== o.skip) done(); };
  const onKey = (e) => {
    if (['Space', 'Escape', 'Enter'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); done(); }
  };
  window.addEventListener('keydown', onKey, true);
  o.skip.addEventListener('click', skipAll);
  o.el.addEventListener('click', onTap);
  let started = false;
  const begin = (e) => {
    e?.stopPropagation?.();
    if (started || finished) return;
    started = true;
    o.start.classList.remove('on');
    playClip();
  };
  o.start.addEventListener('click', begin);

  const flickerCut = (strong) => new Promise((resolve) => {
    // 暗転・点滅カット: white flash -> black silence -> flicker -> next clip.
    const seq = strong
      ? [[0,'#fff',1],[70,'#000',1],[420,'#fff',.9],[480,'#000',1],[560,'#dfe8ff',.75],[620,'#000',1],[760,'#fff',.5],[820,'#000',0]]
      : [[0,'#000',1],[120,'#fff',.65],[180,'#000',1],[300,'#000',0]];
    o.video.pause();
    o.el.classList.add('glitch');
    for (const [ms, bg, op] of seq) setTimeout(() => { o.flash.style.background = bg; o.flash.style.opacity = op; }, ms);
    setTimeout(() => { o.el.classList.remove('glitch'); o.flash.style.opacity = 0; resolve(); }, strong ? 880 : 340);
  });
  const playClip = async () => {
    clearInterval(raf);
    if (finished) return;
    if (idx >= clips.length) { done(); return; }
    const clip = clips[idx];
    if (idx > 0 || clip.flickerBefore) await flickerCut(clip.flickerBefore === 'strong');
    if (finished) return;
    window.__genVideoState = { playing: true, clip: idx };
    o.title1.textContent = clip.title || '';
    o.title2.textContent = clip.subtitle || '';
    o.sub.innerHTML = '';
    o.video.src = await resolveVideoUrl(clip.src);
    o.video.currentTime = 0;
    o.video.muted = false; // tap-to-start gesture above unlocks sound
    o.video.play().catch(() => { o.video.muted = true; o.video.play().catch(() => {}); });
    if (clips[idx + 1]) resolveVideoUrl(clips[idx + 1].src).catch(() => {});
    const startWall = performance.now();
    const myIdx = idx;
    const tick = () => {
      if (finished || idx !== myIdx) return;
      const wall = (performance.now() - startWall) / 1000;
      const t = Math.max(o.video.currentTime, Math.min(wall, 9.2));
      const lines = clip.lines || [];
      let cur = null;
      for (const l of lines) if (t >= l.at) cur = l;
      const html = cur
        ? `${cur.speaker ? `<span class="gv-speaker">${cur.speaker}</span>` : ''}${cur.text}`
        : '';
      if (o.sub.innerHTML !== html) { o.sub.innerHTML = html; o.sub.classList.toggle('on', !!html); }
      if (o.video.ended || wall > 9.6 || (o.video.duration && o.video.currentTime >= o.video.duration - 0.05)) {
        idx += 1; playClip(); return;
      }
    };
    raf = setInterval(tick, 120);
  };
  o.video.onerror = () => { idx += 1; playClip(); };
  if (opts.autoStart) {
    started = true;
    playClip();
  } else {
    o.start.classList.add('on');
    window.__genVideoState = { playing: true, clip: 0, waitingStart: true };
  }
}
