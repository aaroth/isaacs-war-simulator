// "Meet the fighters": one tier of Isaac's tier list at a time, each kind on both teams,
// with buttons to try their moves.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=5';
import { Fighter, KINDS, TIERS } from './fighters.js?v=5';
import { Arrows } from './effects.js?v=5';

export class Meet {
  constructor(scene, camera, lib, labelBox) {
    this.scene = scene;
    this.camera = camera;
    this.lib = lib;
    this.labelBox = labelBox;
    this.fighters = [];
    this.arrows = new Arrows(scene, lib.arrow);
    this.move = 'idle';
    this.timers = [];
    this.active = false;
    this.tier = 0;
    this.sound = null;   // set by the game
  }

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
    const kinds = TIERS[tier].kinds;
    // each kind gets its own little duel, red facing blue; the duels stand side by side
    const gaps = kinds.map((k) => Math.max(2.2, this.room(k) * 1.15 + 0.9));
    const widths = gaps.map((g, i) => g * 2 + this.room(kinds[i]) * 2);
    const total = widths.reduce((a, b) => a + b, 0) + (kinds.length - 1) * 1.5;
    let x = -total / 2;
    kinds.forEach((kind, i) => {
      const cx = x + widths[i] / 2;
      const r = this.spawn(kind, 'red', cx - gaps[i], 0, Math.PI / 2);
      const b = this.spawn(kind, 'blue', cx + gaps[i], 0, -Math.PI / 2);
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
    this.arrows.clear();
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
    return f;
  }

  later(fn, ms) { this.timers.push(setTimeout(() => { if (this.active) fn(); }, ms)); }

  doMove(move) {
    this.move = move;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    this.fighters.forEach((f, i) => {
      f.attackCount = 0;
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
    let name;
    if (this.move === 'special' && k.special) name = k.special;
    else {
      name = k.attacks[f.attackCount % k.attacks.length];
      f.attackCount++;
    }
    f.play(name, { once: true, restart: true, fade: 0.12 });
    if (f.kind === 'skeleton' && name === k.attacks[0]) this.later(() => this.shoot(f, f.foe), 420);
    else if (this.sound) {
      const snd = { zombie: 'chomp', dog: 'chomp', dinosaur: 'chomp', human: 'clang', king: 'clang', gunman: 'pop', tank: 'thud' }[f.kind] || 'thud';
      this.later(() => this.sound.play(snd, f.group.position, 0.5), 380);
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

  shoot(from, to) {
    if (this.sound) this.sound.play('twang', from.group.position, 0.6);
    const start = from.handPosition(new THREE.Vector3());
    start.y = Math.max(start.y, from.group.position.y + 1.2);
    const end = to.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.1, (Math.random() - 0.5) * 0.4));
    this.arrows.launch(start, end, 0.25 + start.distanceTo(end) / 28);
  }

  update(dt) {
    if (!this.active) return;
    for (const f of this.fighters) f.update(dt);
    this.arrows.update(dt);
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
