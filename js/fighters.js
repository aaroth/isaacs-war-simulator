// The four kinds of fighter: loading the models, team colours, animations.
// Models: KayKit Adventurers and Skeletons packs by Kay Lousberg (CC0), trimmed by tools/build_war_models.py.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TEAMS = {
  red: { name: 'Red team', color: '#c8302c', dark: '#7a1616', ring: '#ff4a3d' },
  blue: { name: 'Blue team', color: '#2d62d8', dark: '#16307a', ring: '#3d8bff' },
};
// colours for the pictures on the setup buttons, which belong to neither team
const NEUTRAL = { name: 'No team', color: '#8b8173', dark: '#4f4840', ring: '#d8d2c6' };
const PAINTS = { ...TEAMS, neutral: NEUTRAL };

// Texture swatches are an 8 x 4 grid; [column, row] counts from the top-left.
// Each recipe repaints some swatches, keeping their light-to-dark shading.
export const KINDS = {
  human: {
    label: 'Human', power: 'Sword and shield', file: 'human.glb',
    idle: 'Idle', walk: 'Walking_A', run: 'Running_A',
    attacks: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Stab'],
    hit: 'Hit_A', die: 'Death_A', cheer: 'Cheer',
    paint: (t) => [[0, 1, t.color], [2, 1, t.dark]],
  },
  zombie: {
    label: 'Zombie', power: 'Takes brains', file: 'zombie.glb',
    idle: 'Zombie_Idle', walk: 'Zombie_Walk', run: 'Zombie_Walk', runSpeed: 2.2,
    attacks: ['Zombie_Bite'],
    hit: 'Hit_B', die: 'Death_B', cheer: 'Taunt',
    paint: (t) => [
      [0, 0, '#8a9c72'], [5, 0, '#76885f'],            // greenish skin
      [1, 0, '#3c3a2c'],                               // matted hair
      [2, 0, '#e6e0b4'],                               // blank, staring eyes
      [0, 1, mix(t.color, '#5a5446', 0.35)],           // dirty team shirt
      [1, 1, mix(t.dark, '#4e4638', 0.4)],             // torn cape
      [3, 2, '#5e594c'], [5, 2, '#5a4a3a'],            // ragged trousers and gloves
    ],
  },
  vampire: {
    label: 'Vampire', power: 'Takes blood', file: 'vampire.glb',
    idle: 'Idle', walk: 'Walking_B', run: 'Running_B',
    attacks: ['Unarmed_Melee_Attack_Punch_A', 'Unarmed_Melee_Attack_Kick'],
    hit: 'Hit_A', die: 'Death_A', cheer: 'Taunt',
    paint: (t) => [
      [0, 0, '#e9e3ee'],                               // pale skin
      [0, 1, '#25212b'], [3, 2, '#1d1a22'],            // black coat and trousers
      [4, 0, '#3a3440'],
      [2, 0, '#c4141c'],                               // red eyes
      [2, 1, t.color],                                 // cape in team colour
    ],
  },
  skeleton: {
    label: 'Skeleton', power: 'Bow and arrows', file: 'skeleton.glb',
    idle: '2H_Ranged_Aiming', walk: 'Walking_D_Skeletons', run: 'Running_C',
    attacks: ['Bow_Shoot'], ranged: true,
    hit: 'Hit_B', die: 'Death_C_Skeletons', cheer: 'Cheer',
    paint: (t) => [[2, 2, t.dark]],                    // hood and cape
  },
};
export const KIND_ORDER = ['human', 'zombie', 'vampire', 'skeleton'];

