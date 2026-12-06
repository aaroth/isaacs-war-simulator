// The trees Isaac plants on the battlefield: a leafy tree with three branches for monkeys to sit on
// and coconuts under the leaves. Big hits shake them and knock them over; fire burns them.
// Either way they end in a cartoon poof and a stump.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { heightAt } from './battlefield.js?v=9';
import { TREE } from './sim.js?v=9';

// called when trees appear, move or go away, so the shadow picture can be redrawn
export const treeHooks = { changed: () => {} };

const sharedBy = {};        // the tree's shapes for each style: 'meadow' or 'snow'
let style = 'meadow';
let common = null;          // what every style shares: the material, the stump and the see-through look

/** Trees planted from now on look right for this battlefield (snow on the leaves in the mountains). */
export function setTreeStyle(look) { style = look === 'snow' ? 'snow' : 'meadow'; }

function paint(g, hex, snowAbove = null) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), white = new THREE.Color('#f2f6fa'), k = new THREE.Color();
  const pos = g.attributes.position, n = pos.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    // snow sits on the top of the leaves
    const snow = snowAbove ? Math.min(1, Math.max(0, (pos.getY(i) - snowAbove[0]) / snowAbove[1])) : 0;
    k.copy(c).lerp(white, snow * 0.95);
    arr.set([k.r, k.g, k.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  g.deleteAttribute('uv');
  return g;
}

/** A lumpy ball of leaves. */
function blob(r, sx, sy, sz, x, y, z, seed) {
  const g = new THREE.IcosahedronGeometry(r, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const k = 0.88 + 0.24 * Math.abs(Math.sin(i * 12.9898 + seed * 78.233));
    pos.setXYZ(i, pos.getX(i) * sx * k, pos.getY(i) * sy * k, pos.getZ(i) * sz * k);
  }
  return g.translate(x, y, z);
}

/** A branch from the trunk out to where a monkey sits. */
function branch(a) {
  const from = new THREE.Vector3(Math.sin(a) * 0.25, TREE.perchY - 0.45, Math.cos(a) * 0.25);
  const to = new THREE.Vector3(Math.sin(a) * (TREE.perchR + 0.45), TREE.perchY - 0.12, Math.cos(a) * (TREE.perchR + 0.45));
  const len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(0.11, 0.2, len, 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
  return g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
}

function makeShared() {
  const snowy = style === 'snow';
  // leaves: snow from a little above the middle of each lump
  const leaves = (r, sy, y) => (snowy ? [y + r * sy * 0.15, r * sy * 0.5] : null);
  const parts = [];
  parts.push(paint(new THREE.CylinderGeometry(0.36, 0.56, 5.6, 7).translate(0, 2.8, 0), '#6b4a2f'));
  for (let i = 0; i < TREE.perches; i++) {
    const a = (i * Math.PI * 2) / TREE.perches;
    parts.push(paint(branch(a), '#6b4a2f'));
    // a tuft of leaves at the end of each branch
    parts.push(paint(blob(0.42, 1, 0.8, 1, Math.sin(a) * (TREE.perchR + 0.55), TREE.perchY + 0.05, Math.cos(a) * (TREE.perchR + 0.55), i), '#4f9440', leaves(0.42, 0.8, TREE.perchY + 0.05)));
  }
  // the leaves: a big round top and two smaller lumps, kept above the branches so monkeys show
  parts.push(paint(blob(1, 2.5, 1.85, 2.5, 0, 6.3, 0, 1), '#3f7f36', leaves(1, 1.85, 6.3)));
  parts.push(paint(blob(1, 1.55, 1.35, 1.55, 0.95, 7.55, -0.55, 2), '#4a8f3d', leaves(1, 1.35, 7.55)));
  parts.push(paint(blob(1, 1.45, 1.2, 1.45, -0.9, 7.25, 0.85, 3), '#367030', leaves(1, 1.2, 7.25)));
  // coconuts hanging under the leaves
  for (let i = 0; i < 4; i++) {
    const a = (i + 0.5) * (Math.PI * 2) / 4 + 0.6;
    parts.push(paint(new THREE.IcosahedronGeometry(0.24, 1).translate(Math.sin(a) * 0.55, 4.65 - (i % 2) * 0.18, Math.cos(a) * 0.55), '#5a3a1e'));
  }
  const geo = mergeGeometries(parts);
  geo.computeVertexNormals();
  if (!common) {
    const stumpGeo = paint(new THREE.CylinderGeometry(0.42, 0.6, 0.55, 7).translate(0, 0.2, 0), '#6b4a2f');
    stumpGeo.computeVertexNormals();
    common = {
      mat: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 }),
      stumpGeo,
      ghost: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false }),
    };
  }
  return { geo, ...common };
}

