// Pildid R2-s. Brauser vähendab pildi enne üleslaadimist; siin kontrollime tüüpi, suurust ja arvu.
import { randomToken } from './auth.js';

export const MAX_BYTES = 5 * 1024 * 1024; // ühe faili ülempiir
export const MAX_IMAGES_PER_BAND = 10; // kulupiir: R2 tasuta maht on 10 GB
export const KEY_RE = /^b\d+\/[A-Za-z0-9_-]{16}\.(webp|jpg)$/;

// Faili tüüp esimeste baitide järgi (mitte faili nime ega brauseri öeldu järgi)
export function sniff(bytes) {
  const b = new Uint8Array(bytes.slice(0, 12));
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  return null;
}

const MIME = { webp: 'image/webp', jpg: 'image/jpeg' };

async function readImage(file) {
  if (!file || typeof file.arrayBuffer !== 'function') throw new Error('Pilti ei saadetud.');
  if (file.size > MAX_BYTES) throw new Error('Pilt on liiga suur (üle 5 MB).');
  const buf = await file.arrayBuffer();
  const type = sniff(buf);
  if (!type) throw new Error('Toetatud on ainult JPEG- ja WebP-pildid.');
  return { buf, type };
}

async function listKinds(env, bandId, kinds) {
  const q = `SELECT id, r2_key FROM images WHERE band_id = ? AND kind IN (${kinds.map(() => '?').join(',')})`;
  return (await env.DB.prepare(q).bind(bandId, ...kinds).all()).results;
}

async function removeRows(env, results) {
  if (!results.length) return;
  await env.PILDID.delete(results.map((r) => r.r2_key));
  await env.DB.prepare(`DELETE FROM images WHERE id IN (${results.map(() => '?').join(',')})`)
    .bind(...results.map((r) => r.id))
    .run();
}

async function put(env, bandId, kind, img) {
  const key = `b${bandId}/${randomToken(12)}.${img.type}`;
  await env.PILDID.put(key, img.buf, { httpMetadata: { contentType: MIME[img.type], cacheControl: 'public, max-age=31536000, immutable' } });
  await env.DB.prepare('INSERT INTO images (band_id, kind, r2_key, bytes) VALUES (?, ?, ?, ?)').bind(bandId, kind, key, img.buf.byteLength).run();
  return `/pildid/${key}`;
}

// liik = 'photo' (failid suur + vaike) või 'cover' (fail suur)
export async function saveUpload(env, band, form) {
  const liik = form.get('liik');
  if (liik !== 'photo' && liik !== 'cover') throw new Error('Tundmatu pildi liik.');
  const big = await readImage(form.get('suur'));
  const small = liik === 'photo' && form.get('vaike') ? await readImage(form.get('vaike')) : null;

  const kinds = liik === 'photo' ? ['photo', 'photo_small'] : ['cover'];
  const { n } = await env.DB.prepare(
    `SELECT count(*) AS n FROM images WHERE band_id = ? AND kind NOT IN (${kinds.map(() => '?').join(',')})`
  )
    .bind(band.id, ...kinds)
    .first();
  if (n + kinds.length > MAX_IMAGES_PER_BAND) throw new Error('Piltide piir on täis.');

  // Uus pilt üles enne vana kustutamist, et ebaõnnestumisel jääks vana alles
  const old = await listKinds(env, band.id, kinds);
  if (liik === 'photo') {
    const url = await put(env, band.id, 'photo', big);
    const smallUrl = small ? await put(env, band.id, 'photo_small', small) : null;
    await env.DB.prepare("UPDATE bands SET photo_url = ?, photo_small = ?, updated_at = datetime('now') WHERE id = ?").bind(url, smallUrl, band.id).run();
  } else {
    const url = await put(env, band.id, 'cover', big);
    await env.DB.prepare("UPDATE bands SET cover_url = ?, updated_at = datetime('now') WHERE id = ?").bind(url, band.id).run();
  }
  await removeRows(env, old);
}

export async function removeImage(env, band, liik) {
  if (liik === 'photo') {
    await env.DB.prepare("UPDATE bands SET photo_url = NULL, photo_small = NULL, updated_at = datetime('now') WHERE id = ?").bind(band.id).run();
    await removeRows(env, await listKinds(env, band.id, ['photo', 'photo_small']));
  } else if (liik === 'cover') {
    await env.DB.prepare("UPDATE bands SET cover_url = NULL, updated_at = datetime('now') WHERE id = ?").bind(band.id).run();
    await removeRows(env, await listKinds(env, band.id, ['cover']));
  }
}

// --- Toote pildid (kuni 3 toote kohta, kõik bändi pildid kokku ≤ MAX_BAND_TOTAL) ---
export const MAX_BAND_TOTAL = 70;

export async function saveProductImage(env, band, productId, form, maxPerProduct) {
  const img = await readImage(form.get('suur'));
  const counts = await env.DB.prepare(
    'SELECT (SELECT count(*) FROM product_images WHERE product_id = ?1) AS p, (SELECT count(*) FROM product_images WHERE band_id = ?2) + (SELECT count(*) FROM images WHERE band_id = ?2) AS b'
  )
    .bind(productId, band.id)
    .first();
  if (counts.p >= maxPerProduct) throw new Error(`Ühel tootel saab olla kuni ${maxPerProduct} pilti.`);
  if (counts.b >= MAX_BAND_TOTAL) throw new Error('Piltide piir on täis.');
  const key = `b${band.id}/${randomToken(12)}.${img.type}`;
  await env.PILDID.put(key, img.buf, { httpMetadata: { contentType: MIME[img.type], cacheControl: 'public, max-age=31536000, immutable' } });
  await env.DB.prepare('INSERT INTO product_images (product_id, band_id, r2_key, bytes, position) VALUES (?, ?, ?, ?, ?)')
    .bind(productId, band.id, key, img.buf.byteLength, counts.p)
    .run();
}

export async function removeProductImages(env, bandId, { productId, imageId }) {
  const { results } = imageId
    ? await env.DB.prepare('SELECT id, r2_key FROM product_images WHERE id = ? AND product_id = ? AND band_id = ?').bind(imageId, productId, bandId).all()
    : await env.DB.prepare('SELECT id, r2_key FROM product_images WHERE product_id = ? AND band_id = ?').bind(productId, bandId).all();
  if (!results.length) return;
  await env.PILDID.delete(results.map((r) => r.r2_key));
  await env.DB.prepare(`DELETE FROM product_images WHERE id IN (${results.map(() => '?').join(',')})`).bind(...results.map((r) => r.id)).run();
}

// GET /pildid/<võti>
export async function serveImage(env, key) {
  if (!KEY_RE.test(key)) return new Response('Ei leitud', { status: 404 });
  // Peatatud (või kustutatud) bändi pilte ei näita, ka otselingiga. Võti algab kujul b<bändi id>/
  const bandId = Number(key.slice(1, key.indexOf('/')));
  const band = await env.DB.prepare('SELECT status FROM bands WHERE id = ?').bind(bandId).first();
  if (!band || band.status === 'suspended') {
    return new Response('Ei leitud', { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const obj = await env.PILDID.get(key);
  if (!obj) return new Response('Ei leitud', { status: 404 });
  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || MIME[key.split('.').pop()] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=31536000, immutable',
      ETag: obj.httpEtag,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
