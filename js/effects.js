// Things that fly and flash: arrows, hit sparks, and health bars over the fighters' heads.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=9';

const UP = new THREE.Vector3(0, 1, 0);
const GRAVITY = 14;

/**
 * Arrows. Each one flies on an arc from start to end. If the battle rules say it missed,
 * it keeps going until it sticks in the ground; if it hit, it vanishes with a spark.
 */
export class Arrows {
  constructor(scene, template) {
    this.scene = scene;
    this.template = template;
    this.list = [];
    this.pool = [];
  }

  /** progress: optional function returning 0..1 (the battle rules' own clock for this arrow). */
  launch(start, end, duration, progress = null) {
    const mesh = this.pool.pop() || this.template.clone();
    mesh.visible = true;
    this.scene.add(mesh);
    const dist = start.distanceTo(end);
    const a = {
      mesh, start: start.clone(), end: end.clone(), duration, progress, t: 0,
      lift: Math.min(5, dist * 0.12), mode: 'fly', vel: new THREE.Vector3(), life: 0,
    };
    this.place(a, 0);
    this.list.push(a);
    return a;
  }

  /** The rules have decided: hit (vanish) or miss (fall to the ground). */
  finish(a, hit) {
    if (a.mode !== 'fly') return;
    if (hit) { this.remove(a); return; }
    a.mode = 'fall';
    const p0 = this.pointAt(a, 0.98, new THREE.Vector3());
    const p1 = this.pointAt(a, 1, new THREE.Vector3());
    a.vel.subVectors(p1, p0).divideScalar(0.02 * a.duration);
  }

  pointAt(a, t, out) {
    return out.lerpVectors(a.start, a.end, t).addScaledVector(UP, 4 * a.lift * t * (1 - t));
  }

  place(a, t) {
    const p = this.pointAt(a, t, new THREE.Vector3());
    const q = this.pointAt(a, Math.min(1, t + 0.02), new THREE.Vector3());
    a.mesh.position.copy(p);
    const dir = q.sub(p);
    if (t >= 0.98) dir.copy(a.vel.lengthSq() ? a.vel : dir);
    if (dir.lengthSq() > 1e-8) a.mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  }

  remove(a) {
    a.mesh.visible = false;
    this.scene.remove(a.mesh);
    this.pool.push(a.mesh);
    const i = this.list.indexOf(a);
    if (i >= 0) this.list.splice(i, 1);
  }

  clear() {
    for (const a of [...this.list]) this.remove(a);
  }

  update(dt) {
    for (const a of [...this.list]) {
      if (a.mode === 'fly') {
        a.t = a.progress ? a.progress() : Math.min(1, a.t + dt / a.duration);
        this.place(a, Math.min(a.t, 1));
        if (!a.progress && a.t >= 1) this.finish(a, false);
      } else if (a.mode === 'fall') {
        a.vel.y -= GRAVITY * dt;
        a.mesh.position.addScaledVector(a.vel, dt);
        if (a.vel.lengthSq() > 1e-6) a.mesh.quaternion.setFromUnitVectors(UP, a.vel.clone().normalize());
        const g = heightAt(a.mesh.position.x, a.mesh.position.z);
        if (a.mesh.position.y <= g + 0.15) {
          a.mesh.position.y = g + 0.15;
          a.mode = 'stuck';
          a.life = 0;
        }
      } else {
        a.life += dt;
        if (a.life > 2.5) this.remove(a);
      }
    }
  }
}

function sparkTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Quick flashes where blows land. Not gory: a puff of light, nothing more. */
export class Sparks {
  constructor(scene, size = 96) {
    this.items = [];
    const tex = sparkTexture();
    for (let i = 0; i < size; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      s.visible = false;
      s.renderOrder = 3;
      scene.add(s);
      this.items.push({ s, life: 0, max: 1, grow: 1 });
    }
    this.next = 0;
  }

