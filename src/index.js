// Skene Backstage — Cloudflare Worker.
// Hostinime järgi:
//   backstage.skene.info        -> tutvustus "/", sisselogimine "/login", admin-paneel "/admin/...", Stripe'i teated "/stripe/webhook", Resendi teated "/resend/webhook"
//   <bänd>.skene.info           -> bändi avalik leht "/", pood "/pood/..."
//   *.workers.dev / localhost   -> testrežiim: sama mis backstage + bändi leht "/b/<bänd>" ja pood "/b/<bänd>/pood/..."
//   igal hostil                 -> bändide pildid "/pildid/<võti>" (R2)
// Staatilised failid (/static/...) serveerib Cloudflare otse kaustast public/, Worker neid ei näe.
// Ajastatud töö (cron): ootel tellimuste varukoristus.
import { bandPage, notFoundPage, landingPage, setVersion, setContact } from './render.js';
import { eventsForBand } from './events.js';
import { handleApp, isLocalHost } from './admin.js';
import { serveImage } from './images.js';
import { handleShop } from './shop-public.js';
import { listShop, handleStripeEvent, sweepPending } from './shop.js';
import { shopSection } from './views-shop.js';
import { verifyWebhook, shopOpen } from './stripe.js';
import { retryMails, handleResendEvent } from './orders.js';
import { verifyResendWebhook } from './resend-webhook.js';
import { purgeOld } from './retention.js';

const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; img-src 'self' https://*.skene.info; style-src 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self' https://checkout.stripe.com; frame-ancestors 'none'",
  'Strict-Transport-Security': 'max-age=15552000',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

function html(body, { status = 200, cache = 'public, max-age=300', test = false } = {}) {
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, ...SECURITY_HEADERS };
  if (test) headers['X-Robots-Tag'] = 'noindex';
  return new Response(body, { status, headers });
}

// Mis lehte küsitakse? -> { kind: 'landing' | 'band' | 'shop' | 'image' | 'webhook' | 'app' | 'notfound', slug?, sub?, key?, test }
export function resolve(url, env) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname;
  const domain = env.BAND_DOMAIN;
  const img = path.match(/^\/pildid\/(.+)$/);

  if (host === env.PRODUCT_HOST) {
    if (img) return { kind: 'image', key: img[1], test: false };
    if (path === '/stripe/webhook') return { kind: 'webhook', test: false };
    if (path === '/resend/webhook') return { kind: 'mailhook', test: false };
    return path === '/' ? { kind: 'landing', test: false } : { kind: 'app', test: false };
  }
  if (host.endsWith('.' + domain)) {
    const sub = host.slice(0, -(domain.length + 1));
    if (sub.includes('.') || !SLUG_RE.test(sub)) return { kind: 'notfound', test: false };
    if (img) return { kind: 'image', key: img[1], test: false };
    if (path === '/') return { kind: 'band', slug: sub, test: false };
    const sp = path.match(/^\/pood(\/.+)$/);
    if (sp) return { kind: 'shop', slug: sub, sub: sp[1], test: false };
    return { kind: 'notfound', test: false };
  }
  // Testaadress (workers.dev, localhost)
  if (img) return { kind: 'image', key: img[1], test: true };
  if (path === '/stripe/webhook') return { kind: 'webhook', test: true };
  if (path === '/resend/webhook') return { kind: 'mailhook', test: true };
  if (path === '/') return { kind: 'landing', test: true };
  const m = path.match(/^\/b\/([a-z0-9-]+)\/?$/);
  if (m && SLUG_RE.test(m[1])) return { kind: 'band', slug: m[1], test: true };
  const sm = path.match(/^\/b\/([a-z0-9-]+)\/pood(\/.+)$/);
  if (sm && SLUG_RE.test(sm[1])) return { kind: 'shop', slug: sm[1], sub: sm[2], test: true };
  return { kind: 'app', test: true };
}

async function handleWebhook(request, env) {
  const payload = await request.text();
  const event = await verifyWebhook(payload, request.headers.get('Stripe-Signature'), env.STRIPE_WEBHOOK_SECRET);
  if (!event) return new Response('Vale allkiri', { status: 400 });
  try {
    await handleStripeEvent(env, event);
  } catch (e) {
    console.error('webhook', event.type, e && e.stack ? e.stack : String(e));
    return new Response('Viga', { status: 500 }); // Stripe proovib hiljem uuesti
  }
  return new Response(JSON.stringify({ received: true }), { headers: { 'Content-Type': 'application/json' } });
}

// Resendi teated: kiri põrkus tagasi jms
async function handleMailHook(request, env) {
  const payload = await request.text();
  const event = await verifyResendWebhook(payload, request.headers, env.RESEND_WEBHOOK_SECRET);
  if (!event) return new Response('Vale allkiri', { status: 400 });
  try {
    const r = await handleResendEvent(env, event);
    if (r !== 'ignored') console.log('resend', event.type, r);
  } catch (e) {
    console.error('resend webhook', event.type, e && e.stack ? e.stack : String(e));
    return new Response('Viga', { status: 500 }); // Resend proovib hiljem uuesti
  }
  return new Response('OK');
}

