// The battlefield: sky, sun, land and what stands on it. Isaac picks the place (maps.js): the green
// meadow, a castle, a river with a bridge, two kingdoms, snowy mountains or a volcano.
// The middle (about 140 x 90) is nearly flat so armies can fight there; hills or mountains rise around it.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAPS, mapById, onBridge, deckHeight, BRIDGE } from './maps.js?v=9';

// ---- noise -------------------------------------------------------------
function hash(x, z) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = smooth(x - xi), zf = smooth(z - zi);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * xf + (c - a) * zf + (a - b - c + d) * xf * zf;
}
function fbm(x, z, octaves = 4) {
  let sum = 0, amp = 0.5, freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, z * freq);
    amp *= 0.5; freq *= 2.03;
  }
  return sum;
}
function smoothstep(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const FIELD = { halfX: 70, halfZ: 45 };

// How each kind of place looks: the sun (height and direction in degrees), the sky, fog and light.
const LOOKS = {
  meadow: {
    sun: [32, 215], turbidity: 5, rayleigh: 1.4, mie: 0.004, fog: ['#b9cad6', 0.0032],
    hemi: ['#dbe9ff', '#5d5236', 0.55], light: ['#fff1dc', 2.6], env: 0.55, peaks: 0,
  },
  snow: {
    sun: [24, 215], turbidity: 2.5, rayleigh: 0.9, mie: 0.005, fog: ['#d6e0ea', 0.0040],
    hemi: ['#eef5ff', '#8f9bb0', 0.75], light: ['#fff7ef', 2.2], env: 0.65, peaks: 1.7,
  },
  volcano: {
    sun: [30, 235], turbidity: 11, rayleigh: 3.2, mie: 0.018, fog: ['#7a4632', 0.0027], dome: ['#241614', '#b4552c'],
    hemi: ['#ffd2b8', '#5a3a30', 0.9], light: ['#ffbe8e', 2.7], env: 0.9, peaks: 0.5,
  },
};

// the volcano far away to the north (its rocks start at maps.js's volcano.y, just above the crater)
const VOLCANO = { x: 0, z: -215, r: 112, top: 76, crater: 11 };

let map = MAPS[0];
let look = LOOKS.meadow;

function volcanoAt(x, z) {
  const d = Math.hypot(x - VOLCANO.x, z - VOLCANO.z);
  if (d >= VOLCANO.r) return 0;
  const n = 0.92 + 0.16 * fbm(x * 0.05, z * 0.05, 3);
  const rim = VOLCANO.top * Math.pow(1 - VOLCANO.crater / VOLCANO.r, 1.5);
  if (d < VOLCANO.crater) return (rim - 7 * (1 - (d / VOLCANO.crater) ** 2)) * n;
  return VOLCANO.top * Math.pow(1 - d / VOLCANO.r, 1.5) * n;
}

/** The land's own height at (x, z): what the ground is drawn at. */
export function terrainAt(x, z) {
  const rules = map.rules;
  const ax = Math.abs(x);
  const r = Math.max(ax / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
  let h = 0.35 * (fbm(x * 0.03, z * 0.03, 3) - 0.5);
  const hills = smoothstep(0.95, 2.4, r);
  if (hills > 0) {
    let big = 4 + 26 * fbm(x * 0.012 + 7.3, z * 0.012 - 3.1, 4);
    if (look.peaks) big *= 1 + look.peaks * smoothstep(1.2, 2.6, r);
    if (rules.river) big *= smoothstep(6, 50, ax);   // the river runs out through a valley
    h += hills * big;
  }
  if (rules.boxes) {
    // castles stand on flat ground
    for (const b of rules.boxes) {
      const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
      if (d < 10) h *= smoothstep(1.5, 10, d);
    }
  }
  if (rules.river) {
    // the banks wiggle a little, so the river doesn't look ruled with a ruler
    const bank = rules.river.half + 0.3 * Math.sin(z * 0.21) + 0.2 * Math.sin(z * 0.53 + 1.3);
    h += (rules.river.bed - h) * smoothstep(bank + 0.6, bank - 0.6, ax);
  }
  return h;
}

/** Where a fighter's feet are at (x, z): the ground, or the bridge's deck. */
export function heightAt(x, z) {
  const h = terrainAt(x, z);
  if (map.rules.bridge && onBridge(map.rules, x, z)) return Math.max(h, deckHeight(x));
  return h;
}

/** Which battlefield is out now. */
export function currentMap() { return map; }

// ---- textures (made once, kept) ------------------------------------------
const texCache = {};
function canvasTexture(name, size, draw, renderer, repeat = true) {
  if (texCache[name]) return texCache[name];
  const cv = document.createElement('canvas');
  cv.width = size[0]; cv.height = size[1];
  draw(cv.getContext('2d'), cv.width, cv.height);
  const tex = new THREE.CanvasTexture(cv);
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  if (renderer) tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return (texCache[name] = tex);
}

/** Soft blotches and little marks on a base colour, wrapping at the edges. */
function speckled(g, size, base, blotch, marks) {
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 8 + Math.random() * 40;
    g.fillStyle = blotch();
    for (const [dx, dy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill();
    }
  }
  marks(g, size);
}

function groundTexture(renderer, kind) {
  return canvasTexture('ground-' + kind, [512, 512], (g, size) => {
    if (kind === 'meadow') {
      speckled(g, size, '#7f8f55', () => `hsla(${70 + Math.random() * 30}, 35%, ${40 + Math.random() * 25}%, 0.10)`, () => {
        // thousands of little blades
        for (let i = 0; i < 9000; i++) {
          const x = Math.random() * size, y = Math.random() * size;
          const len = 3 + Math.random() * 7, ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
          g.strokeStyle = `hsla(${68 + Math.random() * 40}, ${35 + Math.random() * 25}%, ${30 + Math.random() * 40}%, 0.55)`;
          g.lineWidth = 1 + Math.random();
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
        }
      });
    } else if (kind === 'snow') {
      speckled(g, size, '#f3f6f9', () => `hsla(${205 + Math.random() * 20}, 30%, ${80 + Math.random() * 15}%, 0.12)`, () => {
        // sparkly crystals and little bumps of snow
        for (let i = 0; i < 2600; i++) {
          const x = Math.random() * size, y = Math.random() * size;
          g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.9)' : `hsla(210, 35%, ${72 + Math.random() * 15}%, 0.35)`;
          g.fillRect(x, y, 1 + Math.random() * 2, 1 + Math.random() * 2);
        }
      });
    } else {
      speckled(g, size, '#7a716c', () => `hsla(${10 + Math.random() * 25}, ${8 + Math.random() * 12}%, ${25 + Math.random() * 30}%, 0.16)`, () => {
        // gritty ash and little stones
        for (let i = 0; i < 6000; i++) {
          const x = Math.random() * size, y = Math.random() * size;
          g.fillStyle = `hsla(${15 + Math.random() * 20}, 10%, ${15 + Math.random() * 45}%, 0.5)`;
          g.fillRect(x, y, 1 + Math.random() * 2.5, 1 + Math.random() * 2);
        }
      });
    }
  }, renderer);
}

const STONE_TILE = 2.8;   // world size of one picture of stone blocks
function stoneTexture(renderer) {
  return canvasTexture('stone', [256, 256], (g, size) => {
    g.fillStyle = '#6f6962';
    g.fillRect(0, 0, size, size);
    const rh = size / 8;
    for (let r = 0; r < 8; r++) {
      const off = (r % 2) * (size / 8);
      for (let c = -1; c < 5; c++) {
        const x = c * (size / 4) + off + 2, y = r * rh + 2, w = size / 4 - 4, h = rh - 4;
        g.fillStyle = `hsl(${30 + Math.random() * 15}, ${6 + Math.random() * 8}%, ${56 + Math.random() * 14}%)`;
        g.fillRect(x, y, w, h);
        g.fillStyle = 'rgba(255,255,255,0.13)'; g.fillRect(x, y, w, 3);
        g.fillStyle = 'rgba(0,0,0,0.16)'; g.fillRect(x, y + h - 3, w, 3);
      }
    }
    for (let i = 0; i < 2500; i++) {
      g.fillStyle = `rgba(0,0,0,${Math.random() * 0.1})`;
      g.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
  }, renderer);
}

function waterTexture() {
  return canvasTexture('water', [128, 256], (g, w, h) => {
    g.fillStyle = '#4f90b8';
    g.fillRect(0, 0, w, h);
    // light ripples running along the river
    for (let i = 0; i < 70; i++) {
      const x = Math.random() * w, y = Math.random() * h, len = 10 + Math.random() * 30;
      g.strokeStyle = `rgba(220,240,255,${0.15 + Math.random() * 0.3})`;
      g.lineWidth = 1 + Math.random() * 2;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 4, y + len / 2, x, y + len); g.stroke();
    }
  });
}

function iceTexture() {
  return canvasTexture('ice', [256, 256], (g, w, h) => {
    g.fillStyle = '#8fd0f0';
    g.fillRect(0, 0, w, h);
    // shiny streaks
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * w, y = Math.random() * h, len = 30 + Math.random() * 80;
      g.strokeStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.4})`;
      g.lineWidth = 2 + Math.random() * 5;
      for (const [dx, dy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
        g.beginPath(); g.moveTo(x + dx, y + dy); g.lineTo(x + dx + len, y + dy - len * 0.6); g.stroke();
      }
    }
    // thin cracks
    g.strokeStyle = 'rgba(40,110,160,0.55)';
    g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      let x = Math.random() * w, y = Math.random() * h;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 60; y += (Math.random() - 0.5) * 60; g.lineTo(x, y); }
      g.stroke();
    }
  });
}

function dotTexture() {
  return canvasTexture('dot', [32, 32], (g) => {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }, null, false);
}

function cloudTexture() {
  return canvasTexture('cloud', [128, 128], (g) => {
    for (let i = 0; i < 14; i++) {
      const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 26;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, 'rgba(255,255,255,0.45)');
      grad.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
  }, null, false);
}

/** A team's banner: the team colour with a golden crown. */
function bannerTexture(color) {
  return canvasTexture('banner-' + color, [128, 256], (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#f2c84b';
    g.lineWidth = 10;
    g.strokeRect(8, 8, w - 16, h - 16);
    // the bottom is cut into two points
    g.fillStyle = '#000';
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.moveTo(0, h); g.lineTo(w / 2, h - 34); g.lineTo(w, h); g.fill();
    g.globalCompositeOperation = 'source-over';
    // a crown
    g.fillStyle = '#f2c84b';
    g.beginPath();
    g.moveTo(26, 128); g.lineTo(26, 70); g.lineTo(46, 96); g.lineTo(64, 60); g.lineTo(82, 96); g.lineTo(102, 70); g.lineTo(102, 128);
    g.closePath(); g.fill();
    g.fillRect(26, 134, 76, 14);
    g.fillStyle = '#fff4c8';
    for (const x of [26, 64, 102]) { g.beginPath(); g.arc(x, x === 64 ? 58 : 68, 7, 0, Math.PI * 2); g.fill(); }
  }, null, false);
}

// ---- helpers --------------------------------------------------------------
function paint(g, hex) {
  g = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex), n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

/** A box whose stone pattern is the same size on every face. */
function stoneBox(w, h, d, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) {
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, uv.getX(i) * dims[f][0] / STONE_TILE, uv.getY(i) * dims[f][1] / STONE_TILE);
    }
  }
  return g.translate(x, y, z);
}

function stoneTower(r, h, x, y, z) {
  const g = new THREE.CylinderGeometry(r, r * 1.06, h, 14);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.PI * 2 * r) / STONE_TILE, uv.getY(i) * h / STONE_TILE);
  return g.translate(x, y + h / 2, z);
}

/** A flat strip lying on the ground along a line of points (for lava and lava streams). */
function ribbon(pts, width, lift, heightFn = heightAt) {
  const pos = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b.x - a.x, dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;
    const w = (typeof width === 'function' ? width(i / (pts.length - 1), i) : width) / 2;
    for (const s of [-1, 1]) {
      const x = pts[i].x - dz * w * s, z = pts[i].z + dx * w * s;
      pos.push(x, heightFn(x, z) + lift, z);
    }
    if (i > 0) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Breaks a line of points into shorter steps, so a strip can follow bumps in the ground. */
function finer(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + (b.x - a.x) * (k / n), z: a.z + (b.z - a.z) * (k / n) });
  }
  return out;
}

// ---- the land --------------------------------------------------------------
// the grid is finer in the middle (where the fighting is) and coarser far away
const warp = (u) => 450 * (0.3 * u + 0.7 * u * u * u);

function groundColor(x, z, y, c) {
  const n = fbm(x * 0.05 + 11, z * 0.05 - 5, 3);
  const r = Math.max(Math.abs(x) / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
  const middle = 1 - smoothstep(0.3, 0.9, r);
  const trampled = middle * smoothstep(0.55, 0.7, fbm(x * 0.08 - 3, z * 0.08 + 9, 3));
  if (map.look === 'snow') {
    c.setHSL(0.58, 0.22, 0.9 + (n - 0.5) * 0.08);
    // rocks poke out on the high, steep places
    const rock = smoothstep(14, 26, y) * smoothstep(0.52, 0.62, fbm(x * 0.05 + 3, z * 0.05 + 8, 3));
    c.lerp(new THREE.Color('#6f747c'), rock * 0.85);
    c.lerp(new THREE.Color('#c5cbd2'), trampled * 0.5);
  } else if (map.look === 'volcano') {
    c.setHSL(0.04, 0.14, 0.36 + (n - 0.5) * 0.1);
    c.lerp(new THREE.Color('#6a3a2a'), smoothstep(0.6, 0.72, fbm(x * 0.03 + 5, z * 0.03, 3)) * 0.5);
    c.lerp(new THREE.Color('#8a8078'), trampled * 0.35);
  } else {
    // grass: fresh green, drier yellow on hilltops, trampled brown patches in the middle
    const dry = smoothstep(6, 22, y) * 0.6 + smoothstep(0.55, 0.75, fbm(x * 0.02, z * 0.02, 2)) * 0.35;
    c.setHSL(0.24 - dry * 0.1, 0.38 - dry * 0.08, 0.36 + (n - 0.5) * 0.12 + dry * 0.05);
    c.lerp(new THREE.Color('#7a6a4a'), trampled * 0.55);
  }
  const rules = map.rules;
  if (rules.river) {
    // muddy banks and a stony bed
    const ax = Math.abs(x), half = rules.river.half;
    c.lerp(new THREE.Color('#7d6a4c'), smoothstep(half + 2.6, half + 0.4, ax) * 0.8);
    c.lerp(new THREE.Color('#5c5446'), smoothstep(half + 0.2, half - 0.8, ax));
  }
  if (rules.boxes) {
    // worn earth around the castle walls
    for (const b of rules.boxes) {
      const d = Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
      if (d < 4) c.lerp(new THREE.Color(map.look === 'meadow' ? '#857456' : '#999'), (1 - d / 4) * 0.5);
    }
  }
  return c;
}

function makeGround(renderer) {
  const segs = 220;
  const geo = new THREE.PlaneGeometry(2, 2, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = warp(pos.getX(i)), z = warp(pos.getZ(i));
    const y = terrainAt(x, z);
    pos.setXYZ(i, x, y, z);
    uv.setXY(i, x / 7, -z / 7);   // one picture of grass every 7 steps
    groundColor(x, z, y, c);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ map: groundTexture(renderer, map.look), vertexColors: true, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  return mesh;
}

/** No grass in the river or inside a castle. */
function clearGround(x, z, pad = 0) {
  const rules = map.rules;
  if (rules.river && Math.abs(x) < rules.river.half + 0.6 + pad) return false;
  if (rules.boxes) for (const b of rules.boxes) if (x > b.x0 - pad && x < b.x1 + pad && z > b.z0 - pad && z < b.z1 + pad) return false;
  return true;
}

function makeGrass(count) {
  // one tuft = a few thin blades; colours run dark at the root to light at the tip
  const blades = [];
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2 + Math.random() * 0.6;
    const lean = 0.05 + Math.random() * 0.12;
    const h = 0.16 + Math.random() * 0.2, w = 0.03;
    const ox = Math.cos(a) * 0.06, oz = Math.sin(a) * 0.06;
    const px = -Math.sin(a) * w, pz = Math.cos(a) * w;
    const tipX = ox + Math.cos(a) * lean, tipZ = oz + Math.sin(a) * lean;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([
      ox - px, 0, oz - pz, ox + px, 0, oz + pz, tipX, h, tipZ,
    ], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([0.13, 0.2, 0.06, 0.13, 0.2, 0.06, 0.38, 0.47, 0.17], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    blades.push(g);
  }
  const geo = mergeGeometries(blades);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  const uniforms = { uTime: { value: 0 } };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
       float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.25) * 0.5 + sin(uTime * 3.1 + wp.x * 0.9) * 0.2;
       transformed.x += sway * 0.12 * position.y;
       transformed.z += sway * 0.06 * position.y;`);
  };
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const col = new THREE.Color();
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 3; tries++) {
    // denser near the middle, thinning outwards
    const r = 95 * Math.pow(Math.random(), 0.7), a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r * 1.3, z = Math.sin(a) * r;
    if (!clearGround(x, z)) continue;
    p.set(x, terrainAt(x, z) - 0.02, z);
    q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
    const k = 0.8 + Math.random() * 0.7;
    s.set(k, k * (0.7 + Math.random() * 0.6), k);
    m.compose(p, q, s);
    mesh.setMatrixAt(placed, m);
    col.setHSL(0.2 + Math.random() * 0.06, 0.35, 0.55 + Math.random() * 0.3);
    mesh.setColorAt(placed, col);
    placed++;
  }
  mesh.count = placed;
  mesh.receiveShadow = true;
  mesh.name = 'grass';
  mesh.userData.uniforms = uniforms;
  mesh.userData.full = placed;
  return mesh;
}

