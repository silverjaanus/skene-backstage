// Stripe'i API ilma teekideta (Workersis fetch + Web Crypto).
// Võtmed: env.STRIPE_SECRET_KEY ja env.STRIPE_WEBHOOK_SECRET (ainult Cloudflare'i saladustes).

const API = 'https://api.stripe.com';

// Kas pood on sellel aadressil avatud? Testaadressil (workers.dev, localhost) töötab ka Stripe'i testvõtmega.
// Päris aadressil (skene.info) ainult päris võtmega: testvõtmega ei saaks ostja päris kaardiga maksta.
export function isTestKey(env) {
  return /^(sk|rk)_test_/.test(String(env.STRIPE_SECRET_KEY || ''));
}
export function shopOpen(env, test) {
  return !!env.STRIPE_SECRET_KEY && (test || !isTestKey(env));
}

// { a: { b: [1, 2] } } -> "a[b][0]=1&a[b][1]=2"
export function formEncode(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') formEncode(item, `${key}[${i}]`, out);
        else out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === 'object') {
      formEncode(v, key, out);
    } else {
      out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return out.join('&');
}

export class StripeError extends Error {
  constructor(status, body) {
    super(body?.error?.message || `Stripe ${status}`);
    this.status = status;
    this.code = body?.error?.code;
  }
}

// account = ühendatud konto id (otsemakse jaoks), muidu platvormi nimel
export async function stripe(env, method, path, params = null, { account, idempotencyKey } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new StripeError(0, { error: { message: 'Stripe pole seadistatud (võti puudu).' } });
  // API versioon = platvormi konto vaikeversioon (Stripe'i paneelis)
  const headers = { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` };
  if (account) headers['Stripe-Account'] = account;
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let url = API + path;
  let body;
  if (params && method === 'GET') url += `?${formEncode(params)}`;
  else if (params) {
    body = formEncode(params);
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }
  const res = await fetch(url, { method, headers, body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(res.status, json);
  return json;
}

// v2 API (nt /v2/core/accounts): JSON ja kohustuslik Stripe-Version päis.
// Uutel Connecti platvormidel ei luba Stripe kontosid /v1/accounts kaudu luua.
export const STRIPE_V2_VERSION = '2026-11-18.endive';
export async function stripeV2(env, method, path, json = null, { idempotencyKey } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw new StripeError(0, { error: { message: 'Stripe pole seadistatud (võti puudu).' } });
  const headers = { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'Stripe-Version': STRIPE_V2_VERSION };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let body;
  if (json) {
    body = JSON.stringify(json);
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(API + path, { method, headers, body });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new StripeError(res.status, out);
  return out;
}

function hex(buf) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Stripe-Signature: t=...,v1=...  -> sündmus või null (vale allkiri / liiga vana)
export async function verifyWebhook(payload, header, secret, { toleranceSec = 300, now = Date.now() } = {}) {
  if (!header || !secret) return null;
  const parts = {};
  const v1 = [];
  for (const item of header.split(',')) {
    const [k, v] = item.split('=');
    if (k === 'v1') v1.push(v);
    else parts[k] = v;
  }
  const t = Number(parts.t);
  if (!t || !v1.length) return null;
  if (Math.abs(now / 1000 - t) > toleranceSec) return null;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)));
  if (!v1.some((s) => safeEqual(s, sig))) return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

// Testides kasutamiseks: allkirja tegemine
export async function signWebhook(payload, secret, t = Math.floor(Date.now() / 1000)) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `t=${t},v1=${hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${t}.${payload}`)))}`;
}
