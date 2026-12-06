// The battle rules. No drawing here: this file only moves fighters, swings weapons, flies
// arrows, bullets, cannon balls and fireballs, and keeps score. The view (battle-view.js)
// reads what happens and animates it.

// What each kind of fighter can do. The numbers were tuned by playing thousands of quick battles
// (see balance.js) so that Isaac's tier list holds: one of each tier is worth about this many humans,
// both against crowds of humans and against attack dogs.
export const TIER_VALUE = { S: 10, 'A++': 7, 'A+': 4.5, A: 3, B: 2, C: 1.5, D: 1, F: 0.5 };

// hp: health. damage: per blow. reach: how far a blow or shot goes. speed: running speed.
// attackTime: seconds for one blow; hitAt: when in the swing it lands. radius: body size.
// shot: what a ranged fighter fires. splash: blows or shots that hurt everyone close by.
// brain / blood: whether zombies can take its brain and vampires its blood.
export const STATS = {
  bird:     { hp: 49, damage: 7.3, reach: 1.4, speed: 6.2, attackTime: 0.7, hitAt: 0.35, radius: 0.35, fly: true, blood: true },
  human:    { hp: 130, damage: 16, reach: 1.7, speed: 3.3, attackTime: 1.0, hitAt: 0.45, block: 0.15, brain: true, blood: true },
  skeleton: { hp: 109, damage: 21.6, reach: 22, speed: 3.6, attackTime: 1.4, hitAt: 0.42, shot: 'arrow', shotSpeed: 24, dodge: true },
  zombie:   { hp: 395, damage: 20, reach: 1.6, speed: 3.4, attackTime: 1.3, hitAt: 0.5, brains: true, blood: true },
  monkey:   { hp: 188, damage: 18.8, reach: 1.4, speed: 5.6, attackTime: 0.7, hitAt: 0.4, radius: 0.4, taunt: true, evade: 0.25, blood: true },
  vampire:  { hp: 357, damage: 33.3, reach: 1.6, speed: 4.8, attackTime: 0.9, hitAt: 0.4, drain: 0.2, brain: true, blood: true },
  gorilla:  { hp: 453, damage: 46.7, reach: 1.9, speed: 3.8, attackTime: 1.3, hitAt: 0.45, radius: 0.75, knock: 2.6, blood: true },
  dinosaur: { hp: 1046, damage: 41.8, reach: 2.4, speed: 4.2, attackTime: 1.4, hitAt: 0.5, radius: 1.4, blood: true },
  dog:      { hp: 415, damage: 45.3, reach: 1.5, speed: 6.6, attackTime: 0.7, hitAt: 0.4, blood: true },
  gunman:   { hp: 313, damage: 62.5, reach: 18, speed: 3.3, attackTime: 1.2, hitAt: 0.35, shot: 'bullet', shotSpeed: 70, brain: true, blood: true },
  spearman: { hp: 443, damage: 51.1, reach: 3.0, speed: 3.3, attackTime: 1.1, hitAt: 0.45, block: 0.2, brain: true, blood: true },
  tank:     { hp: 1000, damage: 72, reach: 26, speed: 2.4, attackTime: 2.2, hitAt: 0.15, radius: 1.6, shot: 'shell', shotSpeed: 30, splash: 1.2, heavy: true },
  king:     { hp: 852, damage: 51.1, reach: 1.9, speed: 3.0, attackTime: 1.1, hitAt: 0.45, brain: true, blood: true,
              summon: { kind: 'human', count: 2, every: 8, max: 4 } },
  dragon:   { hp: 1280, damage: 53, reach: 7, speed: 4.5, attackTime: 1.8, hitAt: 0.4, radius: 1.2, fly: true, breath: 0.3, blood: true, heavy: true },
  icegiant: { hp: 695, damage: 40.5, reach: 2.6, speed: 2.8, attackTime: 1.8, hitAt: 0.5, radius: 1.3, splash: 1.8, freeze: 2.5, heavy: true },
  pirate:   { hp: 723, damage: 64.1, reach: 1.8, speed: 3.6, attackTime: 1.0, hitAt: 0.45, brain: true, blood: true,
              bomb: { every: 5, reach: 14, damage: 96, splash: 2.4 } },
  god:      { hp: 1260, damage: 100, reach: 26, speed: 3.5, attackTime: 2.2, hitAt: 0.45, fly: true, shot: 'lightning', splash: 1.2,
              summon: { kind: 'human', count: 2, every: 9, max: 6 } },
  phoenix:  { hp: 1460, damage: 56, reach: 20, speed: 5.5, attackTime: 1.4, hitAt: 0.45, fly: true, shot: 'fireball', shotSpeed: 20, splash: 1.3,
              ring: { every: 6, radius: 5, damage: 67 } },
};

