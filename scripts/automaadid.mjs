// Pakiautomaatide nimekiri: laeb Omniva ja DPD avalikud nimekirjad ja kirjutab väikese faili
// public/static/automaadid.json (avaldatakse koos lehega). Käivita: npm run automaadid
// Uuenda vähemalt kord kuus (uued automaadid), siis commit ja npm run deploy.
// Miks mitte Workeris: tasuta plaanis on 10 ms protsessoriaega, 2 MB nimekirjade töötlemine ei mahu sinna.
import { writeFileSync } from 'node:fs';

const OMNIVA = 'https://www.omniva.ee/locations.json';
const DPD = 'https://dpdbaltics.com/PickupParcelShopData.json';

const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
// "RANDVERE" / "KOHTLA-JÄRVE" -> "Randvere" / "Kohtla-Järve"
const title = (s) => clean(s).toLocaleLowerCase('et').replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('et'));
// "Tartu linn" -> "Tartu", "Adavere alevik" jääb
const town = (s) => clean(s).replace(/ linn$/, '');

async function json(url) {
  const r = await fetch(url, { headers: { 'User-Agent': 'skene-backstage (automaatide nimekiri)' } });
  if (!r.ok) throw new Error(`${url} vastas ${r.status}`);
  return r.json();
}

const om = (await json(OMNIVA))
  .filter((x) => x.A0_NAME === 'EE' && x.TYPE === '0' && !/eelistus|picapac/i.test(x.NAME))
  .map((x) => {
    const t = /\svald$/.test(x.A2_NAME) && x.A3_NAME ? x.A3_NAME : x.A2_NAME;
    return [clean(x.ZIP), clean(x.NAME), town(t), clean(`${x.A5_NAME} ${x.A7_NAME}`)];
  });

const dpd = (await json(DPD))
  .filter((x) => x.countryCode === 'EE' && x.parcelShopType === 'PickupStation')
  .map((x) => [clean(x.parcelShopId), clean(x.companyName), title(x.city), clean(`${x.street} ${x.houseNo || ''}`)]);

const byTown = (a, b) => a[2].localeCompare(b[2], 'et') || a[1].localeCompare(b[1], 'et');
om.sort(byTown);
dpd.sort(byTown);

// Kontroll: nimekirjad ei tohi kahtlaselt väikeseks jääda (allika muutus)
if (om.length < 300 || dpd.length < 200) throw new Error(`Liiga vähe automaate (Omniva ${om.length}, DPD ${dpd.length}) — kontrolli allikat`);
for (const [id] of [...om, ...dpd]) if (!/^[A-Za-z0-9]{3,20}$/.test(id)) throw new Error(`Vigane automaadi kood: ${id}`);

const out = { uuendatud: new Date().toISOString().slice(0, 10), omniva: om, dpd };
writeFileSync(new URL('../public/static/automaadid.json', import.meta.url), JSON.stringify(out));
console.log(`Omniva ${om.length}, DPD ${dpd.length} automaati → public/static/automaadid.json`);
