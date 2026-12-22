// Tellimuste kirjad: bändile (uus tellimus), ostjale (kinnitus), ostjale (saadetud)
// ja bändile (ostja kiri ei jõudnud kohale).
// Iga kiri saadetakse üks kord: veerg "nõutakse" enne saatmist. Ajutise vea korral proovib cron uuesti
// 15 min, 1 h, 4 h, 12 h ja 24 h pärast; siis loobutakse ('viga'). Püsiv viga (nt vigane aadress) -> kohe 'viga'.
import { sendMail, mailBody } from './mail.js';
import { formatEur } from './shop.js';
import { shipLabel, shipLine, CARRIERS } from './shipping.js';

// Kirja veerg -> katsete loendur, Resendi kirja id veerg, aeg, millest kordusi arvestatakse
export const MAILS = {
  band_mail_at: { tries: 'band_mail_tries', id: 'band_mail_id', base: 'paid_at' },
  buyer_mail_at: { tries: 'buyer_mail_tries', id: 'buyer_mail_id', base: 'paid_at' },
  shipped_mail_at: { tries: 'shipped_mail_tries', id: 'shipped_mail_id', base: 'shipped_at' },
  notice_mail_at: { tries: 'notice_mail_tries', id: null, base: 'buyer_problem_at' },
};
export const RETRY_MINUTES = [0, 15, 60, 240, 720, 1440]; // katse n toimub nii mitu minutit pärast algust
export const MAX_TRIES = RETRY_MINUTES.length;

// SQL-tingimus: kiri on saatmata (või saatmine jäi pooleli) ja järgmise katse aeg on käes
export function dueSql(col) {
  const m = MAILS[col];
  if (!m) throw new Error('vale veerg');
  const delay = `CASE ${m.tries} ${RETRY_MINUTES.map((v, i) => `WHEN ${i} THEN ${v}`).join(' ')} ELSE ${RETRY_MINUTES.at(-1)} END`;
  return `((${col} IS NULL OR (${col} LIKE 'saadan:%' AND substr(${col}, 8) < datetime('now', '-10 minutes')))
    AND datetime(${m.base}, '+' || (${delay}) || ' minutes') <= datetime('now'))`;
}

async function claim(env, orderId, col) {
  const row = await env.DB.prepare(
    `UPDATE orders SET ${col} = 'saadan:' || datetime('now') WHERE id = ?1 AND status = 'paid' AND ${dueSql(col)} RETURNING id`
  )
    .bind(orderId)
    .first();
  return !!row;
}

// Püsiv viga: Resend 4xx peale 429 (nt vigane aadress, saajat pole).
export function isPermanent(r) {
  return !r.ok && /^resend-4\d\d$/.test(r.reason || '') && r.reason !== 'resend-429';
}

// r = sendMail tulemus. Tagastab 'ok' | 'permanent' | 'temp' | 'gaveup'.
async function done(env, orderId, col, r) {
  const m = MAILS[col];
  if (r.ok) {
    if (m.id) await env.DB.prepare(`UPDATE orders SET ${col} = datetime('now'), ${m.id} = ?2 WHERE id = ?1`).bind(orderId, r.id || null).run();
    else await env.DB.prepare(`UPDATE orders SET ${col} = datetime('now') WHERE id = ?1`).bind(orderId).run();
    return 'ok';
  }
  const permanent = isPermanent(r);
  const row = await env.DB.prepare(
    `UPDATE orders SET ${m.tries} = ${m.tries} + 1,
       ${col} = CASE WHEN ?2 = 1 OR ${m.tries} + 1 >= ${MAX_TRIES} THEN 'viga' ELSE NULL END
     WHERE id = ?1 RETURNING ${col} AS v`
  )
    .bind(orderId, permanent ? 1 : 0)
    .first();
  return permanent ? 'permanent' : row?.v === 'viga' ? 'gaveup' : 'temp';
}