/** The trees around the edge: green pines, snowy pines, or bare burnt trees near the volcano. */
function makeEdgeTrees(count, kind) {
  let geo;
  if (kind === 'dead') {
    const parts = [paint(new THREE.CylinderGeometry(0.16, 0.34, 4.2, 6).translate(0, 2.1, 0), '#2e2622')];
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + 0.4, len = 1.3 + (i % 2) * 0.6;
      const b = new THREE.CylinderGeometry(0.05, 0.11, len, 5).translate(0, len / 2, 0);
      b.rotateZ(0.8 + (i % 2) * 0.25).rotateY(a).translate(0, 1.9 + i * 0.55, 0);
      parts.push(paint(b, '#2a221e'));
    }
    geo = mergeGeometries(parts);
  } else {
    const snowy = kind === 'snow';
    const trunk = paint(new THREE.CylinderGeometry(0.25, 0.38, 2.2, 6).translate(0, 1.1, 0), '#5b4130');
    const cones = [[2.6, 3.6, 3.4], [2.1, 3.2, 5.0], [1.4, 2.8, 6.6]].map(([r, h, y], i) => {
      const g = new THREE.ConeGeometry(r, h, 7).translate(0, y, 0).toNonIndexed();
      const green = new THREE.Color(['#2f5a33', '#356338', '#3b6c3d'][i]);
      const white = new THREE.Color('#eef3f7');
      const p = g.attributes.position, arr = new Float32Array(p.count * 3), c = new THREE.Color();
      for (let k = 0; k < p.count; k++) {
        // snow sits on the top of each layer of branches
        const top = snowy ? smoothstep(y - h * 0.15, y + h * 0.2, p.getY(k)) : 0;
        c.copy(green).lerp(white, top * 0.92);
        arr.set([c.r, c.g, c.b], k * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      return g;
    });
    geo = mergeGeometries([trunk, ...cones]);
  }
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  const kingdoms = map.id === 'kingdoms';
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 20) {
    tries++;
    const x = (Math.random() - 0.5) * 700, z = (Math.random() - 0.5) * 700;
    const r = Math.max(Math.abs(x) / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
    if (r < 1.25) continue;
    if (map.rules.river && Math.abs(x) < 9) continue;
    if (kingdoms && Math.abs(x) < 112 && Math.abs(z) < 38) continue;   // the villages
    if (map.look === 'volcano' && Math.hypot(x - VOLCANO.x, z - VOLCANO.z) < VOLCANO.r + 6) continue;
    // forests come in clumps
    if (fbm(x * 0.015 + 40, z * 0.015 - 12, 3) < 0.5) continue;
    p.set(x, terrainAt(x, z) - 0.2, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28);
    const k = 0.8 + Math.random() * 0.9;
    s.set(k, k * (0.85 + Math.random() * 0.4), k);
    m.compose(p, q, s);
    mesh.setMatrixAt(placed, m);
    col.setHSL(0.3, 0.2, 0.85 + Math.random() * 0.3);
    mesh.setColorAt(placed, col);
    placed++;
  }
  mesh.count = placed;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'trees';
  return mesh;
}

function makeRocks(count, color) {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = 0.75 + 0.5 * hash(Math.round(v.x * 10), Math.round(v.y * 10 + v.z * 7));
    pos.setXYZ(i, v.x * k, v.y * k * 0.7, v.z * k);
  }
  base.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, flatShading: true });
  const mesh = new THREE.InstancedMesh(base, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const e = new THREE.Euler();
  let placed = 0;
  for (let tries = 0; placed < count && tries < count * 10; tries++) {
    const big = placed < count * 0.4;
    const r = big ? 75 + Math.random() * 120 : 20 + Math.random() * 70;
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r * 1.4, z = Math.sin(a) * r;
    if (!clearGround(x, z, 1.5)) continue;
    const k = big ? 1.5 + Math.random() * 3 : 0.25 + Math.random() * 0.5;
    p.set(x, terrainAt(x, z) - k * 0.25, z);
    q.setFromEuler(e.set(Math.random(), Math.random() * 6, Math.random()));
    s.set(k * (0.8 + Math.random() * 0.6), k, k * (0.8 + Math.random() * 0.6));
    m.compose(p, q, s);
    mesh.setMatrixAt(placed++, m);
  }
  mesh.count = placed;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'rocks';
  return mesh;
}

