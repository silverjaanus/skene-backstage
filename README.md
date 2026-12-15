# Skene Backstage

[skene.info](https://www.skene.info) alamtoode: bänd või artist teeb ilma koodita endale veebilehe ja soovi korral merchipoe.

- `backstage.skene.info` — tutvustus, liitumine, admin-paneel
- `<bänd>.skene.info` — bändi avalik leht
- Majutus: Cloudflare Workers + D1 (andmebaas) + R2 (pildid)

## Kuidas raha liigub

Kood on avalik, et iga bänd saaks ise kontrollida, et Skene Backstage tema raha ei puutu.

- Iga bänd ühendab **oma Stripe'i konto**. Konto ja selle väljamaksed kuuluvad bändile; bänd näeb kõiki makseid oma Stripe'i paneelis.
- Ostja makseleht luuakse **bändi Stripe'i kontol** (Stripe'i *direct charge*): päringul on päis `Stripe-Account: <bändi konto>` ja platvormi tasu (`application_fee_amount`) ei küsita. Vaata `startCheckout` failis [`src/shop.js`](src/shop.js) ja päringuid failis [`src/stripe.js`](src/stripe.js).
- Stripe'i tasud maksab bänd otse Stripe'ile; Skene Backstage ei võta vahendustasu.
- Platvorm hoiab oma andmebaasis ainult tellimuse kirjeldust (toode, kogus, olek) ja laoseisu, mitte kaardiandmeid. Kaardiandmed sisestatakse ainult Stripe'i lehel.

Avalik kood näitab, mida programm teeb. Kõige kindlam tõend on aga bändi enda Stripe'i paneel: iga makse on seal näha ja raha liigub sealt bändi pangakontole.

## Ülesehitus

- `src/index.js` — päringute jaotamine hostinime järgi, Stripe'i teadete vastuvõtt, ajastatud koristus
- `src/admin.js`, `src/views-admin.js` — sisselogimine e-posti lingiga ja admin-paneel
- `src/shop*.js`, `src/views-shop.js`, `src/stripe.js` — pood, laoseis, Stripe Connect
- `migrations/` — andmebaasi skeem
- `test/` — testid (`npm test`) ja läbimängud testaadressil

## Töö

- Testid: `npm test`
- Kohalik server: `npm run dev` (port 8799; `--local-upstream` hoiab aadressi kohalikuna, muidu suunaks päris marsruudid päringu `backstage.skene.info` nime alla)
- Avaldamine: `npm run deploy` (lisab lehe jalusesse versiooni, mis viitab selle repo commit'ile)
- Andmebaasi muudatus: uus fail `migrations/000N_*.sql`, siis `npm run db:migrate:remote`
- Saladused (Stripe'i ja e-posti teenuse võtmed) on ainult Cloudflare'i saladustes, mitte selles repos.
