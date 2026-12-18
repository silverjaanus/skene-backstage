// Auditi (18.12.2026) leitud vigade kordumise vastu. Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { eventsForBand, isIsoDate } from '../src/events.js';
import { bandPage } from '../src/render.js';
import { serveImage } from '../src/images.js';

test('kuupäeva kontroll', () => {
  assert.equal(isIsoDate('2026-12-24'), true);
  assert.equal(isIsoDate('2028-02-29'), true);
  for (const bad of ['TBA', '', '2026-13-01', '2026-02-30', '2026-1-5', '2026-12-24T20:00', null, 20261224]) {
    assert.equal(isIsoDate(bad), false, String(bad));
  }
});

test('vigane kirje feedis ei tee bändi lehte katki', async () => {
  const entries = [
    { t: 'kontsert', d: 'TBA', n: 'Kuupäevata', b: ['Synghus'] },
    { t: 'kontsert', d: '2026-13-01', n: 'Vale kuu', b: ['Synghus'] },
    null,
    { t: 'kontsert', d: '2027-01-15', n: 'Päris kontsert', b: ['Synghus (EST)'], v: 'Sveta' },
    { t: 'reliis', d: '2026-11-01', n: 'Plaat', b: ['Synghus'], a: 42 },
    { t: 'reliis', d: '2026-10-01', n: 'Singel', b: ['Synghus'], a: 'singel' },
  ];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ entries }), { headers: { 'Content-Type': 'application/json' } });
  try {
    const events = await eventsForBand('https://example.test/events.json', ['Synghus'], new Date('2026-12-18T12:00:00Z'));
    assert.deepEqual(events.gigs.map((e) => e.n), ['Päris kontsert']);
    assert.deepEqual(events.releases.map((e) => e.n), ['Plaat', 'Singel']);
    const html = bandPage({
      band: { name: 'Synghus', tagline: '', bio: '', photo_url: null },
      links: [],
      events,
      canonical: 'https://synghus.skene.info/', origin: 'https://synghus.skene.info', productUrl: 'https://backstage.skene.info/',
    });
    assert.ok(html.includes('Päris kontsert'));
    assert.ok(html.includes('Singel'));
    assert.ok(!html.includes('Kuupäevata'));
  } finally {
    globalThis.fetch = realFetch;
  }
});

function imageEnv(bands) {
  return {
    DB: {
      prepare: () => ({ bind: (id) => ({ first: async () => bands[id] || null }) }),
    },
    PILDID: {
      get: async () => ({ body: 'pilt', httpMetadata: { contentType: 'image/webp' }, httpEtag: '"e"' }),
    },
  };
}

test('peatatud bändi pilte ei näidata', async () => {
  const env = imageEnv({ 1: { status: 'public' }, 2: { status: 'suspended' }, 3: { status: 'draft' } });
  const key = (id) => `b${id}/abcdefghijklmnop.webp`;
  assert.equal((await serveImage(env, key(1))).status, 200);
  assert.equal((await serveImage(env, key(3))).status, 200, 'mustandi pildid on vaja haldusvaates');
  const sus = await serveImage(env, key(2));
  assert.equal(sus.status, 404);
  assert.equal(sus.headers.get('Cache-Control'), 'no-store');
  assert.equal((await serveImage(env, key(9))).status, 404, 'kustutatud bänd');
  assert.equal((await serveImage(env, 'b1/../x.webp')).status, 404);
});