// ---- castles ------------------------------------------------------------------
function makeCannon() {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4a2b', roughness: 0.9 });
  const iron = new THREE.MeshStandardMaterial({ color: '#2b2b30', roughness: 0.45, metalness: 0.6 });
  const carriage = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.5, 1.5).translate(0, 0.4, -0.1), wood);
  g.add(carriage);
  for (const s of [-1, 1]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.18, 12).rotateZ(Math.PI / 2), wood);
    wheel.position.set(s * 0.6, 0.42, 0.15);
    g.add(wheel);
  }
  const barrel = new THREE.Group();
  barrel.position.y = 0.85;
  barrel.rotation.x = -0.12;
  barrel.add(new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.33, 2.2, 12).rotateX(Math.PI / 2).translate(0, 0, 0.5), iron));
  barrel.add(new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.07, 6, 14).translate(0, 0, 1.6), iron));
  barrel.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6).translate(0, 0, -0.7), iron));
  g.add(barrel);
  g.userData.barrel = barrel;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return g;
}

function makeFlag(color, h = 2.2) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, h, 5).translate(0, h / 2, 0), new THREE.MeshStandardMaterial({ color: '#4a4038' })));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.8, 4, 1).translate(0.65, h - 0.45, 0),
    new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }));
  g.add(cloth);
  g.userData.cloth = cloth;
  return g;
}

