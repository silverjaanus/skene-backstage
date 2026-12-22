// Backstage: sisselogimine (/login), väljalogimine (/logout) ja admin-paneel (/admin/...).
import {
  TOKEN_MINUTES, SESSION_DAYS, randomToken, sha256, normEmail, sessionCookie,
  currentUser, createSession, destroySession, sameOrigin,
} from './auth.js';
import { sendLoginEmail } from './mail.js';
import { slugFromInput, isValidSlug, RESERVED } from './names.js';
import { safeUrl, bandPage } from './render.js';
import { loginPage, confirmPage, dashboardPage, editPage, previewBanner } from './views-admin.js';
import { saveUpload, removeImage } from './images.js';
import { eventsForBand } from './events.js';
import { handleShopAdmin } from './shop-admin.js';
import { termsPage, privacyPage, reportPage } from './legal.js';
import { guidePage } from './guide.js';
import { handleReport, handlePlatform, isPlatformAdmin } from './platform.js';

export const MAX_BANDS_PER_USER = 5;
export const MAX_NEW_BANDS_PER_DAY = 3;
const MAX_LINKS = { listen: 15, social: 10 };
const ADMIN_CSP = "default-src 'none'; img-src 'self' blob: data: https://*.skene.info; style-src 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; form-action 'self' https://connect.stripe.com; base-uri 'none'; frame-ancestors 'none'";
// Kohalikus arendusserveris saab ilma kirjata sisse logida ainult nende aadressidega (päris kontodele ligi ei pääse)
const TEST_EMAIL_RE = /@test\.invalid$/;
export function isLocalHost(url) {
  return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
}

function html(body, { status = 200, headers = {} } = {}) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': ADMIN_CSP,
      'Strict-Transport-Security': 'max-age=15552000',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex',
      ...headers,
    },
  });
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
}

function redirect(to, headers = {}) {
  return new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store', ...headers } });
}

function clip(v, max) {
  const s = String(v ?? '').replace(/\r\n/g, '\n').trim();
  return s.length > max ? s.slice(0, max) : s;
}

// Lingi aadress vormist: lisab https:// kui puudu, e-postist teeb mailto:. Vale -> null.
export function normalizeLinkUrl(raw, kind) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (kind === 'social') {
    if (/^mailto:/i.test(s)) s = s.slice(7);
    if (normEmail(s)) return `mailto:${normEmail(s)}`;
  }
  if (!/^https?:\/\//i.test(s)) s = `https://${s}`;
  const u = safeUrl(s);
  if (!u) return null;
  const p = new URL(u);
  if (p.username || p.password) return null; // kasutajanimega lingid (nt e-post listen-real) pole lubatud
  return p.hostname.includes('.') ? u : null;
}

async function memberBand(env, userId, slug) {
  if (!/^[a-z0-9-]{2,40}$/.test(slug)) return null;
  return env.DB.prepare('SELECT b.* FROM bands b JOIN band_members m ON m.band_id = b.id WHERE b.slug = ? AND m.user_id = ?')
    .bind(slug, userId)
    .first();
}

async function slugStatus(env, slug) {
  if (RESERVED.has(slug)) return { ok: false, reason: 'See nimi on reserveeritud.' };
  if (!isValidSlug(slug)) return { ok: false, reason: 'Lubatud on 2–40 märki: a–z, 0–9 ja sidekriips (mitte alguses ega lõpus).' };
  const taken = await env.DB.prepare('SELECT 1 FROM bands WHERE slug = ?').bind(slug).first();
  if (taken) return { ok: false, reason: 'See aadress on juba võetud.' };
  return { ok: true };
}

