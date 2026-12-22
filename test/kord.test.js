// Osa E: teated, platvormi haldajad, tingimused, jaluse lingid, andmete hoidmine. Käivita: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReport, isPlatformAdmin, platformAdmins, reportMail, suspendMail, platformPage } from '../src/platform.js';
import { termsPage, privacyPage, reportPage, operator } from '../src/legal.js';
import { page } from '../src/render.js';
import { retentionStatements } from '../src/retention.js';

const form = (o) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

test('teate kontroll', () => {
  const ok = parseReport(form({ reason: 'fraud', details: '  Raha võeti, pakki ei tulnud.  ', email: 'Mari@Example.com', b: 'Synghus', p: '12' }));
  assert.equal(ok.ok, true);
  assert.equal(ok.values.email, 'mari@example.com');
  assert.equal(ok.values.slug, 'synghus');
  assert.equal(ok.values.product, 12);
  assert.equal(ok.values.details, 'Raha võeti, pakki ei tulnud.');
  assert.equal(parseReport(form({ reason: 'x', details: 'piisavalt pikk tekst' })).ok, false, 'tundmatu põhjus');
  assert.equal(parseReport(form({ reason: 'other', details: 'lühike' })).ok, false, 'liiga lühike');
  assert.equal(parseReport(form({ reason: 'other', details: 'piisavalt pikk tekst', email: 'vale' })).ok, false, 'vigane e-post');
  assert.equal(parseReport(form({ reason: 'other', details: 'piisavalt pikk tekst', p: '1; drop' })).values.product, null);
  const bot = parseReport(form({ reason: 'other', details: 'piisavalt pikk tekst', website: 'http://spam' }));
  assert.equal(bot.bot, true);
  assert.equal(parseReport(form({ reason: 'other', details: 'x'.repeat(5000) })).values.details.length, 2000);
});

test('platvormi haldaja ainult PLATFORM_ADMINS järgi', () => {
  const env = { PLATFORM_ADMINS: ' Silver@Example.com , vale, teine@example.com' };
  assert.deepEqual(platformAdmins(env), ['silver@example.com', 'teine@example.com']);
  assert.equal(isPlatformAdmin(env, { email: 'silver@example.com' }), true);
  assert.equal(isPlatformAdmin(env, { email: 'muu@example.com' }), false);
  assert.equal(isPlatformAdmin({}, { email: 'silver@example.com' }), false, 'seadistamata = mitte keegi');
  assert.equal(isPlatformAdmin(env, null), false);
});

test('tingimused ja privaatsus: operaator saladustest, ohutu HTML', () => {
  const env = { OPERATOR_NAME: 'Mari <b>', CONTACT_EMAIL: 'mari@example.com' };
  const t = termsPage(env, 'https://x/');
  assert.ok(t.includes('Mari &lt;b&gt;'));
  assert.ok(t.includes('mailto:mari@example.com'));
  assert.ok(t.includes('Müüja on bänd'));
  const p = privacyPage(env, 'https://x/');
  assert.ok(p.includes('12 kuud pärast ostu'));
  assert.ok(p.includes('Resend'));
  assert.equal(operator({}).name, 'Skene Backstage');
  assert.ok(!termsPage({}, 'https://x/').includes('mailto:'), 'kontaktita ei teki tühja mailto linki');
});

test('teatamise vorm: robotilõks ja valitud põhjus', () => {
  const h = reportPage({ productUrl: 'https://x/', band: { slug: 'b', name: 'Bänd <i>' }, productId: '3', values: { reason: 'copyright' } });
  assert.ok(h.includes('name="website"'));
  assert.ok(h.includes('value="copyright" selected'));
  assert.ok(h.includes('Bänd &lt;i&gt;'));
  assert.ok(h.includes('name="p" value="3"'));
});

