// 背景を説明する地球儀。陸の形は Natural Earth (パブリックドメイン)。色を塗った範囲はおおよそ。
import * as THREE from 'three';

const R = 1;
export const PLACE = { london: [-.1, 51.5], canton: [113.3, 23.1], beijing: [116.4, 39.9], calcutta: [88.4, 22.6], qing: [103, 35], britain: [-2, 54], india: [79, 22] };
const vec = (lon, lat, r = R) => {
  const phi = (lon + 180) / 360 * Math.PI * 2, t = lat * Math.PI / 180;
  return new THREE.Vector3(-Math.cos(phi) * Math.cos(t) * r, Math.sin(t) * r, Math.sin(phi) * Math.cos(t) * r);
};
// 帆船の道。喜望峰とマラッカを回る(スエズ運河はまだ無い)
const CHINA_SEA = [[106, -6], [110, 6], [113.6, 16], [113.3, 23.1]];
const CAPE = [[-.1, 50], [-12, 45], [-20, 28], [-22, 8], [-8, -18], [18, -38], [45, -36]];
export const ROUTES = {
  tea: [[113.3, 23.1], [113.6, 16], [110, 6], [106, -6], [75, -28], [45, -36], [18, -38], [-8, -18], [-22, 8], [-20, 28], [-12, 45], [-.1, 51.5]],
  silver: [...CAPE, [78, -26], ...CHINA_SEA],
  cloth: [...CAPE, [70, -18], [84, 2], [88.4, 21]],
  opium: [[88.4, 21], [90, 12], [96, 6], [103.8, 1.3], [110, 8], [113.6, 16], [113.3, 23.1]],
  drain: [[113.3, 23.1], ...CHINA_SEA.slice(0, 3).reverse(), [78, -26], ...CAPE.slice().reverse()],
  // 手紙の道。インドから紅海、エジプトの陸を越えて地中海へ(おおよそ)
  mail: [[113.3, 23.1], [113.6, 16], [110, 6], [103.8, 1.3], [95, 6], [80, 5], [60, 12], [45, 12], [38, 20], [32.5, 29.9], [30, 31.3], [18, 35], [5, 37.5], [-6, 36], [-10, 43], [-.1, 51.5]],
  fleet: [...CAPE, [78, -26], ...CHINA_SEA],
  fleetIndia: [[88.4, 21], [90, 12], [96, 6], [103.8, 1.3], [110, 8], [113.6, 16], [113.3, 23.1]],
};
const COLOR = { tea: '#7fd08a', silver: '#e8eefc', cloth: '#8fc4ff', opium: '#e8806a', drain: '#ffffff', mail: '#ffe3a6', fleet: '#ff8a70', fleetIndia: '#ff8a70' };
const NAME = { tea: 'お茶', silver: '銀', cloth: '綿の布', opium: 'アヘン', drain: '銀', mail: '手紙', fleet: '軍艦', fleetIndia: '軍艦' };

/** 地球の上を進む小さな帆船。船首は +y、上は +z */
function boat(color) {
  const g = new THREE.Group(), wood = new THREE.MeshBasicMaterial({ color: 0x8a5a30, toneMapped: false }), cloth = new THREE.MeshBasicMaterial({ color: 0xfff2d8, side: THREE.DoubleSide, toneMapped: false });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(.028, .075, .016), wood); g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(.016, .03, 4), wood); bow.position.y = .05; g.add(bow);
  for (const [y, h] of [[.018, .058], [-.022, .048]]) {
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(.048, h * .7), cloth); sail.rotation.x = Math.PI / 2; sail.position.set(0, y, h * .7); g.add(sail);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(.004, .004, h * 1.1), wood); mast.position.set(0, y, h * .55); g.add(mast);
  }
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(.022, .012), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, toneMapped: false })); flag.rotation.x = Math.PI / 2; flag.position.set(.011, .018, .07); g.add(flag);
  return g;
}

function sprite(text, { size = 46, fg = '#fff4d8', bg = 'rgba(18,12,8,.82)', scale = .0022 } = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), font = `700 ${size}px "Hiragino Mincho ProN",serif`;
  g.font = font; c.width = Math.ceil(g.measureText(text).width) + 34; c.height = size + 30;
  g.fillStyle = bg; g.beginPath(); g.roundRect(0, 0, c.width, c.height, 14); g.fill();
  g.font = font; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, toneMapped: false, depthWrite: false }));
  s.scale.set(c.width * scale, c.height * scale, 1); s.renderOrder = 5;
  return s;
}

