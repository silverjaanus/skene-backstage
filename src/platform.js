// Platvormi haldus: teated („Teata probleemist") ja Silveri vaade /admin/platvorm (lehtede peatamine ja taastamine).
// Haldajate e-postid on Cloudflare'i saladuses PLATFORM_ADMINS (komaga eraldatud). Koodis isikuandmeid pole.
import { esc, page } from './render.js';
import { normEmail } from './auth.js';
import { sendMail, mailBody } from './mail.js';
import { REPORT_REASONS, operator } from './legal.js';

export const REPORTS_PER_IP_HOUR = 5;
export const MAX_REASON_LEN = 500;

export function platformAdmins(env) {
  return String(env.PLATFORM_ADMINS || '')
    .split(',')
    .map((e) => normEmail(e))
    .filter(Boolean);
}

export function isPlatformAdmin(env, user) {
  return !!user && platformAdmins(env).includes(String(user.email).toLowerCase());
}

function clip(v, max) {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  return s.length > max ? s.slice(0, max) : s;
}

// Vormist tulnud teade -> { ok, values, error } (puhas, kontrollitud)
export function parseReport(form) {
  const values = {
    reason: String(form.get('reason') || ''),
    details: clip(form.get('details'), 2000),
    email: clip(form.get('email'), 200),
    slug: String(form.get('b') || '').toLowerCase().slice(0, 40),
    product: /^\d{1,9}$/.test(String(form.get('p') || '')) ? Number(form.get('p')) : null,
  };
  if (String(form.get('website') || '').trim()) return { ok: false, bot: true, values };
  if (!REPORT_REASONS[values.reason]) return { ok: false, values, error: 'Vali, mis on probleem.' };
  if (values.details.length < 10) return { ok: false, values, error: 'Kirjelda probleemi vähemalt paari lausega.' };
  if (values.email && !normEmail(values.email)) return { ok: false, values, error: 'Kontrolli e-posti aadressi või jäta see tühjaks.' };
  values.email = values.email ? normEmail(values.email) : '';
  return { ok: true, values };
}

export function reportMail({ report, band, links }) {
  return {
    subject: `Teade: ${REPORT_REASONS[report.reason]}${band ? ` — ${band.name}` : ''}`,
    ...mailBody({
      paragraphs: [
        `Uus teade Skene Backstage'is${band ? ` lehe ${band.name} (${band.slug}) kohta` : ''}.`,
        `Põhjus: ${REPORT_REASONS[report.reason]}${report.product ? ` · toode nr ${report.product}` : ''}`,
        `Kirjeldus:\n${report.details}`,
        `Teataja e-post: ${report.email || '— (ei andnud)'}`,
      ],
      button: { label: 'Ava platvormi vaade', url: links.platform },
    }),
  };
}

export function suspendMail({ band, reason, contact, links }) {
  return {
    subject: `Sinu leht on peatatud — ${band.name}`,
    ...mailBody({
      paragraphs: [
        'Tere!',
        `Skene Backstage'is on leht ${band.name} peatatud. Leht ja pood ei ole praegu avalikult nähtavad.`,
        `Põhjus: ${reason}`,
        contact ? `Küsimuste korral vasta sellele kirjale.` : 'Küsimuste korral kasuta lehe teatamise vormi.',
      ],
      button: { label: 'Ava admin-paneel', url: links.admin },
    }),
  };
}

export function restoreMail({ band, links }) {
  return {
    subject: `Sinu leht on taastatud — ${band.name}`,
    ...mailBody({
      paragraphs: ['Tere!', `Skene Backstage'is on leht ${band.name} taastatud.`],
      button: { label: 'Ava admin-paneel', url: links.admin },
    }),
  };
}

async function ownerEmails(env, bandId) {
  const { results } = await env.DB.prepare('SELECT u.email FROM band_members m JOIN users u ON u.id = m.user_id WHERE m.band_id = ?').bind(bandId).all();
  return results.map((r) => r.email).filter((e) => !e.endsWith('.invalid'));
}

