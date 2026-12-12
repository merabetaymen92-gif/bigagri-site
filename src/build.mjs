// BIGAGRI static site generator: zero dependencies, Node 18+.
// Reads /content (edited from the admin at /admin) and writes the site to /dist.
// Usage: node src/build.mjs            (production)
//        node src/build.mjs --preview  (adds the admin demo and a root page for the shared preview)
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS, DEFAULT_LANG, DIR, LOCALE, LANG_NAME, LANG_SHORT, T, WILAYAS } from './i18n.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'dist');
const PREVIEW = process.argv.includes('--preview');
const SITE_URL = (process.env.SITE_URL || 'https://bigagri-dz.com').replace(/\/$/, '');
const TURNSTILE = process.env.TURNSTILE_SITEKEY || ''; // clé publique Cloudflare Turnstile (anti-robot), optionnelle
const FONTS = 'https://fonts.googleapis.com/css2?family=Raleway:wght@400;600;700;800&family=Roboto:wght@400;500;700&family=Ubuntu:wght@400;500;700&family=Cairo:wght@400;600;700&display=swap';

// ---------- helpers ----------
const esc = (s = '') => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const readJSON = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const loc = (obj, lang) => ({ ...(obj[DEFAULT_LANG] || {}), ...stripEmpty(obj[lang] || {}) });
function stripEmpty(o) { const r = {}; for (const [k, v] of Object.entries(o)) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) r[k] = v; return r; }
function readFolder(dir) {
  const d = path.join(ROOT, 'content', dir);
  return fs.readdirSync(d).filter((f) => f.endsWith('.json')).map((f) => ({ slug: f.replace(/\.json$/, ''), raw: readJSON(path.join(d, f)) }));
}
function inline(s) {
  return esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+|\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
}
function md(src = '') {
  return String(src).replace(/\r/g, '').split(/\n{2,}/).map((block) => {
    const lines = block.split('\n');
    const out = [];
    let list = [];
    const flush = () => { if (list.length) { out.push('<ul>' + list.map((l) => `<li>${inline(l)}</li>`).join('') + '</ul>'); list = []; } };
    let para = [];
    const flushP = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = []; } };
    for (const l of lines) {
      if (/^###\s/.test(l)) { flush(); flushP(); out.push(`<h3>${inline(l.slice(4))}</h3>`); }
      else if (/^##\s/.test(l)) { flush(); flushP(); out.push(`<h2>${inline(l.slice(3))}</h2>`); }
      else if (/^[-*]\s/.test(l)) { flushP(); list.push(l.slice(2)); }
      else if (l.trim()) { flush(); para.push(l); }
    }
    flush(); flushP();
    return out.join('');
  }).join('\n');
}
// Cloudflare Pages serves /fr/about for about.html: in production, links drop ".html" (no extra redirect per click).
const SITE_RE = SITE_URL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function cleanUrls(s) {
  if (PREVIEW) return s;
  const strip = (u) => (u === 'index' || u.endsWith('/index') ? u.slice(0, -5) || './' : u);
  s = s.replace(new RegExp('(' + SITE_RE + '/[^"\'<\\s]*?)\\.html(?=[#?"\'<\\s])', 'g'), (m, u) => strip(u));
  return s.replace(/(href=")([^"#?]*?)\.html(?=[#?"])/g, (m, a, u) => (/^[a-z]+:/i.test(u) ? m : a + strip(u)));
}
function write(rel, html) { const p = path.join(OUT, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, /\.(html|xml)$/.test(rel) && !rel.startsWith('admin/') ? cleanUrls(html) : html); }
function copyDir(src, dst) {
  if (!fs.existsSync(src)) return;
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); copyDir(s, d); } else fs.copyFileSync(s, d);
  }
}
const fmtDate = (d, lang) => new Date(d + 'T12:00:00Z').toLocaleDateString({ fr: 'fr-FR', ar: 'ar-DZ', en: 'en-GB' }[lang], { day: 'numeric', month: 'long', year: 'numeric' });

// ---------- content ----------
const settingsRaw = readJSON(path.join(ROOT, 'content/settings/site.json'));
const pagesRaw = { home: readJSON(path.join(ROOT, 'content/pages/home.json')), about: readJSON(path.join(ROOT, 'content/pages/about.json')), legal: readJSON(path.join(ROOT, 'content/pages/legal.json')) };
const categoriesRaw = readFolder('categories');
const productsRaw = readFolder('products');
const newsRaw = readFolder('news');
const catalogsRaw = readFolder('catalogs');
const cropsRaw = readFolder('crops');
const manufacturersRaw = readFolder('manufacturers');

// ---------- routes ----------
const ROUTES = { home: 'index.html', about: 'about.html', products: 'products.html', crops: 'crops.html', catalogs: 'catalogs.html', news: 'news.html', contact: 'contact.html', legal: 'legal.html' };
const route = (lang, key, slug) => key === 'category' ? `${lang}/categories/${slug}.html` : key === 'crop' ? `${lang}/crops/${slug}.html` : key === 'product' ? `${lang}/products/${slug}.html` : key === 'article' ? `${lang}/news/${slug}.html` : `${lang}/${ROUTES[key]}`;

// Version des fichiers CSS/JS : le navigateur recharge automatiquement après chaque modification (cache 7 jours).
const AV = (f) => { try { return f + '?v=' + crypto.createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'static', f))).digest('hex').slice(0, 8); } catch { return f; } };