export class Globe {
  constructor(renderer, data) {
    this.r = renderer; this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(34, 1, .1, 50);
    this.scene.background = new THREE.Color('#060a14');
    this.group = new THREE.Group(); this.scene.add(this.group);
    this.canvas = document.createElement('canvas'); this.canvas.width = 2048; this.canvas.height = 1024; this.data = data;
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.paint(null);
    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(R, 72, 48), new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false })));
    const halo = new THREE.Mesh(new THREE.SphereGeometry(R * 1.09, 48, 32), new THREE.ShaderMaterial({
      transparent: true, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 n; void main(){ n = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 n; void main(){ float k = pow(clamp(dot(n, vec3(0.,0.,-1.)) * 2.4, 0., 1.), 2.0); gl_FragColor = vec4(.36, .58, 1.0, k * .55); }',
    }));
    this.scene.add(halo);
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(14 + (i % 9)); p.set([v.x, v.y, -Math.abs(v.z)], i * 3); }
    const stars = new THREE.BufferGeometry(); stars.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ color: 0x9fb0d0, size: .05 })));
    this.labels = {}; this.arrows = {}; this.pins = [];
    this.want = { lon: 60, lat: 20, dist: 4.4, x: 0, y: 0 }; this.now = { ...this.want, lon: -40 };
    this.time = 0;
  }
  paint(focus) {
    const g = this.canvas.getContext('2d'), W = 2048, H = 1024;
    const xy = ([lon, lat]) => [(lon + 180) / 360 * W, (90 - lat) / 180 * H];
    const fill = (rings) => { for (const ring of rings) { g.beginPath(); ring.forEach((q, i) => { const [x, y] = xy(q); i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.fill(); g.stroke(); } };
    g.fillStyle = '#16335a'; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(160,200,255,.12)'; g.lineWidth = 2;
    for (let x = 0; x <= W; x += W / 24) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y <= H; y += H / 12) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.fillStyle = '#b9a67c'; g.strokeStyle = '#6e5b38'; g.lineWidth = 1.5; fill(this.data.land);
    const tint = { qing: '#d9642f', britain: '#4f86e0', india: '#9a6ac8' };
    for (const [k, rings] of Object.entries(this.data.areas)) {
      g.fillStyle = !focus || focus.includes(k) ? tint[k] : '#8d7f62'; g.strokeStyle = g.fillStyle; g.lineWidth = k === 'britain' ? 7 : 2; fill(rings);
    }
    this.tex.needsUpdate = true;
  }
  /** 見る場所。lon, lat を正面にする */
  look(lon, lat, dist = 4.4) { Object.assign(this.want, { lon, lat, dist }); }
  label(id, text, at, opt) {
    if (this.labels[id]) return this.labels[id];
    const s = sprite(text, opt); s.position.copy(vec(at[0], at[1], R * 1.07)); s.userData.base = s.scale.clone(); this.group.add(s);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(.018, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false }));
    dot.position.copy(vec(at[0], at[1], R * 1.005)); this.group.add(dot); this.pins.push(dot);
    return (this.labels[id] = s);
  }
  /** 物の流れ。矢印が伸びて、荷の名前が行き来する */
  flow(kind, { height = .09, name = NAME[kind], ships = 0, dur = 1.6, limit = 1 } = {}) {
    if (this.arrows[kind]) return;
    const way = ROUTES[kind], pts = [];
    for (let i = 0; i + 1 < way.length; i++) {
      const a = vec(...way[i], 1), b = vec(...way[i + 1], 1), ang = a.angleTo(b), n = Math.max(3, Math.ceil(ang * 16));
      for (let k = i ? 1 : 0; k <= n; k++) pts.push(a.clone().lerp(b, k / n).normalize());
    }
    pts.forEach((p, i) => p.multiplyScalar(R * (1.012 + height * Math.sin(Math.PI * i / (pts.length - 1)))));
    const curve = new THREE.CatmullRomCurve3(pts), seg = 160, sides = 8;
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, seg, .0085, sides), new THREE.MeshBasicMaterial({ color: COLOR[kind], toneMapped: false }));
    const head = new THREE.Mesh(new THREE.ConeGeometry(.034, .085, 14), tube.material);
    const tag = sprite(name || ' ', { size: 40, fg: COLOR[kind], scale: .002 }); tag.visible = !!name;
    tube.geometry.setDrawRange(0, 0); this.group.add(tube, head, tag);
    const boats = Array.from({ length: ships }, () => boat(COLOR[kind])); for (const b of boats) this.group.add(b);
    head.visible = !ships;
    this.arrows[kind] = { curve, tube, head, tag, seg, sides, boats, dur, limit, name, k: 0, t: 0 };
  }
  /** 船や手紙が、どこまで進むか(0から1) */
  advance(kind, limit) { const a = this.arrows[kind]; if (a) a.limit = limit; }
  remove(kind) { const a = this.arrows[kind]; if (a) { this.group.remove(a.tube, a.head, a.tag, ...a.boats); a.tube.geometry.dispose(); delete this.arrows[kind]; } }
  dim(kind) { const a = this.arrows[kind]; if (a) { a.tube.material.transparent = true; a.tube.material.opacity = .28; a.tag.visible = false; } }
  clear() {
    for (const a of Object.values(this.arrows)) { this.group.remove(a.tube, a.head, a.tag, ...a.boats); a.tube.geometry.dispose(); }
    for (const s of [...Object.values(this.labels), ...this.pins]) this.group.remove(s);
    this.arrows = {}; this.labels = {}; this.pins = []; this.paint(null);
  }
  render(dt) {
    this.time += dt;
    const k = 1 - Math.exp(-dt * 2.6), n = this.now, w = this.want;
    for (const key of ['lon', 'lat', 'dist', 'x', 'y']) n[key] += (w[key] - n[key]) * k;
    this.group.rotation.set(n.lat * Math.PI / 180, Math.PI / 2 - (n.lon + 180) / 360 * Math.PI * 2 + Math.sin(this.time * .25) * .02, 0);
    const size = this.r.getSize(new THREE.Vector2()), asp = size.x / size.y;
    this.camera.aspect = asp;
    // 縦長の画面では、横幅に球が収まるまで離れる
    this.camera.position.set(0, 0, n.dist * (asp < 1 ? Math.max(1, .86 / asp) : 1));
    this.camera.setViewOffset(size.x, size.y, -n.x * size.x, -n.y * size.y, size.x, size.y);
    this.camera.updateProjectionMatrix();
    // 近づいた時は地名を小さくして、重なりを防ぐ
    const near = Math.max(.5, Math.min(1.05, (n.dist - 1) / 3.6));
    for (const s of Object.values(this.labels)) s.scale.copy(s.userData.base).multiplyScalar(near);
    for (const a of Object.values(this.arrows)) {
      a.k = Math.min(a.limit, a.k + dt / a.dur);
      a.tube.geometry.setDrawRange(0, Math.floor(a.k * a.seg) * a.sides * 6);
      const tip = a.curve.getPointAt(Math.max(.001, a.k)); a.head.position.copy(tip);
      a.head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.curve.getTangentAt(Math.max(.001, a.k)));
      a.boats.forEach((b, i) => {
        const u = Math.max(.001, a.k - i * .045), up = a.curve.getPointAt(u).clone(), ahead = a.curve.getTangentAt(u);
        const z = up.clone().normalize(), y = ahead.addScaledVector(z, -ahead.dot(z)).normalize(), x = y.clone().cross(z);
        b.position.copy(up).multiplyScalar(1.012); b.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
      });
      a.t = (a.t + dt * .16) % 1;
      // 荷の名は、着いたあとは道の上を行き来する。船や手紙は先頭に付け、着いたら地名と重なるので消す
      if (a.boats.length) a.tag.visible = !!a.name && a.k < .9;
      a.tag.position.copy(a.curve.getPointAt(Math.max(.001, a.boats.length || a.k < 1 ? a.k : a.t))).multiplyScalar(a.boats.length ? 1.1 : 1.05);
    }
    this.r.render(this.scene, this.camera);
  }
}
