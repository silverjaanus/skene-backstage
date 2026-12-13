// Päris aadressile minek: pood testvõtmega ainult testaadressil, testsisselogimine ainult kohalikus serveris.
import test from 'node:test';
import assert from 'node:assert/strict';
import { shopOpen, isTestKey } from '../src/stripe.js';
import { isLocalHost } from '../src/admin.js';

test('pood päris aadressil ainult päris Stripe\'i võtmega', () => {
  const testKey = { STRIPE_SECRET_KEY: 'sk_test_x' };
  const liveKey = { STRIPE_SECRET_KEY: 'sk_live_x' };
  assert.equal(isTestKey(testKey), true);
  assert.equal(isTestKey({ STRIPE_SECRET_KEY: 'rk_test_x' }), true);
  assert.equal(isTestKey(liveKey), false);
  assert.equal(shopOpen(testKey, true), true, 'testaadressil testvõtmega lahti');
  assert.equal(shopOpen(testKey, false), false, 'päris aadressil testvõtmega kinni');
  assert.equal(shopOpen(liveKey, false), true);
  assert.equal(shopOpen({}, true), false, 'võtmeta kinni');
});

test('testsisselogimine ainult kohalikus serveris', () => {
  assert.equal(isLocalHost(new URL('http://127.0.0.1:8799/login')), true);
  assert.equal(isLocalHost(new URL('http://localhost:8799/login')), true);
  assert.equal(isLocalHost(new URL('https://bandilehed.silverjaanus-com.workers.dev/login')), false);
  assert.equal(isLocalHost(new URL('https://backstage.skene.info/login')), false);
});
