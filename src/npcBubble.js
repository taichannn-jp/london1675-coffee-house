import * as THREE from 'three';
import { createThreeLOD, LOD_DIST_MID } from './worldBuilder.js';

/**
 * 1675 London — Character Animation, Hero Seated NPCs & 40m Vision Bubble NPC System
 */

export function applyCharacterPose(lodGroup, pose, phase, appearance = null) {
  if (!lodGroup) return;
  let target = lodGroup;
  if (lodGroup.isLOD) {
    const level = lodGroup.getCurrentLevel ? lodGroup.getCurrentLevel() : 0;
    target = lodGroup.levels[level]?.object ?? lodGroup.children[0];
  }
  if (!target) return;

  const tintPalette = typeof appearance === 'number'
    ? { coat: appearance }
    : appearance;

  target.traverse((node) => {
    if (node.name) {
      if (node.name.endsWith('_LegL')) {
        if (pose === 'sit') node.rotation.x = -Math.PI * 0.46;
        else if (pose === 'walk') node.rotation.x = Math.sin(phase) * 0.55;
        else node.rotation.x = 0;
      } else if (node.name.endsWith('_LegR')) {
        if (pose === 'sit') node.rotation.x = -Math.PI * 0.46;
        else if (pose === 'walk') node.rotation.x = -Math.sin(phase) * 0.55;
        else node.rotation.x = 0;
      } else if (node.name.endsWith('_ArmL')) {
        if (pose === 'sit') node.rotation.x = -0.45 + Math.sin(phase * 1.4) * 0.14;
        else if (pose === 'walk') node.rotation.x = -Math.sin(phase) * 0.48;
        else node.rotation.x = Math.sin(phase * 0.6) * 0.05;
      } else if (node.name.endsWith('_ArmR')) {
        if (pose === 'sit') node.rotation.x = -0.55 + Math.cos(phase * 1.8) * 0.20;
        else if (pose === 'walk') node.rotation.x = Math.sin(phase) * 0.48;
        else node.rotation.x = -Math.sin(phase * 0.6) * 0.05;
      } else if (node.name.endsWith('_Head')) {
        if (pose === 'sit') {
          node.rotation.y = Math.sin(phase * 0.9) * 0.22;
          node.rotation.x = Math.sin(phase * 1.7) * 0.06;
        } else if (pose === 'avoid') {
          node.rotation.y = 0.35;
          node.rotation.x = 0.18;
        } else {
          node.rotation.y = Math.sin(phase * 0.4) * 0.08;
          node.rotation.x = 0;
        }
      }
    }

    if (tintPalette && node.isMesh && node.material && !node.userData.tinted) {
      const tintMat = (m) => {
        if (!m || !m.name) return m;
        let hex = null;
        if (m.name.startsWith('Mat_Coat') && tintPalette.coat != null) hex = tintPalette.coat;
        else if (m.name.startsWith('Mat_Accent') && tintPalette.accent != null) hex = tintPalette.accent;
        else if (m.name.startsWith('Mat_Skin') && tintPalette.skin != null) hex = tintPalette.skin;
        else if (m.name.startsWith('Mat_Hair') && tintPalette.hair != null) hex = tintPalette.hair;
        if (hex === null) return m;
        const cloned = m.clone();
        cloned.color.setHex(hex);
        return cloned;
      };
      node.material = Array.isArray(node.material) ? node.material.map(tintMat) : tintMat(node.material);
      node.userData.tinted = true;
    }
  });
}

const OCCUPATIONS = [
  '荷役夫',
  '毛織物職人',
  '仲買商',
  '書記官',
  '行商人',
  '新聞売り',
  '船員',
];