/** Adds or replaces a kind (Isaac's own characters). */
export function registerStats(kind, stats) { STATS[kind] = stats; }

// How much stronger each upgrade star makes a fighter (health and damage).
export const STAR_POWER = [1, 1, 1.25, 1.5625];

export const POWERS = {
  riseTime: 3.2,        // seconds before a beaten fighter gets up as a zombie
  riseHealth: 0.32,     // a new zombie starts with this share of a zombie's health
  dodgeRange: 3.0,      // a skeleton jumps back when an enemy is this close
  dodgeTime: 0.6,       // how long the jump takes
  dodgeDist: 3.2,       // how far it goes
  dodgeWait: 4.5,       // seconds before it can jump back again
  knockTime: 0.35,      // how long a gorilla's punch sends someone flying
  castTime: 1.1,        // how long summoning or a ring of fire takes
  throwTime: 0.8,       // how long throwing a bomb takes
};

export const MAX_PER_TEAM = 200;
// explosions, stomps and fire hurt the one they were aimed at fully, and others nearby this much
export const SPLASH_SHARE = 0.4;
const EDGE = { x: 66, z: 42 };   // fighters stay inside this
const RETARGET = 0.6;        // seconds between looking for the nearest enemy
const CELL = 4;              // size of the grid used to find neighbours quickly
const SHOT_SPEED = { arrow: 24, bullet: 70, shell: 30, fireball: 20, bomb: 14, lightning: 200 };