function getShared() { return sharedBy[style] || (sharedBy[style] = makeShared()); }

/** One tree mesh (stands on its own origin, branches turned by `turn`). */
export function makeTreeMesh(turn = 0, material = null) {
  const s = getShared();
  const m = new THREE.Mesh(s.geo, material || s.mat);
  m.rotation.y = turn;
  m.castShadow = !material;
  m.receiveShadow = !material;
  return m;
}

/** A see-through tree that follows the pointer while Isaac is planting. */
export function makeGhostTree() {
  const s = getShared();
  const m = makeTreeMesh(0, s.ghost.clone());
  m.renderOrder = 2;
  return m;
}

/** All the trees on the field, drawn and animated. */
export class TreeView {
  /** fx: { flames, dust, sparks, sound } from the battle view, for fire and poofs (optional). */
  constructor(scene, fx = {}) {
    this.scene = scene;
    this.fx = fx;
    this.items = new Map();
  }

  add(id, x, z, turn) {
    const g = new THREE.Group();
    g.position.set(x, heightAt(x, z) - 0.1, z);
    const mesh = makeTreeMesh(turn);
    g.add(mesh);
    const stump = new THREE.Mesh(getShared().stumpGeo, getShared().mat);
    stump.castShadow = stump.receiveShadow = true;
    stump.visible = false;
    g.add(stump);
    this.scene.add(g);
    const it = { id, x, z, turn, g, mesh, stump, shake: 0, fall: null, burn: null, gone: false, t: 0 };
    this.items.set(id, it);
    treeHooks.changed();
    return it;
  }

  remove(id) {
    const it = this.items.get(id);
    if (!it) return;
    this.scene.remove(it.g);
    if (it.mesh.material !== getShared().mat) it.mesh.material.dispose();
    this.items.delete(id);
    treeHooks.changed();
  }

  clear() { for (const id of [...this.items.keys()]) this.remove(id); }

  set visible(v) { for (const it of this.items.values()) it.g.visible = v; }

  /** A big hit: the tree wobbles and drops some leaves. */
  hit(id, amount = 50) {
    const it = this.items.get(id);
    if (!it || it.fall || it.gone) return;
    it.shake = Math.min(0.7, 0.3 + amount / 200);
    const sp = this.fx.sparks;
    if (sp) sp.burst(new THREE.Vector3(it.x, it.g.position.y + 5.2, it.z), '#7fc95a', 1.6, 0.4);
  }

  /** Knocked over: it falls away from the blow (dir is the way it falls). */
  fall(id, dir) {
    const it = this.items.get(id);
    if (!it || it.gone) return;
    it.fall = { t: 0, dir, landed: false };
    it.shake = 0;
  }

  /** Fire: the tree burns, goes black, then poofs. */
  burn(id) {
    const it = this.items.get(id);
    if (!it || it.gone || it.burn) return;
    it.mesh.material = getShared().mat.clone();
    it.burn = { t: 0, emit: 0 };
  }

  /** The end of a burning tree. */
  gone(id) {
    const it = this.items.get(id);
    if (!it || it.gone) return;
    this.poof(it, true);
  }