/**
 * A castle filling box b ({ x0, x1, z0, z1, wall }). opt: { roof, flag, gates: [+1 / -1 for the x sides],
 * front: the side (+1 / -1) with a thick wall for a cannon, middle: a round tower in the middle, keep: a tall square tower }
 */
function makeCastle(renderer, b, opt, anim) {
  const g = new THREE.Group();
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0, H = b.wall;
  g.position.set(cx, 0, cz);
  const stone = [], roofs = [], dark = [];
  const t = 1.1, bottom = -1.2;
  const wallH = H - bottom;
  const frontT = opt.front ? 2.6 : t;
  // the four walls
  const tx = (s) => (opt.front === s ? frontT : t);
  stone.push(stoneBox(w, wallH, t, 0, bottom + wallH / 2, -d / 2 + t / 2));
  stone.push(stoneBox(w, wallH, t, 0, bottom + wallH / 2, d / 2 - t / 2));
  for (const s of [-1, 1]) stone.push(stoneBox(tx(s), wallH, d - 2 * t, s * (w / 2 - tx(s) / 2), bottom + wallH / 2, 0));
  // battlements along the tops of the walls (with a gap for a cannon)
  const merlon = (x, z, along) => stone.push(stoneBox(along ? 0.6 : t * 0.6, 0.75, along ? t * 0.6 : 0.6, x, H + 0.37, z));
  for (let x = -w / 2 + 0.9; x <= w / 2 - 0.9; x += 1.25) for (const s of [-1, 1]) merlon(x, s * (d / 2 - t * 0.3), true);
  for (let z = -d / 2 + 0.9; z <= d / 2 - 0.9; z += 1.25) {
    for (const s of [-1, 1]) {
      if (opt.front === s && Math.abs(z) < 1.6) continue;
      merlon(s * (w / 2 - t * 0.3), z, false);
    }
  }
  // round towers at the corners, with pointed roofs and flags
  const R = opt.tower || 1.5;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const x = sx * (w / 2 - R * 0.75), z = sz * (d / 2 - R * 0.75);
      stone.push(stoneTower(R, H + 2.4 - bottom, x, bottom, z));
      roofs.push(new THREE.ConeGeometry(R + 0.35, 3, 10).translate(x, H + 2.4 + 1.5, z));
      const flag = makeFlag(opt.flag);
      flag.position.set(x, H + 2.4 + 2.6, z);
      flag.rotation.y = Math.random() * 6;
      g.add(flag);
      anim.push((time) => { flag.rotation.y = Math.sin(time * 0.7 + x) * 0.5 + 1.6; flag.userData.cloth.rotation.y = Math.sin(time * 4 + z) * 0.15; });
    }
  }
  // gates
  for (const s of opt.gates || []) {
    dark.push(new THREE.BoxGeometry(0.2, 3.2, 2.6).translate(s * (w / 2 + 0.05), 1.4, 0));
    stone.push(stoneBox(0.4, 0.5, 3.2, s * (w / 2 + 0.1), 3.1, 0));
  }
  if (opt.middle) {
    // a round tower in the middle for the cannon
    stone.push(stoneTower(2.1, opt.middle - bottom, 0, bottom, 0));
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2;
      stone.push(stoneBox(0.6, 0.6, 0.45, Math.sin(a) * 1.9, opt.middle + 0.3, Math.cos(a) * 1.9).rotateY(0));
    }
  }
  if (opt.keep) {
    // a tall square tower at the back with a team-coloured roof
    const kx = -opt.front * (w / 2 - 4), kz = 0;
    stone.push(stoneBox(6, opt.keep - bottom, 6, kx, bottom + (opt.keep - bottom) / 2, kz));
    roofs.push(new THREE.ConeGeometry(4.6, 4.2, 4).rotateY(Math.PI / 4).translate(kx, opt.keep + 2.1, kz));
    const flag = makeFlag(opt.flag, 3);
    flag.position.set(kx, opt.keep + 4.1, kz);
    g.add(flag);
    anim.push((time) => { flag.rotation.y = Math.sin(time * 0.6) * 0.4 + 1.6; flag.userData.cloth.rotation.y = Math.sin(time * 3.6) * 0.15; });
  }
  if (opt.front) {
    // a platform for the cannon, and the team's banners on the front wall
    stone.push(stoneBox(1.9, 0.35, 2.2, opt.front * (w / 2 - frontT / 2), H + 0.17, 0));
    for (const z of [-4.2, 4.2]) {
      const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 3.4), new THREE.MeshStandardMaterial({ map: bannerTexture(opt.flag), transparent: true, side: THREE.DoubleSide, roughness: 0.85 }));
      banner.position.set(opt.front * (w / 2 + 0.06), H - 2.3, z);
      banner.rotation.y = opt.front * Math.PI / 2;
      g.add(banner);
    }
  }
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTexture(renderer), color: '#d8d0c4', roughness: 0.95 });
  const add = (geos, mat) => {
    const m = new THREE.Mesh(mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x))), mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  };
  add(stone, stoneMat);
  add(roofs, new THREE.MeshStandardMaterial({ color: opt.roof, roughness: 0.7, flatShading: true }));
  if (dark.length) add(dark, new THREE.MeshStandardMaterial({ color: '#4a3220', roughness: 0.9 }));
  return g;
}