  burst(pos, color = '#ffe9a8', size = 0.9, time = 0.3) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.s.position.copy(pos);
    it.s.material.color.set(color);
    it.s.visible = true;
    it.life = 0;
    it.max = time;
    it.grow = size;
  }

  clear() { for (const it of this.items) it.s.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.s.visible) continue;
      it.life += dt;
      const k = it.life / it.max;
      if (k >= 1) { it.s.visible = false; continue; }
      it.s.scale.setScalar(it.grow * (0.3 + k));
      it.s.material.opacity = 1 - k;
    }
  }
}

/** Team rings under every fighter in a big army, all drawn together in one go. */
export class RingField {
  constructor(scene, max = 220) {
    const geo = new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.mesh.count = 0;
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.max = max;
    this.m = new THREE.Matrix4();
    scene.add(this.mesh);
  }

  /** list: [{ x, y, z, color: THREE.Color, size (optional), gold (optional) }] */
  set(list) {
    const n = Math.min(list.length, this.max);
    for (let i = 0; i < n; i++) {
      const r = list[i];
      const k = r.size || 1;
      this.m.makeScale(k, 1, k).setPosition(r.x, r.y + 0.04, r.z);
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, r.color);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }

  hide() { this.mesh.count = 0; }
}

/** Health bars for every fighter, drawn all together in one go. */
export class HealthBars {
  constructor(scene, max = 220) {
    const base = new THREE.PlaneGeometry(1.1, 0.14);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.uv = base.attributes.uv;
    this.pos = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.fill = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    this.color = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    for (const a of [this.pos, this.fill, this.color]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPos', this.pos);
    geo.setAttribute('aFill', this.fill);
    geo.setAttribute('aColor', this.color);
    geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      vertexShader: `
        attribute vec3 aPos; attribute float aFill; attribute vec3 aColor;
        varying vec2 vUv; varying float vFill; varying vec3 vColor;
        void main() {
          vUv = uv; vFill = aFill; vColor = aColor;
          vec4 mv = viewMatrix * vec4(aPos, 1.0);
          mv.xy += position.xy * (aFill < 0.0 ? 0.0 : 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying vec2 vUv; varying float vFill; varying vec3 vColor;
        void main() {
          vec2 e = min(vUv, 1.0 - vUv);
          if (e.x < 0.015 || e.y < 0.14) { gl_FragColor = vec4(0.04, 0.03, 0.02, 0.85); return; }
          gl_FragColor = vUv.x < vFill ? vec4(vColor, 1.0) : vec4(0.18, 0.14, 0.12, 0.8);
        }`,
      transparent: true,
      depthWrite: false,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.max = max;
    scene.add(this.mesh);
  }

  /** list: [{ x, y, z, fill (0..1, or -1 to hide), color: THREE.Color }] */
  set(list) {
    const n = Math.min(list.length, this.max);
    for (let i = 0; i < n; i++) {
      const b = list[i];
      this.pos.setXYZ(i, b.x, b.y, b.z);
      this.fill.setX(i, b.fill);
      this.color.setXYZ(i, b.color.r, b.color.g, b.color.b);
    }
    this.mesh.geometry.instanceCount = n;
    this.pos.needsUpdate = this.fill.needsUpdate = this.color.needsUpdate = true;
  }

  hide() { this.mesh.geometry.instanceCount = 0; }
}

/** Little clouds of dust when fighters fall, jump back or get up. */
export class Dust {
  constructor(scene, size = 64) {
    this.items = [];
    const tex = sparkTexture();
    for (let i = 0; i < size; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: '#c2ad86', transparent: true, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      this.items.push({ s, life: 0, max: 1, size: 1, rise: 0 });
    }
    this.next = 0;
  }

  puff(x, y, z, size = 1.6, time = 0.8, count = 3, color = '#c2ad86') {
    for (let k = 0; k < count; k++) {
      const it = this.items[this.next];
      this.next = (this.next + 1) % this.items.length;
      it.s.material.color.set(color);
      it.s.position.set(x + (Math.random() - 0.5) * size * 0.6, y + 0.25, z + (Math.random() - 0.5) * size * 0.6);
      it.s.visible = true;
      it.life = 0;
      it.max = time * (0.8 + Math.random() * 0.4);
      it.size = size * (0.7 + Math.random() * 0.5);
      it.rise = 0.4 + Math.random() * 0.4;
    }
  }

