// Shows a battle: one 3D fighter for each fighter in the rules, playing the right animation
// for what the rules say is happening, plus arrows, sparks and health bars.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=5';
import { Fighter, TEAMS } from './fighters.js?v=5';
import { Arrows, Sparks, HealthBars, RingField, Dust } from './effects.js?v=5';
import { MAX_PER_TEAM } from './sim.js?v=5';

const BAR_COLORS = { red: new THREE.Color('#ff5a4a'), blue: new THREE.Color('#4a95ff') };
const RING_COLORS = { red: new THREE.Color(TEAMS.red.ring), blue: new THREE.Color(TEAMS.blue.ring) };

export class BattleView {
  constructor(scene, lib) {
    this.scene = scene;
    this.lib = lib;
    this.arrows = new Arrows(scene, lib.arrow);
    this.sparks = new Sparks(scene);
    this.bars = new HealthBars(scene, MAX_PER_TEAM * 2 + 20);
    this.rings = new RingField(scene, MAX_PER_TEAM * 2 + 20);
    this.dust = new Dust(scene);
    this.sound = null;   // set by the game: plays the sound effects
    this.ringList = [];
    this.fighters = new Map();   // unit id -> Fighter
    this.arrowOf = new Map();    // rules arrow -> drawn arrow
    this.battle = null;
    this.barList = [];
  }

  start(battle) {
    this.clear();
    this.battle = battle;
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

  clear() {
    for (const f of this.fighters.values()) {
      this.scene.remove(f.group);
      f.mixer.stopAllAction();
    }
    this.fighters.clear();
    this.arrowOf.clear();
    this.arrows.clear();
    this.sparks.clear();
    this.dust.clear();
    this.bars.hide();
    this.rings.hide();
    this.battle = null;
  }

  /** dt: how much battle time passed (already sped up or paused). */
  update(dt) {
    const b = this.battle;
    if (!b) return;
    const now = b.time;
    for (const e of b.takeEvents()) this.handle(e, now);

    const bars = this.barList;
    bars.length = 0;
    const rings = this.ringList;
    rings.length = 0;
    for (const f of this.fighters.values()) {
      const u = f.unit;
      const g = f.group;
      if (u.alive) {
        g.position.set(u.x, heightAt(u.x, u.z), u.z);
        g.rotation.y = u.facing;
        if (now >= f.busyUntil) this.playBase(f);
        rings.push({ x: u.x, y: g.position.y, z: u.z, color: RING_COLORS[u.team] });
        if (u.hp < u.maxHp) {
          bars.push({ x: u.x, y: g.position.y + 2.7, z: u.z, fill: u.hp / u.maxHp, color: BAR_COLORS[u.team] });
        }
      } else if (g.visible) {
        // fallen fighters lie still a while, then sink into the grass
        const t = u.deadTime;
        if (u.riseTeam) { /* lying still, about to get up as a zombie */ }
        else if (t > 4) g.position.y = heightAt(u.x, u.z) - (t - 4) * 0.7;
        if (t > 6.5) g.visible = false;
      }
      if (g.visible) {
        // fighters far from the camera move their arms and legs a little less often
        const cam = this.camera;
        const far = cam && (g.position.x - cam.position.x) ** 2 + (g.position.z - cam.position.z) ** 2 > 55 * 55;
        f.lodT = (f.lodT || 0) + dt;
        if (!far || f.lodT >= 1 / 15) { f.update(f.lodT); f.lodT = 0; }
      }
    }
    this.bars.set(bars);
    this.rings.set(rings);
    this.arrows.update(dt);
    this.sparks.update(dt);
    this.dust.update(dt);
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
    } else if (u.state === 'move') {
      // match the legs to the speed so feet don't slide too much
      f.play(k.run, { speed: k.runSpeed || 1 });
    } else {
      f.play(k.idle);
    }
  }

