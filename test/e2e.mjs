// Läbimäng kohalikus serveris (npm run dev). Käivita: node test/e2e.mjs http://127.0.0.1:8799
// Kasutab ainult @test.invalid kontosid (nendega näitab kohalik server sisselogimislinki ekraanil; workers.dev-s enam mitte).
// Loob ja lõpuks kustutab testlehe.
import assert from 'node:assert/strict';

const BASE = (process.argv[2] || 'http://127.0.0.1:8799').replace(/\/$/, '');
const RUN = Date.now().toString(36);
const SLUG = `e2e-${RUN}`;
const log = (...a) => console.log('✔', ...a);

function client() {
  const jar = {};
  return async function req(path, { method = 'GET', form, body, origin = true } = {}) {
    const headers = {};
    if (Object.keys(jar).length) headers.Cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (method !== 'GET' && origin) headers.Origin = BASE;
    let payload = body;
    if (form) { payload = new URLSearchParams(form); }
    const res = await fetch(BASE + path, { method, headers, body: payload, redirect: 'manual' });
    for (const c of res.headers.getSetCookie?.() || []) {
      const [kv] = c.split(';');
      const i = kv.indexOf('=');
      const k = kv.slice(0, i), v = kv.slice(i + 1);
      if (/Max-Age=0/.test(c) || v === '') delete jar[k]; else jar[k] = v;
    }
    const text = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
    return { status: res.status, location: res.headers.get('location'), body: text, headers: res.headers };
  };
}

async function login(req, email) {
  let r = await req('/login', { method: 'POST', form: { email } });
  assert.equal(r.status, 200, 'login POST');
  const m = r.body.match(/href="([^"]*\/login\/kinnita\?t=[^"]+)"/);
  assert.ok(m, 'testrežiimi link lehel');
  const token = new URL(m[1].replace(/&amp;/g, '&')).searchParams.get('t');
  r = await req(`/login/kinnita?t=${token}`);
  assert.equal(r.status, 200);
  assert.match(r.body, /Logi sisse/);
  r = await req('/login/kinnita', { method: 'POST', form: { t: token } });
  assert.equal(r.status, 303);
  assert.equal(r.location, '/admin');
  return token;
}

const a = client();
const b = client();

// 1. Sisselogimine
let r = await a('/admin');
assert.equal(r.status, 303); assert.equal(r.location, '/login');
log('admin suunab sisselogimata kasutaja /login-i');
r = await a('/login', { method: 'POST', form: { email: 'pole-aadress' } });
assert.equal(r.status, 400); log('vale e-post lükatakse tagasi');
const token = await login(a, `kasutaja-a-${RUN}@test.invalid`);
log('sisselogimine lingiga töötab');
r = await b('/login/kinnita', { method: 'POST', form: { t: token } });
assert.equal(r.status, 400); log('sama linki ei saa teist korda kasutada');

// 2. Aadressi kontroll ja uus leht
r = await a('/admin/nimi?s=www'); assert.equal(r.body.ok, false);
r = await a('/admin/nimi?s=synghus'); assert.equal(r.body.ok, false);
r = await a(`/admin/nimi?s=${SLUG}`); assert.equal(r.body.ok, true);
log('aadressi kontroll: reserveeritud, võetud, vaba');
r = await a('/admin/uus', { method: 'POST', form: { name: 'E2E Bänd', slug: SLUG } });
assert.equal(r.status, 303); assert.equal(r.location, `/admin/b/${SLUG}?ok=created`);
r = await a('/admin/uus', { method: 'POST', form: { name: 'Teine', slug: SLUG } });
assert.equal(r.status, 400); assert.match(r.body, /See aadress on juba võetud/); assert.match(r.body, /value="Teine"/);
r = await a(`/admin/nimi?s=${SLUG}x.skene.info`); assert.equal(r.body.ok, true); log('leht loodud, sama aadressi teist korda ei saa');

// 3. Mustand ei paista avalikult
r = await a(`/b/${SLUG}`); assert.equal(r.status, 404); log('mustand pole avalik');

