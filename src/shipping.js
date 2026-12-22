// Saatmine: bändi valikud (Omniva, DPD, Smartposti, kokkuleppel) ja pakiautomaatide nimekiri.
// Nimekiri on fail /static/automaadid.json (scripts/automaadid.mjs), loeme selle Workeri staatilistest failidest.
import { esc } from './render.js';
import { formatEur } from './shop.js';

// free = automaatide nimekirja meil pole, ostja kirjutab automaadi ise (Smartposti nimekiri vajab Posti lepingut)
export const CARRIERS = {
  omniva: { label: 'Omniva pakiautomaat', short: 'Omniva', col: 'ship_omniva_cents' },
  dpd: { label: 'DPD pakiautomaat', short: 'DPD', col: 'ship_dpd_cents' },
  smartpost: { label: 'Smartposti pakiautomaat', short: 'Smartposti', col: 'ship_smartpost_cents', free: true },
};
export const FREE_TEXT_MIN = 3;
export const FREE_TEXT_MAX = 120;

// Ostja kirjutatud automaat: üks rida, ilma juhtmärkideta
export function cleanFreeText(raw) {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length > FREE_TEXT_MAX ? s.slice(0, FREE_TEXT_MAX) : s;
}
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

// Ostja valik vormist ("omniva:96428", "dpd:EE90288", "smartpost" + tekst, "pickup")
// -> { method, cents, pointId, pointName } või null (valik puudu/vale) või { error: 'tekst' } (Smartposti automaat kirjutamata)
export function resolveShipChoice(band, lockers, raw, freeText) {
  const methods = bandShipMethods(band);
  if (!methods.length) return { method: null, cents: 0, pointId: null, pointName: null }; // bänd saatmist ei paku
  const [method, id] = String(raw || '').split(':');
  const m = methods.find((x) => x.method === method);
  if (!m) return null;
  if (method === 'pickup') return { method, cents: 0, pointId: null, pointName: null };
  if (CARRIERS[method].free) {
    const text = cleanFreeText(freeText);
    if (text.length < FREE_TEXT_MIN) return { error: 'tekst' };
    return { method, cents: m.cents, pointId: null, pointName: text };
  }
  const p = (lockers[method] || []).find((x) => x[0] === id);
  if (!p) return null;
  return { method, cents: m.cents, pointId: p[0], pointName: `${p[1]}, ${p[3]}, ${p[2]}` };
}

export function shipLabel(order) {
  if (!order.ship_method) return '';
  if (order.ship_method === 'pickup') return PICKUP_LABEL;
  return `${CARRIERS[order.ship_method]?.label || order.ship_method}: ${order.ship_point_name || order.ship_point_id || 'andmed kustutatud'}`;
}

// Rida kirjas ja aitäh-lehel. Kokkuleppel kättesaamise silt algab ise sõnaga „Kättesaamine“.
export function shipLine(order) {
  const label = shipLabel(order);
  return !label || order.ship_method === 'pickup' ? label : `Kättesaamine: ${label}`;
}

// Avaliku tootelehe valik: üks <select>, asulate kaupa grupeeritud. Töötab ilma JavaScriptita.
export function shipSelectHtml(band, lockers) {
  const methods = bandShipMethods(band);
  if (!methods.length) return '';
  const price = (c) => (c ? formatEur(c) : 'tasuta');
  const towns = new Map();
  for (const m of methods) {
    if (m.method === 'pickup' || CARRIERS[m.method].free) continue;
    for (const p of lockers[m.method] || []) {
      if (!towns.has(p[2])) towns.set(p[2], []);
      towns.get(p[2]).push(`<option value="${esc(`${m.method}:${p[0]}`)}">${esc(CARRIERS[m.method].short)} · ${esc(p[1])} (${price(m.cents)})</option>`);
    }
  }
  const free = methods.filter((m) => m.method !== 'pickup' && CARRIERS[m.method].free);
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
${free.map((m) => `<option value="${esc(m.method)}">${esc(m.label)} — kirjuta automaat ise (${price(m.cents)})</option>`).join('')}
${groups}
</select></div>
${free.length ? `<div class="field shiptext"><label><span>Smartposti automaat (kui valisid Smartposti)</span>
<input type="text" name="ship_text" maxlength="${FREE_TEXT_MAX}" placeholder="Automaadi nimi ja linn" autocomplete="off"></label>
<p class="small">Smartposti automaatide nimekirja me automaatselt ei tõmba, seepärast neid otsingus pole. Kui soovid Smartposti, kirjuta täpselt, millisesse automaati pakk saata: automaadi nimi ja linn. Automaadi leiad <a href="https://www.smartposti.ee/" target="_blank" rel="noopener">smartposti.ee</a> kaardilt. Kui nimest ei saa aru, võtab bänd sinuga ühendust.</p></div>` : ''}
${carriers.length ? `<p class="small">${esc(carriers.join(' · '))}. Automaat saadab paki koodi sinu telefonile, seepärast küsib makseleht telefoninumbrit.</p>` : ''}`;
}
