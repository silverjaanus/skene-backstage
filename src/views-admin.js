// Backstage'i sisselogimise ja admin-paneeli lehed.
import { esc, page } from './render.js';

const LISTEN = ['Spotify', 'Bandcamp', 'Apple Music', 'YouTube Music', 'YouTube', 'Tidal', 'Deezer', 'Amazon Music', 'SoundCloud'];
const SOCIAL = ['Instagram', 'Facebook', 'TikTok', 'Koduleht', 'E-post', 'Threads', 'Bluesky'];

const MSGS = {
  created: ['ok', 'Leht on loodud. See on praegu mustand: täida andmed ja vajuta „Avalda", kui oled valmis.'],
  saved: ['ok', 'Salvestatud.'],
  public: ['ok', 'Leht on nüüd avalik.'],
  draft: ['ok', 'Leht on nüüd mustand ja avalikult ei paista.'],
  imgdel: ['ok', 'Pilt eemaldatud.'],
};

function adminPage({ title, user, productUrl, html, banner, scripts = [] }) {
  const topRight = user
    ? `<form method="post" action="/logout" class="row" style="gap:8px"><a class="prod" href="/admin">${esc(user.email)}</a><button class="small ghost" style="color:var(--paber);border-color:var(--hdrmuted)">Logi välja</button></form>`
    : undefined;
  return page({ title: `${title} — Skene Backstage`, noindex: true, body: { html, productUrl, topRight, banner }, scripts });
}

function note(code, extra) {
  const m = MSGS[code];
  if (!m) return '';
  return `<p class="note ${m[0]}">${esc(m[1])}${extra ? ` ${esc(extra)}` : ''}</p>`;
}

export function loginPage({ productUrl, email = '', error, sent, devLink }) {
  let body;
  if (sent) {
    body = `<h1>Vaata postkasti</h1>
<p>Kui aadress <b>${esc(sent)}</b> on õige, jõuab sinna mõne minuti jooksul kiri sisselogimise lingiga. Link kehtib 15 minutit.</p>
<p class="muted">Kirja pole? Vaata rämpsposti kausta või <a href="/login">proovi uuesti</a>.</p>
${devLink ? `<p class="note">Testrežiim: kirja ei saadetud. Logi sisse siit: <a href="${esc(devLink)}">sisselogimise link</a></p>` : ''}`;
  } else {
    body = `<h1>Logi sisse</h1>
<p>Kirjuta oma e-posti aadress. Saadame sinna lingi, millega saad sisse logida. Parooli pole vaja. Kui sul veel kontot pole, luuakse see esimesel sisselogimisel.</p>
${error ? `<p class="note">${esc(error)}</p>` : ''}
<form method="post" action="/login" class="card">
<label class="field"><span>E-post</span><input type="email" name="email" value="${esc(email)}" required autocomplete="email" inputmode="email"></label>
<button>Saada mulle link</button>
</form>`;
  }
  return adminPage({ title: 'Logi sisse', productUrl, html: `<main class="wrap"><div class="box">${body}</div></main>` });
}

// Lingi avamine ei logi kohe sisse (postiprogrammid avavad linke ise), vaja on nupuvajutust.
export function confirmPage({ productUrl, token, error }) {
  const body = error
    ? `<h1>Link ei kehti</h1><p>${esc(error)}</p><p><a class="cta" href="/login">Küsi uus link</a></p>`
    : `<h1>Logi sisse</h1><p>Vajuta nuppu, et Skene Backstage'isse sisse logida.</p>
<form method="post" action="/login/kinnita"><input type="hidden" name="t" value="${esc(token)}"><button>Logi sisse</button></form>`;
  return adminPage({ title: 'Logi sisse', productUrl, html: `<main class="wrap"><div class="box">${body}</div></main>` });
}

