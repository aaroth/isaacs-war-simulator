// Isaac's points, the fighters he has bought, their upgrades, and the characters he made himself.
// All kept in the browser (localStorage), so they are still there next time.
import { KINDS } from './fighters.js?v=7';

const KEY = 'isaacs-war-simulator.save';
export const TIER_PRICE = { S: 1000, 'A++': 200, 'A+': 120, A: 70, B: 40, C: 20, D: 0, F: 0 };
export const START_KINDS = ['human', 'bird'];
export const VOTE_PRIZE = 10;
const round10 = (n) => Math.round(n / 10) * 10;

export class Store {
  constructor() {
    this.points = 0;
    this.owned = new Set(START_KINDS);
    this.stars = {};       // kind -> best upgrade bought (2 or 3)
    this.custom = [];      // Isaac's own characters (see maker.js)
    this.listeners = [];
    this.load();
  }

  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY)); } catch { /* nothing saved, or private browsing */ }
    if (!d) return;
    this.points = Math.max(0, d.points | 0);
    for (const k of d.owned || []) this.owned.add(k);
    this.stars = d.stars || {};
    this.custom = Array.isArray(d.custom) ? d.custom : [];
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify({ points: this.points, owned: [...this.owned], stars: this.stars, custom: this.custom }));
    } catch { /* full or private browsing: keep going without saving */ }
    for (const fn of this.listeners) fn();
  }

  onChange(fn) { this.listeners.push(fn); }

  price(kind) {
    const info = KINDS[kind];
    if (!info) return 0;
    return info.price != null ? info.price : TIER_PRICE[info.tier] || 0;
  }

  upgradePrice(kind, star) {
    const p = this.price(kind);
    return star === 2 ? round10(Math.max(20, p * 0.5)) : round10(Math.max(50, p));
  }

  owns(kind) { return this.owned.has(kind) || this.price(kind) === 0; }

  /** The best upgrade bought for a kind: 1 (none), 2 or 3 stars. */
  maxStars(kind) { return this.owns(kind) ? this.stars[kind] || 1 : 0; }

  buy(kind) {
    const p = this.price(kind);
    if (this.owns(kind) || this.points < p) return false;
    this.points -= p;
    this.owned.add(kind);
    this.save();
    return true;
  }

  upgrade(kind) {
    const next = this.maxStars(kind) + 1;
    if (!this.owns(kind) || next > 3) return false;
    const p = this.upgradePrice(kind, next);
    if (this.points < p) return false;
    this.points -= p;
    this.stars[kind] = next;
    this.save();
    return true;
  }

  addPoints(n) {
    this.points += n;
    this.save();
  }

  saveCustom(def) {
    const i = this.custom.findIndex((c) => c.id === def.id);
    if (i >= 0) this.custom[i] = def; else this.custom.push(def);
    this.save();
  }

  removeCustom(id) {
    this.custom = this.custom.filter((c) => c.id !== id);
    this.owned.delete(id);
    delete this.stars[id];
    this.save();
  }
}
