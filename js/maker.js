// "Make your own fighter": Isaac picks a name, a body, a colour, a size, an attack and powers,
// sets health, attack and speed, and decides how many points it costs.
import { KINDS, KIND_ORDER, makePortraits } from './fighters.js?v=9';
import { TIER_VALUE } from './sim.js?v=9';
import { TIER_PRICE } from './store.js?v=9';
import { ATTACKS, EXTRAS, COLORS, blankCharacter, registerCustom, guessWorth, tierFor } from './custom.js?v=9';
import { escapeHtml } from './shop.js?v=9';

const $ = (id) => document.getElementById(id);
const PREVIEW = 'mine_preview';

export class Maker {
  /** hooks: onSave(def), redraw() (puts the game picture back after drawing the preview). */
  constructor({ lib, renderer, environment, portraits, sound, hooks }) {
    this.lib = lib;
    this.renderer = renderer;
    this.environment = environment;
    this.portraits = portraits;
    this.sound = sound;
    this.hooks = hooks;
    this.def = null;
    this.timer = 0;

    $('makerClose').addEventListener('click', () => this.close());
    $('mkSave').addEventListener('click', () => this.save());
    $('mkTest').addEventListener('click', () => this.test());
    $('mkName').addEventListener('input', () => { this.def.name = $('mkName').value; this.changed(false); });
    $('mkPrice').addEventListener('input', () => { this.def.price = Math.max(0, Math.min(99999, +$('mkPrice').value | 0)); });
    $('mkSize').addEventListener('input', () => { this.def.size = +$('mkSize').value; this.changed(); });
    for (const key of ['health', 'power', 'speed']) {
      const input = $('mk_' + key);
      input.addEventListener('input', () => { this.def[key] = +input.value; this.changed(false); });
    }
    for (const id of ['mkBodies', 'mkColors', 'mkAttacks', 'mkExtras']) $(id).addEventListener('click', (e) => this.pick(e));
  }

  get isOpen() { return !$('makerUI').hidden; }

  /** Opens the maker for a new character, or to change one (def). */
  open(def = null) {
    this.def = def ? JSON.parse(JSON.stringify(def)) : blankCharacter();
    this.editing = !!def;
    $('makerTitle').textContent = def ? `Change ${def.name}` : 'Make your own fighter';
    this.fill();
    $('makerUI').hidden = false;
    this.changed();
    setTimeout(() => $('mkName').focus(), 50);
  }

  close() { $('makerUI').hidden = true; }

  /** Puts the character's choices into the form. */
  fill() {
    const d = this.def;
    $('mkName').value = d.name;
    $('mkPrice').value = d.price;
    $('mkSize').value = d.size;
    for (const key of ['health', 'power', 'speed']) $('mk_' + key).value = d[key];
    $('mkBodies').innerHTML = KIND_ORDER.map((k) =>
      `<button data-body="${k}" title="${KINDS[k].label}"><img alt="" src="${this.portraits[k]}"><span>${KINDS[k].label}</span></button>`).join('');
    $('mkColors').innerHTML = COLORS.map((c) =>
      `<button data-color="${c}" class="swatch" style="background:${c || 'linear-gradient(135deg,#ddd 45%,#c33 50%,#ddd 55%)'}" title="${c ? '' : 'No colour'}"></button>`).join('');
    $('mkAttacks').innerHTML = Object.entries(ATTACKS).map(([k, a]) => `<button data-attack="${k}">${a.label}</button>`).join('');
    $('mkExtras').innerHTML = Object.entries(EXTRAS).map(([k, a]) => `<button data-extra="${k}">${a.label}</button>`).join('');
    this.mark();
  }