function mix(a, b, t) {
  return '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}

// Three.js drops the dots from bone names: 'upperarm.l' becomes 'upperarml'.
const boneOf = (track) => track.name.slice(0, track.name.lastIndexOf('.'));

/**
 * Turns a clip into a zombie version: arms stretched out in front (swaying a little),
 * back hunched and head pushed up to look ahead. The arm pose is worked out from the rig's
 * rest pose and the body's lean at each moment, so the arms point ahead whatever the body does.
 */
function zombify(name, bodyClip, rig, lean) {
  rig.updateMatrixWorld(true);
  const V = THREE.Vector3, Q = THREE.Quaternion;
  const dur = bodyClip.duration;
  const xAxis = new V(1, 0, 0);
  const tracks = [];
  const byBone = {};
  // 1. body tracks, with the extra lean added to the back and head
  for (const t of bodyClip.tracks) {
    const bone = boneOf(t);
    let track = t;
    if (t.name.endsWith('.quaternion') && lean[bone] !== undefined) {
      const restQ = rig.getObjectByName(bone).getWorldQuaternion(new Q());
      const offset = restQ.clone().invert().multiply(new Q().setFromAxisAngle(xAxis, lean[bone])).multiply(restQ);
      const vals = t.values.slice();
      const q = new Q();
      for (let k = 0; k < vals.length; k += 4) q.fromArray(vals, k).multiply(offset).toArray(vals, k);
      track = new THREE.QuaternionKeyframeTrack(t.name, t.times.slice(), vals);
    }
    if (t.name.endsWith('.quaternion')) byBone[bone] = track;
    tracks.push(track);
  }
  const at = (bone, time) => {
    const tr = byBone[bone];
    if (!tr) return rig.getObjectByName(bone).quaternion.clone();
    return new Q().fromArray(tr.createInterpolant().evaluate(time));
  };
  // 2. arms: point them ahead, measured against the chest's real turn at that moment
  const armBones = new Set();
  const steps = 12;
  const chest = rig.getObjectByName('chest');
  const chain = [];
  for (let b = chest; b && b !== rig; b = b.parent) chain.unshift(b);
  for (const side of ['l', 'r']) {
    const upper = rig.getObjectByName('upperarm' + side);
    const lower = rig.getObjectByName('lowerarm' + side);
    const dir = lower.getWorldPosition(new V()).sub(upper.getWorldPosition(new V())).normalize();
    const boneQ = upper.getWorldQuaternion(new Q());
    const times = [], values = [];
    for (let i = 0; i <= steps; i++) {
      const time = (i / steps) * dur;
      const phase = (i / steps) * Math.PI * 2 + (side === 'l' ? 0 : Math.PI);
      const target = new V(side === 'l' ? 0.16 : -0.16, -0.05 + 0.08 * Math.sin(phase), 1).normalize();
      const chestQ = new Q();
      for (const b of chain) chestQ.multiply(at(b.name, time));
      const q = chestQ.invert().multiply(new Q().setFromUnitVectors(dir, target).multiply(boneQ));
      times.push(time);
      values.push(...q.toArray());
    }
    tracks.push(new THREE.QuaternionKeyframeTrack(upper.name + '.quaternion', times, values));
    armBones.add(upper.name);
    for (const n of ['lowerarm', 'wrist', 'hand']) {
      const b = rig.getObjectByName(n + side);
      tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', [0, dur], [...b.quaternion.toArray(), ...b.quaternion.toArray()]));
      armBones.add(b.name);
    }
  }
  const kept = tracks.filter((t, i) => !(armBones.has(boneOf(t)) && t.name.endsWith('.quaternion') && i < bodyClip.tracks.length));
  return new THREE.AnimationClip(name, dur, kept);
}

/** Small white fangs, fastened to the head bone just below the mouth. */
function addFangs(rig) {
  rig.updateMatrixWorld(true);
  const head = rig.getObjectByName('head');
  // a white swatch of the vampire's texture, so fangs share the body's material
  const u = 0.5 / 8, v = 2.5 / 4;
  for (const x of [-0.075, 0.075]) {
    const g = new THREE.ConeGeometry(0.03, 0.1, 6).rotateX(Math.PI);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v);
    const fang = new THREE.Mesh(g);
    fang.position.copy(head.worldToLocal(new THREE.Vector3(x, 1.41, 0.47)));
    fang.userData.useBodyMaterial = true;
    head.add(fang);
  }
}

/** Repaints swatches of a KayKit texture. */
function paintTexture(baseImage, swatches) {
  const w = baseImage.width, h = baseImage.height;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(baseImage, 0, 0);
  const cw = w / 8, ch = h / 4;
  for (const [col, row, hex] of swatches) {
    const x0 = Math.round(col * cw), y0 = Math.round(row * ch), sw = Math.round(cw), sh = Math.round(ch);
    const img = g.getImageData(x0, y0, sw, sh);
    const d = img.data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
    const avg = Math.max(1, sum / (d.length / 4));
    const c = new THREE.Color(hex);
    const tr = c.r * 255, tg = c.g * 255, tb = c.b * 255;
    for (let i = 0; i < d.length; i += 4) {
      const f = (0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2]) / avg;
      d[i] = Math.min(255, tr * f); d[i + 1] = Math.min(255, tg * f); d[i + 2] = Math.min(255, tb * f);
    }
    g.putImageData(img, x0, y0);
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.flipY = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A simple wooden longbow, built in the left hand's frame (limbs along y, bulging forward along z). */
function makeBow() {
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16 * 2 - 1;              // -1 .. 1 from bottom tip to top tip
    pts.push(new THREE.Vector3(0, t * 0.72, 0.16 * (1 - t * t) - 0.02 * Math.abs(t)));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  // wood, grip and string are one mesh with painted-on colours, so the bow is a single thing to draw
  const paint = (geo, color) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) arr.set([c.r, c.g, c.b], k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
    return g;
  };
  const woodGeo = paint(new THREE.TubeGeometry(curve, 24, 0.028, 6, false), '#6b4426');
  const gripGeo = paint(new THREE.CylinderGeometry(0.04, 0.04, 0.18, 8).translate(0, 0, 0.16), '#2b2420');
  const top = pts[16], bottom = pts[0];
  const stringGeo = paint(new THREE.CylinderGeometry(0.006, 0.006, top.distanceTo(bottom), 4)
    .translate((top.x + bottom.x) / 2, (top.y + bottom.y) / 2, (top.z + bottom.z) / 2), '#e8e2cf');
  const bow = new THREE.Mesh(
    mergeGeometries([woodGeo, gripGeo, stringGeo]),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
  );
  bow.name = 'Bow';
  // In the aiming pose the hand slot's +z points up and -y points at the enemy:
  // stand the bow upright with its belly towards the enemy, and put the grip in the palm.
  bow.rotation.x = Math.PI / 2;
  bow.position.set(0, 0.16, 0);
  return bow;
}

