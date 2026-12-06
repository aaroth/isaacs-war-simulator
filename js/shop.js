// The shop: every kind of fighter by Isaac's tier list, with what it costs, a Buy button,
// and ★★ / ★★★ upgrades for the ones he already has.
import { KINDS, TIERS } from './fighters.js?v=7';

const $ = (id) => document.getElementById(id);

export class Shop {
  /** portraits: kind -> picture. hooks: onChange, onMake, onEdit(id), onDelete(id). */
  constructor({ store, portraits, sound, hooks }) {
    this.store = store;
    this.portraits = portraits;
    this.sound = sound;
    this.hooks = hooks;
    $('shopClose').addEventListener('click', () => this.close());
    $('makeBtn').addEventListener('click', () => this.hooks.onMake());
    $('shopList').addEventListener('click', (e) => this.click(e));
  }

  get isOpen() { return !$('shopUI').hidden; }

  open() {
    this.render();
    $('shopUI').hidden = false;
  }

  close() { $('shopUI').hidden = true; }

  click(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const s = this.store;
    if (b.dataset.buy) {
      if (s.buy(b.dataset.buy)) this.bought(b);
    } else if (b.dataset.up) {
      if (s.upgrade(b.dataset.up)) this.bought(b);
    } else if (b.dataset.edit) {
      this.hooks.onEdit(b.dataset.edit);
    } else if (b.dataset.del) {
      this.hooks.onDelete(b.dataset.del);
    }
  }

  bought(button) {
    if (this.sound) { this.sound.play('coin'); this.sound.play('sparkle'); }
    const card = button.closest('.card');
    this.render();
    // a little flash on the card that was bought
    const again = card && $('shopList').querySelector(`.card[data-kind="${card.dataset.kind}"]`);
    if (again) again.classList.add('flash');
    this.hooks.onChange();
  }

  render() {
    const s = this.store;
    $('shopPoints').textContent = s.points;
    const box = $('shopList');
    box.innerHTML = '';
    for (const tier of TIERS) {
      const kinds = tier.kinds.filter((k) => KINDS[k]);
      if (!kinds.length) continue;
      const h = document.createElement('h3');
      h.innerHTML = tier.custom ? 'Your own fighters' : `<span class="tierbadge">${tier.name}</span> tier`;
      box.appendChild(h);
      const row = document.createElement('div');
      row.className = 'cards';
      for (const kind of kinds) row.appendChild(this.card(kind));
      box.appendChild(row);
    }
  }

  card(kind) {
    const s = this.store;
    const info = KINDS[kind];
    const owned = s.owns(kind);
    const el = document.createElement('div');
    el.className = 'card ' + (owned ? 'owned' : 'locked');
    el.dataset.kind = kind;
    const price = s.price(kind);
    let act = '';
    if (!owned) {
      const short = price - s.points;
      act = `<button data-buy="${kind}" ${short > 0 ? 'disabled' : ''}>Buy · ${price}</button>`
        + (short > 0 ? `<small class="need">${short} more points</small>` : '');
    } else {
      const stars = s.maxStars(kind);
      act = `<span class="have">${price ? 'Yours!' : 'Free'}</span>`;
      if (stars < 3) {
        const cost = s.upgradePrice(kind, stars + 1);
        act += `<button data-up="${kind}" ${s.points < cost ? 'disabled' : ''} title="Stronger: more health and harder hits">${'★'.repeat(stars + 1)} · ${cost}</button>`;
      } else {
        act += '<span class="have gold">★★★</span>';
      }
    }
    if (info.custom) act += `<div class="mine"><button data-edit="${kind}">Change</button><button data-del="${kind}">Delete</button></div>`;
    el.innerHTML = `<img alt="" src="${this.portraits[kind] || ''}"><b>${escapeHtml(info.label)}</b><small>${escapeHtml(info.power)}</small>`
      + (owned ? '' : '<span class="lock" aria-label="locked">🔒</span>')
      + `<div class="act">${act}</div>`;
    return el;
  }
}

export function escapeHtml(t) {
  return String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
