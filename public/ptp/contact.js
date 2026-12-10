/* Pens To Planes — enquiry. Four ways in (header, fixed button, footer, the plane), one sheet, one send. */
(function () {
  const dlg = document.getElementById('enquiry');
  if (!dlg) return;
  const ENDPOINT = '/api/contact';
  const sheet = dlg.querySelector('.enq-sheet'), write = dlg.querySelector('.enq-write'), done = dlg.querySelector('.enq-done');
  const form = dlg.querySelector('form'), status = dlg.querySelector('.enq-status'), send = dlg.querySelector('.enq-send'), sendLabel = send.querySelector('span');
  const title = dlg.querySelector('#enq-title');
  const canModal = typeof dlg.showModal === 'function';
  const coarse = matchMedia('(pointer: coarse)').matches;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let opener = null, source = 'link', openedAt = 0, busy = false, tried = false, sent = false;

  /* ------------------------------------------------------------------ open / close */
  function open(from, trigger) {
    if (!canModal) return false;
    if (dlg.open) return true;
    if (sent) reset();
    source = from || 'link'; opener = trigger || document.activeElement; openedAt = Date.now();
    dlg.classList.remove('is-closing');
    dlg.showModal();
    sheet.scrollTop = 0;
    // a keyboard should not cover the page the moment it opens on a phone
    (coarse ? title : form.elements.name).focus({ preventScroll: true });
    return true;
  }
  function close() {
    if (!dlg.open || dlg.classList.contains('is-closing')) return;
    const finish = () => { dlg.classList.remove('is-closing'); dlg.close(); };
    if (calm || document.documentElement.classList.contains('frozen')) return finish();
    dlg.classList.add('is-closing'); setTimeout(finish, 230);
  }
  dlg.addEventListener('close', () => {
    if (location.hash === '#talk') history.replaceState(null, '', location.pathname + location.search);
    if (opener && opener.focus && document.contains(opener)) opener.focus({ preventScroll: true });
    opener = null;
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  // a press that starts and ends on the backdrop closes; a drag out of a field does not
  let downOutside = false;
  const outside = (e) => { const r = dlg.getBoundingClientRect(); return e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom); };
  dlg.addEventListener('pointerdown', (e) => { downOutside = outside(e); });
  dlg.addEventListener('click', (e) => { if (downOutside && outside(e)) close(); downOutside = false; });
  dlg.querySelectorAll('[data-enquire-close]').forEach((b) => b.addEventListener('click', close));
  // the page behind scrolls and steers the plane from window-level listeners; keep the sheet's input to itself
  dlg.addEventListener('wheel', (e) => { e.stopPropagation(); if (!sheet.contains(e.target)) e.preventDefault(); }, { passive: false });
  for (const type of ['keydown', 'keyup']) dlg.addEventListener(type, (e) => e.stopPropagation());

  document.querySelectorAll('[data-enquire]').forEach((el) => el.addEventListener('click', (e) => {
    if (open(el.dataset.enquire || 'link', el)) e.preventDefault(); // otherwise the mailto: link still works
  }));
  const fromHash = () => { if (location.hash === '#talk') open('link'); };
  window.addEventListener('hashchange', fromHash); fromHash();

  /* ------------------------------------------------------------------ fields */
  const F = form.elements;
  const rules = {
    name(v) { return v.length < 2 ? 'Enter your name.' : v.length > 80 ? 'Keep the name under 80 characters.' : ''; },
    phone(v) { return !v ? 'Enter your phone number.' : !/^\+?\d{7,15}$/.test(v.replace(/[\s().-]/g, '')) ? 'Enter a phone number with 7 to 15 digits.' : ''; },
    email(v) { return v && (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/.test(v) || v.length > 254) ? 'Enter an email address like name@example.com, or leave this blank.' : ''; },
    message(v) { return v.length > 2000 ? 'Keep the message under 2,000 characters.' : ''; },
  };
  function check(name) {
    const el = F[name], msg = rules[name](el.value.trim()), out = document.getElementById('enq-' + name + '-err');
    out.textContent = msg;
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
    return !msg;
  }
  Object.keys(rules).forEach((name) => {
    F[name].addEventListener('blur', () => { if (tried || F[name].hasAttribute('aria-invalid')) check(name); });
    F[name].addEventListener('input', () => { if (F[name].hasAttribute('aria-invalid')) check(name); });
  });
  // optional choices can be un-chosen by pressing them again
  form.querySelectorAll('.enq-chip input').forEach((r) => {
    let was = false;
    r.addEventListener('pointerdown', () => { was = r.checked; });
    r.addEventListener('keydown', (e) => { if (e.key === ' ') was = r.checked; });
    r.addEventListener('click', () => { if (was) r.checked = false; was = false; });
  });
  const pick = (name) => { const r = form.querySelector('input[name="' + name + '"]:checked'); return r ? r.value : ''; };

  function setBusy(on) {
    busy = on;
    if (on) send.setAttribute('aria-disabled', 'true'); else send.removeAttribute('aria-disabled');
    sendLabel.textContent = on ? 'Sending' : 'Send enquiry';
  }
  function say(html) { status.innerHTML = html; if (html) status.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }); }
  const MAIL = '<a href="mailto:team@penstoplanes.com">team@penstoplanes.com</a>';
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function reset() {
    form.reset(); sent = false; tried = false; say('');
    Object.keys(rules).forEach((n) => { F[n].removeAttribute('aria-invalid'); document.getElementById('enq-' + n + '-err').textContent = ''; });
    done.hidden = true; write.hidden = false;
  }

  /* ------------------------------------------------------------------ send */
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    tried = true; say('');
    const bad = Object.keys(rules).filter((n) => !check(n));
    if (bad.length) { F[bad[0]].focus(); return; }
    const data = {
      name: F.name.value.trim(), email: F.email.value.trim(), phone: F.phone.value.trim(),
      klass: pick('klass'), board: pick('board'), topic: pick('topic'), message: F.message.value.trim(),
      website: F.website.value, elapsed: Date.now() - openedAt, source,
    };
    setBusy(true);
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(data), signal: ctl.signal });
      let body = null; try { body = await res.json(); } catch (err) {}
      if (res.ok && body && body.ok) return arrived(data, body);
      if (res.status === 400 && body && body.errors) {
        let first = null;
        for (const n of Object.keys(body.errors)) if (rules[n]) { F[n].setAttribute('aria-invalid', 'true'); document.getElementById('enq-' + n + '-err').textContent = body.errors[n]; first = first || F[n]; }
        if (first) first.focus(); else say('Some details were not accepted. Check them and send again, or email ' + MAIL + '.');
      } else if (res.status === 429) say('Too many enquiries from this connection in a short time. Wait a few minutes and send again, or email ' + MAIL + '.');
      else say('The enquiry did not send. Send it again in a moment, or email ' + MAIL + '.');
    } catch (err) {
      say((navigator.onLine === false ? 'You appear to be offline. Reconnect and send again' : 'The enquiry did not send. Check your connection and send again') + ', or email ' + MAIL + '.');
    } finally { clearTimeout(timer); setBusy(false); }
  });

  function arrived(data, body) {
    sent = true;
    const first = data.name.split(/\s+/)[0];
    done.querySelector('[data-enq-thanks]').innerHTML = 'Thank you, ' + esc(first) + '. Your enquiry has reached the team, and we will call or message you on <b>' + esc(data.phone) + '</b>.';
    done.querySelector('[data-enq-copy]').textContent = body.confirmation ? 'A confirmation is on its way to ' + data.email + '. If it is not there in a few minutes, look in spam.' : 'If you need to add anything, write to us at the address below.';
    write.hidden = true; done.hidden = false; sheet.scrollTop = 0;
    done.focus({ preventScroll: true });
    try { if (window.PTP && PTP.audio && PTP.audio.chime) PTP.audio.chime(5); } catch (err) {}
    try { if (window.__ptp && __ptp.poke) __ptp.poke(); } catch (err) {}
  }

  /* ------------------------------------------------------------------ the plane is a way in too */
  const hit = document.querySelector('.plane-hit'), tip = document.querySelector('.plane-tip');
  const P = window.__ptp;
  if (hit && tip && P && P.glider && P.camera && window.THREE) {
    const v = new THREE.Vector3(), half = Math.tan((P.camera.fov * Math.PI) / 360);
    let lx = -1, ly = -1, lr = -1, hover = false, hintUntil = 0, tw = 0;
    tip.firstElementChild.textContent = coarse ? 'Tap the plane to write to us' : 'Click the plane to write to us';
    function place() {
      requestAnimationFrame(place);
      if (dlg.open) return;
      const w = window.innerWidth, h = window.innerHeight, g = P.glider;
      v.copy(g.position).project(P.camera);
      const x = (v.x * 0.5 + 0.5) * w, y = (0.5 - v.y * 0.5) * h;
      const ppu = h / (2 * half * (P.camera.position.z - g.position.z));
      const r = Math.max(40, Math.min(0.8 * g.scale.x * ppu, 0.3 * Math.min(w, h) + 40));
      if (Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(r - lr) > 0.5) {
        lx = x; ly = y; lr = r;
        hit.style.width = hit.style.height = (2 * r).toFixed(1) + 'px';
        hit.style.transform = 'translate3d(' + (x - r).toFixed(1) + 'px,' + (y - r).toFixed(1) + 'px,0)';
        if (!tw) tw = tip.offsetWidth;
        const tx = Math.max(12, Math.min(w - tw - 12, x - tw / 2)), ty = Math.min(h - 48, y + r * 0.72);
        tip.style.transform = 'translate3d(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px,0)';
      }
      tip.classList.toggle('is-on', hover || performance.now() < hintUntil);
    }
    hit.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') { hover = true; P.poke(); } });
    hit.addEventListener('pointerleave', () => { hover = false; });
    hit.addEventListener('click', () => { hover = false; hintUntil = 0; P.poke(); open('plane', document.querySelector('.fab')); });
    window.addEventListener('resize', () => { tw = 0; lx = -1; });
    // say it once, after the page has settled, then get out of the way
    if (!document.documentElement.classList.contains('frozen')) setTimeout(() => { if (!dlg.open && window.scrollY < window.innerHeight * 0.5) hintUntil = performance.now() + 5200; }, 2600);
    requestAnimationFrame(place);
  } else if (hit) { hit.remove(); if (tip) tip.remove(); }

  (window.PTP = window.PTP || {}).enquire = open;
})();
