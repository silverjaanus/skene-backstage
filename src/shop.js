// Poe tuum: tooted, laoseis, broneering, makseleht, makse kinnitamine ja broneeringu vabastamine.
import { randomToken } from './auth.js';
import { stripe } from './stripe.js';
import { sendOrderMails } from './orders.js';
import { CARRIERS, PICKUP_LABEL } from './shipping.js';

export const MAX_PRODUCTS = 20;
export const MAX_PRODUCT_IMAGES = 3;
export const MAX_QTY = 5;
export const CHECKOUT_MINUTES = 30; // Stripe'i lühim lubatud aegumine

export function formatEur(cents) {
  const v = (Number(cents) / 100).toFixed(2).replace('.', ',');
  return `${v.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} €`;
}

// "25", "25,5", "25.50 €" -> 2550; vale -> null
export function parsePrice(raw) {
  const s = String(raw ?? '').replace(/[€\s]/g, '').replace(',', '.');
  if (!/^\d{1,4}(\.\d{1,2})?$/.test(s)) return null;
  const c = Math.round(Number(s) * 100);
  return c >= 50 && c <= 100000 ? c : null;
}

export function available(v) {
  return v.stock === null || v.stock === undefined ? Infinity : Math.max(0, v.stock - v.reserved);
}

// Avalikus poes näidatavad tooted koos esimese pildi ja saadavusega
export async function listShop(env, bandId) {
  const { results: products } = await env.DB.prepare(
    `SELECT p.id, p.name, p.price_cents,
      (SELECT '/pildid/' || r2_key FROM product_images WHERE product_id = p.id ORDER BY position, id LIMIT 1) AS image,
      (SELECT count(*) FROM variants v WHERE v.product_id = p.id AND (v.stock IS NULL OR v.stock - v.reserved > 0)) AS avail
     FROM products p WHERE p.band_id = ? AND p.active = 1 ORDER BY p.position, p.id`
  )
    .bind(bandId)
    .all();
  return products;
}

export async function loadProduct(env, bandId, productId, { onlyActive = false } = {}) {
  const p = await env.DB.prepare(`SELECT * FROM products WHERE id = ? AND band_id = ?${onlyActive ? ' AND active = 1' : ''}`)
    .bind(productId, bandId)
    .first();
  if (!p) return null;
  const [{ results: variants }, { results: images }] = await Promise.all([
    env.DB.prepare('SELECT * FROM variants WHERE product_id = ? ORDER BY position, id').bind(p.id).all(),
    env.DB.prepare('SELECT id, r2_key FROM product_images WHERE product_id = ? ORDER BY position, id').bind(p.id).all(),
  ]);
  return { ...p, variants, images: images.map((i) => ({ id: i.id, url: `/pildid/${i.r2_key}` })) };
}

// Broneerib koguse ühe päringuga: kaks ostjat ei saa viimast eset korraga.
async function reserve(env, variantId, qty) {
  const row = await env.DB.prepare(
    'UPDATE variants SET reserved = reserved + ?1 WHERE id = ?2 AND (stock IS NULL OR stock - reserved >= ?1) RETURNING id'
  )
    .bind(qty, variantId)
    .first();
  return !!row;
}