// ---------- icons ----------
const I = {
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  leaf: '<path d="M5 19c0-8 5-14 15-15-1 10-7 15-15 15z"/><path d="M5 19l7-7"/>',
  atom: '<circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="9" ry="4"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="9" ry="4" transform="rotate(120 12 12)"/>',
  flask: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>',
  soil: '<path d="M3 15h18M3 19h18"/><path d="M12 15V8"/><path d="M12 10c-3 0-5-2-5-5 3 0 5 2 5 5zM12 9c0-3 2-5 5-5 0 3-2 5-5 5z"/>',
  phone: '<path d="M5 3h4l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 5a2 2 0 0 1 2-2z"/>',
  wa: '<path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8a4 4 0 0 1-1.8-1.8l.8-1-1-2z"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  pin: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  dl: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  doc: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
  fb: '<path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H8v4h2v7h4v-7h3l1-4h-4V8z"/>',
  ig: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="12" cy="12" r="3.5"/><circle cx="17" cy="7" r=".8"/>',
  in: '<path d="M5 9v10M5 5v.01M10 19v-6a3 3 0 0 1 6 0v6M10 9v10"/>',
  seed: '<path d="M12 21v-8"/><path d="M12 13c0-4 3-7 8-7 0 4-3 7-8 7zM12 15c0-3-2.5-5.5-7-5.5 0 3 2.5 5.5 7 5.5z"/><path d="M8 21h8"/>',
  shield: '<path d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
  pipe: '<circle cx="9" cy="10" r="6"/><circle cx="9" cy="10" r="2"/><path d="M15 10h6M18 14v.01M18 18v.01M21 16v.01"/>',
};
const icon = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n] || ''}</svg>`;

// ---------- layout ----------
function logo(base = '') {
  return `<img class="logo-img logo-color" src="${base}assets/logo-bigagri.webp" alt="BIGAGRI" width="506" height="190" style="height:46px;width:auto"><img class="logo-img logo-white" src="${base}assets/logo-bigagri-white.png" alt="" aria-hidden="true" width="506" height="190" style="display:none;height:46px;width:auto">`;
}


const BRAND = { fr: 'BIGAGRI Algérie', ar: 'BIGAGRI الجزائر', en: 'BIGAGRI Algeria' };
// Description courte pour Google (≈155 caractères, coupée sur un mot).
const clip = (x, n = 155) => { x = String(x || '').replace(/\s+/g, ' ').trim(); if (x.length <= n) return x; const c = x.slice(0, n); return c.slice(0, c.lastIndexOf(' ') > 80 ? c.lastIndexOf(' ') : n).replace(/[\s,;:.–-]+$/, '') + '…'; };
const abs = (p) => `${SITE_URL}/${p}`;
const absImg = (p) => (/^https?:/i.test(p) ? p : SITE_URL + p);
const ORG_ID = `${SITE_URL}/#organization`;
function layout({ lang, pagePath, key, title, description, body, alt, ogImage, jsonld, crumbs, seoTitle, ogType = 'website', robots }) {
  const t = T[lang];
  const s = loc(settingsRaw, lang);
  const depth = pagePath.split('/').length - 1;
  const up = '../'.repeat(depth);
  const L = (p) => up + p;
  const navKeys = ['home', 'about', 'products', 'crops', 'catalogs', 'news', 'contact'];
  const nav = navKeys.map((k) => `<a href="${L(route(lang, k))}"${k === key ? ' aria-current="page"' : ''}>${t.nav[k]}</a>`).join('');
  const altLinks = LANGS.map((l) => `<a href="${L(alt[l])}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${LANG_SHORT[l]}</a>`).join('');
  const hreflang = LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${SITE_URL}/${alt[l]}">`).join('\n') + `\n<link rel="alternate" hreflang="x-default" href="${SITE_URL}/${alt[DEFAULT_LANG]}">`;
  const wa = `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(t.waHello)}`;
  const social = [['facebook', 'fb'], ['instagram', 'ig'], ['linkedin', 'in']].filter(([k]) => s[k]).map(([k, ic]) => `<a href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${k}">${icon(ic)}</a>`).join('');
  const fullTitle = key === 'home' ? t.homeTitle : (seoTitle || `${title} | ${BRAND[lang]}`);
  description = clip(description);
  const img = ogImage && !/\.svg$/i.test(ogImage) ? ogImage : '/assets/og.png';
  // Fil d'Ariane (données structurées) : Accueil > … > page courante
  const trail = key === 'home' || key === '404' ? [] : [[t.nav.home, route(lang, 'home')], ...(crumbs || [[title, pagePath]])];
  const graph = [...(Array.isArray(jsonld) ? jsonld : jsonld ? [jsonld] : [])].map(({ '@context': _, ...x }) => x);
  if (trail.length) graph.push({ '@type': 'BreadcrumbList', itemListElement: trail.map(([name, p], i) => ({ '@type': 'ListItem', position: i + 1, name, item: abs(p) })) });
  const ld = graph.length ? JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c') : '';
  return `<!doctype html>
<html lang="${lang}" dir="${DIR[lang]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(fullTitle)}</title>
<meta name="description" content="${esc(description)}">
${robots ? `<meta name="robots" content="${robots}">\n` : ''}<link rel="canonical" href="${SITE_URL}/${pagePath}">
${hreflang}
<meta property="og:type" content="${ogType}">
<meta property="og:site_name" content="BIGAGRI">
<meta property="og:locale" content="${LOCALE[lang]}">
${LANGS.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${LOCALE[l]}">`).join('\n')}
<meta property="og:title" content="${esc(fullTitle)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE_URL}/${pagePath}">
<meta property="og:image" content="${absImg(img)}">
${img === '/assets/og.png' ? '<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n' : ''}<meta property="og:image:alt" content="${esc(title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(fullTitle)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${absImg(img)}">
<meta name="theme-color" content="#5BB947">
<link rel="icon" href="${L('assets/favicon.png')}" type="image/png" sizes="48x48"><link rel="apple-touch-icon" href="${L('assets/apple-touch-icon.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS}">
<link rel="stylesheet" href="${L(AV('assets/site.css'))}">
<link rel="stylesheet" href="${L(AV('assets/motion.css'))}">
<link rel="stylesheet" href="${L(AV('assets/theme.css'))}">
${key === 'home' ? `<link rel="stylesheet" href="${L(AV('assets/living.css'))}">\n` : ''}<script>document.documentElement.classList.add('js')</script>
${ld ? `<script type="application/ld+json">${ld}</script>` : ''}
</head>
<body data-page="${key}">
<div class="progress" aria-hidden="true"></div>
<a class="skip" href="#main">${t.skip}</a>
<header class="site-header">
  <div class="wrap header-in">
    <a class="logo" href="${L(route(lang, 'home'))}" aria-label="BIGAGRI – ${t.nav.home}">${logo(L(''))}</a>
    <nav class="main-nav" id="main-nav" aria-label="${t.menu}">${nav}</nav>
    <div class="header-tools">
      <div class="lang-switch" aria-label="Langue / اللغة / Language">${altLinks}</div>
      <a class="btn btn-sun btn-sm header-cta" href="tel:${esc(s.phone)}">${icon('phone')}<span>${t.call}</span></a>
      <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="main-nav" data-open="${t.menu}" data-close="${t.close}">${icon('menu')}<span class="sr">${t.menu}</span></button>
    </div>
  </div>
</header>
<main id="main">
${body}
</main>
<footer class="site-footer${s.footer_image ? ` foot-photo" style="--bg:url('${esc(s.footer_image)}')` : ''}">
  <div class="wrap footer-grid">
    <div class="footer-brand">
      <a class="logo logo-light" href="${L(route(lang, 'home'))}">${logo(L(''))}</a>
      <p>${esc(s.footer_text)}</p>
      ${social ? `<div class="social" aria-label="${t.follow}">${social}</div>` : ''}
    </div>
    <div>
      <h2 class="foot-h">${t.nav.products}</h2>
      <ul class="foot-list">${categoriesSorted(lang).map((c) => `<li><a href="${L(route(lang, 'category', c.slug))}">${esc(c.title)}</a></li>`).join('')}</ul>
    </div>
    <div>
      <h2 class="foot-h">BIGAGRI</h2>
      <ul class="foot-list">${['about', 'catalogs', 'news', 'contact', 'legal'].map((k) => `<li><a href="${L(route(lang, k))}">${k === 'legal' ? t.legal : t.nav[k]}</a></li>`).join('')}</ul>
    </div>
    <div>
      <h2 class="foot-h">${t.nav.contact}</h2>
      <ul class="foot-list foot-contact">
        <li>${icon('phone')}<a href="tel:${esc(s.phone)}" dir="ltr">${esc(s.phone_display)}</a></li>
        <li>${icon('mail')}<a href="mailto:${esc(s.email)}">${esc(s.email)}</a></li>
        <li>${icon('pin')}<span>${esc(s.address)}</span></li>
        ${s.depot_address ? `<li>${icon('pin')}<span>${esc(s.depot_address)}</span></li>` : ''}
        <li>${icon('clock')}<span>${esc(s.hours)}</span></li>
      </ul>
    </div>
  </div>
  <div class="wrap footer-bottom"><span>© ${new Date().getFullYear()} BIGAGRI. ${t.rights}</span><a href="${L(route(lang, 'legal'))}">${t.legal}</a></div>