/** Little houses behind a kingdom's castle, with roofs in the team's colour. */
function makeVillage(side, roof, rnd) {
  const walls = [], roofs = [], doors = [];
  const m = new THREE.Matrix4();
  let made = 0;
  for (let tries = 0; made < 9 && tries < 200; tries++) {
    const x = side * (80 + rnd() * 26), z = (rnd() - 0.5) * 56;
    const turn = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    const y = terrainAt(x, z);
    if (Math.abs(terrainAt(x + 2, z) - y) + Math.abs(terrainAt(x, z + 2) - y) > 2.2) continue;   // too steep
    const w = 3 + rnd() * 1.4, d = 2.6, h = 2.2 + rnd() * 0.6;
    m.makeRotationY(turn + (rnd() - 0.5) * 0.4).setPosition(x, y - 0.4, z);
    walls.push(new THREE.BoxGeometry(w, h + 0.4, d).translate(0, (h + 0.4) / 2, 0).applyMatrix4(m));
    const r = d * 0.62;
    roofs.push(new THREE.CylinderGeometry(r, r, w + 0.5, 3, 1, false, Math.PI / 2).rotateZ(Math.PI / 2).translate(0, h + 0.4 + r * 0.5, 0).applyMatrix4(m));
    doors.push(new THREE.BoxGeometry(0.8, 1.4, 0.1).translate(0, 0.7 + 0.4, d / 2 + 0.03).applyMatrix4(m));
    made++;
  }
  const g = new THREE.Group();
  const add = (geos, mat) => {
    if (!geos.length) return;
    const mesh = new THREE.Mesh(mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x))), mat);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  add(walls, new THREE.MeshStandardMaterial({ color: '#eadfc6', roughness: 0.9 }));
  add(roofs, new THREE.MeshStandardMaterial({ color: roof, roughness: 0.75, flatShading: true }));
  add(doors, new THREE.MeshStandardMaterial({ color: '#5a3d24', roughness: 0.9 }));
  return g;
}

// ---- the river and bridge -------------------------------------------------
function makeRiver(rules, anim) {
  const g = new THREE.Group();
  const half = rules.river.half;
  const tex = waterTexture();
  tex.repeat.set(1, 70);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(2 * half + 2.4, 900).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ map: tex, color: '#8fc2e0', transparent: true, opacity: 0.9, roughness: 0.3, metalness: 0, envMapIntensity: 0.6 }));
  water.position.y = rules.river.water;
  water.receiveShadow = true;
  g.add(water);
  anim.push((time) => { tex.offset.y = -time * 0.12; });
  return g;
}

