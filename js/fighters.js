// All the kinds of fighter: loading the models, team colours, animations.
// Models: KayKit Adventurers and Skeletons packs by Kay Lousberg (CC0), and Quaternius packs (CC0)
// from poly.pizza, trimmed by tools/build_war_models.py. Birds and the phoenix are built here from shapes.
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
  // ---- the new mobs (milestone 5: how they look and move) ----------------------------------
  king: {
    label: 'King', power: 'Summons knights', file: 'king.glb', scale: 1.12, extras: 'king',
    idle: 'Idle', walk: 'Walking_A', run: 'Running_A',
    attacks: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'], special: 'Spellcast_Summon',
    hit: 'Hit_A', die: 'Death_A', cheer: 'Cheer',
    paint: (t) => [
      [7, 0, t.color],                                 // royal cape in team colour
      [6, 0, '#4b2266'], [3, 2, '#3a2450'],            // purple robe and trousers
      [0, 1, '#d6a83c'], [1, 1, '#c99a30'],            // gold
      [2, 1, '#f4efe6'],                               // white fur trim
    ],
  },
  gunman: {
    label: 'Gunman', power: 'Shoots guns', file: 'gunman.glb', extras: 'gun',
    idle: '1H_Ranged_Aiming', walk: 'Walking_B', run: 'Running_B',
    attacks: ['1H_Ranged_Shoot'], ranged: true, special: '1H_Ranged_Reload',
    hit: 'Hit_A', die: 'Death_B', cheer: 'Cheer',
    paint: (t) => [
      [1, 1, t.color],                                 // hood and cloak in team colour
      [0, 1, '#6b4a2e'],                               // brown leather jacket
      [5, 2, '#3a2a20'],                               // dark gloves
      [3, 2, '#2f3846'],                               // dark trousers
    ],
  },
  god: {
    label: 'God', power: 'Flies, smites, summons', file: 'god.glb', scale: 1.15, fly: 1.4, extras: 'halo', glow: 0.35,
    idle: 'Spellcasting', walk: 'Jump_Idle', run: 'Jump_Idle', runSpeed: 1,
    attacks: ['Spellcast_Shoot'], special: 'Spellcast_Summon',
    hit: 'Hit_B', die: 'Death_A', cheer: 'Spellcast_Raise',
    paint: (t) => [
      [0, 1, '#f6f2ea'], [3, 2, '#efe9dc'], [7, 1, '#efe3c4'],   // shining white robes
      [2, 1, '#f0c040'], [4, 0, '#e6b43a'], [5, 0, '#e6b43a'],   // gold cape and trim
      [1, 0, '#f1efe9'],                                         // white hair and beard
      [2, 2, t.color],                                           // team sash
    ],
  },
  pirate: {
    label: 'Pirate', power: 'Cutlass and bombs', file: 'pirate.glb', extras: 'pirate',
    idle: 'Idle_Combat', walk: 'Walking_B', run: 'Running_A',
    attacks: ['1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Chop'], special: 'Throw',
    hit: 'Hit_A', die: 'Death_A', cheer: 'Cheer',
    paint: (t) => [
      [0, 1, '#efe6d2'],                               // white shirt
      [1, 1, t.color],                                 // coat tails in team colour
      [3, 2, '#2b3550'], [5, 2, '#3a2a20'],            // dark trousers and boots
    ],
  },
  spearman: {
    label: 'Spear man', power: 'Long spear', file: 'spearman.glb', extras: 'spear',
    idle: 'Idle_Combat', walk: 'Walking_A', run: 'Running_A',
    attacks: ['1H_Melee_Attack_Stab'],
    hit: 'Hit_A', die: 'Death_A', cheer: 'Cheer',
    paint: (t) => [
      [3, 0, '#c38c40'],                               // bronze armour and helmet
      [0, 1, t.color], [2, 1, t.dark],                 // team tunic
      [3, 1, t.color], [5, 1, '#d8a648'],              // team shield with a gold edge
    ],
  },
  dog: {
    label: 'Attack dog', power: 'Bites', body: 'creature', file: 'dog.glb', height: 1.3, extras: 'collar',
    idle: 'Idle', walk: 'Walk', run: 'Gallop', runSpeed: 1.1,
    attacks: ['Attack'], hit: 'Idle_HitReact_Left', die: 'Death', cheer: 'Gallop_Jump',
    colors: () => ({ Material: '#1c1816', 'Material.001': '#a5652e', 'Material.003': '#c8874a' }),   // black and tan
  },
  gorilla: {
    label: 'Gorilla', power: 'Strong punch', body: 'creature', file: 'gorilla.glb', height: 2.7,
    idle: 'Idle', walk: 'Walk', run: 'Run',
    attacks: ['Punch'], hit: 'HitReact', die: 'Death', cheer: 'Yes',
    colors: () => ({ Yeti_Main: '#34302f', Yeti_Secondary: '#5e534b', Tongue: '#8a3a3a' }),
  },
  monkey: {
    label: 'Monkey', power: 'Climbs trees, throws coconuts', body: 'creature', file: 'monkey.glb', height: 1.4,
    idle: 'Idle', walk: 'Walk', run: 'Run',
    attacks: ['Punch'], special: 'No', throw: 'Weapon', tease: ['Yes', 'No', 'Wave'],
    hit: 'HitReact', die: 'Death', cheer: 'Jump',
    colors: () => ({ Monkroose_Main: '#7a4a26', Monkroose_Ears: '#e2b48c', Monkroose_Secondary: '#e8c39b' }),
  },
  dinosaur: {
    label: 'Dinosaur', power: 'Huge bite', body: 'creature', file: 'dinosaur.glb', height: 4.4,
    idle: 'TRex_Idle', walk: 'TRex_Walk', run: 'TRex_Run',
    attacks: ['TRex_Attack'], hit: null, die: 'TRex_Death', cheer: 'TRex_Jump',
    colors: () => ({ Green: '#3d6a32', LightGreen: '#7aa456', LightYellow: '#e0c77e' }),
  },
  dragon: {
    label: 'Dragon', power: 'Breathes fire', body: 'creature', file: 'dragon.glb', height: 4.0, fly: 3.0,
    idle: 'Flying_Idle', walk: 'Flying_Idle', run: 'Fast_Flying',
    attacks: ['Headbutt'], special: 'Punch',
    hit: 'HitReact', die: 'Death', cheer: 'Yes',
    colors: () => ({}),
  },
  icegiant: {
    label: 'Ice giant', power: 'Freezing punch', body: 'creature', file: 'icegiant.glb', height: 5.8,
    idle: 'Idle', walk: 'Walk', run: 'Run', runSpeed: 0.8,
    attacks: ['Attack'], hit: 'HitRecieve', die: 'Death', cheer: 'Jump',
    colors: () => ({ Atlas: '#d4ecff' }), icy: true,
  },
  tank: {
    label: 'Tank', power: 'Big cannon', body: 'tank', file: 'tank.glb', length: 4.8,
    idle: 'Tank_Idle', walk: 'Tank_Drive', run: 'Tank_Drive',
    attacks: ['Tank_Shoot'], ranged: true,
    hit: 'Tank_Hit', die: 'Tank_Death', cheer: 'Tank_Cheer',
    colors: (t) => ({ Tank_Main: t.color, Tank_Main2: mix(t.color, '#ffffff', 0.15), Grey: '#5d6066' }),
  },
  bird: {
    label: 'Birds', power: 'Fly and peck', body: 'bird', fly: 1.6, size: 1,
    idle: 'Bird_Hover', walk: 'Bird_Fly', run: 'Bird_Fly',
    attacks: ['Bird_Peck'], hit: 'Bird_Hit', die: 'Bird_Death', cheer: 'Bird_Cheer',
    colors: (t) => ({ bird_body: t.color, bird_belly: '#f1e6d0', bird_wing: t.dark, bird_beak: '#f2b632', bird_eye: '#151515' }),
  },
  phoenix: {
    label: 'Phoenix', power: 'Fire and a ring of fire', body: 'phoenix', fly: 2.6, size: 2.3,
    idle: 'Bird_Hover', walk: 'Bird_Fly', run: 'Bird_Fly',
    attacks: ['Bird_Shoot'], ranged: true, special: 'Bird_Ring',
    hit: 'Bird_Hit', die: 'Bird_Death', cheer: 'Bird_Cheer',
    colors: (t) => ({
      bird_body: '#ff6a12', bird_belly: '#ffd04a', bird_wing: '#e8361e', bird_tail: '#ffb21a',
      bird_beak: '#ffe08a', bird_eye: '#151515', bird_crest: t.ring,
    }),
  },
};
// Every kind that can go on the battlefield, cheapest first (Isaac's own characters are added at the end).
export const KIND_ORDER = [
  'bird', 'human', 'skeleton', 'monkey', 'zombie', 'gorilla', 'vampire', 'dinosaur', 'dog', 'gunman', 'spearman',
  'tank', 'king', 'dragon', 'icegiant', 'pirate', 'god', 'phoenix',
];
// Isaac's tier list, strongest first.
export const TIERS = [
  { name: 'S', kinds: ['god', 'phoenix'] },
  { name: 'A++', kinds: ['tank', 'king', 'dragon', 'icegiant', 'pirate'] },
  { name: 'A+', kinds: ['dinosaur', 'dog', 'gunman', 'spearman'] },
  { name: 'A', kinds: ['gorilla', 'vampire'] },
  { name: 'B', kinds: ['monkey', 'zombie'] },
  { name: 'C', kinds: ['skeleton'] },
  { name: 'D', kinds: ['human'] },
  { name: 'F', kinds: ['bird'] },
];
export const ALL_KINDS = TIERS.flatMap((t) => t.kinds);
for (const t of TIERS) for (const k of t.kinds) KINDS[k].tier = t.name;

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

