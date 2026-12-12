import * as THREE from 'three';

/**
 * Phase 2 districts, built procedurally from the shared WebP textures and
 * existing Blender props: print alley, Thames wharf & market, Whitehall
 * Palace, tavern & tenements, the modern prologue street, plus the
 * crisis / ending prop groups that the story toggles.
 */

function canvasTexture(draw, w = 512, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function signTexture(lines, opts = {}) {
  return canvasTexture((g, w, h) => {
    g.fillStyle = opts.bg || '#e7dac0'; g.fillRect(0, 0, w, h);
    g.strokeStyle = opts.border || '#5e4630'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = opts.fg || '#2a1e12'; g.textAlign = 'center';
    const n = lines.length;
    lines.forEach((line, i) => {
      g.font = `bold ${i === 0 ? 54 : 38}px sans-serif`;
      g.fillText(line, w / 2, h * (0.5 + (i - (n - 1) / 2) * 0.24) + 18);
    });
  });
}

export function buildDistricts(ctx) {
  const { scene, loaded, manager, colliders, instGroups, createThreeLOD } = ctx;
  const group = new THREE.Group();
  group.name = 'Districts';
  scene.add(group);

  const texLoader = new THREE.TextureLoader(manager);
  const tex = (name, rx = 1, ry = 1) => {
    const t = texLoader.load(`./assets/textures/${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const M = {
    brick: new THREE.MeshStandardMaterial({ map: tex('brick_albedo', 2, 2), roughness: 0.92 }),
    plaster: new THREE.MeshStandardMaterial({ map: tex('plaster_albedo', 2, 2), roughness: 0.95 }),
    stone: new THREE.MeshStandardMaterial({ map: tex('stone_albedo', 3, 3), roughness: 0.9 }),
    wood: new THREE.MeshStandardMaterial({ map: tex('wood_albedo', 1, 1), roughness: 0.88 }),
    woodDark: new THREE.MeshStandardMaterial({ map: tex('wood_albedo', 1, 1), color: 0x8a6a4a, roughness: 0.9 }),
    slate: new THREE.MeshStandardMaterial({ map: tex('slate_albedo', 2, 2), roughness: 0.85 }),
    cobble: new THREE.MeshStandardMaterial({ map: tex('cobble_wet_albedo', 14, 14), roughness: 0.55 }),
    ground: new THREE.MeshStandardMaterial({ map: tex('cobble_wet_albedo', 60, 90), color: 0x6d6a63, roughness: 0.95 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 0.95 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.55, metalness: 0.55 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xa87c2e, roughness: 0.4, metalness: 0.7 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1e3a44, roughness: 0.18, metalness: 0.1 }),
    sail: new THREE.MeshStandardMaterial({ color: 0xd8cdb2, roughness: 0.95, side: THREE.DoubleSide }),
    litWindow: new THREE.MeshStandardMaterial({ color: 0xffc06a, emissive: 0xff9a3c, emissiveIntensity: 0.85 }),
    darkWindow: new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.3 }),
    modernWall: new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.9 }),
    modernDark: new THREE.MeshStandardMaterial({ color: 0x565d64, roughness: 0.9 }),
    shutter: new THREE.MeshStandardMaterial({ color: 0x7d848c, roughness: 0.6, metalness: 0.35 }),
    red: new THREE.MeshStandardMaterial({ color: 0x7a2620, roughness: 0.85 }),
    green: new THREE.MeshStandardMaterial({ color: 0x39543c, roughness: 0.85 }),
    fire: new THREE.MeshStandardMaterial({ color: 0xff7a26, emissive: 0xff5a00, emissiveIntensity: 1.6 }),
  };

  const boxGeoCache = new Map();
  function box(parent, mat, w, h, d, x, y, z, ry = 0, collide = false) {
    const key = `${w}|${h}|${d}`;
    if (!boxGeoCache.has(key)) boxGeoCache.set(key, new THREE.BoxGeometry(w, h, d));
    const m = new THREE.Mesh(boxGeoCache.get(key), mat);
    m.position.set(x, y, z); m.rotation.y = ry;
    m.castShadow = h > 0.4; m.receiveShadow = true;
    parent.add(m);
    if (collide) {
      const hw = Math.abs(Math.cos(ry)) * w / 2 + Math.abs(Math.sin(ry)) * d / 2;
      const hd = Math.abs(Math.sin(ry)) * w / 2 + Math.abs(Math.cos(ry)) * d / 2;
      colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, label: 'district' });
    }
    return m;
  }
  function cyl(parent, mat, rTop, rBot, h, x, y, z, seg = 10) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  }
  function roof(parent, mat, w, d, h, x, y, z, ry = 0) {
    const m = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.72, h, 4), mat);
    m.position.set(x, y, z); m.rotation.y = ry + Math.PI / 4;
    m.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
    m.castShadow = true; parent.add(m); return m;
  }
  function plane(parent, mat, w, h, x, y, z, ry = 0, rx = 0) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.set(rx, ry, 0);
    m.receiveShadow = true; parent.add(m); return m;
  }
  function sign(parent, lines, w, h, x, y, z, ry = 0, opts = {}) {
    const mat = new THREE.MeshStandardMaterial({ map: signTexture(lines, opts), roughness: 0.9, side: THREE.DoubleSide });
    return plane(parent, mat, w, h, x, y, z, ry);
  }
  function building(parent, x, z, w, d, h, mat, ry = 0, litRatio = 0.4) {
    box(parent, mat, w, h, d, x, h / 2, z, ry, true);
    roof(parent, M.slate, w + 0.5, d + 0.5, Math.min(2.6, h * 0.38), x, h + Math.min(2.6, h * 0.38) / 2, z, ry);
    // windows on the street-facing side (+Z local, rotated by ry)
    const cols = Math.max(2, Math.floor(w / 2.2));
    const rows = Math.max(1, Math.floor(h / 2.6));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const lx = -w / 2 + (i + 0.5) * (w / cols);
      const ly = 1.6 + j * 2.5;
      if (ly > h - 0.6) continue;
      const wx = x + Math.cos(ry) * lx + Math.sin(ry) * (d / 2 + 0.03);
      const wz = z - Math.sin(ry) * lx + Math.cos(ry) * (d / 2 + 0.03);
      const lit = ((i * 7 + j * 13 + Math.floor(x + z)) % 10) / 10 < litRatio;
      plane(parent, lit ? M.litWindow : M.darkWindow, 0.85, 1.25, wx, ly, wz, ry);
    }
  }
  function signpost(parent, x, z, lines, ry = 0) {
    cyl(parent, M.woodDark, 0.07, 0.09, 2.9, x, 1.45, z, 8);
    box(parent, M.wood, 2.5, 0.85, 0.08, x, 2.45, z, ry);
    sign(parent, lines, 2.4, 0.78, x + Math.sin(ry) * 0.06, 2.45, z + Math.cos(ry) * 0.06, ry);
    sign(parent, lines, 2.4, 0.78, x - Math.sin(ry) * 0.06, 2.45, z - Math.cos(ry) * 0.06, ry + Math.PI);
  }
  function character(parent, asset, x, z, ry, tint = null, poseY = 0) {
    const lod = createThreeLOD(loaded[asset], 'district_char');
    lod.position.set(x, poseY, z); lod.rotation.y = ry;
    parent.add(lod);
    if (tint !== null) {
      lod.traverse((n) => {
        if (n.isMesh && n.name.endsWith('_Torso')) {
          n.material = Array.isArray(n.material) ? n.material.map((m, i) => { if (!i) { const c = m.clone(); c.color.setHex(tint); return c; } return m; }) : (() => { const c = n.material.clone(); c.color.setHex(tint); return c; })();
        }
      });
    }
    return lod;
  }

  // ---- ground & streets ----
  const ground = plane(group, M.ground, 230, 360, 0, -0.05, -40, 0, -Math.PI / 2);
  ground.receiveShadow = true;
  const street = (w, l, x, z, ry = 0) => {
    const s = plane(group, M.cobble, w, l, x, 0.0, z, ry, -Math.PI / 2);
    s.receiveShadow = true;
  };
  street(70, 9, -31, 6);            // coffee -> print
  street(9, 84, 0, 48);             // coffee -> wharf (avenue)
  street(70, 9, 32, -6);            // coffee -> palace
  street(9, 78, -29, -26, Math.atan2(-58, -64) + Math.PI / 2); // coffee -> tavern diagonal-ish
  street(44, 40, -62, 6); street(52, 44, 0, 86); street(52, 44, 64, -6); street(48, 44, -58, -58);
  street(46, 42, 0, -170);          // modern

  // ================= PRINT ALLEY (-62, 6) =================
  const print = new THREE.Group(); group.add(print);
  for (let i = 0; i < 4; i++) {
    building(print, -74 + i * 0.1, -8 + i * 9.5, 9, 8, 7 + (i % 2) * 2, i % 2 ? M.brick : M.plaster, Math.PI / 2, 0.55);
    building(print, -50, -8 + i * 9.5, 9, 8, 6.5 + ((i + 1) % 2) * 2, i % 2 ? M.plaster : M.brick, -Math.PI / 2, 0.55);
  }
  building(print, -62, -14, 16, 7, 8, M.brick, 0, 0.6);
  sign(print, ['印刷所', '号外・ビラ'], 5.2, 1.7, -62, 4.6, -10.4, 0);
  // printing press: frame, bed, roller, screw
  const press = new THREE.Group(); press.position.set(-62, 0, -6); print.add(press);
  box(press, M.woodDark, 0.28, 2.5, 0.28, -1.1, 1.25, 0); box(press, M.woodDark, 0.28, 2.5, 0.28, 1.1, 1.25, 0);
  box(press, M.woodDark, 2.6, 0.3, 0.4, 0, 2.45, 0);
  box(press, M.wood, 2.4, 0.18, 1.5, 0, 0.95, 0.3);
  box(press, M.paper, 1.5, 0.04, 1.0, 0, 1.07, 0.3);
  cyl(press, M.iron, 0.16, 0.16, 1.1, 0, 1.85, 0, 10);
  const roller = cyl(press, M.wood, 0.3, 0.3, 1.9, 0, 1.32, 0.3, 12); roller.rotation.z = Math.PI / 2;
  colliders.push({ minX: -63.6, maxX: -60.4, minZ: -7.2, maxZ: -4.8, label: 'press' });
  // paper stacks, hanging broadsheets, ink barrels
  for (const [x, z] of [[-58.5, -4], [-65.5, -3.4], [-59, 12], [-65, 14]]) {
    box(print, M.paper, 1.1, 0.7, 0.8, x, 0.35, z, x * 0.1, true);
    box(print, M.paper, 0.9, 0.5, 0.7, x + 0.2, 0.95, z, -x * 0.07);
  }
  for (let i = 0; i < 6; i++) {
    const x = -66 + i * 1.7;
    plane(print, new THREE.MeshStandardMaterial({ map: signTexture([i % 2 ? '号外' : '速報', '偽相場の真相'], { bg: '#efe3c8' }), side: THREE.DoubleSide, roughness: 0.95 }),
      1.05, 1.45, x, 2.15, 18.6, (i % 3 - 1) * 0.16);
  }
  cyl(print, M.woodDark, 0.03, 0.03, 11, -62, 2.95, 18.6, 6).rotation.z = Math.PI / 2;
  signpost(print, -55, 18, ['印刷所の路地']);
  instGroups.crate.addInstance([-57, 0, 4, 0.3]); instGroups.barrel.addInstance([-67, 0, 8, 0]);
  instGroups.barrel.addInstance([-66.2, 0, 8.8, 0.5]); instGroups.street_lamp.addInstance([-58, 0, 10, 0]);
  instGroups.street_lamp.addInstance([-66, 0, -1, 0]); instGroups.chimney.addInstance([-62, 9.4, -14, 0]);

  // ================= WHARF & MARKET (0, 86) =================
  const wharf = new THREE.Group(); group.add(wharf);
  // river to the south
  const river = plane(wharf, M.water, 130, 34, 0, -0.35, 116, 0, -Math.PI / 2);
  river.receiveShadow = true;
  box(wharf, M.stone, 90, 1.1, 2.2, 0, -0.1, 99.5, 0, true); // quay edge
  for (let i = 0; i < 7; i++) box(wharf, M.woodDark, 0.35, 1.6, 0.35, -24 + i * 8, 0.1, 101.5);
  // ship
  const ship = new THREE.Group(); ship.position.set(10, 0, 110); ship.rotation.y = -0.12; wharf.add(ship);
  box(ship, M.woodDark, 17, 2.6, 4.6, 0, 1.0, 0);
  box(ship, M.wood, 15, 1.4, 4.0, 0, 2.9, 0);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(2.3, 5.5, 4), M.woodDark);
  bow.position.set(10.6, 1.3, 0); bow.rotation.set(0, Math.PI / 4, -Math.PI / 2); ship.add(bow);
  for (const mx of [-4.5, 2.5]) {
    cyl(ship, M.woodDark, 0.14, 0.2, 11, mx, 8, 0, 8);
    const yard = cyl(ship, M.woodDark, 0.07, 0.07, 6.4, mx, 11.4, 0, 6); yard.rotation.x = Math.PI / 2;
    plane(ship, M.sail, 5.6, 4.6, mx, 8.9, 0.1, Math.PI / 2);
  }
  sign(ship, ['東インド船'], 4.4, 1.1, 0, 3.0, -2.35, Math.PI);
  // warehouses + market stalls
  building(wharf, -19, 74, 13, 9, 8.5, M.brick, 0, 0.35);
  building(wharf, 19, 74, 13, 9, 7.5, M.plaster, 0, 0.35);
  building(wharf, -22, 92, 10, 8, 7, M.plaster, Math.PI / 2, 0.3);
  sign(wharf, ['波止場・市場'], 6, 1.6, 0, 5.2, 69.2, 0);
  const stall = (x, z, ry, awnMat) => {
    const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = ry; wharf.add(s);
    box(s, M.wood, 3.2, 0.16, 1.7, 0, 1.0, 0);
    for (const [px, pz] of [[-1.5, -0.75], [1.5, -0.75], [-1.5, 0.75], [1.5, 0.75]])
      cyl(s, M.woodDark, 0.06, 0.06, 2.5, px, 1.25, pz, 6);
    const awn = box(s, awnMat, 3.7, 0.08, 2.3, 0, 2.55, 0); awn.rotation.x = 0.16;
    for (let i = 0; i < 5; i++) {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), i % 2 ? M.red : M.green);
      g.position.set(-1.2 + i * 0.6, 1.28, (i % 2) * 0.5 - 0.25); s.add(g);
    }
    colliders.push({ minX: x - 1.8, maxX: x + 1.8, minZ: z - 1.1, maxZ: z + 1.1, label: 'stall' });
  };
  stall(-9, 80, 0.2, M.red); stall(-9, 88, -0.1, M.green); stall(11, 84, Math.PI, M.red); stall(13, 92, Math.PI + 0.2, M.green);
  // cargo: tea chests (prologue evidence) + manifest board + crane
  for (const [x, z, y] of [[4.6, 95, 0.45], [5.8, 95.2, 0.45], [5.2, 95.1, 1.35], [-4, 96, 0.45], [-5.2, 95.8, 0.45]]) {
    box(wharf, M.wood, 1.05, 0.9, 1.05, x, y, z, x * 0.13, y < 1);
    sign(wharf, ['茶'], 0.55, 0.55, x, y, z - 0.54, Math.PI);
  }
  box(wharf, M.woodDark, 0.16, 2.4, 0.16, -1.6, 1.2, 94); box(wharf, M.woodDark, 0.16, 2.4, 0.16, 0.6, 1.2, 94);
  sign(wharf, ['船の記録', '東インド船 入港済み'], 2.6, 1.5, -0.5, 1.75, 94.1, 0);
  cyl(wharf, M.woodDark, 0.22, 0.3, 8.5, -13, 4.25, 97, 8);
  const jib = cyl(wharf, M.woodDark, 0.1, 0.14, 9, -10.4, 7.6, 97, 6); jib.rotation.z = 1.05;
  cyl(wharf, M.iron, 0.025, 0.025, 4.6, -7.6, 6.2, 97, 5);
  box(wharf, M.wood, 1.0, 0.9, 1.0, -7.6, 3.6, 97, 0.3);
  signpost(wharf, 7, 72, ['テムズ川波止場']);
  for (const [x, z] of [[-14, 84], [-15, 85], [16, 96], [17.2, 95.4], [-17, 96]]) instGroups.crate.addInstance([x, 0, z, x * 0.1]);
  for (const [x, z] of [[-12, 92], [15, 88], [-16, 80]]) instGroups.barrel.addInstance([x, 0, z, 0.2]);
  instGroups.street_lamp.addInstance([-6, 0, 76, 0]); instGroups.street_lamp.addInstance([7, 0, 90, 0]);

  // ================= WHITEHALL PALACE (64, -6) =================
  const palace = new THREE.Group(); group.add(palace);
  box(palace, M.stone, 30, 11, 10, 64, 5.5, -20, 0, true);
  roof(palace, M.slate, 31, 11, 3.4, 64, 12.7, -20);
  box(palace, M.stone, 32, 1.0, 4.5, 64, 0.5, -13.4);           // terrace
  for (let i = 0; i < 3; i++) box(palace, M.stone, 14 - i * 2.4, 0.34, 1.1, 64, 0.17 + i * 0.34, -10.6 + i * 0.55);
  for (let i = 0; i < 8; i++) {
    const x = 51.5 + i * 3.6;
    cyl(palace, M.stone, 0.42, 0.5, 8.6, x, 5.3, -14.6, 12);
    plane(palace, i % 2 ? M.litWindow : M.darkWindow, 1.5, 3.0, x + 1.8, 6.4, -14.95, 0);
  }
  box(palace, M.stone, 31, 1.1, 1.6, 64, 10.2, -14.6);
  const ped = new THREE.Mesh(new THREE.ConeGeometry(7.5, 2.6, 4), M.stone);
  ped.position.set(64, 12.0, -14.6); ped.rotation.y = Math.PI / 4; ped.scale.set(1.9, 1, 0.32); palace.add(ped);
  sign(palace, ['ホワイトホール宮殿'], 8.5, 1.7, 64, 3.4, -14.9, 0, { bg: '#d9d2c2' });
  // royal crest banner + torches + side wings
  plane(palace, new THREE.MeshStandardMaterial({ map: signTexture(['CR'], { bg: '#6e1d18', fg: '#f0d9a0', border: '#c99749' }), side: THREE.DoubleSide }),
    2.2, 3.4, 64, 7.6, -14.2, 0);
  building(palace, 44, -14, 10, 9, 8, M.stone, Math.PI / 2, 0.5);
  building(palace, 84, -14, 10, 9, 8, M.stone, -Math.PI / 2, 0.5);
  building(palace, 46, 8, 11, 8, 7, M.brick, Math.PI / 2, 0.4);
  building(palace, 82, 8, 11, 8, 7, M.brick, -Math.PI / 2, 0.4);
  for (const x of [56, 72]) {
    cyl(palace, M.iron, 0.06, 0.09, 2.6, x, 1.3, -9.5, 6);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 8), M.fire);
    flame.position.set(x, 2.95, -9.5); palace.add(flame);
  }
  // security office desk with papers (arrest list evidence point)
  box(palace, M.woodDark, 2.6, 0.16, 1.3, 68.5, 1.02, -12.6, 0, true);
  box(palace, M.woodDark, 2.4, 0.95, 1.1, 68.5, 0.48, -12.6);
  box(palace, M.paper, 0.85, 0.05, 0.6, 68.1, 1.13, -12.6, 0.2);
  box(palace, M.paper, 0.8, 0.05, 0.55, 69.0, 1.14, -12.5, -0.3);
  signpost(palace, 52, 2, ['ホワイトホール宮殿']);
  instGroups.street_lamp.addInstance([54, 0, -4, 0]); instGroups.street_lamp.addInstance([74, 0, -4, 0]);
  instGroups.carriage.addInstance([76, 0, 3, -0.2]);

  // ================= TAVERN & TENEMENTS (-58, -58) =================
  const tavern = new THREE.Group(); group.add(tavern);
  building(tavern, -58, -68, 17, 9, 8.5, M.plaster, 0, 0.75);
  sign(tavern, ['酒場', '一杯のエール'], 5.6, 1.8, -58, 4.9, -63.4, 0, { bg: '#3d2c1c', fg: '#f0d9a0', border: '#c99749' });
  // open-front tavern interior hint: tables & chairs outside under awning
  const awn = box(tavern, M.red, 13, 0.1, 3.6, -58, 3.3, -61.6); awn.rotation.x = 0.22;
  for (const x of [-63, -58, -53]) {
    const t = createThreeLOD(loaded.table, 'tavern_table');
    t.position.set(x, 0, -60.5); tavern.add(t);
    const c1 = createThreeLOD(loaded.chair, 'tavern_chair');
    c1.position.set(x - 1.1, 0, -60.5); c1.rotation.y = Math.PI / 2; tavern.add(c1);
    const c2 = createThreeLOD(loaded.chair, 'tavern_chair');
    c2.position.set(x + 1.1, 0, -60.5); c2.rotation.y = -Math.PI / 2; tavern.add(c2);
    colliders.push({ minX: x - 0.8, maxX: x + 0.8, minZ: -61.2, maxZ: -59.8, label: 'tavern_table' });
  }
  for (let i = 0; i < 4; i++) {
    building(tavern, -72, -70 + i * 10.5, 8.5, 9, 9 + (i % 2) * 2.5, i % 2 ? M.brick : M.plaster, Math.PI / 2, 0.65);
    building(tavern, -44, -70 + i * 10.5, 8.5, 9, 8.5 + ((i + 1) % 2) * 2.5, i % 2 ? M.plaster : M.brick, -Math.PI / 2, 0.65);
  }
  building(tavern, -58, -40, 15, 7, 7.5, M.brick, Math.PI, 0.6);
  // laundry lines + well
  for (const [x, z, ry] of [[-66, -52, 0.4], [-50, -48, -0.3]]) {
    const line = cyl(tavern, M.iron, 0.02, 0.02, 9, x, 4.6, z, 5); line.rotation.z = Math.PI / 2; line.rotation.y = ry;
    for (let i = 0; i < 4; i++)
      plane(tavern, new THREE.MeshStandardMaterial({ color: [0xd8d2c4, 0xa8b4bc, 0xc4a8a0, 0x9aa88e][i], side: THREE.DoubleSide, roughness: 0.95 }),
        1.1, 1.5, x - 3.2 + i * 2.1, 3.8, z, ry);
  }
  cyl(tavern, M.stone, 1.05, 1.15, 1.0, -58, 0.5, -50, 14);
  cyl(tavern, M.woodDark, 0.07, 0.07, 2.4, -59.1, 1.2, -50, 6); cyl(tavern, M.woodDark, 0.07, 0.07, 2.4, -56.9, 1.2, -50, 6);
  roof(tavern, M.slate, 2.8, 2.2, 0.9, -58, 2.85, -50);
  colliders.push({ minX: -59.2, maxX: -56.8, minZ: -51.2, maxZ: -48.8, label: 'well' });
  signpost(tavern, -50, -44, ['酒場と長屋']);
  for (const [x, z] of [[-64, -56], [-52, -55], [-66, -44]]) instGroups.barrel.addInstance([x, 0, z, 0.3]);
  instGroups.crate.addInstance([-49, 0, -58, 0.2]);
  instGroups.street_lamp.addInstance([-52, 0, -52, 0]); instGroups.street_lamp.addInstance([-64, 0, -60, 0]);

  // ================= MODERN PROLOGUE STREET (0, -170) =================
  const modern = new THREE.Group(); group.add(modern);
  for (let i = 0; i < 4; i++) {
    building(modern, -17, -186 + i * 11, 10, 10, 13 + (i % 2) * 5, M.modernWall, Math.PI / 2, 0.12);
    building(modern, 17, -186 + i * 11, 10, 10, 12 + ((i + 1) % 2) * 6, M.modernDark, -Math.PI / 2, 0.12);
  }
  building(modern, 0, -192, 24, 8, 15, M.modernWall, 0, 0.1);
  // shuttered cafe (the missing place) — west side
  const cafe = new THREE.Group(); cafe.position.set(-11.8, 0, -168); cafe.rotation.y = Math.PI / 2; modern.add(cafe);
  box(cafe, M.modernDark, 9, 4.6, 0.6, 0, 2.3, 0, 0, false);
  sign(cafe, ['喫茶店だった場所'], 6.4, 1.2, 0, 4.15, 0.36, 0, { bg: '#cfd4d8', fg: '#5a6168', border: '#8a929a' });
  const shutterMat = canvasTexture((g, w, h) => {
    g.fillStyle = '#7d848c'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#666e76';
    for (let y = 0; y < h; y += 18) g.fillRect(0, y, w, 5);
    g.fillStyle = 'rgba(40,44,48,0.85)'; g.font = 'bold 44px sans-serif'; g.textAlign = 'center';
    g.fillText('閉店', w / 2, h / 2 + 16);
  });
  plane(cafe, new THREE.MeshStandardMaterial({ map: shutterMat, roughness: 0.65 }), 6.8, 3.1, 0, 1.65, 0.36, 0);
  colliders.push({ minX: -12.6, maxX: -11.2, minZ: -172.6, maxZ: -163.4, label: 'cafe_shutter' });
  // news kiosk with empty racks — east side
  const kiosk = new THREE.Group(); kiosk.position.set(10.5, 0, -166); kiosk.rotation.y = -Math.PI / 2; modern.add(kiosk);
  box(kiosk, M.modernDark, 5.4, 3.2, 2.6, 0, 1.6, 0, 0, false);
  sign(kiosk, ['売店'], 3.4, 0.95, 0, 2.85, 1.36, 0, { bg: '#dfe3e6', fg: '#4c545c', border: '#8a929a' });
  for (let i = 0; i < 3; i++) box(kiosk, M.shutter, 4.6, 0.07, 0.55, 0, 0.8 + i * 0.55, 1.45);
  sign(kiosk, ['新聞は扱っていません'], 4.2, 0.8, 0, 1.55, 1.78, 0, { bg: '#eef0f2', fg: '#6a727a', border: '#aab2ba' });
  colliders.push({ minX: 8.9, maxX: 12.1, minZ: -169, maxZ: -163, label: 'kiosk' });
  // silent plaza: benches facing nothing, old plaque
  for (const [x, z, ry] of [[-4, -160, 0.4], [4.5, -161, -0.4], [0, -178, Math.PI]]) {
    box(modern, M.woodDark, 2.4, 0.12, 0.6, x, 0.5, z, ry, true);
    box(modern, M.woodDark, 2.4, 0.5, 0.1, x - Math.sin(ry) * 0.3, 0.85, z - Math.cos(ry) * 0.3, ry);
  }
  box(modern, M.stone, 1.5, 1.15, 0.5, 0, 0.58, -184, 0, true);
  sign(modern, ['この地に', 'コーヒーハウスがあった'], 1.9, 1.0, 0, 0.85, -183.7, 0, { bg: '#c9cdd1', fg: '#3e454c', border: '#7d848c' });
  // modern street lamps (unlit grey) + vending machine glow-less
  for (const [x, z] of [[-8, -158], [8, -158], [-8, -180], [8, -180]]) {
    cyl(modern, M.shutter, 0.06, 0.08, 4.6, x, 2.3, z, 6);
    box(modern, M.modernDark, 0.7, 0.16, 0.3, x, 4.65, z);
  }
  box(modern, M.modernDark, 1.1, 1.9, 0.8, 11.6, 0.95, -176, 0, true);
  sign(modern, ['飲料'], 0.8, 0.7, 11.6, 1.35, -175.55, 0, { bg: '#b9c2c9', fg: '#4c545c' });
  // --- modern daily life (before the change) / changed street (after) ---
  const modernAlive = new THREE.Group(); modern.add(modernAlive);
  sign(modernAlive, ['カフェ', 'コーヒーと朝刊'], 6.6, 1.5, -11.05, 3.9, -168, Math.PI / 2, { bg: '#f3e2c2', fg: '#5e3a16', border: '#c99749' });
  plane(modernAlive, M.litWindow, 6.4, 2.6, -11.05, 1.55, -168, Math.PI / 2);
  for (const [x, z] of [[-8.6, -165.5], [-8.6, -170.5], [-6.8, -168]]) {
    cyl(modernAlive, M.wood, 0.55, 0.55, 0.08, x, 0.78, z, 14);
    cyl(modernAlive, M.iron, 0.05, 0.05, 0.78, x, 0.39, z, 6);
    character(modernAlive, 'character_citizen', x + 0.95, z, -Math.PI / 2, [0x7a8a99, 0x9a7a5a, 0x5a7a6a][Math.abs(Math.round(z)) % 3]);
    character(modernAlive, 'character_citizen', x - 0.95, z + 0.4, Math.PI / 2, 0x8a6a7a);
  }
  sign(modernAlive, ['朝のニュース', '街角ビジョン'], 7.5, 2.6, 12.9, 6.4, -176, -Math.PI / 2, { bg: '#20303e', fg: '#eaf4ff', border: '#7ab' });
  for (let i = 0; i < 4; i++)
    plane(modernAlive, new THREE.MeshStandardMaterial({ map: signTexture([['朝刊', '夕刊', '週刊誌', '号外'][i]], { bg: '#f2f0ea', fg: '#22262b' }), side: THREE.DoubleSide }), 0.9, 1.25, 8.75, 1.25, -168.6 + i * 1.05, -Math.PI / 2);
  const modernChanged = new THREE.Group(); modern.add(modernChanged);
  sign(modernChanged, ['地域公式広報窓口'], 6.6, 1.5, -11.0, 3.9, -168, Math.PI / 2, { bg: '#d7dade', fg: '#3e454c', border: '#7d848c' });
  plane(modernChanged, new THREE.MeshStandardMaterial({ color: 0x9aa4ac, roughness: 0.35 }), 6.4, 2.6, -11.0, 1.55, -168, Math.PI / 2);
  sign(modernChanged, ['本日の公式通達'], 7.5, 2.6, 12.85, 6.4, -176, -Math.PI / 2, { bg: '#f2f2f2', fg: '#222', border: '#999' });
  modernChanged.visible = false;
  // bell tower above the coffeehouse plaza (interlude shots)
  const bellTower = new THREE.Group(); group.add(bellTower);
  box(bellTower, M.brick, 3.2, 15, 3.2, 16, 7.5, 16, 0, true);
  box(bellTower, M.stone, 3.8, 2.6, 3.8, 16, 16.2, 16);
  roof(bellTower, M.slate, 4.2, 4.2, 3.4, 16, 19.2, 16);
  plane(bellTower, M.darkWindow, 1.4, 2.0, 16, 16.2, 14.05, Math.PI);
  cyl(bellTower, M.brass, 0.55, 0.75, 1.0, 16, 15.9, 14.2, 12);
  // enclosure walls so the modern street is its own scene
  colliders.push(
    { minX: -14, maxX: 14, minZ: -156.5, maxZ: -155.5, label: 'modern_wall_s' },
    { minX: -14.5, maxX: -13.5, minZ: -190, maxZ: -156, label: 'modern_wall_w' },
    { minX: 13.5, maxX: 14.5, minZ: -190, maxZ: -156, label: 'modern_wall_e' },
  );

  // ---- plaza signposts (wayfinding to each district) ----
  signpost(group, -13, 12, ['← 印刷所の路地']);
  signpost(group, 3.2, 20, ['波止場・市場 ↓']);
  signpost(group, 13, -2, ['宮殿 →']);
  signpost(group, -11, -3, ['酒場と長屋 ↖']);

  // ================= CRISIS GROUPS (toggled by stats) =================
  const crowd = (parent, cx, cz, n, tint, spread = 4.5) => {
    const g = new THREE.Group(); parent.add(g);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = spread * (0.45 + ((i * 37) % 10) / 18);
      character(g, 'character_citizen', cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.7, a + Math.PI / 2, tint);
    }
    g.visible = false;
    return g;
  };
  const crisisPrintCrowd = crowd(group, -62, 4, 10, 0x5c4632);
  // stones + broken press-shop window for the print crowd
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14), M.stone);
    s.position.set(-65 + (i * 1.3) % 6, 0.14, 0.5 + (i % 3)); crisisPrintCrowd.add(s);
  }
  const crisisPalaceGuards = new THREE.Group(); group.add(crisisPalaceGuards);
  for (let i = 0; i < 6; i++) character(crisisPalaceGuards, 'character_citizen', 54 + i * 4, -8.2, Math.PI, 0x6e1d18);
  crisisPalaceGuards.visible = false;
  const crisisRiot = crowd(group, -58, -54, 12, 0x4a3a2c, 6);
  const fire1 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.2, 8), M.fire);
  fire1.position.set(-63, 1.1, -57); crisisRiot.add(fire1);
  const fire2 = fire1.clone(); fire2.position.set(-52, 0.9, -51); fire2.scale.setScalar(0.75); crisisRiot.add(fire2);
  box(crisisRiot, M.woodDark, 2.6, 0.5, 1.4, -55, 0.45, -57.5, 0.7);

  // ================= ENDING PROP GROUPS =================
  const endingClosure = new THREE.Group(); group.add(endingClosure);
  for (let i = 0; i < 5; i++) box(endingClosure, M.woodDark, 3.4, 0.42, 0.1, 0, 0.7 + i * 0.62, -0.55, (i % 2 ? 0.05 : -0.05));
  sign(endingClosure, ['閉鎖令', '立入禁止'], 2.6, 1.4, 0, 3.6, -0.5, 0, { bg: '#d8cdb2', fg: '#6e1d18' });
  character(endingClosure, 'character_citizen', -2.6, 1.6, Math.PI, 0x6e1d18);
  character(endingClosure, 'character_citizen', 2.6, 1.6, Math.PI, 0x6e1d18);
  endingClosure.visible = false;

  const endingConditional = new THREE.Group(); group.add(endingConditional);
  sign(endingConditional, ['営業許可', '名簿提出の義務あり'], 2.8, 1.4, 3.4, 2.6, -0.6, 0, { bg: '#e7dac0', fg: '#2e4a2e' });
  character(endingConditional, 'character_citizen', 5.2, 1.4, Math.PI, 0x6e1d18);
  for (let i = 0; i < 4; i++) character(endingConditional, 'character_citizen', -4 + i * 2.4, 5.5 + (i % 2), Math.PI + 0.3 * (i - 1.5), [0x4a3525, 0x2a3b4c, 0x3b452d, 0x62452b][i]);
  endingConditional.visible = false;

  const endingFree = new THREE.Group(); group.add(endingFree);
  for (let i = 0; i < 7; i++) {
    plane(endingFree, new THREE.MeshStandardMaterial({ map: signTexture([i % 2 ? '陰謀を暴け' : '号外 号外'], { bg: '#efe3c8', fg: '#7a1d12' }), side: THREE.DoubleSide }),
      1.3, 1.8, -7 + i * 2.3, 2.0, 2.8 + (i % 2) * 1.4, (i % 3 - 1) * 0.25);
  }
  for (let i = 0; i < 8; i++)
    character(endingFree, 'character_citizen', -6 + i * 1.8, 7.5 + (i % 3) * 1.2, Math.PI + (i % 2 ? 0.4 : -0.4), [0x5c2d26, 0x2a3b4c, 0x4a3525, 0x3b452d][i % 4]);
  const fire3 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 8), M.fire);
  fire3.position.set(8.6, 0.9, 5.5); endingFree.add(fire3);
  box(endingFree, M.woodDark, 2.4, 0.45, 1.3, 8.6, 0.35, 5.5, 0.5);
  endingFree.visible = false;

  // modern epilogue variants (cafe open / lively protest)
  const modernOpen = new THREE.Group(); group.add(modernOpen);
  plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture(['カフェ', '営業中'], { bg: '#f3e2c2', fg: '#5e3a16', border: '#c99749' }) }),
    6.2, 2.6, -11.35, 2.0, -168, Math.PI / 2);
  for (const [x, z] of [[-8.5, -165], [-8.5, -171]]) {
    cyl(modernOpen, M.wood, 0.55, 0.55, 0.08, x, 0.78, z, 14);
    cyl(modernOpen, M.iron, 0.05, 0.05, 0.78, x, 0.39, z, 6);
    character(modernOpen, 'character_citizen', x + 1.0, z, -Math.PI / 2, 0x7a8a99);
  }
  plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture(['新聞あります'], { bg: '#f3e2c2', fg: '#5e3a16', border: '#c99749' }) }),
    4.2, 0.8, 8.68, 1.55, -166, -Math.PI / 2);
  for (let i = 0; i < 4; i++)
    plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture([['朝刊', '夕刊', '週刊', '号外'][i]], { bg: '#f2f0ea', fg: '#22262b' }), side: THREE.DoubleSide }),
      0.85, 1.15, 9.15, 1.15, -167.6 + i * 1.05, -Math.PI / 2);
  modernOpen.visible = false;

  const modernFree = new THREE.Group(); modernOpen.add(modernFree);
  for (let i = 0; i < 6; i++) {
    character(modernFree, 'character_citizen', -4 + i * 1.7, -162.5 + (i % 2), Math.PI, [0x8a4a3a, 0x3a5a7a, 0x5a7a4a][i % 3]);
    plane(modernFree, new THREE.MeshStandardMaterial({ map: signTexture([i % 2 ? '真相を' : '噂に注意'], { bg: '#f2f0ea', fg: '#7a1d12' }), side: THREE.DoubleSide }),
      0.95, 0.7, -4 + i * 1.7, 2.35, -162.4 + (i % 2), 0);
  }
  modernFree.visible = false;

  return {
    group,
    areaGroups: { print, wharf, palace, tavern, modern },
    crisis: { printCrowd: crisisPrintCrowd, palaceGuards: crisisPalaceGuards, riot: crisisRiot },
    endings: { closure: endingClosure, conditional: endingConditional, free: endingFree },
    modernOpen, modernFree, modernAlive, modernChanged,
    character,
  };
}