/**
 * Turns all body parts of a character into as few skinned meshes as possible (one per material),
 * so a hundred fighters stay quick to draw. Rigid parts (helmet, sword, shield, cape) are fastened
 * to the bone they hang from.
 */
function mergeParts(root) {
  root.updateMatrixWorld(true);
  const skinned = [];
  const rigid = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh) skinned.push(o);
    else if (o.isMesh && !o.userData.keepSeparate) rigid.push(o);
  });
  if (!skinned.length) return;
  const base = skinned[0];
  const skeleton = base.skeleton;
  const toLocal = new THREE.Matrix4().copy(base.matrixWorld).invert();
  const sample = base.geometry.attributes;
  const byMat = new Map();
  const add = (mat, geo) => {
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(geo);
  };
  const pick = (geo) => {
    const g = new THREE.BufferGeometry();
    for (const n of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(n, geo.attributes[n]);
    g.setIndex(geo.index);
    return g;
  };
  for (const m of skinned) add(m.material, pick(m.geometry));
  for (const m of rigid) {
    let bone = m.parent;
    while (bone && !skeleton.bones.includes(bone)) bone = bone.parent;
    if (!bone) continue;
    const idx = skeleton.bones.indexOf(bone);
    const geo = m.geometry.clone();
    geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, m.matrixWorld));
    const n = geo.attributes.position.count;
    const si = new sample.skinIndex.array.constructor(n * 4);
    const sw = new sample.skinWeight.array.constructor(n * 4);
    for (let i = 0; i < n; i++) { si[i * 4] = idx; sw[i * 4] = 1; }
    geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4, sample.skinIndex.normalized));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, sample.skinWeight.normalized));
    if (!geo.index) geo.setIndex([...Array(n).keys()]);
    add(m.userData.useBodyMaterial ? base.material : m.material, pick(geo));
  }
  const parent = base.parent;
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    if (!merged) throw new Error('could not merge character parts');
    const mesh = new THREE.SkinnedMesh(merged, mat);
    mesh.name = 'Body_' + mat.name;
    parent.add(mesh);
    mesh.bind(skeleton, base.bindMatrix);
  }
  for (const m of [...skinned, ...rigid]) m.removeFromParent();
}

export class FighterLibrary {
  constructor(manager) {
    this.loader = new GLTFLoader(manager);
    this.templates = {};
    this.materials = {};   // materials[kind][team]
    this.clips = {};
    this.arrow = null;
  }

  async load(basePath = 'models/') {
    const load = (f) => this.loader.loadAsync(basePath + f);
    const [anims, arrow, ...models] = await Promise.all([
      load('anims.glb'), load('arrow.glb'), ...KIND_ORDER.map((k) => load(KINDS[k].file)),
    ]);
    for (const c of anims.animations) this.clips[c.name] = c;
    const c = this.clips;
    c.Bow_Shoot = c['2H_Ranged_Shoot'];

    this.arrow = arrow.scene;
    this.arrow.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.fighterPart = true; } });

    const zombieRig = models[KIND_ORDER.indexOf('zombie')].scene;
    c.Zombie_Walk = zombify('Zombie_Walk', c.Walking_D_Skeletons, zombieRig, { head: -0.3 });
    c.Zombie_Idle = zombify('Zombie_Idle', c.Idle, zombieRig, { spine: 0.15, chest: 0.12, head: -0.25 });
    // grab and chomp: arms out, leaning in with the head down
    c.Zombie_Bite = zombify('Zombie_Bite', c.Unarmed_Melee_Attack_Punch_A, zombieRig, { spine: 0.3, chest: 0.25, head: 0.45 });

    KIND_ORDER.forEach((kind, i) => {
      const root = models[i].scene;
      if (kind === 'vampire') addFangs(root);
      if (kind === 'skeleton') {
        const hand = root.getObjectByName('handslotl');
        const bow = makeBow();
        bow.traverse((o) => { o.userData.keepSeparate = true; });
        hand.add(bow);
      }
      mergeParts(root);
      let baseMat = null;
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.fighterPart = true;   // the graphics setting turns these shadows on and off
        // a fixed ball around the whole fighter, so fighters off the screen are skipped when drawing
        if (o.isSkinnedMesh) o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 1.8);
        if (o.isSkinnedMesh && o.material.map && !baseMat) baseMat = o.material;
      });
      this.templates[kind] = root;
      this.materials[kind] = {};
      for (const [teamId, team] of Object.entries(PAINTS)) {
        const mat = baseMat.clone();
        mat.map = paintTexture(baseMat.map.image, KINDS[kind].paint(team));
        mat.roughness = 0.65;
        mat.userData.base = baseMat;
        this.materials[kind][teamId] = mat;
      }
    });
  }
}