// ---- extra pieces for the new mobs ----------------------------------------------------------

/** Puts every vertex of a shape in one colour (for pieces drawn with vertex colours). */
function solid(geo, color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) arr.set([c.r, c.g, c.b], k * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(name)) g.deleteAttribute(name);
  return g;
}
const vcMat = (opts = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, ...opts });

/** A chunky cartoon pistol, built in the right hand's frame (barrel along -y, like the bow). */
function makeGun() {
  const parts = [
    solid(new THREE.BoxGeometry(0.09, 0.42, 0.12).translate(0, -0.2, 0.1), '#8d96a3'),         // barrel and slide
    solid(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 8).translate(0, -0.43, 0.12), '#1d1f23'), // muzzle
    solid(new THREE.BoxGeometry(0.08, 0.1, 0.2).translate(0, 0.02, 0.0).rotateX(0.25), '#6b4426'),  // wooden grip
    solid(new THREE.BoxGeometry(0.03, 0.08, 0.06).translate(0, -0.05, 0.03), '#1d1f23'),        // trigger guard
    solid(new THREE.BoxGeometry(0.02, 0.04, 0.03).translate(0, -0.36, 0.175), '#d6b04a'),       // gold sight
  ];
  const gun = new THREE.Mesh(mergeGeometries(parts), vcMat({ metalness: 0.3 }));
  gun.name = 'Gun';
  gun.scale.setScalar(1.35);
  gun.rotation.x = Math.PI / 2;
  gun.position.set(0, 0.05, 0.02);
  return gun;
}

