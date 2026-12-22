// HTML-lehed. Kõik andmed läbivad esc() / safeUrl(), sest osas B sisestavad bändid need ise.
import { CSS } from './style.js';
import { isIsoDate } from './events.js';

// Avalik lähtekood ja avaldatud versioon (commit). VERSION tuleb avaldamisel: npm run deploy -> --var VERSION:<commit>
export const SOURCE_URL = 'https://github.com/silverjaanus/skene-backstage';
let VERSION = '';
export function setVersion(v) {
  VERSION = /^[0-9a-f]{7,40}$/.test(v || '') ? v : '';
}

// Tagasiside aadress jaluses. Tuleb Cloudflare'i saladusest CONTACT_EMAIL, koodis isikuandmeid pole.
let CONTACT = '';
export function setContact(v) {
  const s = String(v || '').trim();
  CONTACT = /^[^\s@<>"'?&]+@[^\s@<>"'?&]+$/.test(s) ? s : '';
}

const MONTHS = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];
const MON_SHORT = ['jaan', 'veebr', 'märts', 'apr', 'mai', 'juuni', 'juuli', 'aug', 'sept', 'okt', 'nov', 'dets'];
const WEEKDAYS = ['pühapäev', 'esmaspäev', 'teisipäev', 'kolmapäev', 'neljapäev', 'reede', 'laupäev'];

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Lubame ainult https/http (ja meie enda linkides mailto:). Muu -> null.
export function safeUrl(u, { mailto = false } = {}) {
  if (typeof u !== 'string') return null;
  const s = u.trim();
  if (mailto && /^mailto:[^\s<>"']+@[^\s<>"']+$/i.test(s)) return s;
  try {
    const p = new URL(s);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null;
  } catch {
    return null;
  }
}

function parts(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return { y, m, d, wd };
}

export function longDate(iso) {
  const { y, m, d } = parts(iso);
  return `${d}. ${MONTHS[m - 1]} ${y}`;
}

function ext(href, text, cls = '') {
  return `<a href="${esc(href)}"${cls ? ` class="${cls}"` : ''} rel="noopener" target="_blank">${text}</a>`;
}

// Jaluse lingid: tingimused, privaatsus, teatamine (bändi lehelt koos bändi aadressiga)
function footLinks(body) {
  const base = String(body.productUrl || '/').replace(/\/?$/, '/');
  const q = body.reportSlug ? `?b=${encodeURIComponent(body.reportSlug)}${body.reportProduct ? `&p=${encodeURIComponent(body.reportProduct)}` : ''}` : '';
  return `<div class="footlinks"><a href="${esc(`${base}juhend`)}">Juhend bändidele</a> · <a href="${esc(`${base}teata${q}`)}">Teata probleemist</a> · <a href="${esc(`${base}tingimused`)}">Kasutustingimused</a> · <a href="${esc(`${base}privaatsus`)}">Privaatsus</a></div>`;
}

export function page({ title, description, canonical, image, noindex, body, scripts = [] }) {
  return `<!doctype html>
<html lang="et">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">` : ''}
${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:title" content="${esc(title)}">
${description ? `<meta property="og:description" content="${esc(description)}">` : ''}
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta property="og:type" content="website">
<meta name="theme-color" content="#1A1A1A">
<link rel="icon" type="image/png" sizes="32x32" href="/static/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/static/icons/apple-touch-icon.png">
<link rel="preload" href="/static/fonts/anton-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}</style>
</head>
<body>
<header class="top"><div class="wrap">
<a href="https://www.skene.info/" aria-label="skene.info avaleht"><img src="/static/skene-logo.svg" width="40" height="40" alt="skene.info"></a>
${body.topRight ?? `<a class="prod" href="${esc(body.productUrl)}">Skene Backstage</a>`}
</div></header>
${body.banner ?? ''}
${body.html}
<footer class="foot"><div class="wrap">
${body.footer ?? ''}
${footLinks(body)}
${CONTACT ? `<div>Tagasiside Skene Backstage'i kohta: <a href="mailto:${esc(CONTACT)}">${esc(CONTACT)}</a></div>
` : ''}<div>Leht on tehtud <a href="${esc(body.productUrl)}">Skene Backstage</a>'is · <a href="https://www.skene.info/">skene.info</a> — Eesti UG-muusika ühest kohast · Platvormi tegi <a href="https://silverjaanus.com">silverjaanus.com</a> · <a href="${SOURCE_URL}">avalik lähtekood</a>${VERSION ? ` (<a href="${SOURCE_URL}/commit/${VERSION}">versioon ${VERSION.slice(0, 7)}</a>)` : ''}</div>
</div></footer>
${scripts.map((s) => `<script src="${esc(s)}" defer></script>`).join('')}
</body>
</html>`;
}

function gigItem(e) {
  const { m, d, wd } = parts(e.d);
  const place = [e.v, e.linn || e.c].filter(Boolean).join(', ');
  const tickets = safeUrl(e.pu);
  const info = safeUrl(e.ou);
  const end = isIsoDate(e.d2) && e.d2 > e.d ? ` – ${longDate(e.d2)}` : '';
  const acts = [tickets && ext(tickets, 'Piletid'), info && ext(info, 'Info')].filter(Boolean).join('');
  return `<li class="gig">
<div class="date" aria-hidden="true"><b>${d}</b><span>${MON_SHORT[m - 1]}</span></div>
<div><h3>${esc(e.n)}</h3>
<p>${WEEKDAYS[wd].charAt(0).toUpperCase() + WEEKDAYS[wd].slice(1)}, ${longDate(e.d)}${end}${place ? ` · ${esc(place)}` : ''}</p>
${acts ? `<p class="acts">${acts}</p>` : ''}</div>
</li>`;
}

function releaseItem(e, fallbackCover) {
  const img = safeUrl(e.img) || fallbackCover;
  const link = safeUrl(e.ou) || safeUrl(e.su);
  return `<div class="rel">
${img ? `<img src="${esc(img)}" width="160" height="160" alt="" loading="lazy" decoding="async">` : '<div></div>'}
<div><h3>${esc(e.n)}</h3>
<p class="muted">${longDate(e.d)}</p>
${typeof e.a === 'string' && e.a ? `<p>${esc(e.a.charAt(0).toUpperCase() + e.a.slice(1))}</p>` : ''}
${link ? `<p class="acts">${ext(link, 'Vaata lähemalt')}</p>` : ''}</div>
</div>`;
}

function linkList(items) {
  return `<ul class="links">${items
    .map((l) => {
      const href = safeUrl(l.url, { mailto: true });
      if (!href) return '';
      const isMail = href.startsWith('mailto:');
      return `<li><a href="${esc(href)}"${isMail ? '' : ' rel="noopener me" target="_blank"'}>${esc(l.label)}</a></li>`;
    })
    .join('')}</ul>`;
}

export function bandPage({ band, links, events, canonical, origin, productUrl, noindex, banner, shopHtml = '' }) {
  const listen = links.filter((l) => l.kind === 'listen');
  const social = links.filter((l) => l.kind === 'social');
  const bio = String(band.bio || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const desc = [band.tagline, bio[0]].filter(Boolean).join('. ').slice(0, 300);

  let gigsHtml;
  if (!events.ok) gigsHtml = '<p class="muted">Kontserdiinfo pole praegu kättesaadav. Proovi hiljem uuesti.</p>';
  else if (!events.gigs.length) gigsHtml = `<p class="muted">Tulevasi kontserte skene.info kalendris praegu pole. ${ext('https://www.skene.info/', 'Vaata kõiki üritusi skene.info-s')}</p>`;
  else gigsHtml = `<ul class="gigs">${events.gigs.map(gigItem).join('')}</ul>`;

  const photo = band.photo_url
    ? `<div class="hero"><img src="${esc(band.photo_url)}"${band.photo_small ? ` srcset="${esc(band.photo_small)} 800w, ${esc(band.photo_url)} 1536w" sizes="(max-width: 1040px) 100vw, 1040px"` : ''} width="1536" height="1024" alt="${esc(band.photo_alt || band.name)}" fetchpriority="high" decoding="async"></div>`
    : '';

  const html = `<main>
${photo}
<div class="wrap">
<div class="head"><h1>${esc(band.name)}</h1>${band.tagline ? `<p class="tag">${esc(band.tagline)}${band.city ? ` · ${esc(band.city)}` : ''}</p>` : ''}</div>
${listen.length ? `<section aria-labelledby="kuula"><h2 id="kuula">Kuula</h2>${linkList(listen)}</section>` : ''}
${shopHtml}
<section aria-labelledby="kontserdid"><h2 id="kontserdid">Kontserdid</h2>${gigsHtml}</section>
${events.releases.length ? `<section aria-labelledby="reliisid"><h2 id="reliisid">${events.releases.length > 1 ? 'Reliisid' : 'Uus reliis'}</h2>${events.releases.map((e) => releaseItem(e, band.cover_url)).join('')}</section>` : ''}
${bio.length ? `<section class="bio" aria-labelledby="bandist"><h2 id="bandist">Bändist</h2>${bio.map((p) => `<p>${esc(p)}</p>`).join('')}</section>` : ''}
${social.length ? `<section aria-labelledby="jalgi"><h2 id="jalgi">Jälgi ja kirjuta</h2>${linkList(social)}</section>` : ''}
<p class="small">Kontserdid ja reliisid: <a href="https://www.skene.info/">skene.info</a></p>
</div>
</main>`;

  return page({
    title: `${band.name}${band.tagline ? ` — ${band.tagline}` : ''}`,
    description: desc,
    canonical,
    image: band.photo_url ? new URL(band.photo_url, origin).href : null,
    noindex,
    body: { html, productUrl, banner, reportSlug: band.slug },
  });
}

export function notFoundPage({ productUrl, noindex = true }) {
  const html = `<main class="wrap"><div class="box">
<h1>Sellist lehte pole</h1>
<p>Sellel aadressil pole ühtegi bändi lehte. Kas see võiks olla sinu bändi oma?</p>
<a class="cta" href="${esc(productUrl)}">Tee leht Skene Backstage'is</a>
</div></main>`;
  return page({ title: 'Sellist lehte pole — Skene Backstage', noindex, body: { html, productUrl } });
}

export function landingPage({ bands, bandHref, productUrl, noindex }) {
  const list = bands.length
    ? `<ul class="links">${bands.map((b) => `<li><a href="${esc(bandHref(b.slug))}">${esc(b.name)}</a></li>`).join('')}</ul>`
    : '';
  const html = `<main class="wrap"><div class="box">
<h1>Skene Backstage</h1>
<p>Bändi või artisti koduleht skene.info all: pildid, kuulamiskohad ja kontserdid ühes kohas. Ilma koodita ja tasuta.</p>
<p>Soovi korral saad lehele teha ka merchipoe. Ostja valib pakiautomaadi ja maksab otse bändi Stripe'i kontole. Skene Backstage vahendustasu ei võta.</p>
<p><a class="cta" href="/login">Tee oma bändile leht</a></p>
<p class="muted">Leht on juba olemas? <a href="/login">Logi sisse</a>. Kuidas alustada, loe <a href="/juhend">juhendist</a>.</p>
${bands.length ? `<p class="muted">Lehed Skene Backstage'is:</p>${list}` : ''}
</div></main>`;
  return page({
    title: 'Skene Backstage — bändi koduleht skene.info all',
    description: 'Tasuta koduleht ja merchipood bändile skene.info all: pildid, kuulamiskohad, kontserdid ja pood, mille raha läheb otse bändile.',
    noindex,
    body: { html, productUrl },
  });
}