export function dashboardPage({ user, bands, bandHref, productUrl, error, values = {}, maxBands, platform = false }) {
  const list = bands.length
    ? `<ul class="blist">${bands
        .map(
          (b) => `<li><div><b>${esc(b.name)}</b> <span class="tagst">${b.status === 'public' ? 'avalik' : b.status === 'suspended' ? 'peatatud' : 'mustand'}</span><br><span class="small">${esc(bandHref(b.slug))}</span></div>
<div class="row"><a class="btn" href="/admin/b/${esc(b.slug)}">Muuda</a>${b.status === 'public' ? `<a class="btn ghost" href="${esc(bandHref(b.slug))}" target="_blank" rel="noopener">Vaata</a>` : ''}</div></li>`
        )
        .join('')}</ul>`
    : '<p class="muted">Sul pole veel ühtegi lehte.</p>';
  const canCreate = bands.length < maxBands;
  const html = `<main class="wrap adm">
<h1>Sinu lehed</h1>
${platform ? '<p><a class="btn ghost" href="/admin/platvorm">Platvorm: kõik lehed ja teated</a></p>' : ''}
${error ? `<p class="note">${esc(error)}</p>` : ''}
${list}
${canCreate ? `<h2>Uus leht</h2>
<form method="post" action="/admin/uus" class="card">
<label class="field"><span>Bändi või artisti nimi</span><input type="text" name="name" required maxlength="80" value="${esc(values.name || '')}" data-slug-from></label>
<label class="field"><span>Aadress</span><span class="addr"><input type="text" name="slug" required maxlength="100" value="${esc(values.slug || '')}" data-slug autocapitalize="off" spellcheck="false"><span>.skene.info</span></span>
<small>Kirjuta ainult nimi, lõpp <b>.skene.info</b> lisandub ise. Lubatud on väikesed tähed a–z, numbrid ja sidekriips. <span data-slug-status aria-live="polite"></span></small></label>
<button>Loo leht</button>
</form>` : `<p class="muted">Ühe kontoga saab teha kuni ${maxBands} lehte.</p>`}
</main>`;
  return adminPage({ title: 'Sinu lehed', user, productUrl, html, scripts: ['/static/admin.js?v=5'] });
}

function linkRows(kind, links, suggestions) {
  const rows = [...links, { label: '', url: '' }, { label: '', url: '' }];
  return `<div id="${kind}-list">${rows
    .map(
      (l) => `<div class="lrow">
<input type="text" name="${kind}_label" value="${esc(l.label)}" placeholder="Nimi (nt ${esc(suggestions[0])})" list="${kind}-names" maxlength="40" aria-label="Lingi nimi">
<input type="text" name="${kind}_url" value="${esc(l.url)}" placeholder="${kind === 'social' ? 'https://… või e-posti aadress' : 'https://…'}" maxlength="500" aria-label="Lingi aadress" inputmode="url" autocapitalize="off" spellcheck="false">
<div class="ctl"><button type="button" class="small ghost" data-act="up" aria-label="Liiguta üles">↑</button><button type="button" class="small ghost" data-act="down" aria-label="Liiguta alla">↓</button><button type="button" class="small ghost" data-act="del" aria-label="Eemalda">✕</button></div>
</div>`
    )
    .join('')}</div>
<datalist id="${kind}-names">${suggestions.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
<p><button type="button" class="small ghost" data-act="add" data-list="${kind}-list">+ Lisa rida</button></p>`;
}

function imageSlot({ slug, kind, title, help, current }) {
  return `<div class="card" data-img-area="${kind}">
<h2>${title}</h2>
<p class="small">${help}</p>
${current ? `<img class="thumb" src="${esc(current)}" alt="">` : '<p class="muted">Pilti pole veel lisatud.</p>'}
<label class="field"><span>${current ? 'Vaheta pilti' : 'Lisa pilt'}</span><input type="file" accept="image/*" data-kind="${kind}" data-url="/admin/b/${esc(slug)}/pilt"></label>
<p class="small" data-img-msg="${kind}" aria-live="polite"></p>
${current ? `<form method="post" action="/admin/b/${esc(slug)}/pilt-eemalda"><input type="hidden" name="liik" value="${kind}"><button class="small ghost">Eemalda pilt</button></form>` : ''}
</div>`;
}

