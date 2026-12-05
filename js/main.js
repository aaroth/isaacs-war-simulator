// Isaacs war simulator: milestone 1, the look test.
// Shows one of each fighter on both teams, lets you try their moves, and has an army test
// with 100 fighters to see how fast the computer can draw a big battle.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBattlefield, heightAt } from './battlefield.js?v=1';
import { FighterLibrary, Fighter, KINDS, KIND_ORDER, TEAMS } from './fighters.js?v=1';

const $ = (id) => document.getElementById(id);
const canvas = $('view');

// ---- renderer, scene, camera --------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 3000);
const controls = new OrbitControls(camera, canvas);
/** Puts the camera at a spot, backing off on narrow (tall) screens so everything still fits. */
function setView(x, y, z, target) {
  const fit = Math.max(1, 1.3 / camera.aspect);
  camera.position.set(x * fit, y * fit, z * fit);
  controls.target.copy(target);
}
setView(0, 8, 17, new THREE.Vector3(0, 1.1, 0));
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 3;
controls.maxDistance = 160;
controls.update();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ---- loading screen -----------------------------------------------------
const manager = new THREE.LoadingManager();
let shownPct = 0;
manager.onProgress = (_url, loaded, total) => {
  shownPct = Math.max(shownPct, Math.round((loaded / total) * 90));
  $('barFill').style.width = shownPct + '%';
};

function loadFailed(err) {
  console.error(err);
  const msg = $('loadMsg');
  msg.textContent = 'Something went wrong while loading. Try reloading the page.';
  msg.classList.add('error');
}

// ---- the game -----------------------------------------------------------
// start downloading the fighters first, then build the land while they arrive
const lib = new FighterLibrary(manager);
const loading = Promise.all([lib.load('models/'), document.fonts.load('40px "Luckiest Guy"')]);
const field = buildBattlefield(renderer, scene);
const fighters = [];       // everyone on the field
let showcase = [];         // the 8 fighters of the look test
let mode = 'idle';
let army = false;
const arrows = [];

function spawn(kind, team, x, z, facing) {
  const f = new Fighter(lib, kind, team);
  f.group.position.set(x, heightAt(x, z), z);
  f.group.rotation.y = facing;
  scene.add(f.group);
  fighters.push(f);
  f.onFinished = () => finished(f);
  return f;
}

function clearField() {
  for (const f of fighters) {
    scene.remove(f.group);
    f.mixer.stopAllAction();
  }
  fighters.length = 0;
  for (const a of arrows) scene.remove(a.mesh);
  arrows.length = 0;
}

// ---- look test ----------------------------------------------------------
function setupShowcase() {
  clearField();
  showcase = [];
  KIND_ORDER.forEach((kind, i) => {
    const z = (i - 1.5) * 3.2;
    const r = spawn(kind, 'red', -3.4, z, Math.PI / 2);
    const b = spawn(kind, 'blue', 3.4, z, -Math.PI / 2);
    r.foe = b; b.foe = r;
    showcase.push(r, b);
  });
  makeLabels();
  doMove('idle');
}

function makeLabels() {
  const box = $('labels');
  box.innerHTML = '';
  for (const f of showcase) {
    const el = document.createElement('div');
    el.className = 'wslabel ' + f.team;
    el.textContent = f.info.label;
    box.appendChild(el);
    f.label = el;
  }
}

function doMove(move) {
  mode = move;
  document.querySelectorAll('#moves button').forEach((b) => b.classList.toggle('on', b.dataset.move === move));
  showcase.forEach((f, i) => {
    f.attackCount = 0;
    if (move === 'attack') setTimeout(() => attack(f), (i % 2) * 450 + Math.floor(i / 2) * 120);
    else startMove(f, move);
  });
}

