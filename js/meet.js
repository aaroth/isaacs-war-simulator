// "Meet the fighters": one tier of Isaac's tier list at a time, each kind on both teams,
// with buttons to try their moves and powers.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=9';
import { Fighter, KINDS, TIERS } from './fighters.js?v=9';
import { STATS } from './sim.js?v=9';
import { BattleView } from './battle-view.js?v=9';

const SHOT_SPEED = { arrow: 28, bullet: 70, shell: 30, fireball: 20, bomb: 14 };
const SWING_SOUND = {
  zombie: 'chomp', dog: 'chomp', dinosaur: 'chomp', bird: 'peck', monkey: 'slap',
  human: 'clang', king: 'clang', pirate: 'clang', spearman: 'clang', gorilla: 'pow', icegiant: 'pow',
};

export class Meet {
  constructor(scene, camera, lib, labelBox, fx = null) {
    this.scene = scene;
    this.camera = camera;
    this.lib = lib;
    this.labelBox = labelBox;
    this.fighters = [];
    this.fx = fx || new BattleView(scene, lib);   // borrows the battle's arrows, bullets, fire and ice
    this.flying = [];
    this.move = 'idle';
    this.timers = [];
    this.active = false;
    this.tier = 0;
    this.nextId = 1;
    this._sound = null;
    this.origin = { x: 0, z: 0 };   // where on the battlefield the fighters stand (clear of castles, rivers and lava)
  }

  set sound(s) { this._sound = s; this.fx.sound = s; }
  get sound() { return this._sound; }

  /** How much room a kind needs around it. */
  room(kind) {
    const info = KINDS[kind];
    const tall = this.lib.tops[kind] - (info.fly || 0);
    return Math.max(1.5, tall * 0.55, this.lib.lengths[kind] * 0.55);
  }

  /** Shows one tier. Returns where the camera should be to see it all. */
  enter(tier = this.tier) {
    if (this.active) this.clearFighters();
    this.active = true;
    this.tier = tier;
    const kinds = TIERS[tier].kinds.filter((k) => KINDS[k]);
    // each kind gets its own little duel, red facing blue; the duels stand side by side
    const gaps = kinds.map((k) => Math.max(2.2, this.room(k) * 1.15 + 0.9));
    const widths = gaps.map((g, i) => g * 2 + this.room(kinds[i]) * 2);
    const total = widths.reduce((a, b) => a + b, 0) + (kinds.length - 1) * 1.5;
    let x = -total / 2;
    kinds.forEach((kind, i) => {
      const cx = x + widths[i] / 2;
      const o = this.origin;
      const r = this.spawn(kind, 'red', o.x + cx - gaps[i], o.z, Math.PI / 2);
      const b = this.spawn(kind, 'blue', o.x + cx + gaps[i], o.z, -Math.PI / 2);
      r.foe = b; b.foe = r;
      x += widths[i] + 1.5;
    });
    this.labelBox.innerHTML = '';
    for (const f of this.fighters) {
      const el = document.createElement('div');
      el.className = 'wslabel ' + f.team;
      el.textContent = f.info.label;
      this.labelBox.appendChild(el);
      f.label = el;
    }
    this.doMove('idle');
    const top = Math.max(...kinds.map((k) => this.lib.tops[k]));
    const d = Math.max(total * 0.82, top * 2.2, 8) + 1;
    // look at a spot a little in front of the fighters, so they stand above the buttons
    return { y: d * 0.32 + top * 0.25, z: d, targetY: top * 0.3, targetZ: d * 0.12 };
  }

