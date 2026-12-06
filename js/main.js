// Isaacs war simulator: set up two teams, press Fight!, and watch who wins.
// This file runs the screens: team setup, the battle, the winner, and "Meet the fighters".
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildBattlefield } from './battlefield.js?v=9';
import { FighterLibrary, KINDS, KIND_ORDER, TEAMS, TIERS, makePortraits } from './fighters.js?v=9';
import { Store, VOTE_PRIZE } from './store.js?v=9';
import { Shop } from './shop.js?v=9';
import { Maker } from './maker.js?v=9';
import { registerCustom, unregisterCustom } from './custom.js?v=9';
import { Battle, MAX_PER_TEAM } from './sim.js?v=9';
import { Setup, plural } from './setup.js?v=9';
import { escapeHtml } from './shop.js?v=9';
import { BattleView } from './battle-view.js?v=9';
import { Meet } from './meet.js?v=9';
import { Quality } from './quality.js?v=9';
import { Sound } from './sound.js?v=9';
import { Confetti } from './effects.js?v=9';
import { treeHooks, setTreeStyle } from './trees.js?v=9';
import { MAPS, mapById, inBox, lavaNear } from './maps.js?v=9';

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
// the battlefield Isaac picked last time
const MAP_KEY = 'isaacs-war-simulator.battlefield';
let savedMap = 'meadow';
try { savedMap = mapById(localStorage.getItem(MAP_KEY) || 'meadow').id; } catch { /* private browsing */ }
setTreeStyle(mapById(savedMap).look);
const field = buildBattlefield(renderer, scene, savedMap);
const sound = new Sound();
const confetti = new Confetti(scene);

// ---- the screens --------------------------------------------------------
let screen = 'loading';     // 'setup', 'battle', 'meet'
let setup, view, meet, quality, store, shop, maker, portraits;
let vote = null;             // the team the player guessed would win, or null
let battle = null;
let lastPlacements = null;
let speed = 1;
let winTimer = 0;            // counts down to showing the winner panel
let countdown = 0;           // seconds of "3, 2, 1" left before the fighters start
let intro = null;            // a camera sweep during the countdown (to show off the volcano)
let shownCount = '';

const show = (id, on) => { $(id).hidden = !on; };

function goSetup() {
  if (meet) meet.exit();
  confetti.stop();
  show('countdown', false);
  if (view) view.clear();
  battle = null;
  screen = 'setup';
  show('setupUI', true); show('battleUI', false); show('winUI', false); show('meetUI', false); show('voteUI', false);
  $('meetBtn').hidden = false;
  $('shopBtn').hidden = false;
  setup.enter();
  OVERVIEW();
}

/** Before each battle: who will win? */
function askVote(placements) {
  lastPlacements = placements;
  show('setupUI', false); show('winUI', false); show('voteUI', true);
  $('meetBtn').hidden = true;
  $('shopBtn').hidden = true;
  setup.hidePreview();
  setup.active = false;   // no placing fighters while choosing
}

function voted(team) {
  vote = team;
  if (team) sound.play('pop');
  show('voteUI', false);
  startBattle(lastPlacements);
}

function startBattle(placements) {
  lastPlacements = placements;
  setup.exit();
  battle = new Battle(placements, (Math.random() * 2 ** 31) | 0, mapById(field.mapId).rules);
  view.start(battle);
  screen = 'battle';
  winTimer = 0;
  confetti.stop();
  countdown = 3;
  shownCount = '';
  setSpeed(1);
  setView(0, 46, 50, new THREE.Vector3(0, 0, 6));
  intro = null;
  if (field.mapId === 'volcano') {
    // start low, looking up at the volcano, then swoop up to watch the battle
    const to = { pos: camera.position.clone(), target: controls.target.clone() };
    setView(0, 14, 78, new THREE.Vector3(0, 26, -120));
    intro = { from: { pos: camera.position.clone(), target: controls.target.clone() }, to };
  }
  show('setupUI', false); show('battleUI', true); show('winUI', false); show('meetUI', false); show('voteUI', false);
  $('meetBtn').hidden = true;
  $('shopBtn').hidden = true;
  updateScore();
}

function goMeet() {
  setup.exit();
  screen = 'meet';
  show('setupUI', false); show('meetUI', true);
  $('meetBtn').hidden = true;
  showTier(Math.min(meet.tier, TIERS.length - 1));
}

