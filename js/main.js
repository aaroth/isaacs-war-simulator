// Isaacs war simulator: set up two teams, press Fight!, and watch who wins.
// This file runs the screens: team setup, the battle, the winner, and "Meet the fighters".
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBattlefield } from './battlefield.js?v=3';
import { FighterLibrary, KINDS, KIND_ORDER, makePortraits } from './fighters.js?v=3';
import { Battle, MAX_PER_TEAM } from './sim.js?v=3';
import { Setup, plural } from './setup.js?v=3';
import { BattleView } from './battle-view.js?v=3';
import { Meet } from './meet.js?v=3';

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
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 3;
controls.maxDistance = 160;

/** Puts the camera at a spot, backing off on narrow (tall) screens so everything still fits. */
function setView(x, y, z, target = new THREE.Vector3()) {
  const fit = Math.max(1, 1.3 / camera.aspect);
  camera.position.set(x * fit, y * fit, z * fit);
  controls.target.copy(target);
  controls.update();
}
const OVERVIEW = () => setView(0, 82, 70, new THREE.Vector3(0, 0, 12));
OVERVIEW();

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

// start downloading the fighters first, then build the land while they arrive
const lib = new FighterLibrary(manager);
const loading = Promise.all([lib.load('models/'), document.fonts.load('40px "Luckiest Guy"')]);
const field = buildBattlefield(renderer, scene);

// ---- the screens --------------------------------------------------------
let screen = 'loading';     // 'setup', 'battle', 'meet'
let setup, view, meet;
let battle = null;
let lastPlacements = null;
let speed = 1;
let winTimer = 0;            // counts down to showing the winner panel

const show = (id, on) => { $(id).hidden = !on; };

function goSetup() {
  if (meet) meet.exit();
  if (view) view.clear();
  battle = null;
  screen = 'setup';
  show('setupUI', true); show('battleUI', false); show('winUI', false); show('meetUI', false);
  $('meetBtn').hidden = false;
  setup.enter();
  OVERVIEW();
}

function startBattle(placements) {
  lastPlacements = placements;
  setup.exit();
  battle = new Battle(placements, (Math.random() * 2 ** 31) | 0);
  view.start(battle);
  screen = 'battle';
  winTimer = 0;
  setSpeed(1);
  setView(0, 46, 50, new THREE.Vector3(0, 0, 6));
  show('setupUI', false); show('battleUI', true); show('winUI', false); show('meetUI', false);
  $('meetBtn').hidden = true;
  updateScore();
}

function goMeet() {
  setup.exit();
  screen = 'meet';
  show('setupUI', false); show('meetUI', true);
  $('meetBtn').hidden = true;
  meet.enter();
  markMove('idle');
  setView(0, 8, 17, new THREE.Vector3(0, 1.1, 0));
}

function setSpeed(s) {
  speed = s;
  document.querySelectorAll('#speeds [data-speed]').forEach((b) => b.classList.toggle('on', +b.dataset.speed === s));
}

function updateSetupCounts() {
  const c = setup.counts();
  $('redCount').textContent = c.red;
  $('blueCount').textContent = c.blue;
  $('fightBtn').disabled = !(c.red > 0 && c.blue > 0);
  $('undoBtn').disabled = $('clearBtn').disabled = setup.groups.length === 0;
}

function updateScore() {
  const r = battle.alive('red'), b = battle.alive('blue');
  $('redAlive').textContent = r;
  $('blueAlive').textContent = b;
  $('tugRed').style.flexGrow = r || (b ? 0 : 1);
  $('tugBlue').style.flexGrow = b || (r ? 0 : 1);
}

function listSurvivors(team) {
  const s = view.survivors(team);
  const parts = KIND_ORDER.filter((k) => s[k]).map((k) => `${s[k]} ${plural(k, s[k])}`);
  if (parts.length <= 1) return parts.join('');
  return parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1];
}

function showWinner() {
  const w = battle.winner;
  const title = $('winTitle');
  title.className = w;
  if (w === 'tie') {
    title.textContent = 'Nobody wins!';
    $('winText').textContent = 'Both armies fell at the same time.';
  } else {
    const name = w === 'red' ? 'Red' : 'Blue';
    title.textContent = `${name} team wins!`;
    const left = battle.alive(w);
    $('winText').textContent = `Still standing: ${listSurvivors(w)}` + (left === 1 ? '. Just one left!' : '.');
  }
  show('winUI', true);
}

