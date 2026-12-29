import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { buildDistricts } from './districts.js';

/**
 * 1675 London Phase 1 — World Builder
 *
 * - Loads Blender-generated GLBs from ./assets/*.glb
 * - Extracts LOD0 (0-25m), LOD1 (25-80m), LOD2 (80m+) hierarchies
 * - Builds GPU InstancedMesh LOD pools for shared props (window_frame, chimney, crate, barrel, carriage, street_lamp, townhouse_row)
 * - Registers crisp 2D AABB colliders for walls (with open doorway), furniture, props, and block perimeter
 * - Dynamically renders stats-reactive parchment CanvasTextures onto NoticeParchment / BroadsheetParchment
 */

export const LOD_DIST_MID = 25;
export const LOD_DIST_FAR = 80;

export class InstancedLODGroup {
  constructor(name, lodNodes, parentGroup) {
    this.name = name;
    this.instances = []; // { position: THREE.Vector3, matrix: THREE.Matrix4 }
    this.lodBatches = { LOD0: [], LOD1: [], LOD2: [] };
    this.group = new THREE.Group();
    this.group.name = `Instanced_${name}`;
    parentGroup.add(this.group);

    for (const lodKey of ['LOD0', 'LOD1', 'LOD2']) {
      const src = lodNodes[lodKey];
      if (!src) continue;
      src.updateMatrixWorld(true);
      src.traverse((child) => {
        if (child.isMesh && child.geometry) {
          // Ensure material array or single material works with InstancedMesh
          const geo = child.geometry.clone();
          geo.applyMatrix4(child.matrixWorld);
          const mat = child.material;
          const im = new THREE.InstancedMesh(geo, mat, 64);
          im.count = 0;
          im.castShadow = lodKey === 'LOD0';
          im.receiveShadow = lodKey !== 'LOD2';
          im.frustumCulled = false; // managed per-instance via distance/frustum
          this.group.add(im);
          this.lodBatches[lodKey].push(im);
        }
      });
    }
  }

  addInstance(position, rotationY = 0, scale = 1, rotX = 0, rotZ = 0) {
    const pos = new THREE.Vector3(position[0], position[1], position[2]);
    const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotationY, rotZ));
    const scl = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
    const matrix = new THREE.Matrix4().compose(pos, quat, scl);
    this.instances.push({ position: pos, matrix });
  }

  finalizeCapacity() {
    const maxN = Math.max(1, this.instances.length);
    for (const lodKey of ['LOD0', 'LOD1', 'LOD2']) {
      for (let i = 0; i < this.lodBatches[lodKey].length; i++) {
        const old = this.lodBatches[lodKey][i];
        if (old.instanceMatrix.count < maxN) {
          const replacement = new THREE.InstancedMesh(old.geometry, old.material, maxN);
          replacement.castShadow = old.castShadow;
          replacement.receiveShadow = old.receiveShadow;
          replacement.frustumCulled = false;
          replacement.count = 0;
          this.group.remove(old);
          this.group.add(replacement);
          this.lodBatches[lodKey][i] = replacement;
        }
      }
    }
  }

  update(cameraPos, frustum = null) {
    const counts = { LOD0: 0, LOD1: 0, LOD2: 0, culled: 0, bandLOD0: 0, bandLOD1: 0, bandLOD2: 0 };
    const lists = { LOD0: [], LOD1: [], LOD2: [] };

    for (let i = 0; i < this.instances.length; i++) {
      const inst = this.instances[i];
      const dist = cameraPos.distanceTo(inst.position);
      if (dist < LOD_DIST_MID) counts.bandLOD0 += 1;
      else if (dist < LOD_DIST_FAR) counts.bandLOD1 += 1;
      else counts.bandLOD2 += 1;
      if (frustum && dist > 12) {
        // Quick sphere check (~6m radius covers largest townhouse/carriage)
        _tmpSphere.center.copy(inst.position);
        _tmpSphere.radius = 8.0;
        if (!frustum.intersectsSphere(_tmpSphere)) {
          counts.culled += 1;
          continue;
        }
      }
      if (dist < LOD_DIST_MID) {
        lists.LOD0.push(inst.matrix);
      } else if (dist < LOD_DIST_FAR) {
        lists.LOD1.push(inst.matrix);
      } else {
        lists.LOD2.push(inst.matrix);
      }
    }

    for (const lodKey of ['LOD0', 'LOD1', 'LOD2']) {
      const mats = lists[lodKey];
      counts[lodKey] = mats.length;
      for (const im of this.lodBatches[lodKey]) {
        im.count = mats.length;
        for (let j = 0; j < mats.length; j++) {
          im.setMatrixAt(j, mats[j]);
        }
        im.instanceMatrix.needsUpdate = true;
      }
    }
    return counts;
  }
}

const _tmpSphere = new THREE.Sphere();

