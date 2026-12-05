// Team setup: pick a fighter and a group size, then click on the field.
// The left half is the red team's side, the right half the blue team's.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=4';
import { Fighter, KINDS, KIND_ORDER, TEAMS } from './fighters.js?v=4';
import { MAX_PER_TEAM } from './sim.js?v=4';
import { RingField } from './effects.js?v=4';

export const AREA = { minX: 2.5, maxX: 58, halfZ: 36 };   // each side: x from 2.5 to 58 (mirrored), z within ±36
const SPACING = 1.6;
const MIN_GAP = 1.15;

/** Positions for a group of n fighters around (cx, cz): rows of up to five, further rows behind. */
export function formation(n, cx, cz, team) {
  const back = team === 'red' ? -1 : 1;
  const perRow = Math.min(n, 5);
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = Math.floor(i / perRow);
    const inRow = Math.min(perRow, n - col * perRow);
    const r = i % perRow;
    out.push({ x: cx + back * col * SPACING, z: cz + (r - (inRow - 1) / 2) * SPACING });
  }
  return out;
}

const sideOf = (x) => (x < 0 ? 'red' : 'blue');
const inSide = (p, team) => {
  const ax = team === 'red' ? -p.x : p.x;
  return ax >= AREA.minX && ax <= AREA.maxX && Math.abs(p.z) <= AREA.halfZ;
};

function groundPatch(team) {
  const w = AREA.maxX - AREA.minX, d = AREA.halfZ * 2;
  const geo = new THREE.PlaneGeometry(w, d, 48, 48).rotateX(-Math.PI / 2);
  const cx = (team === 'red' ? -1 : 1) * (AREA.minX + w / 2);
  geo.translate(cx, 0, 0);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)) + 0.06);
  const mat = new THREE.MeshBasicMaterial({
    color: TEAMS[team].ring, transparent: true, opacity: 0.09, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;
  // a bright edge around the side
  const edge = [];
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = -AREA.halfZ, z1 = AREA.halfZ;
  const pts = [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / 2);
    for (let s = 0; s < steps; s++) {
      const x = ax + (bx - ax) * s / steps, z = az + (bz - az) * s / steps;
      edge.push(new THREE.Vector3(x, heightAt(x, z) + 0.08, z));
    }
  }
  edge.push(edge[0].clone());
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(edge),
    new THREE.LineBasicMaterial({ color: TEAMS[team].ring, transparent: true, opacity: 0.6 }));
  const g = new THREE.Group();
  g.add(mesh, line);
  return g;
}