/** A clear spot on this battlefield for "Meet the fighters": not in a castle, the river or lava. */
function meetSpot() {
  const rules = mapById(field.mapId).rules;
  const clear = (ox, oz) => {
    for (let x = -18; x <= 18; x += 1.5) {
      for (let z = -5; z <= 5; z += 2.5) {
        const px = ox + x, pz = oz + z;
        if (inBox(rules, px, pz, 3) || lavaNear(rules, px, pz, 1.5) || (rules.river && Math.abs(px) < rules.river.half + 2)) return false;
      }
    }
    return true;
  };
  for (const [x, z] of [[0, 0], [0, 17], [24, 0], [0, -14], [24, 16], [-24, 0], [24, -16], [0, 28]]) if (clear(x, z)) return { x, z };
  return { x: 0, z: 0 };
}

function showTier(i) {
  meet.origin = meetSpot();
  const v = meet.enter(i);
  const o = meet.origin;
  markMove('idle');
  setView(0, v.y, v.z, new THREE.Vector3(0, v.targetY, v.targetZ));
  // move the whole view over to where the fighters stand
  camera.position.x += o.x; camera.position.z += o.z;
  controls.target.x += o.x; controls.target.z += o.z;
  controls.update();
  document.querySelectorAll('#tiers button').forEach((b) => b.classList.toggle('on', +b.dataset.tier === i));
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
  $('undoBtn').disabled = $('clearBtn').disabled = setup.groups.length === 0 && setup.trees.length === 0;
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
  const parts = Object.keys(s).map((k) => `${s[k]} ${plural(k, s[k])}`);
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
    sound.play('fanfare');
    // confetti over the winners
    let x = 0, z = 0, n = 0;
    for (const u of battle.units) if (u.alive && u.team === w) { x += u.x; z += u.z; n++; }
    confetti.start([TEAMS[w].ring, TEAMS[w].color, '#ffd75e', '#ffffff'], { x: x / n, z: z / n });
  }
  // the guess: right guesses earn points
  const g = $('guessText');
  g.hidden = !vote;
  if (vote) {
    const name = vote === 'red' ? 'Red' : 'Blue';
    if (vote === w) {
      store.addPoints(VOTE_PRIZE);
      g.className = 'guess right';
      g.innerHTML = `You guessed ${name}. You were right! <span class="plus">+${VOTE_PRIZE} points</span>`;
      setTimeout(() => sound.play('coin'), 600);
      const pill = $('shopBtn');
      pill.classList.remove('bump'); void pill.offsetWidth; pill.classList.add('bump');
    } else {
      g.className = 'guess wrong';
      g.textContent = w === 'tie' ? `You guessed ${name}, but nobody won. No points this time.` : `You guessed ${name}. Not this time! Try again.`;
    }
  }
  vote = null;
  show('winUI', true);
}

// ---- buttons --------------------------------------------------------------
/** The kinds the player owns, cheapest first, then Isaac's own. */
function ownedKinds() {
  const all = [...KIND_ORDER, ...store.custom.map((c) => c.id).filter((k) => KINDS[k])];
  return all.filter((k) => store.owns(k));
}

function buildKindButtons() {
  const box = $('kinds');
  box.innerHTML = '';
  const kinds = ownedKinds();
  if (!kinds.includes(setup.kind)) setup.kind = kinds[0];
  box.classList.toggle('many', kinds.length > 8);
  for (const kind of kinds) {
    const b = document.createElement('button');
    b.className = 'kind';
    b.dataset.kind = kind;
    const stars = store.maxStars(kind);
    b.title = `${KINDS[kind].label}: ${KINDS[kind].power}`;
    b.innerHTML = `<img alt="" src="${portraits[kind]}"><span>${escapeHtml(KINDS[kind].label)}</span><small>${escapeHtml(KINDS[kind].power)}</small>`
      + (stars > 1 ? `<span class="stars">${'★'.repeat(stars)}</span>` : '');
    b.addEventListener('click', () => { setup.kind = kind; setup.eraser = false; setup.planting = false; markTools(); });
    box.appendChild(b);
  }
  const more = document.createElement('button');
  more.className = 'kind more';
  more.innerHTML = '<span class="big">★</span><span>Get more fighters</span>';
  more.addEventListener('click', openShop);
  box.appendChild(more);
  markTools();
}

