// Poe lehed: admin-paneel (pood, toode) ja avalik pood (tootekaardid, toote leht, aitäh).
import { esc, page } from './render.js';
import { formatEur, available, MAX_PRODUCTS, MAX_PRODUCT_IMAGES, MAX_QTY } from './shop.js';
import { CARRIERS, PICKUP_LABEL, shipSelectHtml, shipLabel, shipLine } from './shipping.js';

const ADMIN_MSGS = {
  'stripe-ok': ['ok', 'Stripe on ühendatud ja müük on lubatud.'],
  'stripe-pooleli': ['', 'Stripe\'i seadistus on pooleli. Jätka nupuga „Jätka Stripe\'i seadistamist".'],
  'stripe-viga': ['', 'Stripe\'iga ühendamine ei õnnestunud. Proovi hetke pärast uuesti.'],
  loodud: ['ok', 'Toode on loodud. Lisa pilt ja kogused ning märgi „Müügil", kui oled valmis.'],
  salvestatud: ['ok', 'Salvestatud.'],
  kustutatud: ['ok', 'Toode kustutatud.'],
  pooleli: ['', 'Tootel on pooleli oste. Proovi uuesti 30 minuti pärast.'],
  hind: ['', 'Hind peab olema 0,50 kuni 1000 €.'],
  vanahind: ['', 'Hind jäi muutmata, sest see peab olema 0,50 kuni 1000 €. Ülejäänud andmed on salvestatud, „Müügil" jäi endiseks.'],
  piir: ['', `Ühel bändil saab olla kuni ${MAX_PRODUCTS} toodet.`],
  pildikustutatud: ['ok', 'Pilt eemaldatud.'],
  broneeritud: ['', 'Mõne suuruse kogust ei saanud vähendada alla pooleliolevate ostude.'],
  saatmine: ['ok', 'Saatmisviisid salvestatud.'],
  saatehind: ['', 'Saatehind peab olema 0 kuni 50 € (tühi = ei paku).'],
  saadetud: ['ok', 'Tellimus märgitud saadetuks. Ostja saab teate.'],
};

function note(code) {
  const m = ADMIN_MSGS[code];
  return m ? `<p class="note ${m[0]}">${esc(m[1])}</p>` : '';
}

function adminShell({ title, user, productUrl, html }) {
  const topRight = `<form method="post" action="/logout" class="row" style="gap:8px"><a class="prod" href="/admin">${esc(user.email)}</a><button class="small ghost" style="color:var(--paber);border-color:var(--hdrmuted)">Logi välja</button></form>`;
  return page({ title: `${title} — Skene Backstage`, noindex: true, body: { html, productUrl, topRight }, scripts: ['/static/admin.js?v=5'] });
}

const STATUS = { pending: 'ootel', paid: 'makstud', expired: 'aegunud', failed: 'ebaõnnestus' };