/** A gold sceptre with a red jewel, for the king's right hand. */
function makeSceptre() {
  const parts = [
    solid(new THREE.CylinderGeometry(0.035, 0.03, 0.9, 8).translate(0, 0.25, 0), '#d6a83c'),
    solid(new THREE.SphereGeometry(0.09, 12, 8).translate(0, 0.74, 0), '#c8202a'),
    solid(new THREE.TorusGeometry(0.075, 0.02, 6, 12).rotateX(Math.PI / 2).translate(0, 0.66, 0), '#f0c850'),
  ];
  const s = new THREE.Mesh(mergeGeometries(parts), vcMat({ metalness: 0.5, roughness: 0.35 }));
  s.name = 'Sceptre';
  s.rotation.x = Math.PI / 2;
  return s;
}

/** A curved pirate cutlass with a gold guard, in the right hand's frame (blade along +y). */
function makeCutlass() {
  const pts = [];
  for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(0.05 * t * t, t * 0.85)); }
  const blade = new THREE.Shape();
  blade.moveTo(-0.045, 0);
  for (const p of pts) blade.lineTo(-0.045 + p.x * 2.2, p.y);
  blade.lineTo(0.03 + 0.11, 0.8);
  for (let i = pts.length - 1; i >= 0; i--) blade.lineTo(0.045 + pts[i].x * 1.2, pts[i].y * 0.97);
  const parts = [
    solid(new THREE.ExtrudeGeometry(blade, { depth: 0.015, bevelEnabled: false }).translate(0, 0.12, -0.0075), '#d9dee6'),
    solid(new THREE.TorusGeometry(0.08, 0.018, 6, 12, Math.PI).rotateY(Math.PI / 2).translate(0, 0.1, 0.0), '#e0b440'),
    solid(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 8).translate(0, 0.0, 0), '#4a2c18'),
  ];
  const c = new THREE.Mesh(mergeGeometries(parts), vcMat({ metalness: 0.5, roughness: 0.35 }));
  c.name = 'Cutlass';
  return c;
}

/** A black pirate hat with three corners and a gold band. */
function makeTricorn() {
  const parts = [
    solid(new THREE.CylinderGeometry(0.82, 0.85, 0.08, 3).rotateY(Math.PI), '#1c1a1c'),
    solid(new THREE.CylinderGeometry(0.42, 0.5, 0.36, 14).translate(0, 0.2, 0), '#242126'),
    solid(new THREE.CylinderGeometry(0.505, 0.505, 0.07, 14).translate(0, 0.06, 0), '#d9ad3c'),
    solid(new THREE.SphereGeometry(0.09, 10, 8).scale(1, 1, 0.4).translate(0, 0.22, 0.47), '#f2efe6'),   // a white badge
  ];
  const h = new THREE.Mesh(mergeGeometries(parts), vcMat({ roughness: 0.8 }));
  h.name = 'Tricorn';
  return h;
}

/** A long spear: wooden shaft and a steel point, in the right hand's frame. */
function makeSpear() {
  const parts = [
    solid(new THREE.CylinderGeometry(0.03, 0.03, 2.6, 8).translate(0, 0.55, 0), '#7a5130'),
    solid(new THREE.ConeGeometry(0.075, 0.32, 8).scale(1, 1, 0.45).translate(0, 2.0, 0), '#dfe4ea'),
    solid(new THREE.CylinderGeometry(0.045, 0.04, 0.08, 8).translate(0, 1.84, 0), '#c38c40'),
  ];
  const sp = new THREE.Mesh(mergeGeometries(parts), vcMat({ metalness: 0.3, roughness: 0.5 }));
  sp.name = 'Spear';
  return sp;
}