export function editPage({ user, band, links, productUrl, publicUrl, msg, extra }) {
  const listen = links.filter((l) => l.kind === 'listen');
  const social = links.filter((l) => l.kind === 'social').map((l) => ({ ...l, url: l.url.startsWith('mailto:') ? l.url.slice(7) : l.url }));
  const isPublic = band.status === 'public';
  const html = `<main class="wrap adm">
<p class="small"><a href="/admin">← Sinu lehed</a></p>
<h1>${esc(band.name)}</h1>
<p class="row"><span class="tagst">${isPublic ? 'avalik' : band.status === 'suspended' ? 'peatatud' : 'mustand'}</span> <span class="small">${esc(publicUrl)}</span></p>
${note(msg, extra)}
${band.status === 'suspended' ? `<p class="note">Leht on peatatud${band.suspended_reason ? `: ${esc(band.suspended_reason)}` : ''}. Leht ja pood ei ole avalikult nähtavad. Küsimuste korral vasta peatamise kirjale.</p>` : ''}
<div class="card row" style="justify-content:space-between">
<span class="row"><a class="btn ghost" href="/admin/b/${esc(band.slug)}/eelvaade" target="_blank" rel="noopener">Vaata, milline leht välja näeb</a><a class="btn ghost" href="/admin/b/${esc(band.slug)}/pood">Pood</a></span>
${band.status === 'suspended' ? '<span class="muted">Leht on peatatud.</span>' : `<form method="post" action="/admin/b/${esc(band.slug)}/olek"><input type="hidden" name="status" value="${isPublic ? 'draft' : 'public'}"><button${isPublic ? ' class="ghost"' : ''}>${isPublic ? 'Muuda mustandiks' : 'Avalda'}</button></form>`}
</div>
${imageSlot({ slug: band.slug, kind: 'photo', title: 'Põhipilt', help: 'Suur pilt lehe ülaosas, kõige parem laiuformaadis (nt 3:2). Pilt vähendatakse enne üleslaadimist veebisuuruseks.', current: band.photo_small || band.photo_url })}
${imageSlot({ slug: band.slug, kind: 'cover', title: 'Albumi kaanepilt', help: 'Ruudukujuline. Näidatakse uue reliisi juures, kui skene.info-s reliisil oma pilti pole.', current: band.cover_url })}
<form method="post" action="/admin/b/${esc(band.slug)}" data-keep>
<div class="card">
<h2>Põhiandmed</h2>
<label class="field"><span>Nimi</span><input type="text" name="name" value="${esc(band.name)}" required maxlength="80"></label>
<label class="field"><span>Rida nime all</span><input type="text" name="tagline" value="${esc(band.tagline || '')}" maxlength="120"><small>Näiteks žanr: „Eksperimentaalne doom / rituaalmetal".</small></label>
<label class="field"><span>Linn</span><input type="text" name="city" value="${esc(band.city || '')}" maxlength="60"></label>
<label class="field"><span>Bändist</span><textarea name="bio" maxlength="3000">${esc(band.bio || '')}</textarea><small>Uus lõik tuleb tühja reaga.</small></label>
<label class="field"><span>Nimi skene.info kalendris</span><input type="text" name="feed_names" value="${esc(band.feed_names || '')}" maxlength="200"><small>Kontserdid tulevad skene.info-st selle nime järgi. Tühi = sama mis bändi nimi. Mitu nime eralda komaga.</small></label>
</div>
<div class="card"><h2>Kuula</h2><p class="small">Kuulamiskohad: Spotify, Bandcamp, Apple Music jne. Järjekorda saad muuta nooltega.</p>${linkRows('listen', listen, LISTEN)}</div>
<div class="card"><h2>Jälgi ja kirjuta</h2><p class="small">Sotsiaalmeedia, koduleht ja e-post.</p>${linkRows('social', social, SOCIAL)}</div>
<p><button>Salvesta</button></p>
</form>
</main>`;
  return adminPage({ title: band.name, user, productUrl, html, scripts: ['/static/admin.js?v=5'] });
}

export function previewBanner({ slug, status }) {
  return `<div class="banner"><div class="wrap"><span>Eelvaade${status === 'public' ? '' : ' · leht on mustand ja avalikult ei paista'}</span><a href="/admin/b/${esc(slug)}">← Tagasi muutma</a></div></div>`;
}