// --- /teata ---
export async function handleReport(request, env, url, { productUrl, html, reportPage }) {
  if (request.method === 'GET') {
    const slug = String(url.searchParams.get('b') || '').toLowerCase().slice(0, 40);
    const band = slug ? await env.DB.prepare("SELECT id, slug, name FROM bands WHERE slug = ? AND status = 'public'").bind(slug).first() : null;
    const p = url.searchParams.get('p');
    return html(reportPage({ productUrl, band, productId: /^\d{1,9}$/.test(p || '') ? p : '' }));
  }
  const form = await request.formData();
  const r = parseReport(form);
  const band = r.values.slug ? await env.DB.prepare('SELECT id, slug, name, status FROM bands WHERE slug = ?').bind(r.values.slug).first() : null;
  const shownBand = band?.status === 'public' ? band : null; // mustandi nime ei näita
  if (r.bot) return html(reportPage({ productUrl, done: true })); // robot: teeskleme õnnestumist
  if (!r.ok) return html(reportPage({ productUrl, band: shownBand, productId: r.values.product || '', values: r.values, error: r.error }), { status: 400 });

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (ip) {
    const { n } = await env.DB.prepare("SELECT count(*) AS n FROM reports WHERE ip = ? AND created_at > datetime('now', '-1 hour')").bind(ip).first();
    if (n >= REPORTS_PER_IP_HOUR) {
      return html(reportPage({ productUrl, band: shownBand, values: r.values, error: 'Liiga palju teateid lühikese aja jooksul. Proovi tunni pärast uuesti.' }), { status: 429 });
    }
  }
  const report = { ...r.values, band_id: band?.id || null };
  await env.DB.prepare('INSERT INTO reports (band_id, band_slug, product_id, reason, details, email, ip) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(report.band_id, band?.slug || r.values.slug || null, r.values.product, r.values.reason, r.values.details, r.values.email || null, ip || null)
    .run();
  const to = platformAdmins(env);
  if (to.length) {
    const res = await sendMail(env, { to, replyTo: r.values.email || undefined, ...reportMail({ report: { ...r.values }, band, links: { platform: `${url.origin}/admin/platvorm` } }) });
    if (!res.ok) console.log('teate kiri', res.reason);
  } else {
    console.log('PLATFORM_ADMINS seadistamata, teade ainult andmebaasis');
  }
  return html(reportPage({ productUrl, done: true }));
}

// --- /admin/platvorm ---
const PLATFORM_MSGS = {
  peatatud: ['ok', 'Leht peatatud. Omanik sai kirja.'],
  taastatud: ['ok', 'Leht taastatud. Omanik sai kirja.'],
  tehtud: ['ok', 'Teade märgitud lahendatuks.'],
  pohjus: ['', 'Kirjuta peatamise põhjus (see läheb omanikule).'],
};

const STATUS_LABEL = { public: 'avalik', draft: 'mustand', suspended: 'peatatud' };

export function platformPage({ user, productUrl, bandHref, bands, reports, msg }) {
  const m = PLATFORM_MSGS[msg];
  const reportList = reports.length
    ? `<ul class="blist">${reports
        .map(
          (r) => `<li><div><b>${esc(REPORT_REASONS[r.reason] || r.reason)}</b> · ${esc(r.band_name || r.band_slug || 'üldine')}${r.product_id ? ` · toode ${r.product_id}` : ''}<br>
<span class="small">${esc(r.created_at)} UTC${r.email ? ` · ${esc(r.email)}` : ''}</span><br><span>${esc(r.details).replace(/\n/g, '<br>')}</span></div>
<form method="post" action="/admin/platvorm/teade/${r.id}/tehtud"><button class="small ghost">Lahendatud</button></form></li>`
        )
        .join('')}</ul>`
    : '<p class="muted">Lahtisi teateid pole.</p>';
  const bandList = bands.length
    ? `<ul class="blist">${bands
        .map((b) => {
          const action =
            b.status === 'suspended'
              ? `<form method="post" action="/admin/platvorm/b/${esc(b.slug)}/taasta"><button class="small">Taasta</button></form>`
              : `<form method="post" action="/admin/platvorm/b/${esc(b.slug)}/peata" class="row" style="gap:6px"><input type="text" name="reason" required maxlength="${MAX_REASON_LEN}" placeholder="Põhjus (läheb omanikule)" aria-label="Peatamise põhjus" style="min-width:14em"><button class="small">Peata</button></form>`;
          return `<li><div><b>${esc(b.name)}</b> <span class="tagst">${STATUS_LABEL[b.status] || esc(b.status)}</span>${b.open_reports ? ` <span class="warn">${b.open_reports} teadet</span>` : ''}<br>
<span class="small">${b.status === 'public' ? `<a href="${esc(bandHref(b.slug))}" target="_blank" rel="noopener">${esc(b.slug)}</a>` : esc(b.slug)} · loodud ${esc(b.created_at)} · tooteid ${b.products} · makstud tellimusi ${b.orders}</span><br>
<span class="small">${esc(b.owners || '—')}</span>${b.suspended_reason ? `<br><span class="small">Peatatud ${esc(b.suspended_at)}: ${esc(b.suspended_reason)}</span>` : ''}</div>${action}</li>`;
        })
        .join('')}</ul>`
    : '<p class="muted">Lehti pole.</p>';
  const html = `<main class="wrap adm">
<p class="small"><a href="/admin">← Sinu lehed</a></p>
<h1>Platvorm</h1>
${m ? `<p class="note ${m[0]}">${esc(m[1])}</p>` : ''}
<div class="card"><h2>Lahtised teated</h2>${reportList}</div>
<div class="card"><h2>Kõik lehed (${bands.length})</h2><p class="small">Peatamisel kaovad avalik leht ja pood kohe (vahemälu kuni 30 s) ning omanik saab kirja koos põhjusega. Taastamisel läheb leht tagasi endisesse olekusse.</p>${bandList}</div>
</main>`;
  const topRight = `<form method="post" action="/logout" class="row" style="gap:8px"><a class="prod" href="/admin">${esc(user.email)}</a><button class="small ghost" style="color:var(--paber);border-color:var(--hdrmuted)">Logi välja</button></form>`;
  return page({ title: 'Platvorm — Skene Backstage', noindex: true, body: { html, productUrl, topRight } });
}

// Tagastab Response või null. Kutsutakse ainult sisseloginud platvormi haldajale.
export async function handlePlatform(request, env, url, { user, productUrl, bandHref, html, redirect }) {
  const path = url.pathname.replace(/\/$/, '');
  const method = request.method;
  const base = '/admin/platvorm';

  if (path === base && method === 'GET') {
    const [{ results: bands }, { results: reports }] = await Promise.all([
      env.DB.prepare(
        `SELECT b.id, b.slug, b.name, b.status, b.created_at, b.suspended_reason, b.suspended_at,
          (SELECT group_concat(u.email, ', ') FROM band_members m JOIN users u ON u.id = m.user_id WHERE m.band_id = b.id) AS owners,
          (SELECT count(*) FROM products WHERE band_id = b.id) AS products,
          (SELECT count(*) FROM orders WHERE band_id = b.id AND status = 'paid') AS orders,
          (SELECT count(*) FROM reports WHERE band_id = b.id AND status = 'open') AS open_reports
         FROM bands b ORDER BY open_reports DESC, b.created_at DESC LIMIT 300`
      ).all(),
      env.DB.prepare("SELECT r.*, b.name AS band_name FROM reports r LEFT JOIN bands b ON b.id = r.band_id WHERE r.status = 'open' ORDER BY r.created_at DESC LIMIT 100").all(),
    ]);
    return html(platformPage({ user, productUrl, bandHref, bands, reports, msg: url.searchParams.get('ok') }));
  }

  const contact = operator(env).email || undefined;
  const adminLinks = (slug) => ({ admin: `${url.origin}/admin/b/${slug}` });

  const pb = path.match(/^\/admin\/platvorm\/b\/([a-z0-9-]{2,40})\/(peata|taasta)$/);
  if (pb && method === 'POST') {
    const [, slug, act] = pb;
    if (act === 'peata') {
      const form = await request.formData();
      const reason = clip(form.get('reason'), MAX_REASON_LEN);
      if (!reason) return redirect(`${base}?ok=pohjus`);
      const band = await env.DB.prepare(
        "UPDATE bands SET suspended_from = status, status = 'suspended', suspended_reason = ?, suspended_at = datetime('now'), updated_at = datetime('now') WHERE slug = ? AND status != 'suspended' RETURNING id, slug, name"
      )
        .bind(reason, slug)
        .first();
      if (band) {
        const to = await ownerEmails(env, band.id);
        if (to.length) await sendMail(env, { to, replyTo: contact, ...suspendMail({ band, reason, contact, links: adminLinks(band.slug) }) });
      }
      return redirect(`${base}?ok=peatatud`);
    }
    const band = await env.DB.prepare(
      "UPDATE bands SET status = coalesce(suspended_from, 'draft'), suspended_from = NULL, suspended_reason = NULL, suspended_at = NULL, updated_at = datetime('now') WHERE slug = ? AND status = 'suspended' RETURNING id, slug, name"
    )
      .bind(slug)
      .first();
    if (band) {
      const to = await ownerEmails(env, band.id);
      if (to.length) await sendMail(env, { to, replyTo: contact, ...restoreMail({ band, links: adminLinks(band.slug) }) });
    }
    return redirect(`${base}?ok=taastatud`);
  }

  const pr = path.match(/^\/admin\/platvorm\/teade\/(\d{1,9})\/tehtud$/);
  if (pr && method === 'POST') {
    await env.DB.prepare("UPDATE reports SET status = 'done', done_at = datetime('now') WHERE id = ? AND status = 'open'").bind(Number(pr[1])).run();
    return redirect(`${base}?ok=tehtud`);
  }
  return null;
}
