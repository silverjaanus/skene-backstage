// Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { formEncode, verifyWebhook, signWebhook } from '../src/stripe.js';
import { parsePrice, formatEur, available } from '../src/shop.js';
import { resolve } from '../src/index.js';

const env = { PRODUCT_HOST: 'backstage.skene.info', BAND_DOMAIN: 'skene.info' };
const r = (u) => resolve(new URL(u), env);

test('Stripe vormi kodeerimine', () => {
  assert.equal(
    decodeURIComponent(formEncode({ mode: 'payment', line_items: [{ quantity: 2, price_data: { currency: 'eur', product_data: { name: 'Särk & müts', images: ['https://x/y.jpg'] } } }], skip: undefined })),
    'mode=payment&line_items[0][quantity]=2&line_items[0][price_data][currency]=eur&line_items[0][price_data][product_data][name]=Särk & müts&line_items[0][price_data][product_data][images][0]=https://x/y.jpg'
  );
  assert.ok(formEncode({ a: 'x&y=z' }).includes('a=x%26y%3Dz'));
});

test('hind ja raha', () => {
  assert.equal(parsePrice('25'), 2500);
  assert.equal(parsePrice('25,5'), 2550);
  assert.equal(parsePrice('25.50 €'), 2550);
  assert.equal(parsePrice('0,49'), null);
  assert.equal(parsePrice('1000,01'), null);
  assert.equal(parsePrice('abc'), null);
  assert.equal(parsePrice('-5'), null);
  assert.equal(formatEur(2550), '25,50 €');
  assert.equal(formatEur(123456), '1 234,56 €');
  assert.equal(available({ stock: null, reserved: 3 }), Infinity);
  assert.equal(available({ stock: 5, reserved: 3 }), 2);
  assert.equal(available({ stock: 2, reserved: 3 }), 0);
});

test('Stripe teate allkiri', async () => {
  const secret = 'whsec_testvõti';
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_1' } } });
  const sig = await signWebhook(body, secret);
  assert.equal((await verifyWebhook(body, sig, secret)).type, 'checkout.session.completed');
  assert.equal(await verifyWebhook(body + ' ', sig, secret), null, 'muudetud sisu');
  assert.equal(await verifyWebhook(body, sig, 'whsec_muu'), null, 'vale võti');
  assert.equal(await verifyWebhook(body, null, secret), null, 'allkiri puudub');
  const old = await signWebhook(body, secret, Math.floor(Date.now() / 1000) - 3600);
  assert.equal(await verifyWebhook(body, old, secret), null, 'liiga vana');
});

test('poe ja teadete marsruudid', () => {
  assert.deepEqual(r('https://synghus.skene.info/pood/12'), { kind: 'shop', slug: 'synghus', sub: '/12', test: false });
  assert.deepEqual(r('https://synghus.skene.info/pood/aitah'), { kind: 'shop', slug: 'synghus', sub: '/aitah', test: false });
  assert.deepEqual(r('https://x.workers.dev/b/synghus/pood/12/osta'), { kind: 'shop', slug: 'synghus', sub: '/12/osta', test: true });
  assert.deepEqual(r('https://backstage.skene.info/stripe/webhook'), { kind: 'webhook', test: false });
  assert.equal(r('https://synghus.skene.info/stripe/webhook').kind, 'notfound');
});
