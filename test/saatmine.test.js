// Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShipPrice, bandShipMethods, resolveShipChoice, shipSelectHtml, shipLabel } from '../src/shipping.js';
import { checkoutShipping } from '../src/shop.js';
import { bandOrderMail, buyerOrderMail, shippedMail, orderLinks } from '../src/orders.js';

const lockers = {
  omniva: [['96428', 'Adavere Coop <pakiautomaat>', 'Adavere alevik', 'Tallinna mnt 6']],
  dpd: [['EE90288', 'Automaat Randvere Kool', 'Randvere', 'Kool 4']],
};
const band = { ship_omniva_cents: 350, ship_dpd_cents: null, ship_pickup: 1 };

test('saatehinna lugemine', () => {
  assert.equal(parseShipPrice(''), null);
  assert.equal(parseShipPrice('0'), 0);
  assert.equal(parseShipPrice('3,50'), 350);
  assert.equal(parseShipPrice('3.5 €'), 350);
  assert.equal(parseShipPrice('50'), 5000);
  assert.equal(parseShipPrice('50,01'), undefined);
  assert.equal(parseShipPrice('-1'), undefined);
  assert.equal(parseShipPrice('abc'), undefined);
});

test('bändi saatmisviisid ja ostja valik', () => {
  assert.deepEqual(bandShipMethods(band).map((m) => m.method), ['omniva', 'pickup']);
  assert.deepEqual(resolveShipChoice(band, lockers, 'omniva:96428'), {
    method: 'omniva', cents: 350, pointId: '96428', pointName: 'Adavere Coop <pakiautomaat>, Tallinna mnt 6, Adavere alevik',
  });
  assert.equal(resolveShipChoice(band, lockers, 'dpd:EE90288'), null, 'DPD-d bänd ei paku');
  assert.equal(resolveShipChoice(band, lockers, 'omniva:00000'), null, 'tundmatu automaat');
  assert.equal(resolveShipChoice(band, lockers, ''), null, 'valik puudu');
  assert.equal(resolveShipChoice(band, lockers, 'pickup').method, 'pickup');
  assert.equal(resolveShipChoice({ ship_pickup: 0 }, lockers, '').method, null, 'bänd ei paku saatmist -> ilma');
});

test('tootelehe valik on ohutu HTML', () => {
  const h = shipSelectHtml(band, lockers);
  assert.ok(h.includes('value="omniva:96428"'));
  assert.ok(h.includes('&lt;pakiautomaat&gt;'));
  assert.ok(!h.includes('<pakiautomaat>'));
  assert.ok(!h.includes('EE90288'), 'DPD-d ei näidata');
  assert.ok(h.includes('value="pickup"'));
  assert.equal(shipSelectHtml({ ship_pickup: 0 }, lockers), '');
});

test('makselehe saatmisrida', () => {
  const o = checkoutShipping({ method: 'omniva', cents: 350, pointName: 'X' });
  assert.equal(o.shipping_options[0].shipping_rate_data.fixed_amount.amount, 350);
  assert.equal(o.shipping_options[0].shipping_rate_data.type, 'fixed_amount');
  assert.equal(o.phone_number_collection.enabled, true);
  assert.equal(checkoutShipping({ method: 'pickup', cents: 0 }).phone_number_collection, undefined);
  assert.deepEqual(checkoutShipping({ method: null }), {});
  const long = checkoutShipping({ method: 'dpd', cents: 0, pointName: 'x'.repeat(200) });
  assert.ok(long.shipping_options[0].shipping_rate_data.display_name.length <= 100);
});

test('tellimuskirjad', () => {
  const env = { PRODUCT_HOST: 'backstage.skene.info', BAND_DOMAIN: 'skene.info' };
  const o = {
    band_name: 'Bänd <b>', band_slug: 'band', product_name: 'Särk', variant_label: 'M', qty: 2, unit_cents: 2000, ship_cents: 350,
    ship_method: 'omniva', ship_point_name: 'Adavere, Tallinna mnt 6', buyer_name: 'Mari', buyer_email: 'mari@example.com', buyer_phone: '+3725555', tracking: 'CC123',
  };
  const test1 = orderLinks(env, 'https://x.workers.dev', 'band');
  assert.equal(test1.band, 'https://x.workers.dev/b/band');
  const live = orderLinks(env, 'https://backstage.skene.info', 'band');
  assert.equal(live.band, 'https://band.skene.info/');
  assert.equal(live.admin, 'https://backstage.skene.info/admin/b/band/pood');
  // Päris ost tehakse bändi alamdomeenil: lingid peavad ikka viima haldusesse ja bändi lehele
  const sub = orderLinks(env, 'https://band.skene.info', 'band');
  assert.equal(sub.band, 'https://band.skene.info/');
  assert.equal(sub.admin, 'https://backstage.skene.info/admin/b/band/pood');
  const local = orderLinks(env, 'http://127.0.0.1:8799', 'band');
  assert.equal(local.band, 'http://127.0.0.1:8799/b/band');
  assert.equal(local.admin, 'http://127.0.0.1:8799/admin/b/band/pood');
  // Võõras domeen, mille nimi lõpeb samamoodi, ei ole päris aadress
  assert.equal(orderLinks(env, 'https://evilskene.info', 'band').band, 'https://evilskene.info/b/band');

  const b = bandOrderMail(o, live);
  assert.ok(b.text.includes('Särk (M) × 2. Kokku 43,50 € (sh saatmine 3,50 €).'));
  assert.ok(b.text.includes('+3725555'));
  assert.ok(b.html.includes('Bänd &lt;b&gt;'), 'HTML on ohutu');
  assert.ok(!b.html.includes('<b>'));
  const k = buyerOrderMail(o, live);
  assert.ok(k.text.includes('Omniva pakiautomaat: Adavere, Tallinna mnt 6'));
  assert.ok(shippedMail(o, live).text.includes('CC123'));
  assert.equal(shipLabel({ ship_method: 'pickup' }).startsWith('Kättesaamine'), true);
  // Kokkuleppel kättesaamine: sõna ei kordu ja kiri ei räägi pakist, mis on teel
  assert.ok(k.text.includes('Kättesaamine: Omniva'));
  const pick = { ...o, ship_method: 'pickup', tracking: null };
  for (const m of [bandOrderMail(pick, live), buyerOrderMail(pick, live)]) {
    assert.ok(m.text.includes('Kättesaamine kokkuleppel'));
    assert.ok(!m.text.includes('Kättesaamine: Kättesaamine'));
  }
  assert.ok(shippedMail(pick, live).subject.includes('üle antud'));
  assert.ok(!shippedMail(pick, live).text.includes('teele'));
  assert.ok(shippedMail(o, live).subject.includes('on teel'));
});