/** A glowing gold ring that floats over God's head. */
function makeHalo() {
  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(0.34, 0.045, 8, 32).rotateX(Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: '#ffd75e', emissive: '#ffc93a', emissiveIntensity: 1.4, roughness: 0.4 }),
  );
  halo.name = 'Halo';
  return halo;
}

/** A team-coloured collar with a gold tag, fastened to the dog's neck. */
function makeCollar() {
  const collar = new THREE.Group();
  const band = new THREE.Mesh(new THREE.TorusGeometry(1, 0.22, 6, 16), new THREE.MeshStandardMaterial({ roughness: 0.6 }));
  band.name = 'CollarBand';
  band.userData.teamColor = true;
  const tag = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.08, 10).rotateX(Math.PI / 2).translate(0, -1.25, 0),
    new THREE.MeshStandardMaterial({ color: '#e8c04a', metalness: 0.6, roughness: 0.3 }));
  collar.add(band, tag);
  return collar;
}

// ---- birds and the phoenix, built from shapes so their wings can flap ----------------------

function wingShape(span, depth) {
  const s = new THREE.Shape();
  s.moveTo(0, -depth * 0.45);
  s.lineTo(span * 0.55, -depth * 0.55);
  s.lineTo(span, -depth * 0.15);
  s.lineTo(span * 0.9, depth * 0.2);
  s.lineTo(span * 0.35, depth * 0.5);
  s.lineTo(0, depth * 0.45);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: false });
  g.translate(0, 0, -0.0175);
  g.rotateX(Math.PI / 2);         // lie flat: span along +x, depth along z
  return g;
}

/** A cartoon bird facing +z, about 0.9 long. phoenix: bigger tail, a crest, and glowing feathers. */
function makeBird(phoenix) {
  const mats = {};
  const mat = (name) => {
    if (!mats[name]) {
      mats[name] = new THREE.MeshStandardMaterial({ roughness: 0.7, flatShading: true, side: THREE.DoubleSide });
      mats[name].name = name;
    }
    return mats[name];
  };
  const root = new THREE.Group();
  root.name = 'birdRoot';
  const body = new THREE.Group();
  body.name = 'birdBody';
  root.add(body);
  const add = (geo, m, parent = body) => { const mesh = new THREE.Mesh(geo, mat(m)); parent.add(mesh); return mesh; };
  add(new THREE.SphereGeometry(1, 14, 10).scale(0.26, 0.24, 0.42), 'bird_body');
  add(new THREE.SphereGeometry(1, 12, 8).scale(0.2, 0.16, 0.3).translate(0, -0.08, 0.06), 'bird_belly');
  add(new THREE.SphereGeometry(0.19, 12, 10).translate(0, 0.17, 0.36), 'bird_body');
  add(new THREE.ConeGeometry(0.065, 0.2, 8).rotateX(Math.PI / 2).translate(0, 0.14, 0.6), 'bird_beak');
  for (const x of [-0.1, 0.1]) add(new THREE.SphereGeometry(0.035, 8, 6).translate(x, 0.22, 0.48), 'bird_eye');
  const tailMat = phoenix ? 'bird_tail' : 'bird_wing';
  if (phoenix) {
    // three long flame feathers and a crest
    [-0.35, 0, 0.35].forEach((a, i) => {
      const len = i === 1 ? 1.0 : 0.75;
      add(new THREE.ConeGeometry(0.13, len, 6).rotateX(-Math.PI / 2 - 0.25).scale(1.2, 0.45, 1)
        .translate(0, 0.02 - len * 0.12, -0.34 - len / 2).rotateY(a), tailMat);
    });
    [-0.06, 0, 0.06].forEach((x, i) => add(new THREE.ConeGeometry(0.03, 0.2 - Math.abs(i - 1) * 0.05, 5)
      .rotateX(-0.5).translate(x, 0.38, 0.3), 'bird_crest'));
  } else {
    add(new THREE.BoxGeometry(0.22, 0.03, 0.3).rotateX(-0.3).translate(0, 0.04, -0.47), tailMat);
  }
  for (const side of [1, -1]) {
    const pivot = new THREE.Group();
    pivot.name = side > 0 ? 'wingL' : 'wingR';
    pivot.position.set(0.2 * side, 0.08, 0.02);
    body.add(pivot);
    const g = wingShape(phoenix ? 0.75 : 0.62, phoenix ? 0.42 : 0.34);
    if (side < 0) { g.scale(-1, 1, 1); g.computeVertexNormals(); }
    add(g, 'bird_wing', pivot);
  }
  return root;
}