const COAT_COLORS = [0x4a3525, 0x2a3b4c, 0x5c2d26, 0x3b452d, 0x4b463d, 0x62452b, 0x2f2a33, 0x513b2c, 0x33424a];
const ACCENT_COLORS = [0x3c2e21, 0x4c3c2a, 0x2d382c, 0x54402b, 0x3b332e];
const SKIN_COLORS = [0xdbb08e, 0xcfa07e, 0xc38e6a, 0xe2baa0, 0xb8815e];
const HAIR_COLORS = [0x1c140e, 0x3a2414, 0x5c3e24, 0x2b2826, 0x7a654e, 0x4a2f1d];

const ROUTES = [
  // Plaza loop A (near notice board & coffee house front)
  [
    { x: -7, z: 4 },
    { x: 3, z: 6 },
    { x: 9, z: 12 },
    { x: -4, z: 16 },
    { x: -11, z: 9 },
  ],
  // Plaza loop B (crossing square)
  [
    { x: 11, z: 5 },
    { x: 5, z: 10 },
    { x: -6, z: 12 },
    { x: -9, z: 2 },
    { x: 3, z: 2.5 },
  ],
  // Long avenue route (moves in and out of 40m bubble!)
  [
    { x: -4, z: 14 },
    { x: -3, z: 32 },
    { x: 4, z: 54 },
    { x: 3, z: 30 },
    { x: 2, z: 12 },
  ],
  // Far avenue patrol (crosses 40m boundary repeatedly)
  [
    { x: 5, z: 22 },
    { x: 4, z: 48 },
    { x: -4, z: 64 },
    { x: -5, z: 36 },
  ],
  // Print alley loop
  [
    { x: -62, z: 14 }, { x: -58, z: 2 }, { x: -62, z: -4 }, { x: -66, z: 6 },
  ],
  // Wharf & market loop
  [
    { x: -6, z: 78 }, { x: 6, z: 84 }, { x: 2, z: 94 }, { x: -10, z: 88 },
  ],
  // Palace forecourt loop
  [
    { x: 54, z: -2 }, { x: 64, z: 2 }, { x: 74, z: -2 }, { x: 64, z: -7 },
  ],
  // Tavern & tenements loop
  [
    { x: -58, z: -46 }, { x: -52, z: -54 }, { x: -58, z: -59 }, { x: -64, z: -52 },
  ],
  // Coffee <-> print street
  [
    { x: -8, z: 6 }, { x: -32, z: 7 }, { x: -54, z: 6 }, { x: -30, z: 4 },
  ],
  // Coffee <-> palace street
  [
    { x: 10, z: -6 }, { x: 34, z: -5 }, { x: 52, z: -6 }, { x: 30, z: -8 },
  ],
];

export const BUBBLE_RADIUS = 40.0;

// Time-of-day routines: morning gathers at the wharf, daytime at the market
// and coffeehouse plaza, night at the tavern and tenements. Route indices
// refer to ROUTES above.
const PHASE_ROUTES = {
  0: [5, 5, 3, 2, 6],        // morning: wharf & market, avenue, palace forecourt
  1: [0, 1, 5, 8, 9, 4],     // day: plaza, market, streets, print alley
  2: [7, 7, 0, 4, 1],        // night: tavern & tenements, plaza, print alley
};
const PHASE_GOALS = ['波止場で荷揚げと取引', '市場と店先で商いと噂話', '酒場と長屋へ帰る'];

export class NPCSystem {
  constructor(scene, loadedAssets, statsEngine) {
    this.scene = scene;
    this.loadedAssets = loadedAssets;
    this.statsEngine = statsEngine;

    this.group = new THREE.Group();
    this.group.name = 'NPCs';
    scene.add(this.group);

    this.frameCounter = 0;
    this.spawnCount = 0;
    this.despawnCount = 0;
    this.writeBackCount = 0;
    this.lastRumorText = '';
    this.lastRumorTime = 0;

    // Hero NPCs inside Coffee House (men-only space per 1675 London custom)
    this.heroNPCs = this._createHeroNPCs();

    // Background 48 London citizens managed by 40m vision bubble
    this.citizens = this._initCitizenRecords(48);
    this.meshPools = {
      character_citizen: [],
      character_citizen_dock: [],
      character_citizen_gent: [],
      character_citizen_woman: [],
    };
  }

