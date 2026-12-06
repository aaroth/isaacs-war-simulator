// Shows a battle: one 3D fighter for each fighter in the rules, playing the right animation
// for what the rules say is happening, plus arrows, bullets, fire, lightning, ice, sparks and health bars.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=9';
import { Fighter, KINDS, TEAMS } from './fighters.js?v=9';
import { Arrows, Sparks, HealthBars, RingField, Dust, Shots, Flames, GroundRings, Bolts, Warnings, makeIceBlock } from './effects.js?v=9';
import { MAX_PER_TEAM, POWERS, TREE } from './sim.js?v=9';
import { TreeView } from './trees.js?v=9';

const BAR_COLORS = { red: new THREE.Color('#ff5a4a'), blue: new THREE.Color('#4a95ff') };
const RING_COLORS = { red: new THREE.Color(TEAMS.red.ring), blue: new THREE.Color(TEAMS.blue.ring) };
const GOLD = new THREE.Color('#ffd34a');
const POOL = MAX_PER_TEAM * 3 + 50;   // room for summoned fighters too

// the sound each kind makes when its blow lands
const HIT_SOUND = {
  zombie: 'chomp', dog: 'chomp', dinosaur: 'chomp', bird: 'peck', monkey: 'slap', vampire: 'thud',
  human: 'clang', king: 'clang', pirate: 'clang', spearman: 'clang', gorilla: 'pow', icegiant: 'pow',
};

export class BattleView {
  constructor(scene, lib) {
    this.scene = scene;
    this.lib = lib;
    this.arrows = new Arrows(scene, lib.arrow);
    this.sparks = new Sparks(scene);
    this.flames = new Flames(scene);
    this.shots = new Shots(scene, this.flames);
    this.bolts = new Bolts(scene);
    this.groundRings = new GroundRings(scene);
    this.bars = new HealthBars(scene, POOL);
    this.rings = new RingField(scene, POOL);
    this.starRings = new RingField(scene, POOL);
    this.dust = new Dust(scene);
    this.warnings = new Warnings(scene);
    this.rockShots = [];   // rocks on their way from the volcano: { drawn, end }
    this.onCannon = null;  // set by the game: turns a castle's cannon to face where it fires
    this.sound = null;   // set by the game: plays the sound effects
    this.ringList = [];
    this.starList = [];
    this.fighters = new Map();   // unit id -> Fighter
    this.shotOf = new Map();     // rules shot -> drawn arrow or shot
    this.battle = null;
    this.barList = [];
    const view = this;
    this.treeView = new TreeView(scene, { flames: this.flames, dust: this.dust, sparks: this.sparks, get sound() { return view.sound; } });
  }

  start(battle) {
    this.clear();
    this.battle = battle;
    for (const t of battle.trees || []) this.treeView.add(t.id, t.x, t.z, t.turn);
    for (const u of battle.units) this.makeFighter(u);
  }

  makeFighter(u) {
    const f = new Fighter(this.lib, u.kind, u.team, { ring: false });
    f.unit = u;
    f.busyUntil = 0;
    f.group.position.set(u.x, heightAt(u.x, u.z), u.z);
    f.group.rotation.y = u.facing;
    f.play(f.info.idle, { fade: 0 });
    f.mixer.update(Math.random());
    this.scene.add(f.group);
    this.fighters.set(u.id, f);
    return f;
  }

  removeFighter(f) {
    this.scene.remove(f.group);
    f.mixer.stopAllAction();
  }

  clear() {
    for (const f of this.fighters.values()) this.removeFighter(f);
    this.fighters.clear();
    this.shotOf.clear();
    for (const fx of [this.arrows, this.shots, this.sparks, this.flames, this.bolts, this.groundRings, this.dust, this.warnings]) fx.clear();
    this.rockShots = [];
    this.bars.hide();
    this.rings.hide();
    this.starRings.hide();
    this.treeView.clear();
    this.battle = null;
  }