// Animations as keyframes on the bird's named parts.
const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
function rotTrack(node, axis, times, angles) {
  const q = new THREE.Quaternion();
  const vals = [];
  for (const a of angles) vals.push(...q.setFromAxisAngle(AX[axis], a).toArray());
  return new THREE.QuaternionKeyframeTrack(node + '.quaternion', times, vals);
}
function posTrack(node, times, points) {
  return new THREE.VectorKeyframeTrack(node + '.position', times, points.flat());
}
function flapTracks(period, dur, up = 0.95, down = -0.5) {
  const times = [], l = [], r = [];
  for (let t = 0; t <= dur + 1e-6; t += period / 2) {
    const k = Math.round(t / (period / 2));
    times.push(t);
    const a = k % 2 === 0 ? up : down;
    l.push(a); r.push(-a);
  }
  return [rotTrack('wingL', 'z', times, l), rotTrack('wingR', 'z', times, r)];
}

function birdClips(phoenix) {
  const P = phoenix ? 1.6 : 1;               // a phoenix flaps more slowly
  const clips = {};
  const clip = (name, dur, tracks) => { clips[name] = new THREE.AnimationClip(name, dur, tracks); };
  clip('Bird_Hover', 0.8 * P, [
    ...flapTracks(0.4 * P, 0.8 * P, 0.8, -0.35),
    posTrack('birdBody', [0, 0.4 * P, 0.8 * P], [[0, 0, 0], [0, 0.08, 0], [0, 0, 0]]),
  ]);
  clip('Bird_Fly', 0.56 * P, [
    ...flapTracks(0.28 * P, 0.56 * P),
    rotTrack('birdBody', 'x', [0, 0.56 * P], [0.15, 0.15]),
    posTrack('birdBody', [0, 0.14 * P, 0.28 * P, 0.42 * P, 0.56 * P], [[0, 0, 0], [0, 0.06, 0], [0, 0, 0], [0, 0.06, 0], [0, 0, 0]]),
  ]);
  clip('Bird_Peck', 0.6, [
    ...flapTracks(0.2, 0.6, 1.0, -0.2),
    rotTrack('birdBody', 'x', [0, 0.2, 0.3, 0.6], [0, 0.7, 0.7, 0]),
    posTrack('birdBody', [0, 0.2, 0.3, 0.6], [[0, 0, 0], [0, -0.35, 0.45], [0, -0.35, 0.45], [0, 0, 0]]),
  ]);
  clip('Bird_Shoot', 0.9, [
    ...flapTracks(0.3, 0.9, 1.1, -0.1),
    rotTrack('birdBody', 'x', [0, 0.3, 0.45, 0.9], [0, -0.5, 0.3, 0]),
    posTrack('birdBody', [0, 0.3, 0.45, 0.9], [[0, 0, 0], [0, 0.2, -0.3], [0, 0, 0.2], [0, 0, 0]]),
  ]);
  clip('Bird_Ring', 1.4, [
    rotTrack('wingL', 'z', [0, 1.4], [0.15, 0.15]), rotTrack('wingR', 'z', [0, 1.4], [-0.15, -0.15]),
    rotTrack('birdBody', 'y', [0, 0.35, 0.7, 1.05, 1.4], [0, Math.PI / 2, Math.PI, Math.PI * 1.5, Math.PI * 2]),
    posTrack('birdBody', [0, 0.7, 1.4], [[0, 0, 0], [0, 0.5, 0], [0, 0, 0]]),
  ]);
  clip('Bird_Hit', 0.4, [
    ...flapTracks(0.2, 0.4, 1.0, -0.6),
    rotTrack('birdBody', 'z', [0, 0.1, 0.2, 0.3, 0.4], [0, 0.5, -0.4, 0.2, 0]),
  ]);
  clip('Bird_Death', 1.0, [
    rotTrack('wingL', 'z', [0, 0.3, 1.0], [0.6, -0.2, -0.1]), rotTrack('wingR', 'z', [0, 0.3, 1.0], [-0.6, 0.2, 0.1]),
    rotTrack('birdBody', 'z', [0, 0.6, 1.0], [0, 1.2, 1.45]),
    posTrack('birdBody', [0, 1.0], [[0, 0, 0], [0, 0.1, 0]]),
  ]);
  clip('Bird_Cheer', 1.0 * P, [
    ...flapTracks(0.25 * P, 1.0 * P),
    rotTrack('birdBody', 'x', [0, 0.25 * P, 0.5 * P, 0.75 * P, 1.0 * P], [0, -Math.PI / 2, -Math.PI, -Math.PI * 1.5, -Math.PI * 2]),
    posTrack('birdBody', [0, 0.5 * P, 1.0 * P], [[0, 0, 0], [0, 0.4, 0], [0, 0, 0]]),
  ]);
  return clips;
}

