// Osa E läbimäng: tingimused, teatamine, platvormi vaade, peatamine ja taastamine, uute lehtede piirang.
// Käivita kohalikus serveris, kus PLATFORM_ADMINS sisaldab aadressi admin-kord@test.invalid:
//   npx wrangler dev --port 8799 --var PLATFORM_ADMINS:admin-kord@test.invalid
//   node test/e2e-kord.mjs http://127.0.0.1:8799
import assert from 'node:assert/strict';

const BASE = (process.argv[2] || 'http://127.0.0.1:8799').replace(/\/$/, '');
const RUN = Date.now().toString(36);
const SLUG = `e2e-kord-${RUN}`;
const log = (...a) => console.log('✔', ...a);

function client() {
  const jar = {};
  return async function req(path, { method = 'GET', form, origin = true } = {}) {
    const headers = {};
    if (Object.keys(jar).length) headers.Cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET' && origin) headers.Origin = BASE;
    const res = await fetch(BASE + path, { method, headers, body: form ? new URLSearchParams(form) : undefined, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/Max-Age=0/.test(c) || v === '') delete jar[k]; else jar[k] = v;
    }
    return { status: res.status, location: res.headers.get('location'), body: await res.text() };
  };
}

async function login(req, email) {
  let r = await req('/login', { method: 'POST', form: { email } });
  const m = r.body.match(/href="([^"]*\/login\/kinnita\?t=[^"]+)"/);
  assert.ok(m, 'testrežiimi link lehel');
  const t = new URL(m[1].replace(/&amp;/g, '&')).searchParams.get('t');
  r = await req('/login/kinnita', { method: 'POST', form: { t } });
  assert.equal(r.status, 303);
}

const owner = client();
const admin = client();
const anon = client();

// 1. Tingimused ja privaatsus
let r = await anon('/tingimused');
assert.equal(r.status, 200); assert.match(r.body, /<h1>Kasutustingimused<\/h1>/); assert.match(r.body, /Müüja on bänd/);
r = await anon('/privaatsus');
assert.equal(r.status, 200); assert.match(r.body, /<h1>Privaatsus<\/h1>/);
log('tingimused ja privaatsus avanevad');

// 2. Omanik teeb lehe ja avaldab
await login(owner, `omanik-kord-${RUN}@test.invalid`);
r = await owner('/admin/uus', { method: 'POST', form: { name: 'Kord Bänd', slug: SLUG } });
assert.equal(r.location, `/admin/b/${SLUG}?ok=created`);
r = await owner(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'public' } });
assert.equal(r.status, 303);
r = await anon(`/b/${SLUG}`);
assert.equal(r.status, 200);
assert.ok(r.body.includes(`/teata?b=${SLUG}`), 'bändi lehe jaluses on teatamise link');
log('leht avalik, jaluses teatamise link');

// 3. Teatamine
r = await anon(`/teata?b=${SLUG}`);
assert.equal(r.status, 200); assert.match(r.body, /Teade lehe <b>Kord Bänd<\/b> kohta/);
r = await anon('/teata', { method: 'POST', form: { b: SLUG, reason: 'other', details: 'Liiga lühike' }, origin: false });
assert.equal(r.status, 403, 'ilma Origin päiseta vorm lükatakse tagasi');
r = await anon('/teata', { method: 'POST', form: { b: SLUG, reason: 'other', details: 'x' } });
assert.equal(r.status, 400);
r = await anon('/teata', { method: 'POST', form: { b: SLUG, reason: 'impersonation', details: `E2E teade ${RUN}: esineb teise bändi nimel.` } });
assert.equal(r.status, 200); assert.match(r.body, /Aitäh!/);
r = await anon('/teata', { method: 'POST', form: { b: SLUG, reason: 'other', details: `Robot ${RUN} spämmib siia.`, website: 'http://spam' } });
assert.match(r.body, /Aitäh!/);
log('teatamine töötab, lühike ja võõra lehe teade lükatakse tagasi, robot ei märka lõksu');

// 4. Platvormi vaade
r = await owner('/admin/platvorm');
assert.equal(r.status, 404, 'tavakasutaja ei näe platvormi vaadet');
await login(admin, 'admin-kord@test.invalid');
r = await admin('/admin');
assert.match(r.body, /href="\/admin\/platvorm"/);
r = await admin('/admin/platvorm');
assert.equal(r.status, 200);
assert.ok(r.body.includes(`E2E teade ${RUN}`), 'teade on platvormi vaates');
assert.ok(!r.body.includes(`Robot ${RUN}`), 'robotilõksu teadet ei salvestatud');
assert.ok(r.body.includes(`/admin/platvorm/b/${SLUG}/peata`));
log('platvormi vaade ainult haldajale, teade nähtav, robotiteadet pole');

// 5. Peatamine
r = await admin(`/admin/platvorm/b/${SLUG}/peata`, { method: 'POST', form: { reason: '' } });
assert.equal(r.location, '/admin/platvorm?ok=pohjus', 'põhjus on kohustuslik');
r = await admin(`/admin/platvorm/b/${SLUG}/peata`, { method: 'POST', form: { reason: `E2E põhjus ${RUN}` } });
assert.equal(r.location, '/admin/platvorm?ok=peatatud');
r = await anon(`/b/${SLUG}`);
assert.equal(r.status, 404, 'peatatud leht pole avalik');
r = await owner(`/admin/b/${SLUG}`);
assert.ok(r.body.includes(`Leht on peatatud: E2E põhjus ${RUN}`), 'omanik näeb põhjust');
r = await owner(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'public' } });
r = await anon(`/b/${SLUG}`);
assert.equal(r.status, 404, 'omanik ei saa peatatud lehte ise avaldada');
r = await owner(`/admin/platvorm/b/${SLUG}/taasta`, { method: 'POST', form: {} });
assert.equal(r.status, 404, 'tavakasutaja ei saa taastada');
log('peatamine: leht kadus, omanik näeb põhjust ega saa ise avaldada');

// 6. Taastamine
r = await admin(`/admin/platvorm/b/${SLUG}/taasta`, { method: 'POST', form: {} });
assert.equal(r.location, '/admin/platvorm?ok=taastatud');
r = await anon(`/b/${SLUG}`);
assert.equal(r.status, 200, 'taastatud leht on jälle avalik (endine olek)');
log('taastamine: leht jälle avalik');

// 7. Uute lehtede piirang ööpäevas (omanikul juba 1)
for (const n of [2, 3]) {
  r = await owner('/admin/uus', { method: 'POST', form: { name: `Kord ${n}`, slug: `${SLUG}-${n}` } });
  assert.equal(r.location, `/admin/b/${SLUG}-${n}?ok=created`);
}
r = await owner('/admin/uus', { method: 'POST', form: { name: 'Kord 4', slug: `${SLUG}-4` } });
assert.equal(r.location, '/admin?viga=paev');
log('neljandat lehte samal päeval ei saa');

console.log(`\nKõik korras. Koristamiseks: DELETE FROM reports WHERE band_slug LIKE 'e2e-kord-%'; DELETE FROM bands WHERE slug LIKE 'e2e-kord-%'; DELETE FROM users WHERE email LIKE '%-kord%@test.invalid';`);