  handle(e, now) {
    const f = e.unit && this.fighters.get(e.unit.id);
    switch (e.type) {
      case 'attack': {
        const k = f.info;
        const name = k.attacks[Math.floor(Math.random() * k.attacks.length)];
        const clip = this.lib.clips[name];
        const time = e.unit.stats.attackTime;
        f.play(name, { once: true, restart: true, fade: 0.1, speed: clip.duration / time });
        f.busyUntil = now + time;
        if (!k.ranged && e.unit.kind !== 'zombie') this.sfx('swing', e.unit, 0.8);
        break;
      }
      case 'hit': {
        if (e.how === 'arrow') this.sfx('thud', e.unit, 0.6);
        else if (e.from.kind === 'zombie') this.sfx('chomp', e.unit);
        else if (e.from.kind === 'human') this.sfx('clang', e.unit, 0.8);
        else this.sfx('thud', e.unit);
        this.sparks.burst(this.chest(f), e.unit.kind === 'skeleton' ? '#fff8e0' : '#ffe9a8', 0.9);
        if (now >= f.busyUntil) {
          const clip = this.lib.clips[f.info.hit];
          f.play(f.info.hit, { once: true, restart: true, fade: 0.08, speed: clip.duration / 0.45 });
          f.busyUntil = now + 0.45;
        }
        break;
      }
      case 'block': {
        this.sfx('clang', e.unit, 1.1);
        this.sparks.burst(this.chest(f, 0.5), '#bfe0ff', 1.1, 0.25);
        if (now >= f.busyUntil) {
          f.play('Block_Hit', { once: true, restart: true, fade: 0.08, speed: 1.4 });
          f.busyUntil = now + 0.5;
        }
        break;
      }
      case 'die': {
        this.sfx('poof', e.unit);
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.6, 0.9, 3);
        this.sparks.burst(this.chest(f), e.turning ? '#9dff6a' : '#ffffff', 1.3, 0.4);
        f.play(f.info.die, { once: true, restart: true, fade: 0.1 });
        f.busyUntil = Infinity;
        f.ring.visible = false;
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
        const clip = this.lib.clips.Dodge_Backward;
        f.play('Dodge_Backward', { once: true, restart: true, fade: 0.08, speed: clip.duration / e.time });
        f.busyUntil = now + e.time;
        break;
      }
      case 'rise': {
        this.sfx('groan', e.unit, 1.2);
        this.dust.puff(e.unit.x, heightAt(e.unit.x, e.unit.z), e.unit.z, 1.8, 1.0, 4);
        // zombies take brains: swap the fallen fighter for a zombie on the zombie's team
        const old = f;
        this.scene.remove(old.group);
        old.mixer.stopAllAction();
        const z = this.makeFighter(e.unit);
        const clip = this.lib.clips.Lie_StandUp;
        z.play('Lie_StandUp', { once: true, restart: true, fade: 0, speed: clip.duration / e.time });
        z.busyUntil = now + e.time;
        this.sparks.burst(this.chest(z, 0).setY(z.group.position.y + 0.4), '#9dff6a', 2.2, 0.7);
        break;
      }
      case 'arrow': {
        const a = e.arrow;
        this.sfx('twang', a.shooter, 0.9);
        const shooter = this.fighters.get(a.shooter.id);
        const start = shooter.handPosition(new THREE.Vector3());
        start.y = Math.max(start.y, shooter.group.position.y + 1.25);
        const end = new THREE.Vector3(a.toX, heightAt(a.toX, a.toZ) + 1.15, a.toZ);
        this.arrowOf.set(a, this.arrows.launch(start, end, a.duration, () => a.t));
        break;
      }
      case 'arrowEnd': {
        const drawn = this.arrowOf.get(e.arrow);
        this.arrowOf.delete(e.arrow);
        if (drawn) this.arrows.finish(drawn, e.hit);
        if (!e.hit) this.sound && this.sound.play('thunk', { x: e.arrow.toX, y: 0, z: e.arrow.toZ }, 0.7);
        break;
      }
      case 'end':
        break;
    }
  }

  chest(f, forward = 0.25) {
    const g = f.group;
    return new THREE.Vector3(
      g.position.x + Math.sin(g.rotation.y) * forward,
      g.position.y + 1.2,
      g.position.z + Math.cos(g.rotation.y) * forward,
    );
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

export { TEAMS };
