import * as THREE from 'three';

/**
 * 1675 London Districts & Urban Corridors
 * Built from modular Blender LOD0/1/2 city architecture, shared WebP PBR
 * textures, period-authentic market stalls, street archways, and London trees.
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
    g.fillStyle = opts.bg || '#3a291a'; g.fillRect(0, 0, w, h);
    g.strokeStyle = opts.border || '#a8844c'; g.lineWidth = 10; g.strokeRect(8, 8, w - 16, h - 16);
    g.fillStyle = opts.fg || '#f1e1c0'; g.textAlign = 'center';
    const n = lines.length;
    lines.forEach((line, i) => {
      g.font = `bold ${i === 0 ? 50 : 34}px serif`;
      g.fillText(line, w / 2, h * (0.5 + (i - (n - 1) / 2) * 0.25) + 16);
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
    woodDark: new THREE.MeshStandardMaterial({ map: tex('wood_albedo', 1, 1), color: 0x6f5338, roughness: 0.9 }),
    slate: new THREE.MeshStandardMaterial({ map: tex('slate_albedo', 2, 2), roughness: 0.85 }),
    cobble: new THREE.MeshStandardMaterial({ map: tex('cobble_wet_albedo', 14, 14), color: 0xa39a8c, roughness: 0.9 }),
    ground: new THREE.MeshStandardMaterial({ map: tex('cobble_wet_albedo', 60, 90), color: 0x4b4842, roughness: 0.92 }),
    paper: new THREE.MeshStandardMaterial({ color: 0xdfd1b2, roughness: 0.95 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.55, metalness: 0.55 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xa87c2e, roughness: 0.4, metalness: 0.7 }),
    water: (() => {
      const bump = canvasTexture((g, w, h) => {
        g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 6) {
          for (let x = 0; x < w; x += 28) {
            const v = 104 + Math.floor(Math.sin(x * 0.11 + y * 0.37) * 28 + Math.cos(y * 0.19 - x * 0.05) * 18);
            g.fillStyle = `rgb(${v},${v},${v})`;
            g.fillRect(x + ((y * 3) % 14), y, 22 + (y % 9), 3);
          }
        }
      }, 256, 256);
      bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
      bump.repeat.set(16, 6);
      return new THREE.MeshStandardMaterial({
        color: 0x1a303b, roughness: 0.20, metalness: 0.42,
        bumpMap: bump, bumpScale: 0.09,
      });
    })(),
    litWindow: new THREE.MeshStandardMaterial({ color: 0xffc06a, emissive: 0xff9a3c, emissiveIntensity: 0.85 }),
    darkWindow: new THREE.MeshStandardMaterial({ color: 0x1a222c, roughness: 0.3 }),
    modernWall: new THREE.MeshStandardMaterial({ color: 0x8d9399, roughness: 0.88 }),
    modernDark: new THREE.MeshStandardMaterial({ color: 0x4f565e, roughness: 0.9 }),
    shutter: new THREE.MeshStandardMaterial({ color: 0x737b84, roughness: 0.55, metalness: 0.35 }),
    red: new THREE.MeshStandardMaterial({ color: 0x7a2620, roughness: 0.85 }),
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
  function placeModel(parent, assetName, x, z, ry = 0, collideW = 0, collideD = 0, scale = 1, y = 0) {
    if (!loaded[assetName]) return null;
    const lod = createThreeLOD(loaded[assetName], assetName);
    lod.position.set(x, y, z);
    lod.rotation.y = ry;
    if (scale !== 1) lod.scale.setScalar(scale);
    parent.add(lod);
    if (collideW > 0 && collideD > 0) {
      const w = collideW * scale;
      const d = collideD * scale;
      const hw = Math.abs(Math.cos(ry)) * w / 2 + Math.abs(Math.sin(ry)) * d / 2;
      const hd = Math.abs(Math.sin(ry)) * w / 2 + Math.abs(Math.cos(ry)) * d / 2;
      colliders.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, label: assetName });
    }
    return lod;
  }
  function modernBuilding(parent, x, z, w, d, h, mat, ry = 0, litRatio = 0.15) {
    box(parent, mat, w, h, d, x, h / 2, z, ry, true);
    const cols = Math.max(2, Math.floor(w / 2.2));
    const rows = Math.max(2, Math.floor(h / 2.8));
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const lx = -w / 2 + (i + 0.5) * (w / cols);
      const ly = 1.8 + j * 2.7;
      if (ly > h - 0.8) continue;
      const wx = x + Math.cos(ry) * lx + Math.sin(ry) * (d / 2 + 0.03);
      const wz = z - Math.sin(ry) * lx + Math.cos(ry) * (d / 2 + 0.03);
      const lit = ((i * 7 + j * 13 + Math.floor(x + z)) % 10) / 10 < litRatio;
      plane(parent, lit ? M.litWindow : M.darkWindow, 0.9, 1.35, wx, ly, wz, ry);
    }
  }
  function signpost(parent, x, z, lines, ry = 0) {
    cyl(parent, M.woodDark, 0.06, 0.08, 2.7, x, 1.35, z, 8);
    box(parent, M.woodDark, 2.15, 0.72, 0.08, x, 2.35, z, ry);
    sign(parent, lines, 2.05, 0.64, x + Math.sin(ry) * 0.05, 2.35, z + Math.cos(ry) * 0.05, ry);
    sign(parent, lines, 2.05, 0.64, x - Math.sin(ry) * 0.05, 2.35, z - Math.cos(ry) * 0.05, ry + Math.PI);
  }
  function character(parent, asset, x, z, ry, tint = null, poseY = 0) {
    const src = loaded[asset] || loaded.character_citizen;
    const lod = createThreeLOD(src, 'district_char');
    lod.position.set(x, poseY, z); lod.rotation.y = ry;
    parent.add(lod);
    if (tint !== null) {
      lod.traverse((n) => {
        if (!n.isMesh || !n.material) return;
        const apply = (m) => {
          if (m && m.name && m.name.startsWith('Mat_Coat')) {
            const c = m.clone();
            c.color.setHex(tint);
            return c;
          }
          return m;
        };
        n.material = Array.isArray(n.material) ? n.material.map(apply) : apply(n.material);
      });
    }
    return lod;
  }

  // ---- Ground & cobblestone streets ----
  const ground = plane(group, M.ground, 240, 380, 0, -0.05, -45, 0, -Math.PI / 2);
  ground.receiveShadow = true;
  const street = (w, l, x, z, ry = 0) => {
    const s = plane(group, M.cobble, w, l, x, 0.0, z, ry, -Math.PI / 2);
    s.receiveShadow = true;
  };
  street(72, 10, -31, 6);            // coffee -> print
  street(10, 84, 0, 48);             // coffee -> wharf (avenue)
  street(72, 10, 32, -6);            // coffee -> palace
  street(10, 80, -29, -26, Math.atan2(-58, -64) + Math.PI / 2); // coffee -> tavern
  street(44, 42, -62, 6); street(56, 46, 0, 86); street(56, 46, 64, -6); street(48, 44, -58, -58);
  street(46, 42, 0, -170);          // modern

  // ---- Distant 1675 London skyline, Southwark across Thames, & St. Paul's silhouette ----
  const skyline = new THREE.Group();
  skyline.name = 'LondonSkyline';
  group.add(skyline);
  const skyBrick = new THREE.MeshStandardMaterial({ color: 0x5c3e32, roughness: 0.96 });
  const skyStone = new THREE.MeshStandardMaterial({ color: 0x7b756b, roughness: 0.95 });
  const skyPlaster = new THREE.MeshStandardMaterial({ color: 0x7f796f, roughness: 0.96 });
  const skyRoof = new THREE.MeshStandardMaterial({ color: 0x3a3e44, roughness: 0.94 });
  const skyWindow = new THREE.MeshStandardMaterial({ color: 0xffb85c, emissive: 0xff8d2e, emissiveIntensity: 0.55 });
  const farBuilding = (bx, bz, bw, bd, bh, ry = 0, useStone = false) => {
    const mat = useStone ? skyStone : (Math.abs(Math.round(bx + bz)) % 3 === 0 ? skyPlaster : skyBrick);
    box(skyline, mat, bw, bh, bd, bx, bh * 0.5, bz, ry);
    roof(skyline, skyRoof, bw + 0.6, bd + 0.6, Math.min(4.2, bh * 0.28), bx, bh + Math.min(2.1, bh * 0.14), bz, ry);
  };
  // Southwark (south bank of the Thames, z = 144..168) so wharf views never end in void
  for (let i = -9; i <= 9; i++) {
    const sx = i * 11.5;
    const sh = 7.5 + ((Math.abs(i * 17) % 5) * 1.9);
    const sz = 146 + ((Math.abs(i * 11) % 3) * 4.5);
    farBuilding(sx, sz, 9.5 + (Math.abs(i) % 3) * 2, 7.5, sh, ((i % 3) - 1) * 0.08, i % 5 === 0);
    if (i % 4 === 0) {
      plane(skyline, skyWindow, 1.0, 1.4, sx, sh * 0.52, sz - 3.9, Math.PI);
    }
  }
  // Distant Wren church spires on Southwark & city horizon
  for (const [sx, sz] of [[-58, 152], [44, 150], [-98, 42], [96, 56], [92, -52], [-102, -48], [18, -96], [-42, -98]]) {
    const spire = createThreeLOD(loaded.london_spire_landmark, 'far_spire');
    spire.position.set(sx, 0, sz);
    spire.scale.setScalar(1.15);
    skyline.add(spire);
  }
  // Distant outer city ring (prevents empty dark ground at horizon from elevated trailer cams)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const r = 108 + (i % 3) * 14;
    const bx = Math.cos(a) * r;
    const bz = 14 + Math.sin(a) * r;
    if (bz > 100 && bz < 142) continue; // keep Thames river channel open
    if (bz < -130 && Math.abs(bx) < 42) continue; // keep modern prologue street isolated
    farBuilding(bx, bz, 12 + (i % 4) * 3, 9 + (i % 3) * 2, 8 + (i % 5) * 2.2, -a, i % 4 === 0);
  }
  // Iconic domed cathedral silhouette (St. Paul's rising over the northern horizon in haze)
  const stPauls = new THREE.Group();
  stPauls.position.set(-22, 0, -92);
  skyline.add(stPauls);
  box(stPauls, skyStone, 28, 16, 18, 0, 8, 0);
  box(stPauls, skyStone, 16, 22, 16, 0, 11, 0);
  cyl(stPauls, skyStone, 7.6, 8.2, 10, 0, 27, 0, 18); // colonnaded drum
  const dome = new THREE.Mesh(new THREE.SphereGeometry(7.8, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), skyRoof);
  dome.position.set(0, 31.8, 0); stPauls.add(dome);
  cyl(stPauls, skyStone, 1.3, 1.8, 6.2, 0, 41.8, 0, 10); // lantern
  cyl(stPauls, M.brass, 0.22, 0.28, 3.6, 0, 46.2, 0, 6); // spire cross

  // Warm atmospheric lamp glow sprites (1 shared CanvasTexture, zero extra PointLights)
  const glowTex = canvasTexture((g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(255, 224, 150, 0.92)');
    gr.addColorStop(0.28, 'rgba(255, 168, 72, 0.42)');
    gr.addColorStop(0.65, 'rgba(255, 120, 32, 0.10)');
    gr.addColorStop(1, 'rgba(255, 100, 20, 0.0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, 128, 128);
  const lampGlowMat = new THREE.SpriteMaterial({
    map: glowTex, transparent: true, blending: THREE.AdditiveBlending,
    depthWrite: false, opacity: 0.62,
  });
  const lampGlows = [];
  const addLampGlow = (x, y, z, scale = 3.2) => {
    const sp = new THREE.Sprite(lampGlowMat);
    sp.position.set(x, y, z);
    sp.scale.set(scale, scale, 1);
    group.add(sp);
    lampGlows.push(sp);
  };
  for (const [gx, gy, gz, gs] of [
    [-2.4, 3.15, 0.2, 3.4], [2.4, 3.15, 0.2, 3.4], [6.9, 3.15, 7.4, 3.1],
    [-11.5, 3.15, 10.5, 3.0], [11.5, 3.15, 11.5, 3.0],
    [-9.5, 3.15, 22.0, 2.8], [9.5, 3.15, 22.0, 2.8],
    [-9.0, 3.15, 42.0, 2.8], [9.0, 3.15, 58.0, 2.8],
    [-6.0, 3.15, 76.0, 3.1], [7.0, 3.15, 90.0, 3.1],
    [-58.0, 3.15, 10.0, 3.1], [-66.0, 3.15, -1.0, 3.1],
    [54.0, 3.15, -4.0, 3.2], [74.0, 3.15, -4.0, 3.2],
    [56.0, 3.1, -9.5, 3.6], [72.0, 3.1, -9.5, 3.6],
    [-52.0, 3.15, -52.0, 3.1], [-64.0, 3.15, -60.0, 3.1],
    [-3.6, 1.35, -9.2, 3.5], [0.0, 2.2, -1.8, 3.8],
  ]) addLampGlow(gx, gy, gz, gs);

  // ---- Urban corridor buildings lining the connecting avenues (GPU-instanced) ----
  // Coffee -> Print Alley street (z = -3 & z = +15)
  for (const [idx, xPos] of [-27, -36, -45].entries()) {
    const north = idx % 2 === 0 ? instGroups.london_alley_house : instGroups.brick_merchant_house;
    const south = idx % 2 === 0 ? instGroups.brick_merchant_house : instGroups.london_alley_house;
    north.addInstance([xPos, 0, -2.5], 0);
    south.addInstance([xPos, 0, 15.0], Math.PI);
  }
  // Coffee -> Whitehall Palace street (z = -15 & z = +3)
  for (const [idx, xPos] of [27, 36, 45].entries()) {
    const north = idx % 2 === 0 ? instGroups.brick_merchant_house : instGroups.london_alley_house;
    const south = idx % 2 === 0 ? instGroups.london_alley_house : instGroups.brick_merchant_house;
    north.addInstance([xPos, 0, -15.5], 0);
    south.addInstance([xPos, 0, 3.5], Math.PI);
  }
  // Coffee -> Tavern diagonal corridor
  instGroups.london_alley_house.addInstance([-25, 0, -18], 0.78);
  instGroups.brick_merchant_house.addInstance([-36, 0, -29], 0.78);
  instGroups.london_alley_house.addInstance([-34, 0, -41], -2.35);
  instGroups.london_tree.addInstance([-22, 0, -24], 0.3, 0.95);
  instGroups.london_tree.addInstance([-41, 0, -34], -0.4, 1.0);

  // ================= PRINT ALLEY (-62, 6) =================
  const print = new THREE.Group(); group.add(print);
  placeModel(print, 'street_arch_gate', -31, 6, Math.PI / 2, 0, 0);
  // Hero printing house at north end of the alley
  placeModel(print, 'printing_shop', -62, -13.5, 0, 9.0, 6.5);
  sign(print, ['印刷所', '号外・瓦版'], 3.8, 1.15, -62, 4.15, -10.1, 0);
  // Flanking Fleet-Street-style alleys
  for (let i = 0; i < 4; i++) {
    const zPos = -7 + i * 9.0;
    placeModel(print, i % 2 === 0 ? 'london_alley_house' : 'brick_merchant_house', -75.5, zPos, Math.PI / 2, 6.2, 8.2);
    placeModel(print, i % 2 === 0 ? 'brick_merchant_house' : 'london_alley_house', -49.5, zPos, -Math.PI / 2, 6.2, 8.2);
  }
  placeModel(print, 'london_alley_house', -62, 26.5, Math.PI, 8.0, 6.0);
  placeModel(print, 'london_tree', -54.5, 19.5, 0.5, 1.0, 1.0, 0.9);
  // Printing press: oak frame, bed, roller, iron screw
  const press = new THREE.Group(); press.position.set(-62, 0, -6); print.add(press);
  box(press, M.woodDark, 0.28, 2.5, 0.28, -1.1, 1.25, 0); box(press, M.woodDark, 0.28, 2.5, 0.28, 1.1, 1.25, 0);
  box(press, M.woodDark, 2.6, 0.3, 0.4, 0, 2.45, 0);
  box(press, M.wood, 2.4, 0.18, 1.5, 0, 0.95, 0.3);
  box(press, M.paper, 1.5, 0.04, 1.0, 0, 1.07, 0.3);
  cyl(press, M.iron, 0.16, 0.16, 1.1, 0, 1.85, 0, 10);
  const roller = cyl(press, M.wood, 0.3, 0.3, 1.9, 0, 1.32, 0.3, 12); roller.rotation.z = Math.PI / 2;
  colliders.push({ minX: -63.6, maxX: -60.4, minZ: -7.2, maxZ: -4.8, label: 'press' });
  // Paper bundles & broadsheet drying line
  for (const [x, z] of [[-58.5, -4], [-65.5, -3.4], [-59, 12], [-65, 14]]) {
    box(print, M.woodDark, 1.05, 0.45, 0.78, x, 0.22, z, x * 0.1, true);
    box(print, M.paper, 0.85, 0.22, 0.65, x, 0.56, z, -x * 0.07);
  }
  for (let i = 0; i < 6; i++) {
    const x = -66 + i * 1.7;
    plane(print, new THREE.MeshStandardMaterial({ map: signTexture([i % 2 ? '号外' : '速報', '偽相場の真相'], { bg: '#e6d6b4', fg: '#2a1d12', border: '#6e5234' }), side: THREE.DoubleSide, roughness: 0.95 }),
      1.05, 1.45, x, 2.15, 18.6, (i % 3 - 1) * 0.16);
  }
  cyl(print, M.woodDark, 0.03, 0.03, 11, -62, 2.95, 18.6, 6).rotation.z = Math.PI / 2;
  signpost(print, -55, 18, ['印刷所の路地']);
  instGroups.crate.addInstance([-57, 0, 4, 0.3]); instGroups.barrel.addInstance([-67, 0, 8, 0]);
  instGroups.barrel.addInstance([-66.2, 0, 8.8, 0.5]); instGroups.street_lamp.addInstance([-58, 0, 10, 0]);
  instGroups.street_lamp.addInstance([-66, 0, -1, 0]); instGroups.chimney.addInstance([-62, 9.4, -14, 0]);

  // ================= WHARF & MARKET (0, 86) =================
  const wharf = new THREE.Group(); group.add(wharf);
  const river = plane(wharf, M.water, 240, 48, 0, -0.35, 123, 0, -Math.PI / 2);
  river.receiveShadow = true;
  // Moving river skiff / small barge reference
  const skiff = new THREE.Group();
  skiff.position.set(0, -0.18, 126);
  box(skiff, M.woodDark, 4.4, 0.55, 1.35, 0, 0.12, 0);
  box(skiff, M.wood, 3.2, 0.12, 1.1, 0, 0.42, 0);
  cyl(skiff, M.brass, 0.06, 0.06, 0.6, 1.9, 0.62, 0, 6);
  const skiffLamp = new THREE.Sprite(lampGlowMat);
  skiffLamp.position.set(1.9, 0.92, 0); skiffLamp.scale.set(1.8, 1.8, 1); skiff.add(skiffLamp);
  wharf.add(skiff);
  box(wharf, M.stone, 100, 1.1, 2.2, 0, -0.1, 99.5, 0, true); // quay edge
  for (let i = 0; i < 9; i++) box(wharf, M.woodDark, 0.35, 1.6, 0.35, -32 + i * 8, 0.1, 101.5);
  // River barges moored near the quay
  for (const [bx, bz, ry] of [[-26, 105.5, 0.12], [25, 106.0, -0.08]]) {
    box(wharf, M.woodDark, 6.2, 0.85, 2.1, bx, -0.05, bz, ry);
    box(wharf, M.wood, 5.4, 0.18, 1.7, bx, 0.40, bz, ry);
  }
  // Brick merchant warehouses & alley houses framing the wharf square (leaving center open)
  placeModel(wharf, 'brick_merchant_house', -22, 74, 0, 8.2, 6.4);
  placeModel(wharf, 'london_alley_house', 22, 74, 0, 8.2, 6.2);
  placeModel(wharf, 'london_alley_house', -24, 88, Math.PI / 2, 6.2, 8.2);
  placeModel(wharf, 'brick_merchant_house', 24, 88, -Math.PI / 2, 6.4, 8.2);
  // Rich Blender market stalls
  for (const [sx, sz, ry] of [[-9, 80, 0.2], [-9, 88, -0.1], [11, 84, Math.PI], [13, 92, Math.PI + 0.2]]) {
    placeModel(wharf, 'market_stall_rich', sx, sz, ry, 3.4, 1.7);
  }
  // Cargo: tea chests (prologue evidence) + manifest board + wooden crane
  for (const [x, z, y] of [[4.6, 95, 0.45], [5.8, 95.2, 0.45], [5.2, 95.1, 1.35], [-4, 96, 0.45], [-5.2, 95.8, 0.45]]) {
    box(wharf, M.wood, 1.05, 0.9, 1.05, x, y, z, x * 0.13, y < 1);
    sign(wharf, ['茶'], 0.55, 0.55, x, y, z - 0.54, Math.PI, { bg: '#6e5234', fg: '#f4e6c8' });
  }
  box(wharf, M.woodDark, 0.16, 2.4, 0.16, -1.6, 1.2, 94); box(wharf, M.woodDark, 0.16, 2.4, 0.16, 0.6, 1.2, 94);
  sign(wharf, ['船の記録', '東インド船 入港済み'], 2.6, 1.4, -0.5, 1.75, 94.1, 0, { bg: '#e3d5b6', fg: '#2b1f14', border: '#6e5234' });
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
  placeModel(palace, 'street_arch_gate', 35, -6, Math.PI / 2, 0, 0);
  // Three classical Whitehall palace wings side-by-side
  for (const px of [52, 64, 76]) {
    placeModel(palace, 'palace_facade', px, -20, 0, 12.0, 8.0);
  }
  box(palace, M.stone, 36, 1.0, 5.2, 64, 0.5, -13.4); // palace terrace
  for (let i = 0; i < 3; i++) box(palace, M.stone, 14 - i * 2.4, 0.34, 1.1, 64, 0.17 + i * 0.34, -10.6 + i * 0.55);
  sign(palace, ['ホワイトホール宮殿'], 7.4, 1.25, 64, 5.45, -15.4, 0, { bg: '#cfc4af', fg: '#2b2218', border: '#756652' });
  plane(palace, new THREE.MeshStandardMaterial({ map: signTexture(['CR'], { bg: '#6e1d18', fg: '#f0d9a0', border: '#c99749' }), side: THREE.DoubleSide }),
    2.2, 3.4, 64, 7.6, -15.2, 0);
  // Side wings & courtyard buildings
  placeModel(palace, 'palace_facade', 42, -12, Math.PI / 2, 8.0, 12.0);
  placeModel(palace, 'palace_facade', 86, -12, -Math.PI / 2, 8.0, 12.0);
  placeModel(palace, 'brick_merchant_house', 45, 7, Math.PI / 2, 6.4, 8.0);
  placeModel(palace, 'brick_merchant_house', 83, 7, -Math.PI / 2, 6.4, 8.0);
  placeModel(palace, 'london_tree', 49, 1, 0.2, 1.0, 1.0, 1.05);
  placeModel(palace, 'london_tree', 79, 1, -0.4, 1.0, 1.0, 1.0);
  for (const x of [56, 72]) {
    cyl(palace, M.iron, 0.06, 0.09, 2.6, x, 1.3, -9.5, 6);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.7, 8), M.fire);
    flame.position.set(x, 2.95, -9.5); palace.add(flame);
  }
  // Security office desk with papers (arrest list evidence point)
  box(palace, M.woodDark, 2.6, 0.16, 1.3, 68.5, 1.02, -12.6, 0, true);
  box(palace, M.woodDark, 2.4, 0.95, 1.1, 68.5, 0.48, -12.6);
  box(palace, M.paper, 0.85, 0.05, 0.6, 68.1, 1.13, -12.6, 0.2);
  box(palace, M.paper, 0.8, 0.05, 0.55, 69.0, 1.14, -12.5, -0.3);
  signpost(palace, 52, 2, ['ホワイトホール宮殿']);
  instGroups.street_lamp.addInstance([54, 0, -4, 0]); instGroups.street_lamp.addInstance([74, 0, -4, 0]);
  instGroups.carriage.addInstance([76, 0, 3, -0.2]);

  // ================= TAVERN & TENEMENTS (-58, -58) =================
  const tavern = new THREE.Group(); group.add(tavern);
  placeModel(tavern, 'tavern_building', -58, -68, 0, 10.0, 7.0);
  sign(tavern, ['酒場', '一杯のエール'], 4.2, 1.3, -58, 4.4, -64.1, 0, { bg: '#3d2c1c', fg: '#f0d9a0', border: '#c99749' });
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
    const zPos = -70 + i * 10.0;
    placeModel(tavern, i % 2 === 0 ? 'london_alley_house' : 'brick_merchant_house', -73, zPos, Math.PI / 2, 6.2, 8.2);
    placeModel(tavern, i % 2 === 0 ? 'brick_merchant_house' : 'london_alley_house', -43, zPos, -Math.PI / 2, 6.2, 8.2);
  }
  placeModel(tavern, 'london_alley_house', -58, -38, Math.PI, 8.0, 6.0);
  // Laundry lines + stone well
  for (const [x, z, ry] of [[-66, -52, 0.4], [-50, -48, -0.3]]) {
    const line = cyl(tavern, M.iron, 0.02, 0.02, 9, x, 4.6, z, 5); line.rotation.z = Math.PI / 2; line.rotation.y = ry;
    for (let i = 0; i < 4; i++)
      plane(tavern, new THREE.MeshStandardMaterial({ color: [0xd8d2c4, 0xa8b4bc, 0xc4a8a0, 0x9aa88e][i], side: THREE.DoubleSide, roughness: 0.95 }),
        1.1, 1.5, x - 3.2 + i * 2.1, 3.8, z, ry);
  }
  // Stone well with dressed rim, dark shaft, winch & timber roof
  const wellStone = new THREE.MeshStandardMaterial({ map: tex('stone_albedo', 2, 1), color: 0x7b746a, roughness: 0.94 });
  cyl(tavern, wellStone, 1.08, 1.16, 0.92, -58, 0.46, -50, 14);
  cyl(tavern, wellStone, 1.18, 1.18, 0.14, -58, 0.96, -50, 14);
  cyl(tavern, M.darkWindow, 0.80, 0.80, 0.08, -58, 1.01, -50, 12);
  cyl(tavern, M.woodDark, 0.08, 0.09, 2.5, -59.08, 1.25, -50, 6);
  cyl(tavern, M.woodDark, 0.08, 0.09, 2.5, -56.92, 1.25, -50, 6);
  const winch = cyl(tavern, M.wood, 0.09, 0.09, 2.25, -58, 1.95, -50, 8); winch.rotation.z = Math.PI / 2;
  cyl(tavern, M.iron, 0.015, 0.015, 0.72, -58, 1.56, -50, 5);
  cyl(tavern, M.woodDark, 0.18, 0.14, 0.28, -58, 1.18, -50, 8);
  roof(tavern, M.slate, 2.9, 2.3, 0.95, -58, 2.92, -50);
  colliders.push({ minX: -59.2, maxX: -56.8, minZ: -51.2, maxZ: -48.8, label: 'well' });
  signpost(tavern, -50, -44, ['酒場と長屋']);
  for (const [x, z] of [[-64, -56], [-52, -55], [-66, -44]]) instGroups.barrel.addInstance([x, 0, z, 0.3]);
  instGroups.crate.addInstance([-49, 0, -58, 0.2]);
  instGroups.street_lamp.addInstance([-52, 0, -52, 0]); instGroups.street_lamp.addInstance([-64, 0, -60, 0]);

  // ================= MODERN PROLOGUE STREET (0, -170) =================
  const modern = new THREE.Group(); group.add(modern);
  for (let i = 0; i < 4; i++) {
    modernBuilding(modern, -17, -186 + i * 11, 10, 10, 13 + (i % 2) * 5, M.modernWall, Math.PI / 2, 0.12);
    modernBuilding(modern, 17, -186 + i * 11, 10, 10, 12 + ((i + 1) % 2) * 6, M.modernDark, -Math.PI / 2, 0.12);
  }
  modernBuilding(modern, 0, -192, 24, 8, 15, M.modernWall, 0, 0.1);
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
  // silent plaza benches & plaque
  for (const [x, z, ry] of [[-4, -160, 0.4], [4.5, -161, -0.4], [0, -178, Math.PI]]) {
    box(modern, M.woodDark, 2.4, 0.12, 0.6, x, 0.5, z, ry, true);
    box(modern, M.woodDark, 2.4, 0.5, 0.1, x - Math.sin(ry) * 0.3, 0.85, z - Math.cos(ry) * 0.3, ry);
  }
  box(modern, M.stone, 1.5, 1.15, 0.5, 0, 0.58, -184, 0, true);
  sign(modern, ['この地に', 'コーヒーハウスがあった'], 1.9, 1.0, 0, 0.85, -183.7, 0, { bg: '#c9cdd1', fg: '#3e454c', border: '#7d848c' });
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
    character(modernAlive, 'character_citizen_gent', x + 0.95, z, -Math.PI / 2, [0x4a6a89, 0x7a5a3a, 0x3a5a4a][Math.abs(Math.round(z)) % 3]);
    character(modernAlive, 'character_citizen_woman', x - 0.95, z + 0.4, Math.PI / 2, 0x6a4a5a);
  }
  sign(modernAlive, ['朝のニュース', '街角ビジョン'], 7.5, 2.6, 12.9, 6.4, -176, -Math.PI / 2, { bg: '#20303e', fg: '#eaf4ff', border: '#7ab' });
  for (let i = 0; i < 4; i++)
    plane(modernAlive, new THREE.MeshStandardMaterial({ map: signTexture([['朝刊', '夕刊', '週刊誌', '号外'][i]], { bg: '#f2f0ea', fg: '#22262b' }), side: THREE.DoubleSide }), 0.9, 1.25, 8.75, 1.25, -168.6 + i * 1.05, -Math.PI / 2);
  const modernChanged = new THREE.Group(); modern.add(modernChanged);
  sign(modernChanged, ['地域公式広報窓口'], 6.6, 1.5, -11.0, 3.9, -168, Math.PI / 2, { bg: '#d7dade', fg: '#3e454c', border: '#7d848c' });
  plane(modernChanged, new THREE.MeshStandardMaterial({ color: 0x9aa4ac, roughness: 0.35 }), 6.4, 2.6, -11.0, 1.55, -168, Math.PI / 2);
  sign(modernChanged, ['本日の公式通達'], 7.5, 2.6, 12.85, 6.4, -176, -Math.PI / 2, { bg: '#f2f2f2', fg: '#222', border: '#999' });
  modernChanged.visible = false;
  // Bell tower above the coffeehouse plaza (interlude shots)
  const bellTower = new THREE.Group(); group.add(bellTower);
  box(bellTower, M.brick, 3.2, 15, 3.2, 16, 7.5, 16, 0, true);
  box(bellTower, M.stone, 3.8, 2.6, 3.8, 16, 16.2, 16);
  roof(bellTower, M.slate, 4.2, 4.2, 3.4, 16, 19.2, 16);
  plane(bellTower, M.darkWindow, 1.4, 2.0, 16, 16.2, 14.05, Math.PI);
  cyl(bellTower, M.brass, 0.55, 0.75, 1.0, 16, 15.9, 14.2, 12);
  colliders.push(
    { minX: -14, maxX: 14, minZ: -156.5, maxZ: -155.5, label: 'modern_wall_s' },
    { minX: -14.5, maxX: -13.5, minZ: -190, maxZ: -156, label: 'modern_wall_w' },
    { minX: 13.5, maxX: 14.5, minZ: -190, maxZ: -156, label: 'modern_wall_e' },
  );

  // ---- Plaza signposts (wayfinding to each district) ----
  signpost(group, -13, 12, ['← 印刷所の路地']);
  signpost(group, 3.2, 20, ['波止場・市場 ↓']);
  signpost(group, 13, -2, ['宮殿 →']);
  signpost(group, -11, -3, ['酒場と長屋 ↖']);

  // ================= CRISIS GROUPS (toggled by stats) =================
  const crowd = (parent, cx, cz, n, tint, spread = 4.5) => {
    const g = new THREE.Group(); parent.add(g);
    const types = ['character_citizen', 'character_citizen_dock', 'character_citizen_gent', 'character_citizen_woman'];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = spread * (0.45 + ((i * 37) % 10) / 18);
      character(g, types[i % types.length], cx + Math.cos(a) * r, cz + Math.sin(a) * r * 0.7, a + Math.PI / 2, tint);
    }
    g.visible = false;
    return g;
  };
  const crisisPrintCrowd = crowd(group, -62, 4, 10, 0x5c4632);
  for (let i = 0; i < 8; i++) {
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14), M.stone);
    s.position.set(-65 + (i * 1.3) % 6, 0.14, 0.5 + (i % 3)); crisisPrintCrowd.add(s);
  }
  const crisisPalaceGuards = new THREE.Group(); group.add(crisisPalaceGuards);
  for (let i = 0; i < 6; i++) character(crisisPalaceGuards, 'character_security', 54 + i * 4, -8.2, Math.PI, 0x6e1d18);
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
  character(endingClosure, 'character_security', -2.6, 1.6, Math.PI, 0x6e1d18);
  character(endingClosure, 'character_security', 2.6, 1.6, Math.PI, 0x6e1d18);
  endingClosure.visible = false;

  const endingConditional = new THREE.Group(); group.add(endingConditional);
  sign(endingConditional, ['営業許可', '名簿提出の義務あり'], 2.8, 1.4, 3.4, 2.6, -0.6, 0, { bg: '#e7dac0', fg: '#2e4a2e' });
  character(endingConditional, 'character_security', 5.2, 1.4, Math.PI, 0x6e1d18);
  for (let i = 0; i < 4; i++) {
    const t = ['character_citizen_gent', 'character_citizen', 'character_citizen_dock', 'character_citizen_gent'][i];
    character(endingConditional, t, -4 + i * 2.4, 5.5 + (i % 2), Math.PI + 0.3 * (i - 1.5), [0x4a3525, 0x2a3b4c, 0x3b452d, 0x62452b][i]);
  }
  endingConditional.visible = false;

  const endingFree = new THREE.Group(); group.add(endingFree);
  for (let i = 0; i < 7; i++) {
    plane(endingFree, new THREE.MeshStandardMaterial({ map: signTexture([i % 2 ? '陰謀を暴け' : '号外 号外'], { bg: '#efe3c8', fg: '#7a1d12' }), side: THREE.DoubleSide }),
      1.3, 1.8, -7 + i * 2.3, 2.0, 2.8 + (i % 2) * 1.4, (i % 3 - 1) * 0.25);
  }
  for (let i = 0; i < 8; i++) {
    const t = ['character_citizen', 'character_citizen_dock', 'character_citizen_gent', 'character_citizen_woman'][i % 4];
    character(endingFree, t, -6 + i * 1.8, 7.5 + (i % 3) * 1.2, Math.PI + (i % 2 ? 0.4 : -0.4), [0x5c2d26, 0x2a3b4c, 0x4a3525, 0x3b452d][i % 4]);
  }
  const fire3 = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 8), M.fire);
  fire3.position.set(8.6, 0.9, 5.5); endingFree.add(fire3);
  box(endingFree, M.woodDark, 2.4, 0.45, 1.3, 8.6, 0.35, 5.5, 0.5);
  endingFree.visible = false;

  // modern epilogue variants
  const modernOpen = new THREE.Group(); group.add(modernOpen);
  plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture(['カフェ', '営業中'], { bg: '#f3e2c2', fg: '#5e3a16', border: '#c99749' }) }),
    6.2, 2.6, -11.35, 2.0, -168, Math.PI / 2);
  for (const [x, z] of [[-8.5, -165], [-8.5, -171]]) {
    cyl(modernOpen, M.wood, 0.55, 0.55, 0.08, x, 0.78, z, 14);
    cyl(modernOpen, M.iron, 0.05, 0.05, 0.78, x, 0.39, z, 6);
    character(modernOpen, 'character_citizen_gent', x + 1.0, z, -Math.PI / 2, 0x5a6a79);
  }
  plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture(['新聞あります'], { bg: '#f3e2c2', fg: '#5e3a16', border: '#c99749' }) }),
    4.2, 0.8, 8.68, 1.55, -166, -Math.PI / 2);
  for (let i = 0; i < 4; i++)
    plane(modernOpen, new THREE.MeshStandardMaterial({ map: signTexture([['朝刊', '夕刊', '週刊', '号外'][i]], { bg: '#f2f0ea', fg: '#22262b' }), side: THREE.DoubleSide }),
      0.85, 1.15, 9.15, 1.15, -167.6 + i * 1.05, -Math.PI / 2);
  modernOpen.visible = false;

  const modernFree = new THREE.Group(); modernOpen.add(modernFree);
  for (let i = 0; i < 6; i++) {
    character(modernFree, i % 2 === 0 ? 'character_citizen_gent' : 'character_citizen_woman', -4 + i * 1.7, -162.5 + (i % 2), Math.PI, [0x8a4a3a, 0x3a5a7a, 0x5a7a4a][i % 3]);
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
    waterTex: M.water.bumpMap,
    skiff,
    lampGlowMat,
  };
}