</footer>
<a class="wa-float" href="${wa}" target="_blank" rel="noopener" aria-label="${t.whatsapp}">${icon('wa')}<span>${t.whatsapp}</span></a>
${key === 'contact' && TURNSTILE ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>\n' : ''}<script src="${L(AV('assets/site.js'))}" defer></script>
<script src="${L(AV('assets/motion.js'))}" defer></script>
${key === 'home' ? `<script src="${L(AV('assets/living.js'))}" defer></script>\n` : ''}</body>
</html>`;
}

// ---------- data accessors ----------
function categoriesSorted(lang) { return categoriesRaw.map((c) => ({ slug: c.slug, ...loc(c.raw, lang) })).sort((a, b) => (a.order || 99) - (b.order || 99)); }
function cropsSorted(lang) { return cropsRaw.map((c) => ({ slug: c.slug, ...loc(c.raw, lang) })).sort((a, b) => (a.order || 99) - (b.order || 99)); }
function manufacturer(lang, slug) { const m = manufacturersRaw.find((x) => x.slug === slug); return m ? loc(m.raw, lang) : null; }
function productsSorted(lang) { return productsRaw.map((p) => ({ slug: p.slug, ...loc(p.raw, lang) })).filter((p) => p.visible !== false).sort((a, b) => (a.order || 99) - (b.order || 99) || a.title.localeCompare(b.title)); }
function newsSorted(lang) { return newsRaw.map((n) => ({ slug: n.slug, ...loc(n.raw, lang) })).sort((a, b) => String(b.date).localeCompare(String(a.date))); }
function catalogsSorted(lang) { return catalogsRaw.map((c) => ({ slug: c.slug, ...loc(c.raw, lang) })).sort((a, b) => (a.order || 99) - (b.order || 99)); }
// images : ?v=<empreinte> pour que le navigateur affiche tout de suite une photo remplacée
const asset = (up, p) => { if (!p) return ''; if (/^https?:/i.test(p)) return String(p); const r = String(p).replace(/^\//, ''); return up + (/\.(webp|png|jpe?g|svg|gif|avif)$/i.test(r) ? AV(r) : r); };
// Fond du hero : vidéo en boucle (si fournie) sinon photo. Sur mobile / économie de données, la vidéo n'est pas chargée (seule l'image s'affiche).
function heroMedia(h, up) {
  const src = (u) => (/^https?:\/\//.test(u || '') ? u : asset(up, u));
  const img = h.hero_image ? src(h.hero_image) : '';
  if (h.hero_video) return `<video class="hero-media" autoplay muted loop playsinline preload="metadata"${img ? ` poster="${esc(img)}"` : ''} aria-hidden="true"><source src="${esc(src(h.hero_video))}" type="video/mp4"></video>
  <script>(function(v){v=document.currentScript.previousElementSibling;if(matchMedia('(max-width:700px)').matches||(navigator.connection&&navigator.connection.saveData)||matchMedia('(prefers-reduced-motion:reduce)').matches){v.removeAttribute('autoplay');v.innerHTML='';v.load();}})();</script>`;
  return img ? `<img class="hero-media" src="${esc(img)}" alt="" fetchpriority="high" decoding="async" aria-hidden="true">` : '';
}
// Disponibilité affichée seulement si « Afficher la disponibilité » est coché dans Coordonnées & réglages.
const SHOW_STATUS = settingsRaw.show_status === true;
const statusPill = (st, lang) => !SHOW_STATUS ? '' : `<span class="pill pill-${esc(st)}"><i></i>${esc(T[lang].status[st] || st)}</span>`;

function productCard(p, lang, up, catMap, i = 0) {
  const cat = catMap[p.category];
  return `<article class="p-card" data-reveal style="--d:${(i % 4) * 0.08}s" data-cat="${esc(p.category)}" data-status="${esc(p.status)}" data-crops="${esc((p.crops_list || []).join(' '))}" data-search="${esc((p.title + ' ' + (p.summary || '') + ' ' + (p.crops || '') + ' ' + (cat ? cat.title : '')).toLowerCase())}">
  ${p.new ? `<span class="badge-new">${T[lang].newBadge}</span>` : ''}<a class="p-media" href="${up}${route(lang, 'product', p.slug)}" tabindex="-1" aria-hidden="true"><img src="${asset(up, p.image)}" alt="${esc(p.title)}" loading="lazy" width="400" height="400"></a>
  <div class="p-body">
    <p class="eyebrow">${esc(cat ? cat.title : '')}</p>
    <h3 class="p-title"><a href="${up}${route(lang, 'product', p.slug)}">${esc(p.title)}</a></h3>
    <p class="p-sum">${esc(p.summary)}</p>
    <div class="p-foot">${statusPill(p.status, lang)}${p.npk ? `<span class="npk" dir="ltr" title="N-P-K">${esc(p.npk)}</span>` : ''}</div>
  </div>
</article>`;
}

const altFor = (key, slug) => Object.fromEntries(LANGS.map((l) => [l, route(l, key, slug)]));
const pageHead = (title, intro, crumbs = '', bg = '') => `<section class="page-head${bg ? ` ph-photo" style="--bg:url('${esc(bg)}')` : ''}"><span class="ph-glow" aria-hidden="true"></span><div class="wrap">${crumbs}<h1 class="ph-title">${esc(title)}</h1>${intro ? `<p class="lead">${esc(intro)}</p>` : ''}</div></section>`;

// ---------- pages ----------
// "De la graine à la récolte" : un plant de tomate pousse au défilement (static/assets/living.js), un produit réel par stade.
const GROW = {
  fr: { eyebrow: 'Programme BIGAGRI', title: 'De la graine à la récolte', lead: 'Faites défiler : à chaque stade de la culture, le bon produit.', steps: [['Semer', 'Des hybrides F1 vigoureux, adaptés au climat algérien.'], ['Enraciner', 'Un biostimulant pour un enracinement rapide et une bonne reprise.'], ['Croître', 'Une nutrition NPK équilibrée en fertigation.'], ['Fleurir', 'Plus de fleurs, une meilleure nouaison.'], ['Récolter', 'Couleur, fermeté et calibre à la maturation.']] },
  ar: { eyebrow: 'برنامج BIGAGRI', title: 'من البذرة إلى الحصاد', lead: 'مرّر للأسفل: لكل مرحلة من مراحل المحصول، المنتوج المناسب.', steps: [['الزرع', 'هجن F1 قوية ومتأقلمة مع مناخ الجزائر.'], ['التجذير', 'منشط حيوي لتجذير سريع وانطلاقة جيدة للشتلات.'], ['النمو', 'تغذية متوازنة عبر التسميد بالري.'], ['الإزهار', 'إزهار أكثر وعقد أفضل للثمار.'], ['الحصاد', 'لون وصلابة وحجم عند النضج.']] },
  en: { eyebrow: 'BIGAGRI programme', title: 'From seed to harvest', lead: 'Scroll down: the right product at every crop stage.', steps: [['Sow', 'Vigorous F1 hybrids suited to the Algerian climate.'], ['Root', 'A biostimulant for fast rooting and strong establishment.'], ['Grow', 'Balanced NPK nutrition through fertigation.'], ['Flower', 'More flowers and better fruit set.'], ['Harvest', 'Colour, firmness and size at ripening.']] },
};
const GROW_PRODUCTS = ['tomate-khalyda-f1', 'iq-root', 'fertigel-20-20-20', 'iq-flowering', 'iq-ripening'];
function growSection(lang, up) {
  const g = GROW[lang] || GROW.fr;
  const prods = productsSorted(lang);
  const steps = g.steps.map(([title, text], i) => ({ title, text, p: prods.find((x) => x.slug === GROW_PRODUCTS[i]) }));
  return `<section class="grow" data-grow aria-labelledby="grow-h"><div class="wrap grow-stick">
  <div class="grow-art" aria-hidden="true"><svg class="grow-plant" viewBox="0 0 400 600">
    <defs>
      <radialGradient id="gp-soil" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#7a5a3e"/><stop offset=".7" stop-color="#4e3726"/><stop offset="1" stop-color="#2f2118"/></radialGradient>
      <filter id="gp-grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .18  0 0 0 0 .12  0 0 0 0 .08  0 0 0 1.6 -.55"/><feComposite in2="SourceGraphic" operator="in"/></filter>
      <linearGradient id="gp-stem" x1="0" x2="1"><stop offset="0" stop-color="#2d6b25"/><stop offset=".45" stop-color="#5aa443"/><stop offset="1" stop-color="#2a5f22"/></linearGradient>
      <linearGradient id="gp-leaf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#5fae45"/><stop offset="1" stop-color="#2f7a2a"/></linearGradient>
      <linearGradient id="gp-leaf2" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#4c9a39"/><stop offset="1" stop-color="#245f22"/></linearGradient>
      <radialGradient id="gp-green" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="#b9dc7a"/><stop offset=".55" stop-color="#6fae3c"/><stop offset="1" stop-color="#3d7a22"/></radialGradient>
      <radialGradient id="gp-red" cx=".38" cy=".35" r=".75"><stop offset="0" stop-color="#ff7a5c"/><stop offset=".5" stop-color="#e0301e"/><stop offset="1" stop-color="#8e1410"/></radialGradient>
      <radialGradient id="gp-shadow"><stop offset="0" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="200" cy="560" rx="190" ry="26" fill="url(#gp-shadow)"/>
    <g stroke="#c9a57a" stroke-width="2" fill="none" stroke-linecap="round">
      <path class="gp-draw" data-a="0.03" data-b="0.16" d="M200 535 C197 552 188 566 174 580 M186 562 C180 566 172 566 166 570"/>
      <path class="gp-draw" data-a="0.05" data-b="0.18" d="M200 535 C206 554 216 566 230 576 M214 563 C222 566 228 572 236 572"/>
      <path class="gp-draw" data-a="0.07" data-b="0.2" d="M200 538 C199 558 201 574 198 594"/>
    </g>
    <path d="M12 540 C40 512 120 504 200 504 C280 504 360 512 388 540 C360 566 280 576 200 576 C120 576 40 566 12 540Z" fill="url(#gp-soil)"/>
    <path d="M12 540 C40 512 120 504 200 504 C280 504 360 512 388 540 C360 566 280 576 200 576 C120 576 40 566 12 540Z" filter="url(#gp-grain)" fill="#fff"/>
    <g fill="#6b5240"><ellipse cx="96" cy="536" rx="5" ry="3"/><ellipse cx="288" cy="528" rx="4" ry="2.5"/><ellipse cx="318" cy="548" rx="6" ry="3.5"/><ellipse cx="150" cy="556" rx="3.5" ry="2"/></g>
    <ellipse class="gp-seed" cx="200" cy="522" rx="10" ry="6.5" fill="#d8b27a" stroke="#a8814d" stroke-width="1"/>
    <g class="gp-back"></g>
    <path class="gp-draw" data-a="0.18" data-b="0.56" d="M200 520 C196 470 208 410 198 350 C190 300 206 250 200 172" stroke="url(#gp-stem)" stroke-width="10" fill="none" stroke-linecap="round"/>
    <g class="gp-front"></g>
  </svg></div>
  <div class="grow-copy">
    <p class="eyebrow">${esc(g.eyebrow)}</p>
    <h2 id="grow-h">${esc(g.title)}</h2>
    <p class="lead">${esc(g.lead)}</p>
    <ol class="grow-steps">${steps.map((x, i) => `<li class="grow-step${i === 0 ? ' is-on' : ''}"><span class="grow-num" aria-hidden="true">0${i + 1}</span><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p>${x.p ? `<a class="grow-prod" href="${up}${route(lang, 'product', x.p.slug)}">${esc(x.p.title)}${icon('arrow', 'ic flip')}</a>` : ''}</li>`).join('')}</ol>
    <div class="grow-bar" aria-hidden="true"><i></i></div>
  </div>
</div></section>`;
}

const ELEMENTS = [['N', 7], ['P', 15], ['K', 19], ['Ca', 20], ['Fe', 26], ['Zn', 30]];
const ELEMENT_NAMES = { fr: ['Azote', 'Phosphore', 'Potassium', 'Calcium', 'Fer', 'Zinc'], ar: ['آزوت', 'فوسفور', 'بوتاسيوم', 'كالسيوم', 'حديد', 'زنك'], en: ['Nitrogen', 'Phosphorus', 'Potassium', 'Calcium', 'Iron', 'Zinc'] };
function homePage(lang) {
  const t = T[lang], s = loc(settingsRaw, lang), h = loc(pagesRaw.home, lang);
  const pagePath = route(lang, 'home'); const up = '../';
  const cats = categoriesSorted(lang); const catMap = Object.fromEntries(cats.map((c) => [c.slug, c]));
  const prods = productsSorted(lang);
  const featured = (prods.filter((p) => p.featured).length ? prods.filter((p) => p.featured) : prods).slice(0, 4);
  const counts = Object.fromEntries(cats.map((c) => [c.slug, prods.filter((p) => p.category === c.slug).length]));
  const wa = `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(t.waHello)}`;
  const news = newsSorted(lang).slice(0, 3);
  const words = (str) => esc(str).split(/\s+/).map((w, i) => `<span class="w" style="--i:${i}"><span>${w}</span></span>`).join(' ');
  const showcase = featured.length ? featured : prods.slice(0, 4);
  const marqueeItems = [...cropsSorted(lang).map((c) => c.title), ...cats.map((c) => c.title)];
  const marquee = marqueeItems.map((x) => `<span>${esc(x)}</span><i aria-hidden="true">✦</i>`).join('');
  const body = `
