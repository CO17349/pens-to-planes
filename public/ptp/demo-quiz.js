/* Pens To Planes — demo: quick check. Six questions, one per class. Classic script, no dependencies. */
(function () {
  'use strict';
  var host = document.getElementById('demo-quiz');
  if (!host) return;

  var QS = [
    { c: 'Class 5', t: 'Magnets', q: 'Which of these is attracted to a magnet?',
      o: ['Iron nail', 'Wooden spoon', 'Plastic comb', 'Glass marble'],
      x: 'Iron is a magnetic material. Wood, plastic and glass are not.', h: 'Think about which one is a metal.', miss: [] },
    { c: 'Class 6', t: 'Changes around us', q: 'Which change can be reversed?',
      o: ['Melting ice', 'Burning paper', 'Baking a cake', 'Rusting of iron'],
      x: 'Water can be frozen again. The other three make new substances.', h: 'Which one gives back what you started with?', miss: [1] },
    { c: 'Class 7', t: 'Acids and bases', q: 'Lemon juice turns blue litmus paper…',
      o: ['red', 'green', 'yellow', 'it stays blue'],
      x: 'Lemon juice is acidic, and acids turn blue litmus red.', h: 'Lemon juice is sour. What does that say about it?', miss: [] },
    { c: 'Class 8', t: 'Friction', q: 'Which force opposes motion between two surfaces in contact?',
      o: ['Friction', 'Gravity', 'Magnetic force', 'Upthrust'],
      x: 'Friction acts along the surfaces, against the direction of motion.', h: 'It is why a rolling ball slows down on carpet.', miss: [] },
    { c: 'Class 9', t: 'Motion', q: 'A car goes from rest to 20 m/s in 5 s. Its acceleration is…',
      o: ['4 m/s²', '100 m/s²', '25 m/s²', '0.25 m/s²'],
      x: 'Acceleration is change in velocity over time: 20 ÷ 5 = 4 m/s².', h: 'Divide the change in velocity by the time taken.', miss: [2, 1] },
    { c: 'Class 10', t: 'Light', q: 'A ray passing from air into glass bends…',
      o: ['towards the normal', 'away from the normal', 'not at all', 'back along its path'],
      x: 'Glass is optically denser than air, so the ray slows and bends towards the normal.', h: 'Light slows down in glass.', miss: [] }
  ];
  var N = QS.length, KEYS = 'ABCD', LEAD = 'Good attempt. Test another hypothesis.';

  var frozen = new URLSearchParams(location.search).has('t');
  var rmq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  /* ---------- state */
  var S = { qi: 0, order: [], tried: [], first: [], phase: 'ask' };
  var auto = !frozen, visible = false, timer = 0, ghost = -1, busy = false;

  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function fresh(fixed) {
    S.qi = 0; S.phase = 'ask'; S.tried = []; S.first = [];
    S.order = QS.map(function () { return fixed ? [0, 1, 2, 3] : shuffle([0, 1, 2, 3]); });
  }

  /* ---------- dom helpers */
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  var root = el('div', 'dq'), inner = el('div', 'dq-in');
  root.appendChild(inner);
  if (frozen) root.classList.add('is-still');

  var head = el('div', 'dq-head');
  var meta = el('p', 'dq-meta', '<span>Quick check</span><span class="dq-count"></span>');
  var prog = el('div', 'dq-prog');
  var ticks = el('ol', 'dq-ticks'); ticks.setAttribute('aria-hidden', 'true');
  for (var i = 0; i < N; i++) ticks.appendChild(el('li'));
  var score = el('span', 'dq-score');
  prog.appendChild(ticks); prog.appendChild(score);
  head.appendChild(meta); head.appendChild(prog);

  var stage = el('div', 'dq-stage');
  var foot = el('div', 'dq-foot');
  var fb = el('p', 'dq-fb'); fb.setAttribute('aria-live', 'polite'); fb.setAttribute('aria-atomic', 'true');
  var next = el('button', 'dq-next'); next.type = 'button';
  foot.appendChild(fb); foot.appendChild(next);

  inner.appendChild(head); inner.appendChild(stage); inner.appendChild(foot);
  host.appendChild(root);

  var panel = null, opts = null, hl = null;
  var uid = 'dq' + Math.random().toString(36).slice(2, 7);

  function buildQuestion(qi, order, fixedId) {
    var Q = QS[qi], p = el('div', 'dq-panel'), id = uid + (fixedId || '') + '-q' + qi;
    var qb = el('div', 'dq-qb');
    qb.appendChild(el('p', 'dq-tag', '<span>' + Q.c + '</span><i>·</i><span>' + esc(Q.t) + '</span>'));
    var t = el('p', 'dq-text', esc(Q.q)); t.id = id; qb.appendChild(t); p.appendChild(qb);
    var g = el('div', 'dq-opts'); g.setAttribute('role', 'group'); g.setAttribute('aria-labelledby', id);
    g.appendChild(el('span', 'dq-hl'));
    order.forEach(function (oi, k) {
      var b = el('button', 'dq-opt'); b.type = 'button'; b.dataset.o = oi; b.style.setProperty('--i', k);
      b.innerHTML = '<span class="dq-key" aria-hidden="true"><span>' + KEYS[k] + '</span></span>' +
        '<span class="dq-lab"><span class="dq-txt">' + esc(Q.o[oi]) + '</span></span>' +
        '<svg class="dq-mark" viewBox="0 0 18 14" aria-hidden="true"><path d="M1.5 7.5 6.2 12 16.5 1.5"/></svg>';
      b.setAttribute('aria-label', KEYS[k] + '. ' + Q.o[oi]);
      g.appendChild(b);
    });
    p.appendChild(g);
    return p;
  }

  function buildSummary() {
    var n = S.first.filter(Boolean).length, p = el('div', 'dq-panel dq-sum');
    p.appendChild(el('p', 'dq-tag', '<span>Result</span><i>·</i><span>Classes 5 to 10</span>'));
    p.appendChild(el('p', 'dq-sum-big', '<b>' + n + '</b> of ' + N + ' at the first attempt.'));
    p.appendChild(el('p', 'dq-sum-note', 'Each miss became a hint, then a second attempt.'));
    var g = el('ol', 'dq-sum-grid');
    QS.forEach(function (Q, k) {
      var li = el('li', S.first[k] ? 'is-first' : '');
      li.innerHTML = '<small>' + Q.c + '</small><span>' + esc(Q.t) + '</span><em>' + (S.first[k] ? 'First attempt' : 'After a hint') + '</em>';
      g.appendChild(li);
    });
    p.appendChild(g);
    return p;
  }

  /* ---------- render pieces */
  function renderHead() {
    var done = S.phase === 'summary';
    meta.lastChild.innerHTML = done ? 'Complete' : 'Question <b>' + (S.qi + 1) + '</b> of ' + N;
    var lis = ticks.children;
    for (var k = 0; k < N; k++) {
      var d = done || k < S.qi;
      lis[k].className = d ? 'is-done' : (k === S.qi ? 'is-now' : '');
    }
    score.innerHTML = '<b>' + S.first.filter(Boolean).length + '</b> first-try';
    prog.setAttribute('aria-label', (done ? N : S.qi) + ' of ' + N + ' answered');
  }
  function setNext() {
    var on = S.phase !== 'ask';
    next.innerHTML = (S.phase === 'summary' ? 'Run it again' : (S.qi === N - 1 ? 'See the result' : 'Next question')) + '<i aria-hidden="true">→</i>';
    next.setAttribute('aria-disabled', on ? 'false' : 'true');
  }
  function feedback(kind, animate) {
    var Q = QS[S.qi];
    fb.className = 'dq-fb';
    if (kind === 'hint') { fb.classList.add('is-hint'); fb.innerHTML = '<span class="dq-fb-k">Hint</span>' + LEAD + ' <em>' + esc(Q.h) + '</em>'; }
    else if (kind === 'ok') { fb.classList.add('is-ok'); fb.innerHTML = '<span class="dq-fb-k">Confirmed</span>' + esc(Q.x); }
    else fb.innerHTML = '';
    if (animate && kind && !frozen) { void fb.offsetWidth; fb.classList.add('is-new'); }
  }
  function optButtons() { return opts ? Array.prototype.slice.call(opts.querySelectorAll('.dq-opt')) : []; }
  function paintOptions() {
    var tried = S.tried, solved = S.phase === 'solved';
    opts.classList.toggle('is-solved', solved);
    optButtons().forEach(function (b) {
      var o = +b.dataset.o, t = tried.indexOf(o) >= 0;
      b.classList.toggle('is-miss', t && o !== 0);
      b.classList.toggle('is-right', t && o === 0);
      b.setAttribute('aria-disabled', (t || solved) ? 'true' : 'false');
      var Q = QS[S.qi];
      b.setAttribute('aria-label', KEYS[optButtons().indexOf(b)] + '. ' + Q.o[o] + (t ? (o === 0 ? ', correct' : ', ruled out') : ''));
    });
  }

  function mountPanel(p, animate) {
    var old = panel;
    panel = p; opts = p.querySelector('.dq-opts'); hl = p.querySelector('.dq-hl'); ghost = -1;
    var still = frozen || rmq.matches || !animate;
    if (old) {
      if (still) old.remove();
      else { old.classList.add('is-out'); setTimeout(function () { old.remove(); }, 280); }
    }
    if (!still) {
      p.classList.add('is-in');
      setTimeout(function () { p.classList.remove('is-in'); }, 1100);
    }
    stage.appendChild(p);
  }

  function showQuestion(animate) {
    S.phase = 'ask'; S.tried = [];
    var focusInside = root.contains(document.activeElement);
    if (animate && !frozen && !rmq.matches) {
      fb.classList.add('is-gone');
      busy = true;
      setTimeout(function () {
        mountPanel(buildQuestion(S.qi, S.order[S.qi]), true);
        feedback(null); paintOptions(); renderHead(); setNext(); busy = false;
        if (focusInside) optButtons()[0].focus({ preventScroll: true });
      }, 200);
    } else {
      mountPanel(buildQuestion(S.qi, S.order[S.qi]), false);
      feedback(null); paintOptions(); renderHead(); setNext();
      if (focusInside) optButtons()[0].focus({ preventScroll: true });
    }
  }
  function showSummary(animate) {
    S.phase = 'summary';
    var focusInside = root.contains(document.activeElement);
    feedback(null);
    mountPanel(buildSummary(), animate);
    renderHead(); setNext();
    if (focusInside) next.focus({ preventScroll: true });
  }

  /* ---------- actions */
  function choose(o) {
    if (S.phase !== 'ask' || busy || S.tried.indexOf(o) >= 0) return;
    var firstTry = S.tried.length === 0;
    S.tried.push(o);
    if (o === 0) {
      S.phase = 'solved';
      S.first[S.qi] = firstTry;
      feedback('ok', true);
      try { if (!auto && window.PTP && PTP.audio && PTP.audio.chime) PTP.audio.chime(S.qi); } catch (e) {}
    } else {
      feedback('hint', true);
    }
    paintOptions(); renderHead(); setNext();
    if (S.phase === 'solved' && root.contains(document.activeElement)) next.focus({ preventScroll: true });
  }
  function advance() {
    if (busy) return;
    if (S.phase === 'summary') { restart(true); return; }
    if (S.phase !== 'solved') return;
    if (S.qi < N - 1) { S.qi++; showQuestion(true); }
    else showSummary(true);
  }
  function restart(animate) {
    fresh(false);
    showQuestion(animate);
  }

  /* ---------- events */
  stage.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.dq-opt');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    choose(+b.dataset.o);
  });
  stage.addEventListener('pointermove', function () { if (!auto && hl) hl.classList.remove('is-on'); });
  next.addEventListener('click', function () { if (next.getAttribute('aria-disabled') !== 'true') advance(); });
  root.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    var k = e.key;
    if (k === 'Enter' || k === 'ArrowRight') {
      if (S.phase !== 'ask') { e.preventDefault(); advance(); }
      return;
    }
    var n = '1234'.indexOf(k); if (n < 0) n = 'abcd'.indexOf(k.toLowerCase());
    if (n >= 0 && k.length === 1 && S.phase === 'ask') {
      var b = optButtons()[n]; if (!b) return;
      e.preventDefault(); b.focus({ preventScroll: true });
      if (b.getAttribute('aria-disabled') !== 'true') choose(+b.dataset.o);
      return;
    }
    if ((k === 'ArrowDown' || k === 'ArrowUp') && S.phase !== 'summary') {
      var bs = optButtons(), at = bs.indexOf(document.activeElement);
      if (at < 0 && k === 'ArrowUp') at = bs.length;
      e.preventDefault(); bs[(at + (k === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length].focus();
    }
  });

  /* first real interaction: autoplay stops for good, current question starts clean */
  function takeOver() {
    if (!auto) return;
    auto = false; clearTimeout(timer); setGhost(-1);
    if (S.phase === 'summary') { restart(false); return; }
    if (!busy) { S.phase = 'ask'; S.tried = []; S.first.length = S.qi; feedback(null); paintOptions(); renderHead(); setNext(); }
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (t) { root.addEventListener(t, takeOver, { capture: true, passive: true }); });

  /* ---------- autoplay */
  function setGhost(k) {
    var bs = optButtons();
    bs.forEach(function (b, j) { b.classList.toggle('is-ghost', j === k); });
    ghost = k;
    if (!hl) return;
    if (k < 0) { hl.classList.remove('is-on'); return; }
    var b = bs[k];
    hl.style.height = b.offsetHeight + 'px';
    hl.style.transform = 'translate3d(0,' + b.offsetTop + 'px,0)';
    hl.classList.add('is-on');
  }
  function later(fn, ms) { clearTimeout(timer); timer = setTimeout(fn, ms); }
  function tick() {
    if (!auto || !visible) return;
    if (busy) return later(tick, 300);
    if (S.phase === 'summary') { setGhost(-1); return later(function () { restart(true); later(tick, 1300); }, 3800); }
    if (S.phase === 'solved') { setGhost(-1); advance(); return later(tick, 1200); }
    var Q = QS[S.qi], plan = Q.miss.concat([0]), want = -1;
    for (var j = 0; j < plan.length; j++) if (S.tried.indexOf(plan[j]) < 0) { want = plan[j]; break; }
    var k = S.order[S.qi].indexOf(want);
    if (ghost !== k) { setGhost(k); return later(tick, ghost === -1 ? 700 : 820); }
    setGhost(-1);
    choose(want);
    later(tick, want === 0 ? 2200 : 2000);
  }
  function wake() { if (auto && visible) later(tick, 900); }

  /* ---------- height: measure every state once, reserve the tallest */
  var measurer = el('div', 'dq-measure');
  measurer.setAttribute('aria-hidden', 'true');
  measurer.style.cssText = 'position:absolute;left:0;top:0;width:100%;visibility:hidden;pointer-events:none;';
  function measure() {
    var w = stage.clientWidth; if (!w) return;
    inner.style.setProperty('--dq-qh', '0px'); inner.style.setProperty('--dq-fh', '0px');
    stage.appendChild(measurer);
    var qh = 0, fh = 0, ph = 0, saveFb = fb.innerHTML, saveCls = fb.className;
    QS.forEach(function (Q, k) {
      measurer.innerHTML = ''; var p = buildQuestion(k, [0, 1, 2, 3], 'm'); measurer.appendChild(p);
      qh = Math.max(qh, p.querySelector('.dq-qb').offsetHeight);
      fb.className = 'dq-fb is-hint'; fb.innerHTML = '<span class="dq-fb-k">Hint</span>' + LEAD + ' <em>' + esc(Q.h) + '</em>'; fh = Math.max(fh, fb.offsetHeight);
      fb.className = 'dq-fb is-ok'; fb.innerHTML = '<span class="dq-fb-k">Confirmed</span>' + esc(Q.x); fh = Math.max(fh, fb.offsetHeight);
    });
    fb.className = saveCls; fb.innerHTML = saveFb;
    inner.style.setProperty('--dq-qh', qh + 'px'); inner.style.setProperty('--dq-fh', fh + 'px');
    measurer.innerHTML = ''; var q = buildQuestion(0, [0, 1, 2, 3], 'm'); measurer.appendChild(q); ph = q.offsetHeight;
    var savedFirst = S.first; S.first = [true, true, true, true, true, true];
    measurer.innerHTML = ''; var sm = buildSummary(); measurer.appendChild(sm); ph = Math.max(ph, sm.offsetHeight);
    S.first = savedFirst;
    measurer.innerHTML = ''; measurer.remove();
    stage.style.height = Math.ceil(ph) + 'px';
    if (ghost >= 0) setGhost(ghost);
  }

  /* ---------- boot */
  if (frozen) {
    fresh(true);
    S.qi = 3; S.first = [true, false, true]; /* "2 first-try": Q1 and Q3 */
    mountPanel(buildQuestion(3, S.order[3]), false);
    S.tried = [1, 0]; S.phase = 'solved'; /* Gravity missed earlier, then Friction */
    feedback('ok'); paintOptions(); renderHead(); setNext();
  } else {
    fresh(false);
    showQuestion(false);
  }
  measure();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(measure);
  var lastW = 0;
  if (window.ResizeObserver) new ResizeObserver(function () { var w = stage.clientWidth; if (w !== lastW) { lastW = w; measure(); } }).observe(root);
  else window.addEventListener('resize', measure);

  if (!frozen) {
    if (window.IntersectionObserver) {
      new IntersectionObserver(function (es) {
        var v = es[es.length - 1].isIntersecting;
        if (v === visible) return;
        visible = v;
        if (v) wake(); else { clearTimeout(timer); setGhost(-1); }
      }, { threshold: 0.35 }).observe(root);
    } else { visible = true; wake(); }
  }

  window.PTP = window.PTP || {};
  PTP.demos = PTP.demos || {};
  PTP.demos.quiz = {
    el: root,
    reset: function () { if (frozen) return; clearTimeout(timer); setGhost(-1); restart(false); wake(); }
  };
})();
