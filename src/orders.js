// Tellimuste kirjad: bändile (uus tellimus), ostjale (kinnitus) ja ostjale (saadetud).
// Iga kiri saadetakse üks kord: veerg "nõutakse" enne saatmist, ebaõnnestumisel vabastatakse (cron proovib uuesti).
import { sendMail, mailBody } from './mail.js';
import { formatEur } from './shop.js';
import { shipLabel } from './shipping.js';

const COLS = new Set(['band_mail_at', 'buyer_mail_at', 'shipped_mail_at']);

async function claim(env, orderId, col) {
  if (!COLS.has(col)) throw new Error('vale veerg');
  const row = await env.DB.prepare(
    `UPDATE orders SET ${col} = 'saadan:' || datetime('now')
     WHERE id = ?1 AND status = 'paid'
       AND (${col} IS NULL OR (${col} LIKE 'saadan:%' AND substr(${col}, 8) < datetime('now', '-10 minutes')))
     RETURNING id`
  )
    .bind(orderId)
    .first();
  return !!row;
}

// r = sendMail tulemus. Püsiv viga (Resend 4xx peale 429, nt vigane aadress) -> 'viga', ei proovita uuesti.
async function done(env, orderId, col, r) {
  const permanent = !r.ok && /^resend-4\d\d$/.test(r.reason || '') && r.reason !== 'resend-429';
  const value = r.ok ? "datetime('now')" : permanent ? "'viga'" : 'NULL';
  await env.DB.prepare(`UPDATE orders SET ${col} = ${value} WHERE id = ?`).bind(orderId).run();
}

export function orderLinks(env, origin, slug) {
  const o = origin || `https://${env.PRODUCT_HOST}`;
  const test = !o.endsWith(`//${env.PRODUCT_HOST}`);
  return {
    admin: `${o}/admin/b/${slug}/pood`,
    band: test ? `${o}/b/${slug}` : `https://${slug}.${env.BAND_DOMAIN}/`,
  };
}

function itemLine(o) {
  const name = `${o.product_name}${o.variant_label ? ` (${o.variant_label})` : ''}`;
  const sum = o.unit_cents * o.qty + (o.ship_cents || 0);
  return `${name} × ${o.qty}. Kokku ${formatEur(sum)}${o.ship_cents ? ` (sh saatmine ${formatEur(o.ship_cents)})` : ''}.`;
}

async function loadOrder(env, orderId) {
  return env.DB.prepare('SELECT o.*, b.name AS band_name, b.slug AS band_slug FROM orders o JOIN bands b ON b.id = o.band_id WHERE o.id = ?')
    .bind(orderId)
    .first();
}

export function bandOrderMail(o, links) {
  const buyer = [o.buyer_name, o.buyer_email, o.buyer_phone].filter(Boolean).join('\n');
  return {
    subject: `Uus tellimus: ${o.product_name} — ${o.band_name}`,
    ...mailBody({
      paragraphs: [
        'Tere!',
        `${o.band_name} poest osteti: ${itemLine(o)} Raha on sinu Stripe'i kontol.`,
        ...(o.ship_method ? [`Kättesaamine: ${shipLabel(o)}`] : []),
        `Ostja:\n${buyer || '—'}`,
        o.ship_method === 'pickup'
          ? 'Lepi ostjaga kokku, kuidas ta asja kätte saab (vasta sellele kirjale, vastus läheb ostjale).'
          : 'Saada pakk valitud automaati ja märgi tellimus admin-paneelis saadetuks — ostja saab siis teate. Kirjale vastates kirjutad otse ostjale.',
      ],
      button: { label: 'Ava tellimused', url: links.admin },
    }),
  };
}