// Tagastab Response või null (kui tee pole Backstage'i oma)
export async function handleApp(request, env, url, { test, productUrl, bandHref }) {
  const path = url.pathname;
  const method = request.method;
  const secure = url.protocol === 'https:';

  if (method === 'POST' && !sameOrigin(request, url)) return new Response('Keelatud', { status: 403 });

  // --- Avalikud lehed: tingimused, privaatsus, teatamine ---
  if (path === '/tingimused' && method === 'GET') return html(termsPage(env, productUrl));
  if (path === '/privaatsus' && method === 'GET') return html(privacyPage(env, productUrl));
  if (path === '/juhend' && method === 'GET') return html(guidePage(env, productUrl));
  if (path === '/teata' && (method === 'GET' || method === 'POST')) return handleReport(request, env, url, { productUrl, html, reportPage });

  // --- Sisselogimine ---
  if (path === '/login' && method === 'GET') {
    if (await currentUser(request, env)) return redirect('/admin');
    return html(loginPage({ productUrl }));
  }

  if (path === '/login' && method === 'POST') {
    const form = await request.formData();
    const raw = form.get('email');
    const email = normEmail(raw);
    if (!email) return html(loginPage({ productUrl, email: clip(raw, 200), error: 'Kontrolli e-posti aadressi.' }), { status: 400 });

    const ip = request.headers.get('CF-Connecting-IP') || '';
    const recent = await env.DB.prepare("SELECT count(*) AS n FROM login_tokens WHERE email = ? AND created_at > datetime('now', '-15 minutes')").bind(email).first();
    const fromIp = ip ? await env.DB.prepare("SELECT count(*) AS n FROM login_tokens WHERE ip = ? AND created_at > datetime('now', '-1 hour')").bind(ip).first() : { n: 0 };
    if (recent.n >= 3 || fromIp.n >= 20) {
      return html(loginPage({ productUrl, email, error: 'Liiga palju katseid. Proovi 15 minuti pärast uuesti.' }), { status: 429 });
    }

    const token = randomToken(32);
    await env.DB.prepare(`INSERT INTO login_tokens (token_hash, email, ip, expires_at) VALUES (?, ?, ?, datetime('now', '+${TOKEN_MINUTES} minutes'))`)
      .bind(await sha256(token), email, ip)
      .run();
    const link = `${url.origin}/login/kinnita?t=${token}`;

    // Ainult kohalikus arendusserveris: workers.dev on avalik ja jagab andmebaasi päris aadressiga
    const allowDevLink = isLocalHost(url) && TEST_EMAIL_RE.test(email);
    let devLink = null;
    if (allowDevLink) {
      devLink = link;
    } else {
      const sent = await sendLoginEmail(env, email, link);
      if (!sent.ok) {
        return html(loginPage({ productUrl, email, error: 'Kirja saatmine ei õnnestunud. Proovi mõne minuti pärast uuesti.' }), { status: 503 });
      }
    }
    // Vanad kirjed minema
    await env.DB.prepare("DELETE FROM login_tokens WHERE created_at < datetime('now', '-2 days')").run();
    return html(loginPage({ productUrl, sent: email, devLink }));
  }

  if (path === '/login/kinnita' && method === 'GET') {
    const t = url.searchParams.get('t') || '';
    if (!/^[A-Za-z0-9_-]{43}$/.test(t)) return html(confirmPage({ productUrl, error: 'Link on vigane. Küsi uus link.' }), { status: 400 });
    return html(confirmPage({ productUrl, token: t }));
  }

  if (path === '/login/kinnita' && method === 'POST') {
    const form = await request.formData();
    const t = String(form.get('t') || '');
    const hash = /^[A-Za-z0-9_-]{43}$/.test(t) ? await sha256(t) : '';
    // Märgime kasutatuks ainult siis, kui link kehtib ja on kasutamata (üks päring, et sama linki ei saaks kaks korda kasutada)
    const row = hash
      ? await env.DB.prepare(
          "UPDATE login_tokens SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL AND expires_at > datetime('now') RETURNING email"
        )
          .bind(hash)
          .first()
      : null;
    if (!row) return html(confirmPage({ productUrl, error: 'Link on aegunud või juba kasutatud. Küsi uus link.' }), { status: 400 });

    await env.DB.prepare("INSERT INTO users (email) VALUES (?) ON CONFLICT(email) DO NOTHING").bind(row.email).run();
    const user = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(row.email).first();
    await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(user.id).run();
    await env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
    const value = await createSession(env, user.id);
    return redirect('/admin', { 'Set-Cookie': sessionCookie(value, { secure, maxAge: SESSION_DAYS * 86400 }) });
  }

  if (path === '/logout' && method === 'POST') {
    await destroySession(request, env);
    return redirect('/', { 'Set-Cookie': sessionCookie('', { secure, maxAge: 0 }) });
  }

  if (!path.startsWith('/admin')) return null;

  // --- Admin: kõik allpool nõuab sisselogimist ---
  const user = await currentUser(request, env);
  if (!user) return method === 'GET' ? redirect('/login') : json({ ok: false, error: 'Logi uuesti sisse.' }, 401);

  const dashboard = async ({ error, values, status = 200 } = {}) => {
    const { results: bands } = await env.DB.prepare(
      'SELECT b.slug, b.name, b.status FROM bands b JOIN band_members m ON m.band_id = b.id WHERE m.user_id = ? ORDER BY b.name COLLATE NOCASE'
    )
      .bind(user.id)
      .all();
    return html(dashboardPage({ user, bands, bandHref, productUrl, error, values, maxBands: MAX_BANDS_PER_USER, platform: isPlatformAdmin(env, user) }), { status });
  };

  if ((path === '/admin' || path === '/admin/') && method === 'GET') {
    const error = {
      name: 'Nimi on puudu.',
      max: 'Lehtede piir on täis.',
      paev: `Ööpäevas saab teha kuni ${MAX_NEW_BANDS_PER_DAY} uut lehte. Proovi homme uuesti.`,
    }[url.searchParams.get('viga')];
    return dashboard({ error });
  }

  // Platvormi haldus (ainult PLATFORM_ADMINS)
  if (path === '/admin/platvorm' || path.startsWith('/admin/platvorm/')) {
    if (!isPlatformAdmin(env, user)) return html('<!doctype html><p>Ei leitud</p>', { status: 404 });
    const r = await handlePlatform(request, env, url, { user, productUrl, bandHref, html, redirect });
    return r || html('<!doctype html><p>Ei leitud</p>', { status: 404 });
  }

  if (path === '/admin/nimi' && method === 'GET') {
    const s = slugFromInput(clip(url.searchParams.get('s'), 100), env.BAND_DOMAIN);
    const st = await slugStatus(env, s);
    return json({ ...st, preview: test ? bandHref(s) : `${s}.${env.BAND_DOMAIN}` });
  }

  if (path === '/admin/uus' && method === 'POST') {
    const form = await request.formData();
    const name = clip(form.get('name'), 80);
    const slug = slugFromInput(clip(form.get('slug'), 100), env.BAND_DOMAIN);
    if (!name) return redirect('/admin?viga=name');
    const { n } = await env.DB.prepare('SELECT count(*) AS n FROM band_members WHERE user_id = ?').bind(user.id).first();
    if (n >= MAX_BANDS_PER_USER) return redirect('/admin?viga=max');
    const { d } = await env.DB.prepare("SELECT count(*) AS d FROM band_members WHERE user_id = ? AND created_at > datetime('now', '-1 day')").bind(user.id).first();
    if (d >= MAX_NEW_BANDS_PER_DAY) return redirect('/admin?viga=paev');
    // Vea korral jäävad sisestatud nimi ja aadress vormi alles
    const slugError = (reason) => dashboard({ error: `Aadress ei sobi. ${reason}`, values: { name, slug }, status: 400 });
    const st = await slugStatus(env, slug);
    if (!st.ok) return slugError(st.reason);
    try {
      const band = await env.DB.prepare("INSERT INTO bands (slug, name, feed_names, status) VALUES (?, ?, ?, 'draft') RETURNING id")
        .bind(slug, name, name)
        .first();
      await env.DB.prepare("INSERT INTO band_members (band_id, user_id, role) VALUES (?, ?, 'owner')").bind(band.id, user.id).run();
    } catch (e) {
      return slugError('See aadress on juba võetud.'); // keegi võttis sama aadressi samal hetkel
    }
    return redirect(`/admin/b/${slug}?ok=created`);
  }

  // Pood (osa C)
  const sm = path.match(/^\/admin\/b\/([a-z0-9-]{2,40})(\/(?:pood|stripe|stripe\/tagasi|tooted|saatmine|tellimus\/[A-Za-z0-9_-]{10,40}\/saadetud|toode\/\d{1,9}(?:\/(?:pilt|pilt-eemalda|kustuta))?))$/);
  if (sm) {
    const sband = await memberBand(env, user.id, sm[1]);
    if (!sband) return redirect('/admin');
    const r = await handleShopAdmin(request, env, url, { user, band: sband, sub: sm[2], productUrl, bandHref, test });
    if (!r) return html('<!doctype html><p>Ei leitud</p>', { status: 404 });
    return r.page ? html(r.page) : r.response;
  }

  const m = path.match(/^\/admin\/b\/([a-z0-9-]{2,40})(?:\/(eelvaade|olek|pilt|pilt-eemalda))?\/?$/);
  if (!m) return html('<!doctype html><p>Ei leitud</p>', { status: 404 });
  const band = await memberBand(env, user.id, m[1]);
  if (!band) return redirect('/admin');
  const action = m[2] || '';

  if (action === '' && method === 'GET') {
    const { results: links } = await env.DB.prepare('SELECT kind, label, url FROM links WHERE band_id = ? ORDER BY kind, position, id').bind(band.id).all();
    const skipped = Number(url.searchParams.get('vahele') || 0);
    return html(editPage({
      user, band, links, productUrl,
      publicUrl: bandHref(band.slug),
      msg: url.searchParams.get('ok'),
      extra: skipped ? `${skipped} linki jäi välja, sest aadress polnud korrektne.` : '',
    }));
  }

  if (action === '' && method === 'POST') {
    const form = await request.formData();
    const name = clip(form.get('name'), 80) || band.name;
    const stmts = [
      env.DB.prepare("UPDATE bands SET name = ?, tagline = ?, city = ?, bio = ?, feed_names = ?, updated_at = datetime('now') WHERE id = ?").bind(
        name,
        clip(form.get('tagline'), 120) || null,
        clip(form.get('city'), 60) || null,
        clip(form.get('bio'), 3000) || null,
        clip(form.get('feed_names'), 200) || null,
        band.id
      ),
      env.DB.prepare('DELETE FROM links WHERE band_id = ?').bind(band.id),
    ];
    let skipped = 0;
    for (const kind of ['listen', 'social']) {
      const labels = form.getAll(`${kind}_label`);
      const urls = form.getAll(`${kind}_url`);
      let pos = 0;
      for (let i = 0; i < urls.length && pos < MAX_LINKS[kind]; i++) {
        const rawUrl = String(urls[i] || '').trim();
        const label = clip(labels[i], 40);
        if (!rawUrl && !label) continue;
        const u = normalizeLinkUrl(rawUrl, kind);
        if (!u || !label) { skipped++; continue; }
        pos++;
        stmts.push(env.DB.prepare('INSERT INTO links (band_id, kind, label, url, position) VALUES (?, ?, ?, ?, ?)').bind(band.id, kind, label, u, pos));
      }
    }
    await env.DB.batch(stmts);
    return redirect(`/admin/b/${band.slug}?ok=saved${skipped ? `&vahele=${skipped}` : ''}`);
  }

  if (action === 'eelvaade' && method === 'GET') {
    const { results: links } = await env.DB.prepare('SELECT kind, label, url FROM links WHERE band_id = ? ORDER BY kind, position, id').bind(band.id).all();
    const events = await eventsForBand(env.EVENTS_URL, (band.feed_names || band.name).split(','));
    const body = bandPage({
      band, links, events, canonical: null, origin: url.origin, productUrl, noindex: true,
      banner: previewBanner({ slug: band.slug, status: band.status }),
    });
    return html(body);
  }

  if (action === 'olek' && method === 'POST') {
    if (band.status === 'suspended') return redirect(`/admin/b/${band.slug}`);
    const form = await request.formData();
    const status = form.get('status') === 'public' ? 'public' : 'draft';
    await env.DB.prepare("UPDATE bands SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, band.id).run();
    return redirect(`/admin/b/${band.slug}?ok=${status}`);
  }

  if (action === 'pilt' && method === 'POST') {
    try {
      await saveUpload(env, band, await request.formData());
      return json({ ok: true });
    } catch (e) {
      return json({ ok: false, error: e && e.message ? e.message : 'Üleslaadimine ebaõnnestus.' }, 400);
    }
  }

  if (action === 'pilt-eemalda' && method === 'POST') {
    const form = await request.formData();
    await removeImage(env, band, form.get('liik'));
    return redirect(`/admin/b/${band.slug}?ok=imgdel`);
  }

  return new Response('Method Not Allowed', { status: 405 });
}
