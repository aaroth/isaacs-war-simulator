// Team setup: pick a fighter and a group size, then click on the field.
// The left half is the red team's side, the right half the blue team's.
import * as THREE from 'three';
import { heightAt } from './battlefield.js?v=7';
import { Fighter, KINDS, KIND_ORDER, TEAMS } from './fighters.js?v=7';
import { MAX_PER_TEAM, STATS, TIER_VALUE } from './sim.js?v=7';
import { RingField } from './effects.js?v=7';

export const AREA = { minX: 2.5, maxX: 58, halfZ: 36 };   // each side: x from 2.5 to 58 (mirrored), z within ±36
const MIN_GAP = 1.15;
const GOLD = new THREE.Color('#ffd34a');

const radiusOf = (kind) => (STATS[kind] && STATS[kind].radius) || 0.5;

/** How far apart a group of this kind stands. */
export function spacingOf(lib, kind) {
  return Math.max(1.6, radiusOf(kind) * 2 + 0.6, lib ? lib.lengths[kind] * 0.75 : 0);
}

/** Positions for a group of n fighters around (cx, cz): rows of up to five, further rows behind. */
export function formation(n, cx, cz, team, spacing = 1.6) {
  const back = team === 'red' ? -1 : 1;
  const perRow = Math.min(n, 5);
  const out = [];
  for (let i = 0; i < n; i++) {
    const col = Math.floor(i / perRow);
    const inRow = Math.min(perRow, n - col * perRow);
    const r = i % perRow;
    out.push({ x: cx + back * col * spacing, z: cz + (r - (inRow - 1) / 2) * spacing });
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
    this.stars = 1;
    this.eraser = false;
    this.active = false;
    this.nextId = 1;
    this.sound = null;   // set by the game
    this.allowed = () => KIND_ORDER;   // the kinds the player owns (set by the game)

    this.marks = new THREE.Group();
    this.marks.add(groundPatch('red'), groundPatch('blue'));
    this.marks.visible = false;
    scene.add(this.marks);
    this.rings = new RingField(scene, MAX_PER_TEAM * 2 + 10);
    this.starRings = new RingField(scene, MAX_PER_TEAM * 2 + 10);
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
    this.starRings.hide();
  }

  refreshRings() {
    const list = [], stars = [];
    for (const g of this.groups) {
      const size = this.lib.ringSize(g.kind);
      for (const m of g.members) {
        const y = heightAt(m.x, m.z);
        list.push({ x: m.x, y, z: m.z, color: this.ringColors[g.team], size });
        if (g.stars > 1) stars.push({ x: m.x, y: y + 0.01, z: m.z, color: GOLD, size: size * (1.1 + 0.15 * g.stars) });
      }
    }
    this.rings.set(list);
    this.starRings.set(stars);
  }

  counts() {
    const c = { red: 0, blue: 0 };
    for (const g of this.groups) c[g.team] += g.members.length;
    return c;
  }

  placements() {
    const out = [];
    for (const g of this.groups) for (const m of g.members) out.push({ kind: g.kind, team: g.team, x: m.x, z: m.z, stars: g.stars });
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
  plan(p, kind = this.kind, count = this.count) {
    const team = sideOf(p.x);
    const room = MAX_PER_TEAM - this.counts()[team];
    const n = Math.min(count, room);
    if (n <= 0) return { team, spots: [], ok: false, why: `The ${team} team is full (${MAX_PER_TEAM})` };
    const spots = formation(n, p.x, p.z, team, spacingOf(this.lib, kind));
    const r = radiusOf(kind);
    const ok = spots.every((s) => inSide(s, team) && this.groups.every((g) => {
      const need = Math.max(MIN_GAP, r + radiusOf(g.kind) + 0.15);
      return g.members.every((m) => Math.hypot(m.x - s.x, m.z - s.z) >= need);
    }));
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
    const k = this.lib.ringSize(this.kind);
    pl.spots.forEach((s, i) => {
      m.makeScale(k, 1, k).setPosition(s.x, heightAt(s.x, s.z) + 0.07, s.z);
      this.ghost.setMatrixAt(i, m);
    });
    this.ghost.count = pl.spots.length;
    this.ghost.instanceMatrix.needsUpdate = true;
    this.ghostMat.color.set(pl.ok ? TEAMS[pl.team].ring : '#9a9a9a');
    tip.className = 'cursortip ' + (pl.ok ? pl.team : 'muted');
    const stars = this.stars > 1 ? ' ' + '★'.repeat(this.stars) : '';
    tip.textContent = pl.ok
      ? `${pl.n} ${plural(this.kind, pl.n)}${stars} for the ${pl.team} team` + (pl.n < this.count ? ' (that fills it up)' : '')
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
    this.addGroup(this.kind, pl.team, pl.spots, this.stars);
    if (this.sound) this.sound.play('pop');
    return true;
  }

  addGroup(kind, team, spots, stars = 1) {
    const g = { id: this.nextId++, kind, team, stars, members: spots, fighters: [] };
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
    let best = null, bestD = Infinity;
    for (const g of this.groups) {
      const reach = Math.max(1.6, radiusOf(g.kind) + 0.8);
      for (const m of g.members) {
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d < reach && d < bestD) { bestD = d; best = g; }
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

  /** Takes away every group of a kind (when one of Isaac's own characters is deleted). */
  removeKind(kind) {
    for (const g of [...this.groups]) if (g.kind === kind) this.removeGroup(g);
  }

  undo() {
    if (this.groups.length) this.removeGroup(this.groups[this.groups.length - 1]);
  }

  clear() {
    while (this.groups.length) this.removeGroup(this.groups[this.groups.length - 1]);
  }

  /** Fills both sides with a few random groups of the fighters the player owns. */
  randomArmies() {
    this.clear();
    const kinds = this.allowed();
    for (const team of ['red', 'blue']) {
      const groups = 3 + Math.floor(Math.random() * 4);
      for (let i = 0; i < groups; i++) {
        const kind = kinds[Math.floor(Math.random() * kinds.length)];
        // strong fighters come in smaller groups
        const value = TIER_VALUE[KINDS[kind].tier] || 1;
        const n = Math.max(1, Math.min(10, Math.round((5 + Math.random() * 6) / Math.pow(value, 0.7))));
        for (let tries = 0; tries < 40; tries++) {
          const ax = 10 + Math.random() * 28 + (KINDS[kind].ranged ? 10 : 0);
          const p = { x: team === 'red' ? -ax : ax, z: (Math.random() - 0.5) * 50 };
          const pl = this.plan(p, kind, n);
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

/** "1 human", "3 humans", "2 spear men", "4 birds". */
export function plural(kind, n) {
  const name = KINDS[kind].label.toLowerCase();
  if (name.endsWith('s')) return n === 1 ? name.slice(0, -1) : name;
  if (n === 1) return name;
  if (name.endsWith('man') && !name.endsWith('human')) return name.slice(0, -3) + 'men';
  if (/(x|ch|sh)$/.test(name)) return name + 'es';
  return name + 's';
}
