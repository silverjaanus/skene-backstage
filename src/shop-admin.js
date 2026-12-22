// Admin-paneeli pood: /admin/b/<bänd>/pood, /stripe, /tooted, /toode/<id>[/pilt|/pilt-eemalda|/kustuta]
import { stripe, stripeV2, shopOpen } from './stripe.js';
import { parsePrice, loadProduct, MAX_PRODUCTS, MAX_PRODUCT_IMAGES } from './shop.js';
import { saveProductImage, removeProductImages } from './images.js';
import { shopAdminPage, productAdminPage } from './views-shop.js';
import { parseShipPrice } from './shipping.js';
import { sendShippedMail } from './orders.js';

// Laoseis vormist. was = kogus, mida bänd vormi avades nägi. Kui vahepeal osteti, rakendame ainult bändi tehtud muudatuse,
// et vana number ei kirjutaks müüki üle. Tagastab { sql, args, blocked } (sql = stock'i uus väärtus).
export function stockUpdate(existing, stock, rawWas) {
  if (stock === null) return { sql: 'NULL', args: [], blocked: false };
  const was = /^\d+$/.test(String(rawWas ?? '')) ? Number(rawWas) : null;
  if (was === null || existing.stock === null) return { sql: 'MAX(reserved, ?)', args: [stock], blocked: stock < existing.reserved };
  const delta = stock - was;
  return { sql: 'MAX(reserved, coalesce(stock, 0) + ?)', args: [delta], blocked: existing.stock + delta < existing.reserved };
}

function redirect(to) {
  return new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });
}

function clip(v, max) {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  return s.length > max ? s.slice(0, max) : s;
}

