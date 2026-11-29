// "/" -> page d'accueil dans la langue du navigateur (ar, en, sinon fr).
export function onRequestGet({ request }) {
  const al = (request.headers.get('Accept-Language') || '').toLowerCase();
  const first = al.split(',').map((x) => x.trim().slice(0, 2)).find((x) => ['fr', 'ar', 'en'].includes(x)) || 'fr';
  return new Response(null, { status: 302, headers: { Location: `/${first}/`, Vary: 'Accept-Language', 'Cache-Control': 'no-store' } });
}
