(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var rtl = document.documentElement.dir === 'rtl';

  // ---------- header state + scroll progress ----------
  var header = $('.site-header'), bar = $('.progress');
  var onScroll = function () {
    var y = window.scrollY || 0;
    if (header) header.classList.toggle('scrolled', y > 30);
    if (bar) { var h = document.documentElement.scrollHeight - window.innerHeight; bar.style.setProperty('--p', h > 0 ? Math.min(1, y / h) : 0); }
  };
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ---------- counters ----------
  var countUp = function (el) {
    var raw = el.getAttribute('data-count') || '', m = raw.match(/^(\D*)(\d+)(.*)$/);
    if (!m || reduce) return;
    var end = parseInt(m[2], 10); if (!end) return;
    var pad = m[2].length, t0 = null, dur = 1400;
    var step = function (t) {
      if (!t0) t0 = t; var k = Math.min(1, (t - t0) / dur), v = Math.round(end * (1 - Math.pow(1 - k, 3)));
      el.textContent = m[1] + String(v).padStart(pad > 1 && m[2][0] === '0' ? pad : 1, '0') + m[3];
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // ---------- reveal on scroll ----------
  var items = $$('[data-reveal]');
  if (!('IntersectionObserver' in window) || reduce) {
    items.forEach(function (el) { el.classList.add('in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.classList.add('in');
        $$('[data-count]', e.target).forEach(countUp);
        if (e.target.hasAttribute('data-count')) countUp(e.target);
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    items.forEach(function (el) { io.observe(el); });
    // anything already on screen at load
    requestAnimationFrame(function () { items.forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top < window.innerHeight && r.bottom > 0) el.classList.add('in'); }); });
  }
  // hero counters run after the intro
  setTimeout(function () { $$('.hero-stats [data-count]').forEach(countUp); }, 900);

  // ---------- hero showcase rotation ----------
  var show = $('[data-rotate]');
  if (show && !reduce) {
    var slides = $$('.show-item', show), dots = $$('.show-dots i', show), cur = 0, timer;
    var go = function (n) {
      slides[cur].classList.remove('is-on'); slides[cur].setAttribute('tabindex', '-1'); if (dots[cur]) dots[cur].classList.remove('is-on');
      cur = (n + slides.length) % slides.length;
      slides[cur].classList.add('is-on'); slides[cur].removeAttribute('tabindex'); if (dots[cur]) dots[cur].classList.add('is-on');
    };
    var play = function () { clearInterval(timer); if (slides.length > 1) timer = setInterval(function () { go(cur + 1); }, 3600); };
    show.addEventListener('mouseenter', function () { clearInterval(timer); });
    show.addEventListener('mouseleave', play);
    play();
  }

  // ---------- testimonials slider ----------
  var slider = $('[data-slider]');
  if (slider) {
    var by = function (dir) {
      var card = slider.firstElementChild; if (!card) return;
      var w = card.getBoundingClientRect().width + 20, max = slider.scrollWidth - slider.clientWidth;
      var pos = Math.abs(slider.scrollLeft);
      var next = pos + dir * w; if (next > max + 4) next = 0; if (next < -4) next = max;
      slider.scrollTo({ left: rtl ? -next : next, behavior: reduce ? 'auto' : 'smooth' });
    };
    $$('.sl-btn').forEach(function (b) { b.addEventListener('click', function () { by(parseInt(b.dataset.dir, 10)); }); });
    if (!reduce) {
      var auto = setInterval(function () { by(1); }, 6500);
      ['pointerenter', 'focusin', 'touchstart'].forEach(function (ev) { slider.addEventListener(ev, function () { clearInterval(auto); }, { passive: true }); });
    }
  }

  // ---------- product card tilt + spotlight ----------
  if (!reduce && window.matchMedia('(hover: hover)').matches) {
    $$('.p-card').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        c.style.setProperty('--ry', ((x - 0.5) * 7).toFixed(2) + 'deg');
        c.style.setProperty('--rx', ((0.5 - y) * 7).toFixed(2) + 'deg');
        c.style.setProperty('--mx', (x * 100).toFixed(1) + '%');
        c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
      });
      c.addEventListener('pointerleave', function () { c.style.setProperty('--rx', '0deg'); c.style.setProperty('--ry', '0deg'); });
    });
  }

  // ---------- hero field (canvas): crop rows in perspective, swaying in the wind, pollen rising ----------
  var cv = $('.hero-canvas');
  if (cv && cv.getContext) {
    var ctx = cv.getContext('2d'), W = 0, H = 0, dpr = 1, motes = [], px = 0, py = 0, tx = 0, ty = 0, running = true;
    var resize = function () {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      motes = [];
      var n = Math.round(Math.min(70, W / 18));
      for (var i = 0; i < n; i++) motes.push({ x: Math.random() * W, y: Math.random() * H, r: 0.6 + Math.random() * 1.8, v: 0.15 + Math.random() * 0.45, p: Math.random() * 6.28 });
    };
    var draw = function (t) {
      t = t || 0;
      px += (tx - px) * 0.04; py += (ty - py) * 0.04;
      ctx.clearRect(0, 0, W, H);
      var hz = H * 0.5 + py * 10;            // horizon
      var vx = W * (rtl ? 0.28 : 0.72) + px * 30; // vanishing point
      // sun glow on the horizon
      var g = ctx.createRadialGradient(vx, hz, 0, vx, hz, Math.max(W, H) * 0.55);
      g.addColorStop(0, 'rgba(91,185,71,0.18)'); g.addColorStop(0.25, 'rgba(91,185,71,0.07)'); g.addColorStop(1, 'rgba(91,185,71,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.beginPath(); ctx.arc(vx, hz, Math.min(W, H) * 0.06, Math.PI, 0); ctx.fillStyle = 'rgba(91,185,71,0.22)'; ctx.fill();
      // ground
      var gg = ctx.createLinearGradient(0, hz, 0, H);
      gg.addColorStop(0, 'rgba(91,185,71,0.04)'); gg.addColorStop(1, 'rgba(91,185,71,0.14)');
      ctx.fillStyle = gg; ctx.fillRect(0, hz, W, H - hz);
      ctx.strokeStyle = 'rgba(95,104,123,0.15)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, hz); ctx.lineTo(W, hz); ctx.stroke();
      // rows
      var rows = 26, depth = 22;
      for (var r = -rows; r <= rows; r++) {
        var bx = vx + r * (W / rows) * 2.2;  // where the row meets the bottom edge
        ctx.strokeStyle = 'rgba(95,104,123,' + (0.04 + 0.05 * (1 - Math.abs(r) / rows)) + ')';
        ctx.beginPath(); ctx.moveTo(vx, hz); ctx.lineTo(bx, H); ctx.stroke();
        for (var d = 1; d <= depth; d++) {
          var k = Math.pow(d / depth, 2.1);          // 0 at horizon -> 1 at bottom
          var x = vx + (bx - vx) * k, y = hz + (H - hz) * k;
          if (x < -20 || x > W + 20) continue;
          var s = 2 + k * 22, sway = Math.sin(t * 0.0016 + d * 0.5 + r * 0.35) * s * 0.28;
          ctx.strokeStyle = 'rgba(' + (k > 0.6 ? '91,185,71' : '5,150,82') + ',' + (0.15 + k * 0.45) + ')';
          ctx.lineWidth = 0.6 + k * 1.8;
          ctx.beginPath(); ctx.moveTo(x, y);
          ctx.quadraticCurveTo(x + sway * 0.3, y - s * 0.6, x + sway, y - s);
          ctx.moveTo(x, y - s * 0.35); ctx.quadraticCurveTo(x - s * 0.35, y - s * 0.5, x - s * 0.45 + sway * 0.5, y - s * 0.8);
          ctx.moveTo(x, y - s * 0.5); ctx.quadraticCurveTo(x + s * 0.35, y - s * 0.65, x + s * 0.45 + sway * 0.7, y - s * 0.95);
          ctx.stroke();
        }
      }
      // pollen
      for (var i = 0; i < motes.length; i++) {
        var m = motes[i];
        m.y -= m.v; m.x += Math.sin(t * 0.001 + m.p) * 0.3;
        if (m.y < -5) { m.y = H + 5; m.x = Math.random() * W; }
        ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 6.283);
        ctx.fillStyle = 'rgba(91,185,71,' + (0.2 + 0.3 * Math.sin(t * 0.002 + m.p) ** 2) + ')'; ctx.fill();
      }
    };
    var loop = function (t) { if (!running) return; draw(t); requestAnimationFrame(loop); };
    resize();
    window.addEventListener('resize', function () { resize(); if (reduce) draw(0); });
    if (reduce) { draw(0); }
    else {
      var hero = cv.parentElement;
      hero.addEventListener('pointermove', function (e) { var r = hero.getBoundingClientRect(); tx = (e.clientX - r.left) / r.width - 0.5; ty = (e.clientY - r.top) / r.height - 0.5; });
      if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { var vis = en[0].isIntersecting; if (vis && !running) { running = true; requestAnimationFrame(loop); } running = vis; }).observe(hero);
      document.addEventListener('visibilitychange', function () { if (document.hidden) running = false; else if (!running) { running = true; requestAnimationFrame(loop); } });
      requestAnimationFrame(loop);
    }
  }
})();
