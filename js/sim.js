import { inRiver, onBridge, onIce, lavaNear, inBox } from './maps.js?v=9';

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
  monkey:   { hp: 188, damage: 18.8, reach: 1.4, speed: 5.6, attackTime: 0.7, hitAt: 0.4, radius: 0.4, taunt: true, evade: 0.25, climb: true, blood: true },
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
  climbSeek: 12,        // a monkey looks for a tree this close
  climbTime: 1.1,       // how long climbing up takes
  treeTime: 8,          // the longest a monkey stays up a tree
  climbDownTime: 0.6,   // how long jumping down takes
  climbWait: 6,         // seconds on the ground before climbing again
  coconutEvery: 1.5,    // a monkey up a tree throws a coconut this often
  coconutReach: 9,      // at enemies this close
  coconutDamage: 0.7,   // a coconut hurts this much compared with a monkey's punch
  teaseEvery: 2.6,      // and teases the ones below this often
};

// Trees Isaac plants. Monkeys climb them; big hits knock them down and fire burns them.
export const TREE = {
  trunk: 0.6,           // fighters bump into the trunk
  hp: 240,              // how much it takes to knock one down
  perches: 3,           // branches a monkey can sit on
  perchR: 1.7,          // how far from the trunk the branches reach
  perchY: 2.9,          // how high they are
  burnTime: 2.5,        // seconds a tree burns before it's gone
  max: 30,              // the most trees on the field
};

export const MAX_PER_TEAM = 200;
// explosions, stomps and fire hurt the one they were aimed at fully, and others nearby this much
export const SPLASH_SHARE = 0.4;
const EDGE = { x: 66, z: 42 };   // fighters stay inside this
const RETARGET = 0.6;        // seconds between looking for the nearest enemy
const CELL = 4;              // size of the grid used to find neighbours quickly
const SHOT_SPEED = { arrow: 24, bullet: 70, shell: 30, fireball: 20, bomb: 14, lightning: 200, coconut: 15 };