// Vabastab ootel tellimuse broneeringu (aegunud, katkestatud või ebaõnnestunud makse). Kordamisel ei tee midagi.
export async function releaseOrder(env, orderId, status = 'expired') {
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE variants SET reserved = MAX(0, reserved - (SELECT qty FROM orders WHERE id = ?1 AND status = 'pending'))
       WHERE id = (SELECT variant_id FROM orders WHERE id = ?1 AND status = 'pending')`
    ).bind(orderId),
    env.DB.prepare("UPDATE orders SET status = ?2, updated_at = datetime('now') WHERE id = ?1 AND status = 'pending'").bind(orderId, status),
  ]);
  return res[1].meta.changes > 0;
}

// Makse õnnestus: laoseis väheneb jäädavalt. Kordamisel ei tee midagi.
export async function finalizeOrder(env, orderId, session = {}) {
  const email = session.customer_details?.email || null;
  const name = session.customer_details?.name || null;
  const phone = session.customer_details?.phone || null;
  const res = await env.DB.batch([
    env.DB.prepare(
      `UPDATE variants SET
         reserved = MAX(0, reserved - (SELECT qty FROM orders WHERE id = ?1 AND status = 'pending')),
         stock = CASE WHEN stock IS NULL THEN NULL ELSE MAX(0, stock - (SELECT qty FROM orders WHERE id = ?1 AND status = 'pending')) END,
         sold = sold + (SELECT qty FROM orders WHERE id = ?1 AND status = 'pending')
       WHERE id = (SELECT variant_id FROM orders WHERE id = ?1 AND status = 'pending')`
    ).bind(orderId),
    env.DB.prepare(
      "UPDATE orders SET status = 'paid', paid_at = datetime('now'), updated_at = datetime('now'), buyer_email = ?2, buyer_name = ?3, buyer_phone = ?4 WHERE id = ?1 AND status = 'pending'"
    ).bind(orderId, email, name, phone),
  ]);
  return res[1].meta.changes > 0;
}

// Stripe'i makselehe saatmisrida ja telefoninumbri küsimine (automaat saadab koodi SMS-iga)
export function checkoutShipping(ship) {
  if (!ship?.method) return {};
  const label = ship.method === 'pickup' ? PICKUP_LABEL : `${CARRIERS[ship.method].label}: ${ship.pointName}`;
  return {
    shipping_options: [{ shipping_rate_data: { display_name: label.slice(0, 100), type: 'fixed_amount', fixed_amount: { amount: ship.cents, currency: 'eur' } } }],
    ...(ship.method === 'pickup' ? {} : { phone_number_collection: { enabled: true } }),
  };
}

export const MAX_PENDING_PER_IP = 3;
export const MAX_UNPAID_PER_IP_HOUR = 10; // ka katkestatud ostud, et osta-katkesta tsükkel piirangust mööda ei pääseks

// Ostunupp: broneering + makseleht bändi Stripe'i kontol. ship = resolveShipChoice() tulemus. Tagastab { url } või { error }.
export async function startCheckout(env, { band, product, variant, qty, ship, origin, shopBase, ip = '' }) {
  if (!band.stripe_account_id || !band.stripe_charges_enabled) return { error: 'Pood ei ole praegu avatud.' };
  // Laoseisu kinnihoidmise vastu: ühelt IP-lt korraga kuni MAX_PENDING_PER_IP pooleliolevat ostu
  if (ip) {
    const { n, h } = await env.DB.prepare(
      `SELECT coalesce(sum(status = 'pending' AND created_at > datetime('now', '-40 minutes')), 0) AS n, count(*) AS h
       FROM orders WHERE ip = ? AND status != 'paid' AND created_at > datetime('now', '-1 hour')`
    ).bind(ip).first();
    if (n >= MAX_PENDING_PER_IP || h >= MAX_UNPAID_PER_IP_HOUR) return { error: 'liiga' };
  }
  if (!(await reserve(env, variant.id, qty))) return { error: 'otsas' };

  const orderId = randomToken(16);
  await env.DB.prepare(
    `INSERT INTO orders (id, band_id, product_id, variant_id, product_name, variant_label, qty, unit_cents, stripe_account_id,
       ship_method, ship_point_id, ship_point_name, ship_cents, site_origin, ip) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(orderId, band.id, product.id, variant.id, product.name, variant.label || '', qty, product.price_cents, band.stripe_account_id,
      ship?.method || null, ship?.pointId || null, ship?.pointName || null, ship?.cents || 0, origin, ip || null)
    .run();

  const image = product.images?.[0] ? new URL(product.images[0].url, origin).href : undefined;
  const name = variant.label ? `${product.name} (${variant.label})` : product.name;
  try {
    const session = await stripe(
      env,
      'POST',
      '/v1/checkout/sessions',
      {
        mode: 'payment',
        line_items: [{
          quantity: qty,
          price_data: {
            currency: 'eur',
            unit_amount: product.price_cents,
            product_data: { name, ...(image && image.startsWith('https://') ? { images: [image] } : {}) },
          },
        }],
        success_url: `${origin}${shopBase}/aitah?o=${orderId}`,
        cancel_url: `${origin}${shopBase}/katkesta?o=${orderId}`,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60 + 60,
        client_reference_id: orderId,
        metadata: { order_id: orderId, band_id: String(band.id) },
        payment_intent_data: { metadata: { order_id: orderId } },
        locale: 'et',
        ...checkoutShipping(ship),
      },
      { account: band.stripe_account_id, idempotencyKey: `checkout-${orderId}` }
    );
    await env.DB.prepare("UPDATE orders SET stripe_session_id = ?, updated_at = datetime('now') WHERE id = ?").bind(session.id, orderId).run();
    return { url: session.url, orderId };
  } catch (e) {
    console.log('makselehe loomine ebaõnnestus', e.message);
    await releaseOrder(env, orderId, 'failed');
    return { error: 'Makselehte ei õnnestunud avada. Proovi hetke pärast uuesti.' };
  }
}