export function splitLODNodes(gltfScene, prefix) {
  const lods = { LOD0: null, LOD1: null, LOD2: null };
  for (const child of [...gltfScene.children]) {
    if (child.name.includes('LOD0')) lods.LOD0 = child;
    else if (child.name.includes('LOD1')) lods.LOD1 = child;
    else if (child.name.includes('LOD2')) lods.LOD2 = child;
  }
  // Fallback for assets shipped without LOD0/1/2 node naming (the 2026-12-13
  // Blender round may or may not follow the convention): treat the whole
  // scene as LOD0 so the prop renders instead of silently vanishing.
  // Existing assets all carry LOD nodes and never take this path.
  if (!lods.LOD0 && !lods.LOD1 && !lods.LOD2) lods.LOD0 = gltfScene;
  // Reset transforms on extracted LOD roots
  for (const k of ['LOD0', 'LOD1', 'LOD2']) {
    if (lods[k]) {
      lods[k].position.set(0, 0, 0);
      lods[k].updateMatrixWorld(true);
    }
  }
  return lods;
}

export function createThreeLOD(lods, name) {
  const lod = new THREE.LOD();
  lod.name = name;
  if (lods.LOD0) {
    const g0 = lods.LOD0.clone(true);
    g0.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        c.receiveShadow = true;
      }
    });
    lod.addLevel(g0, 0);
  }
  if (lods.LOD1) {
    const g1 = lods.LOD1.clone(true);
    g1.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = false;
        c.receiveShadow = true;
      }
    });
    lod.addLevel(g1, LOD_DIST_MID);
  }
  if (lods.LOD2) {
    const g2 = lods.LOD2.clone(true);
    g2.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = false;
        c.receiveShadow = false;
      }
    });
    lod.addLevel(g2, LOD_DIST_FAR);
  }
  return lod;
}

export class NoticeBoardRenderer {
  constructor() {
    this.royalCanvas = document.createElement('canvas');
    this.royalCanvas.width = 512;
    this.royalCanvas.height = 512;
    this.royalTex = new THREE.CanvasTexture(this.royalCanvas);
    this.royalTex.colorSpace = THREE.SRGBColorSpace;

    this.flyerCanvas = document.createElement('canvas');
    this.flyerCanvas.width = 512;
    this.flyerCanvas.height = 512;
    this.flyerTex = new THREE.CanvasTexture(this.flyerCanvas);
    this.flyerTex.colorSpace = THREE.SRGBColorSpace;
  }

  updateFromStats(noticeContent) {
    this._drawSheet(
      this.royalCanvas,
      noticeContent.royalTitle,
      noticeContent.royalLines,
      noticeContent.alertBand,
      true
    );
    this.royalTex.needsUpdate = true;

    this._drawSheet(
      this.flyerCanvas,
      noticeContent.flyerTitle,
      noticeContent.flyerLines,
      noticeContent.rumorBand,
      false
    );
    this.flyerTex.needsUpdate = true;
  }

  _drawSheet(canvas, title, lines, band, isRoyal) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;

    // Parchment tone varies slightly with tension band
    ctx.fillStyle = isRoyal ? '#e5d8b8' : (band === 'high' ? '#d8c2a0' : '#dfd2b5');
    ctx.fillRect(0, 0, W, H);

    // Subtle paper grain & weathered edge
    ctx.strokeStyle = band === 'high' ? '#7a2515' : '#6e583b';
    ctx.lineWidth = isRoyal ? 14 : 8;
    ctx.strokeRect(14, 14, W - 28, H - 28);

    // Royal crest / seal or flyer stamp
    ctx.fillStyle = isRoyal ? '#8c2218' : '#2a221c';
    ctx.beginPath();
    ctx.arc(W * 0.5, 76, isRoyal ? 26 : 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3e7ca';
    ctx.font = 'bold 20px serif';
    ctx.textAlign = 'center';
    ctx.fillText(isRoyal ? 'CR' : '!', W * 0.5, 83);

    // Title
    ctx.fillStyle = isRoyal && band === 'high' ? '#8c1912' : '#241a12';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(title, W * 0.5, 145);

    // Divider
    ctx.strokeStyle = '#6b5539';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, 165);
    ctx.lineTo(W - 48, 165);
    ctx.stroke();

    // Wrapped lines
    ctx.textAlign = 'left';
    ctx.font = '22px sans-serif';
    ctx.fillStyle = '#2d2219';
    let y = 212;
    for (const line of lines) {
      const wrapped = this._wrapChars(line, 18);
      for (const seg of wrapped) {
        ctx.fillText(seg, 44, y);
        y += 34;
      }
      y += 10;
    }

    if (band === 'high') {
      ctx.save();
      ctx.translate(W * 0.72, H * 0.84);
      ctx.rotate(-0.22);
      ctx.strokeStyle = '#9b1c14';
      ctx.lineWidth = 4;
      ctx.strokeRect(-72, -24, 144, 48);
      ctx.fillStyle = '#9b1c14';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(isRoyal ? '厳戒令' : '騒乱警戒', 0, 9);
      ctx.restore();
    }
  }

  _wrapChars(text, maxChars) {
    const out = [];
    for (let i = 0; i < text.length; i += maxChars) {
      out.push(text.slice(i, i + maxChars));
    }
    return out;
  }
}