  poof(it, burnt) {
    it.gone = true;
    it.mesh.visible = false;
    it.stump.visible = true;
    if (burnt) it.stump.material = this.charred || (this.charred = new THREE.MeshStandardMaterial({ color: '#2e2925', roughness: 1, flatShading: true }));
    const { dust, sparks, sound } = this.fx;
    const y = it.g.position.y;
    if (it.fall) {
      // along where the trunk lay
      const fx = Math.sin(it.fall.dir), fz = Math.cos(it.fall.dir);
      for (let k = 1; k <= 7; k += 2) {
        if (dust) dust.puff(it.x + fx * k, heightAt(it.x + fx * k, it.z + fz * k), it.z + fz * k, 2.6, 0.9, 2, '#bfae8e');
        if (sparks) sparks.burst(new THREE.Vector3(it.x + fx * k, y + 0.8, it.z + fz * k), '#8fd36a', 1.4, 0.4);
      }
    } else {
      if (dust) {
        dust.puff(it.x, y + 1.5, it.z, 3.2, 1.2, 4, burnt ? '#55504a' : '#bfae8e');
        dust.puff(it.x, y + 4.5, it.z, 3.6, 1.3, 4, burnt ? '#6a645c' : '#bfae8e');
      }
      if (sparks) sparks.burst(new THREE.Vector3(it.x, y + 4, it.z), burnt ? '#ffb04a' : '#8fd36a', 3, 0.5);
    }
    if (sound) sound.play('poof', { x: it.x, y: 1, z: it.z }, 1.2);
    treeHooks.changed();
  }

  update(dt) {
    for (const it of this.items.values()) {
      if (it.gone) continue;
      it.t += dt;
      if (it.shake > 0) {
        it.shake = Math.max(0, it.shake - dt);
        it.mesh.rotation.x = Math.sin(it.t * 38) * 0.06 * it.shake;
        it.mesh.rotation.z = Math.cos(it.t * 31) * 0.05 * it.shake;
        if (it.shake === 0) it.mesh.rotation.x = it.mesh.rotation.z = 0;
      }
      if (it.fall) {
        const f = it.fall;
        f.t += dt;
        const k = Math.min(1, f.t / 0.95);
        const angle = (Math.PI / 2 - 0.12) * k * k;
        const axis = new THREE.Vector3(Math.cos(f.dir), 0, -Math.sin(f.dir));
        it.g.quaternion.setFromAxisAngle(axis, angle);
        if (k >= 1 && !f.landed) {
          f.landed = true;
          const { dust, sound } = this.fx;
          const fx = Math.sin(f.dir), fz = Math.cos(f.dir);
          if (dust) for (let d = 2; d <= 7; d += 2.5) dust.puff(it.x + fx * d, heightAt(it.x + fx * d, it.z + fz * d), it.z + fz * d, 2.2, 0.8, 2);
          if (sound) sound.play('thud', { x: it.x, y: 1, z: it.z }, 1.4);
        }
        if (f.t > 2.1) { it.g.quaternion.identity(); this.poof(it, false); }
        treeHooks.changed();
      }
      if (it.burn) {
        const b = it.burn;
        b.t += dt;
        const k = Math.min(1, b.t / TREE.burnTime);
        // the leaves scorch orange, then go black
        const c = it.mesh.material.color;
        if (k < 0.35) c.setRGB(1, 1 - 1.3 * k, 1 - 1.9 * k);
        else { const q = (k - 0.35) / 0.65; c.setRGB(1 - 0.8 * q, 0.545 - 0.37 * q, 0.335 - 0.17 * q); }
        const fl = this.fx.flames;
        if (fl && (b.emit -= dt) <= 0) {
          b.emit = 0.05;
          const y = it.g.position.y;
          // flames all over the outside of the leaves (inside them they'd be hidden), and up the trunk
          for (let n = 0; n < 3; n++) {
            const a = Math.random() * Math.PI * 2, up = Math.random() * 1.4 - 0.3;
            const flat = Math.sqrt(Math.max(0, 1 - up * up * 0.5));
            const p = new THREE.Vector3(it.x + Math.sin(a) * 2.7 * flat, y + 6.3 + up * 2.1, it.z + Math.cos(a) * 2.7 * flat);
            fl.emit(p, new THREE.Vector3(Math.sin(a) * 0.5, 1.8 + Math.random(), Math.cos(a) * 0.5), 0.55, 1.8 + Math.random() * 1.2);
          }
          if (Math.random() < 0.5) {
            const a = Math.random() * Math.PI * 2;
            fl.emit(new THREE.Vector3(it.x + Math.sin(a) * 0.6, y + 1 + Math.random() * 3.5, it.z + Math.cos(a) * 0.6),
              new THREE.Vector3(0, 1.5, 0), 0.45, 1.1);
          }
        }
      }
    }
  }
}

