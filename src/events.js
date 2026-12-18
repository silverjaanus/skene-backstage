// Kontserdid ja reliisid skene.info avalikust feedist.
// NB: www, rap ja klubi events.json on sisult identsed (kontrollitud 22.11.2026), seega loeme ühte.

const CACHE_SECONDS = 3600;
const GIG_TYPES = new Set(['kontsert', 'festival', 'klubi']);

// Nimi võrdlemiseks: väiketähed, ilma sulgudes lisata ("Synghus (EST)" -> "synghus")
export function normName(s) {
  return String(s || '')
    .normalize('NFC')
    .replace(/\s*\([^)]*\)\s*$/, '')
    .trim()
    .toLowerCase();
}

// Tänane kuupäev Eesti ajas kujul AAAA-KK-PP
export function todayTallinn(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Tallinn' }).format(now);
}

async function loadFeed(url) {
  const res = await fetch(url, {
    cf: { cacheTtl: CACHE_SECONDS, cacheEverything: true },
    headers: { 'User-Agent': 'skene-backstage (+https://backstage.skene.info)' },
  });
  if (!res.ok) throw new Error(`feed ${res.status}`);
  const data = await res.json();
  return Array.isArray(data.entries) ? data.entries : [];
}

// Kas tegu on päris kuupäevaga kujul AAAA-KK-PP? ("TBA", "2026-13-01" ja "2026-02-30" ei ole)
export function isIsoDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// Tagastab { gigs, releases, ok }. Viga feedis ei tohi bändi lehte katki teha.
export async function eventsForBand(url, names, now = new Date()) {
  const wanted = new Set(names.map(normName).filter(Boolean));
  let entries;
  try {
    entries = await loadFeed(url);
  } catch (e) {
    console.log('skene.info feed ei vastanud', String(e));
    return { gigs: [], releases: [], ok: false };
  }
  const today = todayTallinn(now);
  const yearAgo = todayTallinn(new Date(now.getTime() - 365 * 864e5));
  // Vigase kuupäevaga kirjed jätame vahele, et üks kirjaviga feedis ei teeks bändi lehte katki
  const mine = entries.filter((e) => e && isIsoDate(e.d) && Array.isArray(e.b) && e.b.some((b) => wanted.has(normName(b))));

  const gigs = mine
    .filter((e) => GIG_TYPES.has(e.t) && e.d >= today)
    .sort((a, b) => a.d.localeCompare(b.d));
  const releases = mine
    .filter((e) => e.t === 'reliis' && e.d >= yearAgo && e.d <= today)
    .sort((a, b) => b.d.localeCompare(a.d));
  return { gigs, releases, ok: true };
}
