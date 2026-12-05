// "Meet the fighters": one of each fighter on both teams, with buttons to try their moves.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=4';
import { Fighter, KIND_ORDER } from './fighters.js?v=4';
import { Arrows } from './effects.js?v=4';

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
    this.sound = null;   // set by the game
  }

  enter() {
    this.active = true;
    KIND_ORDER.forEach((kind, i) => {
      const z = (i - 1.5) * 3.2;
      const r = this.spawn(kind, 'red', -3.4, z, Math.PI / 2);
      const b = this.spawn(kind, 'blue', 3.4, z, -Math.PI / 2);
      r.foe = b; b.foe = r;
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
  }

  exit() {
    this.active = false;
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const f of this.fighters) { this.scene.remove(f.group); f.mixer.stopAllAction(); }
    this.fighters = [];
    this.arrows.clear();
    this.labelBox.innerHTML = '';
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
      if (move === 'attack') this.later(() => this.attack(f), (i % 2) * 450 + Math.floor(i / 2) * 120);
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
    const list = f.info.attacks;
    const name = list[f.attackCount % list.length];
    f.attackCount++;
    f.play(name, { once: true, restart: true, fade: 0.12 });
    if (f.info.ranged) this.later(() => this.shoot(f, f.foe), 420);
    else if (this.sound) this.later(() => this.sound.play(f.kind === 'zombie' ? 'chomp' : f.kind === 'human' ? 'clang' : 'thud', f.group.position, 0.5), 380);
  }

  finished(f) {
    if (this.move === 'attack') {
      f.play(f.info.idle, { fade: 0.15 });
      this.later(() => { if (this.move === 'attack') this.attack(f); }, 300 + Math.random() * 500);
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
      head.copy(f.group.position); head.y += 2.75;
      head.project(this.camera);
      const vis = head.z < 1;
      f.label.style.display = vis ? '' : 'none';
      if (vis) f.label.style.transform = `translate(${(head.x * 0.5 + 0.5) * w}px, ${(-head.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
    }
  }
}
