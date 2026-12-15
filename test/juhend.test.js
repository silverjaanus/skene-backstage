// Juhend bändidele ja jaluse lingid.
import test from 'node:test';
import assert from 'node:assert/strict';
import { guidePage } from '../src/guide.js';
import { landingPage } from '../src/render.js';

test('juhend: põhisammud, nuppude nimed ja kontakt', () => {
  const html = guidePage({ CONTACT_EMAIL: 'abi@example.com' }, 'https://backstage.skene.info/');
  for (const s of ['Tee oma bändile leht', 'Saada mulle link', 'Loo leht', 'Avalda', 'Ühenda Stripe', 'Lisa toode', 'Salvesta saatmine', 'Märgi saadetuks']) {
    assert.ok(html.includes(s), `puudub: ${s}`);
  }
  assert.ok(html.includes('mailto:abi@example.com'));
  assert.ok(html.includes('href="https://backstage.skene.info/tingimused"'));
  assert.ok(html.includes('rel="canonical" href="https://backstage.skene.info/juhend"'));
});

test('juhend ilma kontaktita ja jaluses autori link', () => {
  const html = guidePage({}, 'https://backstage.skene.info/');
  assert.ok(!html.includes('mailto:'));
  assert.ok(html.includes('Platvormi tegi <a href="https://silverjaanus.com">silverjaanus.com</a>'));
  assert.ok(html.includes('href="https://backstage.skene.info/juhend">Juhend bändidele</a>'));
});

test('avaleht viitab juhendile', () => {
  const html = landingPage({ bands: [], bandHref: (s) => s, productUrl: 'https://backstage.skene.info/' });
  assert.ok(html.includes('href="/juhend"'));
  assert.ok(!html.includes('Hiljem tuleb ka merchipood'));
});