export function shopAdminPage({ user, band, products, orders, productUrl, msg, stripeReady }) {
  const s = band.slug;
  let stripeCard;
  if (!stripeReady) {
    stripeCard = '<p class="muted">Makseteenus pole veel seadistatud. Pood avaneb, kui Skene Backstage\'i Stripe on valmis.</p>';
  } else if (!band.stripe_account_id) {
    stripeCard = `<p>Müümiseks ühenda oma Stripe'i konto. Raha läheb otse sinu kontole, Skene Backstage ei ole vahendaja ega võta tasu. Stripe'i enda tasu maksad sina.</p>
<form method="post" action="/admin/b/${esc(s)}/stripe"><button>Ühenda Stripe</button></form>
<p class="small">Stripe küsib sinu andmeid ja pangakontot. Eraisikuna saab müüa ettevõtluskonto, FIE, MTÜ või OÜ kaudu.</p>`;
  } else if (!band.stripe_charges_enabled) {
    stripeCard = `<p>Stripe'i konto on loodud, aga seadistus on pooleli${band.stripe_details_submitted ? ' või Stripe kontrollib veel sinu andmeid' : ''}.</p>
<form method="post" action="/admin/b/${esc(s)}/stripe"><button>Jätka Stripe'i seadistamist</button></form>`;
  } else {
    stripeCard = `<p class="note ok">Stripe on ühendatud. Müük on lubatud.</p><p class="small">Maksed, tagastused ja väljamaksed: <a href="https://dashboard.stripe.com/" target="_blank" rel="noopener">sinu Stripe'i paneel</a>.</p>`;
  }

  const list = products.length
    ? `<ul class="blist">${products
        .map(
          (p) => `<li><div><b>${esc(p.name)}</b> · ${formatEur(p.price_cents)} <span class="tagst">${p.active ? 'müügil' : 'peidus'}</span><br><span class="small">Laos: ${p.stock_total === null ? 'piiramatu' : p.stock_total} · broneeritud: ${p.reserved_total} · müüdud: ${p.sold_total}</span></div>
<a class="btn" href="/admin/b/${esc(s)}/toode/${p.id}">Muuda</a></li>`
        )
        .join('')}</ul>`
    : '<p class="muted">Tooteid veel pole.</p>';

  const orderRows = orders.length
    ? `<ul class="blist orders">${orders
        .map((o) => {
          const state = o.status !== 'paid' ? STATUS[o.status] || esc(o.status) : o.shipped_at ? 'saadetud' : 'saata';
          const buyer = [o.buyer_name, o.buyer_email, o.buyer_phone].filter(Boolean).map(esc).join(' · ');
          const ship = o.ship_method
            ? `<br><span class="small">${esc(shipLabel(o))}${CARRIERS[o.ship_method]?.free ? ' (ostja kirjutatud — kontrolli enne saatmist)' : ''}</span>`
            : '';
          const warn = [
            o.buyer_problem_at || o.buyer_mail_at === 'viga' || o.shipped_mail_at === 'viga'
              ? `Ostja ei saanud meie kirja kätte (e-posti aadress võib olla vale). Võta temaga ühendust${o.buyer_phone ? ` telefonil ${esc(o.buyer_phone)}` : ''}.`
              : '',
            o.band_problem_at || o.band_mail_at === 'viga' ? 'Tellimuse teade bändi e-postile ei jõudnud kohale. Kontrolli liikmete e-posti aadresse.' : '',
          ]
            .filter(Boolean)
            .map((t) => `<br><span class="small warn">${t}</span>`)
            .join('');
          const action =
            o.status === 'paid' && !o.shipped_at
              ? `<form method="post" action="/admin/b/${esc(s)}/tellimus/${esc(o.id)}/saadetud" class="row" style="gap:6px;margin-top:6px">${
                  o.ship_method && o.ship_method !== 'pickup' ? '<input type="text" name="tracking" maxlength="60" placeholder="Jälgimiskood (valikuline)" aria-label="Jälgimiskood" style="flex:1;min-width:10em">' : ''
                }<button class="small">Märgi saadetuks</button></form>`
              : o.shipped_at
                ? `<br><span class="small">Saadetud ${esc(o.shipped_at)} UTC${o.tracking ? ` · kood ${esc(o.tracking)}` : ''}</span>`
                : '';
          return `<li><div><b>${esc(o.product_name)}${o.variant_label ? ` (${esc(o.variant_label)})` : ''}</b> × ${o.qty} · ${formatEur(o.unit_cents * o.qty + (o.ship_cents || 0))} <span class="tagst">${state}</span><br><span class="small">${esc(o.created_at)} UTC${buyer ? ` · ${buyer}` : ''}</span>${ship}${warn}${action}</div></li>`;
        })
        .join('')}</ul>`
    : '<p class="muted">Tellimusi veel pole.</p>';

  const price = (c) => (c === null || c === undefined ? '' : (c / 100).toFixed(2).replace('.', ','));
  const shipCard = `<div class="card"><h2>Saatmine</h2>
<form method="post" action="/admin/b/${esc(s)}/saatmine">
<p class="small">Kirjuta hind, kui pakud seda viisi (0 = tasuta). Tühi = ei paku. Pakid saadad ise vedaja eraklienditeenusega.</p>
<p class="small">Vedajate hinnad eraklientidele, S-suuruses pakk automaadist automaati, käibemaksuga (november 2026): Omniva 3,46 €, DPD 3,04 €, Smartposti 3,34 €. Suurem pakk maksab rohkem.</p>
${Object.entries(CARRIERS)
  .map(([k, c]) => `<label class="field"><span>${esc(c.label)} (€)</span><input type="text" name="${k}" value="${esc(price(band[c.col]))}" inputmode="decimal" placeholder="nt 3,50 — tühi = ei paku"></label>${
    c.free ? '<p class="small">Smartposti automaatide nimekirja meil pole: ostja kirjutab automaadi nime ise. Kontrolli enne saatmist, et selline automaat on olemas, ja küsi ostjalt, kui nimest ei saa aru.</p>' : ''
  }`)
  .join('')}
<label class="row" style="margin-bottom:6px"><input type="checkbox" name="pickup" value="1"${band.ship_pickup ? ' checked' : ''} style="width:auto"> ${esc(PICKUP_LABEL)} — tasuta</label>
<p class="small">Kui ükski viis pole valitud, ostja saatmist ei vali (nt digitaalne toode).</p>
<p><button>Salvesta saatmine</button></p>
</form></div>`;

  const html = `<main class="wrap adm">
<p class="small"><a href="/admin/b/${esc(s)}">← ${esc(band.name)}</a></p>
<h1>Pood</h1>
${note(msg)}
<div class="card"><h2>Maksed</h2>${stripeCard}</div>
<div class="card"><h2>Tooted</h2>${list}
${products.length < MAX_PRODUCTS ? `<form method="post" action="/admin/b/${esc(s)}/tooted" class="row" style="align-items:flex-end">
<label class="field" style="flex:2;margin:0"><span>Uus toode</span><input type="text" name="name" required maxlength="80" placeholder="nt T-särk"></label>
<label class="field" style="flex:1;margin:0"><span>Hind (€)</span><input type="text" name="price" required inputmode="decimal" placeholder="25"></label>
<button>Lisa toode</button></form>` : ''}
</div>
${shipCard}
<div class="card"><h2>Tellimused</h2>${orderRows}<p class="small">Uuest tellimusest saad kirja. Kui märgid tellimuse saadetuks, saab ostja teate.</p></div>
</main>`;
  return adminShell({ title: `Pood — ${band.name}`, user, productUrl, html });
}