const TEXTURE_NAMES = [
  'brick_albedo', 'brick_normal', 'brick_roughness',
  'cobble_wet_albedo', 'cobble_wet_normal', 'cobble_wet_roughness',
  'plaster_albedo', 'plaster_normal', 'plaster_roughness',
  'slate_albedo', 'slate_normal', 'slate_roughness',
  'stone_albedo', 'stone_normal', 'stone_roughness',
  'wood_albedo', 'wood_normal', 'wood_roughness',
];

function decodeB64(b64) {
  const bin = atob(b64.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function loadAndBuildWorld(scene, statsEngine) {
  // Textures are shared external WebPs (tools/optimize_assets.py), shipped
  // base64-encoded like the GLBs. Preload them as blob URLs and redirect
  // the GLBs' textures/<name>.webp URIs to those blobs. Locally, where the
  // .b64 files may be absent, the plain .webp path is used as-is.
  const textureBlobs = new Map();
  await Promise.all(
    TEXTURE_NAMES.map(async (name) => {
      const res = await fetch(`./assets/textures/${name}.webp.b64`);
      if (res.ok) {
        const bytes = decodeB64(await res.text());
        textureBlobs.set(name, URL.createObjectURL(new Blob([bytes], { type: 'image/webp' })));
      }
    })
  );
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    const m = url.match(/textures\/([\w-]+)\.webp$/);
    return (m && textureBlobs.get(m[1])) || url;
  });
  const loader = new GLTFLoader(manager);
  const assetNames = [
    'coffee_house',
    'townhouse_row',
    'cobble_plaza',
    'table',
    'chair',
    'counter',
    'fireplace',
    'notice_board',
    'street_lamp',
    'window_frame',
    'chimney',
    'crate',
    'barrel',
    'carriage',
    'character_protagonist',
    'character_king',
    'character_merchant',
    'character_publisher',
    'character_security',
    'character_wife',
    'character_citizen',
    'character_citizen_dock',
    'character_citizen_gent',
    'character_citizen_woman',
    // 2026-12-13 Blender round (historical-props set).
    'long_table_set',
    'candle_auction',
    'mail_shelf',
    'coffee_equipment',
    'hanging_sign',
    'thames_ship',
    'cargo_stack',
    'mud_puddle',
    // 2026-12-22 Cityscape & landmark Blender round.
    'london_alley_house',
    'brick_merchant_house',
    'palace_facade',
    'tavern_building',
    'printing_shop',
    'london_spire_landmark',
    'street_arch_gate',
    'market_stall_rich',
    'london_tree',
    'stone_curb_wall',
  ];

  const OPTIONAL_ASSETS = new Set([
    'long_table_set', 'candle_auction', 'mail_shelf', 'coffee_equipment',
    'hanging_sign', 'thames_ship', 'cargo_stack', 'mud_puddle',
  ]);

  const loaded = {};
  await Promise.all(
    assetNames.map(async (name) => {
      try {
        // Published build ships GLBs base64-encoded (text-only push path)
        const res = await fetch(`./assets/${name}.glb.b64`);
        let gltf;
        if (res.ok) {
          const bytes = decodeB64(await res.text());
          gltf = await loader.parseAsync(bytes.buffer, './assets/');
        } else {
          gltf = await loader.loadAsync(`./assets/${name}.glb`);
        }
        loaded[name] = splitLODNodes(gltf.scene, name);
      } catch (err) {
        if (!OPTIONAL_ASSETS.has(name)) throw err;
        console.warn(`[worldBuilder] optional asset not available yet: ${name}`);
        loaded[name] = null;
      }
    })
  );

  // Enhance cobble_wet material for wet puddle reflections
  const cobbleLods = loaded.cobble_plaza;
  for (const k of ['LOD0', 'LOD1']) {
    if (!cobbleLods[k]) continue;
    cobbleLods[k].traverse((c) => {
      if (c.isMesh) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        for (const m of mats) {
          if (m && m.name && m.name.includes('CobbleWet')) {
            m.color.setHex(0xb3aa9b); // damp dark setts, not silver
            m.roughnessMap = null; // 濡れ部分の粗さマップが低すぎて逆光で白飛びする
            m.roughness = 0.68;
            m.normalScale?.multiplyScalar(0.4); // 逆光(波止場)で白く飛ぶのを抑える
            m.needsUpdate = true;
          }
        }
      }
    });
  }

  // Puddles: matte the mud/rim so only the water itself reflects (they read as metal discs otherwise).
  for (const lod of Object.values(loaded.mud_puddle || {})) {
    lod?.traverse((c) => {
      if (!c.isMesh) return;
      for (const m of Array.isArray(c.material) ? c.material : [c.material]) {
        if (!m?.name) continue;
        // 縁がくっきりした円盤に見えないよう、地面の石畳を透かす
        m.transparent = true; m.depthWrite = false;
        if (m.name.includes('PuddleWater')) { m.roughness = 0.22; m.opacity = 0.55; }
        else { m.roughness = 0.95; m.opacity = 0.28; m.color.multiplyScalar(0.5); }
      }
    });
  }

  // Dynamic canvas textures for notice board
  const noticeRenderer = new NoticeBoardRenderer();
  noticeRenderer.updateFromStats(statsEngine.getNoticeContent());
  for (const k of ['LOD0', 'LOD1', 'LOD2']) {
    if (!loaded.notice_board[k]) continue;
    loaded.notice_board[k].traverse((c) => {
      if (c.isMesh) {
        const mats = Array.isArray(c.material) ? c.material : [c.material];
        for (const m of mats) {
          if (!m) continue;
          if (m.name === 'NoticeParchment') {
            m.map = noticeRenderer.royalTex;
            m.color.setHex(0xffffff);
            m.needsUpdate = true;
          } else if (m.name === 'BroadsheetParchment') {
            m.map = noticeRenderer.flyerTex;
            m.color.setHex(0xffffff);
            m.needsUpdate = true;
          }
        }
      }
    });
  }

  const worldGroup = new THREE.Group();
  worldGroup.name = 'WorldPhase1';
  scene.add(worldGroup);

  const uniqueLODs = [];
  const placeUnique = (assetName, pos, rotY = 0, scale = 1) => {
    if (!loaded[assetName]) return null; // optional asset not generated yet
    const lodObj = createThreeLOD(loaded[assetName], assetName);
    lodObj.position.set(pos[0], pos[1], pos[2]);
    lodObj.rotation.y = rotY;
    lodObj.scale.setScalar(scale);
    worldGroup.add(lodObj);
    uniqueLODs.push(lodObj);
    return lodObj;
  };

  // 1. Cobblestone plaza & London street corridor
  placeUnique('cobble_plaza', [0, 0, -12], 0);

  // 2. Coffee house centered at (0, 0, -6): front wall at z = -1, doorway x: -1.4..+1.4
  placeUnique('coffee_house', [0, 0, -6], 0);

  // 3. Interior hero furnishings
  // Fireplace against back-left interior wall (z = -10.3)
  placeUnique('fireplace', [-3.8, 0, -10.25], 0);
  // Serving counter back-right interior (z = -8.6)
  placeUnique('counter', [3.6, 0, -8.8], 0);

  // Hero conversation table (Merchant + Publisher + Empty seat for player)
  placeUnique('table', [-2.2, 0, -5.2], 0);
  placeUnique('chair', [-3.4, 0, -5.2], Math.PI / 2); // Merchant seat (facing +X)
  placeUnique('chair', [-2.2, 0, -6.2], 0);           // Publisher seat (facing +Z)
  placeUnique('chair', [-1.0, 0, -5.2], -Math.PI / 2); // Empty player eavesdrop chair!

  // Additional interior tables & chairs
  // East small table moved 2026-12-13 from [3.6,0,-4.4] to [4.6,0,-3.5]
  // (chairs follow) to open the east aisle beside the new central long
  // table (bench east edge x≈2.23, this table's west chair edge x≈3.4,
  // leaving a ≈1.17m walkway to the counter). No NPC/story anchor uses it.
  placeUnique('table', [4.6, 0, -3.5], Math.PI / 2);
  placeUnique('chair', [5.5, 0, -3.5], -Math.PI / 2);
  placeUnique('chair', [3.7, 0, -3.5], Math.PI / 2);

  placeUnique('table', [0.2, 0, -8.4], 0);
  placeUnique('chair', [-0.9, 0, -8.4], Math.PI / 2);

  // 4. Notice board in the square
  const noticePos = [5.4, 0, 7.6];
  placeUnique('notice_board', noticePos, -0.45);

  // 4b. 2026-12-13 historical-props round. Interior reference frame:
  // walls x=±6.7, z=-10.7..-1.3, doorway x=-1.35..+1.35 at z=-1;
  // hero table [-2.2,-5.2] with merchant/publisher/eavesdrop seats,
  // fireplace [-3.8,-10.25], counter [3.6,-8.8], patron [2.3,-7.85],
  // counterSpot [2.2,-7.2], stand-up point after eavesdropping [-0.2,-5.2]
  // (main.js), prologue teleport [0.5,-2.2], interior cine cams
  // [1.8,1.9,-3.2] / [0.8,1.8,-3.6] looking at the hero table.
  // Footprints verified from the generated GLBs (2026-12-13, LOD node
  // bounds): long table 4.2×2.06m overall incl. benches, h=1.06; auction
  // desk 1.72×0.97m, h=1.62; mail shelf 1.9×0.42m, h=1.69; coffee
  // equipment 3.17×1.23m, h=1.49; hanging sign 1.86 wide, panel
  // y=0.99..2.72 in local space; ship 16.77×5.4m, h=10.68, hull x
  // -7.44..+9.33 (bow +X), keel y≈0; cargo 2.58×2.37m, h=2.14; mud
  // discs 3.74×2.43m, y=-0.02..0.05. All eight carry LOD0/1/2 nodes.

  // Central long shared table (the penny-university table everyone crowds
  // around), length 4.2m turned along Z so the room keeps two aisles:
  // west aisle between hero table/eavesdrop chair (x≈-1.0) and bench edge
  // (x≈0.17) for the seat approach — the stand-up point [-0.2,-5.2] stays
  // 0.37m clear of the bench — east aisle (x≈2.23..3.4) to the counter.
  // Footprint x≈0.17..2.23, z=-7.0..-2.8: south end clears the doorway
  // lane and the [0.5,-2.2] teleport by 0.6m; north end leaves a 0.85m
  // gap to the back table collider (z=-7.85) and stays west of the patron.
  // Cine cams sit above its south-east corner (tabletop 0.78m), so it
  // reads as foreground under the "long wooden table" prologue line.
  placeUnique('long_table_set', [1.2, 0, -4.9], Math.PI / 2);

  // Candle auction (Garraway's pin-in-the-candle sale) in the south-west
  // foreground: first thing seen from the doorway, clear of the hero
  // table (merchant chair x=-3.7) and of the door-to-seat west aisle.
  // Slight angle toward the entrance so the candle/ledger face arrivals.
  placeUnique('candle_auction', [-4.85, 0, -3.25], 0.18);

  // Poste-restante mail shelf on the west wall, north stretch beside the
  // fireplace (letters read by firelight). Rotated so its front (+Z local)
  // faces +X into the room; 1.9m along the wall spans z=-9.55..-7.65,
  // depth x=-6.64..-6.22 against the wall face (x=-6.7), keeping a
  // ≈1.1m passage between shelf face and fireplace (x from -5.1).
  placeUnique('mail_shelf', [-6.45, 0, -8.6], Math.PI / 2);

  // Coffee equipment behind the counter's east end (NE corner): pots,
  // grinder, sacks, sugar, tobacco, scales where staff would work, seen
  // over the counter from counterSpot. The set is 3.17m wide × 1.23m
  // deep, so centred at [4.95,-10.0] it spans x=3.37..6.54 (east wall
  // x=6.7) and z=-10.66..-9.43 — back wall z=-10.7 behind it, counter
  // collider z=-9.3..-8.3 in front, patron's spot [2.3,-7.85] untouched.
  placeUnique('coffee_equipment', [4.95, 0, -10.0], 0);

  // Hanging sign on the front facade, east of the doorway (door x=±1.35,
  // lamps at x=±2.4/z=0.2, ground windows at x=±4.2). Panel turned
  // perpendicular to the facade (rotY=PI/2) so it reads along the street.
  // The asset's panel sits at local y=0.99..2.72 (bracket, no post), so
  // it is raised 1.15m to hang between floors with its bottom edge at
  // ≈2.14m, above head height over the walkway; no collider needed.
  placeUnique('hanging_sign', [3.15, 1.15, -0.55], Math.PI / 2);

  // Mud & puddle discs on the plaza and the avenue south (street to the
  // wharf runs x≈±4.5, z=6..90 in districts.js). Walk-through dressing,
  // no colliders; y=0.03 lifts them off the cobble plane to avoid
  // z-fighting. Kept off the doorway lane, notice board [5.4,7.6] and
  // the signposts; NPC plaza/avenue routes pass over them harmlessly.
  const mudSpots = [
    [-3.5, 3.8, 0.4, 1.1],   // plaza, west of the door lane
    [4.8, 4.6, -0.7, 0.9],   // plaza east, clear of notice board
    [-6.5, 11.5, 1.2, 1.3],  // plaza south-west
    [2.5, 16.5, 0.2, 1.0],   // avenue head
    [-2.2, 28.0, -0.5, 1.0], // avenue mid (disc 3.74m wide, stays on street)
    [2.8, 44.0, 0.9, 0.85],  // avenue far (LOD1 dressing)
  ];
  for (const [x, z, ry, s] of mudSpots) {
    placeUnique('mud_puddle', [x, 0.03, z], ry, s);
  }

  // Cargo stacks (≈2.5m square): plaza edges + wharf quay. Plaza spots
  // sit beside the existing crate clusters, off the NPC plaza loops
  // (npcBubble ROUTES 0/1) and clear of lamps/signposts/townhouses.
  // Wharf reference (districts.js): quay edge z=99.5, stalls at
  // [-9,80]/[-9,88]/[11,84]/[13,92], tea chests x≈±5/z≈95-96, crane
  // post [-13,97] with its load hanging at [-7.6,3.6,97], manifest
  // board [-0.5,94], warehouses x=±19/z=74 and [-22,92].
  const cargoSpots = [
    // [x, z, rotY, scale, label]
    [13.0, 10.5, 0.12, 1.0, 'cargo_plaza_east'],
    [-12.6, 3.2, -0.1, 0.9, 'cargo_plaza_west'],
    [-8.5, 96.2, 0.08, 1.1, 'cargo_wharf_crane'], // under the crane load
    [8.5, 96.5, -0.14, 0.9, 'cargo_wharf_east'],  // east of the tea chests
    [21.0, 93.0, 0.2, 1.0, 'cargo_wharf_far_east'],
  ];
  for (const [x, z, ry, s] of cargoSpots) {
    placeUnique('cargo_stack', [x, 0, z], ry, s);
  }

  // Thames ship moored on the river west of the existing procedural
  // East Indiaman (districts.js: hull centre [10,110], river plane
  // z=99..133 at y=-0.35, quay z=99.5). The 16.77m hull (bow +X, beam
  // 5.4m) spans x≈-21.4..-4.7, z≈109.3..114.7: clear of the procedural
  // ship (x from ≈1.5), visual centre x≈-13 facing the crane at
  // [-13,97] so the unloading story reads across the quay. y=-0.4 puts
  // the keel just under the water plane. Both ships stay for now;
  // retiring the procedural one is a separate call once the Blender
  // hull is verified in place.
  placeUnique('thames_ship', [-14, -0.4, 112], 0.08);
  // 2隻目: 旧プロシージャル船の位置に、向きを変えて（船首が西向き）
  placeUnique('thames_ship', [12, -0.4, 111], Math.PI - 0.14, 0.92);

  // 5. Instanced Shared Props across 3 LOD ranges (0-25m, 25-80m, 80m+)
  const instGroups = {
    window_frame: new InstancedLODGroup('window_frame', loaded.window_frame, worldGroup),
    chimney: new InstancedLODGroup('chimney', loaded.chimney, worldGroup),
    crate: new InstancedLODGroup('crate', loaded.crate, worldGroup),
    barrel: new InstancedLODGroup('barrel', loaded.barrel, worldGroup),
    carriage: new InstancedLODGroup('carriage', loaded.carriage, worldGroup),
    street_lamp: new InstancedLODGroup('street_lamp', loaded.street_lamp, worldGroup),
    townhouse_row: new InstancedLODGroup('townhouse_row', loaded.townhouse_row, worldGroup),
    london_alley_house: new InstancedLODGroup('london_alley_house', loaded.london_alley_house, worldGroup),
    brick_merchant_house: new InstancedLODGroup('brick_merchant_house', loaded.brick_merchant_house, worldGroup),
    london_spire_landmark: new InstancedLODGroup('london_spire_landmark', loaded.london_spire_landmark, worldGroup),
    london_tree: new InstancedLODGroup('london_tree', loaded.london_tree, worldGroup),
    stone_curb_wall: new InstancedLODGroup('stone_curb_wall', loaded.stone_curb_wall, worldGroup),
  };

  // Window frames on coffee house & side buildings
  instGroups.window_frame.addInstance([-4.2, 0.98, -1.0], 0);
  instGroups.window_frame.addInstance([4.2, 0.98, -1.0], 0);
  instGroups.window_frame.addInstance([-4.8, 4.65, -0.78], 0);
  instGroups.window_frame.addInstance([-1.6, 4.65, -0.78], 0);
  instGroups.window_frame.addInstance([1.6, 4.65, -0.78], 0);
  instGroups.window_frame.addInstance([4.8, 4.65, -0.78], 0);
  for (const zOff of [3, 11, 19]) {
    instGroups.window_frame.addInstance([-15.6, 1.1, zOff], Math.PI / 2);
    instGroups.window_frame.addInstance([15.6, 1.1, zOff], -Math.PI / 2);
  }

  // Architectural street framing: alternating brick post-Fire merchant houses,
  // half-timbered jettied alley houses, and townhouses around plaza + avenue.
  instGroups.brick_merchant_house.addInstance([-11.2, 0, -6.5], 0);
  instGroups.london_alley_house.addInstance([11.2, 0, -6.5], 0);
  instGroups.london_alley_house.addInstance([-19.2, 0, 2.5], Math.PI / 2);
  instGroups.brick_merchant_house.addInstance([-19.2, 0, 11.2], Math.PI / 2);
  instGroups.london_alley_house.addInstance([-19.2, 0, 19.8], Math.PI / 2);
  instGroups.brick_merchant_house.addInstance([19.2, 0, 2.5], -Math.PI / 2);
  instGroups.london_alley_house.addInstance([19.2, 0, 11.2], -Math.PI / 2);
  instGroups.brick_merchant_house.addInstance([19.2, 0, 19.8], -Math.PI / 2);

  // Avenue south toward the Thames (stops at z=67 before opening into Wharf Market square)
  for (const [idx, zPos] of [31, 40, 49, 58, 67].entries()) {
    const leftGroup = idx % 2 === 0 ? instGroups.london_alley_house : instGroups.brick_merchant_house;
    const rightGroup = idx % 2 === 0 ? instGroups.brick_merchant_house : instGroups.london_alley_house;
    leftGroup.addInstance([-14.8, 0, zPos], Math.PI / 2);
    rightGroup.addInstance([14.8, 0, zPos], -Math.PI / 2);
  }
  // Keep townhouse_row populated across LOD0/1/2 bands as backing London blocks
  instGroups.townhouse_row.addInstance([-26.0, 0, -14.0], 0);
  instGroups.townhouse_row.addInstance([26.0, 0, -14.0], 0);
  for (const [zPos, xOff] of [[36, 25.0], [62, 25.0], [90, 29.0]]) {
    instGroups.townhouse_row.addInstance([-xOff, 0, zPos], Math.PI / 2);
    instGroups.townhouse_row.addInstance([xOff, 0, zPos], -Math.PI / 2);
  }

  // City skyline landmarks: Wren-style post-Fire London church spires rising above rooftops
  instGroups.london_spire_landmark.addInstance([-30, 0, -28], 0.2);
  instGroups.london_spire_landmark.addInstance([34, 0, 32], -0.15);
  instGroups.london_spire_landmark.addInstance([-44, 0, 62], 0.35);
  instGroups.london_spire_landmark.addInstance([50, 0, -40], -0.25);
  instGroups.london_spire_landmark.addInstance([-84, 0, -24], 0.1);

  // Plaza & avenue street trees (late-autumn December plane trees)
  for (const [tx, tz, ry, sc] of [
    [-12.5, 13.5, 0.4, 1.0],
    [13.5, 15.5, -0.7, 0.92],
    [-9.2, 27.0, 1.1, 0.95],
    [9.2, 46.0, -0.5, 1.05],
    [-9.2, 64.0, 0.2, 0.9],
  ]) {
    instGroups.london_tree.addInstance([tx, 0, tz], ry, sc);
  }

  // Stone curb walls / Thames embankment parapets along the plaza edge & wharf quay
  for (const kx of [-24, -18, -12, -6, 6, 12, 18, 24]) {
    instGroups.stone_curb_wall.addInstance([kx, 0, 99.6], 0);
  }
  placeUnique('street_arch_gate', [0, 0, 24.5], 0);

  // Chimneys on coffee house & surrounding plaza/avenue roofs (aligned to building footprints)
  instGroups.chimney.addInstance([-3.8, 7.2, -9.8], 0);
  instGroups.chimney.addInstance([4.6, 7.2, -7.2], 0);
  instGroups.chimney.addInstance([-11.2, 9.6, -6.5], 0);
  instGroups.chimney.addInstance([11.2, 9.6, -6.5], 0);
  for (const zPos of [4, 12, 20]) {
    instGroups.chimney.addInstance([-18.5, 9.8, zPos], Math.PI / 2);
    instGroups.chimney.addInstance([18.5, 9.8, zPos], -Math.PI / 2);
  }

  // Crates in plaza corners & alleyways
  const crateSpots = [
    [-8.8, 0, 0.8, 0.2],
    [-9.8, 0, 1.1, -0.15],
    [-9.2, 0.85, 0.95, 0.4],
    [10.2, 0, 2.2, 0.1],
    [11.2, 0, 2.5, -0.3],
    [-13.5, 0, 13.5, 0.5],
    [-13.8, 0, 14.6, 0.1],
    [12.8, 0, 8.8, -0.2],
    [-7.5, 0, 34.0, 0.3],
    [7.8, 0, 62.0, -0.2],
    [-7.2, 0, 90.0, 0.1],
  ];
  for (const [x, y, z, ry] of crateSpots) {
    instGroups.crate.addInstance([x, y, z], ry);
  }

  // Barrels near coffee house front, side shopfronts, and street
  const barrelSpots = [
    [-6.2, 0, -0.2, 0],
    [-5.4, 0, -0.1, 0.4],
    [7.8, 0, 0.3, 0.2],
    [8.6, 0, 0.6, 0.8],
    [-12.8, 0, 6.2, 0.1],
    [-12.6, 0, 7.1, 0.5],
    [13.4, 0, 15.6, 0.3],
    [-7.6, 0, 38.0, 0],
    [7.6, 0, 56.0, 0],
    [7.4, 0, 88.0, 0],
  ];
  for (const [x, y, z, ry] of barrelSpots) {
    instGroups.barrel.addInstance([x, y, z], ry);
  }

  // Carriages (1 near square, 3 down the avenue at 35m, 64m, 92m for LOD0/1/2 visibility)
  instGroups.carriage.addInstance([-11.2, 0, 16.5], 0.28);
  instGroups.carriage.addInstance([7.5, 0, 36.0], -0.12);
  instGroups.carriage.addInstance([-6.8, 0, 64.0], 0.08);
  instGroups.carriage.addInstance([6.2, 0, 92.0], -0.05);

  // Street lamps flanking doorway, notice board, plaza, and distant avenue
  const lampSpots = [
    [-2.4, 0, 0.2, 0],
    [2.4, 0, 0.2, 0],
    [6.9, 0, 7.4, -0.3],
    [-11.5, 0, 10.5, 0],
    [11.5, 0, 11.5, 0],
    [-9.5, 0, 22.0, 0],
    [9.5, 0, 22.0, 0],
    [-9.0, 0, 42.0, 0],
    [9.0, 0, 58.0, 0],
    [-9.0, 0, 86.0, 0],
    [9.0, 0, 94.0, 0],
  ];
  for (const [x, y, z, ry] of lampSpots) {
    instGroups.street_lamp.addInstance([x, y, z], ry);
  }

  // Phase 2 districts (print alley / wharf / palace / tavern / modern)
  const districtColliders = [];
  const districts = buildDistricts({
    scene, loaded, manager, colliders: districtColliders, instGroups, createThreeLOD,
  });

  for (const g of Object.values(instGroups)) {
    g.finalizeCapacity();
  }

  // 6. 2D AABB Collision Boxes { minX, maxX, minZ, maxZ, label }
  const colliders = [
    ...districtColliders,
    // Coffee house walls (exterior at x: ±7, z: -11 .. -1, doorway open x: -1.35 .. +1.35 at z=-1)
    { minX: -7.2, maxX: 7.2, minZ: -11.3, maxZ: -10.7, label: 'coffee_back_wall' },
    { minX: -7.2, maxX: -6.7, minZ: -11.2, maxZ: -0.8, label: 'coffee_left_wall' },
    { minX: 6.7, maxX: 7.2, minZ: -11.2, maxZ: -0.8, label: 'coffee_right_wall' },
    { minX: -7.2, maxX: -1.35, minZ: -1.3, maxZ: -0.7, label: 'coffee_front_left' },
    { minX: 1.35, maxX: 7.2, minZ: -1.3, maxZ: -0.7, label: 'coffee_front_right' },
    // Interior furniture colliders
    { minX: -5.1, maxX: -2.5, minZ: -10.8, maxZ: -9.5, label: 'fireplace' },
    { minX: 1.4, maxX: 5.8, minZ: -9.3, maxZ: -8.3, label: 'counter' },
    { minX: -3.25, maxX: -1.15, minZ: -5.75, maxZ: -4.65, label: 'hero_table' },
    { minX: -3.7, maxX: -3.1, minZ: -5.5, maxZ: -4.9, label: 'merchant_chair' },
    { minX: -2.5, maxX: -1.9, minZ: -6.5, maxZ: -5.9, label: 'publisher_chair' },
    // east_table follows the 2026-12-13 move to [4.6,0,-3.5] (see above)
    { minX: 4.05, maxX: 5.15, minZ: -4.55, maxZ: -2.45, label: 'east_table' },
    { minX: -0.85, maxX: 1.25, minZ: -8.95, maxZ: -7.85, label: 'back_table' },
    // 2026-12-13 historical props (footprints as assumed at placement;
    // mud_puddle and hanging_sign intentionally have no collider)
    { minX: 0.2, maxX: 2.2, minZ: -6.95, maxZ: -2.85, label: 'long_table_set' },
    { minX: -5.78, maxX: -3.92, minZ: -3.88, maxZ: -2.62, label: 'candle_auction' },
    { minX: -6.7, maxX: -6.2, minZ: -9.55, maxZ: -7.65, label: 'mail_shelf' },
    { minX: 3.4, maxX: 6.55, minZ: -10.65, maxZ: -9.45, label: 'coffee_equipment' },
    { minX: 11.85, maxX: 14.15, minZ: 9.35, maxZ: 11.65, label: 'cargo_plaza_east' },
    { minX: -13.75, maxX: -11.45, minZ: 2.05, maxZ: 4.35, label: 'cargo_plaza_west' },
    { minX: -9.9, maxX: -7.1, minZ: 94.8, maxZ: 97.6, label: 'cargo_wharf_crane' },
    { minX: 7.35, maxX: 9.65, minZ: 95.35, maxZ: 97.65, label: 'cargo_wharf_east' },
    { minX: 19.8, maxX: 22.2, minZ: 91.8, maxZ: 94.2, label: 'cargo_wharf_far_east' },
    { minX: -21.5, maxX: -4.6, minZ: 109.2, maxZ: 114.8, label: 'thames_ship' },
    { minX: 4.2, maxX: 19.8, minZ: 108.4, maxZ: 113.6, label: 'thames_ship_2' },
    // Plaza interactive & solid props
    { minX: 4.3, maxX: 6.5, minZ: 6.9, maxZ: 8.3, label: 'notice_board' },
    { minX: -10.3, maxX: -8.3, minZ: 0.3, maxZ: 1.6, label: 'crates_nw' },
    { minX: 9.7, maxX: 11.7, minZ: 1.7, maxZ: 3.0, label: 'crates_ne' },
    { minX: -6.6, maxX: -5.0, minZ: -0.6, maxZ: 0.3, label: 'barrels_nw' },
    { minX: 7.4, maxX: 9.0, minZ: -0.1, maxZ: 1.0, label: 'barrels_ne' },
    { minX: -12.6, maxX: -9.8, minZ: 14.4, maxZ: 18.6, label: 'carriage_plaza' },
    { minX: -14.3, maxX: -12.9, minZ: 13.0, maxZ: 15.1, label: 'crates_sw' },
    // Street arch gate piers at (0, 24.5) leaving central 7.2m roadway open
    { minX: -6.2, maxX: -3.5, minZ: 23.0, maxZ: 26.0, label: 'arch_gate_w' },
    { minX: 3.5, maxX: 6.2, minZ: 23.0, maxZ: 26.0, label: 'arch_gate_e' },
  ];

  // Playable Phase 1 district bounds (allows full interior + cobbled plaza exploration)
  const worldBounds = {
    minX: -92,
    maxX: 92,
    minZ: -196,
    maxZ: 112,
  };

  return {
    loaded,
    worldGroup,
    uniqueLODs,
    instGroups,
    colliders,
    worldBounds,
    noticeRenderer,
    districts,
    noticeSpot: new THREE.Vector3(5.0, 0, 8.6),
    eavesdropSeat: {
      position: new THREE.Vector3(-1.0, 0, -5.2),
      lookAt: new THREE.Vector3(-2.6, 1.15, -5.6),
      rotY: -Math.PI / 2,
    },
    counterSpot: {
      position: new THREE.Vector3(2.2, 0, -7.2),
    },
  };
}
