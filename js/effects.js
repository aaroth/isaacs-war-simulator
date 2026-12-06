// Things that fly and flash: arrows, hit sparks, and health bars over the fighters' heads.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=5';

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
  constructor(scene, size = 48) {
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

  /** list: [{ x, y, z, color: THREE.Color }] */
  set(list) {
    const n = Math.min(list.length, this.max);
    for (let i = 0; i < n; i++) {
      const r = list[i];
      this.m.makeTranslation(r.x, r.y + 0.04, r.z);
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
  constructor(scene, size = 32) {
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

  puff(x, y, z, size = 1.6, time = 0.8, count = 3) {
    for (let k = 0; k < count; k++) {
      const it = this.items[this.next];
      this.next = (this.next + 1) % this.items.length;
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