export function productAdminPage({ user, band, product, productUrl, msg }) {
  const s = band.slug;
  const rows = [...product.variants, { id: '', label: '', stock: '', reserved: 0, sold: 0 }];
  const html = `<main class="wrap adm">
<p class="small"><a href="/admin/b/${esc(s)}/pood">← Pood</a></p>
<h1>${esc(product.name)}</h1>
${note(msg)}
<div class="card" data-img-area="product">
<h2>Pildid</h2>
<div class="row">${product.images
    .map(
      (i) => `<div><img class="thumb" src="${esc(i.url)}" alt="" style="max-height:140px"><form method="post" action="/admin/b/${esc(s)}/toode/${product.id}/pilt-eemalda"><input type="hidden" name="pilt" value="${i.id}"><button class="small ghost">Eemalda</button></form></div>`
    )
    .join('')}</div>
${product.images.length < MAX_PRODUCT_IMAGES ? `<label class="field"><span>Lisa pilt</span><input type="file" accept="image/*" data-kind="product" data-url="/admin/b/${esc(s)}/toode/${product.id}/pilt"></label><p class="small" data-img-msg="product" aria-live="polite"></p>` : `<p class="small">Kuni ${MAX_PRODUCT_IMAGES} pilti toote kohta.</p>`}
</div>
<form method="post" action="/admin/b/${esc(s)}/toode/${product.id}" data-keep>
<div class="card">
<h2>Toode</h2>
<label class="field"><span>Nimi</span><input type="text" name="name" value="${esc(product.name)}" required maxlength="80"></label>
<label class="field"><span>Hind (€)</span><input type="text" name="price" value="${esc((product.price_cents / 100).toFixed(2).replace('.', ','))}" required inputmode="decimal"></label>
<label class="field"><span>Kirjeldus</span><textarea name="description" maxlength="2000">${esc(product.description || '')}</textarea></label>
<label class="row" style="margin-bottom:6px"><input type="checkbox" name="active" value="1"${product.active ? ' checked' : ''} style="width:auto"> <b>Müügil</b> (näidatakse avalikul lehel)</label>
</div>
<div class="card">
<h2>Suurused ja kogused</h2>
<p class="small">Kui suurusi pole, jäta nimi tühjaks. Tühi kogus = piiramatu (nt digitaalne või tellimisel valmistatav). Suuruse eemaldamiseks pane linnuke „eemalda".</p>
<div id="variant-list">${rows
    .map(
      (v) => `<div class="lrow">
<input type="hidden" name="variant_id" value="${esc(v.id)}"><input type="hidden" name="variant_was" value="${v.stock === null ? '' : esc(v.stock)}">
<input type="text" name="variant_label" value="${esc(v.label)}" placeholder="Suurus (nt M)" maxlength="30" aria-label="Suurus">
<input type="text" name="variant_stock" value="${v.stock === null ? '' : esc(v.stock)}" placeholder="Kogus (tühi = piiramatu)" inputmode="numeric" aria-label="Kogus">
<div class="ctl small">${v.id ? `broneeritud ${v.reserved}, müüdud ${v.sold}${product.variants.length > 1 ? ` <label><input type="checkbox" name="variant_del_${v.id}" value="1" style="width:auto"> eemalda</label>` : ''}` : 'uus rida'}</div>
</div>`
    )
    .join('')}</div>
<p><button type="button" class="small ghost" data-act="add" data-list="variant-list">+ Lisa suurus</button></p>
</div>
<p><button>Salvesta</button></p>
</form>
<form method="post" action="/admin/b/${esc(s)}/toode/${product.id}/kustuta" class="card"><p class="small">Toote kustutamine eemaldab ka pildid. Müüdud tellimuste andmed jäävad alles.</p><button class="ghost">Kustuta toode</button></form>
</main>`;
  return adminShell({ title: `${product.name} — ${band.name}`, user, productUrl, html });
}