function markTools() {
  document.querySelectorAll('#kinds .kind').forEach((b) => b.classList.toggle('on', !setup.eraser && !setup.planting && b.dataset.kind === setup.kind));
  $('eraserBtn').classList.toggle('on', setup.eraser);
  $('treeBtn').classList.toggle('on', setup.planting);
  $('countVal').textContent = setup.count;
  $('fewer').disabled = setup.count <= 1;
  $('more').disabled = setup.count >= 10;
  // upgrades: pick how many stars this group gets
  const max = store.maxStars(setup.kind);
  setup.stars = Math.min(setup.stars, Math.max(1, max));
  $('starPick').hidden = max <= 1;
  document.querySelectorAll('#starPick button').forEach((b) => {
    b.hidden = +b.dataset.stars > max;
    b.classList.toggle('on', +b.dataset.stars === setup.stars);
  });
}

// ---- picking the battlefield --------------------------------------------------
function markMap() {
  const m = mapById(field.mapId);
  $('mapBtn').innerHTML = `<span class="mi">${m.icon}</span> ${escapeHtml(m.label)}`;
}

function openMaps() {
  if (screen !== 'setup') return;
  setup.hidePreview();
  const list = $('mapList');
  list.innerHTML = '';
  for (const m of MAPS) {
    const b = document.createElement('button');
    b.className = `mapcard ${m.id}` + (m.id === field.mapId ? ' on' : '');
    b.innerHTML = `<span class="mapicon">${m.icon}</span><b>${escapeHtml(m.label)}</b><small>${escapeHtml(m.twist)}</small>`;
    b.addEventListener('click', () => pickMap(m.id));
    list.appendChild(b);
  }
  show('mapUI', true);
}

function pickMap(id) {
  show('mapUI', false);
  if (id === field.mapId) return;
  sound.play('pop');
  try { localStorage.setItem(MAP_KEY, id); } catch { /* private browsing */ }
  show('building', true);
  // let the "building" note show before the work starts
  setTimeout(() => { useMap(id); show('building', false); }, 30);
}

let toastTimer = 0;
function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

/** Builds the battlefield and puts the armies on it. */
function useMap(id) {
  setTreeStyle(mapById(id).look);
  field.setMap(id);
  const gone = setup.setMap();
  markMap();
  const parts = [];
  if (gone.groups) parts.push(gone.groups === 1 ? 'a group' : `${gone.groups} groups`);
  if (gone.trees) parts.push(gone.trees === 1 ? 'a tree' : `${gone.trees} trees`);
  if (parts.length) {
    const what = parts.join(' and ');
    toast(`${what[0].toUpperCase() + what.slice(1)} ${gone.groups + gone.trees === 1 ? 'was' : 'were'} in the way, so ${gone.groups + gone.trees === 1 ? 'it' : 'they'} came off the field.`);
  }
}

function showPoints() {
  $('pointsVal').textContent = store.points;
}

function openShop() {
  if (screen !== 'setup' && screen !== 'meet') return;
  setup.hidePreview();
  shop.open();
}

/** Isaac saved a fighter he made (new, or changed). */
function savedCustom(def, editing) {
  store.saveCustom(def);
  if (editing) setup.removeKind(def.id);   // the old look is gone: take those groups off the field
  registerCustom(lib, def);
  Object.assign(portraits, makePortraits(renderer, lib, field.studioEnv, [def.id]));
  renderer.render(scene, camera);
  buildTierButtons();
  buildKindButtons();
  shop.open();
  const card = document.querySelector(`#shopList .card[data-kind="${def.id}"]`);
  if (card) { card.classList.add('flash'); card.scrollIntoView({ block: 'center' }); }
}

function deleteCustom(id) {
  const def = store.custom.find((c) => c.id === id);
  if (!def || !window.confirm(`Delete ${def.name}? This can't be undone.`)) return;
  setup.removeKind(id);
  store.removeCustom(id);
  unregisterCustom(lib, id);
  if (meet.tier >= TIERS.length) meet.tier = 0;
  buildTierButtons();
  buildKindButtons();
  shop.render();
}

