// The battlefield: sky, sun, hills, grass, trees and rocks.
// The middle (about 140 x 90) is nearly flat so armies can fight there; hills rise around it.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

export const FIELD = { halfX: 70, halfZ: 45 };

/** Ground height at (x, z). The battle area is almost flat. */
export function heightAt(x, z) {
  const r = Math.max(Math.abs(x) / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
  let h = 0.35 * (fbm(x * 0.03, z * 0.03, 3) - 0.5);
  const hills = smoothstep(0.95, 2.4, r);
  h += hills * (4 + 26 * fbm(x * 0.012 + 7.3, z * 0.012 - 3.1, 4));
  return h;
}

// ---- textures ----------------------------------------------------------
function grassTexture(renderer) {
  const size = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const g = cv.getContext('2d');
  g.fillStyle = '#7f8f55';
  g.fillRect(0, 0, size, size);
  // soft blotches
  for (let i = 0; i < 260; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 8 + Math.random() * 40;
    const l = 40 + Math.random() * 25;
    g.fillStyle = `hsla(${70 + Math.random() * 30}, 35%, ${l}%, 0.10)`;
    for (const [dx, dy] of [[0, 0], [size, 0], [-size, 0], [0, size], [0, -size]]) {
      g.beginPath(); g.arc(x + dx, y + dy, r, 0, Math.PI * 2); g.fill();
    }
  }
  // thousands of little blades
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * size, y = Math.random() * size;
    const len = 3 + Math.random() * 7, ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.2;
    const l = 30 + Math.random() * 40;
    g.strokeStyle = `hsla(${68 + Math.random() * 40}, ${35 + Math.random() * 25}%, ${l}%, 0.55)`;
    g.lineWidth = 1 + Math.random();
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len); g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

// ---- pieces ------------------------------------------------------------
function makeGround(renderer) {
  const size = 900, segs = 220;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const y = heightAt(x, z);
    pos.setY(i, y);
    // grass colour varies: fresh green, drier yellow on hilltops, trampled brown patches in the middle
    const n = fbm(x * 0.05 + 11, z * 0.05 - 5, 3);
    const dry = smoothstep(6, 22, y) * 0.6 + smoothstep(0.55, 0.75, fbm(x * 0.02, z * 0.02, 2)) * 0.35;
    c.setHSL(0.24 - dry * 0.1, 0.38 - dry * 0.08, 0.36 + (n - 0.5) * 0.12 + dry * 0.05);
    const r = Math.max(Math.abs(x) / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
    const trampled = (1 - smoothstep(0.3, 0.9, r)) * smoothstep(0.55, 0.7, fbm(x * 0.08 - 3, z * 0.08 + 9, 3));
    c.lerp(new THREE.Color('#7a6a4a'), trampled * 0.55);
    colors.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const map = grassTexture(renderer);
  map.repeat.set(size / 7, size / 7);
  const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'ground';
  return mesh;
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
  for (let i = 0; i < count; i++) {
    // denser near the middle, thinning outwards
    const r = 95 * Math.pow(Math.random(), 0.7), a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r * 1.3, z = Math.sin(a) * r;
    p.set(x, heightAt(x, z) - 0.02, z);
    q.setFromAxisAngle(up, Math.random() * Math.PI * 2);
    const k = 0.8 + Math.random() * 0.7;
    s.set(k, k * (0.7 + Math.random() * 0.6), k);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
    col.setHSL(0.2 + Math.random() * 0.06, 0.35, 0.55 + Math.random() * 0.3);
    mesh.setColorAt(i, col);
  }
  mesh.receiveShadow = true;
  mesh.name = 'grass';
  mesh.userData.uniforms = uniforms;
  return mesh;
}

function makeTrees(count) {
  // low-poly pines: a trunk and three stacked cones
  const trunk = new THREE.CylinderGeometry(0.25, 0.38, 2.2, 6).translate(0, 1.1, 0);
  const cones = [
    new THREE.ConeGeometry(2.6, 3.6, 7).translate(0, 3.4, 0),
    new THREE.ConeGeometry(2.1, 3.2, 7).translate(0, 5.0, 0),
    new THREE.ConeGeometry(1.4, 2.8, 7).translate(0, 6.6, 0),
  ];
  const paint = (g, hex) => {
    const c = new THREE.Color(hex), n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g;
  };
  const geo = mergeGeometries([
    paint(trunk.toNonIndexed(), '#5b4130'),
    ...cones.map((g, i) => paint(g.toNonIndexed(), ['#2f5a33', '#356338', '#3b6c3d'][i])),
  ]);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.95 });
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const col = new THREE.Color();
  let placed = 0, tries = 0;
  while (placed < count && tries < count * 20) {
    tries++;
    const x = (Math.random() - 0.5) * 700, z = (Math.random() - 0.5) * 700;
    const r = Math.max(Math.abs(x) / FIELD.halfX, Math.abs(z) / FIELD.halfZ);
    if (r < 1.25) continue;
    // forests come in clumps
    if (fbm(x * 0.015 + 40, z * 0.015 - 12, 3) < 0.5) continue;
    p.set(x, heightAt(x, z) - 0.2, z);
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

function makeRocks(count) {
  const base = new THREE.IcosahedronGeometry(1, 1);
  const pos = base.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = 0.75 + 0.5 * hash(Math.round(v.x * 10), Math.round(v.y * 10 + v.z * 7));
    pos.setXYZ(i, v.x * k, v.y * k * 0.7, v.z * k);
  }
  base.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: '#8c877d', roughness: 0.95, flatShading: true });
  const mesh = new THREE.InstancedMesh(base, mat, count);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  const e = new THREE.Euler();
  for (let i = 0; i < count; i++) {
    const big = i < count * 0.4;
    const r = big ? 75 + Math.random() * 120 : 20 + Math.random() * 70;
    const a = Math.random() * Math.PI * 2;
    const x = Math.cos(a) * r * 1.4, z = Math.sin(a) * r;
    const k = big ? 1.5 + Math.random() * 3 : 0.25 + Math.random() * 0.5;
    p.set(x, heightAt(x, z) - k * 0.25, z);
    q.setFromEuler(e.set(Math.random(), Math.random() * 6, Math.random()));
    s.set(k * (0.8 + Math.random() * 0.6), k, k * (0.8 + Math.random() * 0.6));
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'rocks';
  return mesh;
}