function startMove(f, move) {
  const k = f.info;
  switch (move) {
    case 'idle': f.play(k.idle); break;
    case 'walk': f.play(k.walk); break;
    case 'run': f.play(k.run, { speed: k.runSpeed || 1 }); break;
    case 'hit': f.play(k.hit, { once: true, restart: true, fade: 0.1 }); break;
    case 'die': f.play(k.die, { once: true, restart: true, fade: 0.15 }); break;
    case 'cheer': f.play(k.cheer); break;
  }
}

function attack(f) {
  if (f.state === 'dead') return;
  const list = f.info.attacks;
  const name = list[(f.attackCount || 0) % list.length];
  f.attackCount = (f.attackCount || 0) + 1;
  f.play(name, { once: true, restart: true, fade: 0.12 });
  if (f.info.ranged && f.foe) setTimeout(() => shootArrow(f, f.foe), 420);
}

function finished(f) {
  if (army) return armyFinished(f);
  if (mode === 'attack') {
    f.play(f.info.idle, { fade: 0.15 });
    setTimeout(() => { if (mode === 'attack' && !army) attack(f); }, 300 + Math.random() * 500);
  } else if (mode === 'hit') {
    f.play(f.info.idle, { fade: 0.3 });
  }
}

// ---- arrows -------------------------------------------------------------
const UP = new THREE.Vector3(0, 1, 0);
function shootArrow(from, to) {
  if (!lib.arrow) return;
  const start = from.handPosition(new THREE.Vector3());
  start.y = Math.max(start.y, from.group.position.y + 1.2);
  const end = to.group.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.4, 1.1, (Math.random() - 0.5) * 0.4));
  const mesh = lib.arrow.clone();
  scene.add(mesh);
  const dist = start.distanceTo(end);
  arrows.push({ mesh, start, end, t: 0, dur: 0.25 + dist / 28, lift: dist * 0.12, stuck: 0 });
}

const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i];
    if (a.t >= 1) {
      a.stuck += dt;
      if (a.stuck > 0.6) { scene.remove(a.mesh); arrows.splice(i, 1); }
      continue;
    }
    a.t = Math.min(1, a.t + dt / a.dur);
    const p = (t, out) => out.lerpVectors(a.start, a.end, t).addScaledVector(UP, 4 * a.lift * t * (1 - t));
    p(a.t, tmpA);
    p(Math.min(1, a.t + 0.02), tmpB);
    a.mesh.position.copy(tmpA);
    const dir = tmpB.sub(tmpA);
    if (dir.lengthSq() > 1e-8) a.mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  }
}

// ---- army test: 50 against 50, in groups of 10 --------------------------
const ARMY = {
  red: ['human', 'zombie', 'vampire', 'skeleton', 'human'],
  blue: ['skeleton', 'vampire', 'zombie', 'human', 'zombie'],
};
const MOVE_SPEED = { human: 4.2, zombie: 1.3, vampire: 4.8, skeleton: 3.8 };

function setupArmy() {
  clearField();
  showcase = [];
  $('labels').innerHTML = '';
  for (const team of ['red', 'blue']) {
    const side = team === 'red' ? -1 : 1;
    ARMY[team].forEach((kind, g) => {
      for (let n = 0; n < 10; n++) {
        const col = n % 2, row = Math.floor(n / 2);
        const z = (g - 2) * 9.5 + (row - 2) * 1.7;
        const back = KINDS[kind].ranged ? 6 : 0;
        const x = side * (34 + back + col * 1.8 + (Math.random() - 0.5) * 0.4);
        const f = spawn(kind, team, x, z, side < 0 ? Math.PI / 2 : -Math.PI / 2);
        f.side = side;
        f.stopX = side * ((KINDS[kind].ranged ? 13 : 0.9) + back * 0.5 + col * 1.8);
        f.state = 'march';
        f.wait = Math.random() * 0.6;
      }
    });
  }
  setView(-6, 34, 64, new THREE.Vector3(0, 0, 0));
}