  clearFighters() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const f of this.fighters) { this.scene.remove(f.group); f.mixer.stopAllAction(); }
    this.fighters = [];
    this.flying = [];
    this.fx.clear();
    this.labelBox.innerHTML = '';
  }

  exit() {
    this.active = false;
    this.clearFighters();
  }

  spawn(kind, team, x, z, facing) {
    const f = new Fighter(this.lib, kind, team);
    f.group.position.set(x, heightAt(x, z), z);
    f.group.rotation.y = facing;
    this.scene.add(f.group);
    this.fighters.push(f);
    f.onFinished = () => this.finished(f);
    // a stand-in for the battle rules' fighter, so the battle's effects can be borrowed
    f.unit = { id: this.nextId++, kind, team, x, z, stats: STATS[kind] || {} };
    this.fx.fighters.set(f.unit.id, f);
    return f;
  }

  later(fn, ms) { this.timers.push(setTimeout(() => { if (this.active) fn(); }, ms)); }

  doMove(move) {
    this.move = move;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.fighters.forEach((f, i) => {
      f.attackCount = 0;
      if (f.ice) this.fx.melt(f);
      if (move === 'attack' || move === 'special') this.later(() => this.attack(f), (i % 2) * 450 + Math.floor(i / 2) * 120);
      else this.startMove(f, move);
    });
  }

  startMove(f, move) {
    const k = f.info;
    switch (move) {
      case 'idle': f.play(k.idle); break;
      case 'walk': f.play(k.walk); break;
      case 'run': f.play(k.run, { speed: k.runSpeed || 1 }); break;
      case 'hit': f.play(k.hit, { once: true, restart: true, fade: 0.1 }); break;
      case 'die': f.play(k.die, { once: true, restart: true, fade: 0.15 }); break;
      case 'cheer': f.play(k.cheer); break;
    }
  }

  attack(f) {
    const k = f.info;
    const s = f.unit.stats;
    const special = this.move === 'special' && k.special;
    let name;
    if (special) name = k.special;
    else {
      name = k.attacks[f.attackCount % k.attacks.length];
      f.attackCount++;
    }
    f.play(name, { once: true, restart: true, fade: 0.12 });
    if (special) { this.later(() => this.power(f), 350); return; }
    const delay = Math.round((s.hitAt || 0.45) * Math.min(1.4, s.attackTime || 1) * 1000);
    if (s.shot) this.later(() => this.shoot(f, f.foe, s.shot, s.splash || 0), delay);
    else if (s.breath) this.later(() => this.fx.handle({ type: 'breath', unit: f.unit, reach: (s.reach || 6) + 1 }, 0), delay);
    else {
      this.later(() => {
        if (f.ice) return;   // frozen fighters can't hit
        if (this.sound) this.sound.play(SWING_SOUND[f.kind] || 'thud', f.group.position, 0.5);
        this.fx.sparks.burst(this.fx.chest(f.foe, 0), '#ffe9a8', 0.9 * this.fx.bulk(f.foe));
        if (s.freeze) this.freeze(f.foe);
      }, delay);
    }
  }

  /** What the Power! button shows: summoning, a ring of fire, a bomb. */
  power(f) {
    const s = f.unit.stats;
    if (s.summon) {
      if (this.sound) this.sound.play('chime', f.group.position);
      this.fx.sparks.burst(this.fx.chest(f, 0), '#ffe27a', 2.4 * this.fx.bulk(f), 0.7);
      for (const side of [-1, 1]) {
        const p = f.group.position.clone().add(new THREE.Vector3(0, 0.8, side * 1.6));
        this.fx.sparks.burst(p, '#ffe27a', 1.8, 0.6);
      }
    } else if (s.ring) {
      this.fx.handle({ type: 'ring', unit: f.unit, radius: Math.min(3.5, s.ring.radius) }, 0);
    } else if (s.bomb) {
      this.shoot(f, f.foe, 'bomb', s.bomb.splash);
    } else if (f.kind === 'monkey') {
      if (this.sound) this.sound.play('oohooh', f.group.position);
    } else if (f.kind === 'dragon') {
      this.fx.handle({ type: 'breath', unit: f.unit, reach: 8 }, 0);
    }
  }

  freeze(f) {
    if (f.ice) return;
    if (this.sound) this.sound.play('freeze', f.group.position);
    this.fx.freezeFighter(f);
    this.later(() => this.fx.melt(f), 1600);
  }

  /** A shot that flies from one fighter to the other. */
  shoot(from, to, type, splash) {
    const toX = to.group.position.x + (Math.random() - 0.5) * 0.3;
    const toZ = to.group.position.z + (Math.random() - 0.5) * 0.3;
    const dist = Math.hypot(toX - from.group.position.x, toZ - from.group.position.z);
    const a = { type, shooter: from.unit, target: to.unit, toX, toZ, splash, t: 0,
      duration: type === 'lightning' ? 0.15 : 0.15 + dist / SHOT_SPEED[type] };
    this.fx.launch(a);
    this.flying.push(a);
  }

  landed(a) {
    const drawn = this.fx.shotOf.get(a);
    this.fx.shotOf.delete(a);
    if (a.type === 'arrow') { if (drawn) this.fx.arrows.finish(drawn, true); }
    else if (drawn) this.fx.shots.finish(drawn);
    const to = this.fx.fighters.get(a.target.id);
    if (a.splash || a.type === 'lightning') this.fx.explode({ x: a.toX, z: a.toZ, radius: a.splash || 1.2, how: a.type });
    else if (to) {
      this.fx.sparks.burst(this.fx.chest(to, 0), '#ffe9a8', 0.8 * this.fx.bulk(to));
      if (this.sound) this.sound.play('thud', to.group.position, 0.4);
    }
  }

  finished(f) {
    if (this.move === 'attack' || this.move === 'special') {
      f.play(f.info.idle, { fade: 0.15 });
      this.later(() => { if (this.move === 'attack' || this.move === 'special') this.attack(f); }, 300 + Math.random() * 500);
    } else if (this.move === 'hit') {
      f.play(f.info.idle, { fade: 0.3 });
    }
  }

  update(dt) {
    if (!this.active) return;
    for (const f of this.fighters) if (!f.ice) f.update(dt);
    for (let i = this.flying.length - 1; i >= 0; i--) {
      const a = this.flying[i];
      a.t += dt / a.duration;
      if (a.t >= 1) { this.flying.splice(i, 1); this.landed(a); }
    }
    const fx = this.fx;
    for (const e of [fx.arrows, fx.shots, fx.sparks, fx.flames, fx.bolts, fx.groundRings, fx.dust]) e.update(dt);
    const w = window.innerWidth, h = window.innerHeight;
    const head = new THREE.Vector3();
    for (const f of this.fighters) {
      head.copy(f.group.position); head.y += f.top + 0.35;
      head.project(this.camera);
      const vis = head.z < 1;
      f.label.style.display = vis ? '' : 'none';
      if (vis) f.label.style.transform = `translate(${(head.x * 0.5 + 0.5) * w}px, ${(-head.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
  }
}