test('jaluses on teatamise, tingimuste ja privaatsuse lingid', () => {
  const h = page({ title: 't', body: { html: '', productUrl: 'https://backstage.skene.info/', reportSlug: 'synghus', reportProduct: 4 } });
  assert.ok(h.includes('href="https://backstage.skene.info/teata?b=synghus&amp;p=4"'));
  assert.ok(h.includes('href="https://backstage.skene.info/tingimused"'));
  assert.ok(h.includes('href="https://backstage.skene.info/privaatsus"'));
  assert.ok(page({ title: 't', body: { html: '', productUrl: 'https://x.dev' } }).includes('href="https://x.dev/teata"'));
});

test('kirjad: teade ja peatamine', () => {
  const r = reportMail({ report: { reason: 'fraud', details: 'Kirjeldus', email: '', product: 2 }, band: { name: 'B', slug: 'b' }, links: { platform: 'https://x/admin/platvorm' } });
  assert.ok(r.subject.includes('Pettus'));
  assert.ok(r.text.includes('toode nr 2'));
  const s = suspendMail({ band: { name: 'B' }, reason: 'Võõrad pildid', contact: 'a@b.ee', links: { admin: 'https://x/admin/b/b' } });
  assert.ok(s.text.includes('Põhjus: Võõrad pildid'));
  assert.ok(s.text.includes('vasta sellele kirjale'));
});

test('platvormi vaade: peata/taasta nupud ja ohutu HTML', () => {
  const h = platformPage({
    user: { email: 'a@b.ee' }, productUrl: 'https://x/', bandHref: (s) => `https://x/b/${s}`,
    bands: [
      { slug: 'yks', name: '<script>', status: 'public', created_at: 'x', products: 1, orders: 2, open_reports: 1, owners: 'o@b.ee' },
      { slug: 'kaks', name: 'Kaks', status: 'suspended', created_at: 'x', products: 0, orders: 0, open_reports: 0, owners: '', suspended_reason: 'R', suspended_at: 'y' },
    ],
    reports: [{ id: 7, reason: 'other', band_slug: 'yks', details: 'a\nb', created_at: 'z' }],
  });
  assert.ok(!h.includes('<script>'));
  assert.ok(h.includes('/admin/platvorm/b/yks/peata'));
  assert.ok(h.includes('/admin/platvorm/b/kaks/taasta'));
  assert.ok(h.includes('/admin/platvorm/teade/7/tehtud'));
  assert.ok(h.includes('a<br>b'));
});

test('pooleliolevate ostude piirang IP kohta (enne broneerimist)', async () => {
  const { startCheckout, MAX_PENDING_PER_IP } = await import('../src/shop.js');
  const calls = [];
  const env = { DB: { prepare: (s) => ({ bind: (...a) => ({ first: async () => (calls.push(s), { n: MAX_PENDING_PER_IP }), run: async () => calls.push(s) }) }) } };
  const band = { id: 1, stripe_account_id: 'acct_x', stripe_charges_enabled: 1 };
  const r = await startCheckout(env, { band, product: {}, variant: { id: 1 }, qty: 1, ship: null, origin: 'https://x', shopBase: '', ip: '1.2.3.4' });
  assert.deepEqual(r, { error: 'liiga' });
  assert.equal(calls.length, 1, 'laoseisu ei broneeritud');
  assert.ok(calls[0].includes("status = 'pending'"));
});

test('andmete hoidmise laused', () => {
  const sql = [];
  const env = { DB: { prepare: (s) => { sql.push(s); return { bind: () => ({}) }; } } };
  assert.equal(retentionStatements(env).length, 6);
  assert.ok(sql.some((s) => s.includes('UPDATE orders SET ip = NULL')));
  assert.ok(sql.some((s) => s.includes('buyer_email = NULL')));
  assert.ok(sql.some((s) => s.includes('ship_point_name = NULL')));
  assert.ok(sql.some((s) => s.startsWith('DELETE FROM login_tokens')));
  assert.ok(sql.some((s) => s.startsWith('DELETE FROM reports')));
});