  /** dt: how much battle time passed (already sped up or paused). */
  update(dt) {
    const b = this.battle;
    if (!b) return;
    const now = b.time;
    for (const e of b.takeEvents()) this.handle(e, now);
    // fighters who joined the battle (summoned) and have no 3D fighter yet
    for (let i = this.fighters.size; i < b.units.length; i++) if (!this.fighters.has(b.units[i].id)) this.makeFighter(b.units[i]);

    const bars = this.barList;
    bars.length = 0;
    const rings = this.ringList;
    rings.length = 0;
    const stars = this.starList;
    stars.length = 0;
    const cam = this.camera;
    for (const f of this.fighters.values()) {
      const u = f.unit;
      const g = f.group;
      const frozen = u.alive && u.state === 'frozen';
      if (f.ice && !frozen) this.melt(f);
      if (u.alive) {
        if (u.climb && u.climb.phase !== 'go') this.placeClimber(f, u);
        else {
          g.position.set(u.x, heightAt(u.x, u.z), u.z);
          g.rotation.y = u.facing;
          if (!f.fly && f.lift) { f.lift = 0; f.model.position.y = 0; }
        }
        if (now >= f.busyUntil && !frozen) this.playBase(f);
        rings.push({ x: u.x, y: g.position.y, z: u.z, color: RING_COLORS[u.team], size: f.ringSize });
        if (u.stars > 1) stars.push({ x: u.x, y: g.position.y + 0.01, z: u.z, color: GOLD, size: f.ringSize * (1.1 + 0.15 * u.stars) });
        if (u.hp < u.maxHp) {
          bars.push({ x: u.x, y: g.position.y + f.lift + (f.top - f.fly) + 0.3, z: u.z, fill: u.hp / u.maxHp, color: BAR_COLORS[u.team] });
        }
      } else if (g.visible) {
        // fallen fighters lie still a while, then sink into the grass
        const t = u.deadTime;
        // a monkey beaten up a tree drops to the ground
        if (!f.fly && f.lift > 0) { f.lift = Math.max(0, f.lift - dt * 9); f.model.position.y = f.lift; }
        if (u.riseTeam) { /* lying still, about to get up as a zombie */ }
        else if (t > 4) g.position.y = heightAt(u.x, u.z) - (t - 4) * 0.7 * Math.max(1, f.top / 3);
        if (t > 6.5) g.visible = false;
      }
      if (g.visible && !frozen) {
        // fighters far from the camera move their arms and legs a little less often
        const far = cam && (g.position.x - cam.position.x) ** 2 + (g.position.z - cam.position.z) ** 2 > 55 * 55;
        f.lodT = (f.lodT || 0) + dt;
        if (!far || f.lodT >= 1 / 15) { f.update(f.lodT); f.lodT = 0; }
      }
    }
    this.bars.set(bars);
    this.rings.set(rings);
    this.starRings.set(stars);
    for (const fx of [this.arrows, this.shots, this.sparks, this.flames, this.bolts, this.groundRings, this.dust, this.warnings]) fx.update(dt);
    for (let i = this.rockShots.length - 1; i >= 0; i--) {
      if (now < this.rockShots[i].end) continue;
      this.shots.finish(this.rockShots[i].drawn);
      this.rockShots.splice(i, 1);
    }
    this.treeView.update(dt);
  }

  /** A monkey climbing up, sitting on a branch, or jumping down. */
  placeClimber(f, u) {
    const c = u.climb, tree = c.tree;
    const a = tree.turn + (c.perch * Math.PI * 2) / TREE.perches;
    const sx = Math.sin(a), sz = Math.cos(a);
    let r = TREE.perchR, y = TREE.perchY - 0.1, face = u.facing;
    if (c.phase === 'up') {
      // scramble up the trunk, then hop out along the branch
      const p = Math.min(1, c.t / POWERS.climbTime);
      if (p < 0.75) { r = 0.75; y = (p / 0.75) * (TREE.perchY - 0.3); face = a + Math.PI; }
      else { const q = (p - 0.75) / 0.25; r = 0.75 + (TREE.perchR - 0.75) * q; y = TREE.perchY - 0.3 + 0.2 * q + Math.sin(q * Math.PI) * 0.4; face = a; }
    } else if (c.phase === 'down') {
      const p = Math.min(1, c.t / POWERS.climbDownTime);
      r = TREE.perchR + 0.9 * p;
      y = (TREE.perchY - 0.1) * (1 - p) + Math.sin(p * Math.PI) * 0.7;
      face = a;
    }
    f.group.position.set(tree.x + sx * r, heightAt(tree.x, tree.z) - 0.1, tree.z + sz * r);
    f.group.rotation.y = face;
    f.lift = y;
    f.model.position.y = y;
  }
  sfx(name, u, loud = 1) {
    if (this.sound) this.sound.play(name, { x: u.x, y: 1, z: u.z }, loud);
  }

