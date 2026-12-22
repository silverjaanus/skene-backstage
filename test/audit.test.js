// Auditi (22.12.2026) leitud vigade kordumise vastu. Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { stockUpdate } from '../src/shop-admin.js';
import { startCheckout, MAX_UNPAID_PER_IP_HOUR } from '../src/shop.js';
import { page, setContact } from '../src/render.js';
import worker from '../src/index.js';

test('http suunatakse https-ile', async () => {
  const env = { PRODUCT_HOST: 'backstage.skene.info', BAND_DOMAIN: 'skene.info' };
  const r = await worker.fetch(new Request('http://backstage.skene.info/login?a=1'), env, {});
  assert.equal(r.status, 308);
  assert.equal(r.headers.get('Location'), 'https://backstage.skene.info/login?a=1');
  assert.equal((await worker.fetch(new Request('http://127.0.0.1:8799/robots.txt'), env, {})).status, 200);
});

// Rakendab laoseisu muudatuse päris SQLite'is: before = mida vorm luges, now = seis salvestamise hetkel
function apply({ before, now, reserved = 0, entered }) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE variants (stock INTEGER CHECK (stock IS NULL OR stock >= 0), reserved INTEGER)');
  db.prepare('INSERT INTO variants VALUES (?, ?)').run(now, reserved);
  const u = stockUpdate({ stock: now, reserved }, entered, before === null ? '' : String(before));
  db.prepare(`UPDATE variants SET stock = ${u.sql}`).run(...u.args);
  return { stock: db.prepare('SELECT stock FROM variants').get().stock, blocked: u.blocked };
}

test('laoseisu salvestamine ei kirjuta vahepealset müüki üle', () => {
  assert.deepEqual(apply({ before: 5, now: 4, entered: 5 }), { stock: 4, blocked: false }, 'kogust ei muudetud');
  assert.deepEqual(apply({ before: 5, now: 4, entered: 10 }), { stock: 9, blocked: false }, 'lisati 5');
  assert.deepEqual(apply({ before: 5, now: 5, entered: 2 }), { stock: 2, blocked: false });
  assert.deepEqual(apply({ before: 5, now: 5, reserved: 3, entered: 0 }), { stock: 3, blocked: true }, 'mitte alla broneeringu');
  assert.deepEqual(apply({ before: null, now: null, entered: 7 }), { stock: 7, blocked: false }, 'piiramatust piiratuks');
  assert.deepEqual(apply({ before: 5, now: 5, entered: null }), { stock: null, blocked: false }, 'piiramatuks');
});

test('osta-katkesta tsükkel ei pääse IP-piirangust mööda', async () => {
  const env = { DB: { prepare: () => ({ bind: () => ({ first: async () => ({ n: 0, h: MAX_UNPAID_PER_IP_HOUR }) }) }) } };
  const band = { id: 1, stripe_account_id: 'acct_x', stripe_charges_enabled: 1 };
  const r = await startCheckout(env, { band, product: {}, variant: { id: 1 }, qty: 1, ship: null, origin: 'https://x', shopBase: '', ip: '1.2.3.4' });
  assert.deepEqual(r, { error: 'liiga' });
});

test('jaluses on tagasiside aadress ja lähtekoodi link', () => {
  const body = { html: '', productUrl: 'https://x/' };
  try {
    setContact('abi@example.com');
    assert.ok(page({ title: 't', body }).includes('<a href="mailto:abi@example.com">abi@example.com</a>'));
    setContact('"><script>@x');
    assert.ok(!page({ title: 't', body }).includes('mailto:'));
  } finally {
    setContact('');
  }
  assert.ok(page({ title: 't', body }).includes('href="https://github.com/silverjaanus/skene-backstage"'));
});