export function buyerOrderMail(o, links) {
  return {
    subject: `Tellimuse kinnitus — ${o.band_name}`,
    ...mailBody({
      paragraphs: [
        'Aitäh ostu eest!',
        `Tellisid bändilt ${o.band_name}: ${itemLine(o)}`,
        ...(o.ship_method ? [`Kättesaamine: ${shipLabel(o)}`] : []),
        o.ship_method === 'pickup'
          ? 'Bänd võtab sinuga ühendust, et kättesaamine kokku leppida.'
          : `${o.band_name} saadab paki ise. Kui pakk on teele pandud, saad sellest kirja.`,
        `Küsimuste korral leiad bändi kontaktid nende lehelt. Makse kviitungi saad Stripe'ist.`,
      ],
      button: { label: `${o.band_name} leht`, url: links.band },
    }),
  };
}

export function shippedMail(o, links) {
  return {
    subject: `Sinu tellimus on teel — ${o.band_name}`,
    ...mailBody({
      paragraphs: [
        'Tere!',
        `${o.band_name} saatis sinu tellimuse teele: ${o.product_name}${o.variant_label ? ` (${o.variant_label})` : ''} × ${o.qty}.`,
        ...(o.ship_method && o.ship_method !== 'pickup' ? [`Sihtkoht: ${shipLabel(o)}. Automaat saadab koodi sinu telefonile, kui pakk on kohal.`] : []),
        ...(o.tracking ? [`Jälgimiskood: ${o.tracking}`] : []),
      ],
      button: { label: `${o.band_name} leht`, url: links.band },
    }),
  };
}

async function bandEmails(env, bandId) {
  const { results } = await env.DB.prepare('SELECT u.email FROM band_members m JOIN users u ON u.id = m.user_id WHERE m.band_id = ?').bind(bandId).all();
  return results.map((r) => r.email).filter((e) => !e.endsWith('.invalid')); // testkontod (@test.invalid) kirju ei saa
}

// Pärast makset: kiri bändile ja ostjale (kumbki üks kord).
export async function sendOrderMails(env, orderId) {
  const o = await loadOrder(env, orderId);
  if (!o || o.status !== 'paid') return;
  const links = orderLinks(env, o.site_origin, o.band_slug);
  if (await claim(env, o.id, 'band_mail_at')) {
    const to = await bandEmails(env, o.band_id);
    const r = to.length ? await sendMail(env, { to, replyTo: o.buyer_email || undefined, ...bandOrderMail(o, links) }) : { ok: false, reason: 'resend-400' };
    await done(env, o.id, 'band_mail_at', r);
  }
  if (o.buyer_email && (await claim(env, o.id, 'buyer_mail_at'))) {
    const r = await sendMail(env, { to: o.buyer_email, ...buyerOrderMail(o, links) });
    await done(env, o.id, 'buyer_mail_at', r);
  }
}

// Bänd märkis saadetuks: kiri ostjale (üks kord).
export async function sendShippedMail(env, orderId) {
  const o = await loadOrder(env, orderId);
  if (!o || !o.shipped_at || !o.buyer_email) return;
  if (!(await claim(env, o.id, 'shipped_mail_at'))) return;
  const r = await sendMail(env, { to: o.buyer_email, ...shippedMail(o, orderLinks(env, o.site_origin, o.band_slug)) });
  await done(env, o.id, 'shipped_mail_at', r);
}

// Cron: saatmata kirjad viimase 2 päeva makstud tellimustele (nt Resendi päevapiir täis).
export async function retryMails(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, shipped_at FROM orders WHERE status = 'paid' AND (
       (paid_at > datetime('now', '-2 days') AND (band_mail_at IS NULL OR band_mail_at LIKE 'saadan:%'
          OR (buyer_email IS NOT NULL AND (buyer_mail_at IS NULL OR buyer_mail_at LIKE 'saadan:%'))))
       OR (shipped_at > datetime('now', '-2 days') AND buyer_email IS NOT NULL AND (shipped_mail_at IS NULL OR shipped_mail_at LIKE 'saadan:%')))
     LIMIT 10`
  ).all();
  for (const r of results) {
    try {
      await sendOrderMails(env, r.id);
      if (r.shipped_at) await sendShippedMail(env, r.id);
    } catch (e) {
      console.log('kirjade kordus', r.id, e.message);
    }
  }
  return results.length;
}
