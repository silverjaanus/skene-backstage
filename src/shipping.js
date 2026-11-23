// Saatmine: bändi valikud (Omniva, DPD, kokkuleppel) ja pakiautomaatide nimekiri.
// Nimekiri on fail /static/automaadid.json (scripts/automaadid.mjs), loeme selle Workeri staatilistest failidest.
import { esc } from './render.js';
import { formatEur } from './shop.js';

export const CARRIERS = {
  omniva: { label: 'Omniva pakiautomaat', col: 'ship_omniva_cents' },
  dpd: { label: 'DPD pakiautomaat', col: 'ship_dpd_cents' },
};
export const PICKUP_LABEL = 'Kättesaamine kokkuleppel (nt kontserdil)';
export const MAX_SHIP_CENTS = 5000;

// "" -> null (ei paku), "0" -> 0 (tasuta), "3,50" -> 350; vale -> undefined
export function parseShipPrice(raw) {
  const s = String(raw ?? '').replace(/[€\s]/g, '').replace(',', '.');
  if (s === '') return null;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(s)) return undefined;
  const c = Math.round(Number(s) * 100);
  return c <= MAX_SHIP_CENTS ? c : undefined;
}

// Bändi pakutavad viisid: [{ method, cents, label }]
export function bandShipMethods(band) {
  const out = [];
  for (const [method, c] of Object.entries(CARRIERS)) {
    const cents = band[c.col];
    if (cents !== null && cents !== undefined) out.push({ method, cents, label: c.label });
  }
  if (band.ship_pickup) out.push({ method: 'pickup', cents: 0, label: PICKUP_LABEL });
  return out;
}

let cache = null;
let cacheAt = 0;
export async function loadLockers(env, origin) {
  if (cache && Date.now() - cacheAt < 3600_000) return cache;
  try {
    const res = await env.ASSETS.fetch(new Request(`${origin}/static/automaadid.json`));
    if (!res.ok) throw new Error(`automaadid ${res.status}`);
    const j = await res.json();
    cache = { uuendatud: j.uuendatud, omniva: j.omniva || [], dpd: j.dpd || [] };
    cacheAt = Date.now();
  } catch (e) {
    console.log('automaatide nimekiri', e.message);
    if (!cache) return { uuendatud: null, omniva: [], dpd: [] };
  }
  return cache;
}

// Ostja valik vormist ("omniva:96428", "dpd:EE90288", "pickup") -> { method, cents, pointId, pointName } või null
export function resolveShipChoice(band, lockers, raw) {
  const methods = bandShipMethods(band);
  if (!methods.length) return { method: null, cents: 0, pointId: null, pointName: null }; // bänd saatmist ei paku
  const [method, id] = String(raw || '').split(':');
  const m = methods.find((x) => x.method === method);
  if (!m) return null;
  if (method === 'pickup') return { method, cents: 0, pointId: null, pointName: null };
  const p = (lockers[method] || []).find((x) => x[0] === id);
  if (!p) return null;
  return { method, cents: m.cents, pointId: p[0], pointName: `${p[1]}, ${p[3]}, ${p[2]}` };
}

export function shipLabel(order) {
  if (!order.ship_method) return '';
  if (order.ship_method === 'pickup') return PICKUP_LABEL;
  return `${CARRIERS[order.ship_method]?.label || order.ship_method}: ${order.ship_point_name || order.ship_point_id}`;
}

// Avaliku tootelehe valik: üks <select>, asulate kaupa grupeeritud. Töötab ilma JavaScriptita.
export function shipSelectHtml(band, lockers) {
  const methods = bandShipMethods(band);
  if (!methods.length) return '';
  const price = (c) => (c ? formatEur(c) : 'tasuta');
  const towns = new Map();
  for (const m of methods) {
    if (m.method === 'pickup') continue;
    for (const p of lockers[m.method] || []) {
      if (!towns.has(p[2])) towns.set(p[2], []);
      towns.get(p[2]).push(`<option value="${esc(`${m.method}:${p[0]}`)}">${esc(m.method === 'omniva' ? 'Omniva' : 'DPD')} · ${esc(p[1])} (${price(m.cents)})</option>`);
    }
  }
  const groups = [...towns.keys()]
    .sort((a, b) => a.localeCompare(b, 'et'))
    .map((t) => `<optgroup label="${esc(t)}">${towns.get(t).join('')}</optgroup>`)
    .join('');
  const pickup = methods.find((m) => m.method === 'pickup');
  const carriers = methods.filter((m) => m.method !== 'pickup').map((m) => `${m.label} ${price(m.cents)}`);
  return `<div class="field shipbox"><span>Kättesaamine</span>
${towns.size ? `<div class="shipsearch" hidden>
<input type="search" class="shipq" placeholder="Kirjuta linn või automaadi nimi, nt Tartu" aria-label="Otsi pakiautomaati" autocomplete="off">
<ul class="shipres" role="listbox" aria-label="Leitud automaadid" hidden></ul>
<p class="shipchosen" aria-live="polite" hidden></p>
<p class="small shipor">või vali nimekirjast:</p>
</div>` : ''}
<select name="ship" required class="shipsel" aria-label="Kättesaamine">
<option value="">— vali —</option>
${pickup ? `<option value="pickup">${esc(PICKUP_LABEL)} (tasuta)</option>` : ''}
${groups}
</select></div>
${carriers.length ? `<p class="small">${esc(carriers.join(' · '))}. Automaat saadab paki koodi sinu telefonile, seepärast küsib makseleht telefoninumbrit.</p>` : ''}`;
}
