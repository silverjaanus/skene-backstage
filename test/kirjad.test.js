// Smartposti vabatekst, kirjade kordamise ajad, Resendi teate allkiri. Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveShipChoice, shipSelectHtml, shipLabel, cleanFreeText } from '../src/shipping.js';
import { checkoutShipping } from '../src/shop.js';
import { bandOrderMail, buyerProblemMail, isPermanent, dueSql, RETRY_MINUTES, MAX_TRIES, handleResendEvent } from '../src/orders.js';
import { verifyResendWebhook } from '../src/resend-webhook.js';

const lockers = { omniva: [['96428', 'Adavere Coop', 'Adavere alevik', 'Tallinna mnt 6']], dpd: [] };
const band = { ship_omniva_cents: 350, ship_dpd_cents: null, ship_smartpost_cents: 334, ship_pickup: 0 };

test('Smartposti: ostja kirjutab automaadi ise', () => {
  const ok = resolveShipChoice(band, lockers, 'smartpost', '  Tartu   Lõunakeskus\n<b> ');
  assert.deepEqual(ok, { method: 'smartpost', cents: 334, pointId: null, pointName: 'Tartu Lõunakeskus <b>' });
  assert.deepEqual(resolveShipChoice(band, lockers, 'smartpost', ' x '), { error: 'tekst' }, 'liiga lühike');
  assert.deepEqual(resolveShipChoice(band, lockers, 'smartpost', ''), { error: 'tekst' });
  assert.equal(resolveShipChoice({ ...band, ship_smartpost_cents: null }, lockers, 'smartpost', 'Tartu'), null, 'bänd ei paku');
  assert.equal(cleanFreeText('a'.repeat(500)).length, 120);
  assert.equal(shipLabel({ ship_method: 'smartpost', ship_point_name: 'Tartu' }), 'Smartposti pakiautomaat: Tartu');
  const co = checkoutShipping(ok);
  assert.equal(co.shipping_options[0].shipping_rate_data.fixed_amount.amount, 334);
  assert.equal(co.phone_number_collection.enabled, true);
});

test('Smartposti valik ja selgitus tootelehel', () => {
  const h = shipSelectHtml(band, lockers);
  assert.ok(h.includes('<option value="smartpost">Smartposti pakiautomaat — kirjuta automaat ise (3,34'));
  assert.ok(h.includes('name="ship_text"'));
  assert.ok(h.includes('automaatselt ei tõmba'));
  assert.ok(!shipSelectHtml({ ...band, ship_smartpost_cents: null }, lockers).includes('ship_text'), 'ilma Smartpostita lahtrit pole');
});

test('bändi kiri hoiatab ostja kirjutatud automaadi eest', () => {
  const o = { band_name: 'B', product_name: 'Särk', variant_label: '', qty: 1, unit_cents: 2000, ship_cents: 334, ship_method: 'smartpost', ship_point_name: 'Tartu', buyer_email: 'a@b.ee' };
  assert.ok(bandOrderMail(o, { admin: 'https://x/a', band: 'https://x/b' }).text.includes('kirjutas ostja ise'));
  const n = buyerProblemMail({ ...o, buyer_phone: '+3725555' }, { admin: 'https://x/a', band: 'https://x/b' });
  assert.ok(n.subject.startsWith('Ostja ei saanud kirja kätte'));
  assert.ok(n.text.includes('telefonil +3725555'));
});

test('kordamise ajad ja vead', () => {
  assert.deepEqual(RETRY_MINUTES, [0, 15, 60, 240, 720, 1440]);
  assert.equal(MAX_TRIES, 6);
  assert.equal(isPermanent({ ok: false, reason: 'resend-422' }), true);
  assert.equal(isPermanent({ ok: false, reason: 'resend-429' }), false, 'päevapiir täis = ajutine');
  assert.equal(isPermanent({ ok: false, reason: 'resend-500' }), false);
  assert.equal(isPermanent({ ok: false, reason: 'network' }), false);
  assert.ok(dueSql('buyer_mail_at').includes('WHEN 2 THEN 60'));
  assert.throws(() => dueSql('x; DROP TABLE orders'));
});

// Svixi allkiri nagu Resend selle teeb
async function sign(secretB64, id, ts, body) {
  const raw = Uint8Array.from(atob(secretB64), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${body}`)));
  return btoa(String.fromCharCode(...mac));
}

test('Resendi teate allkirja kontroll', async () => {
  const secretB64 = btoa('testsaladus-0123456789abcdef');
  const secret = `whsec_${secretB64}`;
  const body = JSON.stringify({ type: 'email.bounced', data: { email_id: 'e1' } });
  const ts = '1795427000';
  const sig = await sign(secretB64, 'msg_1', ts, body);
  const h = (s, t = ts) => new Headers({ 'svix-id': 'msg_1', 'svix-timestamp': t, 'svix-signature': s });
  assert.equal((await verifyResendWebhook(body, h(`v1,${sig}`), secret, 1795427010)).type, 'email.bounced');
  assert.ok(await verifyResendWebhook(body, h(`v1,vale v1,${sig}`), secret, 1795427010), 'mitu allkirja');
  assert.equal(await verifyResendWebhook(body, h('v1,vale'), secret, 1795427010), null);
  assert.equal(await verifyResendWebhook(body + ' ', h(`v1,${sig}`), secret, 1795427010), null, 'muudetud sisu');
  assert.equal(await verifyResendWebhook(body, h(`v1,${sig}`), secret, 1795428000), null, 'liiga vana');
  assert.equal(await verifyResendWebhook(body, h(`v1,${sig}`), undefined, 1795427010), null, 'saladus puudu');
});

test('Resendi teade: ainult probleemid, tundmatu kiri ei tee midagi', async () => {
  const calls = [];
  const env = { DB: { prepare: (sql) => ({ bind: (...a) => ({ first: async () => (calls.push([sql, a]), null) }) }) } };
  assert.equal(await handleResendEvent(env, { type: 'email.delivered', data: { email_id: 'e1' } }), 'ignored');
  assert.equal(await handleResendEvent(env, { type: 'email.bounced', data: {} }), 'ignored');
  assert.equal(await handleResendEvent(env, { type: 'email.bounced', data: { email_id: 'e1' } }), 'unknown');
  assert.equal(calls.length, 1);
});
