/* BIGAGRI – effets "vivants" de la page d'accueil (aucune dépendance).
   1) Hero : la photo devient une surface d'eau ; la souris / le doigt fait des ondes, et des gouttes tombent seules.
   2) Section "De la graine à la récolte" : un plant de tomate pousse au fil du défilement, avec le bon produit à chaque stade.
   Rien ne s'active si l'utilisateur a demandé moins d'animations ; sans WebGL, la photo reste simplement fixe. */
(function () {
  'use strict';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  var rtl = document.documentElement.dir === 'rtl';

  /* ---------------- 1. Hero : eau vivante sur la photo ---------------- */
  function water() {
    var img = document.querySelector('.hero-media');
    if (!img || img.tagName !== 'IMG' || reduce || saveData) return;
    var hero = img.parentElement;
    var cv = document.createElement('canvas');
    cv.className = 'hero-water'; cv.setAttribute('aria-hidden', 'true');
    var gl = cv.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: false });
    if (!gl) return;
    var MAXD = 16;
    var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
    var fs = [
      'precision mediump float;',
      'uniform sampler2D tex;uniform vec2 res,isz,pos;uniform float t;uniform vec4 drops[' + MAXD + '];',
      'vec2 slope(vec2 px){vec2 g=vec2(0.);',
      ' for(int i=0;i<' + MAXD + ';i++){vec4 d=drops[i];if(d.w<=0.)continue;float age=t-d.z;if(age<0.||age>3.5)continue;',
      '  vec2 v=px-d.xy;float rp=length(v)+.001;float x=rp/res.y-age*.28;',
      '  float k=exp(-abs(x)*22.)*exp(-age*1.25)*d.w*smoothstep(0.,.03,age*.28);',
      '  float dh=(90.*cos(x*90.)-22.*sign(x)*sin(x*90.))*k/res.y;',
      '  g+=dh*v/rp;}',
      ' return g*4.;}',
      'void main(){vec2 px=gl_FragCoord.xy;',
      ' vec2 g=slope(px);',
      ' float s=max(res.x/isz.x,res.y/isz.y);vec2 dsz=isz*s;vec2 off=(res-dsz)*vec2(pos.x,1.-pos.y);',
      ' vec2 uv=(px+g*res.y*.015-off)/dsz;',
      ' vec3 c=texture2D(tex,clamp(uv,0.,1.)).rgb;',
      ' float l=clamp(dot(normalize(vec3(-g*6.,1.)),normalize(vec3(-.4,.6,.7))),0.,1.);',
      ' c+=pow(l,40.)*.35+g.x*.6;',
      ' gl_FragColor=vec4(c,1.);}'
    ].join('\n');
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; }
    var a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, fs);
    if (!a || !b) return;
    var pr = gl.createProgram(); gl.attachShader(pr, a); gl.attachShader(pr, b); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(pr, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var U = function (n) { return gl.getUniformLocation(pr, n); };
    var uRes = U('res'), uIsz = U('isz'), uPos = U('pos'), uT = U('t'), uD = U('drops');
    var drops = new Float32Array(MAXD * 4), di = 0, t0 = performance.now(), last = 0, scale = 1, running = false, inView = true;
    var now = function () { return (performance.now() - t0) / 1000; };
    var pic = new Image();
    pic.crossOrigin = 'anonymous';
    pic.decoding = 'async';
    pic.onload = function () {
      var tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); } catch (e) { return; } // image sans CORS : on garde la photo fixe
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform2f(uIsz, pic.naturalWidth, pic.naturalHeight);
      img.insertAdjacentElement('afterend', cv);
      resize(); start();
      requestAnimationFrame(function () { cv.classList.add('is-on'); });
    };
    pic.src = img.currentSrc || img.src;
    function resize() {
      scale = Math.min(1.5, window.devicePixelRatio || 1);
      cv.width = Math.round(hero.clientWidth * scale); cv.height = Math.round(hero.clientHeight * scale);
      gl.viewport(0, 0, cv.width, cv.height);
      var op = getComputedStyle(img).objectPosition.split(' ');
      gl.uniform2f(uPos, (parseFloat(op[0]) || 50) / 100, (parseFloat(op[1]) || 50) / 100);
      gl.uniform2f(uRes, cv.width, cv.height);
      draw();
    }
    function drop(x, y, s) { var o = di * 4; drops[o] = x * scale; drops[o + 1] = cv.height - y * scale; drops[o + 2] = now(); drops[o + 3] = s; di = (di + 1) % MAXD; start(); }
    function draw() { gl.uniform1f(uT, now()); gl.uniform4fv(uD, drops); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    function busy() { var t = now(); for (var i = 0; i < MAXD; i++) if (drops[i * 4 + 3] > 0 && t - drops[i * 4 + 2] < 3.6) return true; return false; }
    function loop() { draw(); if (busy() && inView && !document.hidden) requestAnimationFrame(loop); else running = false; }
    function start() { if (!running && inView) { running = true; requestAnimationFrame(loop); } }
    window.addEventListener('resize', function () { if (cv.isConnected) resize(); });
    hero.addEventListener('pointermove', function (e) {
      var t = now(); if (t - last < 0.07) return; last = t;
      var r = hero.getBoundingClientRect(); drop(e.clientX - r.left, e.clientY - r.top, 0.35);
    });
    hero.addEventListener('pointerdown', function (e) { var r = hero.getBoundingClientRect(); drop(e.clientX - r.left, e.clientY - r.top, 1); });
    // des gouttes tombent d'elles-mêmes, côté photo (comme un goutte-à-goutte)
    setInterval(function () {
      if (!inView || document.hidden || !cv.isConnected) return;
      var w = hero.clientWidth, h = hero.clientHeight, side = rtl ? 0 : 0.45;
      drop(w * (side + Math.random() * 0.55), h * (0.15 + Math.random() * 0.75), 0.7);
    }, 1600);
    if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; if (inView) start(); }).observe(hero);
  }

  /* ---------------- 2. Plant de tomate qui pousse ---------------- */
  function grow() {
    var sec = document.querySelector('[data-grow]');
    if (!sec) return;
    var svg = sec.querySelector('.grow-plant');
    var NS = 'http://www.w3.org/2000/svg';
    var mk = function (tag, at, par) { var e = document.createElementNS(NS, tag); for (var k in at) e.setAttribute(k, at[k]); if (par) par.appendChild(e); return e; };
    function leaflet(len, w, seed) {
      var pts = [], N = 34, i, u, th, x, r;
      for (i = 0; i <= N; i++) { u = i / N; th = u * Math.PI; x = len * (1 - Math.cos(th)) / 2; r = w * Math.pow(Math.sin(th), 0.8) * (1 - 0.25 * u); r *= 1 + 0.13 * Math.sin(i * 2.1 + seed) * (i % 2 ? 1 : -0.4); pts.push(x.toFixed(1) + ' ' + (-r).toFixed(1)); }
      for (i = N; i >= 0; i--) { u = i / N; th = u * Math.PI; x = len * (1 - Math.cos(th)) / 2; r = w * Math.pow(Math.sin(th), 0.8) * (1 - 0.25 * u); r *= 1 + 0.13 * Math.sin(i * 1.7 + seed * 2) * (i % 2 ? 1 : -0.4); pts.push(x.toFixed(1) + ' ' + (r * 0.92).toFixed(1)); }
      return 'M' + pts.join('L') + 'Z';
    }
    function compound(par, x, y, ang, L, a, dark) {
      var fill = 'url(#gp-' + (dark ? 'leaf2' : 'leaf') + ')';
      var g = mk('g', { 'class': 'gp-pop', 'data-a': a, 'data-ox': x, 'data-oy': y }, par);
      var inner = mk('g', { transform: 'translate(' + x + ' ' + y + ') rotate(' + ang + ')' }, g);
      mk('path', { d: 'M0 0 Q' + L * 0.5 + ' ' + (-L * 0.08) + ' ' + L + ' ' + L * 0.12, stroke: '#3f8a30', 'stroke-width': 3, fill: 'none', 'stroke-linecap': 'round' }, inner);
      [[0.28, 0.5, 58], [0.55, 0.62, 50], [0.8, 0.5, 42]].forEach(function (q, i) {
        var t = q[0], s = q[1], deg = q[2], px = L * t, py = L * 0.12 * t * t - L * 0.16 * t * (1 - t);
        [-1, 1].forEach(function (side) {
          var lg = mk('g', { transform: 'translate(' + px + ' ' + py + ') rotate(' + (side * deg + (side > 0 ? 8 : -4)) + ')' }, inner);
          mk('path', { d: leaflet(L * 0.48 * s + 8, L * 0.2 * s + 4, i * 3 + side), fill: fill }, lg);
          mk('path', { d: 'M2 0 L' + (L * 0.48 * s + 8) * 0.85 + ' 0', stroke: '#9fd27f', 'stroke-width': 0.8, opacity: 0.6 }, lg);
          var sl = mk('g', { transform: 'translate(' + L * 0.06 + ' 0) rotate(' + side * 35 + ')' }, lg);
          mk('path', { d: leaflet(L * 0.14, L * 0.06, i + 5), fill: fill }, sl);
        });
      });
      var tg = mk('g', { transform: 'translate(' + L + ' ' + L * 0.12 + ') rotate(10)' }, inner);
      mk('path', { d: leaflet(L * 0.42, L * 0.17, 9), fill: fill }, tg);
      mk('path', { d: 'M2 0 L' + L * 0.3 + ' 0', stroke: '#9fd27f', 'stroke-width': 0.8, opacity: 0.6 }, tg);
    }
    function flower(par, x, y, a, rot) {
      var g = mk('g', { 'class': 'gp-pop', 'data-a': a, 'data-ox': x, 'data-oy': y }, par);
      var f = mk('g', { transform: 'translate(' + x + ' ' + y + ') rotate(' + rot + ')' }, g);
      for (var i = 0; i < 6; i++) mk('path', { d: 'M0 0 Q3 -5 0 -13 Q-3 -5 0 0Z', fill: '#f6d02f', stroke: '#e0b419', 'stroke-width': 0.5, transform: 'rotate(' + i * 60 + ')' }, f);
      mk('circle', { r: 3, fill: '#e9a90f' }, f);
    }
    function fruit(par, sx, sy, x, y, r, a) {
      var g = mk('g', { 'class': 'gp-pop gp-fruit', 'data-a': a, 'data-ox': x, 'data-oy': y - r }, par);
      mk('path', { d: 'M' + sx + ' ' + sy + ' Q' + (sx + x) / 2 + ' ' + (Math.min(sy, y - r) - 10) + ' ' + x + ' ' + (y - r + 2), stroke: '#4a8f35', 'stroke-width': 2.4, fill: 'none' }, g);
      var body = 'M' + x + ' ' + (y - r * 0.92) + ' C' + (x + r * 0.55) + ' ' + (y - r * 1.05) + ' ' + (x + r * 1.05) + ' ' + (y - r * 0.55) + ' ' + (x + r) + ' ' + y +
        ' C' + (x + r * 0.98) + ' ' + (y + r * 0.62) + ' ' + (x + r * 0.5) + ' ' + (y + r * 0.95) + ' ' + x + ' ' + (y + r * 0.92) +
        ' C' + (x - r * 0.5) + ' ' + (y + r * 0.95) + ' ' + (x - r * 0.98) + ' ' + (y + r * 0.62) + ' ' + (x - r) + ' ' + y +
        ' C' + (x - r * 1.05) + ' ' + (y - r * 0.55) + ' ' + (x - r * 0.55) + ' ' + (y - r * 1.05) + ' ' + x + ' ' + (y - r * 0.92) + 'Z';
      mk('path', { d: body, fill: 'url(#gp-green)' }, g);
      mk('path', { d: body, fill: 'url(#gp-red)', 'class': 'gp-red', opacity: 0 }, g);
      mk('ellipse', { cx: x - r * 0.38, cy: y - r * 0.4, rx: r * 0.22, ry: r * 0.13, fill: '#fff', opacity: 0.55, transform: 'rotate(-30 ' + (x - r * 0.38) + ' ' + (y - r * 0.4) + ')' }, g);
      var c = mk('g', { transform: 'translate(' + x + ' ' + (y - r * 0.88) + ')' }, g);
      for (var i = 0; i < 5; i++) mk('path', { d: 'M0 0 Q2.5 -1 1 9 Q-1.5 4 0 0Z', fill: '#3e8a2c', transform: 'rotate(' + (i * 72 + 90) + ') scale(' + r / 20 + ')' }, c);
    }
    var back = svg.querySelector('.gp-back'), front = svg.querySelector('.gp-front');
    compound(back, 200, 470, 200, 80, 0.26, true);
    compound(front, 201, 430, -18, 92, 0.31);
    compound(back, 199, 385, 195, 96, 0.36, true);
    compound(front, 198, 330, -25, 88, 0.42);
    compound(front, 199, 280, 205, 78, 0.47);
    compound(back, 201, 235, -30, 64, 0.52, true);
    compound(front, 200, 190, 210, 48, 0.56);
    flower(front, 200, 168, 0.6, 0); flower(front, 214, 180, 0.63, 30); flower(front, 140, 262, 0.65, -20); flower(front, 262, 214, 0.67, 15);
    fruit(front, 199, 345, 158, 388, 24, 0.74);
    fruit(front, 199, 345, 184, 412, 20, 0.77);
    fruit(front, 200, 300, 246, 352, 28, 0.8);
    fruit(front, 200, 250, 234, 282, 19, 0.83);
    fruit(front, 199, 240, 166, 292, 17, 0.85);

    var lines = [].slice.call(svg.querySelectorAll('.gp-draw'));
    var pops = [].slice.call(svg.querySelectorAll('.gp-pop'));
    var seed = svg.querySelector('.gp-seed');
    var steps = [].slice.call(sec.querySelectorAll('.grow-step'));
    var bar = sec.querySelector('.grow-bar i');
    var clamp = function (v) { return v < 0 ? 0 : v > 1 ? 1 : v; };
    lines.forEach(function (p) { var L = p.getTotalLength(); p.style.strokeDasharray = L; p.dataset.l = L; });
    pops.forEach(function (el) { el.style.transformOrigin = el.dataset.ox + 'px ' + el.dataset.oy + 'px'; el.style.transformBox = 'view-box'; });

    function paint(p) {
      lines.forEach(function (el) { var a = +el.dataset.a, b = +el.dataset.b; el.style.strokeDashoffset = el.dataset.l * (1 - clamp((p - a) / (b - a))); });
      pops.forEach(function (el) { var k = clamp((p - el.dataset.a) / 0.07); el.style.transform = 'scale(' + k + ')'; });
      var ripe = clamp((p - 0.8) / 0.12);
      sec.querySelectorAll('.gp-red').forEach(function (r) { r.setAttribute('opacity', ripe); });
      seed.style.opacity = 1 - clamp(p / 0.18);
    }
    if (reduce) { paint(1); return; }   // moins d'animations : plant adulte, étapes en liste

    sec.classList.add('grow-on');
    var cur = -1;
    function onScroll() {
      var r = sec.getBoundingClientRect();
      var p = clamp(-r.top / Math.max(1, r.height - innerHeight));
      paint(p);
      var i = Math.min(steps.length - 1, Math.floor(p * steps.length));
      if (i !== cur) { steps.forEach(function (s, j) { s.classList.toggle('is-on', j === i); }); cur = i; }
      bar.style.width = (p * 100) + '%';
    }
    var ticking = false;
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(function () { ticking = false; onScroll(); }); } }, { passive: true });
    window.addEventListener('resize', onScroll);
    onScroll();
  }

  water();
  grow();
})();
