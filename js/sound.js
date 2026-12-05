// Sound effects, all made by the browser itself (no sound files): cartoon clangs, whooshes,
// twangs and pops. Nothing gory. Big battles make a lot of noise, so each kind of sound can only
// start a few times in a short moment, and sounds far from the camera are quieter.
const KEY = 'isaacs-war-simulator.sound';

export class Sound {
  constructor() {
    this.ctx = null;
    let saved = null;
    try { saved = localStorage.getItem(KEY); } catch { /* private browsing */ }
    this.on = saved !== 'off';
    this.recent = {};            // sound name -> start times in the last moment
    this.listener = null;        // { x, y, z } the camera position, for loudness by distance
    // browsers only allow sound after the player has clicked or pressed a key
    const wake = () => this.start();
    window.addEventListener('pointerdown', wake, { once: false });
    window.addEventListener('keydown', wake, { once: false });
  }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -18;
    squash.ratio.value = 6;
    this.master = ctx.createGain();
    this.master.gain.value = this.on ? 0.55 : 0;
    this.master.connect(squash).connect(ctx.destination);
    // a second of white noise, reused by every noisy sound
    const len = ctx.sampleRate;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  toggle() {
    this.on = !this.on;
    try { localStorage.setItem(KEY, this.on ? 'on' : 'off'); } catch { /* ignore */ }
    if (this.master) this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, this.ctx.currentTime, 0.05);
    return this.on;
  }

  /** Plays a sound. pos: where it happens in the world (quieter when far away). */
  play(name, pos = null, loud = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.on || ctx.state !== 'running') return;
    const make = SOUNDS[name];
    if (!make) return;
    // no more than a few of the same sound at once
    const now = ctx.currentTime;
    const list = (this.recent[name] = (this.recent[name] || []).filter((t) => now - t < 0.12));
    if (list.length >= (make.max || 3)) return;
    list.push(now);
    let vol = loud;
    let pan = 0;
    if (pos && this.listener) {
      const L = this.listener;
      const dist = Math.hypot(pos.x - L.x, pos.y - L.y, pos.z - L.z);
      vol *= Math.min(1, Math.max(0.12, 22 / dist));
      if (L.right) pan = Math.max(-0.8, Math.min(0.8, ((pos.x - L.x) * L.right.x + (pos.z - L.z) * L.right.z) / Math.max(dist, 1)));
    }
    const out = ctx.createGain();
    out.gain.value = vol;
    let node = out;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = pan;
      out.connect(p);
      node = p;
    }
    node.connect(this.master);
    make(this, out, now + 0.005);
    // let the gain node go once the sound is over
    setTimeout(() => { try { node.disconnect(); } catch { /* already gone */ } }, 3000);
  }

  // ---- building blocks ------------------------------------------------------
  tone(out, t, { type = 'sine', from, to = from, dur, vol = 0.5, attack = 0.005 }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + dur + 0.02);
    return o;
  }

  noise(out, t, { dur, vol = 0.4, type = 'bandpass', from = 1000, to = from, q = 1, attack = 0.005 }) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    if (to !== from) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(out);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }
}