<section class="hero${h.hero_video || h.hero_image ? ' has-media' : ''}">
  ${heroMedia(h, up)}
  <canvas class="hero-canvas" aria-hidden="true"></canvas>
  <div class="hero-shade" aria-hidden="true"></div>
  <div class="wrap hero-in">
    <div class="hero-copy">
      <p class="hero-chip"><span class="dot" aria-hidden="true"></span>${esc(h.hero_eyebrow)}</p>
      <h1 class="split">${words(h.hero_title)}</h1>
      <p class="lead fade-up" style="--d:.55s">${esc(h.hero_text)}</p>
      <div class="btn-row fade-up" style="--d:.7s">
        <a class="btn btn-sun btn-shine" href="${up}${route(lang, 'products')}">${t.seeProducts}${icon('arrow', 'ic flip')}</a>
        <a class="btn btn-ghost-light" href="${wa}" target="_blank" rel="noopener">${icon('wa')}${t.whatsapp}</a>
      </div>
      ${(h.stats || []).filter((x) => !/^0+$/.test(String(x.value).trim())).length ? `<dl class="hero-stats fade-up" style="--d:.85s">${h.stats.filter((x) => !/^0+$/.test(String(x.value).trim())).slice(0, 3).map((x) => `<div><dt>${esc(x.label)}</dt><dd dir="ltr" data-count="${esc(x.value)}">${esc(x.value)}</dd></div>`).join('')}</dl>` : ''}
    </div>
    <div class="hero-stage fade-up" style="--d:.35s">
      <div class="orbit" aria-hidden="true">
        ${ELEMENTS.map(([sym, z], i) => `<div class="el el-${sym.toLowerCase()}" style="--i:${i}"><span class="z">${z}</span><b>${sym}</b><span class="nm">${ELEMENT_NAMES[lang][i]}</span></div>`).join('')}
      </div>
      <div class="showcase" data-rotate>
        ${showcase.map((p, i) => `<a class="show-item${i === 0 ? ' is-on' : ''}" href="${up}${route(lang, 'product', p.slug)}"${i === 0 ? '' : ' tabindex="-1"'}>
          <img src="${asset(up, p.image)}" alt="" width="400" height="400"${i === 0 ? '' : ' loading="lazy"'}>
          <span class="show-meta"><span class="eyebrow">${esc((catMap[p.category] || {}).title || '')}</span><b>${esc(p.title)}</b>${statusPill(p.status, lang)}</span>
        </a>`).join('')}
        <div class="show-dots" aria-hidden="true">${showcase.map((_, i) => `<i${i === 0 ? ' class="is-on"' : ''}></i>`).join('')}</div>
      </div>
    </div>
  </div>
  <a class="scroll-cue" href="#after-hero" aria-label="${t.ourRange}"><span></span></a>
</section>

<div class="marquee" id="after-hero" aria-hidden="true"><div class="marquee-track">${marquee}${marquee}</div></div>

<section class="strengths"><div class="wrap strengths-grid">
${(h.strengths || []).map((x, i) => `<div class="strength" data-reveal style="--d:${i * 0.08}s"><h2>${esc(x.title)}</h2><p>${esc(x.text)}</p></div>`).join('')}
</div></section>

${growSection(lang, up)}

${(h.services || []).length ? `<section class="section services"><div class="wrap">
  <div class="sec-head" data-reveal><div><p class="eyebrow">BIGAGRI</p><h2>${esc(h.services_title)}</h2><p class="lead">${esc(h.services_text)}</p></div><a class="link-arrow" href="${up}${route(lang, 'contact')}">${t.contactUs}${icon('arrow', 'ic flip')}</a></div>
  <ol class="svc-grid" data-reveal>${h.services.map((x, i) => `<li class="svc" style="--d:${0.15 + i * 0.12}s"><span class="svc-ic">${icon(x.icon || ((pagesRaw.home.fr.services || [])[i] || {}).icon || 'leaf')}</span><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></li>`).join('')}</ol>
</div></section>` : ''}

<section class="section section-tint"><div class="wrap">
  <div class="sec-head" data-reveal><div><p class="eyebrow">${t.ourRange}</p><h2>${t.nav.products}</h2></div><a class="link-arrow" href="${up}${route(lang, 'products')}">${t.allProducts}${icon('arrow', 'ic flip')}</a></div>
  <div class="cat-grid">
  ${cats.map((c, i) => `<a class="cat-card" data-reveal style="--d:${i * 0.07}s" href="${up}${route(lang, 'category', c.slug)}"><span class="cat-ic">${icon(c.icon || 'leaf')}</span><span class="cat-t">${esc(c.title)}</span><span class="cat-d">${esc(c.description)}</span><span class="cat-n">${counts[c.slug] || 0} ${t.results}${icon('arrow', 'ic flip')}</span></a>`).join('')}
  </div>
</div></section>

<section class="section${bgSec(h.crops_bg)}><div class="wrap">
  <div class="sec-head" data-reveal><div><p class="eyebrow">${t.nav.crops}</p><h2>${t.cropsTitle}</h2></div><a class="link-arrow" href="${up}${route(lang, 'crops')}">${t.allCrops}${icon('arrow', 'ic flip')}</a></div>
  <div class="crop-grid">${cropsSorted(lang).map((c, i) => cropCard(c, lang, up, i)).join('')}</div>
</div></section>

${(h.stats || []).length ? `<section class="stats"><div class="wrap stats-grid">${h.stats.map((x, i) => `<div class="stat" data-reveal style="--d:${i * 0.1}s"><b dir="ltr" data-count="${esc(x.value)}">${esc(x.value)}</b><span>${esc(x.label)}</span></div>`).join('')}</div></section>` : ''}

<section class="section section-tint"><div class="wrap">
  <div class="sec-head" data-reveal><div><p class="eyebrow">BIGAGRI</p><h2>${t.featured}</h2></div><a class="link-arrow" href="${up}${route(lang, 'products')}">${t.viewAll}${icon('arrow', 'ic flip')}</a></div>
  <div class="p-grid">${featured.map((p, i) => productCard(p, lang, up, catMap, i)).join('')}</div>
</div></section>

<section class="section"><div class="wrap band" data-reveal>
  <div class="band-copy"><h2>${esc(h.catalog_title)}</h2><p>${esc(h.catalog_text)}</p></div>
  <a class="btn btn-forest btn-shine" href="${up}${route(lang, 'catalogs')}">${icon('dl')}${t.nav.catalogs}</a>
