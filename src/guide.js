// Juhend bändidele (/juhend). Nuppude ja väljade nimed on samad mis admin-paneelis (views-admin.js, views-shop.js).
import { esc, page, SOURCE_URL } from './render.js';
import { operator } from './legal.js';
import { TOKEN_MINUTES } from './auth.js';
import { CHECKOUT_MINUTES } from './shop.js';

export const GUIDE_UPDATED = '22. detsembril 2026';

const EMTA_ETTEVOTLUSKONTO = 'https://emta.ee/eraklient/maksud-ja-tasumine/maksustatavad-tulud/ettevotluskonto';
const EMTA_INTERNETIMUUK = 'https://emta.ee/eraklient/maksud-ja-tasumine/maksustatavad-tulud/internetimuuk';
const EU_KAUGMUUK = 'https://europa.eu/youreurope/business/selling-in-eu/selling-goods-services/ecommerce-distance-selling/index_et.htm';
const STRIPE_PRICING = 'https://stripe.com/en-ee/pricing';

const ext = (href, text) => `<a href="${href}" rel="noopener" target="_blank">${text}</a>`;

export function guidePage(env, productUrl) {
  const base = String(productUrl || '/').replace(/\/?$/, '/');
  const host = base.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const { email } = operator(env);
  const contact = email
    ? `kirjuta <a href="mailto:${esc(email)}">${esc(email)}</a> või kasuta lehe allosas olevat linki „Teata probleemist“.`
    : 'kasuta lehe allosas olevat linki „Teata probleemist“.';

  const sections = [
    ['Mis see on', `<p>Skene Backstage annab bändile või artistile tasuta kodulehe aadressil <b>nimi.skene.info</b>. Lehel on pildid, lingid muusika kuulamiseks, sotsiaalmeedia ja kontserdid. Soovi korral saad samale lehele teha ka merchipoe.</p>
<p>Poe raha läheb otse müüja Stripe'i kontole. Skene Backstage vahendustasu ei võta ega hoia raha enda käes. Stripe võtab iga makse pealt oma tasu, selle maksab müüja (${ext(STRIPE_PRICING, "Stripe'i hinnad")}).</p>`],

    ['Kuidas kontrollida, et kõik on aus', `<p>Skene Backstage'i ${ext(SOURCE_URL, 'lähtekood on avalik')}. Igaüks saab vaadata, mida programm raha ja andmetega teeb. Lehe allosas on kirjas, milline versioon koodist parajasti töötab.</p>
<p>Oma raha liikumist näed kõige kindlamalt enda Stripe'i kontolt: seal on kirjas iga makse, tagasimakse ja väljamakse.</p>`],

    ['1. Liitu', `<ol>
<li>Ava <a href="${esc(base)}">${esc(host)}</a> ja vajuta <b>Tee oma bändile leht</b>.</li>
<li>Kirjuta oma e-posti aadress ja vajuta <b>Saada mulle link</b>.</li>
<li>Ava kiri ja selles olev link. Avanenud lehel vajuta <b>Logi sisse</b>.</li>
</ol>
<p>Parooli pole vaja. Konto luuakse esimesel sisselogimisel ja järgmisel korral logid sisse samamoodi. Link kehtib ${TOKEN_MINUTES} minutit. Kui kirja ei tule, vaata rämpsposti kausta.</p>
<p>Lehte haldab üks e-posti aadress. Kui tahate lehte hallata mitmekesi, kasutage bändi ühist postkasti.</p>`],

    ['2. Tee leht', `<ol>
<li>Plokis <b>Uus leht</b> kirjuta lahtrisse <b>Bändi või artisti nimi</b> oma bändi nimi.</li>
<li>Lahtrisse <b>Aadress</b> tekib nime põhjal aadress. Seda saad muuta: lubatud on väikesed tähed a–z, numbrid ja sidekriips. Näiteks aadressist <b>synghus</b> saab <b>synghus.skene.info</b>.</li>
<li>Vajuta <b>Loo leht</b>.</li>
</ol>
<p>Uus leht on <b>mustand</b>: seda näed ainult sina.</p>`],

    ['3. Täida leht', `<ul>
<li><b>Põhipilt</b>: suur pilt lehe ülaosas. Kõige paremini sobib lai pilt, näiteks küljesuhtega 3:2.</li>
<li><b>Albumi kaanepilt</b>: ruudukujuline pilt uue albumi või singli juurde.</li>
<li><b>Põhiandmed</b>: nimi, rida nime all (näiteks žanr), linn ja tekst bändi kohta. Uue lõigu alustamiseks jäta vahele tühi rida.</li>
<li><b>Nimi skene.info kalendris</b>: kontserdid jõuavad lehele automaatselt skene.info kalendrist selle nime järgi. Kui kalendris on bänd mitme nime all, eralda nimed komaga.</li>
<li><b>Kuula</b>: lingid muusika kuulamiseks (Spotify, Bandcamp, Apple Music jm). Rea lisamiseks vajuta <b>+ Lisa rida</b>, järjekorda muudad nooltega.</li>
<li><b>Jälgi ja kirjuta</b>: sotsiaalmeedia, koduleht ja e-post.</li>
</ul>
<p>Vajuta <b>Salvesta</b>. Nupp <b>Vaata, milline leht välja näeb</b> näitab lehte nii, nagu külastaja seda näeb. Kui kõik on valmis, vajuta <b>Avalda</b>. Siis on leht kõigile nähtav.</p>`],

    ['4. Enne poe tegemist: kes on müüja', `<p>Müüja on see inimene või ühing, kelle nimel on Stripe'i konto, mitte Skene Backstage. Merchi müük tulu saamiseks on üldjuhul ettevõtlus ja tulult tuleb maksta makse (${ext(EMTA_INTERNETIMUUK, 'Maksu- ja Tolliameti selgitus')}). Levinud võimalused:</p>
<ul>
<li><b>OÜ või MTÜ</b>, kui bändil on see juba olemas. MTÜ tulu peab minema ühingu eesmärkide heaks, seda ei jagata liikmetele.</li>
<li><b>FIE</b> ehk füüsilisest isikust ettevõtja.</li>
<li><b>Ettevõtluskonto</b>: eraisiku lihtsustatud lahendus, kus pank arvestab maksu kontole laekunud summalt. Kulusid maha arvata ei saa. Kontrolli enne, et saad Stripe'i väljamaksed suunata just sellele kontole (${ext(EMTA_ETTEVOTLUSKONTO, 'Maksu- ja Tolliameti info')}).</li>
</ul>
<p>Kui müük kasvab suureks, võib tekkida kohustus registreeruda käibemaksukohustuslaseks. Kui sa ei tea, mis sulle sobib, küsi Maksu- ja Tolliametist või raamatupidajalt.</p>`],

    ['5. Ühenda Stripe', `<ol>
<li>Ava oma lehe juures <b>Pood</b>.</li>
<li>Plokis <b>Maksed</b> vajuta <b>Ühenda Stripe</b>. Avaneb Stripe'i enda leht.</li>
<li>Vasta Stripe'i küsimustele. Konto tüübi vali selle järgi, kelle nimel müüd (eraisik või ühing). Stripe küsib ka isikuandmeid, isikut tõendavat dokumenti ja pangakontot, kuhu raha makstakse.</li>
<li>Pärast seda suunatakse sind tagasi Skene Backstage'i.</li>
</ol>
<p>Kui seadistamine jäi pooleli, vajuta <b>Jätka Stripe'i seadistamist</b>. Pood avaneb, kui Stripe on andmed kinnitanud. See võib võtta mõnest minutist mõne päevani.</p>`],

    ['6. Lisa tooted', `<ol>
<li>Plokis <b>Tooted</b> kirjuta toote nimi lahtrisse <b>Uus toode</b> ja hind lahtrisse <b>Hind (€)</b>. Vajuta <b>Lisa toode</b>.</li>
<li>Toote lehel lisa <b>Pildid</b> ja <b>Kirjeldus</b>.</li>
<li>Plokis <b>Suurused ja kogused</b> lisa suurused nupuga <b>+ Lisa suurus</b>. Kui tootel suurusi pole (näiteks plaat), jäta suuruse nimi tühjaks. Kui jätad koguse tühjaks, on kogus piiramatu (näiteks tellimisel valmistatav toode).</li>
<li>Märgi linnuke <b>Müügil</b> ja vajuta <b>Salvesta</b>.</li>
</ol>
<p>Toode on avalikul lehel näha, kui leht on avaldatud ja Stripe ühendatud. Kui keegi alustab makset, broneeritakse toode tema jaoks ${CHECKOUT_MINUTES} minutiks. Kui makse jääb pooleli, läheb toode automaatselt uuesti müüki.</p>`],

    ['7. Saatmine', `<p>Poe lehel plokis <b>Saatmine</b> kirjuta hind iga saatmisviisi juurde, mida pakud: <b>Omniva pakiautomaat</b>, <b>DPD pakiautomaat</b> ja <b>Smartposti pakiautomaat</b>. 0 tähendab tasuta saatmist, tühi lahter tähendab, et seda saatmisviisi sa ei paku. Kui märgid linnukese <b>Kättesaamine kokkuleppel</b>, saab ostja toote kätte ka sinult otse, näiteks kontserdil. Vajuta <b>Salvesta saatmine</b>.</p>
<p>Ostja valib automaadi enne maksmist. Smartposti puhul kirjutab ostja automaadi nime ise, seega kontrolli enne saatmist, et selline automaat on olemas.</p>
<p>Paki saadad ise: vormista saadetis vedaja iseteeninduses ja vii pakk automaati. Saatmise eest maksad vedajale ise, ostjalt küsitud saatmistasu laekub sulle koos ostusummaga.</p>`],

    ['8. Kui keegi ostab', `<ol>
<li>Raha laekub sinu Stripe'i kontole ja Stripe kannab selle oma graafiku järgi sinu pangakontole. Esimene väljamakse võib võtta kauem.</li>
<li>Sulle tuleb tellimuse kohta e-kiri. Ostja saab kinnituskirja.</li>
<li>Tellimus on näha poe lehel plokis <b>Tellimused</b>: ostja nimi, kontaktandmed ja valitud automaat.</li>
<li>Saada pakk ja vajuta tellimuse juures <b>Märgi saadetuks</b>. Ostja saab selle kohta teate.</li>
</ol>`],

    ['Müüja kohustused', `<p>Paki saatmise, kauba tagasivõtmise, raha tagasimaksmise ja ostjate küsimustele vastamise eest vastutab müüja.</p>
<ul>
<li>Internetiostust võib ostja üldjuhul taganeda 14 päeva jooksul alates kauba kättesaamisest, ilma põhjust ütlemata. Siis tuleb talle raha tagasi maksta koos esialgse saatmiskuluga. Erandid on näiteks ostja soovi järgi valmistatud toode ja avatud pakendiga plaat.</li>
<li>Ostja peab teadma, kuidas müüjaga ühendust võtta. Lisa oma e-post plokki <b>Jälgi ja kirjuta</b>.</li>
<li>Ostja andmeid kasuta ainult tellimuse täitmiseks.</li>
</ul>
<p>Raha saad ostjale tagasi kanda oma Stripe'i konto kaudu. Täpsemalt loe ${ext(EU_KAUGMUUK, 'Your Europe lehelt')} ja meie <a href="${esc(base)}tingimused">kasutustingimustest</a>.</p>`],

    ['Küsimused', `<p>Kui midagi jääb segaseks või ei tööta, ${contact}</p>`],
  ];

  const html = `<main class="wrap"><article class="box legal">
<h1>Juhend bändidele</h1>
<p class="muted">Kuidas teha Skene Backstage'is bändile leht ja pood. Uuendatud ${GUIDE_UPDATED}.</p>
${sections.map(([h, body]) => `<h2>${esc(h)}</h2>${body}`).join('\n')}
<p><a class="cta" href="${esc(base)}login">Tee oma bändile leht</a></p>
</article></main>`;
  return page({
    title: 'Juhend bändidele — Skene Backstage',
    description: "Kuidas teha Skene Backstage'is bändile tasuta koduleht ja merchipood: liitumine, leht, Stripe, tooted ja saatmine.",
    canonical: `${base}juhend`,
    body: { html, productUrl },
  });
}
