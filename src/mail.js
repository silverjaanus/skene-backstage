// Kirjade saatmine Resendi kaudu. Võti on ainult Cloudflare'i saladuses RESEND_API_KEY.
import { esc } from './render.js';

export const FROM = 'Skene Backstage <kiri@backstage.skene.info>';

// Üldine saatmine. to = aadress või aadresside massiiv. replyTo valikuline.
export async function sendMail(env, { to, subject, text, html, replyTo }) {
  if (!env.RESEND_API_KEY) return { ok: false, reason: 'no-key' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: Array.isArray(to) ? to : [to], subject, text, html, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!res.ok) {
      console.log('Resend vastas', res.status, (await res.text()).slice(0, 300));
      return { ok: false, reason: `resend-${res.status}` };
    }
    const j = await res.json().catch(() => ({}));
    return { ok: true, id: typeof j.id === 'string' ? j.id : null }; // id-ga seotakse hilisem põrke teade
  } catch (e) {
    console.log('Resend viga', String(e));
    return { ok: false, reason: 'network' };
  }
}

// Lihtne kirjakujundus: lõigud (tekst) ja valikuline nupp. Kõik väärtused läbivad esc().
export function mailBody({ paragraphs, button }) {
  const text = [...paragraphs, ...(button ? [`${button.label}: ${button.url}`] : []), 'Skene Backstage · skene.info'].join('\n\n');
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1A1A1A;max-width:560px">
${paragraphs.map((p) => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('\n')}
${button ? `<p><a href="${esc(button.url)}" style="display:inline-block;background:#1A1A1A;color:#F3F0E7;padding:12px 18px;text-decoration:none;font-weight:bold">${esc(button.label)}</a></p>` : ''}
<p style="color:#5A564C;font-size:13px">Skene Backstage · <a href="https://www.skene.info/" style="color:#5A564C">skene.info</a></p>
</div>`;
  return { text, html };
}

export async function sendLoginEmail(env, to, link) {
  if (!env.RESEND_API_KEY) return { ok: false, reason: 'no-key' };
  const text = `Tere!

Logi Skene Backstage'isse sisse sellel lingil:
${link}

Link kehtib 15 minutit ja töötab ühe korra. Kui sa sisselogimist ei palunud, võid selle kirja kustutada.

Skene Backstage · skene.info`;
  const html = `<div style="font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1A1A1A;max-width:520px">
<p>Tere!</p>
<p>Logi Skene Backstage'isse sisse:</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#1A1A1A;color:#F3F0E7;padding:12px 18px;text-decoration:none;font-weight:bold">Logi sisse</a></p>
<p style="color:#5A564C;font-size:14px">Link kehtib 15 minutit ja töötab ühe korra. Kui sa sisselogimist ei palunud, võid selle kirja kustutada.</p>
<p style="color:#5A564C;font-size:13px">Skene Backstage · <a href="https://www.skene.info/" style="color:#5A564C">skene.info</a></p>
</div>`;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: FROM, to: [to], subject: 'Sinu sisselogimise link — Skene Backstage', text, html }),
    });
    if (!res.ok) {
      console.log('Resend vastas', res.status, (await res.text()).slice(0, 300));
      return { ok: false, reason: `resend-${res.status}` };
    }
    return { ok: true };
  } catch (e) {
    console.log('Resend viga', String(e));
    return { ok: false, reason: 'network' };
  }
}
