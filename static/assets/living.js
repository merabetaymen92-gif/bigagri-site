/* BIGAGRI – section cinéma "De la graine à la récolte" (aucune dépendance).
   Une vidéo réaliste (générée par IA) découpée en images : le défilement fait avancer la vidéo image par image,
   le titre apparaît mot à mot, puis chaque stade de culture s'affiche avec son produit.
   Moins d'animations demandé ou économie de données : dernière image fixe et étapes en liste. */
(function () {
  'use strict';
  var sec = document.querySelector('[data-cine]');
  if (!sec) return;
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  if (reduce || saveData) return;

  var N = +sec.dataset.frames, base = sec.dataset.base, media = sec.querySelector('.cine-media');
  var cv = document.createElement('canvas'), ctx = cv.getContext('2d');
  cv.setAttribute('aria-hidden', 'true');
  media.appendChild(cv);
  var frames = new Array(N), loaded = 0, started = false, cur = -1, want = 0;
  var steps = [].slice.call(sec.querySelectorAll('.cine-step'));
  var bars = [].slice.call(sec.querySelectorAll('.cine-rail b'));
  var name = function (i) { return base + ('00' + (i + 1)).slice(-3) + '.webp'; };
  var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };

  sec.classList.add('is-on');

  function load() {
    if (started) return; started = true;
    // d'abord 1 image sur 8 (aperçu rapide), puis le reste
    var order = [], i;
    for (i = 0; i < N; i += 8) order.push(i);
    for (i = 0; i < N; i++) if (i % 8) order.push(i);
    var next = 0, active = 0;
    function pump() {
      while (active < 6 && next < order.length) {
        (function (k) {
          var im = new Image(); active++;
          im.decoding = 'async';
          im.onload = function () { frames[k] = im; loaded++; active--; if (loaded === 1) media.classList.add('is-live'); if (Math.abs(k - want) < 9) draw(want, true); pump(); };
          im.onerror = function () { active--; pump(); };
          im.src = name(k);
        })(order[next++]);
      }
    }
    pump();
  }

  function size() {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(media.clientWidth * dpr); cv.height = Math.round(media.clientHeight * dpr);
    cur = -1; draw(want, true);
  }
  function nearest(i) { for (var d = 0; d < N; d++) { if (frames[i - d]) return i - d; if (frames[i + d]) return i + d; } return -1; }
  function draw(i, force) {
    var k = nearest(i);
    if (k < 0 || (k === cur && !force)) return;
    cur = k;
    var im = frames[k], W = cv.width, H = cv.height, s = Math.max(W / im.naturalWidth, H / im.naturalHeight);
    var w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.drawImage(im, (W - w) / 2, (H - h) / 2, w, h);
  }

  var lastStep = -1;
  function update() {
    var r = sec.getBoundingClientRect(), vh = innerHeight;
    if (r.top < vh * 2.5 && r.bottom > -vh) load();
    var p = clamp(-r.top / Math.max(1, r.height - vh));
    sec.classList.toggle('in', r.top < vh * 0.6);
    // 0 → 0.12 : titre ; 0.12 → 1 : 5 stades. La vidéo couvre tout le parcours.
    // la vidéo pousse vite au début : chaque stade reçoit sa portion de vidéo (en secondes sur 7,95 s)
    var KEYS = [[0, 0], [0.12, 0.3], [0.292, 1], [0.464, 2], [0.636, 3], [0.808, 3.8], [1, 7.95]], sec_ = 0;
    for (var j = 1; j < KEYS.length; j++) if (p <= KEYS[j][0]) { var a = KEYS[j - 1], b = KEYS[j]; sec_ = a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]); break; }
    want = Math.min(N - 1, Math.round(sec_ / 7.95 * (N - 1)));
    draw(want);
    sec.classList.toggle('past-head', p > 0.12);
    var q = clamp((p - 0.12) / 0.86), n = steps.length;
    var si = p <= 0.12 ? -1 : Math.min(n - 1, Math.floor(q * n));
    if (si !== lastStep) { steps.forEach(function (s, j) { s.classList.toggle('is-on', j === si); }); lastStep = si; }
    bars.forEach(function (b, j) { b.style.setProperty('--f', clamp(q * n - j).toFixed(3)); });
  }
  var ticking = false;
  window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; update(); }); } }, { passive: true });
  window.addEventListener('resize', function () { size(); update(); });
  size(); update();
})();