</div></section>

${news.length ? `<section class="section section-tint${bgSec(h.news_bg)}><div class="wrap">
  <div class="sec-head" data-reveal><div><p class="eyebrow">${t.nav.news}</p><h2>${t.latestNews}</h2></div><a class="link-arrow" href="${up}${route(lang, 'news')}">${t.viewAll}${icon('arrow', 'ic flip')}</a></div>
  <div class="n-grid">${news.map((n, i) => newsCard(n, lang, up, i)).join('')}</div>
</div></section>` : ''}

${(h.testimonials || []).length ? `<section class="section"><div class="wrap">
  <div class="sec-head" data-reveal><h2>${esc(h.testimonials_title)}</h2><div class="slider-nav"><button type="button" class="sl-btn" data-dir="-1" aria-label="‹">${icon('arrow', 'ic flip back')}</button><button type="button" class="sl-btn" data-dir="1" aria-label="›">${icon('arrow', 'ic flip')}</button></div></div>
  <div class="quotes" data-slider>${h.testimonials.map((x) => `<figure class="quote"><blockquote>${esc(x.quote)}</blockquote><figcaption><span class="avatar" aria-hidden="true">${esc((x.name || '?').trim().charAt(0))}</span><span><b>${esc(x.name)}</b><span>${esc(x.role)}</span></span></figcaption></figure>`).join('')}</div>
</div></section>` : ''}

<section class="section"><div class="wrap cta" data-reveal>
  <div><h2>${esc(h.cta_title)}</h2><p>${esc(h.cta_text)}</p></div>
  <div class="btn-row">
    <a class="btn btn-sun btn-shine" href="tel:${esc(s.phone)}">${icon('phone')}<span dir="ltr">${esc(s.phone_display)}</span></a>
    <a class="btn btn-ghost-light" href="${wa}" target="_blank" rel="noopener">${icon('wa')}${t.whatsapp}</a>
    <a class="btn btn-ghost-light" href="${up}${route(lang, 'contact')}">${icon('mail')}${t.contactUs}</a>
  </div>
</div></section>`;
  const sameAs = ['facebook', 'instagram', 'linkedin'].map((k) => s[k]).filter((u) => u && /^https?:/.test(u));
  const jsonld = [
    { '@type': 'Organization', '@id': ORG_ID, name: 'BIGAGRI', legalName: s.company || 'BIGAGRI', url: SITE_URL, logo: SITE_URL + '/assets/logo-bigagri.png', image: SITE_URL + '/assets/og.png', description: h.hero_text, email: s.email, telephone: s.phone,
      address: { '@type': 'PostalAddress', streetAddress: s.address, addressCountry: 'DZ' }, areaServed: { '@type': 'Country', name: 'Algeria' },
      contactPoint: [{ '@type': 'ContactPoint', telephone: s.phone, email: s.email, contactType: 'customer service', areaServed: 'DZ', availableLanguage: ['fr', 'ar', 'en'] }], ...(sameAs.length ? { sameAs } : {}) },
    { '@type': 'WebSite', '@id': `${SITE_URL}/#website`, url: SITE_URL, name: 'BIGAGRI', inLanguage: ['fr', 'ar', 'en'], publisher: { '@id': ORG_ID } },
  ];
  return { pagePath, html: layout({ lang, pagePath, key: 'home', title: t.nav.home, description: h.hero_text, body, alt: altFor('home'), jsonld }) };
}

const bgSec = (u) => (u ? ` section-photo" style="--bg:url('${esc(u)}')"` : '"');
function newsCard(n, lang, up, i = 0) {
  return `<article class="n-card" data-reveal style="--d:${(i % 3) * 0.1}s" data-cat="${esc(n.category || '')}"><a href="${up}${route(lang, 'article', n.slug)}" class="n-media" tabindex="-1" aria-hidden="true"><img src="${asset(up, n.image)}" alt="${esc(n.title)}" loading="lazy" width="800" height="450"></a>
  <div class="n-body"><p class="n-meta">${n.category ? `<span class="n-cat">${esc(T[lang].newsCats[n.category] || n.category)}</span>` : ''}<time datetime="${esc(n.date)}">${fmtDate(n.date, lang)}</time></p><h3><a href="${up}${route(lang, 'article', n.slug)}">${esc(n.title)}</a></h3><p>${esc(n.summary)}</p></div></article>`;
}

function aboutPage(lang) {
  const t = T[lang], a = loc(pagesRaw.about, lang); const pagePath = route(lang, 'about'); const up = '../';
  const body = `${pageHead(a.title, a.intro, '', a.header_image)}
<section class="section"><div class="wrap about-grid">
  <div class="prose">${md(a.body)}</div>
  <aside class="values">${(a.values || []).map((v) => `<div class="value"><h2>${esc(v.title)}</h2><p>${esc(v.text)}</p></div>`).join('')}</aside>
</div></section>
<section class="section"><div class="wrap band"><div class="band-copy"><h2>${t.nav.products}</h2><p>${esc(loc(pagesRaw.home, lang).hero_text)}</p></div><a class="btn btn-forest" href="${up}${route(lang, 'products')}">${t.seeProducts}${icon('arrow', 'ic flip')}</a></div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'about', title: a.title, description: a.intro, body, alt: altFor('about') }) };
}

function productsPage(lang) {
  const t = T[lang]; const pagePath = route(lang, 'products'); const up = '../';
  const cats = categoriesSorted(lang); const catMap = Object.fromEntries(cats.map((c) => [c.slug, c]));
  const prods = productsSorted(lang);
  const body = `${pageHead(t.nav.products, loc(pagesRaw.home, lang).hero_text, '', loc(settingsRaw, lang).products_image)}
<section class="section section-tight"><div class="wrap">
  <div class="filters" role="search">
    <div class="chips" role="group" aria-label="${t.category}">
      <button type="button" class="chip" data-filter-cat="" aria-pressed="true">${t.allCategories}</button>
      ${cats.map((c) => `<button type="button" class="chip" data-filter-cat="${c.slug}" aria-pressed="false">${esc(c.title)}</button>`).join('')}
    </div>
    <div class="filter-row">
      <label class="search">${icon('search')}<span class="sr">${t.search}</span><input id="q" type="search" placeholder="${t.search}" autocomplete="off"></label>
      ${SHOW_STATUS ? `<label class="sr" for="st">${t.allStatus}</label>` : ''}
      <label class="sr" for="cr">${t.allCrops}</label>
      <select id="cr"><option value="">${t.allCrops}</option>${cropsSorted(lang).map((c) => `<option value="${c.slug}">${esc(c.title)}</option>`).join('')}</select>
      ${SHOW_STATUS ? `<select id="st"><option value="">${t.allStatus}</option>${Object.entries(t.status).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>` : ''}
      <span class="count" aria-live="polite"><b id="count">${prods.length}</b> ${t.results}</span>
    </div>
  </div>
  <div class="p-grid" id="p-grid">${prods.map((p, i) => productCard(p, lang, up, catMap, i)).join('')}</div>
  <p class="empty" id="empty" hidden>${t.noResults}</p>
</div></section>`;
  const jsonld = { '@type': 'CollectionPage', name: t.nav.products, url: abs(pagePath), inLanguage: lang, mainEntity: { '@type': 'ItemList', numberOfItems: prods.length, itemListElement: prods.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(route(lang, 'product', x.slug)), name: x.title })) } };
  return { pagePath, html: layout({ lang, pagePath, key: 'products', title: t.nav.products, description: `${loc(pagesRaw.home, lang).hero_text} ${cats.map((c) => c.title).join(', ')}.`, body, alt: altFor('products'), jsonld }) };
}

// Page d'atterrissage par catégorie (SEO : « engrais hydrosolubles NPK Algérie », etc.)
function categoryPage(lang, c) {
  const t = T[lang]; const pagePath = route(lang, 'category', c.slug); const up = '../../';
  const cats = categoriesSorted(lang); const catMap = Object.fromEntries(cats.map((x) => [x.slug, x]));
  const prods = productsSorted(lang).filter((p) => p.category === c.slug);
  const crumbs = `<nav class="crumbs" aria-label="breadcrumb"><a href="${up}${route(lang, 'home')}">${t.nav.home}</a><span>/</span><a href="${up}${route(lang, 'products')}">${t.nav.products}</a></nav>`;
  const others = cats.filter((x) => x.slug !== c.slug);
  const body = `${pageHead(c.title, c.description, crumbs, loc(settingsRaw, lang).products_image)}
<section class="section section-tight"><div class="wrap">
  <div class="p-grid">${prods.map((p, i) => productCard(p, lang, up, catMap, i)).join('')}</div>
  ${c.body ? `<div class="prose cat-body">${md(c.body)}</div>` : ''}
</div></section>
${others.length ? `<section class="section section-tint"><div class="wrap"><div class="sec-head"><h2>${{ fr: 'Autres catégories', ar: 'فئات أخرى', en: 'Other categories' }[lang]}</h2><a class="link-arrow" href="${up}${route(lang, 'products')}">${t.allCategories}${icon('arrow', 'ic flip')}</a></div><div class="crop-chips cat-links">${others.map((x) => `<a href="${up}${route(lang, 'category', x.slug)}">${esc(x.title)}</a>`).join('')}</div></div></section>` : ''}`;
  const jsonld = { '@type': 'CollectionPage', name: c.title, description: c.description, url: abs(pagePath), inLanguage: lang, isPartOf: { '@id': `${SITE_URL}/#website` }, mainEntity: { '@type': 'ItemList', numberOfItems: prods.length, itemListElement: prods.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(route(lang, 'product', x.slug)), name: x.title })) } };
  return { pagePath, html: layout({ lang, pagePath, key: 'products', title: c.title, seoTitle: c.seo_title, description: c.seo_description || `${c.description} ${prods.map((x) => x.title).join(', ')}.`, body, alt: altFor('category', c.slug), jsonld, crumbs: [[t.nav.products, route(lang, 'products')], [c.title, pagePath]] }) };
}