  _createHeroNPCs() {
    const merchant = createThreeLOD(this.loadedAssets.character_merchant, 'hero_merchant');
    merchant.position.set(-3.35, -0.30, -5.2);
    merchant.rotation.y = Math.PI / 2;
    this.group.add(merchant);

    const publisher = createThreeLOD(this.loadedAssets.character_publisher, 'hero_publisher');
    publisher.position.set(-2.2, -0.30, -6.15);
    publisher.rotation.y = 0;
    this.group.add(publisher);

    const patron = createThreeLOD(
      this.loadedAssets.character_citizen_gent || this.loadedAssets.character_citizen,
      'hero_counter_patron'
    );
    patron.position.set(2.3, 0, -7.85);
    patron.rotation.y = -0.35;
    this.group.add(patron);

    return [
      { id: 'merchant', role: '商人', pose: 'sit', mesh: merchant, phase: 0.2 },
      { id: 'publisher', role: '新聞発行者', pose: 'sit', mesh: publisher, phase: 1.7 },
      { id: 'patron', role: '常連客', pose: 'idle', mesh: patron, phase: 3.1 },
    ];
  }

  _pickArchetype(occ, i) {
    if (occ === '荷役夫' || occ === '船員') return 'character_citizen_dock';
    if (occ === '仲買商' || occ === '書記官') return 'character_citizen_gent';
    if (i % 3 === 1) return 'character_citizen_woman';
    return i % 2 === 0 ? 'character_citizen' : 'character_citizen_gent';
  }

  _initCitizenRecords(count) {
    const records = [];
    for (let i = 0; i < count; i++) {
      const route = ROUTES[i % ROUTES.length];
      const wayIdx = i % route.length;
      const wp = route[wayIdx];
      const jitterX = ((i * 17) % 5 - 2) * 0.8;
      const jitterZ = ((i * 23) % 5 - 2) * 0.8;
      const occupation = OCCUPATIONS[i % OCCUPATIONS.length];
      const archetype = this._pickArchetype(occupation, i);
      const scaleY = 0.94 + ((i * 11) % 13) * 0.01;
      const scaleX = 0.95 + ((i * 7) % 11) * 0.012;
      records.push({
        id: `citizen_${i}`,
        occupation,
        archetype,
        appearance: {
          coat: COAT_COLORS[(i * 3) % COAT_COLORS.length],
          accent: ACCENT_COLORS[(i * 5) % ACCENT_COLORS.length],
          skin: SKIN_COLORS[(i * 2) % SKIN_COLORS.length],
          hair: HAIR_COLORS[(i * 7) % HAIR_COLORS.length],
        },
        clothingColor: COAT_COLORS[(i * 3) % COAT_COLORS.length],
        scaleX,
        scaleY,
        money: 12 + (i * 7) % 65,
        mood: 0.35 + ((i * 13) % 50) / 100,
        goal: i % 3 === 0 ? '広場を見回る' : (i % 3 === 1 ? '珈琲店へ向かう' : '波止場の噂を運ぶ'),
        route,
        wayIndex: (wayIdx + 1) % route.length,
        x: wp.x + jitterX,
        z: wp.z + jitterZ,
        rotY: 0,
        speed: 1.25 + (i % 4) * 0.18,
        phase: i * 1.1,
        materialized: false,
        mesh: null,
        distanceBand: 'outside', // near | mid | far | outside
        avoiding: false,
      });
    }
    return records;
  }

  _acquireCitizenMesh(record) {
    const pool = this.meshPools[record.archetype] || this.meshPools.character_citizen;
    let mesh = pool.pop();
    if (!mesh) {
      const asset = this.loadedAssets[record.archetype] || this.loadedAssets.character_citizen;
      mesh = createThreeLOD(asset, record.archetype);
    }
    mesh.position.set(record.x, 0, record.z);
    mesh.rotation.y = record.rotY;
    mesh.scale.set(record.scaleX, record.scaleY, record.scaleX);
    mesh.visible = true;
    this.group.add(mesh);
    this.spawnCount += 1;
    return mesh;
  }