// ---- buttons --------------------------------------------------------------
function buildKindButtons(portraits) {
  const box = $('kinds');
  box.innerHTML = '';
  for (const kind of KIND_ORDER) {
    const b = document.createElement('button');
    b.className = 'kind';
    b.dataset.kind = kind;
    b.innerHTML = `<img alt="" src="${portraits[kind]}"><span>${KINDS[kind].label}</span><small>${KINDS[kind].power}</small>`;
    b.addEventListener('click', () => { setup.kind = kind; setup.eraser = false; markTools(); });
    box.appendChild(b);
  }
}

function markTools() {
  document.querySelectorAll('#kinds .kind').forEach((b) => b.classList.toggle('on', !setup.eraser && b.dataset.kind === setup.kind));
  $('eraserBtn').classList.toggle('on', setup.eraser);
  $('countVal').textContent = setup.count;
  $('fewer').disabled = setup.count <= 1;
  $('more').disabled = setup.count >= 10;
}

function markMove(move) {
  document.querySelectorAll('#moves button').forEach((b) => b.classList.toggle('on', b.dataset.move === move));
}

$('fewer').addEventListener('click', () => { setup.count = Math.max(1, setup.count - 1); setup.eraser = false; markTools(); });
$('more').addEventListener('click', () => { setup.count = Math.min(10, setup.count + 1); setup.eraser = false; markTools(); });
$('eraserBtn').addEventListener('click', () => { setup.eraser = !setup.eraser; markTools(); });
$('undoBtn').addEventListener('click', () => setup.undo());
$('clearBtn').addEventListener('click', () => setup.clear());
$('randomBtn').addEventListener('click', () => setup.randomArmies());
$('fightBtn').addEventListener('click', () => { if (!$('fightBtn').disabled) startBattle(setup.placements()); });

document.querySelectorAll('#speeds [data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
$('stopBtn').addEventListener('click', goSetup);
$('againBtn').addEventListener('click', () => startBattle(lastPlacements));
$('teamsBtn').addEventListener('click', goSetup);

$('meetBtn').addEventListener('click', goMeet);
$('meetBack').addEventListener('click', goSetup);
document.querySelectorAll('#moves button').forEach((b) => b.addEventListener('click', () => {
  meet.doMove(b.dataset.move);
  markMove(b.dataset.move);
}));

window.addEventListener('keydown', (e) => {
  if (screen !== 'battle') return;
  if (e.key === ' ') { setSpeed(speed === 0 ? 1 : 0); e.preventDefault(); }
});

// ---- main loop ------------------------------------------------------------
const clock = new THREE.Clock();
let frames = 0, fpsTime = 0;
const STEP = 1 / 30;

function tick() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  controls.update();

  if (screen === 'setup') {
    setup.update(dt);
  } else if (screen === 'battle') {
    const simDt = dt * speed;
    // run the rules in small steps so fast speeds stay fair
    let left = simDt;
    while (left > 1e-6) {
      const d = Math.min(STEP, left);
      battle.step(d);
      left -= d;
    }
    view.update(simDt);
    updateScore();
    if (battle.winner && $('winUI').hidden) {
      winTimer += dt;
      if (winTimer > 2.5) showWinner();
    }
  } else if (screen === 'meet') {
    meet.update(dt);
  }

  field.update(t);
  renderer.render(scene, camera);

  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    $('fps').textContent = `${Math.round(frames / fpsTime)} frames a second`;
    frames = 0; fpsTime = 0;
  }
  requestAnimationFrame(tick);
}

// ---- start ------------------------------------------------------------------
const started = performance.now();
loading
  .then(async () => {
    const portraits = makePortraits(renderer, lib, scene.environment);
    setup = new Setup({ scene, camera, canvas, lib, controls, tip: $('cursorTip'), onChange: updateSetupCounts });
    view = new BattleView(scene, lib);
    meet = new Meet(scene, camera, lib, $('labels'));
    buildKindButtons(portraits);
    markTools();
    $('barFill').style.width = '100%';
    goSetup();
    renderer.compile(scene, camera);
    // let the title stay up long enough to read
    const wait = Math.max(0, 1800 - (performance.now() - started));
    await new Promise((r) => setTimeout(r, wait));
    $('hud').hidden = false;
    $('loading').classList.add('gone');
    window.__war = { scene, camera, controls, lib, renderer, setup, get view() { return view; }, get battle() { return battle; }, startBattle, goSetup, setSpeed };
    requestAnimationFrame(tick);
  })
  .catch(loadFailed);
requestAnimationFrame(function first() { if (screen === 'loading') { renderer.render(scene, camera); requestAnimationFrame(first); } });
