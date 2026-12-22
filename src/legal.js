// Kasutustingimused (/tingimused), privaatsusinfo (/privaatsus) ja teatamise vorm (/teata).
// Operaatori nimi ja kontakt tulevad Cloudflare'i saladustest OPERATOR_NAME ja CONTACT_EMAIL (isikuandmeid koodis pole).
import { esc, page } from './render.js';

export const LEGAL_UPDATED = '22. detsember 2026';
export const BUYER_DATA_MONTHS = 12;

export const REPORT_REASONS = {
  illegal: 'Ebaseaduslik või ohtlik sisu',
  fraud: 'Pettus või probleem ostuga',
  copyright: 'Autoriõiguse rikkumine (minu pilt, muusika või tekst)',
  impersonation: 'Esinetakse kellegi teise nimel',
  other: 'Muu',
};

export function operator(env) {
  const name = String(env.OPERATOR_NAME || '').trim();
  const email = String(env.CONTACT_EMAIL || '').trim();
  return { name: name || 'Skene Backstage', email };
}

function contactHtml(env) {
  const { email } = operator(env);
  return email ? `<a href="mailto:${esc(email)}">${esc(email)}</a>` : 'lehe <a href="/teata">teatamise vormi</a> kaudu';
}

function article(title, sections, productUrl) {
  const html = `<main class="wrap"><article class="box legal">
<h1>${esc(title)}</h1>
<p class="muted">Kehtib alates ${LEGAL_UPDATED}.</p>
${sections.map(([h, body]) => `<h2>${esc(h)}</h2>${body}`).join('\n')}
</article></main>`;
  return page({ title: `${title} — Skene Backstage`, body: { html, productUrl } });
}

export function termsPage(env, productUrl) {
  const op = operator(env);
  return article('Kasutustingimused', [
    ['Mis on Skene Backstage', `<p>Skene Backstage on tasuta platvorm, kus bändid ja artistid saavad teha oma kodulehe skene.info alla ja soovi korral müüa oma merchi. Platvormi pakub ${esc(op.name)}. Kontakt: ${contactHtml(env)}.</p>`],
    ['Bändi leht ja sisu', `<p>Lehe sisu eest vastutab bänd, kes lehe tegi. Pane lehele ainult pilte, tekste ja muusikat, mille kasutamiseks sul on õigus.</p>
<p>Keelatud on ebaseaduslik sisu, vihkamise õhutamine, kellegi teise nimel esinemine, petmine ja reklaam, mis pole bändi enda tegevusega seotud.</p>`],
    ['Müük', `<p>Müüja on bänd. Ost sõlmitakse ostja ja bändi vahel ning raha läheb otse bändi Stripe'i kontole. Skene Backstage ei ole müüja ega vahendaja, ei hoia raha ega võta tasu.</p>
<p>Paki saatmise, tagastuste, raha tagastamise ja kaebuste eest vastutab bänd. Bänd peab järgima müügi kohta käivaid seadusi, sealhulgas tarbija õigusi.</p>`],
    ['Lehe peatamine', `<p>Võime lehe või poe peatada või eemaldada, kui see rikub neid tingimusi või seadust, ja ka teate kontrollimise ajaks. Peatamisest anname lehe omanikule teada e-postiga.</p>
<p>Kui märkad probleemi, kasuta lehe allosas linki „Teata probleemist".</p>`],
    ['Vastutus', `<p>Püüame hoida teenuse töökorras, aga ei saa lubada, et see töötab alati katkestusteta. Me ei vastuta bändi ja ostja vaheliste vaidluste eest.</p>`],
    ['Muudatused', `<p>Tingimusi võime muuta. Olulisest muudatusest anname bändidele teada e-postiga.</p>`],
  ], productUrl);
}

