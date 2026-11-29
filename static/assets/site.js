(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // Remember the chosen language (used by the root page)
  try { localStorage.setItem('bigagri-lang', document.documentElement.lang); } catch (e) {}

  // Mobile menu
  var toggle = $('.nav-toggle'), nav = $('#main-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('open')) { nav.classList.remove('open'); toggle.setAttribute('aria-expanded', 'false'); toggle.focus(); } });
  }

  // Product filters
  var grid = $('#p-grid');
  if (grid) {
    var cards = $$('.p-card', grid), chips = $$('[data-filter-cat]'), q = $('#q'), st = $('#st'), cr = $('#cr'), count = $('#count'), empty = $('#empty');
    var cat = '';
    var apply = function () {
      var term = (q.value || '').trim().toLowerCase(), status = st ? st.value : '', crop = cr ? cr.value : '', n = 0;
      cards.forEach(function (c) {
        var show = (!cat || c.dataset.cat === cat) && (!status || c.dataset.status === status) && (!crop || (' ' + c.dataset.crops + ' ').indexOf(' ' + crop + ' ') !== -1) && (!term || c.dataset.search.indexOf(term) !== -1);
        c.hidden = !show; if (show) n++;
      });
      count.textContent = n; empty.hidden = n !== 0;
      chips.forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.filterCat === cat ? 'true' : 'false'); });
    };
    chips.forEach(function (b) { b.addEventListener('click', function () { cat = b.dataset.filterCat; try { history.replaceState(null, '', cat ? '#' + cat : location.pathname + location.search); } catch (e) {} apply(); }); });
    q.addEventListener('input', apply); if (st) st.addEventListener('change', apply); if (cr) cr.addEventListener('change', apply);
    var fromHash = function () { var h = decodeURIComponent(location.hash.slice(1)); if (chips.some(function (b) { return b.dataset.filterCat === h; })) { cat = h; apply(); } };
    window.addEventListener('hashchange', fromHash); fromHash();
  }

  // News category filter
  var nchips = $$('[data-news-cat]');
  nchips.forEach(function (b) {
    b.addEventListener('click', function () {
      var c = b.dataset.newsCat;
      $$('#n-grid .n-card').forEach(function (n) { n.hidden = !!c && n.dataset.cat !== c; });
      nchips.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    });
  });

  // Product gallery
  $$('.thumbs button').forEach(function (b) {
    b.addEventListener('click', function () { $('#main-img').src = b.dataset.img; $$('.thumbs button').forEach(function (x) { x.removeAttribute('aria-current'); }); b.setAttribute('aria-current', 'true'); });
  });

  // Google Maps: load only on click (faster page, no third-party cookies before consent)
  $$('.map').forEach(function (m) {
    var btn = $('button', m);
    if (btn) btn.addEventListener('click', function () {
      var f = document.createElement('iframe'); f.src = m.dataset.src; f.loading = 'lazy'; f.title = 'Google Maps'; f.referrerPolicy = 'no-referrer-when-downgrade';
      m.innerHTML = ''; m.appendChild(f);
    });
  });

  // Contact form -> Cloudflare Function /api/contact (honeypot + Turnstile optionnel)
  var form = $('form[name="contact"]');
  if (form) {
    var status = $('.f-status', form), submit = $('button[type="submit"]', form);
    try { var p = new URLSearchParams(location.search).get('produit'); if (p) { $('#f-product').value = p; $('#f-subject').selectedIndex = 1; } } catch (e) {}
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var bad = $$('[required]', form).filter(function (el) { var ok = el.checkValidity(); el.setAttribute('aria-invalid', ok ? 'false' : 'true'); return !ok; });
      if (bad.length) { bad[0].focus(); return; }
      var live = /(^|\.)bigagri-dz\.com$|\.pages\.dev$/.test(location.hostname);
      if (!live) { status.className = 'f-status demo'; status.textContent = status.dataset.demo; return; }
      var label = submit.textContent; submit.disabled = true; submit.textContent = submit.dataset.sending;
      fetch('/api/contact', { method: 'POST', headers: { 'Accept': 'application/json' }, body: new FormData(form) })
        .then(function (r) { if (!r.ok) throw new Error(r.status); status.className = 'f-status ok'; status.textContent = status.dataset.ok; form.reset(); if (window.turnstile) try { window.turnstile.reset(); } catch (e) {} })
        .catch(function () { status.className = 'f-status err'; status.textContent = status.dataset.err; })
        .then(function () { submit.disabled = false; submit.textContent = label; });
    });
  }
})();
