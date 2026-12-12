/* BIGAGRI – le hero de l'accueil devient une surface d'eau (aucune dépendance).
   La photo ET le voile blanc sont dessinés en WebGL : la souris / le doigt fait des ondes partout dans le hero,
   et des gouttes tombent d'elles-mêmes. Moins d'animations, économie de données ou pas de WebGL : hero inchangé. */
(function () {
  'use strict';
  var img = document.querySelector('.hero-media');
  if (!img || img.tagName !== 'IMG') return;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  var hero = img.parentElement, rtl = document.documentElement.dir === 'rtl';
  var cv = document.createElement('canvas');
  cv.className = 'hero-water'; cv.setAttribute('aria-hidden', 'true');
  var gl = cv.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return;
  var MAXD = 20;
  var vs = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  var fs = [
    'precision highp float;',
    'uniform sampler2D tex;uniform vec2 res,isz,pos;uniform float t,mode,flip;uniform vec4 drops[' + MAXD + '];',
    // pente de la surface : somme d'anneaux qui s'élargissent et s'amortissent
    'vec2 slope(vec2 px){vec2 g=vec2(0.);',
    ' for(int i=0;i<' + MAXD + ';i++){vec4 d=drops[i];if(d.w<=0.)continue;float age=t-d.z;if(age<0.||age>4.)continue;',
    '  vec2 v=px-d.xy;float rp=length(v)+.001;float x=rp/res.y-age*.26;',
    '  float k=exp(-abs(x)*24.)*exp(-age*1.05)*d.w*smoothstep(0.,.03,age*.26);',
    '  float dh=(120.*cos(x*120.)-24.*sign(x)*sin(x*120.))*k/res.y;',
    '  g+=dh*v/rp;}',
    ' return g*4.;}',
    // voile blanc identique au CSS du site (horizontal sur ordinateur, vertical sur mobile)
    'float veil(vec2 q){',
    ' if(mode>.5){float y=1.-q.y;return y<.6?mix(.93,.86,y/.6):mix(.86,.6,(y-.6)/.4);}',
    ' float x=flip>.5?1.-q.x:q.x;',
    ' if(x<.38)return mix(.97,.9,x/.38);if(x<.68)return mix(.9,.35,(x-.38)/.3);return mix(.35,.05,(x-.68)/.32);}',
    'void main(){vec2 px=gl_FragCoord.xy;vec2 g=slope(px);',
    ' float s=max(res.x/isz.x,res.y/isz.y);vec2 dsz=isz*s;vec2 off=(res-dsz)*vec2(pos.x,1.-pos.y);',
    ' vec2 q=(px+g*res.y*.014)/res;',
    ' vec3 c=texture2D(tex,clamp((px+g*res.y*.014-off)/dsz,0.,1.)).rgb;',
    ' c=mix(c,vec3(1.),veil(q));',
    ' vec3 n=normalize(vec3(-g*7.,1.));float l=dot(n,normalize(vec3(-.45,.55,.7)));',
    ' c*=1.-clamp(.7-l,0.,1.)*.5;',              // creux des vagues : ombre verte douce
    ' c=mix(c,vec3(.36,.72,.28),clamp(.7-l,0.,1.)*.15);',
    ' c+=pow(clamp(l,0.,1.),30.)*.7;',              // crêtes : reflet de lumière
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
  var uRes = U('res'), uIsz = U('isz'), uPos = U('pos'), uT = U('t'), uD = U('drops'), uMode = U('mode'), uFlip = U('flip');
  var drops = new Float32Array(MAXD * 4), di = 0, t0 = performance.now(), last = 0, scale = 1, running = false, inView = true, ready = false;
  var now = function () { return (performance.now() - t0) / 1000; };

  var pic = new Image();
  pic.crossOrigin = 'anonymous';
  pic.onload = function () {
    var tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic); } catch (e) { return; } // photo sans CORS : hero inchangé
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform2f(uIsz, pic.naturalWidth, pic.naturalHeight);
    img.insertAdjacentElement('afterend', cv);
    ready = true; resize();
    requestAnimationFrame(function () { cv.classList.add('is-on'); hero.classList.add('has-water'); });
    // une première goutte pour montrer l'effet
    setTimeout(function () { drop(hero.clientWidth * (rtl ? 0.3 : 0.7), hero.clientHeight * 0.45, 1.2); }, 700);
  };
  pic.src = img.currentSrc || img.src;

  function resize() {
    if (!ready) return;
    scale = Math.min(1.5, window.devicePixelRatio || 1);
    cv.width = Math.round(hero.clientWidth * scale); cv.height = Math.round(hero.clientHeight * scale);
    gl.viewport(0, 0, cv.width, cv.height);
    var op = getComputedStyle(img).objectPosition.split(' ');
    gl.uniform2f(uPos, (parseFloat(op[0]) || 50) / 100, (parseFloat(op[1]) || 50) / 100);
    gl.uniform2f(uRes, cv.width, cv.height);
    gl.uniform1f(uMode, matchMedia('(max-width: 900px)').matches ? 1 : 0);
    gl.uniform1f(uFlip, rtl ? 1 : 0);
    draw();
  }
  function drop(x, y, s) { if (!ready) return; var o = di * 4; drops[o] = x * scale; drops[o + 1] = cv.height - y * scale; drops[o + 2] = now(); drops[o + 3] = s; di = (di + 1) % MAXD; start(); }
  function draw() { gl.uniform1f(uT, now()); gl.uniform4fv(uD, drops); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  function busy() { var t = now(); for (var i = 0; i < MAXD; i++) if (drops[i * 4 + 3] > 0 && t - drops[i * 4 + 2] < 4.1) return true; return false; }
  function loop() { draw(); if (busy() && inView && !document.hidden) requestAnimationFrame(loop); else { running = false; draw(); } }
  function start() { if (!running && inView) { running = true; requestAnimationFrame(loop); } }

  window.addEventListener('resize', resize);
  hero.addEventListener('pointermove', function (e) {
    var t = now(); if (t - last < 0.06) return; last = t;
    var r = hero.getBoundingClientRect(); drop(e.clientX - r.left, e.clientY - r.top, 0.45);
  });
  hero.addEventListener('pointerdown', function (e) { var r = hero.getBoundingClientRect(); drop(e.clientX - r.left, e.clientY - r.top, 1.3); });
  // des gouttes tombent d'elles-mêmes, partout dans le hero
  setInterval(function () {
    if (!inView || document.hidden || !ready) return;
    drop(hero.clientWidth * Math.random(), hero.clientHeight * (0.1 + Math.random() * 0.85), 0.8);
  }, 1500);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; if (inView) start(); }).observe(hero);
})();