  clear() { for (const it of this.items) it.s.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.s.visible) continue;
      it.life += dt;
      const k = it.life / it.max;
      if (k >= 1) { it.s.visible = false; continue; }
      it.s.scale.setScalar(it.size * (0.5 + k));
      it.s.position.y += it.rise * dt;
      it.s.material.opacity = 0.55 * (1 - k);
    }
  }
}

/** Confetti in the winning team's colours, raining down over the winners. */
export class Confetti {
  constructor(scene, count = 360) {
    const geo = new THREE.PlaneGeometry(0.26, 0.16);
    const mat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.count = count;
    this.bits = [];
    this.active = false;
    this.m = new THREE.Matrix4();
    this.q = new THREE.Quaternion();
    this.e = new THREE.Euler();
    this.s = new THREE.Vector3(1, 1, 1);
    this.p = new THREE.Vector3();
  }

  /** colors: list of css colours; around: { x, z } the middle of the winners. */
  start(colors, around) {
    const cols = colors.map((c) => new THREE.Color(c));
    this.center = around;
    this.time = 0;
    this.bits = [];
    for (let i = 0; i < this.count; i++) {
      const b = { color: cols[i % cols.length] };
      this.spawn(b, true);
      this.mesh.setColorAt(i, b.color);
      this.bits.push(b);
    }
    this.mesh.instanceColor.needsUpdate = true;
    this.mesh.count = this.count;
    this.active = true;
  }

  spawn(b, first) {
    const r = Math.sqrt(Math.random()) * 20, a = Math.random() * Math.PI * 2;
    b.x = this.center.x + Math.cos(a) * r;
    b.z = this.center.z + Math.sin(a) * r;
    b.y = first ? 6 + Math.random() * 20 : 18 + Math.random() * 6;
    b.fall = 2 + Math.random() * 1.6;
    b.sway = Math.random() * 6.28;
    b.spin = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
    b.rot = new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  }

  stop() { this.active = false; this.mesh.count = 0; }

  update(dt) {
    if (!this.active) return;
    this.time += dt;
    for (let i = 0; i < this.bits.length; i++) {
      const b = this.bits[i];
      b.y -= b.fall * dt;
      b.sway += dt * 2.5;
      b.rot.addScaledVector(b.spin, dt);
      const ground = heightAt(b.x, b.z) + 0.05;
      if (b.y < ground) {
        if (this.time < 7) this.spawn(b, false);
        else { b.y = ground; b.spin.set(0, 0, 0); b.rot.x = Math.PI / 2; }
      }
      this.p.set(b.x + Math.sin(b.sway) * 0.4, b.y, b.z + Math.cos(b.sway * 0.7) * 0.3);
      this.q.setFromEuler(this.e.set(b.rot.x, b.rot.y, b.rot.z));
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ---- milestone 6: what the new mobs' powers look like ---------------------------------------

function glowSprite(tex, color, size) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: tex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  }));
  s.scale.setScalar(size);
  s.renderOrder = 3;
  return s;
}

/**
 * Everything that flies that isn't an arrow: bullets, cannon shells, fireballs and bombs.
 * Like arrows, each follows an arc from start to end on the battle rules' own clock.
 */
export class Shots {
  constructor(scene, flames) {
    this.scene = scene;
    this.flames = flames;
    this.list = [];
    this.pools = {};
    this.tex = sparkTexture();
  }