  _releaseCitizenMesh(record) {
    if (!record.mesh) return;
    // Write back latest runtime state to persistent background record
    record.x = record.mesh.position.x;
    record.z = record.mesh.position.z;
    record.rotY = record.mesh.rotation.y;
    record.mesh.visible = false;
    this.group.remove(record.mesh);
    const pool = this.meshPools[record.archetype] || this.meshPools.character_citizen;
    pool.push(record.mesh);
    record.mesh = null;
    record.materialized = false;
    record.distanceBand = 'outside';
    this.despawnCount += 1;
    this.writeBackCount += 1;
  }

  // Slot transition: citizens head for the places their day takes them.
  // They walk there on their routes (background citizens keep stepping too),
  // so the town visibly redistributes instead of teleporting.
  setPhase(phase) {
    const pool = PHASE_ROUTES[phase] || PHASE_ROUTES[1];
    this.citizens.forEach((c, i) => {
      if (i % 10 >= 7) return; // a minority keeps its own rounds all day
      const route = ROUTES[pool[i % pool.length]];
      if (c.route === route) return;
      c.route = route;
      // enter the loop at the waypoint nearest to where they stand now
      let best = 0; let bestD = Infinity;
      route.forEach((wp, wi) => {
        const d = Math.hypot(wp.x - c.x, wp.z - c.z);
        if (d < bestD) { bestD = d; best = wi; }
      });
      c.wayIndex = best;
      c.goal = PHASE_GOALS[phase] || c.goal;
    });
    this.phase = phase;
  }

  update(dt, playerPos, camera) {
    this.frameCounter += 1;
    const avoidance = this.statsEngine.getAvoidanceConfig();

    // Update Hero NPCs
    for (const h of this.heroNPCs) {
      h.phase += dt * 1.8;
      h.mesh.update(camera);
      applyCharacterPose(h.mesh, h.pose, h.phase);
    }

    let nearCount = 0;
    let midCount = 0;
    let farCount = 0;
    let avoidingCount = 0;

    for (let i = 0; i < this.citizens.length; i++) {
      const c = this.citizens[i];
      const dx = c.x - playerPos.x;
      const dz = c.z - playerPos.z;
      const dist = Math.hypot(dx, dz);

      if (dist <= BUBBLE_RADIUS) {
        if (!c.materialized) {
          c.mesh = this._acquireCitizenMesh(c);
          c.materialized = true;
        }

        // Distance tiering: Near (<12m), Mid (12-25m), Far (25-40m)
        if (dist < 12) {
          c.distanceBand = 'near';
          nearCount += 1;
        } else if (dist < LOD_DIST_MID) {
          c.distanceBand = 'mid';
          midCount += 1;
        } else {
          c.distanceBand = 'far';
          farCount += 1;
        }

        // Throttled AI steering decision
        const aiEvery = c.distanceBand === 'near' ? 1 : (c.distanceBand === 'mid' ? 4 : 10);
        if ((this.frameCounter + i) % aiEvery === 0) {
          this._steerCitizen(c, playerPos, dist, avoidance);
        }

        // Move smoothly
        const stepSpeed = c.speed * (c.avoiding ? avoidance.speedBoost : 1.0);
        c.x += Math.sin(c.rotY) * stepSpeed * dt;
        c.z += Math.cos(c.rotY) * stepSpeed * dt;

        // Keep out of coffee house interior & notice board footprint
        if (c.z < 0.8 && Math.abs(c.x) < 7.8) {
          c.z = 0.8;
          c.rotY = 0;
        }
        if (Math.hypot(c.x - 5.4, c.z - 7.6) < 1.6) {
          c.x += 1.2 * dt;
        }

        c.mesh.position.set(c.x, 0, c.z);
        c.mesh.rotation.y = c.rotY;
        c.mesh.update(camera);

        // Limb animation: every frame at near, throttled at mid/far
        if (c.distanceBand === 'near' || (this.frameCounter + i) % 3 === 0) {
          c.phase += dt * stepSpeed * 3.4 * (c.distanceBand === 'near' ? 1 : 2.2);
          applyCharacterPose(
            c.mesh,
            c.avoiding ? 'avoid' : 'walk',
            c.phase,
            c.appearance
          );
        }

        if (c.avoiding) avoidingCount += 1;
      } else {
        // Outside 40m bubble: despawn & write back if materialized, then low-frequency background tick
        if (c.materialized) {
          this._releaseCitizenMesh(c);
        }
        if ((this.frameCounter + i) % 15 === 0) {
          this._stepBackgroundCitizen(c, dt * 15);
        }
      }
    }

    this._lastCounts = {
      totalRecords: this.citizens.length,
      materializedCount: nearCount + midCount + farCount,
      nearCount,
      midCount,
      farCount,
      avoidingCount,
      spawnCount: this.spawnCount,
      despawnCount: this.despawnCount,
      writeBackCount: this.writeBackCount,
    };
  }

