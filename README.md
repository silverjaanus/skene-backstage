# Skene Backstage

[skene.info](https://www.skene.info) alamtoode: bänd või artist teeb ilma koodita endale veebilehe ja soovi korral merchipoe.

- [backstage.skene.info](https://backstage.skene.info) — tutvustus, liitumine, admin-paneel
- `<bänd>.skene.info` — bändi avalik leht, näiteks [synghus.skene.info](https://synghus.skene.info)
- [Juhend bändidele](https://backstage.skene.info/juhend) — kuidas leht ja pood teha

Kood on avalik, et igaüks saaks ise kontrollida, mida programm raha ja andmetega teeb.

*In English: free websites and merch shops for Estonian underground bands. The source is public so that anyone can check how money and personal data are handled. Payments go directly to the band's own Stripe account.*

## Kuidas raha liigub

- Iga bänd ühendab **oma Stripe'i konto**. Konto ja selle väljamaksed kuuluvad bändile.
- Ostja makseleht luuakse **bändi Stripe'i kontol** (Stripe'i *direct charge*): päringul on päis `Stripe-Account: <bändi konto>`. Platvormi tasu (`application_fee_amount`) ei küsita. Vaata `startCheckout` failis [`src/shop.js`](src/shop.js) ja päringuid failis [`src/stripe.js`](src/stripe.js).
- Stripe'i tasud maksab bänd otse Stripe'ile. Skene Backstage vahendustasu ei võta.
- Kaardiandmed sisestatakse ainult Stripe'i lehel. Skene Backstage neid ei näe.

Stripe Connect annab platvormile tehnilise võimaluse teha bändi ühendatud kontol päringuid. See kood teeb seal ainult järgmist:

| Päring | Milleks | Fail |
|---|---|---|
| makselehe loomine | ostja saab maksta | `src/shop.js` |
| makselehe seisu lugemine | kas makse õnnestus | `src/shop.js` |
| makselehe sulgemine | ostja katkestas ostu | `src/shop-public.js` |
| konto seisu lugemine | kas müük on lubatud | `src/shop-admin.js` |

Lisaks loob platvorm bändile Stripe'i konto ja seadistuslingi, kui bänd vajutab „Ühenda Stripe“ (`src/shop-admin.js`). Tagasimakseid ega väljamakseid see kood ei tee.

## Milliseid andmeid hoitakse

- **Ostja:** nimi, e-post, telefon, valitud pakiautomaat ja jälgimiskood, et bänd saaks tellimuse täita. Kustutatakse 12 kuud pärast ostu. Toode ja summa jäävad alles.
- **Bändi liige:** e-posti aadress ja viimase sisselogimise aeg. Paroole pole, sisse logitakse e-postile saadetud lingiga. Lingist ja sessioonist hoitakse andmebaasis ainult räsi.
- **IP-aadress:** kuritarvituse piiramiseks, kustutatakse umbes 2 päeva pärast.
- **Teade probleemist:** sisu ja soovi korral e-post, 12 kuud.

Kustutamine on failis [`src/retention.js`](src/retention.js) ja käib automaatselt kord tunnis. Jälgimis- ega reklaamiküpsiseid pole. Täpsemalt: [privaatsus](https://backstage.skene.info/privaatsus).

## Kuidas kontrollida

1. Iga lehe jaluses on töötava versiooni number, mis viitab siinsele commit'ile.
2. Avaldamise skript [`scripts/deploy.mjs`](scripts/deploy.mjs) keeldub, kui kood pole enne GitHubis.
3. Versiooninumbri kirjutab lehele platvorm ise, seega pole see sõltumatu tõend. Raha kohta on kõige kindlam tõend bändi enda Stripe'i konto: seal on näha iga makse, tagasimakse ja väljamakse.

## Ülesehitus

Cloudflare Workers + D1 (andmebaas) + R2 (pildid), ilma raamistiku ja käitusaegsete sõltuvusteta.

- `src/index.js` — päringute jaotamine hostinime järgi, Stripe'i ja Resendi teadete vastuvõtt, ajastatud tööd
- `src/admin.js`, `src/auth.js`, `src/views-admin.js` — sisselogimine ja admin-paneel
- `src/shop*.js`, `src/views-shop.js`, `src/stripe.js` — pood, laoseis, maksed
- `src/orders.js`, `src/mail.js`, `src/shipping.js` — tellimuskirjad ja saatmine
- `src/platform.js`, `src/legal.js`, `src/guide.js` — teated ja lehtede peatamine, tingimused, juhend
- `migrations/` — andmebaasi skeem
- `test/` — testid

## Käivita oma arvutis

Vaja on [Node.js](https://nodejs.org) versiooni 24 või uuemat. Cloudflare'i, Stripe'i ega Resendi kontot pole vaja.

```sh
npm install
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

- Avaleht: <http://127.0.0.1:8799>, näidisbänd: <http://127.0.0.1:8799/b/synghus>
- Sisselogimiseks kirjuta aadress, mille lõpp on `@test.invalid`. Link ilmub siis ekraanile ja kirja ei saadeta. See töötab ainult kohalikus serveris.
- `db:seed:local` kirjutab näidisbändi kohalikus andmebaasis üle.

Soovi korral loo fail `.dev.vars` (Git ei võta seda kaasa):

| Nimi | Milleks |
|---|---|
| `CONTACT_EMAIL`, `OPERATOR_NAME` | kontakt jaluses, tingimustes ja juhendis |
| `PLATFORM_ADMINS` | kes näeb vaadet `/admin/platvorm` (e-postid, komaga eraldatud) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | pood; kasuta ainult Stripe'i testvõtit |
| `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` | kirjade saatmine |

Päris väärtused on ainult Cloudflare'i saladustes, mitte selles repos.

## Testid

```sh
npm test
```

Läbimängud vajavad töötavat kohalikku serverit. `e2e-kord.mjs` vajab ka rida `PLATFORM_ADMINS=admin-kord@test.invalid` failis `.dev.vars`.

```sh
node test/e2e.mjs http://127.0.0.1:8799
node test/e2e-kord.mjs http://127.0.0.1:8799
```

## Avaldamine (platvormi haldajale)

- `npm run deploy` avaldab kohe päris aadressidele.
- Andmebaasi muudatus: uus fail `migrations/000N_*.sql`, siis `npm run db:migrate:remote`.
- Pakiautomaatide nimekirja uuendus: `npm run automaadid`, siis commit ja avaldamine.

## Vead ja tagasiside

Kirjuta [backstage.skene.info](https://backstage.skene.info) jaluses olevale e-posti aadressile või ava siin [issue](https://github.com/silverjaanus/skene-backstage/issues). Turvaauku ära avalikult kirjelda, vaata [SECURITY.md](SECURITY.md).

## Litsents

Copyright © 2026 Silver Jaanus

Kood on avatud lähtekoodiga, litsents [GNU AGPL 3.0](LICENSE) (`AGPL-3.0-only`). Seda võib kasutada, muuta ja jagada. Kes pakub muudetud versiooni teenusena, peab oma muudatuste lähtekoodi teenuse kasutajatele kättesaadavaks tegema.

Litsents ei kehti järgmisele:

- bändide pildid ja tekstid (`public/static/demo/`, bänditutvustus failis `seed/synghus.sql`) kuuluvad bändidele;
- skene.info ja Skene Backstage'i nimi, logo ja ikoonid (`public/static/skene-logo.svg`, `public/static/icons/`);
- font Anton (`public/static/fonts/`) on SIL Open Font License 1.1 all;
- pakiautomaatide andmed (`public/static/automaadid.json`) pärinevad Omnivalt ja DPD-lt.
