// Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { slugify, slugFromInput, isValidSlug, RESERVED } from '../src/names.js';
import { resolve } from '../src/index.js';
import { esc, safeUrl, bandPage, longDate } from '../src/render.js';
import { normName, todayTallinn } from '../src/events.js';
import { normalizeLinkUrl } from '../src/admin.js';
import { normEmail, randomToken, sha256 } from '../src/auth.js';
import { sniff, KEY_RE } from '../src/images.js';

const env = { PRODUCT_HOST: 'backstage.skene.info', BAND_DOMAIN: 'skene.info' };
const r = (u) => resolve(new URL(u), env);

test('lühinimi bändi nimest', () => {
  assert.equal(slugify('Õõv'), 'oov');
  assert.equal(slugify('Ääremaa'), 'aaremaa');
  assert.equal(slugify('Synghus Tallinn'), 'synghus-tallinn');
  assert.equal(slugify('  Kantri Guidu Bänd!! '), 'kantri-guidu-band');
  assert.equal(slugify('Šaht & Žürii'), 'saht-zurii');
  assert.ok(slugify('x'.repeat(60)).length <= 40);
});

test('aadressi lahtrisse sobib ka terve aadress', () => {
  for (const v of ['splurgggle', 'splurgggle.skene.info', ' Splurgggle.Skene.info ', 'https://splurgggle.skene.info/', 'http://www.splurgggle.skene.info/pood?x=1']) {
    assert.equal(slugFromInput(v, 'skene.info'), 'splurgggle', v);
  }
  for (const v of ['skene.info', '.skene.info', 'bänd.ee', 'a.b.skene.info', '']) assert.ok(!isValidSlug(slugFromInput(v, 'skene.info')), v);
});

test('lühinime reeglid ja keelatud nimed', () => {
  assert.ok(isValidSlug('synghus'));
  assert.ok(isValidSlug('a1'));
  for (const bad of ['a', '-ab', 'ab-', 'a--b', 'Ab', 'a_b', 'x'.repeat(41)]) assert.ok(!isValidSlug(bad), bad);
  for (const name of ['www', 'rap', 'klubi', 'backstage', 'api', 'admin', 'metal', 'uudiskiri']) {
    assert.ok(RESERVED.has(name), name);
    assert.ok(!isValidSlug(name), name);
  }
});

test('marsruutimine hostinime järgi', () => {
  assert.deepEqual(r('https://backstage.skene.info/'), { kind: 'landing', test: false });
  assert.deepEqual(r('https://backstage.skene.info/admin'), { kind: 'app', test: false });
  assert.deepEqual(r('https://synghus.skene.info/'), { kind: 'band', slug: 'synghus', test: false });
  assert.equal(r('https://synghus.skene.info/midagi').kind, 'notfound');
  assert.equal(r('https://synghus.skene.info/admin').kind, 'notfound'); // admin ainult backstage'is
  assert.equal(r('https://synghus.skene.info/pildid/b1/abc.webp').kind, 'image');
  assert.equal(r('https://a.b.skene.info/').kind, 'notfound');
  assert.deepEqual(r('https://bandilehed.x.workers.dev/'), { kind: 'landing', test: true });
  assert.deepEqual(r('https://bandilehed.x.workers.dev/b/synghus'), { kind: 'band', slug: 'synghus', test: true });
  assert.deepEqual(r('https://bandilehed.x.workers.dev/b/synghus/'), { kind: 'band', slug: 'synghus', test: true });
  assert.equal(r('https://bandilehed.x.workers.dev/b/SYN').kind, 'app');
  assert.equal(r('https://bandilehed.x.workers.dev/login').kind, 'app');
});

test('lingid vormist, e-post ja pildi tüüp', () => {
  assert.equal(normalizeLinkUrl('open.spotify.com/artist/x', 'listen'), 'https://open.spotify.com/artist/x');
  assert.equal(normalizeLinkUrl('band@gmail.com', 'social'), 'mailto:band@gmail.com');
  assert.equal(normalizeLinkUrl('band@gmail.com', 'listen'), null);
  assert.equal(normalizeLinkUrl('javascript:alert(1)', 'listen'), null);
  assert.equal(normalizeLinkUrl('localhost', 'listen'), null);
  assert.equal(normEmail(' Silver@Example.COM '), 'silver@example.com');
  assert.equal(normEmail('pole aadress'), null);
  assert.equal(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).buffer), 'jpg');
  assert.equal(sniff(new TextEncoder().encode('RIFF\0\0\0\0WEBPVP8 ').buffer), 'webp');
  assert.equal(sniff(new TextEncoder().encode('<svg onload=x>').buffer), null);
  assert.ok(KEY_RE.test('b12/AbCdEfGhIjKlMnOp.webp'));
  assert.ok(!KEY_RE.test('b12/../../etc.webp'));
});

test('juhuslik võti ja räsi', async () => {
  assert.match(randomToken(32), /^[A-Za-z0-9_-]{43}$/);
  assert.match(randomToken(12), /^[A-Za-z0-9_-]{16}$/);
  assert.notEqual(randomToken(), randomToken());
  assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

test('ohutu HTML ja lingid', () => {
  assert.equal(esc('<script>"&\''), '&lt;script&gt;&quot;&amp;&#39;');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('mailto:a@b.ee'), null);
  assert.equal(safeUrl('mailto:a@b.ee', { mailto: true }), 'mailto:a@b.ee');
  assert.equal(safeUrl('https://synghus.band/'), 'https://synghus.band/');
  const html = bandPage({
    band: { name: '<b>X</b>', tagline: 't', bio: 'a\n\nb', photo_url: null },
    links: [{ kind: 'listen', label: 'Paha', url: 'javascript:alert(1)' }, { kind: 'listen', label: 'Hea', url: 'https://ok.ee' }],
    events: { ok: true, gigs: [], releases: [] },
    canonical: 'https://x.skene.info/', origin: 'https://x.skene.info', productUrl: 'https://backstage.skene.info/',
  });
  assert.ok(!html.includes('<b>X</b>'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('https://ok.ee'));
});

test('kuupäevad ja nimed', () => {
  assert.equal(longDate('2026-11-04'), '4. november 2026');
  assert.equal(normName('Synghus (EST)'), 'synghus');
  assert.equal(todayTallinn(new Date('2026-11-22T22:30:00Z')), '2026-11-23');
});