export class Setup {
  constructor({ scene, camera, canvas, lib, controls, tip, onChange }) {
    this.scene = scene;
    this.camera = camera;
    this.canvas = canvas;
    this.lib = lib;
    this.controls = controls;
    this.tip = tip;
    this.onChange = onChange || (() => {});
    this.groups = [];
    this.kind = 'human';
    this.count = 5;
    this.eraser = false;
    this.active = false;
    this.nextId = 1;
    this.sound = null;   // set by the game

    this.marks = new THREE.Group();
    this.marks.add(groundPatch('red'), groundPatch('blue'));
    this.marks.visible = false;
    scene.add(this.marks);
    this.rings = new RingField(scene, MAX_PER_TEAM * 2 + 10);
    this.ringColors = { red: new THREE.Color(TEAMS.red.ring), blue: new THREE.Color(TEAMS.blue.ring) };

    // the preview: rings showing where the group would stand
    const ring = new THREE.RingGeometry(0.5, 0.7, 28).rotateX(-Math.PI / 2);
    this.ghostMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, depthWrite: false });
    this.ghost = new THREE.InstancedMesh(ring, this.ghostMat, 10);
    this.ghost.count = 0;
    this.ghost.renderOrder = 2;
    this.ghost.frustumCulled = false;
    scene.add(this.ghost);

    this.ray = new THREE.Raycaster();
    this.down = null;
    canvas.addEventListener('pointerdown', (e) => this.pointerDown(e));
    canvas.addEventListener('pointermove', (e) => this.pointerMove(e));
    canvas.addEventListener('pointerup', (e) => this.pointerUp(e));
    canvas.addEventListener('pointerleave', () => this.hidePreview());
  }

  enter() {
    this.active = true;
    this.marks.visible = true;
    for (const g of this.groups) for (const f of g.fighters) f.group.visible = true;
    this.refreshRings();
    this.onChange();
  }

  exit() {
    this.active = false;
    this.marks.visible = false;
    this.hidePreview();
    for (const g of this.groups) for (const f of g.fighters) f.group.visible = false;
    this.rings.hide();
  }

  refreshRings() {
    const list = [];
    for (const g of this.groups) for (const m of g.members) list.push({ x: m.x, y: heightAt(m.x, m.z), z: m.z, color: this.ringColors[g.team] });
    this.rings.set(list);
  }

  counts() {
    const c = { red: 0, blue: 0 };
    for (const g of this.groups) c[g.team] += g.members.length;
    return c;
  }

  placements() {
    const out = [];
    for (const g of this.groups) for (const m of g.members) out.push({ kind: g.kind, team: g.team, x: m.x, z: m.z });
    return out;
  }

  // ---- pointer --------------------------------------------------------------
  groundPoint(e) {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const o = this.ray.ray.origin, d = this.ray.ray.direction;
    if (d.y >= -1e-4) return null;
    // walk to the ground: start with flat ground, then correct for the bumps twice
    let y = 0, p = null;
    for (let i = 0; i < 3; i++) {
      const t = (y - o.y) / d.y;
      p = o.clone().addScaledVector(d, t);
      y = heightAt(p.x, p.z);
    }
    return p;
  }

  pointerDown(e) {
    if (!this.active || e.button !== 0) return;
    this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
  }

  pointerMove(e) {
    if (!this.active) return;
    if (e.pointerType === 'mouse' && e.buttons) { this.hidePreview(); return; }
    this.showPreview(e);
  }

  pointerUp(e) {
    if (!this.active || !this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    const quick = performance.now() - this.down.t < 600;
    this.down = null;
    if (moved > 8 || !quick) return;
    const p = this.groundPoint(e);
    if (!p) return;
    if (this.eraser) this.eraseAt(p);
    else this.placeAt(p);
    this.showPreview(e);
  }

  /** Works out what a click at p would do: the team, the spots, and whether it fits. */
  plan(p) {
    const team = sideOf(p.x);
    const room = MAX_PER_TEAM - this.counts()[team];
    const n = Math.min(this.count, room);
    if (n <= 0) return { team, spots: [], ok: false, why: `The ${team} team is full (${MAX_PER_TEAM})` };
    const spots = formation(n, p.x, p.z, team);
    const taken = [];
    for (const g of this.groups) for (const m of g.members) taken.push(m);
    const ok = spots.every((s) => inSide(s, team) && taken.every((m) => Math.hypot(m.x - s.x, m.z - s.z) >= MIN_GAP));
    let why = '';
    if (!ok) why = spots.every((s) => inSide(s, team)) ? 'Too close to other fighters' : 'Stay inside your team\'s side';
    return { team, spots, ok, why, n };
  }

  showPreview(e) {
    const p = this.groundPoint(e);
    if (!p) { this.hidePreview(); return; }
    const tip = this.tip;
    tip.style.display = 'block';
    const place = () => {
      // keep the tip on screen: flip it to the left of the pointer near the right edge
      const w = tip.offsetWidth;
      const x = e.clientX + 16 + w > window.innerWidth - 6 ? e.clientX - 12 - w : e.clientX + 16;
      tip.style.transform = `translate(${Math.max(6, x)}px, ${e.clientY + 14}px)`;
    };
    if (this.eraser) {
      const g = this.groupNear(p);
      this.ghost.count = 0;
      tip.className = 'cursortip ' + (g ? 'erase' : 'muted');
      tip.textContent = g ? `Remove ${g.members.length} ${plural(g.kind, g.members.length)}` : 'Click a group to remove it';
      place();
      return;
    }
    const pl = this.plan(p);
    const m = new THREE.Matrix4();
    pl.spots.forEach((s, i) => {
      m.makeTranslation(s.x, heightAt(s.x, s.z) + 0.07, s.z);
      this.ghost.setMatrixAt(i, m);
    });
    this.ghost.count = pl.spots.length;
    this.ghost.instanceMatrix.needsUpdate = true;
    this.ghostMat.color.set(pl.ok ? TEAMS[pl.team].ring : '#9a9a9a');
    tip.className = 'cursortip ' + (pl.ok ? pl.team : 'muted');
    tip.textContent = pl.ok
      ? `${pl.n} ${plural(this.kind, pl.n)} for the ${pl.team} team` + (pl.n < this.count ? ' (that fills it up)' : '')
      : pl.why;
    place();
  }

  hidePreview() {
    this.ghost.count = 0;
    if (this.tip) this.tip.style.display = 'none';
  }

  placeAt(p) {
    const pl = this.plan(p);
    if (!pl.ok) return false;
    this.addGroup(this.kind, pl.team, pl.spots);
    if (this.sound) this.sound.play('pop');
    return true;
  }

  addGroup(kind, team, spots) {
    const g = { id: this.nextId++, kind, team, members: spots, fighters: [] };
    for (const s of spots) {
      const f = new Fighter(this.lib, kind, team, { ring: false });
      f.group.position.set(s.x, heightAt(s.x, s.z), s.z);
      f.group.rotation.y = team === 'red' ? Math.PI / 2 : -Math.PI / 2;
      f.play(KINDS[kind].idle, { fade: 0 });
      f.mixer.update(Math.random() * 2);
      this.scene.add(f.group);
      g.fighters.push(f);
    }
    this.groups.push(g);
    this.refreshRings();
    this.onChange();
    return g;
  }

  groupNear(p) {
    let best = null, bestD = 1.6;
    for (const g of this.groups) {
      for (const m of g.members) {
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d < bestD) { bestD = d; best = g; }
      }
    }
    return best;
  }

  eraseAt(p) {
    const g = this.groupNear(p);
    if (g) {
      this.removeGroup(g);
      if (this.sound) this.sound.play('poof');
    }
  }

  removeGroup(g) {
    for (const f of g.fighters) {
      this.scene.remove(f.group);
      f.mixer.stopAllAction();
    }
    this.groups.splice(this.groups.indexOf(g), 1);
    this.refreshRings();
    this.onChange();
  }

  undo() {
    if (this.groups.length) this.removeGroup(this.groups[this.groups.length - 1]);
  }

  clear() {
    while (this.groups.length) this.removeGroup(this.groups[this.groups.length - 1]);
  }

  /** Fills both sides with a few random groups. */
  randomArmies() {
    this.clear();
    for (const team of ['red', 'blue']) {
      const groups = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < groups; i++) {
        const kind = KIND_ORDER[Math.floor(Math.random() * KIND_ORDER.length)];
        const n = 5 + Math.floor(Math.random() * 6);
        for (let tries = 0; tries < 40; tries++) {
          const ax = 10 + Math.random() * 28 + (KINDS[kind].ranged ? 10 : 0);
          const p = { x: team === 'red' ? -ax : ax, z: (Math.random() - 0.5) * 50 };
          const keep = this.count;
          this.count = n;
          const pl = this.plan(p);
          this.count = keep;
          if (pl.ok) { this.addGroup(kind, team, pl.spots); break; }
        }
      }
    }
  }

  update(dt) {
    if (!this.active) return;
    for (const g of this.groups) for (const f of g.fighters) f.update(dt);
  }
}

export function plural(kind, n) {
  const name = KINDS[kind].label.toLowerCase();
  return n === 1 ? name : name + 's';
}
