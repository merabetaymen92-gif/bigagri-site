// Formulaire de contact : reçoit le message, filtre les robots, envoie un e-mail (Resend) et garde une copie (KV, optionnel).
// Variables Cloudflare Pages (Settings > Variables and Secrets) :
//   RESEND_API_KEY   clé API Resend (secret)                       – obligatoire pour l'e-mail
//   CONTACT_TO       adresse qui reçoit les messages, ex. contact@bigagri-dz.com (plusieurs : séparées par des virgules)
//   CONTACT_FROM     expéditeur vérifié chez Resend, ex. "Site BIGAGRI <site@bigagri-dz.com>"
//   TURNSTILE_SECRET clé secrète Cloudflare Turnstile (optionnel, anti-robot)
// Liaison KV optionnelle : MESSAGES (Settings > Bindings) pour archiver chaque message.
const MAX = { nom: 120, societe: 160, telephone: 40, email: 160, wilaya: 60, objet: 120, produit: 160, message: 5000, langue: 5 };
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export async function onRequestPost({ request, env }) {
  let form;
  try { form = await request.formData(); } catch { return json(400, { ok: false, error: 'bad_request' }); }
  if (form.get('bot-field')) return json(200, { ok: true }); // robot : on fait semblant d'accepter

  const d = {};
  for (const k of Object.keys(MAX)) d[k] = String(form.get(k) || '').trim().slice(0, MAX[k]);
  if (!d.nom || !d.message || !/^[0-9 +().-]{9,}$/.test(d.telephone)) return json(422, { ok: false, error: 'invalid' });
  if (d.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(d.email)) d.email = '';
  if ((d.message.match(/https?:\/\//g) || []).length > 3) return json(200, { ok: true }); // spam à liens

  const ip = request.headers.get('CF-Connecting-IP') || '';
  if (env.TURNSTILE_SECRET) {
    const body = new FormData();
    body.append('secret', env.TURNSTILE_SECRET); body.append('response', String(form.get('cf-turnstile-response') || '')); body.append('remoteip', ip);
    const v = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body }).then((r) => r.json()).catch(() => ({}));
    if (!v.success) return json(403, { ok: false, error: 'captcha' });
  }

  const country = request.cf?.country || '';
  const date = new Date().toISOString();
  if (env.MESSAGES) await env.MESSAGES.put(`msg:${date}:${crypto.randomUUID().slice(0, 8)}`, JSON.stringify({ ...d, country, date }), { expirationTtl: 60 * 60 * 24 * 365 }).catch(() => {});

  if (!env.RESEND_API_KEY || !env.CONTACT_TO) return json(env.MESSAGES ? 200 : 500, { ok: !!env.MESSAGES, error: env.MESSAGES ? undefined : 'not_configured' });
  const rows = [['Nom', d.nom], ['Société', d.societe], ['Téléphone', d.telephone], ['Email', d.email], ['Wilaya', d.wilaya], ['Objet', d.objet], ['Produit', d.produit], ['Langue', d.langue], ['Pays', country]]
    .filter(([, v]) => v).map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#5F687B"><b>${k}</b></td><td>${esc(v)}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;color:#444"><h2 style="color:#5BB947;margin:0 0 12px">Nouveau message – site BIGAGRI</h2><table>${rows}</table><p style="white-space:pre-wrap;border-left:3px solid #5BB947;padding-left:12px">${esc(d.message)}</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.CONTACT_FROM || 'Site BIGAGRI <onboarding@resend.dev>',
      to: env.CONTACT_TO.split(',').map((x) => x.trim()).filter(Boolean),
      reply_to: d.email || undefined,
      subject: `[Site BIGAGRI] ${d.objet || 'Message'} – ${d.nom}`,
      html,
    }),
  }).catch(() => null);
  if (!r || !r.ok) return json(env.MESSAGES ? 200 : 502, { ok: !!env.MESSAGES, error: env.MESSAGES ? undefined : 'send_failed' });
  return json(200, { ok: true });
}
