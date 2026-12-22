// Alamdomeenide reeglid: keelatud nimed ja lühinime tegemine bändi nimest.
// Kasutusel osas A marsruutimisel ja osas B liitumisel.

// Nimed, mida bänd ei saa võtta. Täienda vajadusel (nt uued skene.info žanrisaidid).
export const RESERVED = new Set([
  // skene.info enda saidid ja teenused
  'www', 'rap', 'klubi', 'backstage', 'api', 'admin', 'dash', 'mail', 'smtp', 'imap', 'pop', 'ftp',
  'cdn', 'static', 'feed', 'uudiskiri', 'pildid', 'media', 'img', 'assets', 'app', 'login', 'auth',
  'status', 'help', 'abi', 'tugi', 'info', 'skene', 'docs', 'blog', 'pood', 'shop', 'test', 'dev',
  'staging', 'demo', 'beta', 'm', 'ns1', 'ns2', 'autoconfig', 'autodiscover', 'webmail',
  // praegused ja tulevased žanrisaidid
  'metal', 'punk', 'rock', 'jazz', 'dzhass', 'folk', 'indie', 'pop', 'hiphop', 'elektro', 'techno',
  'house', 'noise', 'ambient', 'hardcore', 'doom', 'blues', 'klassika', 'kantri', 'country',
]);

const MIN = 2;
const MAX = 40;

// Teisendab nime aadressi lühinimeks: Õõv -> oov, Ääremaa -> aaremaa, "Synghus Tallinn" -> synghus-tallinn
export function slugify(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')   // täpid ja muud diakriitikud maha
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, MAX)
    .replace(/-+$/g, '');
}

// Aadressi lahtrisse kirjutatakse sageli terve aadress: "https://Nimi.skene.info/" -> "nimi"
export function slugFromInput(input, domain) {
  let s = String(input || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '');
  if (s.endsWith(`.${domain}`)) s = s.slice(0, -domain.length - 1).replace(/^www\./, '');
  return s;
}

// Kas lühinimi on vormilt lubatud (ei kontrolli, kas see on juba võetud)
export function isValidSlug(slug) {
  return typeof slug === 'string'
    && slug.length >= MIN && slug.length <= MAX
    && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(slug)
    && !slug.includes('--')
    && !RESERVED.has(slug);
}
