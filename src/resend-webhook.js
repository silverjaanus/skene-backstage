// Resendi teated (webhook, Svixi allkiri). Saladus on ainult Cloudflare'i saladuses RESEND_WEBHOOK_SECRET ("whsec_...").
// Allkirjastatud sisu: "<svix-id>.<svix-timestamp>.<keha>", HMAC-SHA256 (võti = saladuse base64 osa), päises "v1,<base64> ...".
const TOLERANCE_S = 300;

function sameString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export async function verifyResendWebhook(payload, headers, secret, nowS = Date.now() / 1000) {
  if (!secret) return null;
  const id = headers.get('svix-id');
  const ts = headers.get('svix-timestamp');
  const sigs = headers.get('svix-signature');
  if (!id || !ts || !sigs || !/^\d{1,12}$/.test(ts)) return null;
  if (Math.abs(nowS - Number(ts)) > TOLERANCE_S) return null;
  let key;
  try {
    const raw = Uint8Array.from(atob(secret.startsWith('whsec_') ? secret.slice(6) : secret), (c) => c.charCodeAt(0));
    key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    console.log('RESEND_WEBHOOK_SECRET on vigane');
    return null;
  }
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${id}.${ts}.${payload}`)));
  const expected = btoa(String.fromCharCode(...mac));
  const ok = sigs.split(' ').some((part) => {
    const [ver, sig] = part.split(',');
    return ver === 'v1' && sameString(sig, expected);
  });
  if (!ok) return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}