function tankClips() {
  const clips = {};
  const clip = (name, dur, tracks) => { clips[name] = new THREE.AnimationClip(name, dur, tracks); };
  clip('Tank_Idle', 0.24, [posTrack('tankBody', [0, 0.06, 0.12, 0.18, 0.24], [[0, 0, 0], [0, 0.015, 0], [0, 0, 0], [0, 0.012, 0], [0, 0, 0]])]);
  clip('Tank_Drive', 0.5, [
    posTrack('tankBody', [0, 0.125, 0.25, 0.375, 0.5], [[0, 0, 0], [0, 0.05, 0], [0, 0, 0], [0, 0.04, 0], [0, 0, 0]]),
    rotTrack('tankBody', 'x', [0, 0.25, 0.5], [0, -0.02, 0]),
  ]);
  clip('Tank_Shoot', 0.9, [
    posTrack('tankBody', [0, 0.05, 0.6, 0.9], [[0, 0, 0], [0, 0.06, -0.45], [0, 0, 0], [0, 0, 0]]),
    rotTrack('tankBody', 'x', [0, 0.05, 0.4, 0.9], [0, -0.1, 0.02, 0]),
  ]);
  clip('Tank_Hit', 0.4, [rotTrack('tankBody', 'z', [0, 0.08, 0.16, 0.24, 0.4], [0, 0.07, -0.06, 0.03, 0])]);
  clip('Tank_Death', 1.2, [
    rotTrack('tankBody', 'z', [0, 0.5, 1.2], [0, 0.3, 0.32]),
    posTrack('tankBody', [0, 0.25, 1.2], [[0, 0, 0], [0, 0.35, 0], [0, -0.35, 0]]),
  ]);
  clip('Tank_Cheer', 1.0, [
    posTrack('tankBody', [0, 0.2, 0.4, 0.6, 0.8, 1.0], [[0, 0, 0], [0, 0.5, 0], [0, 0, 0], [0, 0.5, 0], [0, 0, 0], [0, 0, 0]]),
    rotTrack('tankBody', 'y', [0, 0.4, 0.6, 1.0], [0, 0.25, -0.25, 0]),
  ]);
  return clips;
}

/** Wraps a model so it stands on the ground at the right size, and returns the wrapper. */
function fitToSize(model, { height, length, turn = 0 }) {
  const holder = new THREE.Group();
  const inner = new THREE.Group();
  inner.add(model);
  inner.rotation.y = turn;
  holder.add(inner);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner, true);
  const size = box.getSize(new THREE.Vector3());
  const s = height ? height / size.y : length / Math.max(size.x, size.z);
  inner.scale.setScalar(s);
  inner.position.set(-(box.min.x + box.max.x) / 2 * s, -box.min.y * s, -(box.min.z + box.max.z) / 2 * s);
  return holder;
}

/** Fastens a loose piece to the bone it should move with, at a spot measured in world units. */
function fasten(rig, boneName, piece, worldPos, worldScale = 1) {
  rig.updateMatrixWorld(true);
  const bone = rig.getObjectByName(boneName);
  if (!bone) throw new Error('no bone ' + boneName);
  const boneScale = bone.getWorldScale(new THREE.Vector3()).x;
  const holder = new THREE.Group();
  holder.position.copy(bone.worldToLocal(worldPos.clone()));
  holder.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert());
  holder.scale.setScalar(worldScale / boneScale);
  holder.add(piece);
  bone.add(holder);
  return holder;
}

export class FighterLibrary {
  constructor(manager) {
    this.loader = new GLTFLoader(manager);
    this.templates = {};
    this.swaps = {};        // swaps[kind][team]: Map from the model's own material to the team's one
    this.clips = {};        // clips shared by all the KayKit characters
    this.kindClips = {};    // clips that belong to one kind only
    this.tops = {};         // how high above the ground the top of each kind is
    this.lengths = {};      // how long or wide each kind is
    this.arrow = null;
  }

  /** How big the team ring under a kind is (1 for a person). */
  ringSize(kind) {
    const info = KINDS[kind];
    return info.ring || Math.max(1, Math.min(2.6, (this.tops[kind] - (info.fly || 0)) / 2.4 + (info.length ? 0.6 : 0)));
  }

  /** Finds an animation for a kind (its own first, then the shared ones). */
  clip(kind, name) {
    return (this.kindClips[kind] && this.kindClips[kind][name]) || this.clips[name];
  }

