// Avalik pood bändi lehel: /pood/<id>, /pood/<id>/osta (POST), /pood/aitah, /pood/katkesta
import { sameOrigin } from './auth.js';
import { stripe } from './stripe.js';
import { loadProduct, available, startCheckout, syncOrderFromStripe, releaseOrder, MAX_QTY } from './shop.js';
import { productPublicPage, thanksPage } from './views-shop.js';
import { notFoundPage } from './render.js';
import { bandShipMethods, loadLockers, resolveShipChoice } from './shipping.js';

const NOTICES = {
  otsas: 'Kahjuks jõudis keegi ette: see suurus on praegu otsas.',
  katkestatud: 'Ost katkestati. Raha ei võetud.',
  viga: 'Makselehte ei õnnestunud avada. Proovi hetke pärast uuesti.',
  saatmine: 'Vali, kuidas soovid asja kätte saada.',
  liiga: 'Sul on juba mitu pooleli ostu. Proovi hiljemalt tunni pärast uuesti.',
  automaat: 'Kirjuta, millisesse Smartposti automaati pakk saata (automaadi nimi ja linn).',
};

export async function handleShop(request, env, url, { band, sub, productUrl, bandHref, shopBase, test, html }) {
  const shopHref = (p) => `${shopBase}${p}`;
  const notFound = () => html(notFoundPage({ productUrl }), { status: 404, cache: 'no-store', test });

  if (sub === '/aitah' && request.method === 'GET') {
    const order = await env.DB.prepare('SELECT * FROM orders WHERE id = ? AND band_id = ?').bind(url.searchParams.get('o') || '', band.id).first();
    if (!order) return notFound();
    if (order.status === 'pending') {
      try {
        order.status = await syncOrderFromStripe(env, order);
      } catch (e) {
        console.log('aitah sync', e.message);
      }
    }
    return html(thanksPage({ band, order, productUrl, bandHref, noindex: true }), { cache: 'no-store', test: true });
  }

  if (sub === '/katkesta' && request.method === 'GET') {
    const order = await env.DB.prepare("SELECT * FROM orders WHERE id = ? AND band_id = ? AND status = 'pending'").bind(url.searchParams.get('o') || '', band.id).first();
    if (order) {
      try {
        if (order.stripe_session_id) {
          await stripe(env, 'POST', `/v1/checkout/sessions/${order.stripe_session_id}/expire`, {}, { account: order.stripe_account_id });
        }
        await releaseOrder(env, order.id, 'expired');
      } catch (e) {
        // Kui sessiooni ei saa enam aegumisele panna (nt makse just õnnestus), jätame otsuse webhookile/varukoristusele
        console.log('katkesta', e.message);
      }
    }
    return new Response(null, { status: 303, headers: { Location: order?.product_id ? shopHref(`/${order.product_id}?teade=katkestatud`) : bandHref, 'Cache-Control': 'no-store' } });
  }

  // Aitäh- ja katkestamise leht töötavad ka siis, kui Stripe vahepeal müügi peatas
  if (!band.stripe_charges_enabled) return notFound();

  const m = sub.match(/^\/(\d{1,9})(\/osta)?$/);
  if (!m) return notFound();
  const product = await loadProduct(env, band.id, Number(m[1]), { onlyActive: true });
  if (!product) return notFound();

  if (!m[2] && request.method === 'GET') {
    const notice = NOTICES[url.searchParams.get('teade')] || '';
    const lockers = bandShipMethods(band).length ? await loadLockers(env, url.origin) : null;
    return html(productPublicPage({ band, product, productUrl, bandHref, shopHref, notice, noindex: test, lockers }), { cache: 'no-store', test });
  }

  if (m[2] && request.method === 'POST') {
    if (!sameOrigin(request, url)) return new Response('Keelatud', { status: 403 });
    const form = await request.formData();
    const variant = product.variants.find((v) => String(v.id) === String(form.get('variant')));
    const qty = Math.max(1, Math.min(MAX_QTY, parseInt(form.get('qty'), 10) || 1));
    const back = (code) => new Response(null, { status: 303, headers: { Location: shopHref(`/${product.id}?teade=${code}`), 'Cache-Control': 'no-store' } });
    if (!variant || available(variant) < qty) return back('otsas');
    const ship = resolveShipChoice(band, await loadLockers(env, url.origin), form.get('ship'), form.get('ship_text'));
    if (!ship) return back('saatmine');
    if (ship.error) return back('automaat');
    const ip = request.headers.get('CF-Connecting-IP') || '';
    const r = await startCheckout(env, { band, product, variant, qty, ship, origin: url.origin, shopBase, ip });
    if (r.url) return new Response(null, { status: 303, headers: { Location: r.url, 'Cache-Control': 'no-store' } });
    return back(r.error === 'otsas' || r.error === 'liiga' ? r.error : 'viga');
  }

  return new Response('Method Not Allowed', { status: 405 });
}
