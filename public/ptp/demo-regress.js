/* Pens To Planes — demo: students train a straight line on their own spring data.
   Classic script, no dependencies. Mounts into #demo-regress and registers PTP.demos.regress. */
(function () {
  'use strict';
  var host = document.getElementById('demo-regress');
  if (!host) return;

  var FROZEN = false, RM = false;
  try { FROZEN = new URLSearchParams(location.search).has('t'); } catch (e) {}
  try { RM = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var STILL = FROZEN || RM;

  var XMAX = 450, YMAX = 12, N = 60, CAP = 16, PX = 275;
  var TRAIN_MS = 3500, RETRAIN_MS = 800, CADENCE = 0.6, FROZEN_STEP = 24;
  var LIFT_I = 2, LIFT_DY = 5, ODD = 1.5;
  var C_INK = '#1B3B6F', C_GRA = '#2A2D34', C_VERM = '#D95D39', C_VEL = '#F7F5F0';
  var MONO = '"IBM Plex Mono", ui-monospace, Menlo, monospace';

  /* ---------- data */
  function prng(s) {
    return function () {
      s = s + 0x6D2B79F5 | 0;
      var t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function seedData() {
    var r = prng(1207), out = [];
    for (var i = 0; i < 9; i++) {
      var x = 40 + 45 * i, n = (r() + r() + r() - 1.5) * 0.5;
      out.push({ x: x, y: Math.round((0.024 * x + 0.4 + n) * 10) / 10 });
    }
    return out;
  }
  function stats(p) {
    var n = p.length, mx = 0, my = 0, sxx = 0, sxy = 0, syy = 0, i;
    for (i = 0; i < n; i++) { mx += p[i].x; my += p[i].y; }
    mx /= n; my /= n;
    for (i = 0; i < n; i++) {
      var dx = p[i].x - mx, dy = p[i].y - my;
      sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
    }
    return { n: n, mx: mx, my: my, sxx: sxx, sxy: sxy, syy: syy, sx: Math.sqrt(sxx / n), sy: Math.sqrt(syy / n) };
  }
  function leastSquares(p) {
    var s = stats(p);
    if (s.n < 2 || s.sxx < 1e-9) return { m: 0, c: s.my };
    var m = s.sxy / s.sxx;
    return { m: m, c: s.my - m * s.mx };
  }
  function mse(p, m, c) {
    var e = 0;
    for (var i = 0; i < p.length; i++) { var r = m * p[i].x + c - p[i].y; e += r * r; }
    return e / p.length;
  }
  function rsq(p, m, c) {
    var s = stats(p);
    return s.syy < 1e-12 ? 1 : 1 - mse(p, m, c) * s.n / s.syy;
  }
  /* Learning-rate schedule: patient for the first twenty steps (so each one is visible),
     then it warms up and the last steps settle onto the least-squares answer. */
  function etaAt(k) {
    var t = Math.max(0, Math.min(1, (k - 20) / 30));
    return 0.04 + 0.3 * t * t * (3 - 2 * t);
  }
  /* One step of batch gradient descent on MSE, taken in standardised units
     (x' = (x - mean)/sd, y' likewise) so a single learning rate is stable, then mapped back. */
  function gdStep(p, m, c, eta) {
    var s = stats(p);
    if (s.n < 2 || s.sx < 1e-9) return { m: m, c: c };
    var sy = s.sy > 1e-9 ? s.sy : 1;
    var a = m * s.sx / sy, b = (m * s.mx + c - s.my) / sy, ga = 0, gb = 0;
    for (var i = 0; i < s.n; i++) {
      var xs = (p[i].x - s.mx) / s.sx, ys = (p[i].y - s.my) / sy, e = a * xs + b - ys;
      ga += 2 * e * xs; gb += 2 * e;
    }
    a -= eta * ga / s.n; b -= eta * gb / s.n;
    var m2 = a * sy / s.sx;
    return { m: m2, c: b * sy + s.my - m2 * s.mx };
  }

  /* ---------- DOM */
  var root = document.createElement('div');
  root.className = 'dr';
  root.innerHTML =
    '<div class="dr-head">' +
      '<span><b>Experiment 12</b><span class="dr-dot">·</span>Spring stretch against load</span>' +
      '<span class="dr-meta"><span>Model: straight line</span><span class="dr-step" data-k="step">Step 00 / 60</span></span>' +
    '</div>' +
    '<div class="dr-body">' +
      '<div class="dr-fig">' +
        '<div class="dr-plot"><canvas role="img" aria-label="Plot of spring stretch against load"></canvas></div>' +
        '<div class="dr-ctl">' +
          '<div class="dr-btns">' +
            '<button type="button" class="dr-btn" data-a="train" aria-label="Train the model from scratch, 60 steps of gradient descent">Train</button>' +
            '<button type="button" class="dr-btn" data-a="step" aria-label="Take one step of gradient descent">Step</button>' +
            '<button type="button" class="dr-btn" data-a="reset" aria-label="Restore the original nine readings and retrain">Reset data</button>' +
          '</div>' +
          '<p class="dr-note" aria-hidden="true">One odd reading moved the whole line. Check the data before you trust the model.</p>' +
        '</div>' +
      '</div>' +
      '<div class="dr-read">' +
        '<div class="dr-cell dr-cell--eq"><span class="dr-lab">The model</span>' +
          '<div class="dr-eq"><span class="dr-eql"><var>stretch</var> =</span> ' +
          '<span class="dr-eqr"><span data-k="m">0.0000</span> <span class="dr-op">×</span> <var>load</var> <span class="dr-op" data-k="sg">+</span> <span data-k="c">0.00</span></span></div></div>' +
        '<div class="dr-cell dr-cell--loss dr-loss"><span class="dr-lab">Loss <i>(mean squared error)</i></span>' +
          '<span class="dr-big"><span data-k="loss">0.000</span><small>cm²</small></span><canvas class="dr-spark" aria-hidden="true"></canvas></div>' +
        '<div class="dr-cell dr-cell--r2"><span class="dr-lab">R²</span><span class="dr-big" data-k="r2">0.000</span></div>' +
        '<div class="dr-cell dr-cell--pred"><span class="dr-lab">Predicted stretch at <span data-k="px">275</span> <i>g</i></span>' +
          '<span class="dr-big"><span data-k="py">0.0</span><small>cm</small></span></div>' +
      '</div>' +
    '</div>' +
    '<p class="dr-sr" aria-live="polite" data-k="live"></p>';
  host.appendChild(root);

  function q(s) { return root.querySelector(s); }
  var plotBox = q('.dr-plot'), cv = q('.dr-plot canvas'), ctx = cv.getContext('2d');
  var sp = q('.dr-spark'), sctx = sp.getContext('2d'), note = q('.dr-note');
  var K = {};
  ['step', 'm', 'sg', 'c', 'loss', 'r2', 'px', 'py', 'live'].forEach(function (k) { K[k] = q('[data-k="' + k + '"]'); });
  var shown = {};
  function setText(k, v) { if (shown[k] !== v) { shown[k] = v; K[k].textContent = v; } }

  /* ---------- state */
  var pts = seedData(), M = 0, C = 0, step = 0, hist = [], run = null, tween = null;
  var disp = { m: 0, c: 0 };
  var clock = 0, last = null, raf = 0, visible = false, started = false;
  var auto = !STILL, phase = null, phaseT = 0, liftBase = 0;
  var hoverX = null, drag = -1, down = null, hot = -1;
  var W = 0, H = 0, dpr = 1, G = null;

  function lossNow() { return mse(pts, M, C); }
  function doStep() {
    var r = gdStep(pts, M, C, etaAt(step));
    M = r.m; C = r.c; step++; hist.push(lossNow());
  }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOut(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function startRun(dur, cadence, scratch, user) {
    tween = null;
    if (scratch) { M = 0; C = 0; }
    step = 0; hist = [lossNow()];
    if (STILL) {
      while (step < N) doStep();
      run = null; finished(user); render(); return;
    }
    run = { t0: clock, dur: dur, p: cadence, user: user, frac: 0 };
    kick();
  }
  function advanceRun() {
    var e = clock - run.t0;
    var kf = e >= run.dur ? N : N * Math.pow(e / run.dur, 1 / run.p);
    var target = Math.min(N, Math.floor(kf));
    while (step < target) doStep();
    run.frac = kf - target;
    if (step >= N) {
      var u = run.user, dirty = run.dirty; run = null;
      if (dirty) startRun(RETRAIN_MS, 1, false, false); else finished(u);
    }
  }
  function finished(user) {
    if (!auto) {
      var f = fmtModel(M, C);
      K.live.textContent = 'Training finished after ' + N + ' steps. stretch = ' + f.m + ' times load ' +
        (f.sg === '+' ? 'plus ' : 'minus ') + f.c + '. Mean squared error ' + fmtLoss(lossNow()) +
        ' square centimetres, R squared ' + fmtR2(rsq(pts, M, C)) + '.';
    }
    cv.setAttribute('aria-label', 'Plot of ' + pts.length + ' readings of spring stretch against load, with the trained line stretch = ' +
      fmtModel(M, C).m + ' times load ' + fmtModel(M, C).sg + ' ' + fmtModel(M, C).c + ' centimetres.');
    if (user) { try { if (window.PTP && PTP.audio && PTP.audio.chime) PTP.audio.chime(4); } catch (e) {} }
  }
  /* data moved: retrain from the current weights. While a run is going it keeps
     stepping on the live data; if the data moved mid-run, one more pass follows. */
  function dataChanged() {
    if (run && !STILL) { run.dirty = true; return; }
    startRun(RETRAIN_MS, 1, false, false);
  }

  /* ---------- autoplay: train, hold, lift one reading, hold, restore, hold, repeat */
  function setPhase(p) { phase = p; phaseT = clock; }
  function autoTick() {
    if (!auto) return;
    var e = clock - phaseT, k;
    switch (phase) {
      case 'train': if (!run) setPhase('hold1'); break;
      case 'hold1': if (e > 1500) { liftBase = pts[LIFT_I].y; setPhase('lift'); } break;
      case 'lift':
        k = Math.min(1, e / 1100);
        pts[LIFT_I].y = liftBase + LIFT_DY * easeInOut(k); dataChanged();
        if (k >= 1) setPhase('fit');
        break;
      case 'fit': if (!run) setPhase('hold2'); break;
      case 'hold2': if (e > 2600) setPhase('drop'); break;
      case 'drop':
        k = Math.min(1, e / 1100);
        pts[LIFT_I].y = liftBase + LIFT_DY * (1 - easeInOut(k)); dataChanged();
        if (k >= 1) { pts[LIFT_I].y = liftBase; setPhase('fit2'); }
        break;
      case 'fit2': if (!run) setPhase('hold3'); break;
      case 'hold3': if (e > 1500) { setPhase('train'); startRun(TRAIN_MS, CADENCE, true, false); } break;
    }
  }
  function stopAuto() { if (auto) { auto = false; phase = null; } }

  /* ---------- frame loop: runs only while on screen and something is moving */
  function tick(ts) {
    raf = 0;
    if (last == null) last = ts;
    clock += Math.min(50, ts - last); last = ts;
    autoTick();
    if (run) advanceRun();
    render();
    if (visible && (run || auto || tween)) raf = requestAnimationFrame(tick);
    else last = null;
  }
  function kick() {
    if (STILL || !visible) { render(); return; }
    if (!raf) raf = requestAnimationFrame(tick);
  }

  /* ---------- formatting */
  function fmtModel(m, c) {
    var cs = Math.abs(c) < 0.005 ? 0 : c;
    return { m: (Math.abs(m) < 0.00005 ? 0 : m).toFixed(4).replace('-', '−'), sg: cs < 0 ? '−' : '+', c: Math.abs(cs).toFixed(2) };
  }
  function fmtLoss(v) { return v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v >= 1 ? v.toFixed(2) : v.toFixed(3); }
  function fmtR2(v) { return (v < -99 ? v.toFixed(0) : v.toFixed(3)).replace('-', '−'); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* ---------- geometry */
  function layout() {
    var r = plotBox.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(10, Math.round(r.width)); H = Math.max(10, Math.round(r.height));
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    var sr = sp.getBoundingClientRect();
    sp.width = Math.round(Math.max(10, sr.width) * dpr); sp.height = Math.round(Math.max(10, sr.height) * dpr);
    var narrow = W < 460;
    G = { l: narrow ? 30 : 46, r: narrow ? 12 : 10, t: 24, b: narrow ? 40 : 42, narrow: narrow };
    G.w = W - G.l - G.r; G.h = H - G.t - G.b;
  }
  function sx(x) { return G.l + x / XMAX * G.w; }
  function sy(y) { return G.t + G.h - y / YMAX * G.h; }
  function ix(px) { return (px - G.l) / G.w * XMAX; }
  function iy(py) { return (G.t + G.h - py) / G.h * YMAX; }
  function snap(v) { return (Math.round(v * dpr) + 0.5) / dpr; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* clip the segment y = m x + c to the plot rectangle in data space */
  function clipLine(m, c) {
    var x0 = 0, x1 = XMAX;
    if (Math.abs(m) > 1e-12) {
      var xa = (0 - c) / m, xb = (YMAX - c) / m;
      x0 = Math.max(x0, Math.min(xa, xb)); x1 = Math.min(x1, Math.max(xa, xb));
    } else if (c < 0 || c > YMAX) return null;
    if (x1 <= x0) return null;
    return [x0, m * x0 + c, x1, m * x1 + c];
  }

  /* ---------- drawing */
  function text(t, x, y, align, color, size, spacing, halo) {
    ctx.font = (size || 10.5) + 'px ' + MONO;
    ctx.textAlign = align || 'left';
    try { ctx.letterSpacing = (spacing == null ? 0.9 : spacing) + 'px'; } catch (e) {}
    if (halo) { ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = C_VEL; ctx.strokeText(t, x, y); }
    ctx.fillStyle = color || C_GRA;
    ctx.fillText(t, x, y);
  }

  function drawPlot() {
    if (!G) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var x, y, i, X0 = sx(0), X1 = sx(XMAX), Y0 = sy(0), Y1 = sy(YMAX);
    var xMaj = 50, xLab = G.narrow ? 150 : 50, xMin = G.narrow ? 25 : 10;

    /* grid at the major ticks */
    ctx.lineWidth = 1 / dpr * Math.max(1, Math.round(dpr * 0.75));
    ctx.strokeStyle = 'rgba(27,59,111,.085)';
    ctx.beginPath();
    for (x = xMaj; x <= XMAX; x += xMaj) { ctx.moveTo(snap(sx(x)), Y0); ctx.lineTo(snap(sx(x)), Y1); }
    for (y = 2; y <= YMAX; y += 2) { ctx.moveTo(X0, snap(sy(y))); ctx.lineTo(X1, snap(sy(y))); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(27,59,111,.035)';
    ctx.beginPath();
    for (y = 1; y < YMAX; y += 2) { ctx.moveTo(X0, snap(sy(y))); ctx.lineTo(X1, snap(sy(y))); }
    for (x = 25; x < XMAX; x += 50) { ctx.moveTo(snap(sx(x)), Y0); ctx.lineTo(snap(sx(x)), Y1); }
    ctx.stroke();

    /* axes and ticks, cobalt */
    ctx.lineWidth = 1;
    ctx.strokeStyle = C_INK;
    ctx.beginPath();
    ctx.moveTo(snap(X0), Y1 - 6); ctx.lineTo(snap(X0), snap(Y0));
    ctx.lineTo(X1 + 4, snap(Y0));
    for (x = 0; x <= XMAX + 0.01; x += xMin) {
      var maj = x % xMaj === 0;
      ctx.moveTo(snap(sx(x)), snap(Y0)); ctx.lineTo(snap(sx(x)), Y0 + (maj ? 5 : 2.5));
    }
    for (y = 0; y <= YMAX + 0.01; y += 0.5) {
      var my = y % 2 === 0;
      ctx.moveTo(snap(X0), snap(sy(y))); ctx.lineTo(X0 - (my ? 5 : (y % 1 === 0 ? 3 : 2)), snap(sy(y)));
    }
    ctx.stroke();

    /* tick labels */
    ctx.textBaseline = 'alphabetic';
    for (x = 0; x <= XMAX; x += xLab) text(String(x), sx(x), Y0 + 17, 'center', 'rgba(27,59,111,.9)', 10, 0.4);
    for (y = 0; y <= YMAX; y += 2) text(String(y), X0 - 9, sy(y) + 3.5, 'right', 'rgba(27,59,111,.9)', 10, 0.4);
    /* axis titles */
    text('STRETCH (cm)', X0 - (G.narrow ? 0 : 0), G.t - 11, 'left', C_GRA, 10, 1.1);
    text('LOAD (g)', X1, Y0 + 35, 'right', C_GRA, 10, 1.1);

    ctx.save();
    ctx.beginPath(); ctx.rect(X0 + 0.5, Y1 - 2, X1 - X0 + 2, Y0 - Y1 + 1.5); ctx.clip();

    /* exact least-squares answer: dashed graphite */
    var ls = leastSquares(pts), seg = clipLine(ls.m, ls.c);
    if (seg) {
      ctx.setLineDash([4, 4]); ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(42,45,52,.5)';
      ctx.beginPath(); ctx.moveTo(sx(seg[0]), sy(seg[1])); ctx.lineTo(sx(seg[2]), sy(seg[3])); ctx.stroke();
      ctx.setLineDash([]);
    }

    /* residuals */
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(217,93,57,.62)';
    ctx.beginPath();
    for (i = 0; i < pts.length; i++) {
      var px = snap(sx(pts[i].x)), yl = disp.m * pts[i].x + disp.c;
      ctx.moveTo(px, sy(pts[i].y)); ctx.lineTo(px, sy(clamp(yl, -1, YMAX + 1)));
    }
    ctx.stroke();

    /* the model */
    seg = clipLine(disp.m, disp.c);
    if (seg) {
      ctx.lineWidth = 1.75; ctx.strokeStyle = C_VERM; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(sx(seg[0]), sy(seg[1])); ctx.lineTo(sx(seg[2]), sy(seg[3])); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.restore();

    /* line labels at the right edge */
    var yLs = ls.m * XMAX + ls.c, yMd = disp.m * XMAX + disp.c;
    if (yLs > 0.6 && yLs < YMAX) {
      /* set along the dashed line, like a draughtsman's note; flips below if the model sits just above */
      var ang = Math.atan2(sy(yLs) - sy(ls.c), X1 - X0), tx = X1 - 6, ty = sy(yLs - ls.m * 6 * XMAX / G.w);
      var under = yMd > yLs - 0.1 && yMd < yLs + 1.4;
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang);
      text('LEAST SQUARES', 0, under ? 13 : -6, 'right', 'rgba(42,45,52,.7)', G.narrow ? 8.5 : 9, 1, true);
      ctx.restore();
    }

    /* prediction guide */
    var pxv = hoverX == null ? PX : hoverX, pyv = disp.m * pxv + disp.c;
    if (pyv >= 0 && pyv <= YMAX) {
      var gx = snap(sx(pxv)), gy = sy(pyv);
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(27,59,111,.42)'; ctx.setLineDash([1, 3]);
      ctx.beginPath(); ctx.moveTo(gx, Y0); ctx.lineTo(gx, gy); ctx.moveTo(X0, snap(gy)); ctx.lineTo(gx, snap(gy)); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = C_VEL; ctx.strokeStyle = C_VERM; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sx(pxv), gy, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (hoverX != null) {
        ctx.fillStyle = C_VEL; ctx.fillRect(gx - 16, Y0 + 7, 32, 13);
        text(String(Math.round(pxv)), gx, Y0 + 17, 'center', C_VERM, 10, 0.4);
      }
    }

    /* odd reading, ringed */
    var odd = oddIndex(ls);
    if (odd >= 0) {
      var ox = sx(pts[odd].x), oy = sy(pts[odd].y);
      ctx.strokeStyle = C_VERM; ctx.lineWidth = 1; ctx.setLineDash([2, 2.5]);
      ctx.beginPath(); ctx.arc(ox, oy, 10, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      var right = ox < X0 + G.w * 0.62;
      ctx.beginPath(); ctx.moveTo(ox + (right ? 12 : -12), oy - 6); ctx.lineTo(ox + (right ? 24 : -24), oy - 14); ctx.stroke();
      var res = pts[odd].y - (ls.m * pts[odd].x + ls.c);
      text('ODD READING', ox + (right ? 28 : -28), oy - 20, right ? 'left' : 'right', C_VERM, 9.5, 1, true);
      if (!G.narrow) text((res > 0 ? '+' : '−') + Math.abs(res).toFixed(1) + ' cm off the fit', ox + (right ? 28 : -28), oy - 8, right ? 'left' : 'right', 'rgba(42,45,52,.75)', 9.5, 0.3, true);
    }

    /* the readings: open cobalt circles */
    for (i = 0; i < pts.length; i++) {
      var cx = sx(pts[i].x), cy = sy(pts[i].y), big = i === drag || i === hot;
      ctx.fillStyle = C_VEL; ctx.strokeStyle = C_INK; ctx.lineWidth = big ? 1.5 : 1.3;
      ctx.beginPath(); ctx.arc(cx, cy, big ? 5 : 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }
  }

  function oddIndex(ls) {
    var best = -1, bv = ODD;
    for (var i = 0; i < pts.length; i++) {
      var r = Math.abs(pts[i].y - (ls.m * pts[i].x + ls.c));
      if (r > bv) { bv = r; best = i; }
    }
    return best;
  }

  function drawSpark() {
    var w = sp.width / dpr, h = sp.height / dpr;
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.clearRect(0, 0, w, h);
    var top = 2, bot = h - 1.5, x;
    sctx.lineWidth = 1; sctx.strokeStyle = 'rgba(27,59,111,.22)';
    sctx.beginPath(); sctx.moveTo(0, snapS(bot)); sctx.lineTo(w, snapS(bot)); sctx.stroke();
    sctx.strokeStyle = 'rgba(27,59,111,.3)';
    sctx.beginPath();
    for (var k = 0; k <= N; k += 10) { x = snapS(k / N * (w - 2) + 1); sctx.moveTo(x, bot); sctx.lineTo(x, bot - (k % 30 === 0 ? 4 : 2.5)); }
    sctx.stroke();
    if (!hist.length) return;
    /* fixed log scale, 0.01 to 100 cm², so every run is drawn on the same ruler */
    var LO = Math.log(0.01), HI = Math.log(100), i;
    function ly(v) { return bot - 1 - Math.max(0, Math.min(1, (Math.log(Math.max(v, 1e-6)) - LO) / (HI - LO))) * (bot - 1 - top); }
    var pts2 = hist.slice();
    if (run && step < N) pts2.push(mse(pts, disp.m, disp.c));
    sctx.strokeStyle = C_VERM; sctx.lineWidth = 1.4; sctx.lineJoin = 'round';
    sctx.beginPath();
    for (i = 0; i < pts2.length; i++) {
      var xi = (i === pts2.length - 1 && run && step < N) ? step + Math.min(1, run.frac) : i;
      var px = xi / N * (w - 2) + 1, py = ly(pts2[i]);
      if (i) sctx.lineTo(px, py); else sctx.moveTo(px, py);
    }
    sctx.stroke();
    sctx.fillStyle = C_VERM; sctx.beginPath(); sctx.arc(px, py, 2.2, 0, Math.PI * 2); sctx.fill();
  }
  function snapS(v) { return (Math.round(v * dpr) + 0.5) / dpr; }

  function render() {
    /* what the viewer sees: between steps the line slides quickly from one step to the next */
    if (run && step < N) {
      var nx = gdStep(pts, M, C, etaAt(step)), f = easeOut(Math.min(1, run.frac / 0.55));
      disp.m = M + (nx.m - M) * f; disp.c = C + (nx.c - C) * f;
    } else if (tween) {
      var t = Math.min(1, (clock - tween.t0) / 260), g = easeOut(t);
      disp.m = tween.m + (M - tween.m) * g; disp.c = tween.c + (C - tween.c) * g;
      if (t >= 1) tween = null;
    } else { disp.m = M; disp.c = C; }

    var f2 = fmtModel(disp.m, disp.c);
    setText('step', 'Step ' + pad(step) + ' / ' + N);
    setText('m', f2.m); setText('sg', f2.sg); setText('c', f2.c);
    setText('loss', fmtLoss(mse(pts, disp.m, disp.c)));
    setText('r2', fmtR2(rsq(pts, disp.m, disp.c)));
    var pxv = hoverX == null ? PX : Math.round(hoverX);
    setText('px', String(pxv));
    setText('py', (disp.m * pxv + disp.c).toFixed(1).replace('-', '−'));
    var odd = oddIndex(leastSquares(pts)) >= 0;
    if (note.classList.contains('dr-on') !== odd) { note.classList.toggle('dr-on', odd); note.setAttribute('aria-hidden', odd ? 'false' : 'true'); }
    drawPlot(); drawSpark();
  }

  /* ---------- controls */
  root.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.dr-btn');
    if (!b) return;
    stopAuto();
    var a = b.getAttribute('data-a');
    if (a === 'train') startRun(TRAIN_MS, CADENCE, true, true);
    else if (a === 'reset') { pts = seedData(); hot = -1; startRun(RETRAIN_MS, 1, false, false); }
    else if (a === 'step') {
      var was = { m: disp.m, c: disp.c };
      run = null;
      if (step >= N) { M = 0; C = 0; step = 0; hist = [lossNow()]; }
      doStep();
      if (step >= N) finished(false);
      else K.live.textContent = 'Step ' + step + '. stretch = ' + fmtModel(M, C).m + ' times load ' + fmtModel(M, C).sg + ' ' + fmtModel(M, C).c + '.';
      if (!STILL) { tween = { m: was.m, c: was.c, t0: clock }; }
      kick();
    }
  });
  root.addEventListener('keydown', stopAuto);

  /* ---------- the plot: drag a reading, click to add one, hover to predict */
  function local(e) { var r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function hit(p, rad) {
    var best = -1, bd = rad * rad;
    for (var i = 0; i < pts.length; i++) {
      var dx = sx(pts[i].x) - p.x, dy = sy(pts[i].y) - p.y, d = dx * dx + dy * dy;
      if (d <= bd) { bd = d; best = i; }
    }
    return best;
  }
  function inside(p) { return p.x >= G.l - 4 && p.x <= G.l + G.w + 4 && p.y >= G.t - 4 && p.y <= G.t + G.h + 4; }
  function cursor() {
    plotBox.classList.toggle('dr-grabbing', drag >= 0);
    plotBox.classList.toggle('dr-grab', drag < 0 && hot >= 0);
  }

  cv.addEventListener('touchstart', function (e) {
    var t = e.touches[0]; if (!t || !G) return;
    var r = cv.getBoundingClientRect();
    if (hit({ x: t.clientX - r.left, y: t.clientY - r.top }, 22) >= 0) e.preventDefault();
  }, { passive: false });

  cv.addEventListener('pointerdown', function (e) {
    if (!G || e.button > 0) return;
    stopAuto();
    var p = local(e), i = hit(p, e.pointerType === 'touch' ? 22 : 11);
    down = { x: p.x, y: p.y, moved: false };
    if (i >= 0) {
      drag = i; hot = i;
      try { cv.setPointerCapture(e.pointerId); } catch (er) {}
      e.preventDefault();
    }
    cursor(); kick();
  });
  cv.addEventListener('pointermove', function (e) {
    if (!G) return;
    var p = local(e);
    if (down && (Math.abs(p.x - down.x) > 4 || Math.abs(p.y - down.y) > 4)) down.moved = true;
    if (drag >= 0) {
      pts[drag].x = clamp(ix(p.x), 0, XMAX);
      pts[drag].y = clamp(iy(p.y), 0, YMAX);
      dataChanged();
    } else if (e.pointerType !== 'touch') {
      hot = hit(p, 11);
      hoverX = inside(p) ? clamp(Math.round(ix(p.x) / 5) * 5, 0, XMAX) : null;
      kick();
    }
    cursor();
  });
  function endDrag(e, cancel) {
    if (drag >= 0) {
      drag = -1;
      if (e.pointerType === 'touch') hot = -1;
    } else if (!cancel && down && !down.moved && G) {
      var p = local(e);
      if (inside(p) && hit(p, 11) < 0 && pts.length < CAP) {
        pts.push({ x: clamp(ix(p.x), 0, XMAX), y: clamp(iy(p.y), 0, YMAX) });
        if (e.pointerType !== 'touch') hot = pts.length - 1;
        dataChanged();
      }
    }
    down = null; cursor(); kick();
  }
  cv.addEventListener('pointerup', function (e) { endDrag(e, false); });
  cv.addEventListener('pointercancel', function (e) { endDrag(e, true); });
  cv.addEventListener('pointerleave', function () {
    if (drag >= 0) return;
    hoverX = null; hot = -1; cursor(); kick();
  });

  /* ---------- lifecycle */
  function reset() {
    run = null; tween = null; pts = seedData(); hoverX = null; drag = -1; hot = -1;
    M = 0; C = 0; step = 0; hist = [lossNow()];
    if (FROZEN) { while (step < FROZEN_STEP) doStep(); render(); return; }
    if (RM) { while (step < N) doStep(); finished(false); render(); return; }
    auto = true; started = false;
    if (visible) begin(); else render();
  }
  function begin() {
    started = true;
    if (auto) { setPhase('train'); startRun(TRAIN_MS, CADENCE, true, false); }
  }

  layout();
  hist = [lossNow()];
  if (FROZEN) { while (step < FROZEN_STEP) doStep(); }
  else if (RM) { while (step < N) doStep(); finished(false); }
  render();

  if (window.ResizeObserver) new ResizeObserver(function () { layout(); render(); }).observe(plotBox);
  else window.addEventListener('resize', function () { layout(); render(); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { layout(); render(); });

  if (!STILL) {
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) {
        var v = es[es.length - 1].isIntersecting;
        if (v === visible) return;
        visible = v;
        if (visible) { if (!started) begin(); kick(); }
        else { if (raf) cancelAnimationFrame(raf); raf = 0; last = null; }
      }, { threshold: 0.15 }).observe(root);
    } else { visible = true; begin(); }
  }

  window.PTP = window.PTP || {};
  PTP.demos = PTP.demos || {};
  PTP.demos.regress = {
    el: root, reset: reset,
    /* read-only view of the live numbers, for checking */
    state: function () { var l = leastSquares(pts); return { m: M, c: C, step: step, n: pts.length, ls: l, loss: lossNow(), r2: rsq(pts, M, C), auto: auto, pts: pts.map(function (p) { return { x: p.x, y: p.y }; }) }; }
  };
})();
