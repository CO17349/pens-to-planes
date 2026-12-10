/* Pens To Planes — demo: Mission 07, projectile range.
   Predict, launch, score, earn XP. Self-contained classic script, no dependencies. */
(function () {
  'use strict';
  var host = document.getElementById('demo-mission');
  if (!host) return;

  var FROZEN = false;
  try { FROZEN = new URLSearchParams(location.search).has('t'); } catch (e) {}
  var RM = false;
  try { RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var STATIC = FROZEN || RM;

  var V = 30, G = 9.8, CAP = 500, BASE_TOTAL = 3 * CAP + 320; /* level 4, 320 / 500 */
  var A_MIN = 15, A_MAX = 75;
  var FLIGHT_MS = 1600;

  function rad(d) { return d * Math.PI / 180; }
  function range(a) { return V * V * Math.sin(2 * rad(a)) / G; }
  function heightAt(a, x) { var c = Math.cos(rad(a)); return x * Math.tan(rad(a)) - G * x * x / (2 * V * V * c * c); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function easeFlight(t) { return .5 - Math.cos(Math.PI * t) / 2; }
  function fmt(n) { return (Math.round(n * 10) / 10).toFixed(1); }

  /* ---------------------------------------------------------------- DOM */
  var MARKS = {
    first: '<path d="M6 24 Q16 -2 26 24" pathLength="1"/><path d="M4 24.5 H28" pathLength="1"/>',
    five: '<circle cx="16" cy="16" r="10" pathLength="1"/><circle cx="16" cy="16" r="4.5" pathLength="1"/><path d="M16 3 V29" pathLength="1"/><path d="M3 16 H29" pathLength="1"/>',
    three: '<path d="M4 25.5 H28" pathLength="1"/><path d="M9 25 V18" pathLength="1"/><path d="M16 25 V12" pathLength="1"/><path d="M23 25 V6" pathLength="1"/>',
    level: '<path d="M8 15 L16 7 L24 15" pathLength="1"/><path d="M8 22 L16 14 L24 22" pathLength="1"/><path d="M8 27 H24" pathLength="1"/>'
  };
  var BADGES = [
    { id: 'first', name: 'First launch' },
    { id: 'five', name: 'Within 5 m' },
    { id: 'three', name: 'Three close in a row' },
    { id: 'level', name: 'Level 5' }
  ];
  var sq = ''; for (var i = 0; i < 7; i++) sq += '<i></i>';
  var bl = BADGES.map(function (b) {
    return '<li class="dm-badge" data-b="' + b.id + '"><svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">' +
      '<rect class="dm-fr" x=".5" y=".5" width="31" height="31"/><g class="dm-mk">' + MARKS[b.id] + '</g></svg>' +
      '<span><b>' + b.name + '</b><em>Locked</em></span></li>';
  }).join('');

  var root = document.createElement('div');
  root.className = 'dm' + (STATIC ? ' dm-static' : '');
  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', 'Mission 07, projectile range. Predict where the projectile lands, launch it, and earn XP.');
  root.innerHTML =
    '<div class="dm-head">' +
      '<p class="dm-lab dm-title"><b>Mission 07</b> <span>&middot; Projectile range</span></p>' +
      '<div class="dm-meta">' +
        '<p class="dm-lab dm-level">Level <span data-r="lvl">4</span></p>' +
        '<div class="dm-xp" aria-label="Experience"><span class="dm-bar"><i data-r="bar"></i></span><span class="dm-xpn" data-r="xp">320</span><span class="dm-lab">/ 500 XP</span></div>' +
        '<div class="dm-streak"><span class="dm-sq" data-r="sq" aria-hidden="true">' + sq + '</span><span class="dm-lab">Streak <span data-r="days">5</span> days</span></div>' +
      '</div>' +
    '</div>' +
    '<div class="dm-stage" data-r="stage">' +
      '<canvas class="dm-cv" data-r="cv" aria-hidden="true"></canvas>' +
      '<div class="dm-handle" data-r="handle" tabindex="0" role="slider" aria-label="Your prediction of the landing distance, in metres" aria-valuemin="0" aria-valuemax="100" aria-valuenow="78" aria-valuetext="78 metres"></div>' +
    '</div>' +
    '<div class="dm-ctrl">' +
      '<div class="dm-cell dm-cell--a">' +
        '<label class="dm-lab" for="dm-angle">Launch angle</label>' +
        '<div class="dm-row"><input class="dm-range" id="dm-angle" data-r="range" type="range" min="' + A_MIN + '" max="' + A_MAX + '" step="1" value="42" aria-label="Launch angle in degrees">' +
        '<span class="dm-val" data-r="aval">42&deg;</span></div>' +
      '</div>' +
      '<div class="dm-cell dm-cell--p">' +
        '<span class="dm-lab">Your prediction</span>' +
        '<div class="dm-row"><span class="dm-val" data-r="pval">78<small>m</small></span><span class="dm-hint">Drag the marker</span></div>' +
      '</div>' +
      '<button class="dm-go" type="button" data-r="go" aria-label="Launch the projectile">Launch<span aria-hidden="true">&rarr;</span></button>' +
    '</div>' +
    '<div class="dm-res" data-r="res" aria-live="polite">' +
      '<p class="dm-fb" data-r="fb">Set the angle. Commit to a prediction. Launch.</p>' +
      '<p class="dm-out"><span class="dm-lab" data-r="stats">v&#8320; 30 m/s &middot; g 9.8 m/s&sup2;</span><span class="dm-gain" data-r="gain">+0 XP</span></p>' +
    '</div>' +
    '<ul class="dm-badges" aria-label="Badges">' + bl + '</ul>';
  host.appendChild(root);

  var R = {};
  Array.prototype.forEach.call(root.querySelectorAll('[data-r]'), function (n) { R[n.getAttribute('data-r')] = n; });
  var squares = R.sq.children;
  var badgeEls = {};
  Array.prototype.forEach.call(root.querySelectorAll('.dm-badge'), function (n) { badgeEls[n.getAttribute('data-b')] = n; });
  var cv = R.cv, ctx = cv.getContext('2d');

  /* ---------------------------------------------------------------- state */
  var S = {
    angle: 42, pred: 78,
    total: BASE_TOTAL, shown: BASE_TOTAL,
    streak: 5, launched: false, closeRun: 0,
    badges: {},
    flight: null,        /* {angle, R, s, t, auto, done} */
    ghosts: [],          /* previous angles */
    hot: null,           /* 'pred' | 'angle' while being adjusted */
    dragging: false, focusP: false
  };
  var tweens = [];
  var visible = false, running = false, lastT = 0;
  var auto = { on: !STATIC, phase: 'wait', t: 0, dur: 900, from: null, to: null, k: 0 };
  var OFFS = [-1, 6, -14, 3, 27, -0.5, -9, 17, 1.5, -24];

  function colors() {
    var cs = getComputedStyle(root);
    function v(n, d) { var x = cs.getPropertyValue(n).trim(); return x || d; }
    return {
      ink: v('--ink', '#1B3B6F'), gr: v('--graphite', '#2A2D34'), verm: v('--verm', '#D95D39'),
      soft: v('--soft', 'rgba(42,45,52,.64)'), faint: v('--faint', 'rgba(42,45,52,.42)'),
      rule: v('--rule', 'rgba(27,59,111,.22)'), hair: v('--hair', 'rgba(27,59,111,.10)'),
      vellum: v('--vellum', '#F7F5F0'),
      mono: v('--mono', '"IBM Plex Mono", monospace'), serif: v('--serif', '"Newsreader", serif')
    };
  }
  var C = colors();

  /* ---------------------------------------------------------------- canvas geometry */
  var W = 0, H = 0, DPR = 1, geo = null;
  function layout() {
    var r = cv.getBoundingClientRect();
    W = Math.max(200, Math.round(r.width)); H = Math.max(120, Math.round(r.height));
    DPR = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    var narrow = W < 520;
    var padL = narrow ? 26 : 34, padR = narrow ? 12 : 16;
    var top = narrow ? 34 : 36, gy = H - (narrow ? 28 : 30);
    geo = { narrow: narrow, x0: padL, x1: W - padR, gy: gy, top: top,
      sx: (W - padL - padR) / 100, sy: (gy - top) / 45 };
  }
  function X(m) { return geo.x0 + m * geo.sx; }
  function Y(h) { return geo.gy - h * geo.sy; }

  function font(px, fam) { ctx.font = px + 'px ' + fam; }
  function track(em) { if ('letterSpacing' in ctx) ctx.letterSpacing = em; }

  function draw() {
    if (!geo) return;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'butt';
    var g = geo, i;

    /* vertical (height) axis */
    ctx.strokeStyle = C.rule; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(g.x0 + .5, g.gy); ctx.lineTo(g.x0 + .5, g.top - 6); ctx.stroke();
    font(10, C.mono); track('0.04em'); ctx.fillStyle = C.faint; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (i = 10; i <= 40; i += 10) {
      var yy = Math.round(Y(i)) + .5;
      ctx.beginPath(); ctx.moveTo(g.x0 - 3, yy); ctx.lineTo(g.x0 + .5, yy); ctx.stroke();
      if (i % 20 === 0) ctx.fillText(String(i), g.x0 - 6, yy);
      ctx.save(); ctx.strokeStyle = C.hair; ctx.setLineDash([1, 5]);
      ctx.beginPath(); ctx.moveTo(g.x0 + 4, yy); ctx.lineTo(g.x1, yy); ctx.stroke(); ctx.restore();
    }

    /* ground axis */
    var gyy = Math.round(g.gy) + .5;
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(g.x0, gyy); ctx.lineTo(g.x1, gyy); ctx.stroke();
    for (i = 0; i <= 100; i += 2) {
      var tx = Math.round(X(i)) + .5, len = i % 10 === 0 ? 6 : 3;
      ctx.strokeStyle = i % 10 === 0 ? C.ink : C.rule;
      if (g.narrow && i % 10 !== 0 && i % 4 !== 0) continue;
      ctx.beginPath(); ctx.moveTo(tx, gyy); ctx.lineTo(tx, gyy + len); ctx.stroke();
    }
    font(g.narrow ? 10 : 10.5, C.mono); track('0.06em'); ctx.fillStyle = C.soft; ctx.textBaseline = 'top';
    for (i = 0; i <= 100; i += 20) {
      ctx.textAlign = i === 0 ? 'left' : i === 100 ? 'right' : 'center';
      var lab = i === 100 ? '100 m' : String(i);
      ctx.fillText(lab, i === 0 ? X(0) - 1 : i === 100 ? X(100) + 1 : X(i), gyy + 10);
    }
    /* ground hatch at the origin */
    ctx.strokeStyle = C.rule;
    for (i = 0; i < 4; i++) { var hx = g.x0 - 10 + i * 5; ctx.beginPath(); ctx.moveTo(hx + 5, gyy + 1); ctx.lineTo(hx, gyy + 6); ctx.stroke(); }

    /* headline readouts */
    font(10.5, C.mono); track('0.08em'); ctx.textBaseline = 'alphabetic';
    var f = S.flight;
    ctx.fillStyle = C.faint; ctx.textAlign = 'left';
    var ratio = g.sy / g.sx;
    var left = 'V₀ 30 M/S · G 9.8 M/S²';
    if (!g.narrow && Math.abs(ratio - 1) > .12) left += ' · HEIGHTS ×' + ratio.toFixed(2);
    if (!(g.narrow && f && !f.done)) ctx.fillText(left, g.x0 + 10, 16);
    ctx.textAlign = g.narrow ? 'left' : 'right';
    if (f && !(g.narrow && f.done)) {
      var xm = f.R * f.s, ym = Math.max(0, heightAt(f.angle, xm)), tt = f.T * f.s;
      ctx.fillStyle = f.done ? C.soft : C.verm;
      ctx.fillText('T ' + tt.toFixed(2) + ' S   X ' + fmt(xm) + '   Y ' + fmt(ym), g.narrow ? g.x0 + 10 : g.x1, 16);
    } else if (!g.narrow) {
      ctx.fillText('R = V² SIN 2θ / G', g.x1, 16);
    }

    /* ghost trails from earlier attempts */
    for (i = 0; i < S.ghosts.length; i++) {
      var ga = S.ghosts[i], gr = range(ga);
      if (f && Math.abs(f.angle - ga) < .5) continue;
      ctx.strokeStyle = 'rgba(27,59,111,' + (0.18 + i * 0.08) + ')'; ctx.setLineDash([1, 4]);
      ctx.beginPath();
      for (var k = 0; k <= 60; k++) { var gxm = gr * k / 60, gyv = Y(Math.max(0, heightAt(ga, gxm))); if (k) ctx.lineTo(X(gxm), gyv); else ctx.moveTo(X(gxm), gyv); }
      ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(27,59,111,' + (0.22 + i * 0.08) + ')';
      ctx.beginPath(); ctx.moveTo(Math.round(X(gr)) + .5, gyy - 4); ctx.lineTo(Math.round(X(gr)) + .5, gyy); ctx.stroke();
    }

    /* prediction marker */
    var px = Math.round(X(S.pred)) + .5, pTop = g.top + 4;
    var pActive = S.dragging || S.focusP || S.hot === 'pred';
    ctx.strokeStyle = pActive ? C.ink : 'rgba(27,59,111,.55)'; ctx.lineWidth = 1;
    ctx.setLineDash([2, 3]);
    ctx.beginPath(); ctx.moveTo(px, gyy - 5); ctx.lineTo(px, pTop); ctx.stroke(); ctx.setLineDash([]);
    font(10.5, C.mono); track('0.08em'); ctx.textBaseline = 'alphabetic';
    var plab = 'PREDICTION ' + Math.round(S.pred) + ' M';
    var pw = ctx.measureText(plab).width;
    var leftSide = px + 6 + pw > g.x1;
    ctx.textAlign = leftSide ? 'right' : 'left';
    ctx.fillStyle = pActive ? C.ink : C.soft;
    ctx.fillText(plab, leftSide ? px - 6 : px + 6, pTop + 8);
    ctx.beginPath(); ctx.moveTo(px - 3, pTop); ctx.lineTo(px + 3, pTop); ctx.stroke();
    /* handle */
    ctx.fillStyle = pActive ? C.ink : C.vellum; ctx.strokeStyle = C.ink;
    ctx.fillRect(px - 4.5, gyy - 4.5, 9, 9); ctx.strokeRect(px - 4, gyy - 4, 8, 8);

    /* launcher: pivot, arrow along the drawn initial tangent, angle arc */
    var ox = g.x0 + .5, oy = gyy;
    var dx = Math.cos(rad(S.angle)) * g.sx, dy = Math.sin(rad(S.angle)) * g.sy;
    var sa = Math.atan2(dy, dx), L = g.narrow ? 34 : 44;
    var ax = ox + Math.cos(sa) * L, ay = oy - Math.sin(sa) * L;
    ctx.strokeStyle = C.ink; ctx.lineWidth = 1.25;
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ax, ay); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(ax - Math.cos(sa - .38) * 7, ay + Math.sin(sa - .38) * 7); ctx.lineTo(ax, ay);
    ctx.lineTo(ax - Math.cos(sa + .38) * 7, ay + Math.sin(sa + .38) * 7); ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ox, oy, g.narrow ? 16 : 20, -sa, 0); ctx.stroke();
    ctx.fillStyle = C.vellum; ctx.beginPath(); ctx.arc(ox, oy, 2.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    var rr = g.narrow ? 25 : 30;
    ctx.font = 'italic ' + (g.narrow ? 13 : 14) + 'px ' + C.serif; track('0px');
    ctx.fillStyle = C.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('θ', ox + Math.cos(sa / 2) * rr, oy - Math.sin(sa / 2) * rr);

    /* flight */
    if (f) {
      var N = 64, upto = f.s * N;
      ctx.fillStyle = f.done ? 'rgba(217,93,57,.7)' : C.verm;
      for (k = 1; k <= upto; k++) {
        var xk = f.R * k / N;
        ctx.beginPath(); ctx.arc(X(xk), Y(heightAt(f.angle, xk)), 1.15, 0, Math.PI * 2); ctx.fill();
      }
      var bx = X(f.R * f.s), by = Y(Math.max(0, heightAt(f.angle, f.R * f.s)));
      if (!f.done) {
        ctx.strokeStyle = C.verm; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(bx, by, 7, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = C.verm; ctx.beginPath(); ctx.arc(bx, by, 3.2, 0, Math.PI * 2); ctx.fill();
        /* drop line to the ground: where it would read now */
        ctx.strokeStyle = 'rgba(217,93,57,.35)'; ctx.setLineDash([1, 3]);
        ctx.beginPath(); ctx.moveTo(Math.round(bx) + .5, by + 8); ctx.lineTo(Math.round(bx) + .5, gyy - 1); ctx.stroke(); ctx.setLineDash([]);
      } else {
        var lx = Math.round(X(f.R)) + .5;
        ctx.strokeStyle = C.verm; ctx.lineWidth = 1.25;
        ctx.beginPath(); ctx.moveTo(lx, gyy - 9); ctx.lineTo(lx, gyy + 9); ctx.stroke();
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(lx - 4, gyy - 4); ctx.lineTo(lx + 4, gyy + 4); ctx.moveTo(lx + 4, gyy - 4); ctx.lineTo(lx - 4, gyy + 4); ctx.stroke();
        /* error dimension between prediction and landing */
        var e1 = Math.min(px, lx), e2 = Math.max(px, lx), ey = gyy - 16;
        if (e2 - e1 > 6) {
          ctx.strokeStyle = 'rgba(217,93,57,.8)';
          ctx.beginPath(); ctx.moveTo(e1, ey); ctx.lineTo(e2, ey);
          ctx.moveTo(e1, ey - 3); ctx.lineTo(e1, ey + 3); ctx.moveTo(e2, ey - 3); ctx.lineTo(e2, ey + 3); ctx.stroke();
        }
        font(11, C.mono); track('0.06em'); ctx.fillStyle = C.verm; ctx.textBaseline = 'alphabetic';
        var llab = fmt(f.R) + ' M';
        var right = lx >= px; var lw = ctx.measureText(llab).width;
        if (right && lx + 8 + lw > g.x1) right = false;
        if (!right && lx - 8 - lw < g.x0) right = true;
        ctx.textAlign = right ? 'left' : 'right';
        ctx.fillText(llab, right ? lx + 8 : lx - 8, gyy - 24);
      }
    }
    placeHandle();
  }

  function placeHandle() {
    R.handle.style.transform = 'translate(' + (X(S.pred)) + 'px,' + (Math.round(geo.gy) + .5) + 'px)';
  }

  /* ---------------------------------------------------------------- UI sync */
  function setAngle(a, fromInput) {
    S.angle = clamp(Math.round(a * 10) / 10, A_MIN, A_MAX);
    if (!fromInput) R.range.value = String(Math.round(S.angle));
    R.aval.innerHTML = Math.round(S.angle) + '&deg;';
  }
  function setPred(m) {
    S.pred = clamp(m, 0, 100);
    var r = Math.round(S.pred);
    R.pval.innerHTML = r + '<small>m</small>';
    R.handle.setAttribute('aria-valuenow', String(r));
    R.handle.setAttribute('aria-valuetext', r + ' metres');
  }
  function hot(which) {
    S.hot = which;
    R.aval.classList.toggle('dm-hot', which === 'angle');
    R.pval.classList.toggle('dm-hot', which === 'pred');
  }
  function levelOf(total) { return Math.floor(total / CAP) + 1; }
  function showXP(total) {
    S.shown = total;
    var lvl = levelOf(total), inL = Math.round(total - (lvl - 1) * CAP);
    R.xp.textContent = String(inL);
    R.bar.style.width = (inL / CAP * 100) + '%';
    if (R.lvl.textContent !== String(lvl)) {
      R.lvl.textContent = String(lvl);
      if (!STATIC) { root.querySelector('.dm-level').classList.add('dm-hot'); setTimeout(function () { root.querySelector('.dm-level').classList.remove('dm-hot'); }, 1800); }
    }
  }
  function showStreak(fresh) {
    for (var i = 0; i < 7; i++) {
      squares[i].classList.toggle('dm-on', i < S.streak);
      squares[i].classList.toggle('dm-new', !!fresh && !STATIC && i === S.streak - 1);
    }
    R.days.textContent = String(S.streak);
    if (fresh && !STATIC) setTimeout(function () { squares[S.streak - 1] && squares[S.streak - 1].classList.remove('dm-new'); }, 1600);
  }
  function earn(id, animate) {
    if (S.badges[id]) return;
    S.badges[id] = true;
    var el = badgeEls[id];
    el.classList.add('dm-earned');
    el.querySelector('em').textContent = 'Earned';
    if (animate && !STATIC) { el.classList.remove('dm-draw'); void el.offsetWidth; el.classList.add('dm-draw'); }
  }
  function clearBadges() {
    S.badges = {};
    BADGES.forEach(function (b) { var el = badgeEls[b.id]; el.classList.remove('dm-earned', 'dm-draw'); el.querySelector('em').textContent = 'Locked'; });
  }
  function setResult(fb, stats, gain) {
    R.fb.textContent = fb;
    R.stats.innerHTML = stats;
    if (gain) { R.gain.textContent = '+' + gain + ' XP'; R.gain.classList.add('dm-show'); }
    else R.gain.classList.remove('dm-show');
  }
  var IDLE_STATS = 'v&#8320; 30 m/s &middot; g 9.8 m/s&sup2;';

  /* ---------------------------------------------------------------- tweens + loop */
  function tween(dur, fn, done) {
    if (STATIC) { fn(1); if (done) done(); return; }
    tweens.push({ t: 0, dur: dur, fn: fn, done: done }); kick();
  }
  function wants() { return !STATIC && visible && (auto.on || tweens.length || (S.flight && !S.flight.done)); }
  function kick() { if (!running && wants()) { running = true; lastT = performance.now(); requestAnimationFrame(loop); } }
  function loop(now) {
    if (!wants()) { running = false; return; }
    var dt = Math.min(50, now - lastT); lastT = now;
    step(dt); draw();
    requestAnimationFrame(loop);
  }
  function step(dt) {
    for (var i = tweens.length - 1; i >= 0; i--) {
      var w = tweens[i]; w.t += dt; var p = Math.min(1, w.t / w.dur); w.fn(p);
      if (p >= 1) { tweens.splice(i, 1); if (w.done) w.done(); }
    }
    var f = S.flight;
    if (f && !f.done) {
      f.t += dt; var q = Math.min(1, f.t / FLIGHT_MS); f.s = easeFlight(q);
      if (q >= 1) { f.s = 1; f.done = true; land(f); }
    }
    if (auto.on) autoStep(dt);
  }

  /* ---------------------------------------------------------------- launch + scoring */
  function launch(isAuto) {
    if (S.flight && !S.flight.done) return;
    if (S.flight) { S.ghosts.push(S.flight.angle); if (S.ghosts.length > 3) S.ghosts.shift(); }
    var a = S.angle;
    S.flight = { angle: a, R: range(a), T: 2 * V * Math.sin(rad(a)) / G, s: 0, t: 0, auto: !!isAuto, done: false };
    hot(null);
    R.go.setAttribute('aria-disabled', 'true');
    setResult('In flight.', 'Angle ' + Math.round(a) + '&deg; &middot; prediction ' + Math.round(S.pred) + ' m', 0);
    if (STATIC) { S.flight.s = 1; S.flight.done = true; land(S.flight); draw(); return; }
    kick();
  }
  function land(f) {
    R.go.setAttribute('aria-disabled', 'false');
    var err = Math.abs(S.pred - f.R), gain, fb;
    if (err <= 2) { gain = 80; fb = 'Direct hit.'; }
    else if (err <= 8) { gain = 50; fb = 'Close. Adjust and go again.'; }
    else if (err <= 20) { gain = 20; fb = 'In the right region. Refine the prediction.'; }
    else { gain = 5; fb = 'Good attempt. Test another hypothesis.'; }

    var from = S.total, to = S.total + gain, lvlBefore = levelOf(from);
    S.total = to;
    var stats = 'Landed ' + fmt(f.R) + ' m &middot; error ' + fmt(err) + ' m';
    if (levelOf(to) > lvlBefore) stats += ' &middot; level ' + levelOf(to);
    setResult(fb, stats, gain);

    if (!S.launched) { S.launched = true; S.streak = Math.min(7, S.streak + 1); showStreak(true); earn('first', true); }
    if (err <= 5) earn('five', true);
    S.closeRun = err <= 8 ? S.closeRun + 1 : 0;
    if (S.closeRun >= 3) earn('three', true);
    tween(900, function (p) { showXP(from + (to - from) * ease(p)); R.xp.classList.toggle('dm-hot', p < 1); },
      function () { R.xp.classList.remove('dm-hot'); if (levelOf(S.total) >= 5) earn('level', true); });
    if (err <= 8 && !f.auto) { try { window.PTP && PTP.audio && PTP.audio.chime(2); } catch (e) {} }
  }

  /* ---------------------------------------------------------------- auto-play */
  var offI = 0;
  function nextAngle() {
    var a; do { a = 22 + Math.round(Math.random() * 46); } while (Math.abs(a - S.angle) < 7);
    return a;
  }
  function autoStep(dt) {
    auto.t += dt;
    if (auto.phase === 'wait' || auto.phase === 'rest') {
      if (auto.t >= auto.dur) {
        var a = nextAngle(), off = OFFS[offI++ % OFFS.length];
        auto.from = { a: S.angle, p: S.pred };
        auto.to = { a: a, p: clamp(Math.round(range(a) + off), 2, 99) };
        auto.phase = 'glide'; auto.t = 0; auto.dur = 1300;
      }
    } else if (auto.phase === 'glide') {
      var p = Math.min(1, auto.t / auto.dur), e = ease(p);
      var pa = ease(Math.min(1, p * 1.25)), pp = ease(Math.max(0, p * 1.25 - .25));
      setAngle(auto.from.a + (auto.to.a - auto.from.a) * pa);
      setPred(auto.from.p + (auto.to.p - auto.from.p) * pp);
      hot(p < .55 ? 'angle' : 'pred');
      if (p >= 1) { setAngle(auto.to.a); setPred(auto.to.p); hot(null); auto.phase = 'hold'; auto.t = 0; auto.dur = 380; void e; }
    } else if (auto.phase === 'hold') {
      if (auto.t >= auto.dur) { auto.phase = 'fly'; auto.t = 0; launch(true); }
    } else if (auto.phase === 'fly') {
      if (S.flight && S.flight.done) { auto.phase = 'rest'; auto.t = 0; auto.dur = 2100; }
    }
  }
  function stopAuto() {
    if (!auto.on) return;
    auto.on = false;
    R.res.setAttribute('aria-live', 'polite');
    var f = S.flight;
    if (f && !f.done) { S.flight = null; R.go.setAttribute('aria-disabled', 'false'); }
    else if (f) { S.ghosts.push(f.angle); if (S.ghosts.length > 3) S.ghosts.shift(); S.flight = null; }
    hot(null);
    tweens.length = 0; R.xp.classList.remove('dm-hot');
    resetProgress();
    setResult('Your turn. Commit to a prediction, then launch.', IDLE_STATS, 0);
    draw();
  }
  function resetProgress() {
    S.total = BASE_TOTAL; S.streak = 5; S.launched = false; S.closeRun = 0;
    showXP(BASE_TOTAL); showStreak(false); clearBadges();
  }

  /* ---------------------------------------------------------------- input */
  ['pointerdown', 'keydown', 'focusin', 'wheel'].forEach(function (ev) {
    root.addEventListener(ev, stopAuto, { capture: true, passive: true });
  });
  R.range.addEventListener('input', function () { setAngle(+R.range.value, true); hot('angle'); draw(); });
  R.range.addEventListener('change', function () { hot(null); draw(); });
  R.range.addEventListener('blur', function () { if (S.hot === 'angle') { hot(null); draw(); } });
  R.go.addEventListener('click', function () { if (R.go.getAttribute('aria-disabled') !== 'true') launch(false); });

  function predFromEvent(e) {
    var r = cv.getBoundingClientRect();
    return Math.round(clamp((e.clientX - r.left - geo.x0) / geo.sx, 0, 100));
  }
  var dragId = null;
  R.stage.addEventListener('pointerdown', function (e) {
    if (!geo || e.button > 0) return;
    var r = cv.getBoundingClientRect(), y = e.clientY - r.top;
    var nearHandle = Math.abs(e.clientX - r.left - X(S.pred)) < 22;
    /* touch: only grab near the ground band or the marker, so the page still scrolls */
    if (e.pointerType === 'touch' && !nearHandle && y < geo.gy - 40) return;
    dragId = e.pointerId; S.dragging = true;
    try { R.stage.setPointerCapture(e.pointerId); } catch (x) {}
    R.handle.focus({ preventScroll: true });
    setPred(predFromEvent(e)); hot('pred'); draw();
    e.preventDefault();
  });
  R.stage.addEventListener('pointermove', function (e) {
    if (e.pointerId !== dragId) return;
    setPred(predFromEvent(e)); draw();
  });
  function endDrag(e) {
    if (e.pointerId !== dragId) return;
    dragId = null; S.dragging = false; hot(null); draw();
  }
  R.stage.addEventListener('pointerup', endDrag);
  R.stage.addEventListener('pointercancel', endDrag);
  R.handle.addEventListener('focus', function () { S.focusP = true; draw(); });
  R.handle.addEventListener('blur', function () { S.focusP = false; hot(null); draw(); });
  R.handle.addEventListener('keydown', function (e) {
    var k = e.key, p = Math.round(S.pred), big = e.shiftKey ? 5 : 1;
    if (k === 'ArrowRight' || k === 'ArrowUp') p += big;
    else if (k === 'ArrowLeft' || k === 'ArrowDown') p -= big;
    else if (k === 'PageUp') p += 10;
    else if (k === 'PageDown') p -= 10;
    else if (k === 'Home') p = 0;
    else if (k === 'End') p = 100;
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (R.go.getAttribute('aria-disabled') !== 'true') launch(false); return; }
    else return;
    e.preventDefault(); setPred(p); hot('pred'); draw();
  });

  /* ---------------------------------------------------------------- lifecycle */
  function resize() { layout(); draw(); }
  if ('ResizeObserver' in window) new ResizeObserver(resize).observe(R.stage);
  else window.addEventListener('resize', resize);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { C = colors(); draw(); });

  if (!STATIC && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (es) {
      visible = es[es.length - 1].isIntersecting;
      if (visible) kick();
    }, { threshold: 0.15 }).observe(root);
  } else if (!STATIC) { visible = true; }

  function reset() {
    tweens.length = 0;
    S.flight = null; S.ghosts = []; S.dragging = false;
    hot(null);
    setAngle(42); setPred(78);
    R.go.setAttribute('aria-disabled', 'false');
    resetProgress();
    setResult('Set the angle. Commit to a prediction. Launch.', IDLE_STATS, 0);
    if (geo) draw();
  }

  /* initial state */
  setAngle(42); setPred(78); showXP(BASE_TOTAL); showStreak(false);
  if (!STATIC) R.res.setAttribute('aria-live', 'off'); /* quiet while it demonstrates itself */
  layout();

  if (FROZEN) {
    /* deterministic composition for screenshots */
    setAngle(42); setPred(88);
    S.ghosts = [58, 40];
    var fr = range(42);
    S.flight = { angle: 42, R: fr, T: 2 * V * Math.sin(rad(42)) / G, s: 0.6, t: 0, auto: false, done: false };
    S.total = BASE_TOTAL + 50; showXP(S.total);
    S.streak = 6; showStreak(false);
    earn('first', false); earn('five', false);
    setResult('Close. Adjust and go again.', 'Landed ' + fmt(range(40)) + ' m &middot; error ' + fmt(Math.abs(88 - range(40))) + ' m', 50);
  }
  draw();

  window.PTP = window.PTP || {};
  PTP.demos = PTP.demos || {};
  PTP.demos.mission = { el: root, reset: reset };
})();
