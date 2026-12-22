// Andmete hoidmise tähtajad (vt /privaatsus). Käib cron'iga; iga lause on üks lihtne UPDATE/DELETE.
import { BUYER_DATA_MONTHS } from './legal.js';

export function retentionStatements(env) {
  const m = `-${BUYER_DATA_MONTHS} months`;
  return [
    // IP-aadressid: kuni 2 päeva
    env.DB.prepare("UPDATE orders SET ip = NULL WHERE ip IS NOT NULL AND created_at < datetime('now', '-2 days')"),
    env.DB.prepare("UPDATE reports SET ip = NULL WHERE ip IS NOT NULL AND created_at < datetime('now', '-2 days')"),
    // Sisselogimislingid (e-post, IP) kuni 2 päeva; aegunud sessioonid kohe
    env.DB.prepare("DELETE FROM login_tokens WHERE created_at < datetime('now', '-2 days')"),
    env.DB.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')"),
    // Ostja kontaktandmed ja sihtkoht (Smartposti puhul ostja vaba tekst): 12 kuud pärast ostu (makseta tellimustel 12 kuud pärast loomist). Toode ja summa jäävad.
    env.DB.prepare(
      `UPDATE orders SET buyer_name = NULL, buyer_email = NULL, buyer_phone = NULL,
         ship_point_id = NULL, ship_point_name = NULL, tracking = NULL
       WHERE (buyer_name IS NOT NULL OR buyer_email IS NOT NULL OR buyer_phone IS NOT NULL
           OR ship_point_id IS NOT NULL OR ship_point_name IS NOT NULL OR tracking IS NOT NULL)
         AND coalesce(paid_at, created_at) < datetime('now', ?)`
    ).bind(m),
    // Teated: 12 kuud
    env.DB.prepare("DELETE FROM reports WHERE created_at < datetime('now', ?)").bind(m),
  ];
}

export async function purgeOld(env) {
  const res = await env.DB.batch(retentionStatements(env));
  return res.reduce((s, r) => s + (r.meta?.changes || 0), 0);
}
