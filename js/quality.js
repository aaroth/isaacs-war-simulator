// Graphics quality. "Auto" starts at the best look and steps down if the computer can't keep up,
// so a Chromebook gets a smooth battle and a fast computer gets the full look.
export const LEVELS = [
  { name: 'High', pixels: 1.5, fighterShadows: true, shadowSize: 2048, grass: 1 },
  { name: 'Medium', pixels: 1, fighterShadows: true, shadowSize: 1024, grass: 0.65 },
  { name: 'Low', pixels: 0.75, fighterShadows: false, shadowSize: 1024, grass: 0.35 },
];
const KEY = 'isaacs-war-simulator.graphics';
const SLOW = 1 / 32;          // slower than about 32 frames a second counts as struggling
const WINDOW = 2.5;           // seconds of frames to average
const SETTLE = 3;             // seconds to ignore after a change (things are still warming up)

export class Quality {
  constructor({ renderer, scene, field, lib }) {
    this.renderer = renderer;
    this.scene = scene;
    this.field = field;
    this.lib = lib;
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* private browsing */ }
    this.auto = saved === null || saved === 'auto';
    this.level = this.auto ? 0 : Math.max(0, Math.min(2, +saved || 0));
    this.reset();
    this.apply();
  }

  reset() { this.sum = 0; this.frames = 0; this.settle = SETTLE; this.slowWindows = 0; }

  /** Clicking the button: Auto, High, Medium, Low, then back to Auto. */
  cycle() {
    if (this.auto) { this.auto = false; this.level = 0; }
    else if (this.level < 2) this.level++;
    else { this.auto = true; this.level = 0; }
    try { localStorage.setItem(KEY, this.auto ? 'auto' : String(this.level)); } catch { /* ignore */ }
    this.reset();
    this.apply();
  }

  label() {
    const name = LEVELS[this.level].name;
    return this.auto ? `Graphics: auto (${name.toLowerCase()})` : `Graphics: ${name.toLowerCase()}`;
  }

  apply() {
    const q = LEVELS[this.level];
    const r = this.renderer;
    r.setPixelRatio(Math.min(window.devicePixelRatio, q.pixels));
    r.setSize(window.innerWidth, window.innerHeight);
    this.field.setGrass(q.grass);
    const light = this.field.light;
    if (light.shadow.mapSize.x !== q.shadowSize) {
      light.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null; }
    }
    // Without fighter shadows nothing on the field moves in the shadow picture,
    // so it is drawn once instead of every frame.
    this.lib.fighterShadows = q.fighterShadows;
    this.scene.traverse((o) => { if (o.userData.fighterPart) o.castShadow = q.fighterShadows; });
    r.shadowMap.autoUpdate = q.fighterShadows;
    r.shadowMap.needsUpdate = true;
    if (this.onChange) this.onChange();
  }

  /** Called every frame while something is moving on screen. dt in seconds. */
  frame(dt) {
    if (!this.auto || this.level >= 2) return;
    if (document.visibilityState !== 'visible' || dt > 0.25) return;   // a hidden tab or a hiccup
    if (this.settle > 0) { this.settle -= dt; return; }
    this.sum += dt;
    this.frames++;
    if (this.sum < WINDOW) return;
    const avg = this.sum / this.frames;
    this.sum = 0; this.frames = 0;
    this.slowWindows = avg > SLOW ? this.slowWindows + 1 : 0;
    if (this.slowWindows >= 2) {
      this.level++;
      this.reset();
      this.apply();
    }
  }
}
