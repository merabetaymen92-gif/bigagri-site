// Connexion au tableau de bord – étape 2 : GitHub renvoie un code, on l'échange contre un jeton et on le passe à Decap.
export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code'), state = url.searchParams.get('state');
  const cookie = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)decap_state=([^;]+)/);
  let status = 'error', content = { error: 'Connexion refusée.' };
  if (code && state && cookie && cookie[1] === state) {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'User-Agent': 'bigagri-cms' },
      body: JSON.stringify({ client_id: env.GITHUB_CLIENT_ID, client_secret: env.GITHUB_CLIENT_SECRET, code, redirect_uri: `${url.origin}/api/callback` }),
    }).then((x) => x.json()).catch(() => ({}));
    if (r.access_token) { status = 'success'; content = { token: r.access_token, provider: 'github' }; }
    else content = { error: r.error_description || 'Échec de la connexion GitHub.' };
  }
  const msg = JSON.stringify(`authorization:github:${status}:${JSON.stringify(content)}`);
  const html = `<!doctype html><meta charset="utf-8"><title>Connexion…</title><p style="font-family:sans-serif">Connexion en cours…</p><script>
(function () {
  var origin = ${JSON.stringify(url.origin)};
  function receive(e) { if (e.origin !== origin) return; window.removeEventListener('message', receive); window.opener.postMessage(${msg}, origin); setTimeout(function () { window.close(); }, 300); }
  window.addEventListener('message', receive);
  window.opener && window.opener.postMessage('authorizing:github', origin);
})();
</script>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Set-Cookie': 'decap_state=; Path=/api; Max-Age=0; Secure; HttpOnly; SameSite=Lax', 'Cache-Control': 'no-store' } });
}