/** Builds sky, light and land. Returns things the game loop needs. */
export function buildBattlefield(renderer, scene) {
  // sky and sunlight
  const sun = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 32), THREE.MathUtils.degToRad(215));
  const makeSky = () => {
    const sky = new Sky();
    sky.scale.setScalar(2500);
    const u = sky.material.uniforms;
    u.turbidity.value = 5;
    u.rayleigh.value = 1.4;
    u.mieCoefficient.value = 0.004;
    u.mieDirectionalG.value = 0.8;
    u.sunPosition.value.copy(sun);
    return sky;
  };
  scene.add(makeSky());

  // light the characters with the sky itself (soft, realistic shading)
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(makeSky());
  const env = pmrem.fromScene(envScene, 0, 0.1, 3000);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  scene.fog = new THREE.FogExp2('#b9cad6', 0.0032);

  const hemi = new THREE.HemisphereLight('#dbe9ff', '#5d5236', 0.55);
  scene.add(hemi);

  const light = new THREE.DirectionalLight('#fff1dc', 2.6);
  light.position.copy(sun).multiplyScalar(120);
  light.castShadow = true;
  light.shadow.mapSize.set(2048, 2048);
  const sc = light.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 60; sc.bottom = -60; sc.near = 10; sc.far = 320;
  light.shadow.bias = -0.0004;
  light.shadow.normalBias = 0.03;
  scene.add(light, light.target);

  scene.add(makeGround(renderer));
  const grass = makeGrass(14000);
  scene.add(grass);
  scene.add(makeTrees(420));
  scene.add(makeRocks(90));

  grass.userData.full = grass.count;
  return {
    update(time) { grass.userData.uniforms.uTime.value = time; },
    light,
    /** share: 0..1 of the grass tufts to draw */
    setGrass(share) { grass.count = Math.round(grass.userData.full * share); },
  };
}