function makeBridge(renderer) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ map: stoneTexture(renderer), color: '#cfc6b8', roughness: 0.95 });
  const span = 3.5, base = -1.4;
  const top = (x) => deckHeight(x);
  const under = (x) => {
    const k = Math.max(0, 1 - (x / span) ** 2);
    return base + (deckHeight(0) - 0.45 - base) * Math.sqrt(k);
  };
  const N = 24;
  const shape = (topFn, bottomFn, x0, x1) => {
    const s = new THREE.Shape();
    s.moveTo(x0, bottomFn(x0));
    for (let i = 0; i <= N; i++) { const x = x0 + (x1 - x0) * (i / N); s.lineTo(x, topFn(x)); }
    for (let i = N; i >= 0; i--) { const x = x0 + (x1 - x0) * (i / N); s.lineTo(x, bottomFn(x)); }
    return s;
  };
  const tiled = (geo) => {
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / STONE_TILE, uv.getY(i) / STONE_TILE);
    return geo;
  };
  const x0 = BRIDGE.x0 - 0.6, x1 = BRIDGE.x1 + 0.6;
  const deck = tiled(new THREE.ExtrudeGeometry(shape(top, under, x0, x1), { depth: BRIDGE.z1 - BRIDGE.z0, bevelEnabled: false }));
  deck.translate(0, 0, BRIDGE.z0);
  const parts = [deck];
  // low walls along both sides
  for (const z of [BRIDGE.z0 - 0.4, BRIDGE.z1]) {
    const wall = tiled(new THREE.ExtrudeGeometry(shape((x) => top(x) + 0.75, (x) => top(x) - 0.2, x0, x1), { depth: 0.4, bevelEnabled: false }));
    parts.push(wall.translate(0, 0, z));
  }
  for (const p of parts) {
    const m = new THREE.Mesh(p, mat);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  // posts with stone balls at the four corners
  for (const x of [x0 + 0.25, x1 - 0.25]) {
    for (const z of [BRIDGE.z0 - 0.2, BRIDGE.z1 + 0.2]) {
      const post = new THREE.Mesh(stoneBox(0.6, 1.4, 0.6, x, top(x) + 0.45, z), mat);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8).translate(x, top(x) + 1.4, z), mat);
      post.castShadow = ball.castShadow = true;
      g.add(post, ball);
    }
  }
  return g;
}

// ---- snow and ice -------------------------------------------------------------
function makeIce(patches) {
  const geos = [];
  for (const p of patches) {
    const c = new THREE.CircleGeometry(p.r, 30).rotateX(-Math.PI / 2);
    const pos = c.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // a little wobbly round the edge, not a perfect circle
      const x = pos.getX(i), z = pos.getZ(i);
      const a = Math.atan2(z, x), k = Math.hypot(x, z) > 0.01 ? 1 + 0.08 * Math.sin(a * 5 + p.x) : 1;
      const wx = p.x + x * k, wz = p.z + z * k;
      pos.setXYZ(i, wx, terrainAt(wx, wz) + 0.05, wz);
      c.attributes.uv.setXY(i, wx / 7, wz / 7);
    }
    geos.push(c);
  }
  const geo = mergeGeometries(geos);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    map: iceTexture(), color: '#b8e2f6', roughness: 0.12, metalness: 0, transparent: true, opacity: 0.95,
    polygonOffset: true, polygonOffsetFactor: -1,
  }));
  mesh.receiveShadow = true;
  mesh.name = 'ice';
  return mesh;
}

/** Snowflakes (or ash) drifting down over the battlefield. */
function makeFall(count, { color, size, speed, sway, opacity = 0.9, additive = false, rise = false }, anim) {
  const pos = new Float32Array(count * 3);
  const box = { x: 100, z: 72, y: 46 };
  for (let i = 0; i < count; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 2 * box.x;
    pos[i * 3 + 1] = Math.random() * box.y;
    pos[i * 3 + 2] = (Math.random() - 0.5) * 2 * box.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color, size, map: dotTexture(), transparent: true, opacity, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  let last = 0;
  anim.push((time) => {
    const dt = Math.min(0.1, time - last);
    last = time;
    if (dt <= 0) return;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      pos[k + 1] += (rise ? 1 : -1) * speed * (0.7 + (i % 7) * 0.08) * dt;
      pos[k] += Math.sin(time * 0.8 + i) * sway * dt;
      if (pos[k + 1] < -1) pos[k + 1] += box.y;
      else if (pos[k + 1] > box.y) pos[k + 1] -= box.y;
    }
    geo.attributes.position.needsUpdate = true;
  });
  return pts;
}