  /** What a fighter does when nothing special is happening: run, or stand ready. */
  playBase(f) {
    const u = f.unit;
    const k = f.info;
    if (this.battle.winner && this.battle.winner === u.team) {
      f.play(k.cheer);
    } else if (u.state === 'move' || u.state === 'climb') {
      // match the legs to the speed so feet don't slide too much
      f.play(k.run, { speed: k.runSpeed || 1 });
    } else {
      f.play(k.idle);
    }
  }

  /** Plays a one-time animation lasting `time` seconds of battle time. */
  act(f, name, time, now, fade = 0.1) {
    if (!f || !name) return;
    const clip = this.lib.clip(f.kind, name);
    if (!clip) return;
    f.play(name, { once: true, restart: true, fade, speed: clip.duration / time });
    f.busyUntil = now + time;
  }

  handle(e, now) {
    const f = e.unit && this.fighters.get(e.unit.id);
    switch (e.type) {
      case 'attack': {
        const k = f.info;
        const name = k.attacks[Math.floor(Math.random() * k.attacks.length)];
        this.act(f, name, e.unit.stats.attackTime, now);
        const s = e.unit.stats;
        if (!s.shot && !s.breath && e.unit.kind !== 'zombie' && e.unit.kind !== 'bird') this.sfx(s.radius > 1 ? 'roar' : 'swing', e.unit, s.radius > 1 ? 0.6 : 0.8);
        break;
      }
      case 'hit': {
        const by = e.from.kind;
        if (e.how === 'melee') this.sfx(HIT_SOUND[by] || 'thud', e.unit, 0.8);
        else if (e.how === 'coconut') this.sfx('bonk', e.unit, 0.9);
        else if (e.how === 'arrow' || e.how === 'bullet') this.sfx('thud', e.unit, 0.5);
        else if (e.how === 'lava') this.sfx('sizzle', e.unit, 0.8);
        if (e.how === 'lava') {
          // hot feet: orange sparks fly up from the ground
          const g = f.group.position;
          this.sparks.burst(new THREE.Vector3(g.x, g.y + 0.3, g.z), '#ff8a2a', 0.8 * this.bulk(f), 0.3);
        } else this.sparks.burst(this.chest(f), e.how === 'fire' || e.how === 'rock' ? '#ffb04a' : e.unit.kind === 'skeleton' ? '#fff8e0' : '#ffe9a8', 0.9 * this.bulk(f));
        if (now >= f.busyUntil && f.info.hit) this.act(f, f.info.hit, 0.45, now, 0.08);
        break;
      }
      case 'block': {
        this.sfx('clang', e.unit, 1.1);
        this.sparks.burst(this.chest(f, 0.5), '#bfe0ff', 1.1, 0.25);
        if (now >= f.busyUntil) this.act(f, 'Block_Hit', 0.5, now, 0.08);
        break;
      }
      case 'evade': {
        // the monkey jumps out of the way
        this.sfx('hop', e.unit, 0.8);
        if (now >= f.busyUntil) this.act(f, f.info.cheer, 0.45, now, 0.08);
        break;
      }
      case 'die': {
        this.sfx('poof', e.unit);
        const big = this.bulk(f);
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.6 * big, 0.9, 3);
        this.sparks.burst(this.chest(f), e.turning ? '#9dff6a' : '#ffffff', 1.3 * big, 0.4);
        if (f.ice) this.melt(f);
        f.play(f.info.die, { once: true, restart: true, fade: 0.1 });
        f.busyUntil = Infinity;
        break;
      }
      case 'drain': {
        this.sfx('sparkle', e.unit, 0.8);
        // vampires take blood: a little pink sparkle as the vampire gets stronger
        this.sparks.burst(this.chest(f, 0), '#ff5fa8', 1.2, 0.45);
        break;
      }
      case 'dodge': {
        this.sfx('hop', e.unit);
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.1, 0.6, 2);
        this.act(f, 'Dodge_Backward', e.time, now, 0.08);
        break;
      }
      case 'knock': {
        // a gorilla punch sends the fighter flying back
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.4, 0.7, 3);
        this.sparks.burst(this.chest(f), '#fff3c4', 1.5, 0.3);
        if (f.info.hit) this.act(f, f.info.hit, e.time + 0.2, now, 0.05);
        break;
      }
      case 'freeze': {
        this.sfx('freeze', e.unit);
        this.freezeFighter(f);
        break;
      }
      case 'thaw': {
        this.sfx('crack', e.unit, 0.7);
        this.sparks.burst(this.chest(f, 0), '#d8f2ff', 1.4 * this.bulk(f), 0.35);
        break;
      }
      case 'cast': {
        // summoning, a ring of fire, or throwing a bomb
        const special = f.info.special;
        if (special) this.act(f, special, e.time, now, 0.12);
        if (e.unit.stats.summon) {
          this.sfx('chime', e.unit);
          this.sparks.burst(this.chest(f, 0), '#ffe27a', 2.4 * this.bulk(f), 0.7);
        } else if (e.unit.stats.bomb) this.sfx('swing', e.unit);
        break;
      }
      case 'summon': {
        for (const o of e.spawned) {
          const n = this.fighters.get(o.id) || this.makeFighter(o);
          n.group.position.set(o.x, heightAt(o.x, o.z), o.z);
          n.group.rotation.y = o.facing;
          this.act(n, this.lib.clip(o.kind, 'Spawn_Ground') ? 'Spawn_Ground' : n.info.idle, e.time, now, 0);
          this.sparks.burst(new THREE.Vector3(o.x, heightAt(o.x, o.z) + 0.8, o.z), '#ffe27a', 2, 0.6);
          this.dust.puff(o.x, heightAt(o.x, o.z), o.z, 1.2, 0.7, 2, '#fff1c4');
        }
        break;
      }
      case 'ring': {
        // the phoenix's ring of fire
        this.sfx('fire', e.unit, 1.2);
        const y = heightAt(e.unit.x, e.unit.z);
        this.groundRings.start(e.unit.x, y, e.unit.z, e.radius, '#ff7a1a', 0.7);
        this.groundRings.start(e.unit.x, y + 0.05, e.unit.z, e.radius * 0.8, '#ffd04a', 0.55);
        for (let k = 0; k < 28; k++) {
          const a = (k / 28) * Math.PI * 2;
          const p = new THREE.Vector3(e.unit.x + Math.sin(a) * e.radius * 0.35, y + 0.6, e.unit.z + Math.cos(a) * e.radius * 0.35);
          const v = new THREE.Vector3(Math.sin(a) * e.radius * 1.6, 1.5, Math.cos(a) * e.radius * 1.6);
          this.flames.emit(p, v, 0.6, 1.3);
        }
        break;
      }
      case 'breath': {
        // a dragon breathes fire
        this.sfx('fire', e.unit, 1.1);
        const from = this.muzzle(f);
        const dir = new THREE.Vector3(Math.sin(f.group.rotation.y), -0.18, Math.cos(f.group.rotation.y)).normalize();
        this.flames.breath(from, dir, e.reach);
        break;
      }
      case 'shot': this.launch(e.shot); break;
      case 'shotEnd': {
        const a = e.shot;
        const drawn = this.shotOf.get(a);
        this.shotOf.delete(a);
        if (a.type === 'arrow') {
          if (drawn) this.arrows.finish(drawn, e.hit);
          if (!e.hit) this.sound && this.sound.play('thunk', { x: a.toX, y: 0, z: a.toZ }, 0.7);
        } else {
          if (drawn) this.shots.finish(drawn);
          if (!e.hit && a.type === 'bullet') this.dust.puff(a.toX, heightAt(a.toX, a.toZ), a.toZ, 0.6, 0.4, 1);
        }
        break;
      }
      case 'blast': this.explode(e); break;
      case 'rise': {
        this.sfx('groan', e.unit, 1.2);
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.8, 1.0, 4);
        // zombies take brains: swap the fallen fighter for a zombie on the zombie's team
        this.removeFighter(f);
        const z = this.makeFighter(e.unit);
        this.act(z, 'Lie_StandUp', e.time, now, 0);
        this.sparks.burst(this.chest(z, 0).setY(z.group.position.y + 0.4), '#9dff6a', 2.2, 0.7);
        break;
      }
      case 'climb': {
        // a monkey runs up a tree
        this.sfx('oohooh', e.unit, 0.8);
        f.busyUntil = now + e.time;
        f.play(f.info.run, { speed: 1.5, fade: 0.1 });
        break;
      }
      case 'climbDown': {
        this.sfx('hop', e.unit);
        this.act(f, f.info.cheer, e.time, now, 0.08);
        break;
      }
      case 'throw': {
        this.act(f, f.info.throw || f.info.attacks[0], e.time, now, 0.08);
        break;
      }
      case 'tease': {
        // "oo oo aa aa!" from up the tree
        const teases = f.info.tease || [f.info.cheer];
        this.sfx('oohooh', e.unit, 0.9);
        if (now >= f.busyUntil) this.act(f, teases[Math.floor(Math.random() * teases.length)], 1.1, now, 0.12);
        break;
      }
      case 'treeHit': {
        this.sound && this.sound.play('thud', { x: e.tree.x, y: 1, z: e.tree.z }, 0.9);
        this.treeView.hit(e.tree.id, e.amount);
        break;
      }
      case 'treeFall': {
        this.sound && this.sound.play('crack', { x: e.tree.x, y: 1, z: e.tree.z }, 1.3);
        this.treeView.fall(e.tree.id, e.dir);
        break;
      }
      case 'treeFire': {
        this.sound && this.sound.play('fire', { x: e.tree.x, y: 1, z: e.tree.z }, 1.2);
        this.treeView.burn(e.tree.id);
        break;
      }
      case 'treeGone': this.treeView.gone(e.tree.id); break;
      case 'rock': {
        // the volcano throws a glowing rock: a ring on the ground shows where it will land
        const v = this.battle.map.volcano;
        const y = heightAt(e.x, e.z);
        this.warnings.start(e.x, y, e.z, e.radius, e.time);
        this.sound && this.sound.play('rumble', null, 0.7);
        const drawn = this.shots.launch('lavarock', new THREE.Vector3(v.x, v.y, v.z), new THREE.Vector3(e.x, y + 0.6, e.z), e.time, null);
        this.rockShots.push({ drawn, end: now + e.time });
        break;
      }
      case 'end':
        break;
    }
  }

  /** Something thrown or shot: an arrow, bullet, cannon shell, fireball, bomb or lightning. */
  launch(a) {
    const shooter = this.fighters.get(a.shooter.id);
    if (!shooter) {
      // a castle's cannon on the wall
      const c = a.shooter;
      const ground = heightAt(a.toX, a.toZ);
      const start = new THREE.Vector3(c.x + Math.sin(c.facing) * 1.2, heightAt(c.x, c.z) + c.y, c.z + Math.cos(c.facing) * 1.2);
      this.onCannon && this.onCannon(c.cannon, c.facing);
      this.sfx('cannon', c, 1.2);
      this.sparks.burst(start, '#ffc04a', 2.4, 0.25);
      this.dust.puff(start.x, start.y - 0.5, start.z, 2.2, 0.9, 3, '#9a948a');
      this.shotOf.set(a, this.shots.launch(a.type, start, new THREE.Vector3(a.toX, ground + 0.3, a.toZ), a.duration, () => a.t));
      return;
    }
    const target = this.fighters.get(a.target.id);
    const ground = heightAt(a.toX, a.toZ);
    const chestY = target ? ground + target.lift + (target.top - target.fly) * 0.5 : ground + 1.15;
    const clock = () => a.t;
    switch (a.type) {
      case 'arrow': {
        this.sfx('twang', a.shooter, 0.9);
        const start = shooter.handPosition(new THREE.Vector3());
        start.y = Math.max(start.y, shooter.group.position.y + 1.25);
        const end = new THREE.Vector3(a.toX, Math.min(chestY, ground + 1.15 + (target ? target.lift : 0)), a.toZ);
        this.shotOf.set(a, this.arrows.launch(start, end, a.duration, clock));
        break;
      }
      case 'bullet': case 'shell': case 'fireball': case 'bomb': case 'coconut': {
        const start = this.muzzle(shooter);
        const end = new THREE.Vector3(a.toX, a.splash && a.type !== 'fireball' ? ground + 0.3 : chestY, a.toZ);
        if (a.type === 'bullet') {
          this.sfx('bang', a.shooter, 0.8);
          this.sparks.burst(start, '#ffe07a', 0.9, 0.12);
        } else if (a.type === 'shell') {
          this.sfx('cannon', a.shooter, 1.2);
          this.sparks.burst(start, '#ffc04a', 2.4, 0.25);
          this.dust.puff(start.x, start.y - 0.5, start.z, 2.2, 0.9, 3, '#9a948a');
        } else if (a.type === 'fireball') {
          this.sfx('whoosh', a.shooter, 0.9);
        } else if (a.type === 'coconut') {
          this.sfx('whoosh', a.shooter, 0.5);
        }
        this.shotOf.set(a, this.shots.launch(a.type, start, end, a.duration, clock));
        break;
      }
      case 'lightning': {
        // God smites: a bolt from the sky
        this.sfx('zap', a.target, 1.1);
        this.sparks.burst(shooter.handPosition(new THREE.Vector3()), '#fff3a0', 1.6, 0.4);
        this.bolts.strike(new THREE.Vector3(a.toX + (Math.random() - 0.5) * 3, ground + 26, a.toZ + (Math.random() - 0.5) * 3),
          new THREE.Vector3(a.toX, ground, a.toZ), 0.32);
        break;
      }
    }
  }

  /** An explosion where a shell, bomb, fireball or lightning lands. */
  explode(e) {
    const y = heightAt(e.x, e.z);
    const at = new THREE.Vector3(e.x, y + 0.8, e.z);
    const r = e.radius;
    if (e.how === 'lightning') {
      this.sparks.burst(at, '#fff6c0', r * 2.2, 0.35);
      this.groundRings.start(e.x, y, e.z, r * 1.3, '#fff0a0', 0.4);
      this.dust.puff(e.x, y, e.z, r, 0.6, 2, '#d8d0c0');
    } else if (e.how === 'fireball' || e.how === 'rock') {
      if (e.how === 'rock') {
        this.sfx('boom', e, 1.2);
        this.dust.puff(e.x, y, e.z, r * 1.4, 1.2, 5, '#5a4a44');
      }
      this.sfx('fire', e, 0.8);
      this.sparks.burst(at, '#ff9a3a', r * 2, 0.35);
      this.groundRings.start(e.x, y, e.z, r * 1.2, '#ff7a1a', 0.45);
      for (let k = 0; k < 8; k++) {
        const v = new THREE.Vector3((Math.random() - 0.5) * 5, 1 + Math.random() * 2, (Math.random() - 0.5) * 5);
        this.flames.emit(at, v, 0.5, 1.1);
      }
    } else {
      // a cartoon boom: a flash, a puff of smoke and a ring
      this.sfx('boom', e, 1.2);
      this.sparks.burst(at, '#ffb040', r * 2.4, 0.45);
      this.sparks.burst(at.clone().setY(y + 1.2), '#fff4b0', r * 1.3, 0.3);
      this.groundRings.start(e.x, y, e.z, r * 1.3, '#ffcf6a', 0.5);
      this.dust.puff(e.x, y, e.z, r * 1.5, 1.1, 5, '#8f877c');
    }
  }

  freezeFighter(f) {
    if (f.ice) return;
    const h = f.top - f.fly + 0.3;
    const w = Math.max(1.3, Math.min(this.lib.lengths[f.kind] * 0.9, f.ringSize * 1.4));
    f.ice = makeIceBlock(w, h);
    f.ice.position.y = f.lift - 0.05;
    f.group.add(f.ice);
  }

  melt(f) {
    if (!f.ice) return;
    f.group.remove(f.ice);
    f.ice.geometry.dispose();
    f.ice = null;
  }

  /** How big a fighter is, compared with a person (for the size of sparks and dust). */
  bulk(f) { return Math.max(1, Math.min(3, (f.top - f.fly) / 2.2)); }

  chest(f, forward = 0.25) {
    const g = f.group;
    const fw = forward * this.bulk(f);
    return new THREE.Vector3(
      g.position.x + Math.sin(g.rotation.y) * fw,
      g.position.y + f.lift + (f.top - f.fly) * 0.55,
      g.position.z + Math.cos(g.rotation.y) * fw,
    );
  }

  /** Where shots and fire come out: the gun, the tank's barrel, the dragon's or phoenix's mouth. */
  muzzle(f) {
    const g = f.group;
    const fwd = new THREE.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
    if (f.hand) return f.handPosition(new THREE.Vector3()).addScaledVector(fwd, 0.45);
    const body = f.info.body;
    const len = this.lib.lengths[f.kind];
    const h = f.top - f.fly;
    const ahead = body === 'tank' ? len * 0.55 : body === 'phoenix' || body === 'bird' ? len * 0.25 : len * 0.4;
    const up = body === 'tank' ? h * 0.62 : body === 'phoenix' || body === 'bird' ? h * 0.6 : h * 0.72;
    return g.position.clone().addScaledVector(fwd, ahead).setY(g.position.y + f.lift + up);
  }

  /** Who is still standing, by kind, for the winner screen. */
  survivors(team) {
    const out = {};
    for (const f of this.fighters.values()) {
      if (f.unit.alive && f.unit.team === team) out[f.unit.kind] = (out[f.unit.kind] || 0) + 1;
    }
    return out;
  }
}

export { TEAMS, KINDS };