const R = (s) => s.radius || 0.5;
const LAVA_HURT = 11;        // what standing on lava does, twice a second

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
   * placements: [{ kind, team, x, z, stars }], and trees: [{ kind: 'tree', x, z, turn }]
   * map: the battlefield's rules (maps.js): castles, river, snow, ice, lava, volcano
   */
  constructor(placements, seed = Date.now(), map = null) {
    this.random = makeRandom(seed);
    this.map = map || {};
    // lava, rocks from the volcano and a neutral castle's cannon belong to nobody
    this.nature = { id: -1, kind: 'nature', team: 'nature', x: 0, z: 0, facing: 0, stats: {}, power: 1, alive: false };
    this.cannons = (this.map.cannons || []).map((c, i) => ({
      id: -10 - i, kind: 'cannon', cannon: i, team: c.team || 'nature', x: c.x, z: c.z, y: c.y, facing: 0, alive: false,
      stats: { shot: 'shell', shotSpeed: 28, damage: c.damage }, power: 1,
      reach: c.reach, every: c.every, splash: c.splash, t: 1.5 + c.every * 0.5 * (i % 2 ? 1 : 0.7),
    }));
    this.volcanoT = this.map.volcano ? 4 : 0;
    this.rocks = [];
    this.units = [];
    this.trees = [];
    this.shots = [];
    this.events = [];
    this.time = 0;
    this.winner = null;      // 'red', 'blue' or 'tie' once the battle is over
    this.nextShotId = 1;
    for (const p of placements) {
      if (p.kind === 'tree') this.addTree(p.x, p.z, p.turn || 0);
      else this.addUnit(p.kind, p.team, p.x, p.z, p.stars || 1);
    }
  }

  addTree(x, z, turn = 0) {
    const t = { id: this.trees.length, x, z, turn, hp: TREE.hp, alive: true, burning: 0, perches: new Array(TREE.perches).fill(null) };
    this.trees.push(t);
    return t;
  }

  /** Where branch i of a tree is. */
  perchSpot(tree, i, r = TREE.perchR) {
    const a = tree.turn + (i * Math.PI * 2) / TREE.perches;
    return { x: tree.x + Math.sin(a) * r, z: tree.z + Math.cos(a) * r, a };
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
      climb: null,             // a monkey's tree: { tree, perch, phase: 'go' | 'up' | 'sit' | 'down', t }
      climbReady: s.climb ? 1 + this.random() * 2 : 0,
      coconutT: 0, teaseT: 0, boredT: 0,
      lavaT: 0, slideX: 0, slideZ: 0, avoidSide: 0,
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
    if (!this.winner) this.places(dt);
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

      // a monkey going to, sitting in or jumping down from a tree
      if (u.climb && this.climbing(u, dt)) continue;

      // choose who to fight: the nearest enemy, checked every so often
      u.retarget -= dt;
      if (!u.target || !u.target.alive || u.retarget <= 0) {
        u.retarget = RETARGET;
        if (u.state !== 'attack') {
          u.target = this.nearestEnemy(u);
          // monkeys run up a tree when enemies come close
          if (s.climb && !u.climb && this.time >= u.climbReady && u.target && this.trees.length
              && Math.hypot(u.target.x - u.x, u.target.z - u.z) < 16 && this.goClimb(u)) continue;
        }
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
        // across a river, the bridge may be the quicker way
        const route = !s.fly && this.map.river ? this.riverRoute(u, t) : null;
        u.facing = turnTowards(u.facing, route === null ? want : route, 6 * dt);
        const speed = this.speedOf(u);
        const step = Math.min(speed * dt, dist - reach * 0.8);
        const go = s.fly ? u.facing : this.avoid(u, u.facing, dist);
        u.x = clamp(u.x + Math.sin(go) * step, -EDGE.x, EDGE.x);
        u.z = clamp(u.z + Math.cos(go) * step, -EDGE.z, EDGE.z);
        // on ice, fighters keep sliding a little when they stop
        if (this.map.ice && !s.fly && onIce(this.map, u.x, u.z)) { u.slideX = Math.sin(go) * speed; u.slideZ = Math.cos(go) * speed; }
        else u.slideX = u.slideZ = 0;
      }
    }

    // trees burning down
    for (const tr of this.trees) {
      if (tr.alive && tr.burning > 0 && (tr.burning -= dt) <= 0) {
        tr.alive = false;
        this.emit({ type: 'treeGone', tree: tr });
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

    // nobody stands inside a tree trunk: fighters are pushed out and slide round it
    if (this.trees.length) {
      for (const u of units) {
        if (!u.alive || u.stats.fly || (u.climb && u.climb.phase !== 'go')) continue;
        for (const tr of this.trees) {
          if (!tr.alive) continue;
          const dx = u.x - tr.x, dz = u.z - tr.z;
          const min = TREE.trunk + R(u.stats);
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2) || 0.01;
          const nx = d2 ? dx / d : 1, nz = d2 ? dz / d : 0;
          // a little sideways too, the way it was going, so nobody gets stuck behind a tree
          const side = Math.sign(nx * Math.cos(u.facing) - nz * Math.sin(u.facing)) || (u.id % 2 ? 1 : -1);
          u.x = clamp(tr.x + nx * min - nz * side * 0.05, -EDGE.x, EDGE.x);
          u.z = clamp(tr.z + nz * min + nx * side * 0.05, -EDGE.z, EDGE.z);
        }
      }
    }

    // the ground itself: castle walls, slippery ice and lava
    const m = this.map;
    if (m.boxes || m.ice || m.lava) {
      for (const u of units) {
        if (!u.alive || u.stats.fly || upTree(u)) continue;
        const r = R(u.stats);
        const b = m.boxes && inBox(m, u.x, u.z, r);
        if (b) {
          // out of the castle, by the shortest way
          const dl = u.x - (b.x0 - r), dr = b.x1 + r - u.x, dn = u.z - (b.z0 - r), df = b.z1 + r - u.z;
          const mn = Math.min(dl, dr, dn, df);
          if (mn === dl) u.x = b.x0 - r; else if (mn === dr) u.x = b.x1 + r; else if (mn === dn) u.z = b.z0 - r; else u.z = b.z1 + r;
        }
        if ((u.slideX || u.slideZ) && u.state !== 'move') {
          if (onIce(m, u.x, u.z)) {
            u.x = clamp(u.x + u.slideX * dt, -EDGE.x, EDGE.x);
            u.z = clamp(u.z + u.slideZ * dt, -EDGE.z, EDGE.z);
            const k = Math.max(0, 1 - 2.2 * dt);
            u.slideX *= k; u.slideZ *= k;
            if (Math.abs(u.slideX) + Math.abs(u.slideZ) < 0.15) u.slideX = u.slideZ = 0;
          } else u.slideX = u.slideZ = 0;
        }
        if (m.lava) {
          const hot = lavaNear(m, u.x, u.z, r * 0.4);
          if (!hot) { u.lavaT = 0; continue; }
          if ((u.lavaT -= dt) <= 0) {
            u.lavaT = 0.5;
            this.damage(u, this.nature, LAVA_HURT, 'lava');
          }
          // hop off it, sideways
          if (u.alive && u.state !== 'move') {
            const sg = hot.seg, vx = sg.bx - sg.ax, vz = sg.bz - sg.az;
            const tt = Math.max(0, Math.min(1, ((u.x - sg.ax) * vx + (u.z - sg.az) * vz) / (vx * vx + vz * vz)));
            const px = u.x - (sg.ax + vx * tt), pz = u.z - (sg.az + vz * tt);
            const d = Math.hypot(px, pz) || 1;
            u.x += (d > 0.01 ? px / d : -vz / Math.hypot(vx, vz)) * 2.5 * dt;
            u.z += (d > 0.01 ? pz / d : vx / Math.hypot(vx, vz)) * 2.5 * dt;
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
      // monkeys are so annoying that everyone nearby goes after them, even more so up a tree
      if (o.stats.taunt && d < 100) d *= 0.3;
      if (o.climb && o.climb.phase === 'sit' && d < 225) d *= 0.4;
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
    if (!s.breath && !s.fly && upTree(t)) {
      // can't reach a monkey up a tree! big fighters shake the tree instead
      if (s.heavy || R(s) >= 0.75) this.hurtTree(t.climb.tree, dmg(), u.x, u.z);
      else if (this.random() < 0.35) this.emit({ type: 'tease', unit: t });
      return;
    }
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
      // and sets trees alight
      for (const tr of this.trees) {
        if (!tr.alive) continue;
        const dx = tr.x - u.x, dz = tr.z - u.z;
        const d = Math.hypot(dx, dz);
        if (d <= reach + 1 && (d < 1.5 || Math.abs(angleDiff(u.facing, Math.atan2(dx, dz))) <= s.breath + 0.15)) this.igniteTree(tr);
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
    // trees close by: fire sets them alight, the rest knocks them about
    for (const tr of this.trees) {
      if (!tr.alive) continue;
      const d = Math.hypot(tr.x - x, tr.z - z);
      if (d > radius + 0.9) continue;
      if (how === 'fireball' || how === 'rock') this.igniteTree(tr);
      else this.hurtTree(tr, d < radius * 0.6 + 0.9 ? damage : damage * SPLASH_SHARE, x, z);
    }
    this.emit({ type: 'blast', x, z, radius, how });
  }

  /** A blow to a tree. Enough of them knock it over, away from where they came from. */
  hurtTree(tree, amount, fromX, fromZ) {
    if (!tree.alive || tree.burning > 0) return;
    tree.hp -= amount;
    if (tree.hp > 0) { this.emit({ type: 'treeHit', tree, amount }); return; }
    tree.alive = false;
    const dir = fromX === tree.x && fromZ === tree.z ? this.random() * Math.PI * 2 : Math.atan2(tree.x - fromX, tree.z - fromZ);
    this.dropClimbers(tree);
    this.emit({ type: 'treeFall', tree, dir });
  }

  /** Fire: the tree burns for a little while, then it's gone. */
  igniteTree(tree) {
    if (!tree.alive || tree.burning > 0) return;
    tree.burning = TREE.burnTime;
    this.dropClimbers(tree);
    this.emit({ type: 'treeFire', tree, time: TREE.burnTime });
  }

  /** Monkeys in a tree that's falling or burning jump down. */
  dropClimbers(tree) {
    for (const o of tree.perches) if (o && o.alive && o.climb && o.climb.phase !== 'down') this.climbDown(o);
    for (const o of this.units) if (o.climb && o.climb.tree === tree && o.climb.phase === 'go') this.endClimb(o);
  }

  /** Picks the nearest free branch on a tree close by. Returns false if there is none. */
  goClimb(u) {
    let best = null, bestD = POWERS.climbSeek;
    for (const tr of this.trees) {
      if (!tr.alive || tr.burning > 0) continue;
      if (Math.hypot(tr.x - u.x, tr.z - u.z) > POWERS.climbSeek + TREE.perchR) continue;
      for (let i = 0; i < TREE.perches; i++) {
        if (tr.perches[i]) continue;
        const p = this.perchSpot(tr, i);
        const d = Math.hypot(p.x - u.x, p.z - u.z);
        if (d < bestD) { bestD = d; best = { tree: tr, perch: i }; }
      }
    }
    if (!best) { u.climbReady = this.time + 1.5; return false; }
    best.tree.perches[best.perch] = u;
    u.climb = { tree: best.tree, perch: best.perch, phase: 'go', t: 0 };
    return true;
  }

  /** One step of a monkey's time with a tree. Returns true when that was all it did this step. */
  climbing(u, dt) {
    const c = u.climb;
    const P = POWERS;
    c.t += dt;
    if (c.phase === 'go') {
      // run to the tree
      const p = this.perchSpot(c.tree, c.perch);
      const d = Math.hypot(p.x - u.x, p.z - u.z);
      if (c.t > 5) { this.endClimb(u); return false; }
      if (d > 0.45) {
        u.state = 'move';
        const want = Math.atan2(p.x - u.x, p.z - u.z);
        u.facing = turnTowards(u.facing, want, 10 * dt);
        const step = Math.min(this.speedOf(u) * dt, d);
        u.x += Math.sin(want) * step;
        u.z += Math.cos(want) * step;
        return true;
      }
      // up we go
      u.x = p.x; u.z = p.z;
      c.phase = 'up'; c.t = 0;
      u.state = 'climb';
      u.target = null;
      this.emit({ type: 'climb', unit: u, tree: c.tree, time: P.climbTime });
      return true;
    }
    if (c.phase === 'up') {
      u.state = 'climb';
      if (c.t >= P.climbTime) {
        c.phase = 'sit'; c.t = 0;
        u.coconutT = 0.4; u.teaseT = 1.2; u.boredT = 0;
      }
      return true;
    }
    if (c.phase === 'sit') {
      u.state = 'tree';
      // who's close? throw coconuts at them and tease them
      let near = null, nearD = Infinity;
      for (const o of this.units) {
        if (!o.alive || o.team === u.team) continue;
        const d = (o.x - u.x) ** 2 + (o.z - u.z) ** 2;
        if (d < nearD) { nearD = d; near = o; }
      }
      nearD = Math.sqrt(nearD);
      if (near) u.facing = turnTowards(u.facing, Math.atan2(near.x - u.x, near.z - u.z), 6 * dt);
      u.boredT = near && nearD < 20 ? 0 : u.boredT + dt;
      if ((u.coconutT -= dt) <= 0 && near && nearD < P.coconutReach) {
        u.coconutT = P.coconutEvery * (0.85 + 0.3 * this.random());
        this.emit({ type: 'throw', unit: u, time: 0.5 });
        this.fire(u, near, 'coconut', u.stats.damage * u.power * P.coconutDamage * (0.8 + 0.4 * this.random()), 0);
      } else if ((u.teaseT -= dt) <= 0 && near && nearD < 14) {
        u.teaseT = P.teaseEvery * (0.8 + 0.4 * this.random());
        if (u.coconutT > 0.6) this.emit({ type: 'tease', unit: u });
      }
      if (c.t >= P.treeTime || u.boredT > 3) this.climbDown(u);
      return true;
    }
    // jumping down
    u.state = 'climb';
    if (c.t >= P.climbDownTime) {
      this.endClimb(u);
      u.state = 'idle';
      u.retarget = 0;
    }
    return true;
  }

  /** Jumps down from the branch to the ground just beyond it. */
  climbDown(u) {
    const c = u.climb;
    if (c.tree.perches[c.perch] === u) c.tree.perches[c.perch] = null;
    const land = this.perchSpot(c.tree, c.perch, TREE.perchR + 0.9);
    u.x = clamp(land.x, -EDGE.x, EDGE.x);
    u.z = clamp(land.z, -EDGE.z, EDGE.z);
    c.phase = 'down'; c.t = 0;
    u.state = 'climb';
    this.emit({ type: 'climbDown', unit: u, time: POWERS.climbDownTime });
  }

  /** Done with the tree (or gave up on it). */
  endClimb(u) {
    const c = u.climb;
    if (!c) return;
    if (c.tree.perches[c.perch] === u) c.tree.perches[c.perch] = null;
    u.climb = null;
    u.climbReady = this.time + POWERS.climbWait;
    if (u.state === 'climb' || u.state === 'tree') u.state = 'idle';
  }

  /** How fast u moves here: snow slows fighters on foot, and wading is slow. */
  speedOf(u) {
    const s = u.stats;
    if (s.fly) return s.speed;
    let v = s.speed * (this.map.speed || 1);
    if (this.map.river && inRiver(this.map, u.x, u.z)) v *= this.map.river.slow;
    return v;
  }

  /** Across the river, the way to walk if the bridge is quicker than wading (null: straight at them). */
  riverRoute(u, t) {
    const rv = this.map.river, b = this.map.bridge;
    if (!b || inRiver(this.map, u.x, u.z) || Math.abs(t.x) < rv.half) return null;
    const side = Math.sign(u.x) || 1, tside = Math.sign(t.x) || 1;
    if (onBridge(this.map, u.x, u.z)) {
      // on the bridge: off the far end, not over the side
      if (side !== tside || Math.abs(u.x) < rv.half + 0.6) {
        const ex = tside * (rv.half + 1.2), ez = clamp(t.z, b.z0 + 0.9, b.z1 - 0.9);
        return Math.atan2(ex - u.x, ez - u.z);
      }
      return null;
    }
    if (side === tside) return null;
    const bz = clamp(u.z, b.z0 + 0.9, b.z1 - 0.9), tz = clamp(t.z, b.z0 + 0.9, b.z1 - 0.9);
    const ex = side * (rv.half + 1.0), xx = -side * (rv.half + 1.0);
    const straight = Math.hypot(t.x - u.x, t.z - u.z);
    const wade = straight + 2 * rv.half * (1 / rv.slow - 1);
    const viaBridge = Math.hypot(ex - u.x, bz - u.z) + Math.hypot(xx - ex, tz - bz) + Math.hypot(t.x - xx, t.z - tz);
    if (viaBridge >= wade) return null;
    return Math.atan2(ex - u.x, bz - u.z);
  }

  /** Which way to walk on foot: round trees, castle walls and lava cracks in the way. */
  avoid(u, facing, dist) {
    const go = this.aroundTrees(u, facing, dist);
    const m = this.map;
    if (!m.boxes && !m.lava) return go;
    const look = Math.min(3.2, dist);
    if (look < 0.8) return go;
    const pad = R(u.stats) + 0.3;
    const dodgeLava = m.lava && dist > 3 && !lavaNear(m, u.x, u.z, R(u.stats) * 0.4);
    const blocked = (a) => {
      for (const k of [0.45, 1]) {
        const x = u.x + Math.sin(a) * look * k, z = u.z + Math.cos(a) * look * k;
        if (m.boxes && inBox(m, x, z, pad)) return true;
        if (dodgeLava && lavaNear(m, x, z, R(u.stats) * 0.5)) return true;
      }
      return false;
    };
    if (!blocked(go)) { u.avoidSide = 0; return go; }
    const pref = u.avoidSide || (u.id % 2 ? 1 : -1);
    for (const d of [0.5, 0.9, 1.3, 1.7, 2.2]) {
      for (const sg of [pref, -pref]) {
        if (!blocked(go + sg * d)) { u.avoidSide = sg; return go + sg * d; }
      }
    }
    return go;
  }

  /** The battlefield's own surprises: castle cannons and the volcano's rocks. */
  places(dt) {
    for (const c of this.cannons) {
      if ((c.t -= dt) > 0) continue;
      let best = null, bestD = c.reach * c.reach;
      for (const o of this.units) {
        if (!o.alive || o.team === c.team) continue;
        const d = (o.x - c.x) ** 2 + (o.z - c.z) ** 2;
        if (d < bestD) { bestD = d; best = o; }
      }
      if (!best) { c.t = 0.4; continue; }
      c.t = c.every * (0.85 + 0.3 * this.random());
      c.facing = Math.atan2(best.x - c.x, best.z - c.z);
      this.fire(c, best, 'shell', c.stats.damage, c.splash);
    }
    const v = this.map.volcano;
    if (v && (this.volcanoT -= dt) <= 0) {
      this.volcanoT = v.every * (0.7 + 0.6 * this.random());
      // it lands near someone (anyone), so it matters
      const alive = this.units.filter((o) => o.alive);
      const who = alive.length ? alive[Math.floor(this.random() * alive.length)] : null;
      const x = clamp((who ? who.x : 0) + (this.random() - 0.5) * 6, -55, 55);
      const z = clamp((who ? who.z : 0) + (this.random() - 0.5) * 6, -36, 36);
      const rock = { x, z, t: 0, time: 2.4 };
      this.rocks.push(rock);
      this.emit({ type: 'rock', x, z, time: rock.time, radius: v.radius });
    }
    for (let i = this.rocks.length - 1; i >= 0; i--) {
      const r = this.rocks[i];
      if ((r.t += dt) < r.time) continue;
      this.rocks.splice(i, 1);
      this.blast(this.nature, r.x, r.z, v.radius, v.damage, 'rock');
    }
  }

  /** Which way to walk to get past any tree in the way (fighters on foot). */
  aroundTrees(u, facing, dist) {
    if (!this.trees.length) return facing;
    const fx = Math.sin(facing), fz = Math.cos(facing);
    const clear = TREE.trunk + R(u.stats) + 0.25;
    let go = facing;
    for (const tr of this.trees) {
      if (!tr.alive) continue;
      const vx = tr.x - u.x, vz = tr.z - u.z;
      const along = vx * fx + vz * fz;
      if (along <= 0 || along > 3 || along > dist) continue;
      const side = vx * fz - vz * fx;
      if (Math.abs(side) >= clear) continue;
      const sign = side > 0.02 ? 1 : side < -0.02 ? -1 : (u.id % 2 ? 1 : -1);
      go = facing - sign * 1.1 * (1 - Math.abs(side) / clear);
      break;
    }
    return go;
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
    for (const tr of this.trees) if (tr.alive && Math.hypot(tr.x - u.x, tr.z - u.z) <= r.radius + 0.6) this.igniteTree(tr);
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
    if (t.stats.block && (how === 'melee' || how === 'arrow' || how === 'bullet' || how === 'coconut') && t.state !== 'frozen' && this.random() < t.stats.block) {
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
      if (t.climb) this.endClimb(t);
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

/** Up a tree, out of reach of swords and teeth (climbing up counts). */
function upTree(u) { return !!u.climb && (u.climb.phase === 'up' || u.climb.phase === 'sit'); }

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