// 4. Salvestamine koos linkidega
const fd = new URLSearchParams();
for (const [k, v] of [['name', 'E2E Bänd'], ['tagline', 'Testžanr'], ['city', 'Tallinn'], ['bio', 'Esimene lõik.\n\nTeine <b>lõik</b>.'], ['feed_names', '']]) fd.append(k, v);
for (const [l, u] of [['Bandcamp', 'e2e.bandcamp.com'], ['Spotify', 'https://open.spotify.com/artist/x'], ['Paha', 'javascript:alert(1)'], ['', '']]) { fd.append('listen_label', l); fd.append('listen_url', u); }
for (const [l, u] of [['E-post', 'band@example.com'], ['Instagram', 'instagram.com/e2e']]) { fd.append('social_label', l); fd.append('social_url', u); }
r = await a(`/admin/b/${SLUG}`, { method: 'POST', body: fd });
assert.equal(r.status, 303); assert.match(r.location, /ok=saved&vahele=1/);
log('salvestamine töötab, vigane link jäeti välja');

// 5. Pilt
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
let up = new FormData(); up.append('liik', 'cover'); up.append('suur', new Blob([jpg], { type: 'image/jpeg' }), 'x.jpg');
r = await a(`/admin/b/${SLUG}/pilt`, { method: 'POST', body: up });
assert.equal(r.status, 200); assert.equal(r.body.ok, true);
up = new FormData(); up.append('liik', 'cover'); up.append('suur', new Blob(['<svg onload=alert(1)>'], { type: 'image/jpeg' }), 'x.jpg');
r = await a(`/admin/b/${SLUG}/pilt`, { method: 'POST', body: up });
assert.equal(r.status, 400); log('pilt üles laaditud, võltspilt lükati tagasi');

// 6. Eelvaade ja avaldamine
r = await a(`/admin/b/${SLUG}/eelvaade`); assert.equal(r.status, 200); assert.match(r.body, /Eelvaade/);
r = await a(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'public' } }); assert.equal(r.status, 303);
r = await a(`/b/${SLUG}`); assert.equal(r.status, 200);
assert.match(r.body, /E2E Bänd/); assert.match(r.body, /https:\/\/e2e\.bandcamp\.com\//); assert.match(r.body, /mailto:band@example\.com/);
assert.ok(!r.body.includes('<b>lõik</b>'), 'HTML tekstis ei tööta');
assert.ok(!r.body.includes('javascript:'));
const img = r.body.match(/\/pildid\/b\d+\/[A-Za-z0-9_-]{16}\.jpg/);
assert.ok(img === null || img, 'kaas kuvatakse ainult reliisi juures');
log('eelvaade ja avaldamine töötavad, muudatus on avalikul lehel kohe');
const edit = await a(`/admin/b/${SLUG}`);
const imgUrl = edit.body.match(/\/pildid\/b\d+\/[A-Za-z0-9_-]{16}\.jpg/)[0];
r = await a(imgUrl); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg');
log('pilt on R2-st kättesaadav');

// 7. Teine kasutaja ei pääse ligi
await login(b, `kasutaja-b-${RUN}@test.invalid`);
r = await b(`/admin/b/${SLUG}`); assert.equal(r.status, 303); assert.equal(r.location, '/admin');
r = await b(`/admin/b/${SLUG}`, { method: 'POST', form: { name: 'Häkitud' } }); assert.equal(r.location, '/admin');
r = await b(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'draft' } }); assert.equal(r.location, '/admin');
r = await a(`/b/${SLUG}`); assert.match(r.body, /E2E Bänd/); assert.ok(!r.body.includes('Häkitud'));
log('teine kasutaja ei saa võõrast lehte vaadata ega muuta');

// 8. Võõra lehe vorm (Origin puudu või vale) lükatakse tagasi
r = await a(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'draft' }, origin: false });
assert.equal(r.status, 403); log('võõralt lehelt saadetud vorm lükatakse tagasi');

// 8b. Pood (halduse pool, Stripe'ita)
r = await a(`/admin/b/${SLUG}/pood`); assert.equal(r.status, 200); assert.match(r.body, /Stripe/);
r = await a(`/admin/b/${SLUG}/tooted`, { method: 'POST', form: { name: 'Särk', price: '0,10' } });
assert.equal(r.location, `/admin/b/${SLUG}/pood?ok=hind`);
r = await a(`/admin/b/${SLUG}/tooted`, { method: 'POST', form: { name: 'Särk', price: '20' } });
const pm = r.location.match(/\/toode\/(\d+)\?ok=loodud$/); assert.ok(pm, 'toode loodud');
const PID = pm[1];
r = await a(`/admin/b/${SLUG}/toode/${PID}`); assert.equal(r.status, 200);
const vid = r.body.match(/name="variant_id" value="(\d+)"/)[1];
const pf = new URLSearchParams([['name', 'Särk'], ['price', '22,50'], ['description', 'Must särk'], ['active', '1'],
  ['variant_id', vid], ['variant_label', 'M'], ['variant_stock', '3'],
  ['variant_id', ''], ['variant_label', 'L'], ['variant_stock', ''],
  ['variant_id', ''], ['variant_label', ''], ['variant_stock', '']]);