function productPage(lang, p) {
  const t = T[lang], s = loc(settingsRaw, lang); const pagePath = route(lang, 'product', p.slug); const up = '../../';
  const cats = categoriesSorted(lang); const catMap = Object.fromEntries(cats.map((c) => [c.slug, c])); const cat = catMap[p.category];
  const related = productsSorted(lang).filter((x) => x.category === p.category && x.slug !== p.slug).slice(0, 4);
  const wa = `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(t.waProduct + p.title)}`;
  const contact = `${up}${route(lang, 'contact')}?produit=${encodeURIComponent(p.title)}`;
  const gallery = [p.image, ...(p.gallery || [])].filter(Boolean);
  const crumbs = `<nav class="crumbs" aria-label="breadcrumb"><a href="${up}${route(lang, 'home')}">${t.nav.home}</a><span>/</span><a href="${up}${route(lang, 'products')}">${t.nav.products}</a>${cat ? `<span>/</span><a href="${up}${route(lang, 'category', cat.slug)}">${esc(cat.title)}</a>` : ''}</nav>`;
  const body = `<section class="section product"><div class="wrap">
  ${crumbs}
  <div class="product-grid">
    <div class="product-media">
      <img id="main-img" src="${asset(up, gallery[0])}" alt="${esc(p.title)}" width="400" height="400">
      ${gallery.length > 1 ? `<div class="thumbs">${gallery.map((g, i) => `<button type="button" data-img="${asset(up, g)}"${i === 0 ? ' aria-current="true"' : ''}><img src="${asset(up, g)}" alt="" width="80" height="80"></button>`).join('')}</div>` : ''}
    </div>
    <div class="product-info">
      <p class="eyebrow">${esc(cat ? cat.title : '')}</p>
      <h1>${esc(p.title)}</h1>
      <div class="p-foot">${statusPill(p.status, lang)}${p.npk ? `<span class="npk" dir="ltr">N-P-K ${esc(p.npk)}</span>` : ''}</div>
      <p class="lead">${esc(p.summary)}</p>
      <dl class="facts">
        ${p.crops ? `<div><dt>${t.crops}</dt><dd>${esc(p.crops)}</dd></div>` : ''}
        ${p.packaging ? `<div><dt>${t.packaging}</dt><dd dir="auto">${esc(p.packaging)}</dd></div>` : ''}
        ${p.formulation ? `<div><dt>${t.formulation}</dt><dd>${esc(t.form_codes[p.formulation] || p.formulation)}</dd></div>` : ''}
        ${manufacturer(lang, p.manufacturer) ? `<div><dt>${t.manufacturer}</dt><dd>${esc(manufacturer(lang, p.manufacturer).title)}${manufacturer(lang, p.manufacturer).country ? ` · ${esc(manufacturer(lang, p.manufacturer).country)}` : ''}</dd></div>` : ''}
        ${(p.crops_list || []).length ? `<div><dt>${t.recommendedFor}</dt><dd class="crop-chips">${p.crops_list.map((c) => cropsSorted(lang).find((x) => x.slug === c)).filter(Boolean).map((c) => `<a href="${up}${route(lang, 'crop', c.slug)}">${esc(c.title)}</a>`).join('')}</dd></div>` : ''}
      </dl>
      <div class="btn-row">
        <a class="btn btn-forest" href="${contact}">${t.askQuote}</a>
        <a class="btn btn-wa" href="${wa}" target="_blank" rel="noopener">${icon('wa')}${t.askAvail}</a>
      </div>
      ${p.datasheet ? `<a class="dl-link" href="${asset(up, p.datasheet)}" target="_blank" rel="noopener">${icon('doc')}<span>${t.datasheet}</span></a>` : ''}
    </div>
  </div>
  <div class="spec-grid">
    ${(p.composition || []).length ? `<div class="spec"><h2>${t.composition}</h2><table><thead><tr><th scope="col">${t.element}</th><th scope="col">${t.content}</th></tr></thead><tbody>${p.composition.map((c) => `<tr><td dir="auto">${esc(c.element)}</td><td class="num" dir="ltr">${esc(c.value)}</td></tr>`).join('')}</tbody></table></div>` : ''}
    ${(p.dosage || []).length ? `<div class="spec"><h2>${t.dosage}</h2><table><thead><tr><th scope="col">${t.application}</th><th scope="col">${t.dose}</th></tr></thead><tbody>${p.dosage.map((d) => `<tr><td>${esc(d.application)}</td><td class="num">${esc(d.dose)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </div>
  ${p.body ? `<div class="prose product-body">${md(p.body)}</div>` : ''}
</div></section>
${related.length ? `<section class="section section-tint"><div class="wrap"><div class="sec-head"><h2>${t.related}</h2><a class="link-arrow" href="${up}${route(lang, 'products')}">${t.backToProducts}${icon('arrow', 'ic flip')}</a></div><div class="p-grid">${related.map((x, i) => productCard(x, lang, up, catMap, i)).join('')}</div></div></section>` : ''}`;
  const mf = manufacturer(lang, p.manufacturer);
  const props = [p.npk && ['N-P-K', p.npk], p.formulation && [t.formulation, t.form_codes[p.formulation] || p.formulation], p.packaging && [t.packaging, p.packaging], p.crops && [t.crops, p.crops]].filter(Boolean);
  const jsonld = { '@type': 'Product', '@id': abs(pagePath) + '#product', name: p.title, description: p.summary, url: abs(pagePath), sku: p.slug, image: gallery.map(absImg), brand: { '@type': 'Brand', name: 'BIGAGRI' },
    category: cat ? cat.title : undefined, manufacturer: mf ? { '@type': 'Organization', name: mf.title } : { '@id': ORG_ID },
    additionalProperty: props.map(([name, value]) => ({ '@type': 'PropertyValue', name, value })), inLanguage: lang };
  const desc = p.seo_description || [p.summary, cat && cat.title, p.crops && `${t.crops} : ${p.crops}`].filter(Boolean).join(' · ');
  return { pagePath, html: layout({ lang, pagePath, key: 'products', title: p.title, seoTitle: p.seo_title || (cat ? `${p.title} – ${cat.title} | ${BRAND[lang]}` : undefined), description: desc, body, alt: altFor('product', p.slug), ogImage: p.image, ogType: 'product', jsonld,
    crumbs: [[t.nav.products, route(lang, 'products')], ...(cat ? [[cat.title, route(lang, 'category', cat.slug)]] : []), [p.title, pagePath]] }) };
}

function cropCard(c, lang, up, i = 0) {
  const n = productsSorted(lang).filter((p) => (p.crops_list || []).includes(c.slug)).length;
  return `<a class="crop-card" data-reveal style="--d:${(i % 3) * 0.08}s" href="${up}${route(lang, 'crop', c.slug)}"><img src="${asset(up, c.image)}" alt="${esc(c.title)}" loading="lazy" width="600" height="380"><span class="crop-body"><span class="eyebrow">${esc(c.group || '')}</span><span class="crop-t">${esc(c.title)}</span><span class="cat-n">${n} ${T[lang].results}</span></span></a>`;
}

function cropsPage(lang) {
  const t = T[lang]; const pagePath = route(lang, 'crops'); const up = '../';
  const body = `${pageHead(t.cropsTitle, t.cropsIntro, '', loc(settingsRaw, lang).crops_image)}<section class="section"><div class="wrap"><div class="crop-grid">${cropsSorted(lang).map((c, i) => cropCard(c, lang, up, i)).join('')}</div></div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'crops', title: t.cropsTitle, description: t.cropsIntro, body, alt: altFor('crops') }) };
}

function cropPage(lang, c) {
  const t = T[lang]; const pagePath = route(lang, 'crop', c.slug); const up = '../../';
  const catMap = Object.fromEntries(categoriesSorted(lang).map((x) => [x.slug, x]));
  const prods = productsSorted(lang).filter((p) => (p.crops_list || []).includes(c.slug));
  const crumbs = `<nav class="crumbs" aria-label="breadcrumb"><a href="${up}${route(lang, 'home')}">${t.nav.home}</a><span>/</span><a href="${up}${route(lang, 'crops')}">${t.nav.crops}</a></nav>`;
  const body = `<section class="page-head"><div class="wrap crop-head"><div>${crumbs}<p class="eyebrow">${esc(c.group || '')}</p><h1>${esc(c.title)}</h1><p class="lead">${esc(c.description)}</p></div>${c.image ? `<img src="${asset(up, c.image)}" alt="${esc(c.title)}" width="600" height="380">` : ''}</div></section>
${c.body ? `<section class="section section-tight"><div class="wrap wrap-narrow prose">${md(c.body)}</div></section>` : ''}
<section class="section"><div class="wrap"><div class="sec-head"><h2>${t.cropProducts}</h2><a class="link-arrow" href="${up}${route(lang, 'contact')}">${t.askQuote}${icon('arrow', 'ic flip')}</a></div><div class="p-grid">${prods.map((p, i) => productCard(p, lang, up, catMap, i)).join('')}</div></div></section>`;
  const jsonld = { '@type': 'CollectionPage', name: c.title, description: c.description, url: abs(pagePath), inLanguage: lang, mainEntity: { '@type': 'ItemList', numberOfItems: prods.length, itemListElement: prods.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: abs(route(lang, 'product', x.slug)), name: x.title })) } };
  return { pagePath, html: layout({ lang, pagePath, key: 'crops', title: `${c.title} – ${t.cropsTitle}`, seoTitle: c.seo_title, description: c.seo_description || `${c.description} ${prods.map((x) => x.title).join(', ')}.`, body, alt: altFor('crop', c.slug), ogImage: c.image, jsonld, crumbs: [[t.nav.crops, route(lang, 'crops')], [c.title, pagePath]] }) };
}

function catalogsPage(lang) {
  const t = T[lang]; const pagePath = route(lang, 'catalogs'); const up = '../';
  const cats = categoriesSorted(lang); const catMap = Object.fromEntries(cats.map((c) => [c.slug, c]));
  const docs = catalogsSorted(lang);
  const sheets = productsSorted(lang).filter((p) => p.datasheet);
  const body = `${pageHead(t.nav.catalogs, t.catalogsIntro, '', loc(settingsRaw, lang).catalogs_image)}
<section class="section"><div class="wrap">
  <div class="doc-grid">${docs.map((d) => `<a class="doc-card" href="${asset(up, d.file)}" target="_blank" rel="noopener">
    <span class="doc-cover" aria-hidden="true"><b>BIGAGRI</b><span>${esc(d.year || '')}</span></span>
    <span class="doc-body"><span class="doc-t">${esc(d.title)}</span><span class="doc-d">${esc(d.description)}</span><span class="doc-dl">${icon('dl')}${t.download}</span></span></a>`).join('')}</div>
</div></section>
<section class="section section-tint"><div class="wrap">
  <h2 class="h2">${t.datasheets}</h2>
  ${cats.map((c) => { const list = sheets.filter((p) => p.category === c.slug); return list.length ? `<div class="sheet-group"><h3>${esc(c.title)}</h3><ul class="sheet-list">${list.map((p) => `<li><a href="${asset(up, p.datasheet)}" target="_blank" rel="noopener">${icon('doc')}<span>${esc(p.title)}</span><span class="sheet-pdf">PDF</span></a></li>`).join('')}</ul></div>` : ''; }).join('')}
</div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'catalogs', title: t.nav.catalogs, description: t.catalogsIntro, body, alt: altFor('catalogs') }) };
}