// Päris aadress = backstage.skene.info või <bänd>.skene.info (ost tehakse bändi alamdomeenil).
// Päris aadressil viivad lingid alati Backstage'i haldusesse ja bändi alamdomeenile; testaadressil jäävad samale aadressile.
export function orderLinks(env, origin, slug) {
  const o = origin || `https://${env.PRODUCT_HOST}`;
  let host = '';
  try {
    host = new URL(o).hostname.toLowerCase();
  } catch {
    host = '';
  }
  const live = host === env.PRODUCT_HOST || host.endsWith(`.${env.BAND_DOMAIN}`);
  if (live) {
    return {
      admin: `https://${env.PRODUCT_HOST}/admin/b/${slug}/pood`,
      band: `https://${slug}.${env.BAND_DOMAIN}/`,
    };
  }
  return {
    admin: `${o}/admin/b/${slug}/pood`,
    band: `${o}/b/${slug}`,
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
        ...(o.ship_method ? [shipLine(o)] : []),
        ...(CARRIERS[o.ship_method]?.free
          ? ['Smartposti automaadi kirjutas ostja ise. Kontrolli enne saatmist, et selline automaat on olemas, ja küsi ostjalt, kui nimest ei saa aru.']
          : []),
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
        ...(o.ship_method ? [shipLine(o)] : []),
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
  const pickup = o.ship_method === 'pickup';
  return {
    subject: `${pickup ? 'Sinu tellimus on üle antud' : 'Sinu tellimus on teel'} — ${o.band_name}`,
    ...mailBody({
      paragraphs: [
        'Tere!',
        `${o.band_name} ${pickup ? 'märkis sinu tellimuse üleantuks' : 'saatis sinu tellimuse teele'}: ${o.product_name}${o.variant_label ? ` (${o.variant_label})` : ''} × ${o.qty}.`,
        ...(o.ship_method && !pickup ? [`Sihtkoht: ${shipLabel(o)}. Automaat saadab koodi sinu telefonile, kui pakk on kohal.`] : []),
        ...(o.tracking ? [`Jälgimiskood: ${o.tracking}`] : []),
      ],
      button: { label: `${o.band_name} leht`, url: links.band },
    }),
  };
}

// Bändile: ostja e-posti aadressile ei jõudnud kiri kohale
export function buyerProblemMail(o, links) {
  const buyer = [o.buyer_name, o.buyer_email, o.buyer_phone].filter(Boolean).join('\n');
  return {
    subject: `Ostja ei saanud kirja kätte — ${o.band_name}`,
    ...mailBody({
      paragraphs: [
        'Tere!',
        `Meie kiri ostjale ei jõudnud kohale. Tellimus: ${itemLine(o)}`,
        `Ostja:\n${buyer || '—'}`,
        `Ostja e-posti aadress võib olla vale, seega ta ei pruugi tellimusest midagi teada.${
          o.buyer_phone ? ` Võta temaga ühendust telefonil ${o.buyer_phone}.` : ' Telefoninumbrit tellimusel pole; vaata makse andmeid oma Stripe\'i paneelist.'
        }`,
      ],
      button: { label: 'Ava tellimused', url: links.admin },
    }),
  };
}

async function bandEmails(env, bandId) {
  const { results } = await env.DB.prepare('SELECT u.email FROM band_members m JOIN users u ON u.id = m.user_id WHERE m.band_id = ?').bind(bandId).all();
  return results.map((r) => r.email).filter((e) => !e.endsWith('.invalid')); // testkontod (@test.invalid) kirju ei saa
}

async function markBuyerProblem(env, orderId) {
  await env.DB.prepare("UPDATE orders SET buyer_problem_at = datetime('now') WHERE id = ? AND buyer_problem_at IS NULL").bind(orderId).run();
  await sendBuyerProblemNotice(env, orderId);
}

async function markBandProblem(env, orderId) {
  await env.DB.prepare("UPDATE orders SET band_problem_at = datetime('now') WHERE id = ? AND band_problem_at IS NULL").bind(orderId).run();
}

// Pärast makset: kiri bändile ja ostjale (kumbki üks kord).
export async function sendOrderMails(env, orderId) {
  const o = await loadOrder(env, orderId);
  if (!o || o.status !== 'paid') return;
  const links = orderLinks(env, o.site_origin, o.band_slug);
  if (await claim(env, o.id, 'band_mail_at')) {
    const to = await bandEmails(env, o.band_id);
    const r = to.length ? await sendMail(env, { to, replyTo: o.buyer_email || undefined, ...bandOrderMail(o, links) }) : { ok: false, reason: 'resend-400' };
    if ((await done(env, o.id, 'band_mail_at', r)) === 'permanent') await markBandProblem(env, o.id);
  }
  if (o.buyer_email && (await claim(env, o.id, 'buyer_mail_at'))) {
    const r = await sendMail(env, { to: o.buyer_email, ...buyerOrderMail(o, links) });
    if ((await done(env, o.id, 'buyer_mail_at', r)) === 'permanent') await markBuyerProblem(env, o.id);
  }
}

// Bänd märkis saadetuks: kiri ostjale (üks kord).
export async function sendShippedMail(env, orderId) {
  const o = await loadOrder(env, orderId);
  if (!o || !o.shipped_at || !o.buyer_email) return;
  if (!(await claim(env, o.id, 'shipped_mail_at'))) return;
  const r = await sendMail(env, { to: o.buyer_email, ...shippedMail(o, orderLinks(env, o.site_origin, o.band_slug)) });
  if ((await done(env, o.id, 'shipped_mail_at', r)) === 'permanent') await markBuyerProblem(env, o.id);
}

// Ostja kiri ei jõudnud kohale: teade bändile (üks kord tellimuse kohta). Kui ka see ei jõua, jääb märge haldusvaatesse.
export async function sendBuyerProblemNotice(env, orderId) {
  const o = await loadOrder(env, orderId);
  if (!o || !o.buyer_problem_at) return;
  if (!(await claim(env, o.id, 'notice_mail_at'))) return;
  const to = await bandEmails(env, o.band_id);
  const r = to.length ? await sendMail(env, { to, ...buyerProblemMail(o, orderLinks(env, o.site_origin, o.band_slug)) }) : { ok: false, reason: 'resend-400' };
  await done(env, o.id, 'notice_mail_at', r);
}

// Cron: saatmata kirjad viimase 2 päeva tellimustele (nt Resendi päevapiir täis), kui järgmise katse aeg on käes.
export async function retryMails(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, shipped_at, buyer_problem_at FROM orders WHERE status = 'paid' AND (
       (paid_at > datetime('now', '-2 days') AND (${dueSql('band_mail_at')} OR (buyer_email IS NOT NULL AND ${dueSql('buyer_mail_at')})))
       OR (shipped_at > datetime('now', '-2 days') AND buyer_email IS NOT NULL AND ${dueSql('shipped_mail_at')})
       OR (buyer_problem_at > datetime('now', '-2 days') AND ${dueSql('notice_mail_at')}))
     LIMIT 10`
  ).all();
  for (const r of results) {
    try {
      await sendOrderMails(env, r.id);
      if (r.shipped_at) await sendShippedMail(env, r.id);
      if (r.buyer_problem_at) await sendBuyerProblemNotice(env, r.id);
    } catch (e) {
      console.log('kirjade kordus', r.id, e.message);
    }
  }
  return results.length;
}

// Resendi teade (webhook): kiri põrkus tagasi või jäeti saatmata -> märge tellimusele, ostja puhul teade bändile.
const PROBLEM_EVENTS = new Set(['email.bounced', 'email.suppressed', 'email.failed']);
export async function handleResendEvent(env, event) {
  if (!PROBLEM_EVENTS.has(event?.type)) return 'ignored';
  const emailId = event.data?.email_id;
  if (typeof emailId !== 'string' || !emailId) return 'ignored';
  const o = await env.DB.prepare('SELECT id, band_mail_id FROM orders WHERE buyer_mail_id = ?1 OR shipped_mail_id = ?1 OR band_mail_id = ?1')
    .bind(emailId)
    .first();
  if (!o) return 'unknown'; // nt sisselogimise kiri või teade bändile
  if (o.band_mail_id === emailId) {
    await markBandProblem(env, o.id);
    return 'band';
  }
  await markBuyerProblem(env, o.id);
  return 'buyer';
}