function armyFinished(f) {
  if (f.state !== 'fight') return;
  f.play(f.info.idle, { fade: 0.15 });
  f.cool = 0.3 + Math.random() * 0.9;
}

function updateArmy(dt) {
  const foes = { red: [], blue: [] };
  for (const f of fighters) foes[f.team].push(f);
  for (const f of fighters) {
    if (f.wait > 0) { f.wait -= dt; if (f.wait <= 0) f.play(f.kind === 'zombie' ? 'Zombie_Walk' : f.info.run); continue; }
    if (f.state === 'march') {
      const p = f.group.position;
      p.x -= f.side * MOVE_SPEED[f.kind] * dt;
      p.y = heightAt(p.x, p.z);
      if ((f.side < 0 && p.x >= f.stopX) || (f.side > 0 && p.x <= f.stopX)) {
        f.state = 'fight';
        f.cool = Math.random() * 0.8;
        f.play(f.info.idle, { fade: 0.2 });
      }
    } else if (f.state === 'fight') {
      f.cool -= dt;
      if (f.cool <= 0 && (!f.current || f.current.getClip().name === f.info.idle)) {
        f.cool = 99;
        const list = f.info.attacks;
        f.play(list[Math.floor(Math.random() * list.length)], { once: true, restart: true, fade: 0.12 });
        if (f.info.ranged) {
          const enemies = foes[f.team === 'red' ? 'blue' : 'red'];
          const target = enemies[Math.floor(Math.random() * enemies.length)];
          setTimeout(() => { if (army) shootArrow(f, target); }, 420);
        }
      }
    }
  }
}

// ---- buttons --------------------------------------------------------------
document.querySelectorAll('#moves button').forEach((b) => {
  b.addEventListener('click', () => {
    if (army) toggleArmy();
    doMove(b.dataset.move);
  });
});
$('armyBtn').addEventListener('click', toggleArmy);

function toggleArmy() {
  army = !army;
  $('armyBtn').textContent = army ? 'Back to the look test' : 'Army test: 100 fighters';
  $('armyBtn').classList.toggle('on', army);
  if (army) setupArmy();
  else {
    setupShowcase();
    setView(0, 8, 17, new THREE.Vector3(0, 1.1, 0));
  }
}

// ---- main loop ------------------------------------------------------------
const clock = new THREE.Clock();
let frames = 0, fpsTime = 0;
const head = new THREE.Vector3();

function updateLabels() {
  const w = window.innerWidth, h = window.innerHeight;
  for (const f of showcase) {
    if (!f.label) continue;
    head.copy(f.group.position); head.y += 2.75;
    head.project(camera);
    const vis = head.z < 1;
    f.label.style.display = vis ? '' : 'none';
    if (vis) f.label.style.transform = `translate(${(head.x * 0.5 + 0.5) * w}px, ${(-head.y * 0.5 + 0.5) * h}px) translate(-50%, -100%)`;
  }
}

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  controls.update();
  if (army) updateArmy(dt);
  for (const f of fighters) f.update(dt);
  updateArrows(dt);
  field.update(t);
  renderer.render(scene, camera);
  updateLabels();
  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    $('fps').textContent = `${fighters.length} fighters · ${Math.round(frames / fpsTime)} frames a second`;
    frames = 0; fpsTime = 0;
  }
  requestAnimationFrame(tick);
}

// ---- start ------------------------------------------------------------------
const started = performance.now();
loading
  .then(async () => {
    setupShowcase();
    $('barFill').style.width = '100%';
    // let the title stay up long enough to read
    const wait = Math.max(0, 1800 - (performance.now() - started));
    renderer.compile(scene, camera);
    await new Promise((r) => setTimeout(r, wait));
    $('hud').hidden = false;
    $('loading').classList.add('gone');
    window.__war = { scene, camera, controls, fighters, lib, renderer };
  })
  .catch(loadFailed);

requestAnimationFrame(tick);