function newsPage(lang) {
  const t = T[lang]; const pagePath = route(lang, 'news'); const up = '../';
  const used = [...new Set(newsSorted(lang).map((n) => n.category).filter(Boolean))];
  const chips = used.length > 1 ? `<div class="chips news-chips" role="group"><button type="button" class="chip" data-news-cat="" aria-pressed="true">${t.allNews}</button>${used.map((c) => `<button type="button" class="chip" data-news-cat="${c}" aria-pressed="false">${esc(t.newsCats[c] || c)}</button>`).join('')}</div>` : '';
  const body = `${pageHead(t.nav.news, t.newsIntro, '', loc(settingsRaw, lang).news_image)}<section class="section"><div class="wrap">${chips}<div class="n-grid" id="n-grid">${newsSorted(lang).map((n, i) => newsCard(n, lang, up, i)).join('')}</div></div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'news', title: t.nav.news, description: t.newsIntro, body, alt: altFor('news') }) };
}

function articlePage(lang, n) {
  const t = T[lang]; const pagePath = route(lang, 'article', n.slug); const up = '../../';
  const body = `<article class="section article"><div class="wrap wrap-narrow">
  <nav class="crumbs" aria-label="breadcrumb"><a href="${up}${route(lang, 'home')}">${t.nav.home}</a><span>/</span><a href="${up}${route(lang, 'news')}">${t.nav.news}</a></nav>
  <time datetime="${esc(n.date)}">${fmtDate(n.date, lang)}</time>
  <h1>${esc(n.title)}</h1>
  <p class="lead">${esc(n.summary)}</p>
  ${n.image ? `<img class="article-img" src="${asset(up, n.image)}" alt="${esc(n.title)}" width="800" height="450">` : ''}
  <div class="prose">${md(n.body)}</div>
  <a class="link-arrow" href="${up}${route(lang, 'news')}">${t.backToNews}${icon('arrow', 'ic flip')}</a>
</div></article>`;
  const jsonld = { '@type': 'NewsArticle', headline: n.title, description: n.summary, datePublished: n.date, dateModified: n.date, inLanguage: lang, url: abs(pagePath), mainEntityOfPage: abs(pagePath), image: n.image ? [absImg(n.image)] : [SITE_URL + '/assets/og.png'], author: { '@id': ORG_ID }, publisher: { '@type': 'Organization', '@id': ORG_ID, name: 'BIGAGRI', logo: { '@type': 'ImageObject', url: SITE_URL + '/assets/logo-bigagri.png' } } };
  return { pagePath, html: layout({ lang, pagePath, key: 'news', title: n.title, seoTitle: n.seo_title, description: n.seo_description || n.summary, body, alt: altFor('article', n.slug), ogImage: n.image, ogType: 'article', jsonld, crumbs: [[t.nav.news, route(lang, 'news')], [n.title, pagePath]] }) };
}

function contactPage(lang) {
  const t = T[lang], f = t.form, s = loc(settingsRaw, lang); const pagePath = route(lang, 'contact');
  const wa = `https://wa.me/${s.whatsapp}?text=${encodeURIComponent(t.waHello)}`;
  const mapQ = encodeURIComponent(s.map_query || s.address);
  const body = `${pageHead(t.contactTitle, t.contactIntro, '', loc(settingsRaw, lang).contact_image)}
<section class="section"><div class="wrap contact-grid">
  <form class="form" name="contact" method="POST" action="/api/contact" novalidate>
    <input type="hidden" name="langue" value="${lang}">
    <p class="hp"><label>Ne pas remplir <input name="bot-field" tabindex="-1" autocomplete="off"></label></p>
    <div class="f-row">
      <div class="f"><label for="f-name">${f.name} *</label><input id="f-name" name="nom" required autocomplete="name"></div>
      <div class="f"><label for="f-company">${f.company}</label><input id="f-company" name="societe" autocomplete="organization"></div>
    </div>
    <div class="f-row">
      <div class="f"><label for="f-phone">${f.phone} *</label><input id="f-phone" name="telephone" type="tel" required autocomplete="tel" dir="ltr" inputmode="tel" pattern="[0-9 +().-]{9,}"></div>
      <div class="f"><label for="f-email">${f.email}</label><input id="f-email" name="email" type="email" autocomplete="email" dir="ltr"></div>
    </div>
    <div class="f-row">
      <div class="f"><label for="f-wilaya">${f.wilaya}</label><select id="f-wilaya" name="wilaya"><option value="">—</option>${WILAYAS.map((w, i) => `<option>${String(i + 1).padStart(2, '0')} – ${w}</option>`).join('')}</select></div>
      <div class="f"><label for="f-subject">${f.subject}</label><select id="f-subject" name="objet">${Object.entries(f.subjects).map(([k, v]) => `<option value="${v}">${v}</option>`).join('')}</select></div>
    </div>
    <div class="f"><label for="f-product">${f.product}</label><input id="f-product" name="produit" list="product-list"><datalist id="product-list">${productsSorted(lang).map((p) => `<option value="${esc(p.title)}">`).join('')}</datalist></div>
    <div class="f"><label for="f-message">${f.message} *</label><textarea id="f-message" name="message" rows="5" required></textarea></div>
    ${TURNSTILE ? `<div class="cf-turnstile" data-sitekey="${esc(TURNSTILE)}" data-language="${lang}" data-theme="light"></div>` : ''}
    <p class="f-note">* ${f.required}. ${f.privacy}</p>
    <button class="btn btn-forest" type="submit" data-sending="${f.sending}">${f.send}</button>
    <p class="f-status" role="status" aria-live="polite" data-ok="${esc(f.ok)}" data-err="${esc(f.err)}" data-demo="${esc(f.demo)}"></p>
  </form>
  <aside class="contact-side">
    <div class="quick">
      <a class="quick-btn" href="tel:${esc(s.phone)}">${icon('phone')}<span><small>${t.phone}</small><b dir="ltr">${esc(s.phone_display)}</b></span></a>
      ${s.phone2 ? `<a class="quick-btn" href="tel:${esc(s.phone2)}">${icon('phone')}<span><small>${t.phone2}</small><b dir="ltr">${esc(s.phone2_display || s.phone2)}</b></span></a>` : ''}
      <a class="quick-btn quick-wa" href="${wa}" target="_blank" rel="noopener">${icon('wa')}<span><small>${t.whatsapp}</small><b dir="ltr">${esc(s.phone_display)}</b></span></a>
      <a class="quick-btn" href="mailto:${esc(s.email)}">${icon('mail')}<span><small>${t.email}</small><b>${esc(s.email)}</b></span></a>
      ${s.email2 ? `<a class="quick-btn" href="mailto:${esc(s.email2)}">${icon('mail')}<span><small>${t.email2}</small><b>${esc(s.email2)}</b></span></a>` : ''}
    </div>
    <dl class="facts">
      <div><dt>${t.address}</dt><dd>${esc(s.address)}</dd></div>
      ${s.depot_address ? `<div><dt>${t.depot}</dt><dd>${esc(s.depot_address)}</dd></div>` : ''}
      <div><dt>${t.hours}</dt><dd>${esc(s.hours)}</dd></div>
    </dl>
    <div class="map" data-src="https://www.google.com/maps?q=${mapQ}&output=embed">
      <div class="map-ph">${icon('pin')}<p>${t.mapNote}</p><button type="button" class="btn btn-forest btn-sm">${t.showMap}</button></div>
    </div>
    <a class="link-arrow" href="https://www.google.com/maps/search/?api=1&query=${mapQ}" target="_blank" rel="noopener">${t.openMaps}${icon('arrow', 'ic flip')}</a>
  </aside>
</div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'contact', title: t.nav.contact, description: t.contactIntro, body, alt: altFor('contact') }) };
}

function legalPage(lang) {
  const l = loc(pagesRaw.legal, lang); const pagePath = route(lang, 'legal');
  const body = `${pageHead(l.title, '')}<section class="section"><div class="wrap wrap-narrow prose">${md(l.body)}</div></section>`;
  return { pagePath, html: layout({ lang, pagePath, key: 'legal', title: l.title, description: l.title, body, alt: altFor('legal') }) };
}

function rootPage() {
  // Language chooser. In production functions/index.js redirects "/" by browser language.
  const cards = LANGS.map((l) => `<a class="lang-card" href="${l}/index.html" lang="${l}" dir="${DIR[l]}"><b>${LANG_NAME[l]}</b><span>${esc(T[l].homeTitle.split('–')[1] || '')}</span></a>`).join('');
  const inner = `<main class="root"><div class="root-in"><span class="logo logo-light">${logo()}</span><p class="root-t">Choisissez votre langue · اختر لغتك · Choose your language</p><div class="lang-cards">${cards}</div>${PREVIEW ? '<p class="root-note">Aperçu de démonstration · <a href="admin/demo.html">Tableau de bord (démo)</a></p>' : ''}</div></main>`;
  const head = `<title>BIGAGRI</title><meta name="description" content="${esc(T.fr.homeTitle)}"><link rel="stylesheet" href="${FONTS}"><link rel="stylesheet" href="${AV('assets/site.css')}"><link rel="stylesheet" href="${AV('assets/theme.css')}"><link rel="icon" href="assets/favicon.png" type="image/png">`;
  const full = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}<link rel="canonical" href="${SITE_URL}/fr/index.html"></head><body class="root-body">${inner}</body></html>`;
  // Fragment version for the preview host, which wraps the page in its own skeleton.
  const fragment = `<meta name="claude:viewport-fit-sides" content="cover">${head}<style>body{background:#12372A}</style>${inner}`;
  return { full, fragment };
}