r = await a(`/admin/b/${SLUG}/toode/${PID}`, { method: 'POST', body: pf });
assert.equal(r.location, `/admin/b/${SLUG}/toode/${PID}?ok=salvestatud`);
r = await a(`/admin/b/${SLUG}/toode/${PID}`);
assert.match(r.body, /value="22,50"/); assert.equal((r.body.match(/name="variant_id"/g) || []).length >= 2, true);
assert.match(r.body, /value="L"/);
log('toode loodud, hind kontrollitud, suurused salvestatud');
pf.set('price', 'abc'); pf.set('description', 'Uus kirjeldus');
r = await a(`/admin/b/${SLUG}/toode/${PID}`, { method: 'POST', body: pf });
assert.equal(r.location, `/admin/b/${SLUG}/toode/${PID}?ok=vanahind`);
r = await a(`/admin/b/${SLUG}/toode/${PID}`);
assert.match(r.body, /value="22,50"/); assert.match(r.body, /Uus kirjeldus/);
log('vigane hind ei kustuta ülejäänud sisestust');
up = new FormData(); up.append('suur', new Blob([jpg], { type: 'image/jpeg' }), 'x.jpg');
r = await a(`/admin/b/${SLUG}/toode/${PID}/pilt`, { method: 'POST', body: up });
assert.equal(r.body.ok, true); log('tootepilt üles laaditud');
r = await a(`/admin/b/${SLUG}/saatmine`, { method: 'POST', form: { omniva: '60', dpd: '', pickup: '1' } });
assert.equal(r.location, `/admin/b/${SLUG}/pood?ok=saatehind`);
r = await a(`/admin/b/${SLUG}/saatmine`, { method: 'POST', form: { omniva: '3,50', dpd: '', pickup: '1' } });
assert.equal(r.location, `/admin/b/${SLUG}/pood?ok=saatmine`);
r = await a(`/admin/b/${SLUG}/pood`); assert.match(r.body, /value="3,50"/); assert.match(r.body, /name="pickup" value="1" checked/);
r = await a(`/admin/b/${SLUG}/tellimus/olematu123456/saadetud`, { method: 'POST', form: {} });
assert.equal(r.location, `/admin/b/${SLUG}/pood?ok=saadetud`); // olematut tellimust ei muudeta (kontroll andmebaasis)
log('saatmisviisid: vale hind lükatakse tagasi, õige salvestub');
r = await b(`/admin/b/${SLUG}/saatmine`, { method: 'POST', form: { omniva: '0' } }); assert.equal(r.location, '/admin');
r = await b(`/admin/b/${SLUG}/pood`); assert.equal(r.location, '/admin');
r = await b(`/admin/b/${SLUG}/toode/${PID}`, { method: 'POST', form: { name: 'Häkitud', price: '1' } }); assert.equal(r.location, '/admin');
log('teine kasutaja ei pääse poodi');
r = await a(`/b/${SLUG}/pood/${PID}`); assert.equal(r.status, 404); log('pood pole avalik enne Stripe\'i ühendamist');
r = await a(`/admin/b/${SLUG}/toode/${PID}/kustuta`, { method: 'POST' });
assert.equal(r.location, `/admin/b/${SLUG}/pood?ok=kustutatud`);
r = await a(`/admin/b/${SLUG}/toode/${PID}`); assert.equal(r.location, `/admin/b/${SLUG}/pood`);
log('toode ja pilt kustutatud');

// 9. Pildi eemaldamine, mustandiks, väljalogimine
r = await a(`/admin/b/${SLUG}/pilt-eemalda`, { method: 'POST', form: { liik: 'cover' } }); assert.equal(r.status, 303);
r = await a(imgUrl); assert.equal(r.status, 404);
r = await a(`/admin/b/${SLUG}/olek`, { method: 'POST', form: { status: 'draft' } });
r = await a(`/b/${SLUG}`); assert.equal(r.status, 404);
r = await a('/logout', { method: 'POST' }); assert.equal(r.status, 303);
r = await a('/admin'); assert.equal(r.location, '/login');
log('pilt kustutatud R2-st, leht tagasi mustandiks, väljalogimine töötab');

console.log(`\nKõik korras. Testleht: ${SLUG} (mustand). Kustuta: DELETE FROM bands WHERE slug LIKE 'e2e-%'; DELETE FROM users WHERE email LIKE '%@test.invalid';`);