  _steerCitizen(c, playerPos, distToPlayer, avoidance) {
    // Check player avoidance when D/A is mid or high
    if (distToPlayer < avoidance.avoidRadius && distToPlayer > 0.1) {
      c.avoiding = avoidance.level !== 'low';
      if (c.avoiding) {
        const awayAngle = Math.atan2(c.x - playerPos.x, c.z - playerPos.z);
        c.rotY = awayAngle;
        c.mood = Math.max(0.05, c.mood - 0.01);
        return;
      }
    } else {
      c.avoiding = false;
    }

    const wp = c.route[c.wayIndex];
    const tx = wp.x - c.x;
    const tz = wp.z - c.z;
    const wpDist = Math.hypot(tx, tz);
    if (wpDist < 1.2) {
      c.wayIndex = (c.wayIndex + 1) % c.route.length;
    } else {
      c.rotY = Math.atan2(tx, tz);
    }
  }

  _stepBackgroundCitizen(c, dtBatch) {
    const wp = c.route[c.wayIndex];
    const tx = wp.x - c.x;
    const tz = wp.z - c.z;
    const d = Math.hypot(tx, tz);
    if (d < 1.5) {
      c.wayIndex = (c.wayIndex + 1) % c.route.length;
      return;
    }
    const move = Math.min(d, c.speed * dtBatch);
    c.x += (tx / d) * move;
    c.z += (tz / d) * move;
    c.rotY = Math.atan2(tx, tz);
  }

  /**
   * Returns an ambient rumor whisper if a citizen is within ~5.5m of the player.
   */
  getNearbyWhisper(playerPos, nowSec) {
    let closestDist = 5.5;
    let closestCitizen = null;
    for (const c of this.citizens) {
      if (!c.materialized) continue;
      const d = Math.hypot(c.x - playerPos.x, c.z - playerPos.z);
      if (d < closestDist) {
        closestDist = d;
        closestCitizen = c;
      }
    }
    if (!closestCitizen) return null;

    if (nowSec - this.lastRumorTime > 4.5 || !this.lastRumorText) {
      const pool = this.statsEngine.getRumorPool();
      const idx = Math.floor((nowSec * 0.7 + closestCitizen.money) % pool.length);
      this.lastRumorText = `${closestCitizen.occupation}の呟き ${pool[idx]}`;
      this.lastRumorTime = nowSec;
    }
    return this.lastRumorText;
  }

  getMetrics() {
    return (
      this._lastCounts || {
        totalRecords: this.citizens.length,
        materializedCount: 0,
        nearCount: 0,
        midCount: 0,
        farCount: 0,
        avoidingCount: 0,
        spawnCount: this.spawnCount,
        despawnCount: this.despawnCount,
        writeBackCount: this.writeBackCount,
      }
    );
  }
}