  async load(basePath = 'models/') {
    const load = (f) => this.loader.loadAsync(basePath + f);
    const files = [...new Set(ALL_KINDS.map((k) => KINDS[k].file).filter(Boolean))];
    const [anims, arrow, crown, ...models] = await Promise.all([
      load('anims.glb'), load('arrow.glb'), load('crown.glb'), ...files.map(load),
    ]);
    const byFile = Object.fromEntries(files.map((f, i) => [f, models[i]]));
    for (const c of anims.animations) this.clips[c.name] = c;
    const c = this.clips;
    c.Bow_Shoot = c['2H_Ranged_Shoot'];

    this.arrow = arrow.scene;
    this.arrow.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.userData.fighterPart = true; } });

    const zombieRig = byFile['zombie.glb'].scene;
    c.Zombie_Walk = zombify('Zombie_Walk', c.Walking_D_Skeletons, zombieRig, { head: -0.3 });
    c.Zombie_Idle = zombify('Zombie_Idle', c.Idle, zombieRig, { spine: 0.15, chest: 0.12, head: -0.25 });
    // grab and chomp: arms out, leaning in with the head down
    c.Zombie_Bite = zombify('Zombie_Bite', c.Unarmed_Melee_Attack_Punch_A, zombieRig, { spine: 0.3, chest: 0.25, head: 0.45 });

    for (const kind of ALL_KINDS) {
      const info = KINDS[kind];
      const body = info.body || 'kaykit';
      let root;
      if (body === 'kaykit') root = this.buildKayKit(kind, byFile[info.file].scene, crown.scene);
      else if (body === 'creature') {
        const gltf = byFile[info.file];
        this.kindClips[kind] = Object.fromEntries(gltf.animations.map((a) => [a.name, a]));
        root = fitToSize(gltf.scene, { height: info.height, turn: info.turn || 0 });
        if (info.extras === 'collar') this.addCollar(root);
      } else if (body === 'tank') {
        const tankBody = new THREE.Group();
        tankBody.name = 'tankBody';
        tankBody.add(fitToSize(byFile[info.file].scene, { length: info.length, turn: info.turn || 0 }));
        root = new THREE.Group();
        root.add(tankBody);
        this.kindClips[kind] = tankClips();
      } else {
        const phoenix = body === 'phoenix';
        root = new THREE.Group();
        const bird = makeBird(phoenix);
        bird.scale.setScalar(info.size);
        bird.position.y = 0.3 * info.size;     // resting on its belly when it lands
        root.add(bird);
        this.kindClips[kind] = birdClips(phoenix);
      }
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root, true);
      this.tops[kind] = box.max.y + (info.fly || 0);
      this.lengths[kind] = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
      const radius = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z) * 0.75 + 0.3;
      const centre = box.getCenter(new THREE.Vector3());
      root.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true;
        o.receiveShadow = true;
        o.userData.fighterPart = true;   // the graphics setting turns these shadows on and off
        // a fixed ball around the whole fighter, so fighters off the screen are skipped when drawing
        if (o.isSkinnedMesh) {
          const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
          const s = new THREE.Sphere(centre.clone(), radius);
          o.boundingSphere = s.applyMatrix4(inv);
        }
      });
      this.templates[kind] = root;
      this.makeTeamMaterials(kind, root);
    }
  }

  buildKayKit(kind, root, crownScene) {
    const info = KINDS[kind];
    if (kind === 'vampire') addFangs(root);
    if (kind === 'skeleton') {
      const bow = makeBow();
      bow.traverse((o) => { o.userData.keepSeparate = true; });
      root.getObjectByName('handslotl').add(bow);
    }
    if (info.extras === 'gun') {
      const gun = makeGun();
      gun.userData.keepSeparate = true;
      root.getObjectByName('handslotr').add(gun);
    }
    if (info.extras === 'king') {
      const sceptre = makeSceptre();
      sceptre.userData.keepSeparate = true;
      root.getObjectByName('handslotr').add(sceptre);
      const crown = crownScene.clone(true);
      crown.traverse((o) => { if (o.isMesh) o.userData.keepSeparate = true; });
      const fitted = fitToSize(crown, { length: 0.62 });
      fasten(root, 'head', fitted, new THREE.Vector3(0, 2.02, 0.02));
    }
    if (info.extras === 'pirate') {
      const cutlass = makeCutlass();
      cutlass.userData.keepSeparate = true;
      root.getObjectByName('handslotr').add(cutlass);
      const hat = makeTricorn();
      hat.userData.keepSeparate = true;
      fasten(root, 'head', hat, new THREE.Vector3(0, 1.86, 0));
    }
    if (info.extras === 'spear') {
      const spear = makeSpear();
      spear.userData.keepSeparate = true;
      root.getObjectByName('handslotr').add(spear);
    }
    if (info.extras === 'halo') {
      const halo = makeHalo();
      halo.userData.keepSeparate = true;
      fasten(root, 'head', halo, new THREE.Vector3(0, 2.25, -0.05));
    }
    mergeParts(root);
    const holder = new THREE.Group();
    holder.add(root);
    holder.scale.setScalar(info.scale || 1);
    return holder;
  }

  addCollar(root) {
    root.updateMatrixWorld(true);
    const neck = root.getObjectByName('Neck2') || root.getObjectByName('Neck1');
    const p = neck.getWorldPosition(new THREE.Vector3());
    const collar = makeCollar();
    collar.rotation.x = -0.9;
    collar.traverse((o) => { if (o.isMesh) o.userData.keepSeparate = true; });
    fasten(root, neck.name, collar, p, 0.16);
  }

  /** Makes each team's copy of the materials that change with the team. */
  makeTeamMaterials(kind, root) {
    const info = KINDS[kind];
    const own = new Set();
    root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) own.add(m); });
    this.swaps[kind] = {};
    for (const [teamId, team] of Object.entries(PAINTS)) {
      const swap = new Map();
      if (info.paint) {
        for (const base of own) {
          if (!base.map) continue;
          const mat = base.clone();
          mat.map = paintTexture(base.map.image, info.paint(team));
          mat.roughness = 0.65;
          if (info.glow) { mat.emissive = new THREE.Color('#ffffff'); mat.emissiveMap = mat.map; mat.emissiveIntensity = info.glow; }
          swap.set(base, mat);
        }
      } else {
        const colors = info.colors ? info.colors(team) : {};
        for (const base of own) {
          const hex = colors[base.name];
          if (!hex) continue;
          const mat = base.clone();
          mat.color = new THREE.Color(hex);
          if (kind === 'phoenix' && base.name !== 'bird_eye') { mat.emissive = new THREE.Color(hex); mat.emissiveIntensity = 0.55; }
          if (info.icy) { mat.emissive = new THREE.Color('#6fb8ff'); mat.emissiveIntensity = 0.25; mat.roughness = 0.3; }
          swap.set(base, mat);
        }
      }
      // team-coloured trims (the dog's collar)
      root.traverse((o) => {
        if (o.isMesh && o.userData.teamColor && !swap.has(o.material)) {
          const m = o.material.clone();
          m.color = new THREE.Color(team.color);
          swap.set(o.material, m);
        }
      });
      this.swaps[kind][teamId] = swap;
    }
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
    const swap = lib.swaps[kind][team];
    this.model.traverse((o) => {
      if (!o.isMesh) return;
      o.material = Array.isArray(o.material) ? o.material.map((m) => swap.get(m) || m) : swap.get(o.material) || o.material;
    });
    if (lib.fighterShadows === false) this.model.traverse((o) => { if (o.userData.fighterPart) o.castShadow = false; });
    this.group.add(this.model);
    this.top = lib.tops[kind];
    this.fly = this.info.fly || 0;
    this.lift = this.fly;
    this.bobTime = Math.random() * 10;
    this.model.position.y = this.lift;

    const ringSize = lib.ringSize(kind);
    this.ringSize = ringSize;
    if (withRing) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.62 * ringSize, 0.78 * ringSize, 32).rotateX(-Math.PI / 2),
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
      const clip = this.lib.clip(this.kind, name);
      if (!clip) throw new Error('no animation ' + name + ' for ' + this.kind);
      this.actions[name] = this.mixer.clipAction(clip);
    }
    return this.actions[name];
  }

  /** Plays an animation. once: play one time and stop on the last frame. */
  play(name, { once = false, fade = 0.25, speed = 1, restart = false } = {}) {
    this.down = name === this.info.die;   // flying fighters come down to the ground when they fall
    if (!name) {                          // no animation for this (a dinosaur doesn't flinch)
      if (once && this.onFinished) setTimeout(() => this.onFinished(null), 300);
      return null;
    }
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

  /** Where the fighter's weapon hand (or mouth, for animals) is in the world. */
  handPosition(target = tmpV) {
    if (this.hand) return this.hand.getWorldPosition(target);
    return target.copy(this.group.position).setY(this.group.position.y + this.lift + (this.top - this.fly) * 0.6);
  }

  update(dt) {
    this.mixer.update(dt);
    if (this.fly) {
      this.bobTime += dt;
      const want = this.down ? 0 : this.fly;
      this.lift += (want - this.lift) * Math.min(1, dt * (this.down ? 2.2 : 3));
      this.model.position.y = this.lift + (this.down ? 0 : Math.sin(this.bobTime * 2.2) * 0.12);
    }
  }
}