// --- Avalik pood ---

export function shopSection({ products, shopHref }) {
  if (!products.length) return '';
  return `<section aria-labelledby="pood"><h2 id="pood">Pood</h2><ul class="prods">${products
    .map(
      (p) => `<li><a href="${esc(shopHref(`/${p.id}`))}">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async" width="400" height="400">` : '<span class="noimg"></span>'}<b>${esc(p.name)}</b><span>${p.avail ? formatEur(p.price_cents) : 'Otsas'}</span></a></li>`
    )
    .join('')}</ul></section>`;
}

export function productPublicPage({ band, product, productUrl, bandHref, shopHref, notice, noindex, lockers }) {
  const opts = product.variants.filter((v) => available(v) > 0);
  const soldOut = !opts.length;
  const desc = String(product.description || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const html = `<main class="wrap adm">
<p class="small"><a href="${esc(bandHref)}">← ${esc(band.name)}</a></p>
${notice ? `<p class="note">${esc(notice)}</p>` : ''}
<div class="pgrid">
<div>${product.images.length ? product.images.map((i, n) => `<img class="pimg" src="${esc(i.url)}" alt="${esc(product.name)}" ${n ? 'loading="lazy"' : 'fetchpriority="high"'} decoding="async">`).join('') : '<div class="noimg big"></div>'}</div>
<div>
<h1>${esc(product.name)}</h1>
<p class="price">${formatEur(product.price_cents)}</p>
${desc.map((p) => `<p>${esc(p)}</p>`).join('')}
${soldOut ? '<p class="note">Otsas.</p>' : `<form method="post" action="${esc(shopHref(`/${product.id}/osta`))}" class="card">
${opts.length === 1 && !opts[0].label ? `<input type="hidden" name="variant" value="${opts[0].id}">` : `<label class="field"><span>Suurus</span><select name="variant" required>${opts.map((v) => `<option value="${v.id}">${esc(v.label || '—')}${available(v) <= 3 ? ` (alles ${available(v)})` : ''}</option>`).join('')}</select></label>`}
<label class="field"><span>Kogus</span><select name="qty">${Array.from({ length: Math.min(MAX_QTY, Math.max(...opts.map(available))) }, (_, i) => `<option>${i + 1}</option>`).join('')}</select></label>
${lockers ? shipSelectHtml(band, lockers) : ''}
<button>Osta</button>
<p class="small">Makse toimub Stripe'i turvalisel lehel. Raha läheb otse bändile.</p>
</form>`}
</div></div>
</main>`;
  return page({ title: `${product.name} — ${band.name}`, description: desc[0] || product.name, noindex, body: { html, productUrl, reportSlug: band.slug, reportProduct: product.id }, scripts: lockers ? ['/static/pood.js?v=3'] : [] });
}

export function thanksPage({ band, order, productUrl, bandHref, noindex }) {
  const body =
    order.status === 'paid'
      ? `<h1>Aitäh!</h1><p>Makse on tehtud: <b>${esc(order.product_name)}${order.variant_label ? ` (${esc(order.variant_label)})` : ''}</b> × ${order.qty}, kokku ${formatEur(order.unit_cents * order.qty + (order.ship_cents || 0))}${order.ship_cents ? ` (sh saatmine ${formatEur(order.ship_cents)})` : ''}.</p>${order.ship_method ? `<p>${esc(shipLine(order))}</p>` : ''}<p>Tellimus on jõudnud bändi ${esc(band.name)} Stripe'i kontole. Bänd saab tellimusest kirja ja sina saad kinnituse oma e-postile.</p>`
      : order.status === 'pending'
        ? '<h1>Makse kinnitamine käib</h1><p>Värskenda lehte mõne hetke pärast.</p>'
        : '<h1>Makset ei toimunud</h1><p>Raha ei võetud. Võid uuesti proovida.</p>';
  const html = `<main class="wrap"><div class="box">${body}<p><a class="cta" href="${esc(bandHref)}">← ${esc(band.name)}</a></p></div></main>`;
  return page({ title: `Tellimus — ${band.name}`, noindex: true, body: { html, productUrl } });
}