export default {
  async fetch(request, env, ctx) {
    setVersion(env.VERSION);
    setContact(env.CONTACT_EMAIL);
    const url = new URL(request.url);
    // Krüpteerimata http ainult kohalikus arendusserveris; mujal suuname https-ile
    if (url.protocol === 'http:' && !isLocalHost(url)) {
      url.protocol = 'https:';
      return new Response(null, { status: 308, headers: { Location: url.href } });
    }
    const route = resolve(url, env);
    const test = route.test;
    const productUrl = test ? `${url.origin}/` : `https://${env.PRODUCT_HOST}/`;
    const bandHref = (slug) => (test ? `${url.origin}/b/${slug}` : `https://${slug}.${env.BAND_DOMAIN}/`);
    const shopBaseFor = (slug) => (test ? `/b/${slug}/pood` : '/pood');

    const isRead = request.method === 'GET' || request.method === 'HEAD';
    const postOk = request.method === 'POST' && ['app', 'shop', 'webhook', 'mailhook'].includes(route.kind);
    if (!isRead && !postOk) {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    if (url.pathname === '/robots.txt') {
      const body = test ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /login\n';
      return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }

    try {
      if (route.kind === 'image') return await serveImage(env, route.key);
      if (route.kind === 'webhook') return request.method === 'POST' ? await handleWebhook(request, env) : new Response('OK');
      if (route.kind === 'mailhook') return request.method === 'POST' ? await handleMailHook(request, env) : new Response('OK');

      if (route.kind === 'app') {
        const res = await handleApp(request, env, url, { test, productUrl, bandHref });
        if (res) return res;
        return html(notFoundPage({ productUrl }), { status: 404, cache: 'public, max-age=60', test });
      }

      if (route.kind === 'landing') {
        const { results } = await env.DB.prepare(
          "SELECT slug, name FROM bands WHERE status = 'public' ORDER BY name COLLATE NOCASE LIMIT 50"
        ).all();
        return html(landingPage({ bands: results, bandHref, productUrl, noindex: test }), { test });
      }

      if (route.kind === 'band' || route.kind === 'shop') {
        const band = await env.DB.prepare("SELECT * FROM bands WHERE slug = ? AND status = 'public'")
          .bind(route.slug)
          .first();
        if (!band) return html(notFoundPage({ productUrl }), { status: 404, cache: 'public, max-age=60', test });

        if (route.kind === 'shop') {
          if (!shopOpen(env, test)) return html(notFoundPage({ productUrl }), { status: 404, cache: 'no-store', test });
          return await handleShop(request, env, url, {
            band, sub: route.sub, productUrl, bandHref: bandHref(band.slug), shopBase: shopBaseFor(band.slug), test, html,
          });
        }

        const [{ results: links }, products, events] = await Promise.all([
          env.DB.prepare('SELECT kind, label, url FROM links WHERE band_id = ? ORDER BY kind, position, id').bind(band.id).all(),
          band.stripe_charges_enabled && shopOpen(env, test) ? listShop(env, band.id) : Promise.resolve([]),
          eventsForBand(env.EVENTS_URL, (band.feed_names || band.name).split(',')),
        ]);
        const shopBase = shopBaseFor(band.slug);
        const shopHtml = shopSection({ products, shopHref: (p) => `${shopBase}${p}` });
        const canonical = bandHref(band.slug);
        // Lühike puhver, et bändi muudatus ja laoseis jõuaks avalikule lehele kiiresti
        return html(bandPage({ band, links, events, canonical, origin: url.origin, productUrl, noindex: test, shopHtml }), { test, cache: 'public, max-age=30' });
      }

      return html(notFoundPage({ productUrl }), { status: 404, cache: 'public, max-age=60', test });
    } catch (e) {
      console.error('viga', e && e.stack ? e.stack : String(e));
      return new Response('Midagi läks valesti. Proovi hetke pärast uuesti.', {
        status: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
  },

  // Iga 15 minuti järel: ootel tellimused, mille teade jäi tulemata, kontrollitakse Stripe'ist üle
  // Kord tunnis lisaks: vanade andmete kustutamine (vt src/retention.js)
  async scheduled(event, env, ctx) {
    const hourly = new Date(event.scheduledTime || Date.now()).getUTCMinutes() < 15;
    const purge = () => (hourly ? purgeOld(env).then((n) => n && console.log('andmete kustutamine: ridu', n)) : null);
    if (!env.STRIPE_SECRET_KEY) {
      ctx.waitUntil(Promise.resolve(purge()));
      return;
    }
    ctx.waitUntil(
      sweepPending(env)
        .then((n) => n && console.log('varukoristus: kontrollitud', n))
        .then(() => retryMails(env))
        .then((n) => n && console.log('kirjade kordus', n))
        .then(purge)
    );
  },
};