export function privacyPage(env, productUrl) {
  const op = operator(env);
  return article('Privaatsus', [
    ['Kes andmeid töötleb', `<p>Skene Backstage'i pakub ${esc(op.name)}. Andmetega seotud küsimustes kirjuta: ${contactHtml(env)}.</p>`],
    ['Milliseid andmeid hoiame', `<ul>
<li><b>Bändi liikmed:</b> e-posti aadress (sisselogimiseks ja teadeteks), viimase sisselogimise aeg ja lehe sisu, mis on niikuinii avalik.</li>
<li><b>Ostjad:</b> nimi, e-post, telefon, valitud pakiautomaat, ostetud toode ja summa. Need andmed saab bänd, et tellimus täita. Kaardiandmeid me ei näe, makse toimub Stripe'is.</li>
<li><b>Probleemist teatajad:</b> teate sisu ja soovi korral e-posti aadress.</li>
<li><b>IP-aadress:</b> spämmi ja kuritarvituse piiramiseks.</li>
</ul>`],
    ['Kui kaua', `<ul>
<li>Ostja nime, e-posti, telefoni, valitud pakiautomaadi ja jälgimiskoodi kustutame tellimuselt ${BUYER_DATA_MONTHS} kuud pärast ostu. Toode ja summa jäävad alles.</li>
<li>IP-aadressi hoiame kuni 2 päeva.</li>
<li>Teateid hoiame ${BUYER_DATA_MONTHS} kuud.</li>
<li>Bändi lehe ja liikmete andmeid hoiame, kuni leht on olemas. Lehe kustutamiseks kirjuta meile.</li>
</ul>`],
    ['Kes veel andmeid näeb', `<ul>
<li><b>Cloudflare:</b> majutus, andmebaas ja pildid.</li>
<li><b>Stripe:</b> maksed bändi kontole. Makse andmeid töötleb Stripe oma privaatsustingimuste järgi.</li>
<li><b>Resend:</b> kirjade saatmine (sisselogimislingid ja tellimuskirjad).</li>
</ul>
<p>Andmeid me ei müü ega kasuta reklaamiks.</p>`],
    ['Küpsised', `<p>Kasutame ainult ühte küpsist: sisselogimise küpsist bändi liikmetele. Jälgimis- ega reklaamiküpsiseid pole.</p>`],
    ['Sinu õigused', `<p>Võid küsida, milliseid andmeid sinu kohta hoiame, ning paluda neid parandada või kustutada. Kui leiad, et rikume andmekaitse reegleid, võid pöörduda <a href="https://www.aki.ee/">Andmekaitse Inspektsiooni</a> poole.</p>`],
  ], productUrl);
}

export function reportPage({ productUrl, band, productId, values = {}, error, done }) {
  let body;
  if (done) {
    body = `<h1>Aitäh!</h1><p>Teade on kohale jõudnud. Vaatame selle üle.</p><p><a class="cta" href="${esc(productUrl)}">Skene Backstage</a></p>`;
  } else {
    body = `<h1>Teata probleemist</h1>
<p>${band ? `Teade lehe <b>${esc(band.name)}</b> kohta.` : 'Teade Skene Backstage\'i lehe kohta.'} Kui küsimus on tellimuse kohta, kirjuta esmalt otse bändile.</p>
${error ? `<p class="note">${esc(error)}</p>` : ''}
<form method="post" action="/teata" class="card">
<input type="hidden" name="b" value="${esc(band?.slug || '')}">
<input type="hidden" name="p" value="${esc(productId || '')}">
<label class="field"><span>Mis on probleem?</span><select name="reason" required><option value="">— vali —</option>${Object.entries(REPORT_REASONS)
      .map(([k, v]) => `<option value="${k}"${values.reason === k ? ' selected' : ''}>${esc(v)}</option>`)
      .join('')}</select></label>
<label class="field"><span>Kirjelda lühidalt</span><textarea name="details" required minlength="10" maxlength="2000">${esc(values.details || '')}</textarea></label>
<label class="field"><span>Sinu e-post (valikuline)</span><input type="email" name="email" value="${esc(values.email || '')}" maxlength="200" autocomplete="email"><small>Kui soovid vastust.</small></label>
<label class="hp" aria-hidden="true">Ära täida seda lahtrit <input type="text" name="website" tabindex="-1" autocomplete="off"></label>
<button>Saada teade</button>
</form>`;
  }
  const html = `<main class="wrap"><div class="box">${body}</div></main>`;
  return page({ title: 'Teata probleemist — Skene Backstage', noindex: true, body: { html, productUrl } });
}
