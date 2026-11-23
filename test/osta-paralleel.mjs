// Kaks samaaegset ostu viimasele esemele: täpselt üks peab jõudma Stripe'i makselehele.
// Käivita: node test/osta-paralleel.mjs <toote avalik aadress>
// nt node test/osta-paralleel.mjs https://bandilehed.silverjaanus-com.workers.dev/b/e2e-poetest/pood/2
const PRODUCT = process.argv[2];
if (!PRODUCT) throw new Error('Anna toote aadress');
const origin = new URL(PRODUCT).origin;

const page = await (await fetch(PRODUCT)).text();
const variant = page.match(/name="variant" value="(\d+)"/)?.[1];
if (!variant) throw new Error('Variant puudub (kas toode on otsas?)');
// Kui bänd pakub saatmist, vali esimene automaat (või "kokkuleppel")
const ship = page.match(/<option value="((?:omniva|dpd):[A-Za-z0-9]+|pickup)"/)?.[1] || '';

const buy = () =>
  fetch(`${PRODUCT}/osta`, {
    method: 'POST',
    redirect: 'manual',
    headers: { Origin: origin, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ variant, qty: '1', ship }),
  }).then((r) => ({ status: r.status, location: r.headers.get('location') || '' }));

const results = await Promise.all([buy(), buy()]);
const toStripe = results.filter((r) => r.location.startsWith('https://checkout.stripe.com/'));
const soldOut = results.filter((r) => r.location.includes('teade=otsas'));
for (const r of results) console.log(r.status, r.location.startsWith('https://checkout.stripe.com/') ? 'Stripe makseleht' : r.location);
console.log(toStripe.length === 1 && soldOut.length === 1 ? 'KORRAS: üks makseleht, teine "otsas"' : 'VIGA: oodati üht makselehte ja üht "otsas"');
if (toStripe[0]) console.log('MAKSELEHT ' + toStripe[0].location);