// Stripe'i konto loomine või jätkamine -> suunamine Stripe'i seadistuslehele
async function stripeOnboarding(env, url, band, user, bandHref) {
  let accountId = band.stripe_account_id;
  if (!accountId) {
    // Accounts v2. Standard-tüübi vaste: täielik Stripe'i paneel, tasu maksab bänd (fees_collector stripe),
    // kahjud katab Stripe (losses_collector stripe), andmed kogub Stripe. Maksed otse bändi kontole (merchant + card_payments).
    const acct = await stripeV2(env, 'POST', '/v2/core/accounts', {
      contact_email: user.email,
      display_name: band.name,
      identity: { country: 'ee' },
      dashboard: 'full',
      defaults: { responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
      metadata: { band_id: String(band.id), band_slug: band.slug },
    }, { idempotencyKey: `acct-v2-band-${band.id}` });
    accountId = acct.id;
    await env.DB.prepare('UPDATE bands SET stripe_account_id = ? WHERE id = ? AND stripe_account_id IS NULL').bind(accountId, band.id).run();
  }
  const base = `${url.origin}/admin/b/${band.slug}`;
  const link = await stripeV2(env, 'POST', '/v2/core/account_links', {
    account: accountId,
    use_case: {
      type: 'account_onboarding',
      account_onboarding: { refresh_url: `${base}/stripe`, return_url: `${base}/stripe/tagasi` },
    },
  });
  return new Response(null, { status: 303, headers: { Location: link.url, 'Cache-Control': 'no-store' } });
}

async function refreshStripeStatus(env, band) {
  if (!band.stripe_account_id) return band;
  const acct = await stripe(env, 'GET', `/v1/accounts/${band.stripe_account_id}`);
  await env.DB.prepare('UPDATE bands SET stripe_charges_enabled = ?, stripe_details_submitted = ? WHERE id = ?')
    .bind(acct.charges_enabled ? 1 : 0, acct.details_submitted ? 1 : 0, band.id)
    .run();
  return { ...band, stripe_charges_enabled: acct.charges_enabled ? 1 : 0, stripe_details_submitted: acct.details_submitted ? 1 : 0 };
}

export async function handleShopAdmin(request, env, url, { user, band, sub, productUrl, bandHref, test = false }) {
  const ready = shopOpen(env, test);
  const method = request.method;
  const base = `/admin/b/${band.slug}`;

  if (sub === '/pood' && method === 'GET') {
    const [{ results: products }, { results: orders }] = await Promise.all([
      env.DB.prepare(
        `SELECT p.*,
          (SELECT CASE WHEN sum(stock IS NULL) > 0 THEN NULL ELSE sum(stock) END FROM variants WHERE product_id = p.id) AS stock_total,
          (SELECT coalesce(sum(reserved), 0) FROM variants WHERE product_id = p.id) AS reserved_total,
          (SELECT coalesce(sum(sold), 0) FROM variants WHERE product_id = p.id) AS sold_total
         FROM products p WHERE band_id = ? ORDER BY position, id`
      ).bind(band.id).all(),
      // Makstud tellimused: saatmata ees, siis uuemad. Ootel (makse pooleli) tellimusi ei näidata.
      env.DB.prepare("SELECT * FROM orders WHERE band_id = ? AND status = 'paid' ORDER BY (shipped_at IS NULL) DESC, paid_at DESC LIMIT 50").bind(band.id).all(),
    ]);
    return { page: shopAdminPage({ user, band, products, orders, productUrl, msg: url.searchParams.get('ok'), stripeReady: ready }) };
  }

  // Stripe: POST alustab/jätkab, GET = Stripe'i refresh_url (link aegus)
  if ((sub === '/stripe' || sub === '/stripe/tagasi') && !ready) return { response: redirect(`${base}/pood`) };
  if (sub === '/stripe' && (method === 'POST' || (method === 'GET' && band.stripe_account_id))) {
    try {
      return { response: await stripeOnboarding(env, url, band, user, bandHref) };
    } catch (e) {
      console.log('Stripe onboarding', e.status, e.code, e.message);
      return { response: redirect(`${base}/pood?ok=stripe-viga`) };
    }
  }
  if (sub === '/stripe/tagasi' && method === 'GET') {
    try {
      const b = await refreshStripeStatus(env, band);
      return { response: redirect(`${base}/pood?ok=${b.stripe_charges_enabled ? 'stripe-ok' : 'stripe-pooleli'}`) };
    } catch (e) {
      return { response: redirect(`${base}/pood?ok=stripe-viga`) };
    }
  }

  if (sub === '/saatmine' && method === 'POST') {
    const form = await request.formData();
    const omniva = parseShipPrice(form.get('omniva'));
    const dpd = parseShipPrice(form.get('dpd'));
    const smartpost = parseShipPrice(form.get('smartpost'));
    if (omniva === undefined || dpd === undefined || smartpost === undefined) return { response: redirect(`${base}/pood?ok=saatehind`) };
    await env.DB.prepare('UPDATE bands SET ship_omniva_cents = ?, ship_dpd_cents = ?, ship_smartpost_cents = ?, ship_pickup = ? WHERE id = ?')
      .bind(omniva, dpd, smartpost, form.get('pickup') === '1' ? 1 : 0, band.id)
      .run();
    return { response: redirect(`${base}/pood?ok=saatmine`) };
  }

  const so = sub.match(/^\/tellimus\/([A-Za-z0-9_-]{10,40})\/saadetud$/);
  if (so && method === 'POST') {
    const form = await request.formData();
    const tracking = clip(form.get('tracking'), 60).replace(/[^\p{L}\p{N} ._/-]/gu, '') || null;
    const row = await env.DB.prepare(
      "UPDATE orders SET shipped_at = datetime('now'), tracking = ?, updated_at = datetime('now') WHERE id = ? AND band_id = ? AND status = 'paid' AND shipped_at IS NULL RETURNING id"
    )
      .bind(tracking, so[1], band.id)
      .first();
    if (row) await sendShippedMail(env, row.id);
    return { response: redirect(`${base}/pood?ok=saadetud`) };
  }

  if (sub === '/tooted' && method === 'POST') {
    const form = await request.formData();
    const name = clip(form.get('name'), 80);
    const price = parsePrice(form.get('price'));
    if (!name || price === null) return { response: redirect(`${base}/pood?ok=hind`) };
    const { n } = await env.DB.prepare('SELECT count(*) AS n FROM products WHERE band_id = ?').bind(band.id).first();
    if (n >= MAX_PRODUCTS) return { response: redirect(`${base}/pood?ok=piir`) };
    const p = await env.DB.prepare('INSERT INTO products (band_id, name, price_cents, position, active) VALUES (?, ?, ?, ?, 0) RETURNING id')
      .bind(band.id, name, price, n + 1)
      .first();
    await env.DB.prepare("INSERT INTO variants (product_id, label, stock, position) VALUES (?, '', 0, 1)").bind(p.id).run();
    return { response: redirect(`${base}/toode/${p.id}?ok=loodud`) };
  }

  const m = sub.match(/^\/toode\/(\d{1,9})(?:\/(pilt|pilt-eemalda|kustuta))?$/);
  if (!m) return null;
  const product = await loadProduct(env, band.id, Number(m[1]));
  if (!product) return { response: redirect(`${base}/pood`) };
  const action = m[2] || '';

  if (action === '' && method === 'GET') {
    return { page: productAdminPage({ user, band, product, productUrl, msg: url.searchParams.get('ok') }) };
  }

  if (action === '' && method === 'POST') {
    const form = await request.formData();
    const price = parsePrice(form.get('price'));
    const badPrice = price === null; // vigane hind ei viska ülejäänud sisestust ära; hind ja müügiolek jäävad endiseks
    const stmts = [
      env.DB.prepare("UPDATE products SET name = ?, description = ?, price_cents = ?, active = ?, updated_at = datetime('now') WHERE id = ?").bind(
        clip(form.get('name'), 80) || product.name,
        clip(form.get('description'), 2000) || null,
        badPrice ? product.price_cents : price,
        badPrice ? product.active : form.get('active') === '1' ? 1 : 0,
        product.id
      ),
    ];
    const ids = form.getAll('variant_id');
    const labels = form.getAll('variant_label');
    const stocks = form.getAll('variant_stock');
    const seen = form.getAll('variant_was');
    const byId = new Map(product.variants.map((v) => [String(v.id), v]));
    const keep = new Set();
    let blocked = false;
    let pos = 0;
    for (let i = 0; i < labels.length && pos < 20; i++) {
      const label = clip(labels[i], 30);
      const rawStock = String(stocks[i] ?? '').trim();
      const existing = byId.get(String(ids[i] || ''));
      if (existing && form.get(`variant_del_${existing.id}`) === '1') continue; // linnukesega eemaldatud
      if (!existing && !label && !rawStock) continue; // tühi uus rida
      const stock = rawStock === '' ? null : Math.max(0, Math.min(100000, parseInt(rawStock, 10) || 0));
      pos++;
      if (existing) {
        keep.add(String(existing.id));
        const st = stockUpdate(existing, stock, seen[i]);
        if (st.blocked) blocked = true;
        stmts.push(env.DB.prepare(`UPDATE variants SET label = ?, stock = ${st.sql}, position = ? WHERE id = ?`).bind(label, ...st.args, pos, existing.id));
      } else {
        stmts.push(env.DB.prepare('INSERT INTO variants (product_id, label, stock, position) VALUES (?, ?, ?, ?)').bind(product.id, label, stock, pos));
      }
    }
    for (const v of product.variants) {
      if (keep.has(String(v.id))) continue;
      if (v.reserved > 0) { blocked = true; continue; } // pooleli ostuga suurust ei kustuta
      stmts.push(env.DB.prepare('DELETE FROM variants WHERE id = ? AND reserved = 0').bind(v.id));
    }
    await env.DB.batch(stmts);
    // Vähemalt üks variant peab alles jääma
    const { n } = await env.DB.prepare('SELECT count(*) AS n FROM variants WHERE product_id = ?').bind(product.id).first();
    if (!n) await env.DB.prepare("INSERT INTO variants (product_id, label, stock, position) VALUES (?, '', 0, 1)").bind(product.id).run();
    return { response: redirect(`${base}/toode/${product.id}?ok=${badPrice ? 'vanahind' : blocked ? 'broneeritud' : 'salvestatud'}`) };
  }

  if (action === 'pilt' && method === 'POST') {
    try {
      await saveProductImage(env, band, product.id, await request.formData(), MAX_PRODUCT_IMAGES);
      return { response: new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } }) };
    } catch (e) {
      return { response: new Response(JSON.stringify({ ok: false, error: e.message || 'Üleslaadimine ebaõnnestus.' }), { status: 400, headers: { 'Content-Type': 'application/json' } }) };
    }
  }

  if (action === 'pilt-eemalda' && method === 'POST') {
    const form = await request.formData();
    await removeProductImages(env, band.id, { productId: product.id, imageId: Number(form.get('pilt')) || -1 });
    return { response: redirect(`${base}/toode/${product.id}?ok=pildikustutatud`) };
  }

  if (action === 'kustuta' && method === 'POST') {
    const pending = await env.DB.prepare("SELECT 1 FROM orders WHERE product_id = ? AND status = 'pending' LIMIT 1").bind(product.id).first();
    if (pending) return { response: redirect(`${base}/toode/${product.id}?ok=pooleli`) };
    await removeProductImages(env, band.id, { productId: product.id });
    await env.DB.prepare('DELETE FROM products WHERE id = ? AND band_id = ?').bind(product.id, band.id).run();
    return { response: redirect(`${base}/pood?ok=kustutatud`) };
  }

  return { response: new Response('Method Not Allowed', { status: 405 }) };
}