function notFound() {
  const t = T.fr;
  const body = `<section class="section"><div class="wrap wrap-narrow"><h1>${t.notFound}</h1><p class="lead">${t.notFoundText}</p><p class="btn-row">${LANGS.map((l) => `<a class="btn btn-forest" href="/${l}/index.html">${T[l].backHome}</a>`).join('')}</p></div></section>`;
  // absolute paths: the 404 page is served at any depth
  return layout({ lang: 'fr', pagePath: 'x.html', key: '404', title: t.notFound, description: t.notFoundText, body, alt: altFor('home'), robots: 'noindex' }).replace(/(href|src)="(?!https?:|\/|#|mailto:|tel:)/g, '$1="/');
}

// ---------- build ----------
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
copyDir(path.join(ROOT, 'static'), OUT);
const pages = [];
for (const lang of LANGS) {
  pages.push(homePage(lang), aboutPage(lang), productsPage(lang), catalogsPage(lang), newsPage(lang), contactPage(lang), legalPage(lang));
  for (const c of categoriesSorted(lang)) pages.push(categoryPage(lang, c));
  for (const p of productsSorted(lang)) pages.push(productPage(lang, p));
  for (const n of newsSorted(lang)) pages.push(articlePage(lang, n));
  pages.push(cropsPage(lang));
  for (const c of cropsSorted(lang)) pages.push(cropPage(lang, c));
}
for (const p of pages) write(p.pagePath, p.html);
const root = rootPage();
write('index.html', root.full);
write('404.html', notFound());
if (PREVIEW) {
  write('preview-root.html', root.fragment);
  // Admin demo: same configuration as the real admin, but with an in-browser "test" backend loaded with the site content.
  const cfg = fs.readFileSync(path.join(ROOT, 'static/admin/config.yml'), 'utf8').replace(/backend:[\s\S]*?\n(?=\S)/, 'backend:\n  name: test-repo\n').replace(/^local_backend:.*$/m, '');
  write('admin/demo-config.yml', cfg);
  const tree = {};
  const add = (rel, content) => { const parts = rel.split('/'); let n = tree; for (const part of parts.slice(0, -1)) n = n[part] = n[part] || {}; n[parts.at(-1)] = { content }; };
  const walk = (dir) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const r = `${dir}/${e.name}`; e.isDirectory() ? walk(r) : add(r, fs.readFileSync(path.join(ROOT, r), 'utf8')); } };
  walk('content');
  // the test backend lists a folder by its full path as one key
  for (const d of ['products', 'categories', 'news', 'catalogs', 'crops', 'manufacturers']) tree[`content/${d}`] = tree.content[d];
  const demo = fs.readFileSync(path.join(ROOT, 'static/admin/index.html'), 'utf8')
    .replace('<!--DEMO-->', `<link href="demo-config.yml" type="text/yaml" rel="cms-config-url"><script>window.repoFiles=${JSON.stringify(tree).replace(/</g, '\\u003c')};</script>`)
    .replace('<title>', '<title>Démo – ')
    .replace('<script>window.CMS_MANUAL_INIT = true;</script>', ''); // démo : démarrage automatique de Decap
  write('admin/demo.html', demo);
}
// sitemap + robots
const urls = pages.map((p) => p.pagePath);
const today = new Date().toISOString().slice(0, 10);
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.map((u) => {
  const rest = u.slice(3);
  return `<url><loc>${SITE_URL}/${u}</loc><lastmod>${today}</lastmod>${LANGS.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}/${l}/${rest}"/>`).join('')}</url>`;
}).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /admin/\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`Built ${pages.length} pages into dist/${PREVIEW ? ' (preview mode)' : ''}`);