  /** Lights up the chosen buttons and the slider numbers. */
  mark() {
    const d = this.def;
    document.querySelectorAll('#mkBodies button').forEach((b) => b.classList.toggle('on', b.dataset.body === d.body));
    document.querySelectorAll('#mkColors button').forEach((b) => b.classList.toggle('on', b.dataset.color === d.color));
    document.querySelectorAll('#mkAttacks button').forEach((b) => b.classList.toggle('on', b.dataset.attack === d.attack));
    document.querySelectorAll('#mkExtras button').forEach((b) => b.classList.toggle('on', d.extras.includes(b.dataset.extra)));
    for (const key of ['health', 'power', 'speed']) $('mkv_' + key).textContent = d[key];
    const size = d.size;
    $('mkv_size').textContent = size < 0.8 ? 'Tiny' : size < 1.15 ? 'Normal' : size < 1.5 ? 'Big' : size < 1.85 ? 'Huge' : 'Giant';
  }

  pick(e) {
    const b = e.target.closest('button');
    if (!b) return;
    const d = this.def;
    if (b.dataset.body) d.body = b.dataset.body;
    else if (b.dataset.color != null) d.color = b.dataset.color;
    else if (b.dataset.attack) d.attack = b.dataset.attack;
    else if (b.dataset.extra) {
      const x = b.dataset.extra;
      d.extras = d.extras.includes(x) ? d.extras.filter((e2) => e2 !== x) : [...d.extras, x];
    }
    if (this.sound) this.sound.play('pop', null, 0.5);
    this.changed(!!(b.dataset.body || b.dataset.color != null));
  }

  /** Something changed: update the numbers, and the picture if the look changed. */
  changed(look = true) {
    delete this.def.worth;   // the strength test has to be run again
    this.mark();
    const w = guessWorth(this.def);
    $('mkWorth').innerHTML = `About as strong as <b>${fmt(w)}</b> ${w === 1 ? 'human' : 'humans'} (a guess)`;
    $('mkFair').textContent = `A fair price would be about ${fairPrice(w)} points.`;
    if (look) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.drawPreview(), 120);
    }
  }

  drawPreview() {
    registerCustom(this.lib, { ...this.def, id: PREVIEW }, { preview: true });
    const pics = makePortraits(this.renderer, this.lib, this.environment, [PREVIEW]);
    $('mkPic').src = pics[PREVIEW];
    this.hooks.redraw();
  }

  /** Runs quick battles against humans and attack dogs to see how strong it really is. */
  test() {
    const btn = $('mkTest');
    btn.disabled = true;
    btn.textContent = 'Testing…';
    setTimeout(async () => {
      registerCustom(this.lib, { ...this.def, id: PREVIEW }, { preview: true });
      const bal = await import('./balance.js?v=9');
      const w = bal.worth(PREVIEW, 10).v;
      this.def.worth = w;
      $('mkWorth').innerHTML = `About as strong as <b>${fmt(w)}</b> ${w === 1 ? 'human' : 'humans'} (tested!)`;
      $('mkFair').textContent = `That's like ${tierFor(w)} tier. A fair price would be about ${fairPrice(w)} points.`;
      btn.disabled = false;
      btn.textContent = 'Test again';
    }, 30);
  }

  save() {
    const d = this.def;
    d.name = d.name.trim();
    if (!d.name) {
      $('mkName').focus();
      $('mkName').classList.add('shake');
      setTimeout(() => $('mkName').classList.remove('shake'), 500);
      return;
    }
    d.price = Math.max(0, +$('mkPrice').value | 0);
    if (this.sound) this.sound.play('chime');
    this.close();
    this.hooks.onSave(JSON.parse(JSON.stringify(d)), this.editing);
  }
}

const fmt = (v) => (v >= 10 ? Math.round(v) : Math.round(v * 2) / 2);

/** A price that matches what the shop asks for fighters this strong. */
function fairPrice(w) {
  const tiers = Object.entries(TIER_VALUE).sort((a, b) => a[1] - b[1]);
  if (w <= tiers[0][1]) return 0;
  for (let i = 1; i < tiers.length; i++) {
    const [t0, v0] = tiers[i - 1], [t1, v1] = tiers[i];
    if (w <= v1) {
      const k = (w - v0) / (v1 - v0);
      return Math.round((TIER_PRICE[t0] + (TIER_PRICE[t1] - TIER_PRICE[t0]) * k) / 10) * 10;
    }
  }
  return Math.round(TIER_PRICE.S * (w / 10) / 10) * 10;
}

export { escapeHtml };
