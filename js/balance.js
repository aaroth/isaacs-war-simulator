// A helper for tuning the fighters (not used by the game itself). In the browser console:
//   const bal = await import('./js/balance.js?v=6');
//   bal.measure('dragon')        // how many humans one dragon is worth
//   bal.report()                 // every kind against its tier's target
//   bal.tune(['dragon'])         // nudge health and damage toward the target
//   bal.duel('tank', 'pirate', 2)
// It runs quick battles with no drawing, so thousands take only seconds.
import { Battle, STATS, TIER_VALUE } from './sim.js?v=6';
import { KINDS } from './fighters.js?v=6';

export function army(kind, team, n, cx) {
  const sp = Math.max(1.6, (STATS[kind].radius || 0.5) * 2 + 0.6);
  const perRow = Math.min(n, 8);
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = Math.floor(i / perRow), inRow = Math.min(perRow, n - col * perRow), r = i % perRow;
    out.push({ kind, team, x: cx + (team === 'red' ? -1 : 1) * col * sp, z: (r - (inRow - 1) / 2) * sp });
  }
  return out;
}

export function fight(placements, seed) {
  const b = new Battle(placements, seed);
  for (let t = 0; t < 150 * 30 && !b.winner; t++) { b.step(1 / 30); b.events.length = 0; }
  return b.winner || 'tie';
}

/** How often m of `kind` beat n of `ref` (humans unless said). */
export function winRate(kind, m, n, trials = 16, ref = 'human') {
  let w = 0;
  for (let s = 0; s < trials; s++) {
    const r = fight([...army(kind, 'red', m, -15), ...army(ref, 'blue', n, 15)], 1000 + s * 7919 + n * 31);
    w += r === 'red' ? 1 : r === 'tie' ? 0.5 : 0;
  }
  return w / trials;
}

const target = (kind) => TIER_VALUE[KINDS[kind].tier] || 1;

/**
 * How many humans one of this kind is worth (a fair fight is 50/50). With ref, it is measured
 * against that kind instead and turned into humans by refValue.
 */
export function measure(kind, trials = 16, ref = 'human', refValue = 1) {
  const t = target(kind) / refValue;
  const m = Math.max(1, Math.round((ref === 'human' ? 24 : 12) / Math.max(t, 0.25)));
  let lo = 1, hi = Math.max(4, Math.round(m * t * 4));
  let rLo = winRate(kind, m, lo, trials, ref), rHi = winRate(kind, m, hi, trials, ref);
  if (rHi > 0.5) return (hi / m) * refValue;
  if (rLo < 0.5) return (lo / m) * refValue;
  while (hi - lo > 1) {
    const mid = Math.round((lo + hi) / 2);
    const r = winRate(kind, m, mid, trials, ref);
    if (r >= 0.5) { lo = mid; rLo = r; } else { hi = mid; rHi = r; }
  }
  return +(((lo + (rLo - 0.5) / Math.max(0.01, rLo - rHi)) / m) * refValue).toFixed(2);
}

/**
 * The worth used for tuning: the middle (geometric mean) of the worth against crowds of humans and
 * against attack dogs, so fighters that are only good against crowds don't lose every fair fight
 * against big single fighters.
 */
export function worth(kind, trials = 16) {
  const h = measure(kind, trials);
  const d = kind === 'dog' ? 4.5 : measure(kind, trials, 'dog', 4.5);
  return { h, d, v: +Math.sqrt(h * d).toFixed(2) };
}

export function report(kinds = Object.keys(STATS).filter((k) => k !== 'human')) {
  const out = {};
  for (const k of kinds) { const w = worth(k); out[k] = `${w.v} (humans ${w.h}, dogs ${w.d}) / ${target(k)}`; }
  return out;
}

export function tune(kinds, power = 0.8) {
  const out = {};
  for (const k of kinds) {
    const s = STATS[k];
    const w = worth(k);
    const v = w.v;
    const f = Math.pow(Math.min(2.5, Math.max(0.4, target(k) / v)), power);
    s.hp = Math.round(s.hp * f);
    s.damage = +(s.damage * f).toFixed(1);
    if (s.ring) s.ring.damage = Math.round(s.ring.damage * f);
    if (s.bomb) s.bomb.damage = Math.round(s.bomb.damage * f);
    out[k] = `${v} (h ${w.h} d ${w.d})/${target(k)} x${f.toFixed(2)} -> hp ${s.hp} damage ${s.damage}`;
  }
  return out;
}

/** How often m of a beat m of b. */
export function duel(a, b, m, trials = 16) {
  let w = 0;
  for (let s = 0; s < trials; s++) {
    const r = fight([...army(a, 'red', m, -15), ...army(b, 'blue', m, 15)], 77 + s * 104729);
    w += r === 'red' ? 1 : r === 'tie' ? 0.5 : 0;
  }
  return w / trials;
}

/** Every pair inside each tier, in equal numbers. */
export function tierDuels() {
  const tiers = {};
  for (const [k, info] of Object.entries(KINDS)) if (STATS[k] && k !== 'human') (tiers[info.tier] = tiers[info.tier] || []).push(k);
  const out = {};
  for (const [t, ks] of Object.entries(tiers)) {
    const m = Math.max(1, Math.round(16 / (TIER_VALUE[t] || 1)));
    for (let i = 0; i < ks.length; i++) for (let j = i + 1; j < ks.length; j++) out[`${ks[i]} v ${ks[j]} (${m})`] = duel(ks[i], ks[j], m);
  }
  return out;
}

export function dump() {
  const o = {};
  for (const [k, s] of Object.entries(STATS)) o[k] = { hp: s.hp, damage: s.damage, ring: s.ring && s.ring.damage, bomb: s.bomb && s.bomb.damage };
  return JSON.stringify(o);
}
