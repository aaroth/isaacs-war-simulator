// The battle rules. No drawing here: this file only moves fighters, swings weapons, flies
// arrows and keeps score. The view (battle-view.js) reads what happens and animates it.

export const STATS = {
  //          health  damage  reach  speed  attack time  hit lands at  other
  human:    { hp: 100, damage: 14, reach: 1.7, speed: 4.0, attackTime: 1.0, hitAt: 0.45, block: 0.2 },
  zombie:   { hp: 175, damage: 16, reach: 1.6, speed: 2.0, attackTime: 1.4, hitAt: 0.5 },
  vampire:  { hp: 90, damage: 18, reach: 1.6, speed: 5.0, attackTime: 0.9, hitAt: 0.4 },
  skeleton: { hp: 60, damage: 15, reach: 22, speed: 3.6, attackTime: 1.4, hitAt: 0.42, ranged: true, arrowSpeed: 24 },
};

export const MAX_PER_TEAM = 100;
const BODY = 0.5;            // radius of a fighter, for bumping into each other
const RETARGET = 0.6;        // seconds between looking for the nearest enemy
const CELL = 4;              // size of the grid used to find neighbours quickly

/** Small, seedable random numbers, so a battle can be replayed the same way if needed. */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Battle {
  /**
   * placements: [{ kind, team, x, z }]
   */
  constructor(placements, seed = Date.now()) {
    this.random = makeRandom(seed);
    this.units = placements.map((p, id) => {
      const s = STATS[p.kind];
      return {
        id, kind: p.kind, team: p.team, stats: s,
        x: p.x, z: p.z, facing: p.team === 'red' ? Math.PI / 2 : -Math.PI / 2,
        hp: s.hp, maxHp: s.hp,
        state: 'idle', target: null, attackT: 0, hitDone: false,
        retarget: this.random() * RETARGET, alive: true, deadTime: 0,
      };
    });
    this.arrows = [];
    this.events = [];
    this.time = 0;
    this.winner = null;      // 'red', 'blue' or 'tie' once the battle is over
    this.nextArrowId = 1;
  }

  alive(team) {
    let n = 0;
    for (const u of this.units) if (u.alive && u.team === team) n++;
    return n;
  }

  emit(e) { this.events.push(e); }

  /** Takes and clears the list of things that happened since last time. */
  takeEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  step(dt) {
    this.time += dt;
    const units = this.units;
    const grid = new Map();
    const key = (cx, cz) => cx * 100003 + cz;
    for (const u of units) {
      if (!u.alive) continue;
      const k = key(Math.floor(u.x / CELL), Math.floor(u.z / CELL));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(u);
    }

    for (const u of units) {
      if (!u.alive) { u.deadTime += dt; continue; }
      if (this.winner) { u.state = 'idle'; continue; }
      const s = u.stats;

      // choose who to fight: the nearest enemy, checked every so often
      u.retarget -= dt;
      if (!u.target || !u.target.alive || u.retarget <= 0) {
        u.retarget = RETARGET;
        if (u.state !== 'attack') u.target = this.nearestEnemy(u);
      }
      const t = u.target;

      if (u.state === 'attack') {
        u.attackT += dt;
        if (t && t.alive) u.facing = turnTowards(u.facing, Math.atan2(t.x - u.x, t.z - u.z), 8 * dt);
        if (!u.hitDone && u.attackT >= s.attackTime * s.hitAt) {
          u.hitDone = true;
          this.strike(u, t);
        }
        if (u.attackT >= s.attackTime) { u.state = 'idle'; u.attackT = 0; }
        continue;
      }

      if (!t) { u.state = 'idle'; continue; }
      const dx = t.x - u.x, dz = t.z - u.z;
      const dist = Math.hypot(dx, dz);
      const want = Math.atan2(dx, dz);
      if (dist <= s.reach) {
        u.facing = turnTowards(u.facing, want, 10 * dt);
        if (Math.abs(angleDiff(u.facing, want)) < 0.6) {
          u.state = 'attack';
          u.attackT = 0;
          u.hitDone = false;
          this.emit({ type: 'attack', unit: u });
        } else {
          u.state = 'idle';
        }
      } else {
        u.state = 'move';
        u.facing = turnTowards(u.facing, want, 6 * dt);
        const step = Math.min(s.speed * dt, dist - s.reach * 0.8);
        u.x += Math.sin(u.facing) * step;
        u.z += Math.cos(u.facing) * step;
      }
    }

    // fighters push each other apart so they don't stand inside one another
    for (const u of units) {
      if (!u.alive) continue;
      const cx = Math.floor(u.x / CELL), cz = Math.floor(u.z / CELL);
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -1; iz <= 1; iz++) {
          const cell = grid.get(key(cx + ix, cz + iz));
          if (!cell) continue;
          for (const o of cell) {
            if (o.id <= u.id || !o.alive) continue;
            const dx = o.x - u.x, dz = o.z - u.z;
            const d2 = dx * dx + dz * dz, min = BODY * 2;
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2) || 0.01;
            const push = (min - d) / 2;
            const nx = d2 ? dx / d : this.random() - 0.5, nz = d2 ? dz / d : this.random() - 0.5;
            // a fighter in the middle of a swing stands firm; the other one moves more
            const wu = u.state === 'attack' ? 0.3 : 1, wo = o.state === 'attack' ? 0.3 : 1;
            const sum = wu + wo;
            u.x -= nx * push * 2 * (wu / sum); u.z -= nz * push * 2 * (wu / sum);
            o.x += nx * push * 2 * (wo / sum); o.z += nz * push * 2 * (wo / sum);
          }
        }
      }
    }

    // arrows in the air
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i];
      a.t += dt / a.duration;
      if (a.t < 1) continue;
      this.arrows.splice(i, 1);
      const tg = a.target;
      const hit = tg.alive && Math.hypot(tg.x - a.toX, tg.z - a.toZ) < 1.1;
      if (hit) this.damage(tg, a.shooter, a.damage, 'arrow');
      this.emit({ type: 'arrowEnd', arrow: a, hit });
    }

    if (!this.winner) {
      const red = this.alive('red'), blue = this.alive('blue');
      if (red === 0 || blue === 0) {
        this.winner = red > 0 ? 'red' : blue > 0 ? 'blue' : 'tie';
        this.emit({ type: 'end', winner: this.winner });
      }
    }
  }

  nearestEnemy(u) {
    let best = null, bestD = Infinity;
    for (const o of this.units) {
      if (!o.alive || o.team === u.team) continue;
      const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  /** The moment a swing lands or an arrow leaves the bow. */
  strike(u, t) {
    const s = u.stats;
    if (!t || !t.alive) return;
    if (s.ranged) {
      // aim where the target will be when the arrow arrives
      const dist = Math.hypot(t.x - u.x, t.z - u.z);
      const duration = 0.2 + dist / s.arrowSpeed;
      const lead = t.state === 'move' ? t.stats.speed * duration : 0;
      const spread = 0.25 + dist * 0.02;
      const a = {
        id: this.nextArrowId++, shooter: u, target: t, damage: s.damage * (0.8 + 0.4 * this.random()),
        fromX: u.x, fromZ: u.z,
        toX: t.x + Math.sin(t.facing) * lead + (this.random() - 0.5) * spread,
        toZ: t.z + Math.cos(t.facing) * lead + (this.random() - 0.5) * spread,
        duration, t: 0,
      };
      this.arrows.push(a);
      this.emit({ type: 'arrow', arrow: a });
      return;
    }
    if (Math.hypot(t.x - u.x, t.z - u.z) > s.reach + 0.7) return;   // they stepped away
    this.damage(t, u, s.damage * (0.8 + 0.4 * this.random()), 'melee');
  }

  damage(t, from, amount, how) {
    if (!t.alive) return;
    // a human's shield sometimes stops a blow that comes from the front
    if (t.stats.block && this.random() < t.stats.block) {
      const toward = Math.atan2(from.x - t.x, from.z - t.z);
      if (Math.abs(angleDiff(t.facing, toward)) < 1.2) {
        this.emit({ type: 'block', unit: t, from, how });
        return;
      }
    }
    t.hp -= amount;
    if (t.hp <= 0) {
      t.hp = 0;
      t.alive = false;
      t.state = 'dead';
      this.emit({ type: 'die', unit: t, from, how });
    } else {
      this.emit({ type: 'hit', unit: t, from, how, amount });
    }
  }
}

function angleDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function turnTowards(a, b, maxStep) {
  const d = angleDiff(a, b);
  return a + Math.max(-maxStep, Math.min(maxStep, d));
}