const tmpV = new THREE.Vector3();

export class Fighter {
  /** ring: false leaves out the team ring (big armies draw all their rings together instead). */
  constructor(lib, kind, team, { ring: withRing = true } = {}) {
    this.lib = lib;
    this.kind = kind;
    this.team = team;
    this.info = KINDS[kind];
    this.group = new THREE.Group();
    this.model = SkeletonUtils.clone(lib.templates[kind]);
    const teamMat = lib.materials[kind][team];
    this.model.traverse((o) => {
      if (o.isMesh && o.material === teamMat.userData.base) o.material = teamMat;
    });
    if (lib.fighterShadows === false) this.model.traverse((o) => { if (o.userData.fighterPart) o.castShadow = false; });
    this.group.add(this.model);

    if (withRing) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62, 0.78, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: PAINTS[team].ring, transparent: true, opacity: 0.75, depthWrite: false }),
      );
      ring.position.y = 0.04;
      ring.renderOrder = 1;
      this.ring = ring;
      this.group.add(ring);
    } else {
      this.ring = { visible: true };   // stands in for the ring; the army's ring field draws it
    }

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    this.current = null;
    this.mixer.addEventListener('finished', (e) => this.onFinished && this.onFinished(e.action));
    this.hand = this.model.getObjectByName('handslotr');
  }

  action(name) {
    if (!this.actions[name]) {
      const clip = this.lib.clips[name];
      if (!clip) throw new Error('no animation ' + name);
      this.actions[name] = this.mixer.clipAction(clip);
    }
    return this.actions[name];
  }

  /** Plays an animation. once: play one time and stop on the last frame. */
  play(name, { once = false, fade = 0.25, speed = 1, restart = false } = {}) {
    const next = this.action(name);
    if (this.current === next && !restart) { next.timeScale = speed; return next; }
    next.reset();
    next.timeScale = speed;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = once;
    next.enabled = true;
    if (this.current && this.current !== next) next.crossFadeFrom(this.current, fade, false);
    next.play();
    this.current = next;
    return next;
  }

  /** Where the fighter's weapon hand is in the world. */
  handPosition(target = tmpV) {
    return this.hand.getWorldPosition(target);
  }

  update(dt) { this.mixer.update(dt); }
}

/**
 * Takes a picture of each kind of fighter for the setup buttons. Draws into the game's own
 * canvas (so the pictures get the same lighting and colours) and copies each one out.
 */
export function makePortraits(renderer, lib, environment) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2b241d');
  scene.environment = environment;
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight('#fff4e0', '#3a2f24', 1.2));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const cv = renderer.domElement;
  const camera = new THREE.PerspectiveCamera(24, cv.width / cv.height, 0.1, 50);
  camera.position.set(0, 1.75, 5.4);
  camera.lookAt(0, 1.3, 0);
  const out = {};
  const size = 160;
  for (const kind of KIND_ORDER) {
    const f = new Fighter(lib, kind, 'neutral');
    f.ring.visible = false;
    f.group.rotation.y = 0.45;
    f.play(KINDS[kind].idle, { fade: 0 });
    f.mixer.update(0.4);
    scene.add(f.group);
    renderer.render(scene, camera);
    // copy a square from the middle of the canvas
    const side = Math.min(cv.width, cv.height) * 0.62;
    const pic = document.createElement('canvas');
    pic.width = pic.height = size;
    pic.getContext('2d').drawImage(cv, (cv.width - side) / 2, (cv.height - side) / 2 - side * 0.1, side, side, 0, 0, size, size);
    out[kind] = pic.toDataURL('image/png');
    scene.remove(f.group);
  }
  return out;
}