function markMove(move) {
  document.querySelectorAll('#moves button').forEach((b) => b.classList.toggle('on', b.dataset.move === move));
}

$('fewer').addEventListener('click', () => { setup.count = Math.max(1, setup.count - 1); setup.eraser = setup.planting = false; markTools(); });
$('more').addEventListener('click', () => { setup.count = Math.min(10, setup.count + 1); setup.eraser = setup.planting = false; markTools(); });
$('eraserBtn').addEventListener('click', () => { setup.eraser = !setup.eraser; setup.planting = false; markTools(); });
$('treeBtn').addEventListener('click', () => { setup.planting = !setup.planting; setup.eraser = false; markTools(); });
$('undoBtn').addEventListener('click', () => setup.undo());
$('clearBtn').addEventListener('click', () => setup.clear());
$('randomBtn').addEventListener('click', () => setup.randomArmies());
$('mapBtn').addEventListener('click', openMaps);
$('mapClose').addEventListener('click', () => show('mapUI', false));
$('mapUI').addEventListener('click', (e) => { if (e.target === $('mapUI')) show('mapUI', false); });
$('fightBtn').addEventListener('click', () => { if (!$('fightBtn').disabled) askVote(setup.placements()); });
document.querySelectorAll('#voteUI [data-vote]').forEach((b) => b.addEventListener('click', () => voted(b.dataset.vote)));
$('voteSkip').addEventListener('click', () => voted(null));
$('voteBack').addEventListener('click', goSetup);
document.querySelectorAll('#starPick button').forEach((b) => b.addEventListener('click', () => { setup.stars = +b.dataset.stars; setup.eraser = setup.planting = false; markTools(); }));
$('shopBtn').addEventListener('click', openShop);

document.querySelectorAll('#speeds [data-speed]').forEach((b) => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
$('stopBtn').addEventListener('click', goSetup);
$('againBtn').addEventListener('click', () => { confetti.stop(); askVote(lastPlacements); });
$('teamsBtn').addEventListener('click', goSetup);

function buildTierButtons() {
  $('tiers').innerHTML = '';
  TIERS.forEach((t, i) => {
    const b = document.createElement('button');
    b.dataset.tier = i;
    b.textContent = t.custom ? 'My fighters' : `${t.name} tier`;
    b.title = t.kinds.map((k) => KINDS[k].label).join(', ');
    b.addEventListener('click', () => showTier(i));
    $('tiers').appendChild(b);
  });
}
$('meetBtn').addEventListener('click', goMeet);
$('meetBack').addEventListener('click', goSetup);
document.querySelectorAll('#moves button').forEach((b) => b.addEventListener('click', () => {
  meet.doMove(b.dataset.move);
  markMove(b.dataset.move);
}));

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (maker && maker.isOpen) { maker.close(); return; }
    if (shop && shop.isOpen) { shop.close(); return; }
    if (!$('mapUI').hidden) { show('mapUI', false); return; }
  }
  if (e.target.closest && e.target.closest('input')) return;
  if (screen !== 'battle') return;
  if (e.key === ' ') { setSpeed(speed === 0 ? 1 : 0); e.preventDefault(); }
});

// ---- main loop ------------------------------------------------------------
const clock = new THREE.Clock();
let frames = 0, fpsTime = 0;
const STEP = 1 / 30;
const camRight = new THREE.Vector3();

function tick() {
  frame(clock.getDelta());
  requestAnimationFrame(tick);
}

