// Things that fly and flash: arrows, hit sparks, and health bars over the fighters' heads.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=2';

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
