// Isaac's own characters: a name, a body borrowed from one of the mobs, a colour, a size, an attack,
// extra powers, health / attack / speed from 1 to 10, and a price he picks. This file turns one of
// those into a real kind of fighter the game can draw and the battle rules can use.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { KINDS, TIERS } from './fighters.js?v=6';
import { STATS, TIER_VALUE, registerStats } from './sim.js?v=6';

// the main attack: how it works in battle
export const ATTACKS = {
  sword:     { label: 'Sword', reach: 1.7, attackTime: 1.0, hitAt: 0.45 },
  bite:      { label: 'Bite', reach: 1.5, attackTime: 0.7, hitAt: 0.4 },
  punch:     { label: 'Big punch', reach: 1.9, attackTime: 1.3, hitAt: 0.45, knock: 2.6 },
  freeze:    { label: 'Freezing punch', reach: 2.2, attackTime: 1.6, hitAt: 0.5, freeze: 2.0 },
  spear:     { label: 'Long spear', reach: 3.0, attackTime: 1.1, hitAt: 0.45 },
  bow:       { label: 'Bow and arrows', reach: 22, attackTime: 1.4, hitAt: 0.42, shot: 'arrow', shotSpeed: 24 },
  gun:       { label: 'Gun', reach: 18, attackTime: 1.2, hitAt: 0.35, shot: 'bullet', shotSpeed: 70 },
  cannon:    { label: 'Cannon', reach: 26, attackTime: 2.4, hitAt: 0.15, shot: 'shell', shotSpeed: 30, splash: 1.4 },
  fireball:  { label: 'Fireballs', reach: 20, attackTime: 1.4, hitAt: 0.45, shot: 'fireball', shotSpeed: 20, splash: 1.3 },
  lightning: { label: 'Lightning', reach: 26, attackTime: 2.2, hitAt: 0.45, shot: 'lightning', splash: 1.2 },
  breath:    { label: 'Fire breath', reach: 6, attackTime: 1.8, hitAt: 0.4, breath: 0.35 },
};

// extra powers on top of the attack
export const EXTRAS = {
  fly:    { label: 'Flies' },
  summon: { label: 'Calls helpers' },
  ring:   { label: 'Ring of fire' },
  bomb:   { label: 'Throws bombs' },
  drain:  { label: 'Takes blood' },
  brains: { label: 'Makes zombies' },
  shield: { label: 'Shield' },
  dodge:  { label: 'Jumps back' },
  annoy:  { label: 'Annoying' },
};

export const COLORS = ['', '#ff5a4a', '#ffa53a', '#ffe14a', '#5fd35a', '#4ab8ff', '#8a6bff', '#ff7ad9', '#ffffff', '#3a3a3a'];

/** A new character with every choice at its middle setting. */
export function blankCharacter() {
  return {
    id: 'mine_' + Date.now().toString(36),
    name: '', body: 'human', color: '', size: 1,
    attack: 'sword', extras: [], health: 5, power: 5, speed: 5, price: 50,
  };
}

const lerp = (a, b, t) => a + (b - a) * t;

/** The battle numbers for a character. */
export function statsFor(def) {
  const base = STATS[def.body] || STATS.human;
  const a = ATTACKS[def.attack] || ATTACKS.sword;
  const ex = new Set(def.extras);
  const size = def.size || 1;
  const damage = +(8 * Math.pow(1.4, def.power - 1)).toFixed(1);
  const s = {
    hp: Math.round(60 * Math.pow(1.45, def.health - 1)),
    damage,
    speed: +lerp(2, 7, (def.speed - 1) / 9).toFixed(2),
    reach: a.reach, attackTime: a.attackTime, hitAt: a.hitAt,
    radius: Math.max(0.3, Math.min(1.8, (base.radius || 0.5) * size)),
    blood: base.blood !== false && def.body !== 'skeleton' && def.body !== 'tank',
    brain: !!base.brain,
  };
  for (const key of ['knock', 'freeze', 'shot', 'shotSpeed', 'splash', 'breath']) if (a[key] != null) s[key] = a[key];
  if (size >= 1.6) s.heavy = true;
  if (ex.has('fly') || base.fly) s.fly = true;
  if (ex.has('summon')) s.summon = { kind: 'human', count: 2, every: 9, max: 4 };
  if (ex.has('ring')) s.ring = { every: 6, radius: 5, damage: Math.round(damage * 1.2) };
  if (ex.has('bomb')) s.bomb = { every: 5, reach: 14, damage: Math.round(damage * 1.5), splash: 2.4 };
  if (ex.has('drain')) s.drain = 0.25;
  if (ex.has('brains')) s.brains = true;
  if (ex.has('shield')) s.block = 0.2;
  if (ex.has('dodge')) s.dodge = true;
  if (ex.has('annoy')) { s.taunt = true; s.evade = 0.25; }
  return s;
}