/** One frame of the game: rawDt is the real time since the last frame, in seconds. */
function frame(rawDt) {
  const dt = Math.min(rawDt, 0.05);
  if (quality && (screen === 'battle' || screen === 'setup')) quality.frame(rawDt);
  const t = clock.elapsedTime;
  controls.update();

  if (screen === 'setup') {
    setup.update(dt);
  } else if (screen === 'battle' && countdown > 0) {
    // "3, 2, 1, Fight!" before the battle starts
    countdown -= dt;
    const text = countdown > 2 ? '3' : countdown > 1 ? '2' : countdown > 0 ? '1' : 'Fight!';
    if (text !== shownCount) {
      shownCount = text;
      const el = $('countdown');
      el.textContent = text;
      el.hidden = false;
      el.classList.remove('pop');
      void el.offsetWidth;   // restart the pop animation
      el.classList.add('pop');
      sound.play(text === 'Fight!' ? 'horn' : 'beep');
      if (text === 'Fight!') setTimeout(() => { if ($('countdown').textContent === 'Fight!') show('countdown', false); }, 900);
    }
    if (intro) {
      const k = Math.min(1, Math.max(0, (2.6 - countdown) / 2.4));
      const e = k * k * (3 - 2 * k);
      camera.position.lerpVectors(intro.from.pos, intro.to.pos, e);
      controls.target.lerpVectors(intro.from.target, intro.to.target, e);
      controls.update();
      if (k >= 1) intro = null;
    }
    view.update(0);   // the battle hasn't started: keep everyone in place, just breathing
    for (const f of view.fighters.values()) f.update(dt);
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

  confetti.update(dt);
  field.update(t);
  // the sound "ears" are at the camera
  sound.listener = { x: camera.position.x, y: camera.position.y, z: camera.position.z, right: camRight.setFromMatrixColumn(camera.matrixWorld, 0) };
  renderer.render(scene, camera);

  frames++;
  fpsTime += dt;
  if (fpsTime >= 0.5) {
    $('fps').textContent = `${Math.round(frames / fpsTime)} frames a second`;
    frames = 0; fpsTime = 0;
  }
}

// ---- start ------------------------------------------------------------------
const started = performance.now();
loading
  .then(async () => {
    store = new Store();
    // Isaac's own fighters, saved last time
    for (const def of store.custom) {
      try { registerCustom(lib, def); } catch (err) { console.warn('could not make', def, err); }
    }
    portraits = makePortraits(renderer, lib, field.studioEnv, [...KIND_ORDER, ...store.custom.map((c) => c.id).filter((k) => KINDS[k])]);
    setup = new Setup({ scene, camera, canvas, lib, controls, tip: $('cursorTip'), onChange: updateSetupCounts });
    setup.allowed = ownedKinds;
    // when trees appear, fall or go, the shadows are drawn again (on Low graphics they're only drawn on changes)
    treeHooks.changed = () => { renderer.shadowMap.needsUpdate = true; };
    view = new BattleView(scene, lib);
    view.camera = camera;
    view.onCannon = (i, angle) => field.aimCannon(i, angle);
    markMap();
    view.sound = sound;
    setup.sound = sound;
    const markSound = () => { $('soundBtn').textContent = sound.on ? 'Sound: on' : 'Sound: off'; };
    markSound();
    $('soundBtn').addEventListener('click', () => { sound.start(); sound.toggle(); markSound(); });
    quality = new Quality({ renderer, scene, field, lib });
    quality.onChange = () => { $('gfxBtn').textContent = quality.label(); };
    quality.onChange();
    $('gfxBtn').addEventListener('click', () => quality.cycle());
    meet = new Meet(scene, camera, lib, $('labels'), view);
    meet.sound = sound;
    shop = new Shop({ store, portraits, sound, hooks: {
      onChange: () => buildKindButtons(),
      onMake: () => { shop.close(); maker.open(); },
      onEdit: (id) => { shop.close(); maker.open(store.custom.find((c) => c.id === id)); },
      onDelete: deleteCustom,
    } });
    maker = new Maker({ lib, renderer, environment: field.studioEnv, portraits, sound, hooks: {
      onSave: savedCustom,
      redraw: () => renderer.render(scene, camera),
    } });
    store.onChange(showPoints);
    showPoints();
    buildTierButtons();
    buildKindButtons();
    $('barFill').style.width = '100%';
    goSetup();
    renderer.compile(scene, camera);
    // let the title stay up long enough to read
    const wait = Math.max(0, 1800 - (performance.now() - started));
    await new Promise((r) => setTimeout(r, wait));
    $('hud').hidden = false;
    $('loading').classList.add('gone');
    window.__war = { frame, meet: () => meet, showTier, KINDS, scene, camera, controls, lib, renderer, setup, quality, sound, confetti, store, shop, maker, get view() { return view; }, get battle() { return battle; }, startBattle, goSetup, setSpeed, askVote, voted, buildKindButtons, field, useMap, openMaps };
    requestAnimationFrame(tick);
  })
  .catch(loadFailed);
requestAnimationFrame(function first() { if (screen === 'loading') { renderer.render(scene, camera); requestAnimationFrame(first); } });