// Each sound: (sound, output, start time). max: how many may start in a short moment.
const SOUNDS = {
  swing: Object.assign((s, o, t) => {
    s.noise(o, t, { dur: 0.16, vol: 0.18, from: 500, to: 2400, q: 1.5, attack: 0.04 });
  }, { max: 3 }),

  clang: Object.assign((s, o, t) => {
    const base = 480 + Math.random() * 120;
    for (const [k, v] of [[1, 0.22], [2.41, 0.14], [3.93, 0.09], [6.2, 0.05]]) {
      s.tone(o, t, { type: 'sine', from: base * k, dur: 0.35 / Math.sqrt(k), vol: v, attack: 0.002 });
    }
    s.noise(o, t, { dur: 0.04, vol: 0.25, type: 'highpass', from: 3000 });
  }, { max: 3 }),

  thud: Object.assign((s, o, t) => {
    s.tone(o, t, { from: 150, to: 60, dur: 0.14, vol: 0.5, attack: 0.003 });
    s.noise(o, t, { dur: 0.07, vol: 0.2, type: 'lowpass', from: 600 });
  }, { max: 3 }),

  chomp: Object.assign((s, o, t) => {
    // a cartoon "nom nom"
    for (const dt of [0, 0.11]) {
      s.noise(o, t + dt, { dur: 0.06, vol: 0.35, type: 'lowpass', from: 900, to: 300 });
      s.tone(o, t + dt, { type: 'triangle', from: 220, to: 140, dur: 0.07, vol: 0.2 });
    }
  }, { max: 2 }),

  twang: Object.assign((s, o, t) => {
    s.tone(o, t, { type: 'sawtooth', from: 330, to: 250, dur: 0.22, vol: 0.12, attack: 0.002 });
    s.tone(o, t, { type: 'triangle', from: 660, to: 500, dur: 0.15, vol: 0.08, attack: 0.002 });
    s.noise(o, t + 0.02, { dur: 0.22, vol: 0.08, from: 2500, to: 900, q: 2, attack: 0.03 });
  }, { max: 3 }),

  thunk: Object.assign((s, o, t) => {
    s.noise(o, t, { dur: 0.08, vol: 0.25, type: 'lowpass', from: 500 });
    s.tone(o, t, { from: 200, to: 120, dur: 0.06, vol: 0.15 });
  }, { max: 2 }),

  poof: Object.assign((s, o, t) => {
    s.tone(o, t, { type: 'triangle', from: 520, to: 180, dur: 0.3, vol: 0.22, attack: 0.01 });
    s.noise(o, t, { dur: 0.3, vol: 0.12, type: 'lowpass', from: 1200, to: 300, attack: 0.02 });
  }, { max: 2 }),

  groan: Object.assign((s, o, t) => {
    // a silly zombie "uuuhhh"
    const ctx = s.ctx;
    const src = ctx.createOscillator();
    src.type = 'sawtooth';
    src.frequency.setValueAtTime(120, t);
    src.frequency.linearRampToValueAtTime(95, t + 0.9);
    const wob = ctx.createOscillator();
    wob.frequency.value = 6;
    const wobAmt = ctx.createGain();
    wobAmt.gain.value = 4;
    wob.connect(wobAmt).connect(src.frequency);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.3, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    for (const [f, q, v] of [[520, 6, 1], [880, 8, 0.6]]) {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const lv = ctx.createGain();
      lv.gain.value = v;
      src.connect(bp).connect(lv).connect(g);
    }
    g.connect(o);
    src.start(t); wob.start(t);
    src.stop(t + 1.05); wob.stop(t + 1.05);
  }, { max: 1 }),

  sparkle: Object.assign((s, o, t) => {
    [1320, 1760, 2350].forEach((f, i) => s.tone(o, t + i * 0.05, { from: f, dur: 0.18, vol: 0.09 }));
  }, { max: 2 }),

  hop: Object.assign((s, o, t) => {
    s.noise(o, t, { dur: 0.18, vol: 0.12, from: 800, to: 2000, q: 1.5, attack: 0.03 });
    for (const dt of [0.05, 0.09]) s.noise(o, t + dt, { dur: 0.025, vol: 0.2, from: 2600, q: 6 });
  }, { max: 2 }),

  pop: Object.assign((s, o, t) => {
    s.tone(o, t, { from: 500, to: 900, dur: 0.09, vol: 0.25 });
  }, { max: 4 }),

  beep: Object.assign((s, o, t) => {
    s.tone(o, t, { type: 'square', from: 660, dur: 0.16, vol: 0.12 });
  }, { max: 1 }),

  horn: Object.assign((s, o, t) => {
    // "ta-daaa!" to start the battle
    for (const [dt, f, dur] of [[0, 392, 0.18], [0.2, 523, 0.7]]) {
      s.tone(o, t + dt, { type: 'sawtooth', from: f, dur, vol: 0.14, attack: 0.03 });
      s.tone(o, t + dt, { type: 'square', from: f / 2, dur, vol: 0.06, attack: 0.03 });
    }
  }, { max: 1 }),

  fanfare: Object.assign((s, o, t) => {
    const notes = [[0, 523], [0.14, 659], [0.28, 784], [0.42, 1047], [0.62, 784], [0.76, 1047]];
    for (const [dt, f] of notes) {
      const dur = dt >= 0.76 ? 0.8 : 0.16;
      s.tone(o, t + dt, { type: 'triangle', from: f, dur, vol: 0.22, attack: 0.01 });
      s.tone(o, t + dt, { type: 'square', from: f, dur, vol: 0.05, attack: 0.01 });
    }
  }, { max: 1 }),
};