/** A rough guess of how many humans a character is worth (the shop can measure it properly). */
export function guessWorth(def) {
  const s = statsFor(def);
  const dps = (s.damage / s.attackTime) * (s.splash ? 1.6 : 1) * (s.breath ? 1.6 : 1) * (s.shot ? 1.3 : 1);
  let v = Math.sqrt((s.hp / 130) * (dps / 16));
  v *= 1 + 0.15 * def.extras.length;
  return Math.max(0.3, +v.toFixed(1));
}

/** The tier whose worth is closest to v. */
export function tierFor(v) {
  let best = 'D', bestD = Infinity;
  for (const [t, w] of Object.entries(TIER_VALUE)) {
    const d = Math.abs(Math.log(v / w));
    if (d < bestD) { bestD = d; best = t; }
  }
  return best;
}

/** A sentence about what the character does, for the buttons. */
export function describe(def) {
  const parts = [ATTACKS[def.attack].label];
  for (const e of def.extras) parts.push(EXTRAS[e].label.toLowerCase());
  return parts.join(', ');
}

function tintMaterial(m, tint) {
  const t = m.clone();
  t.color = t.color.clone().multiply(tint);
  if (t.emissive && t.emissiveIntensity > 0) t.emissive = t.emissive.clone().lerp(tint, 0.5);
  return t;
}

/** Makes (or remakes) the kind for a character, so it can be drawn and can fight. */
export function registerCustom(lib, def, { preview = false } = {}) {
  const baseInfo = KINDS[def.body] || KINDS.human;
  const baseKind = KINDS[def.body] ? def.body : 'human';
  const size = def.size || 1;
  const stats = statsFor(def);
  const a = ATTACKS[def.attack] || ATTACKS.sword;
  const fly = baseInfo.fly || (stats.fly ? 1.5 : 0);
  KINDS[def.id] = {
    ...baseInfo,
    label: def.name || 'My fighter',
    power: describe(def),
    fly,
    ranged: !!a.shot,
    custom: true,
    base: baseKind,
    price: Math.max(0, def.price | 0),
    tier: tierFor(def.worth || guessWorth(def)),
  };
  registerStats(def.id, stats);

  // the body: a copy of the base kind's, made bigger or smaller
  const holder = new THREE.Group();
  const body = SkeletonUtils.clone(lib.templates[baseKind]);
  holder.add(body);
  body.scale.multiplyScalar(size);
  holder.updateMatrixWorld(true);
  lib.templates[def.id] = holder;
  lib.tops[def.id] = (lib.tops[baseKind] - (baseInfo.fly || 0)) * size + fly;
  lib.lengths[def.id] = lib.lengths[baseKind] * size;
  if (lib.kindClips[baseKind]) lib.kindClips[def.id] = lib.kindClips[baseKind];

  // each team's materials: the base kind's, tinted with the chosen colour
  const tint = new THREE.Color(def.color || '#ffffff');
  const own = new Set();
  holder.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) own.add(m); });
  lib.swaps[def.id] = {};
  for (const [team, swap] of Object.entries(lib.swaps[baseKind])) {
    const out = new Map();
    for (const m of own) {
      const teamMat = swap.get(m) || m;
      out.set(m, def.color ? tintMaterial(teamMat, tint) : teamMat);
    }
    lib.swaps[def.id][team] = out;
  }
  // Isaac's characters get their own row in "Meet the fighters" and the shop
  if (preview) return def.id;
  let row = TIERS.find((t) => t.custom);
  if (!row) { row = { name: 'Mine', kinds: [], custom: true }; TIERS.push(row); }
  if (!row.kinds.includes(def.id)) row.kinds.push(def.id);
  return def.id;
}

export function unregisterCustom(lib, id) {
  delete KINDS[id];
  delete STATS[id];
  delete lib.templates[id];
  delete lib.swaps[id];
  const row = TIERS.find((t) => t.custom);
  if (row) {
    row.kinds = row.kinds.filter((k) => k !== id);
    if (!row.kinds.length) TIERS.splice(TIERS.indexOf(row), 1);
  }
}