const R = (s) => s.radius || 0.5;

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
   * placements: [{ kind, team, x, z, stars }]
   */
  constructor(placements, seed = Date.now()) {
    this.random = makeRandom(seed);
    this.units = [];
    this.shots = [];
    this.events = [];
    this.time = 0;
    this.winner = null;      // 'red', 'blue' or 'tie' once the battle is over
    this.nextShotId = 1;
    for (const p of placements) this.addUnit(p.kind, p.team, p.x, p.z, p.stars || 1);
  }

  addUnit(kind, team, x, z, stars = 1) {
    const s = STATS[kind];
    const k = STAR_POWER[stars] || 1;
    const u = {
      id: this.units.length, kind, team, stats: s, stars, power: k,
      x, z, facing: team === 'red' ? Math.PI / 2 : -Math.PI / 2,
      hp: s.hp * k, maxHp: s.hp * k,
      state: 'idle', target: null, attackT: 0, hitDone: false,
      retarget: this.random() * RETARGET, alive: true, deadTime: 0,
      incoming: 0, riseAt: 0, riseTeam: null, dodgeT: 0, dodgeReady: 0, turned: false,
      frozenUntil: 0, busyT: 0, knockX: 0, knockZ: 0,
      // powers that come round every so often start partway through their wait
      summonT: s.summon ? s.summon.every * (0.3 + 0.4 * this.random()) : 0,
      ringT: s.ring ? s.ring.every * (0.5 + 0.4 * this.random()) : 0,
      bombT: s.bomb ? s.bomb.every * (0.2 + 0.5 * this.random()) : 0,
      summoner: null,
    };
    this.units.push(u);
    return u;
  }

  alive(team) {
    let n = 0;
    for (const u of this.units) if (u.alive && u.team === team) n++;
    return n;
  }

  /** Fighters lying down who are about to get up as zombies for this team. */
  rising(team) {
    let n = 0;
    for (const u of this.units) if (!u.alive && u.riseTeam === team) n++;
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

    const count = units.length;   // fighters summoned this step start moving next step
    for (let i = 0; i < count; i++) {
      const u = units[i];
      if (!u.alive) {
        u.deadTime += dt;
        if (u.riseTeam && this.time >= u.riseAt) this.rise(u);
        continue;
      }
      if (this.winner) { u.state = 'idle'; continue; }
      const s = u.stats;

      // frozen solid by an ice giant
      if (u.frozenUntil > this.time) { u.state = 'frozen'; continue; }
      if (u.state === 'frozen') { u.state = 'idle'; this.emit({ type: 'thaw', unit: u }); }

      // busy: getting up as a zombie, casting, throwing
      if (u.state === 'rise' || u.state === 'cast') {
        u.busyT -= dt;
        if (u.busyT <= 0) u.state = 'idle';
        continue;
      }

      // a skeleton jumping back from an enemy
      if (u.state === 'dodge') {
        u.dodgeT += dt;
        const step = (POWERS.dodgeDist / POWERS.dodgeTime) * dt;
        u.x = clamp(u.x - Math.sin(u.facing) * step, -EDGE.x, EDGE.x);
        u.z = clamp(u.z - Math.cos(u.facing) * step, -EDGE.z, EDGE.z);
        if (u.dodgeT >= POWERS.dodgeTime) { u.state = 'idle'; u.retarget = 0; }
        continue;
      }

      // sent flying by a gorilla's punch
      if (u.state === 'knock') {
        u.busyT -= dt;
        u.x = clamp(u.x + u.knockX * dt, -EDGE.x, EDGE.x);
        u.z = clamp(u.z + u.knockZ * dt, -EDGE.z, EDGE.z);
        if (u.busyT <= 0) u.state = 'idle';
        continue;
      }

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

      // powers that come round every so often
      if (s.summon && (u.summonT -= dt) <= 0 && dist < 32) {
        u.summonT = s.summon.every;
        if (this.summoned(u) < s.summon.max) { this.summon(u); continue; }
      }
      if (s.ring && (u.ringT -= dt) <= 0) {
        if (this.enemiesNear(u, u.x, u.z, s.ring.radius).length >= 1) { u.ringT = s.ring.every; this.fireRing(u); continue; }
        u.ringT = 0.5;
      }
      if (s.bomb && (u.bombT -= dt) <= 0 && dist > 4 && dist < s.bomb.reach) {
        u.bombT = s.bomb.every;
        u.facing = want;
        this.throwBomb(u, t);
        continue;
      }

      if (s.dodge && dist < POWERS.dodgeRange && this.time >= u.dodgeReady && !t.stats.shot) {
        u.facing = want;
        u.state = 'dodge';
        u.dodgeT = 0;
        u.dodgeReady = this.time + POWERS.dodgeWait;
        this.emit({ type: 'dodge', unit: u, time: POWERS.dodgeTime });
        continue;
      }
      const reach = this.reachOf(u, t);
      if (dist <= reach) {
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
        const step = Math.min(s.speed * dt, dist - reach * 0.8);
        u.x = clamp(u.x + Math.sin(u.facing) * step, -EDGE.x, EDGE.x);
        u.z = clamp(u.z + Math.cos(u.facing) * step, -EDGE.z, EDGE.z);
      }
    }

    // fighters push each other apart so they don't stand inside one another
    // (flyers only bump into other flyers)
    for (const u of units) {
      if (!u.alive) continue;
      const cx = Math.floor(u.x / CELL), cz = Math.floor(u.z / CELL);
      const ru = R(u.stats);
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -1; iz <= 1; iz++) {
          const cell = grid.get(key(cx + ix, cz + iz));
          if (!cell) continue;
          for (const o of cell) {
            if (o.id <= u.id || !o.alive || !!o.stats.fly !== !!u.stats.fly) continue;
            const dx = o.x - u.x, dz = o.z - u.z;
            const d2 = dx * dx + dz * dz, min = ru + R(o.stats);
            if (d2 >= min * min) continue;
            const d = Math.sqrt(d2) || 0.01;
            const push = (min - d) / 2;
            const nx = d2 ? dx / d : this.random() - 0.5, nz = d2 ? dz / d : this.random() - 0.5;
            // a fighter in the middle of a swing stands firm, and big ones are hard to shove
            const wu = (u.state === 'attack' ? 0.3 : 1) / (ru * ru * 4), wo = (o.state === 'attack' ? 0.3 : 1) / (R(o.stats) ** 2 * 4);
            const sum = wu + wo;
            u.x -= nx * push * 2 * (wu / sum); u.z -= nz * push * 2 * (wu / sum);
            o.x += nx * push * 2 * (wo / sum); o.z += nz * push * 2 * (wo / sum);
          }
        }
      }
    }

    // arrows, bullets, cannon balls, fireballs and bombs in the air
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const a = this.shots[i];
      a.t += dt / a.duration;
      if (a.t < 1) continue;
      this.shots.splice(i, 1);
      const tg = a.target;
      tg.incoming = Math.max(0, tg.incoming - a.damage);
      if (a.splash) {
        this.blast(a.shooter, a.toX, a.toZ, a.splash, a.damage, a.type, tg);
        this.emit({ type: 'shotEnd', shot: a, hit: true });
        continue;
      }
      const hit = tg.alive && Math.hypot(tg.x - a.toX, tg.z - a.toZ) < 0.6 + R(tg.stats);
      if (hit) this.damage(tg, a.shooter, a.damage, a.type);
      this.emit({ type: 'shotEnd', shot: a, hit });
    }

    if (!this.winner) {
      // fighters about to get up as zombies still count for their new team
      const red = this.alive('red') + this.rising('red'), blue = this.alive('blue') + this.rising('blue');
      if (red === 0 || blue === 0) {
        this.winner = red > 0 ? 'red' : blue > 0 ? 'blue' : 'tie';
        this.emit({ type: 'end', winner: this.winner });
      }
    }
  }

  /** How close u must be to hit t: ranged fighters shoot from afar; big bodies reach further. */
  reachOf(u, t) {
    const s = u.stats;
    if (s.shot) return s.reach;
    return s.reach + (R(s) - 0.5) + (R(t.stats) - 0.5);
  }

  nearestEnemy(u) {
    let best = null, bestD = Infinity;
    for (const o of this.units) {
      if (!o.alive || o.team === u.team) continue;
      let d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
      // shooters don't all aim at someone who already has enough coming their way
      if (u.stats.shot && o.incoming >= o.hp) d += 400;
      // monkeys are so annoying that everyone nearby goes after them
      if (o.stats.taunt && d < 100) d *= 0.3;
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  }

  enemiesNear(u, x, z, radius) {
    const out = [];
    for (const o of this.units) {
      if (!o.alive || o.team === u.team) continue;
      if ((o.x - x) ** 2 + (o.z - z) ** 2 <= (radius + R(o.stats) - 0.5) ** 2) out.push(o);
    }
    return out;
  }

  /** The moment a swing lands or a shot leaves. */
  strike(u, t) {
    const s = u.stats;
    if (s.shot && t && t.alive && t.incoming >= t.hp) {
      const other = this.nearestEnemy(u);
      if (other && Math.hypot(other.x - u.x, other.z - u.z) <= s.reach) { t = other; u.target = other; }
    }
    if (!t || !t.alive) return;
    const dmg = () => s.damage * u.power * (0.8 + 0.4 * this.random());
    if (s.shot) { this.fire(u, t, s.shot, dmg(), s.splash || 0); return; }
    if (s.breath) {
      // a dragon's fire hits everyone in front of it
      const reach = s.reach + R(s);
      let any = false;
      for (const o of this.units) {
        if (!o.alive || o.team === u.team) continue;
        const dx = o.x - u.x, dz = o.z - u.z;
        const d = Math.hypot(dx, dz);
        if (d > reach + R(o.stats)) continue;
        if (d > R(s) && Math.abs(angleDiff(u.facing, Math.atan2(dx, dz))) > s.breath) continue;
        this.damage(o, u, o === t ? dmg() : dmg() * SPLASH_SHARE, 'fire');
        any = true;
      }
      this.emit({ type: 'breath', unit: u, reach, any });
      return;
    }
    if (Math.hypot(t.x - u.x, t.z - u.z) > this.reachOf(u, t) + 0.7) return;   // they stepped away
    this.damage(t, u, dmg(), 'melee');
    if (s.splash) {
      // a stomp or a big swing also hurts those standing close to the target
      for (const o of this.enemiesNear(u, t.x, t.z, s.splash)) if (o !== t) this.damage(o, u, dmg() * SPLASH_SHARE, 'melee');
    }
    if (s.freeze) {
      for (const o of [t, ...(s.splash ? this.enemiesNear(u, t.x, t.z, s.splash) : [])]) {
        if (o.alive && o.frozenUntil <= this.time) {
          o.frozenUntil = this.time + s.freeze * (o.stats.heavy ? 0.5 : 1);
          o.state = 'frozen';
          this.emit({ type: 'freeze', unit: o, time: o.frozenUntil - this.time });
        }
      }
    }
    if (s.knock && t.alive && !t.stats.heavy && !t.stats.fly && t.state !== 'frozen') {
      const a = Math.atan2(t.x - u.x, t.z - u.z);
      const v = s.knock / POWERS.knockTime;
      t.knockX = Math.sin(a) * v; t.knockZ = Math.cos(a) * v;
      t.state = 'knock';
      t.busyT = POWERS.knockTime;
      this.emit({ type: 'knock', unit: t, from: u, time: POWERS.knockTime });
    }
  }

  /** Sends a shot at t, aimed where t will be when it arrives. */
  fire(u, t, type, damage, splash) {
    const dist = Math.hypot(t.x - u.x, t.z - u.z);
    const speed = (type === u.stats.shot && u.stats.shotSpeed) || SHOT_SPEED[type];
    const duration = type === 'lightning' ? 0.15 : 0.15 + dist / speed;
    const lead = t.state === 'move' ? t.stats.speed * duration : 0;
    const spread = type === 'lightning' ? 0 : (type === 'bullet' ? 0.15 : 0.25) + dist * 0.02;
    const a = {
      id: this.nextShotId++, type, shooter: u, target: t, damage, splash,
      fromX: u.x, fromZ: u.z,
      toX: t.x + Math.sin(t.facing) * lead + (this.random() - 0.5) * spread,
      toZ: t.z + Math.cos(t.facing) * lead + (this.random() - 0.5) * spread,
      duration, t: 0,
    };
    this.shots.push(a);
    if (!splash) t.incoming += damage;
    this.emit({ type: 'shot', shot: a });
  }

  /** An explosion: the one aimed at takes the full blow, others on that team close by get hurt less. */
  blast(from, x, z, radius, damage, how, aimed = null) {
    const hitAimed = aimed && aimed.alive && Math.hypot(aimed.x - x, aimed.z - z) < radius * 0.6 + R(aimed.stats);
    for (const o of this.enemiesNear(from, x, z, radius)) {
      if (o === aimed && hitAimed) continue;
      const d = Math.hypot(o.x - x, o.z - z);
      this.damage(o, from, damage * SPLASH_SHARE * (1 - 0.5 * Math.min(1, d / radius)), how);
    }
    if (hitAimed) this.damage(aimed, from, damage, how);
    this.emit({ type: 'blast', x, z, radius, how });
  }

  summoned(u) {
    let n = 0;
    for (const o of this.units) if (o.alive && o.summoner === u) n++;
    return n;
  }

  /** A king calls knights, God calls people: new fighters appear next to them. */
  summon(u) {
    const sm = u.stats.summon;
    const n = Math.min(sm.count, sm.max - this.summoned(u), MAX_PER_TEAM * 1.5 - this.alive(u.team));
    const spawned = [];
    const back = u.team === 'red' ? -1 : 1;
    for (let k = 0; k < n; k++) {
      const a = (k - (n - 1) / 2) * 0.9;
      const x = clamp(u.x + back * 1.8 * Math.cos(a) + this.random() * 0.4, -EDGE.x, EDGE.x);
      const z = clamp(u.z + 2.2 * Math.sin(a) + (k - (n - 1) / 2) * 0.6, -EDGE.z, EDGE.z);
      const o = this.addUnit(sm.kind, u.team, x, z, u.stars);
      o.summoner = u;
      o.state = 'rise';
      o.busyT = 1.0;
      o.facing = u.facing;
      spawned.push(o);
    }
    u.state = 'cast';
    u.busyT = POWERS.castTime;
    this.emit({ type: 'cast', unit: u, time: POWERS.castTime });
    if (spawned.length) this.emit({ type: 'summon', unit: u, spawned, time: 1.0 });
  }

  /** The phoenix's ring of fire: burns every enemy close around it. */
  fireRing(u) {
    const r = u.stats.ring;
    for (const o of this.enemiesNear(u, u.x, u.z, r.radius)) this.damage(o, u, r.damage * u.power * (0.8 + 0.4 * this.random()), 'fire');
    u.state = 'cast';
    u.busyT = POWERS.castTime;
    this.emit({ type: 'cast', unit: u, time: POWERS.castTime });
    this.emit({ type: 'ring', unit: u, radius: r.radius });
  }

  /** A pirate throws a bomb at a group further away. */
  throwBomb(u, t) {
    const b = u.stats.bomb;
    u.state = 'cast';
    u.busyT = POWERS.throwTime;
    this.emit({ type: 'cast', unit: u, time: POWERS.throwTime });
    this.fire(u, t, 'bomb', b.damage * u.power, b.splash);
  }

  damage(t, from, amount, how) {
    if (!t.alive) return;
    // a shield sometimes stops a blow, arrow or bullet that comes from the front
    if (t.stats.block && (how === 'melee' || how === 'arrow' || how === 'bullet') && t.state !== 'frozen' && this.random() < t.stats.block) {
      const toward = Math.atan2(from.x - t.x, from.z - t.z);
      if (Math.abs(angleDiff(t.facing, toward)) < 1.2) {
        this.emit({ type: 'block', unit: t, from, how });
        return;
      }
    }
    // monkeys jump out of the way of some blows
    if (t.stats.evade && how === 'melee' && t.state !== 'frozen' && this.random() < t.stats.evade) {
      this.emit({ type: 'evade', unit: t, from });
      return;
    }
    const dealt = Math.min(amount, t.hp);
    t.hp -= amount;
    // vampires take blood: the bite heals the vampire
    if (how === 'melee' && from.stats.drain && from.alive && t.stats.blood) {
      const heal = Math.min(dealt * from.stats.drain, from.maxHp - from.hp);
      if (heal > 0) {
        from.hp += heal;
        this.emit({ type: 'drain', unit: from, victim: t, amount: heal });
      }
    }
    if (t.hp <= 0) {
      t.hp = 0;
      t.alive = false;
      t.state = 'dead';
      t.target = null;
      t.frozenUntil = 0;
      // zombies take brains: the fallen fighter will get up as a zombie
      const turning = how === 'melee' && from.stats.brains && t.stats.brain;
      if (turning) {
        t.riseTeam = from.team;
        t.riseAt = this.time + POWERS.riseTime;
      }
      this.emit({ type: 'die', unit: t, from, how, turning });
    } else {
      this.emit({ type: 'hit', unit: t, from, how, amount });
    }
  }

  /** A fighter beaten by a zombie gets up as a zombie on the zombie's team. */
  rise(u) {
    const s = STATS.zombie;
    u.was = { kind: u.kind, team: u.team };
    u.kind = 'zombie';
    u.team = u.riseTeam;
    u.riseTeam = null;
    u.stats = s;
    u.power = 1;
    u.stars = 1;
    u.maxHp = s.hp;
    u.hp = s.hp * POWERS.riseHealth;
    u.alive = true;
    u.turned = true;
    u.summoner = null;
    u.deadTime = 0;
    u.state = 'rise';
    u.busyT = 1.6;
    u.attackT = 0;
    u.target = null;
    u.retarget = 0;
    u.incoming = 0;
    this.emit({ type: 'rise', unit: u, time: 1.6 });
  }
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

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