  make(type) {
    const g = new THREE.Group();
    if (type === 'bullet') {
      // a short bright streak
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.9, 5).rotateX(Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: '#fff1a8', toneMapped: false }));
      g.add(m, glowSprite(this.tex, '#ffd25a', 0.5));
    } else if (type === 'shell') {
      g.add(new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), new THREE.MeshStandardMaterial({ color: '#2a2a2e', roughness: 0.4, metalness: 0.6 })));
    } else if (type === 'bomb') {
      // a round cartoon bomb with a lit fuse
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), new THREE.MeshStandardMaterial({ color: '#1d1d22', roughness: 0.35, metalness: 0.3 }));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.12, 8), new THREE.MeshStandardMaterial({ color: '#8a8a90' }));
      cap.position.y = 0.32;
      const spark = glowSprite(this.tex, '#ffcf4a', 0.45);
      spark.position.y = 0.45;
      g.add(ball, cap, spark);
    } else if (type === 'fireball') {
      g.add(glowSprite(this.tex, '#ff7a1a', 1.5), glowSprite(this.tex, '#fff0a0', 0.7));
    } else if (type === 'coconut') {
      // a hairy brown coconut with three dark spots
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.24, 1), new THREE.MeshStandardMaterial({ color: '#6a4424', roughness: 1, flatShading: true })));
      const dot = new THREE.MeshBasicMaterial({ color: '#2a1a0c' });
      for (let i = 0; i < 3; i++) {
        const d = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 4), dot);
        d.position.set(Math.cos(i * 2.1) * 0.08, 0.21, Math.sin(i * 2.1) * 0.08);
        g.add(d);
      }
    } else if (type === 'lavarock') {
      // a lumpy rock, glowing hot, from the volcano
      g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(0.75, 0), new THREE.MeshStandardMaterial({
        color: '#3a2520', emissive: '#ff5a10', emissiveIntensity: 0.9, roughness: 0.9, flatShading: true })));
      g.add(glowSprite(this.tex, '#ff6a1a', 3.2), glowSprite(this.tex, '#ffd070', 1.4));
    }
    return g;
  }

  launch(type, start, end, duration, progress) {
    const pool = this.pools[type] || (this.pools[type] = []);
    const mesh = pool.pop() || this.make(type);
    mesh.visible = true;
    this.scene.add(mesh);
    const dist = start.distanceTo(end);
    const lift = type === 'bullet' ? 0 : type === 'bomb' ? 1.5 + dist * 0.28 : type === 'shell' ? dist * 0.1
      : type === 'coconut' ? 0.5 + dist * 0.12 : type === 'lavarock' ? 14 + dist * 0.12 : dist * 0.05;
    const s = { type, mesh, start: start.clone(), end: end.clone(), duration, progress, t: 0, lift, trail: 0 };
    this.place(s, 0);
    this.list.push(s);
    return s;
  }

  place(s, t) {
    const p = s.mesh.position.lerpVectors(s.start, s.end, t);
    p.y += 4 * s.lift * t * (1 - t);
    if (s.type === 'bullet') s.mesh.lookAt(s.end);
    if (s.type === 'bomb') s.mesh.rotation.z = -t * 8;
    if (s.type === 'coconut') { s.mesh.rotation.x = t * 14; s.mesh.rotation.z = t * 9; }
    if (s.type === 'lavarock') { s.mesh.rotation.x = t * 6; s.mesh.rotation.y = t * 4; }
  }

  finish(s) {
    s.mesh.visible = false;
    this.scene.remove(s.mesh);
    this.pools[s.type].push(s.mesh);
    const i = this.list.indexOf(s);
    if (i >= 0) this.list.splice(i, 1);
  }

  clear() { for (const s of [...this.list]) this.finish(s); }

  update(dt) {
    for (const s of [...this.list]) {
      s.t = s.progress ? s.progress() : s.t + dt / s.duration;
      this.place(s, Math.min(1, s.t));
      // fireballs leave a little trail of flame
      if (s.type === 'fireball' && this.flames && (s.trail -= dt) <= 0) {
        s.trail = 0.04;
        this.flames.emit(s.mesh.position, new THREE.Vector3(0, 0.6, 0), 0.35, 0.8);
      }
      // and rocks from the volcano a smoky, fiery tail
      if (s.type === 'lavarock' && this.flames && (s.trail -= dt) <= 0) {
        s.trail = 0.07;
        this.flames.emit(s.mesh.position, new THREE.Vector3(0, 1, 0), 0.6, 2.4);
      }
      if (!s.progress && s.t >= 1) this.finish(s);
    }
  }
}

