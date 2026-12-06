// The battlefields Isaac can pick, and the facts the battle rules need about each one: where the
// castle walls, the river and bridge, the ice and the lava cracks are, and what each place's twist does.
// No drawing here; battlefield.js draws the places from these same numbers.

function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// a river down the middle, between the two sides, with one bridge across it
export const RIVER = { half: 2.6, bank: 4.2, bed: -1.15, water: -0.4, slow: 0.3 };
export const BRIDGE = { x0: -5.4, x1: 5.4, z0: -3, z1: 3, top: 0.85, ends: 0.1 };

/** The height of the bridge's deck at x (it arches up in the middle). */
export function deckHeight(x) {
  const k = Math.min(1, Math.abs(x) / BRIDGE.x1);
  return BRIDGE.ends + (BRIDGE.top - BRIDGE.ends) * (1 - k * k);
}

// castle walls fighters walk around (x0..x1, z0..z1)
export const MID_CASTLE = { x0: -4.6, x1: 4.6, z0: -6.2, z1: 6.2, wall: 6, cannon: { x: 0, z: 0, y: 7.4 } };
export const KEEP = { x0: 60, x1: 74, z0: -9.5, z1: 9.5, wall: 7, cannon: { x: 61.2, z: 0, y: 8.2 } };   // the blue one; red's is mirrored

/** Slippery ice patches, the same on both sides. */
function makeIce() {
  const r = seeded(31), out = [];
  for (let tries = 0; out.length < 12 && tries < 400; tries++) {
    const p = { x: -(7 + r() * 46), z: (r() - 0.5) * 64, r: 2.2 + r() * 1.8 };
    if (out.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + p.r + 4)) continue;
    out.push(p, { x: -p.x, z: -p.z, r: p.r });
  }
  return out;
}

/** Glowing lava cracks: short zig-zag lines, the same on both sides. */
function makeLava() {
  const r = seeded(77), cracks = [];
  for (let tries = 0; cracks.length < 12 && tries < 400; tries++) {
    const cx = -(9 + r() * 44), cz = (r() - 0.5) * 60;
    const a = r() * Math.PI, len = 6 + r() * 6;
    const pts = [];
    for (let k = 0; k <= 3; k++) {
      const t = k / 3 - 0.5;
      const wob = k === 0 || k === 3 ? 0 : (r() - 0.5) * 2.2;
      pts.push({ x: cx + Math.cos(a) * len * t - Math.sin(a) * wob, z: cz + Math.sin(a) * len * t + Math.cos(a) * wob });
    }
    if (cracks.some((c) => Math.hypot(c.cx - cx, c.cz - cz) < 12)) continue;
    cracks.push({ cx, cz, pts }, { cx: -cx, cz: -cz, pts: pts.map((p) => ({ x: -p.x, z: -p.z })) });
  }
  // the rules only need the straight pieces
  const segs = [];
  for (const c of cracks) for (let k = 0; k < c.pts.length - 1; k++) segs.push({ ax: c.pts[k].x, az: c.pts[k].z, bx: c.pts[k + 1].x, bz: c.pts[k + 1].z, w: 1.3 });
  return { cracks, segs };
}

const LAVA = makeLava();

export const MAPS = [
  {
    id: 'meadow', label: 'Green meadow', icon: '🌿', look: 'meadow',
    twist: 'The classic battlefield: green grass and hills.',
    rules: {},
  },
  {
    id: 'castle', label: 'Castle', icon: '🏰', look: 'meadow',
    twist: 'A castle in the middle. Its cannon fires at anyone who comes close!',
    rules: {
      boxes: [MID_CASTLE],
      cannons: [{ ...MID_CASTLE.cannon, team: null, reach: 22, every: 4, damage: 60, splash: 2 }],
    },
  },
  {
    id: 'bridge', label: 'Bridge', icon: '🌉', look: 'meadow',
    twist: 'A river down the middle. Wading is slow, the bridge is quick, and fliers fly over.',
    rules: { river: RIVER, bridge: BRIDGE },
  },
  {
    id: 'kingdoms', label: 'Two kingdoms', icon: '👑', look: 'meadow',
    twist: 'Red and blue castles face each other. Each castle\'s cannon fires at enemies who come onto its side.',
    rules: {
      boxes: [{ ...KEEP, x0: -KEEP.x1, x1: -KEEP.x0 }, KEEP],
      cannons: [
        { ...KEEP.cannon, x: -KEEP.cannon.x, team: 'red', reach: 58, every: 3.6, damage: 60, splash: 2 },
        { ...KEEP.cannon, team: 'blue', reach: 58, every: 3.6, damage: 60, splash: 2 },
      ],
    },
  },
  {
    id: 'snow', label: 'Snowy mountains', icon: '❄️', look: 'snow',
    twist: 'Deep snow slows everyone down, and the ice patches are slippery.',
    rules: { speed: 0.85, ice: makeIce() },
  },
  {
    id: 'volcano', label: 'Volcano', icon: '🌋', look: 'volcano',
    twist: 'Glowing lava cracks hurt, and the volcano throws rocks!',
    rules: { lava: LAVA.segs, volcano: { x: 0, y: 64, z: -215, every: 7, damage: 150, radius: 3.2 } },
    cracks: LAVA.cracks,
  },
];

export function mapById(id) { return MAPS.find((m) => m.id === id) || MAPS[0]; }

// ---- questions about a place (used by the battle rules and the setup screen) ----

export function onBridge(rules, x, z) {
  const b = rules.bridge;
  return !!b && x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1;
}

/** In the water (wading), not on the bridge. */
export function inRiver(rules, x, z) {
  return !!rules.river && Math.abs(x) < rules.river.half && !onBridge(rules, x, z);
}

export function onIce(rules, x, z) {
  if (!rules.ice) return false;
  for (const p of rules.ice) if ((p.x - x) ** 2 + (p.z - z) ** 2 < p.r * p.r) return true;
  return false;
}

/** The nearest lava crack piece within `pad` of (x, z), or null. */
export function lavaNear(rules, x, z, pad = 0) {
  if (!rules.lava) return null;
  for (const s of rules.lava) {
    const d = segDist(s, x, z);
    if (d < s.w / 2 + pad) return { seg: s, d };
  }
  return null;
}

export function segDist(s, x, z) {
  const vx = s.bx - s.ax, vz = s.bz - s.az;
  const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.az) * vz) / (vx * vx + vz * vz)));
  return Math.hypot(s.ax + vx * t - x, s.az + vz * t - z);
}

/** Inside a castle (grown by pad). */
export function inBox(rules, x, z, pad = 0) {
  if (!rules.boxes) return null;
  for (const b of rules.boxes) if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return b;
  return null;
}
