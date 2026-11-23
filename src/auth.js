// Sisselogimise abifunktsioonid: juhuslikud võtmed, räsid, küpsised, sessioon.
const enc = new TextEncoder();

export const SESSION_COOKIE = 'sb_sess';
export const SESSION_DAYS = 30;
export const TOKEN_MINUTES = 15;

function b64url(bytes) {
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// Juhuslik URL-is turvaline tekst (12 baiti -> 16 märki, 32 baiti -> 43 märki)
export function randomToken(bytes = 32) {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return b64url(a);
}

export async function sha256(s) {
  const h = await crypto.subtle.digest('SHA-256', enc.encode(String(s)));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// E-posti kontroll ja ühtlustamine. Vale aadress -> null.
export function normEmail(e) {
  const s = String(e || '').trim().toLowerCase();
  if (s.length > 200) return null;
  return /^[^\s@<>"',;:()[\]\\]+@[^\s@<>"',;:()[\]\\]+\.[a-z]{2,}$/.test(s) ? s : null;
}

export function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}

export function sessionCookie(value, { secure, maxAge }) {
  return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

// Sisseloginud kasutaja või null
export async function currentUser(request, env) {
  const raw = parseCookies(request.headers.get('Cookie'))[SESSION_COOKIE];
  if (!raw || raw.length > 100) return null;
  const hash = await sha256(raw);
  return env.DB.prepare(
    "SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > datetime('now')"
  )
    .bind(hash)
    .first();
}

// Loob sessiooni ja tagastab küpsise väärtuse
export async function createSession(env, userId) {
  const value = randomToken(32);
  await env.DB.prepare(
    `INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`
  )
    .bind(await sha256(value), userId)
    .run();
  return value;
}

export async function destroySession(request, env) {
  const raw = parseCookies(request.headers.get('Cookie'))[SESSION_COOKIE];
  if (raw) await env.DB.prepare('DELETE FROM sessions WHERE id_hash = ?').bind(await sha256(raw)).run();
}

// Vormi saatmine peab tulema samalt lehelt (kaitse võõra lehe poolt saadetud vormide vastu)
export function sameOrigin(request, url) {
  const origin = request.headers.get('Origin');
  if (origin) return origin === url.origin;
  const ref = request.headers.get('Referer');
  return !!ref && (ref === url.origin || ref.startsWith(url.origin + '/'));
}