/** Flame puffs: dragon breath, fireball trails and the phoenix's ring of fire. */
export class Flames {
  constructor(scene, size = 160) {
    this.items = [];
    const tex = sparkTexture();
    for (let i = 0; i < size; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      }));
      s.visible = false;
      s.renderOrder = 3;
      scene.add(s);
      this.items.push({ s, vel: new THREE.Vector3(), life: 0, max: 1, size: 1 });
    }
    this.next = 0;
    this.hot = new THREE.Color('#fff2a0');
    this.cool = new THREE.Color('#ff4a12');
  }

  emit(pos, vel, time = 0.5, size = 1) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.s.position.copy(pos);
    it.vel.copy(vel);
    it.life = 0;
    it.max = time;
    it.size = size;
    it.s.visible = true;
  }

  /** A cone of fire from `from` along `dir` (unit vector), reaching `reach`. */
  breath(from, dir, reach, count = 22) {
    for (let i = 0; i < count; i++) {
      const v = dir.clone().multiplyScalar(reach * (1.4 + Math.random() * 0.8));
      v.x += (Math.random() - 0.5) * reach * 0.7;
      v.z += (Math.random() - 0.5) * reach * 0.7;
      v.y += (Math.random() - 0.2) * reach * 0.3;
      const p = from.clone().addScaledVector(v, -Math.random() * 0.12);
      this.emit(p, v, 0.45 + Math.random() * 0.2, 1 + Math.random() * 0.8);
    }
  }

  clear() { for (const it of this.items) it.s.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.s.visible) continue;
      it.life += dt;
      const k = it.life / it.max;
      if (k >= 1) { it.s.visible = false; continue; }
      it.s.position.addScaledVector(it.vel, dt);
      it.vel.multiplyScalar(Math.max(0, 1 - dt * 2.2));
      it.vel.y += dt * 2;
      it.s.scale.setScalar(it.size * (0.5 + k * 1.3));
      it.s.material.color.copy(this.hot).lerp(this.cool, Math.min(1, k * 1.4));
      it.s.material.opacity = 1 - k * k;
    }
  }
}

/** Expanding rings on the ground: the phoenix's ring of fire and the shock of an explosion. */
export class GroundRings {
  constructor(scene, size = 12) {
    this.items = [];
    const geo = new THREE.RingGeometry(0.82, 1, 48).rotateX(-Math.PI / 2);
    for (let i = 0; i < size; i++) {
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide,
      }));
      m.visible = false;
      m.renderOrder = 2;
      scene.add(m);
      this.items.push({ m, life: 0, max: 1, radius: 1 });
    }
    this.next = 0;
  }

  start(x, y, z, radius, color, time = 0.6) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.m.position.set(x, y + 0.15, z);
    it.m.material.color.set(color);
    it.m.visible = true;
    it.life = 0;
    it.max = time;
    it.radius = radius;
  }

  clear() { for (const it of this.items) it.m.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.m.visible) continue;
      it.life += dt;
      const k = it.life / it.max;
      if (k >= 1) { it.m.visible = false; continue; }
      it.m.scale.setScalar(it.radius * (0.15 + 0.85 * Math.sqrt(k)));
      it.m.material.opacity = 1 - k;
    }
  }
}