// Seisu kontroll Stripe'ist (aitäh-leht ja varukoristus): rakendab tulemuse tellimusele.
export async function syncOrderFromStripe(env, order) {
  if (order.status !== 'pending') return order.status;
  if (!order.stripe_session_id) {
    await releaseOrder(env, order.id, 'failed');
    return 'failed';
  }
  const s = await stripe(env, 'GET', `/v1/checkout/sessions/${order.stripe_session_id}`, null, { account: order.stripe_account_id });
  if (s.status === 'complete' && s.payment_status === 'paid') {
    if (await finalizeOrder(env, order.id, s)) await sendOrderMails(env, order.id);
    return 'paid';
  }
  if (s.status === 'expired') {
    await releaseOrder(env, order.id, 'expired');
    return 'expired';
  }
  return 'pending';
}

// Stripe'i teated (webhook). event.account = bändi konto.
export async function handleStripeEvent(env, event) {
  const obj = event.data?.object || {};
  let orderId = obj.metadata?.order_id || obj.client_reference_id;
  if (orderId && event.type.startsWith('checkout.session.')) {
    // Teade peab tulema sama bändi kontolt ja samast makseseansist, mis on tellimuses kirjas
    const o = await env.DB.prepare('SELECT stripe_account_id, stripe_session_id FROM orders WHERE id = ?').bind(orderId).first();
    if (!o || o.stripe_account_id !== event.account || (o.stripe_session_id && o.stripe_session_id !== obj.id)) {
      console.log('teade ei sobi tellimusega', event.type, event.account);
      orderId = null;
    }
  }
  switch (event.type) {
    case 'checkout.session.completed':
      if (orderId && obj.payment_status === 'paid' && (await finalizeOrder(env, orderId, obj))) await sendOrderMails(env, orderId);
      break; // 'unpaid' = viivitusega makseviis, ootame async_payment_* teadet
    case 'checkout.session.async_payment_succeeded':
      if (orderId && (await finalizeOrder(env, orderId, obj))) await sendOrderMails(env, orderId);
      break;
    case 'checkout.session.async_payment_failed':
      if (orderId) await releaseOrder(env, orderId, 'failed');
      break;
    case 'checkout.session.expired':
      if (orderId) await releaseOrder(env, orderId, 'expired');
      break;
    case 'account.updated':
      if (!obj.id || obj.id !== event.account) break; // konto võib teatada ainult iseenda kohta
      await env.DB.prepare('UPDATE bands SET stripe_charges_enabled = ?, stripe_details_submitted = ? WHERE stripe_account_id = ?')
        .bind(obj.charges_enabled ? 1 : 0, obj.details_submitted ? 1 : 0, obj.id)
        .run();
      break;
    default:
      break;
  }
}

// Varukoristus (cron): üle 40 minuti ootel tellimused kontrollitakse Stripe'ist üle.
export async function sweepPending(env) {
  const { results } = await env.DB.prepare(
    "SELECT * FROM orders WHERE status = 'pending' AND created_at < datetime('now', '-40 minutes') ORDER BY created_at LIMIT 25"
  ).all();
  for (const o of results) {
    try {
      await syncOrderFromStripe(env, o);
    } catch (e) {
      console.log('varukoristus', o.id, e.message);
    }
  }
  return results.length;
}