// ---- the volcano ----------------------------------------------------------------
function makeVolcano(anim) {
  const g = new THREE.Group();
  // the mountain itself: rings of points round the crater, closer together near the top
  const rings = 44, segs = 72;
  const pos = [], col = [], idx = [];
  const c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const d = VOLCANO.r * Math.pow(i / rings, 1.35);
    for (let j = 0; j < segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const x = VOLCANO.x + Math.sin(a) * d, z = VOLCANO.z + Math.cos(a) * d;
      const y = volcanoAt(x, z) - (i === rings ? 2 : 0);
      pos.push(x, y, z);
      const n = fbm(x * 0.08, z * 0.08, 3);
      c.setHSL(0.03, 0.14, 0.18 + (n - 0.5) * 0.1);
      if (d < VOLCANO.crater + 1) c.lerp(new THREE.Color('#b0461c'), 0.8);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * segs + j, b = i * segs + ((j + 1) % segs), c2 = a + segs, d2 = b + segs;
      idx.push(a, c2, b, b, c2, d2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const cone = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true }));
  cone.receiveShadow = true;
  g.add(cone);

  // glowing lava in the crater and running down the side that faces the battle
  const hot = new THREE.MeshBasicMaterial({ color: '#ff6a1f', toneMapped: false, fog: false });
  const rimY = volcanoAt(VOLCANO.x + VOLCANO.crater, VOLCANO.z);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(VOLCANO.crater * 0.85, 24).rotateX(-Math.PI / 2), hot);
  pool.position.set(VOLCANO.x, rimY - 3.5, VOLCANO.z);
  g.add(pool);
  const streams = [];
  for (const a of [-0.45, 0.08, 0.55]) {
    const pts = [];
    for (let d = VOLCANO.crater - 1; d < VOLCANO.crater + 62; d += 2) {
      const wob = Math.sin(d * 0.15 + a * 7) * 0.08;
      pts.push({ x: VOLCANO.x + Math.sin(a + wob) * d, z: VOLCANO.z + Math.cos(a + wob) * d });
    }
    streams.push(ribbon(pts, (t) => 1.6 + t * 2.4, 0.35, volcanoAt));
  }
  g.add(new THREE.Mesh(mergeGeometries(streams), hot));
  const glowTex = dotTexture();
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: '#ff5a1a', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7, fog: false }));
  glow.position.set(VOLCANO.x, rimY + 4, VOLCANO.z);
  glow.scale.setScalar(34);
  g.add(glow);

  // smoke rising from the crater and drifting away
  const smokeTex = cloudTexture();
  const puffs = [];
  for (let i = 0; i < 16; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, color: '#6e625c', transparent: true, depthWrite: false }));
    g.add(s);
    puffs.push({ s, phase: i / 16, spin: Math.random() * 6 });
  }
  const lavaA = new THREE.Color('#ff6a1f'), lavaB = new THREE.Color('#ffa040');
  anim.push((time) => {
    for (const p of puffs) {
      const k = (time * 0.035 + p.phase) % 1;
      p.s.position.set(VOLCANO.x + k * 70 + Math.sin(p.spin + k * 3) * 4, rimY + 2 + k * 70, VOLCANO.z - k * 18);
      p.s.scale.setScalar(12 + k * 46);
      p.s.material.opacity = 0.85 * Math.min(1, k * 6) * (1 - k);
      p.s.material.rotation = p.spin + k;
    }
    hot.color.copy(lavaA).lerp(lavaB, 0.5 + 0.5 * Math.sin(time * 1.3));
    glow.material.opacity = 0.55 + 0.2 * Math.sin(time * 1.1);
  });
  return g;
}