/** A glowing ring that pulses on the ground where something is about to land (the volcano's rocks). */
export class Warnings {
  constructor(scene, size = 8) {
    this.items = [];
    const ring = new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2);
    const disc = new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < size; i++) {
      const mat = () => new THREE.MeshBasicMaterial({ color: '#ff5a1a', transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const g = new THREE.Group();
      const r = new THREE.Mesh(ring, mat()), d = new THREE.Mesh(disc, mat());
      g.add(r, d);
      g.visible = false;
      g.renderOrder = 2;
      scene.add(g);
      this.items.push({ g, r, d, life: 0, max: 1 });
    }
    this.next = 0;
  }

  start(x, y, z, radius, time) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    it.g.position.set(x, y + 0.2, z);
    it.g.scale.setScalar(radius);
    it.g.visible = true;
    it.life = 0;
    it.max = time;
  }

  clear() { for (const it of this.items) it.g.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.g.visible) continue;
      it.life += dt;
      const k = it.life / it.max;
      if (k >= 1) { it.g.visible = false; continue; }
      // pulses faster as the rock gets closer
      const pulse = 0.5 + 0.5 * Math.sin(it.life * (6 + k * 16));
      it.r.material.opacity = 0.5 + 0.5 * pulse;
      it.d.material.opacity = (0.12 + 0.2 * pulse) * (0.5 + k);
    }
  }
}

/** God's lightning: a jagged bolt from the sky down to the target, there for a moment. */
export class Bolts {
  constructor(scene, size = 8) {
    this.items = [];
    const seg = new THREE.CylinderGeometry(1, 1, 1, 5).translate(0, 0.5, 0);
    for (let i = 0; i < size; i++) {
      const g = new THREE.Group();
      const parts = [];
      for (let k = 0; k < 9; k++) {
        const inner = new THREE.Mesh(seg, new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, depthWrite: false }));
        const outer = new THREE.Mesh(seg, new THREE.MeshBasicMaterial({ color: '#ffe36a', toneMapped: false, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending }));
        g.add(inner, outer);
        parts.push([inner, outer]);
      }
      g.visible = false;
      g.renderOrder = 3;
      scene.add(g);
      this.items.push({ g, parts, life: 0, max: 0.3 });
    }
    this.next = 0;
    this.up = new THREE.Vector3(0, 1, 0);
  }

  strike(top, bottom, time = 0.3) {
    const it = this.items[this.next];
    this.next = (this.next + 1) % this.items.length;
    const n = it.parts.length;
    const pts = [];
    for (let k = 0; k <= n; k++) {
      const p = new THREE.Vector3().lerpVectors(top, bottom, k / n);
      if (k > 0 && k < n) { p.x += (Math.random() - 0.5) * 1.6; p.z += (Math.random() - 0.5) * 1.6; }
      pts.push(p);
    }
    for (let k = 0; k < n; k++) {
      const a = pts[k], b = pts[k + 1];
      const d = new THREE.Vector3().subVectors(b, a);
      const len = d.length();
      for (const [m, w] of [[it.parts[k][0], 0.07], [it.parts[k][1], 0.26]]) {
        m.position.copy(a);
        m.quaternion.setFromUnitVectors(this.up, d.clone().normalize());
        m.scale.set(w, len, w);
      }
    }
    it.g.visible = true;
    it.life = 0;
    it.max = time;
  }

  clear() { for (const it of this.items) it.g.visible = false; }

  update(dt) {
    for (const it of this.items) {
      if (!it.g.visible) continue;
      it.life += dt;
      if (it.life >= it.max) { it.g.visible = false; continue; }
      // a flicker
      const on = Math.sin(it.life * 90) > -0.4 ? 1 : 0.3;
      for (const [a, b] of it.parts) { a.material.opacity = on; b.material.opacity = 0.45 * on; }
    }
  }
}

/** A see-through block of ice around a fighter frozen by an ice giant. */
export function makeIceBlock(width, height) {
  const geo = new THREE.BoxGeometry(width, height, width, 1, 1, 1);
  geo.translate(0, height / 2, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: '#bfe6ff', transparent: true, opacity: 0.45, roughness: 0.1, metalness: 0.1,
    emissive: '#5aa8ff', emissiveIntensity: 0.25, depthWrite: false,
  });
  const box = new THREE.Mesh(geo, mat);
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#e8f7ff', transparent: true, opacity: 0.8 }));
  box.add(edges);
  box.renderOrder = 2;
  return box;
}