/**
 * Takes a picture of each kind of fighter for the setup buttons. Draws into the game's own
 * canvas (so the pictures get the same lighting and colours) and copies each one out.
 */
export function makePortraits(renderer, lib, environment, kinds = KIND_ORDER) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#2b241d');
  scene.environment = environment;
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight('#fff4e0', '#3a2f24', 1.2));
  const sun = new THREE.DirectionalLight('#fff1dc', 2.4);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const cv = renderer.domElement;
  // the picture is a square cut from the middle of the canvas; on a tall, narrow window that square
  // is narrower than the canvas is high, so the camera sees more to keep the fighter the same size
  const fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(12)) * cv.height / Math.min(cv.width, cv.height)));
  const camera = new THREE.PerspectiveCamera(fov, cv.width / cv.height, 0.1, 200);
  const out = {};
  const size = 160;
  for (const kind of kinds) {
    const f = new Fighter(lib, kind, 'neutral', { ring: false });
    f.group.rotation.y = 0.45;
    f.play(KINDS[kind].idle, { fade: 0 });
    f.mixer.update(0.4);
    f.group.position.y = -f.fly;
    scene.add(f.group);
    // frame the fighter: a person fills the picture the same way as before, big ones from further back
    // (the bones must be in place first, or animals measure hundreds of metres)
    f.group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(f.group, true);
    const dims = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const h = Math.max(2.4, dims.y, Math.max(dims.x, dims.z) * 0.75);
    const k = (h / 2.4) * (1 + 0.6 * Math.min(1, (h - 2.4) / 2.4));   // big ones: show more of them
    camera.position.set(mid.x, mid.y + 0.55 * k, mid.z + 5.4 * k);
    camera.lookAt(mid.x, mid.y + 0.1 * k, mid.z);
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