/** The glowing lava cracks on the battlefield (the same ones the battle rules know about). */
function makeCracks(cracks, anim) {
  const rim = [], glow = [], core = [];
  for (const c of cracks) {
    const pts = finer(c.pts, 0.7);
    // jagged edges, so they look like cracks in the ground
    const jag = (i, k, lo, hi) => lo + (hi - lo) * hash(i * 1.7 + k, c.cx * 3.1 + c.cz);
    rim.push(ribbon(pts, (t, i) => (2.3 - Math.abs(t - 0.5) * 1.2) * jag(i, 1, 0.75, 1.2), 0.05));
    glow.push(ribbon(pts, (t, i) => (1.35 - Math.abs(t - 0.5) * 0.6) * jag(i, 2, 0.7, 1.15), 0.09));
    core.push(ribbon(pts, (t, i) => (0.5 - Math.abs(t - 0.5) * 0.3) * jag(i, 3, 0.4, 1.3), 0.12));
  }
  const g = new THREE.Group();
  const rimMat = new THREE.MeshStandardMaterial({ color: '#1e1512', roughness: 1, polygonOffset: true, polygonOffsetFactor: -1 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#ff5a14', toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const coreMat = new THREE.MeshBasicMaterial({ color: '#ffd070', toneMapped: false, polygonOffset: true, polygonOffsetFactor: -3 });
  const r = new THREE.Mesh(mergeGeometries(rim), rimMat);
  r.receiveShadow = true;
  g.add(r, new THREE.Mesh(mergeGeometries(glow), glowMat), new THREE.Mesh(mergeGeometries(core), coreMat));
  // embers floating up out of the cracks
  const segs = [];
  for (const c of cracks) for (let i = 0; i < c.pts.length - 1; i++) segs.push([c.pts[i], c.pts[i + 1]]);
  const count = 220;
  const pos = new Float32Array(count * 3), life = new Float32Array(count);
  const spawn = (i) => {
    const [a, b] = segs[Math.floor(Math.random() * segs.length)];
    const t = Math.random();
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    pos[i * 3] = x; pos[i * 3 + 1] = heightAt(x, z) + 0.2; pos[i * 3 + 2] = z;
    life[i] = Math.random();
  };
  for (let i = 0; i < count; i++) spawn(i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const embers = new THREE.Points(geo, new THREE.PointsMaterial({
    color: '#ff9a40', size: 0.28, map: dotTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  embers.frustumCulled = false;
  g.add(embers);
  const hotA = new THREE.Color('#ff5a14'), hotB = new THREE.Color('#ff8a2a');
  let last = 0;
  anim.push((time) => {
    const dt = Math.min(0.1, time - last);
    last = time;
    glowMat.color.copy(hotA).lerp(hotB, 0.5 + 0.5 * Math.sin(time * 2.1));
    if (dt <= 0) return;
    for (let i = 0; i < count; i++) {
      life[i] += dt * 0.6;
      if (life[i] >= 1) { spawn(i); life[i] = 0; continue; }
      pos[i * 3 + 1] += dt * 1.6;
      pos[i * 3] += Math.sin(time * 2 + i) * dt * 0.3;
    }
    geo.attributes.position.needsUpdate = true;
  });
  return g;
}

/** A smoky sky: dark above, glowing orange low down (instead of the sunny sky). */
function makeDome(top, horizon) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, toneMapped: false,
    uniforms: { top: { value: new THREE.Color(top) }, bottom: { value: new THREE.Color(horizon) } },
    vertexShader: `varying vec3 vDir;
      void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vDir;
      void main() {
        float k = pow(smoothstep(-0.02, 0.55, vDir.y), 0.65);
        gl_FragColor = vec4(mix(bottom, top, k), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2000, 32, 16), mat);
  dome.renderOrder = -1;
  dome.frustumCulled = false;
  return dome;
}

// ---- putting it together ----------------------------------------------------------
/** Builds sky, light and land. Returns things the game loop needs. */
export function buildBattlefield(renderer, scene, startId = 'meadow') {
  const sky = new Sky();
  sky.scale.setScalar(2500);
  scene.add(sky);
  const sunOf = (L) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.sun[0]), THREE.MathUtils.degToRad(L.sun[1]));

  const hemi = new THREE.HemisphereLight('#dbe9ff', '#5d5236', 0.55);
  scene.add(hemi);
  const light = new THREE.DirectionalLight('#fff1dc', 2.6);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  const sc = light.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 60; sc.bottom = -60; sc.near = 10; sc.far = 320;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.03;
  scene.add(light, light.target);

  const setSky = (s, L) => {
    const u = s.material.uniforms;
    u.turbidity.value = L.turbidity;
    u.rayleigh.value = L.rayleigh;
    u.mieCoefficient.value = L.mie;
    u.mieDirectionalG.value = 0.8;
    u.sunPosition.value.copy(sunOf(L));
  };

  // the sky also lights the fighters (soft, realistic shading); one picture of it for each look, kept
  const envs = {};
  const envFor = (name) => {
    if (envs[name]) return envs[name];
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const L = LOOKS[name];
    let s;
    if (L.dome) s = makeDome(L.dome[0], L.dome[1]);
    else { s = new Sky(); s.scale.setScalar(2500); setSky(s, L); }
    envScene.add(s);
    envs[name] = pmrem.fromScene(envScene, 0, 0.1, 3000).texture;
    pmrem.dispose();
    s.geometry.dispose();
    s.material.dispose();
    return envs[name];
  };

  let group = null, grass = null, grassShare = 1, cannons = [], anim = [], lastTime = 0, dome = null;

  function dispose(o) {
    o.traverse((x) => {
      if (x.geometry) x.geometry.dispose();
      if (x.material) for (const m of [].concat(x.material)) m.dispose();
    });
  }

  function setMap(id) {
    map = mapById(id);
    look = LOOKS[map.look] || LOOKS.meadow;
    const L = look;
    setSky(sky, L);
    sky.visible = !L.dome;
    if (dome) { scene.remove(dome); dome.geometry.dispose(); dome.material.dispose(); dome = null; }
    if (L.dome) { dome = makeDome(L.dome[0], L.dome[1]); scene.add(dome); }
    scene.environment = envFor(map.look);
    scene.environmentIntensity = L.env;
    scene.fog = new THREE.FogExp2(L.fog[0], L.fog[1]);
    hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
    light.color.set(L.light[0]); light.intensity = L.light[1];
    light.position.copy(sunOf(L)).multiplyScalar(120);

    if (group) { scene.remove(group); dispose(group); }
    group = new THREE.Group();
    anim = [];
    cannons = [];
    group.add(makeGround(renderer));
    grass = map.look === 'meadow' ? makeGrass(14000) : null;
    if (grass) { grass.count = Math.round(grass.userData.full * grassShare); group.add(grass); }
    group.add(makeEdgeTrees(map.look === 'volcano' ? 200 : 420, map.look === 'volcano' ? 'dead' : map.look === 'snow' ? 'snow' : 'pine'));
    group.add(makeRocks(90, map.look === 'volcano' ? '#3e3532' : map.look === 'snow' ? '#868b93' : '#8c877d'));

    const rules = map.rules;
    const rnd = seeded(5);
    if (map.id === 'castle') {
      const b = rules.boxes[0];
      group.add(makeCastle(renderer, b, { roof: '#5b6684', flag: '#f2c84b', gates: [-1, 1], middle: b.cannon.y - 0.85 }, anim));
    }
    if (map.id === 'kingdoms') {
      for (const b of rules.boxes) {
        const blue = b.x0 > 0;
        const color = blue ? '#2f6fd6' : '#d6362f';
        group.add(makeCastle(renderer, b, { roof: color, flag: color, front: blue ? -1 : 1, keep: b.wall + 6, gates: [blue ? -1 : 1], tower: 1.7 }, anim));
        group.add(makeVillage(blue ? 1 : -1, color, rnd));
      }
    }
    for (const c of rules.cannons || []) {
      const cannon = makeCannon();
      const ground = terrainAt(c.x, c.z);
      cannon.position.set(c.x, ground + c.y - 0.85, c.z);
      cannon.rotation.y = c.team === 'blue' ? -Math.PI / 2 : c.team === 'red' ? Math.PI / 2 : Math.PI / 2;
      cannon.userData.kick = 0;
      group.add(cannon);
      cannons.push(cannon);
    }
    if (rules.river) group.add(makeRiver(rules, anim));
    if (rules.bridge) group.add(makeBridge(renderer));
    if (rules.ice) group.add(makeIce(rules.ice));
    if (map.look === 'snow') group.add(makeFall(2600, { color: '#ffffff', size: 0.36, speed: 2.6, sway: 0.6 }, anim));
    if (map.look === 'volcano') {
      group.add(makeVolcano(anim));
      group.add(makeCracks(map.cracks, anim));
      group.add(makeFall(1200, { color: '#5a5250', size: 0.2, speed: 1.2, sway: 0.4, opacity: 0.8 }, anim));
    }
    scene.add(group);
    renderer.shadowMap.needsUpdate = true;
  }

  setMap(startId);

  return {
    /** The meadow's sky light, for fighter pictures (so they look the same wherever the battle is). */
    get studioEnv() { return envFor('meadow'); },
    update(time) {
      const dt = Math.min(0.1, Math.max(0, time - lastTime));
      lastTime = time;
      if (grass) grass.userData.uniforms.uTime.value = time;
      for (const f of anim) f(time);
      for (const c of cannons) {
        if (c.userData.kick > 0) {
          c.userData.kick = Math.max(0, c.userData.kick - dt * 2.5);
          c.userData.barrel.position.z = -0.45 * c.userData.kick;
        }
      }
    },
    light,
    /** share: 0..1 of the grass tufts to draw */
    setGrass(share) {
      grassShare = share;
      if (grass) grass.count = Math.round(grass.userData.full * share);
    },
    /** Builds another battlefield (id from maps.js). */
    setMap,
    get mapId() { return map.id; },
    /** A castle's cannon turns to face where it fires, and kicks back. */
    aimCannon(i, angle) {
      const c = cannons[i];
      if (!c) return;
      c.rotation.y = angle;
      c.userData.kick = 1;
      if (!renderer.shadowMap.autoUpdate) renderer.shadowMap.needsUpdate = true;
    },
  };
}
