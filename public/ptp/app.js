/* Pens To Planes — director. Scroll sets the pose, the pointer flies it, the sun drifts on its own. */
(function () {
  const PTP = window.PTP, { A, B, K, WL } = PTP.dims;
  const qs = new URLSearchParams(location.search);
  const FROZEN = qs.has('t') ? parseFloat(qs.get('t')) || 0 : null;
  const START = qs.has('s') ? Math.min(1, Math.max(0, parseFloat(qs.get('s')) || 0)) : null;
  const DBG = { f: qs.has('f') ? parseFloat(qs.get('f')) : null, e: qs.has('e') ? qs.get('e').split(',').map(Number) : null, sc: qs.has('sc') ? parseFloat(qs.get('sc')) : 1.6 };
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (x, a, b) => clamp((x - a) / (b - a));
  const ez = (x) => x * x * x * (x * (6 * x - 15) + 10);
  const mix = (a, b, t) => a + (b - a) * t;
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const hex = (h) => V3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255);

  /* ------------------------------------------------------------------ renderer */
  const canvas = document.getElementById('stage');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' }); }
  catch (e) { document.documentElement.classList.add('no-gl'); document.querySelectorAll('.rv').forEach((n) => n.classList.add('in')); return; }
  renderer.setClearColor(0x000000, 0); renderer.autoClear = false;
  const D = 22, VIEW = 8;
  const camera = new THREE.PerspectiveCamera((2 * Math.atan(VIEW / 2 / D) * 180) / Math.PI, 1, 4, 60);
  camera.position.set(0, 0, D);
  const PREMULT = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
  const ADD = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor, depthTest: false, depthWrite: false };

  /* ------------------------------------------------------------------ shared uniforms */
  const U = {
    uA: { value: A }, uB: { value: B }, uK: { value: K }, uWl: { value: WL }, uEps: { value: 0.0045 },
    uTh: { value: new THREE.Vector4() }, uKeel: { value: V3(0, 0, 0) }, uTime: { value: 0 },
    uFlutter: { value: 1 }, uCamber: { value: 0 }, uSeam: { value: 0 }, uLift: { value: 0 }, uElev: { value: new THREE.Vector2() },
    uSun: { value: V3(-0.5, 0.52, 0.7).normalize() }, uSunCol: { value: V3(1.0, 0.955, 0.86) }, uSkyCol: { value: V3(0.93, 0.955, 1.0) },
    uCam: { value: camera.position }, uInk: { value: PTP.makeInk() },
    uDraw: { value: new Float32Array(7) }, uHeat: { value: new Float32Array(7) },
    uLattice: { value: 0 }, uPlan: { value: 1 }, uSolid: { value: 0 }, uHolo: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) }, uFlow: { value: 0 }, uPrimFade: { value: 0 },
  };
  const withU = (extra) => Object.assign({}, U, extra);

  /* ------------------------------------------------------------------ the sheet */
  const scene = new THREE.Scene(), shadowScene = new THREE.Scene();
  const glider = new THREE.Group(), gliderSh = new THREE.Group();
  scene.add(glider); shadowScene.add(gliderSh);
  const sheetGeo = PTP.buildSheet();
  const paperMat = new THREE.ShaderMaterial({ vertexShader: PTP.paperVS, fragmentShader: PTP.paperFS, uniforms: withU({ uShadowPass: { value: 0 } }), side: THREE.DoubleSide, depthWrite: false, depthFunc: THREE.LessEqualDepth, ...PREMULT });
  const depthMat = new THREE.ShaderMaterial({ vertexShader: PTP.paperVS, fragmentShader: PTP.shadowFS, uniforms: withU({ uShadowPass: { value: 0 } }), side: THREE.DoubleSide, colorWrite: false });
  const shadowMat = new THREE.ShaderMaterial({ vertexShader: PTP.paperVS, fragmentShader: PTP.shadowFS, uniforms: withU({ uShadowPass: { value: 1 } }), side: THREE.DoubleSide, ...ADD });
  const paper = new THREE.Mesh(sheetGeo, paperMat), paperDepth = new THREE.Mesh(sheetGeo, depthMat), paperSh = new THREE.Mesh(sheetGeo, shadowMat);
  for (const m of [paper, paperDepth, paperSh]) m.frustumCulled = false;
  paper.renderOrder = 1;
  glider.add(paperDepth, paper); gliderSh.add(paperSh);

  /* ------------------------------------------------------------------ airflow */
  const flowGeo = PTP.buildFlow();
  const flowMat = (project) => new THREE.ShaderMaterial({ vertexShader: PTP.flowVS, fragmentShader: PTP.flowFS, uniforms: withU({ uWidth: { value: 1.15 }, uProject: { value: project } }), side: THREE.DoubleSide, depthWrite: false, depthTest: !project, ...PREMULT });
  const flow = new THREE.Mesh(flowGeo, flowMat(0)), flowGround = new THREE.Mesh(flowGeo, flowMat(1));
  flow.frustumCulled = flowGround.frustumCulled = false; flow.renderOrder = 3; flowGround.renderOrder = 0;
  glider.add(flowGround, flow);

  /* ------------------------------------------------------------------ slipstream primitives */
  // per-primitive emphasis (prism, atom, orbit), driven by the 3D worlds index; shared by both twins
  const PF = [1, 1, 1];
  function makePrims(shadow) {
    const g = new THREE.Group();
    const mat = (col, alpha, glass) => new THREE.ShaderMaterial({
      vertexShader: PTP.primVS, fragmentShader: PTP.primFS,
      uniforms: { uSun: U.uSun, uCam: U.uCam, uSunCol: U.uSunCol, uSkyCol: U.uSkyCol, uCol: { value: col }, uAlpha: { value: alpha }, uGlass: { value: glass }, uShadowPass: { value: shadow ? 1 : 0 }, uFade: U.uPrimFade },
      side: THREE.DoubleSide, ...(shadow ? ADD : PREMULT), ...(shadow ? {} : { depthWrite: glass < 0.5 }),
    });
    const cobalt = hex(0x1b3b6f), verm = hex(0xd95d39), white = V3(0.99, 0.98, 0.96), glass = V3(0.80, 0.90, 1.0);
    const add = (geo, m, parent = g) => { const o = new THREE.Mesh(geo, m); o.renderOrder = 2; parent.add(o); return o; };
    // optical prism
    const prism = new THREE.Group(); g.add(prism);
    add(new THREE.CylinderGeometry(0.21, 0.21, 0.27, 3, 1), mat(glass, 0.34, 1), prism);
    if (!shadow) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.CylinderGeometry(0.211, 0.211, 0.272, 3, 1)), new THREE.ShaderMaterial({ vertexShader: PTP.primVS, fragmentShader: 'precision highp float; uniform float uFade; void main(){ float a = 0.7*uFade; gl_FragColor = vec4(vec3(0.106,0.231,0.435)*a, a); }', uniforms: { uSun: U.uSun, uShadowPass: { value: 0 }, uFade: U.uPrimFade }, depthWrite: false, ...PREMULT })); e.renderOrder = 2; prism.add(e); }
    // atom
    const atom = new THREE.Group(); g.add(atom);
    add(new THREE.IcosahedronGeometry(0.072, 0), mat(verm, 1, 0), atom);
    const pe = new THREE.Euler(), pq = new THREE.Quaternion();
    const rings = [], electrons = [];
    for (let i = 0; i < 3; i++) {
      const r = add(new THREE.TorusGeometry(0.25, 0.0042, 5, 80), mat(cobalt, 1, 0), atom);
      r.rotation.set(1.05, (i * Math.PI * 2) / 3, 0, 'YXZ'); rings.push(r);
      electrons.push(add(new THREE.IcosahedronGeometry(0.024, 0), mat(cobalt, 1, 0), r));
    }
    // planet and its orbit
    const orb = new THREE.Group(); g.add(orb);
    add(new THREE.IcosahedronGeometry(0.125, 1), mat(white, 1, 0), orb);
    const ring = add(new THREE.TorusGeometry(0.31, 0.0038, 5, 96), mat(cobalt, 1, 0), orb); ring.rotation.set(1.15, 0.3, 0);
    const moon = add(new THREE.IcosahedronGeometry(0.034, 0), mat(verm, 1, 0), ring);
    g.userData = { prism, atom, orb };
    g.update = (t, fade) => {
      g.visible = fade > 0.004;
      const pop = (d) => { const s = ez(seg(fade, d, d + 0.6)); return 0.001 + s; };
      prism.position.set(-0.62 + 0.03 * Math.sin(t * 0.7), -1.62 + 0.05 * Math.sin(t * 0.5 + 1), 0.34 + 0.05 * Math.sin(t * 0.9));
      pe.set(1.02 + 0.16 * Math.sin(t * 0.31), t * 0.22, 0.18 * Math.sin(t * 0.23), 'ZXY'); prism.quaternion.copy(glider.quaternion).invert().multiply(pq.setFromEuler(pe)); prism.scale.setScalar(pop(0.0) * 0.62 * PF[0]);
      atom.position.set(0.66 + 0.03 * Math.sin(t * 0.6 + 2), -1.72 + 0.05 * Math.sin(t * 0.45), 0.2 + 0.06 * Math.sin(t * 0.8 + 1));
      atom.rotation.set(t * 0.17, t * 0.23, 0); atom.scale.setScalar(pop(0.2) * 0.72 * PF[1]);
      electrons.forEach((e, i) => { const a = t * (1.5 + i * 0.35) + i * 2.1; e.position.set(0.25 * Math.cos(a), 0.25 * Math.sin(a), 0); });
      orb.position.set(0.04 + 0.04 * Math.sin(t * 0.5 + 4), -2.12 + 0.05 * Math.sin(t * 0.4 + 2), 0.4 + 0.05 * Math.sin(t * 0.7 + 3));
      orb.rotation.set(0.2, t * 0.12, 0.1); orb.scale.setScalar(pop(0.4) * 0.66 * PF[2]);
      { const a = t * 0.7; moon.position.set(0.31 * Math.cos(a), 0.31 * Math.sin(a), 0); }
    };
    return g;
  }
  const prims = makePrims(false), primsSh = makePrims(true);
  glider.add(prims); gliderSh.add(primsSh);

  /* ------------------------------------------------------------------ shadow targets + ground */
  const rtOpts = { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat, type: THREE.UnsignedByteType };
  const rtA = new THREE.WebGLRenderTarget(4, 4, rtOpts), rtB = new THREE.WebGLRenderTarget(4, 4, rtOpts), rtC = new THREE.WebGLRenderTarget(4, 4, rtOpts), rtD = new THREE.WebGLRenderTarget(4, 4, rtOpts);
  const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null); quad.frustumCulled = false; quadScene.add(quad);
  const blurMat = new THREE.ShaderMaterial({ vertexShader: PTP.fsQuadVS, fragmentShader: PTP.blurFS, uniforms: { uTex: { value: null }, uStep: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false });
  const groundMat = new THREE.ShaderMaterial({
    vertexShader: PTP.fsQuadVS, fragmentShader: PTP.groundFS, depthTest: false, depthWrite: false,
    uniforms: { uShadow: { value: rtA.texture }, uShadowWide: { value: rtD.texture }, uRes: U.uRes, uTime: U.uTime, uShadowK: { value: 0.42 }, uView: { value: VIEW }, uGobo: { value: 1 }, uScroll: { value: 0 }, uPrism: { value: new THREE.Vector4(0.5, 0.5, 0, 0.3) }, uSun2: { value: new THREE.Vector2(-0.7, 0.7) } },
  });
  function blur(src, dst, sx, sy) { blurMat.uniforms.uTex.value = src.texture; blurMat.uniforms.uStep.value.set(sx / src.width, sy / src.height); quad.material = blurMat; renderer.setRenderTarget(dst); renderer.render(quadScene, quadCam); }

  /* ------------------------------------------------------------------ layout + keyframes */
  const mobileMQ = matchMedia('(max-width: 820px)');
  let mobile = mobileMQ.matches, vw = 1, vh = 1, pixelScale = 1, maxDpr = 1;
  //   e = [pitch, roll, yaw]   pos = viewport fraction   sc = scale   h = height above the table
  const KF = [
    { el: '#hero', f: 0.098, pos: [0.70, 0.50], sc: 1.56, h: 2.0, e: [-0.34, 0.46, -0.13], sun: [-0.36, 0.72, 0.56], lat: 0, flow: 0, prim: 0, holo: 0, m: { pos: [0.52, 0.515], sc: 0.9, h: 1.25 } },
    { el: '#gamification', f: 0.452, pos: [0.265, 0.50], sc: 1.42, h: 2.2, e: [-0.66, -0.50, 0.40], sun: [0.44, 0.68, 0.56], lat: 0, flow: 0, prim: 0, holo: 0, m: { pos: [0.5, 0.235], sc: 0.84, h: 1.0 } },
    { el: '#worlds', f: 1.0, pos: [0.745, 0.44], sc: 1.42, h: 2.4, e: [-0.52, 0.16, 0.50], sun: [-0.46, 0.64, 0.60], lat: 1, flow: 1, prim: 1, holo: 1, m: { pos: [0.44, 0.2], sc: 0.82, h: 1.0 } },
    { el: '#quiz', f: 1.0, pos: [0.25, 0.50], sc: 1.2, h: 1.6, e: [-0.42, 0.05, -0.45], sun: [0.44, 0.68, 0.56], lat: 0.45, flow: 0.15, prim: 0, holo: 0.4, m: { pos: [0.5, 0.235], sc: 0.8, h: 1.0 } },
    { el: '#ai', f: 1.0, pos: [0.80, 0.50], sc: 1.3, h: 1.9, e: [-0.28, 0.0, -0.5], sun: [-0.46, 0.66, 0.58], lat: 1, flow: 0.12, prim: 0, holo: 0.9, m: { pos: [0.5, 0.235], sc: 0.8, h: 0.95 } },
    { el: '#footer', f: 1.0, pos: [0.76, 0.32], sc: 0.86, h: 3.3, e: [-0.80, 0.0, -0.60], sun: [-0.52, 0.60, 0.60], lat: 0.2, flow: 0, prim: 0, holo: 0.2, m: { pos: [0.6, 0.23], sc: 0.7, h: 1.6 } },
  ];
  KF.forEach((k) => { k.node = document.querySelector(k.el); k.q = new THREE.Quaternion().setFromEuler(new THREE.Euler(k.e[0], k.e[1], k.e[2], 'ZXY')); k.sunV = V3(...k.sun).normalize(); });
  let maxScroll = 1;
  function layout() {
    mobile = mobileMQ.matches; vw = window.innerWidth; vh = window.innerHeight;
    maxScroll = Math.max(1, document.documentElement.scrollHeight - vh);
    KF.forEach((k, i) => {
      const r = k.node.getBoundingClientRect(), top = r.top + window.scrollY;
      k.s = i === 0 ? 0 : i === KF.length - 1 ? maxScroll : clamp(mobile ? top + vh * 0.02 : top + r.height / 2 - vh / 2, 0, maxScroll);
    });
    maxDpr = Math.min(window.devicePixelRatio || 1, 2);
    applyRes();
  }
  function applyRes() {
    const pr = maxDpr * pixelScale;
    renderer.setPixelRatio(pr); renderer.setSize(vw, vh, false);
    const bw = Math.round(vw * pr), bh = Math.round(vh * pr);
    U.uRes.value.set(bw, bh);
    const hw = Math.max(2, Math.round(vw * 0.5)), hh = Math.max(2, Math.round(vh * 0.5));
    rtA.setSize(hw, hh); rtB.setSize(hw, hh); rtC.setSize(Math.round(hw / 2), Math.round(hh / 2)); rtD.setSize(Math.round(hw / 2), Math.round(hh / 2));
    camera.aspect = vw / vh; camera.updateProjectionMatrix();
  }

  /* ------------------------------------------------------------------ smooth scroll */
  const sc = { cur: 0, tgt: 0, last: 0, active: false, vel: 0 };
  const fine = matchMedia('(pointer: fine)').matches;
  if (fine) window.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const d = e.deltaMode === 1 ? e.deltaY * 34 : e.deltaMode === 2 ? e.deltaY * vh : e.deltaY;
    if (!sc.active) sc.cur = sc.tgt = window.scrollY;
    sc.tgt = clamp(sc.tgt + d, 0, maxScroll); sc.active = true;
  }, { passive: false });
  window.addEventListener('scroll', () => { if (!sc.active || Math.abs(window.scrollY - sc.last) > 3) { sc.cur = sc.tgt = window.scrollY; sc.active = false; } }, { passive: true });
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => { const n = document.querySelector(a.getAttribute('href')); if (n) { e.preventDefault(); sc.cur = window.scrollY; sc.tgt = n.getBoundingClientRect().top + window.scrollY; sc.active = true; } }));

  /* ------------------------------------------------------------------ pointer + keys */
  const ptr = { x: 0, y: 0, seen: false, kx: 0 };
  window.addEventListener('pointermove', (e) => { ptr.x = (e.clientX / vw) * 2 - 1; ptr.y = (e.clientY / vh) * 2 - 1; ptr.seen = true; }, { passive: true });
  window.addEventListener('pointerleave', () => { ptr.x *= 0.3; ptr.y *= 0.3; });
  window.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') ptr.kx = -1; if (e.key === 'ArrowRight') ptr.kx = 1; });
  window.addEventListener('keyup', (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') ptr.kx = 0; });
  const spring = (k, c) => ({ x: 0, v: 0, k, c, step(target, dt) { const a = (target - this.x) * this.k - this.v * this.c; this.v += a * dt; this.x += this.v * dt; return this.x; }, snap(t) { this.x = t; this.v = 0; } });
  const sRoll = spring(34, 6.4), sPitch = spring(30, 7), sYaw = spring(18, 6), sX = spring(22, 7), sY = spring(22, 7);

  /* ------------------------------------------------------------------ sound control */
  const soundBtn = document.querySelector('.sound');
  soundBtn.addEventListener('click', () => { const on = PTP.audio.toggle(); soundBtn.setAttribute('aria-pressed', on); soundBtn.querySelector('span').textContent = on ? 'Sound on' : 'Enable sound'; });

  /* ------------------------------------------------------------------ reveal */
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('.rv').forEach((n, i) => { n.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(n); });
  const veil = document.querySelector('.veil');
  // 3D worlds index: hover or focus a row to emphasise its model in the scene
  const focus = { i: qs.has('fx') ? parseInt(qs.get('fx'), 10) : -1, flow: 0 };
  document.querySelectorAll('[data-focus]').forEach((row) => {
    const on = () => { focus.i = +row.dataset.focus; }, off = () => { if (focus.i === +row.dataset.focus) focus.i = -1; };
    row.addEventListener('pointerenter', on); row.addEventListener('focus', on);
    row.addEventListener('pointerleave', off); row.addEventListener('blur', off);
  });
  const tm = { bank: document.getElementById('tm-bank'), pitch: document.getElementById('tm-pitch'), cl: document.getElementById('tm-cl') };

  /* ------------------------------------------------------------------ frame */
  const st = { f: 0, lat: 0, flowAmt: 0, prim: 0, holo: 0, scale: 1, h: 2, px: 0, py: 0, q: new THREE.Quaternion(), sun: V3(0, 0, 1), seg: 0 };
  const qFix = new THREE.Quaternion(), FWD = V3(0, 0, -1), tmpQ = new THREE.Quaternion(), tmpE = new THREE.Euler(), tmpV = V3(0, 0, 0), tmpV2 = V3(0, 0, 0);
  const FOLDS = [0.02, 0.08, 0.30, 0.36, 0.60, 0.64, 0.88], ENDS = [0.22, 0.28, 0.50, 0.56, 0.86, 0.92, 1.0];
  let prevF = null, prevSeg = -1, tPrev = performance.now(), t0 = tPrev, emaMs = 16.7, slow = 0, fastN = 0, frames = 0, tmN = 0;
  const stats = { fps: 60, ms: 16.7 };

  function direct(y) {
    let i = 0; while (i < KF.length - 2 && y >= KF[i + 1].s) i++;
    const a = KF[i], b = KF[i + 1];
    const u = seg(y, a.s, Math.max(a.s + 1, b.s));
    const w = ez(seg(u, 0.1, 0.9)), wf = ez(seg(u, 0.04, 0.96));
    const pa = mobile ? a.m : a, pb = mobile ? b.m : b;
    st.f = mix(a.f, b.f, wf); st.lat = mix(a.lat, b.lat, w); st.flowAmt = mix(a.flow, b.flow, w); st.prim = mix(a.prim, b.prim, w); st.holo = mix(a.holo, b.holo, w);
    st.scale = mix(pa.sc, pb.sc, w); st.h = mix(pa.h, pb.h, w) + Math.sin(w * Math.PI) * 0.45;
    st.px = mix(pa.pos[0], pb.pos[0], w); st.py = mix(pa.pos[1], pb.pos[1], w);
    st.q.slerpQuaternions(a.q, b.q, w); st.sun.copy(a.sunV).lerp(b.sunV, w).normalize();
    st.seg = u < 0.5 ? i : i + 1;
    if (DBG.f !== null) st.f = DBG.f;
    if (DBG.e) { st.q.setFromEuler(new THREE.Euler(DBG.e[0], DBG.e[1], DBG.e[2], 'ZXY')); st.px = 0.5; st.py = 0.5; st.scale = DBG.sc; }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dtReal = Math.min(0.05, (now - tPrev) / 1000); tPrev = now;
    const t = FROZEN !== null ? FROZEN : (now - t0) / 1000 + 2.0;
    const dt = FROZEN !== null ? 0 : dtReal;

    // scroll
    if (sc.active) {
      const before = sc.cur;
      sc.cur += (sc.tgt - sc.cur) * (1 - Math.exp(-dtReal * 8.5));
      if (Math.abs(sc.tgt - sc.cur) < 0.4) { sc.cur = sc.tgt; sc.active = false; }
      window.scrollTo(0, sc.cur); sc.last = window.scrollY; sc.vel = Math.abs(sc.cur - before) / Math.max(dtReal, 0.001);
    } else { sc.vel = Math.abs(window.scrollY - sc.cur) / Math.max(dtReal, 0.001); sc.cur = window.scrollY; }
    const y = sc.active ? sc.cur : window.scrollY;
    direct(y);
    if (mobile) veil.style.opacity = ez(seg(y, vh * 0.12, vh * 0.5)).toFixed(3);

    // fold state
    const f = clamp(st.f + (st.f < 0.2 ? 0.014 * Math.sin(t * 0.8) * (1 - seg(st.f, 0.06, 0.2)) : 0));
    U.uTh.value.set(Math.PI * ez(seg(f, 0.02, 0.22)), Math.PI * ez(seg(f, 0.08, 0.28)), Math.PI * ez(seg(f, 0.30, 0.50)), Math.PI * ez(seg(f, 0.36, 0.56)));
    const al = 1.466 * ez(seg(f, 0.60, 0.86)), be = 1.361 * ez(seg(f, 0.64, 0.92)), ga = 0.66 * ez(seg(f, 0.88, 1.0));
    U.uKeel.value.set(al, be, ga);
    U.uLift.value = K * Math.sin(al) * 0.9;
    U.uFlutter.value = 1 - 0.86 * ez(seg(f, 0.04, 0.62)); U.uSeam.value = seg(f, 0.56, 0.61); U.uCamber.value = ez(seg(f, 0.84, 1.0));
    U.uSolid.value = ez(seg(f, 0.3, 1.0));
    for (let i = 0; i < 7; i++) { U.uDraw.value[i] = ez(seg(f, FOLDS[i] - 0.1, FOLDS[i] - 0.015)); U.uHeat.value[i] = 1 - ez(seg(f, ENDS[i] - 0.02, ENDS[i] + 0.13)); }
    U.uHeat.value[6] = 1 - ez(seg(f, 0.93, 1.0)); U.uHeat.value[5] = 1 - ez(seg(f, 0.86, 0.98)); U.uHeat.value[4] = 1 - ez(seg(f, 0.8, 0.95));
    U.uLattice.value = st.lat; U.uHolo.value = st.holo; U.uFlow.value = st.flowAmt; U.uPrimFade.value = st.prim; U.uTime.value = t;
    U.uSun.value.copy(st.sun);
    if (prevF !== null) for (const x of FOLDS) if ((prevF - x) * (f - x) < 0 && Math.abs(f - prevF) < 0.2) PTP.audio.crease(0.7);
    prevF = f;
    if (prevSeg !== st.seg) { if (prevSeg >= 0) PTP.audio.chime(st.seg); prevSeg = st.seg; }
    PTP.audio.air(clamp(sc.vel / 2600), st.flowAmt);

    // pointer flight: springs give the bank and pitch a little aerodynamic lag and overshoot
    const fly = 0.45 + 0.55 * seg(f, 0.5, 1.0);
    const tx = clamp(ptr.x + ptr.kx * 0.9, -1.4, 1.4), ty = ptr.y;
    const tRoll = tx * 0.46 * fly, tPitch = -ty * 0.3 * fly, tYaw = -tx * 0.14 * fly;
    if (FROZEN !== null) { sRoll.snap(tRoll); sPitch.snap(tPitch); sYaw.snap(tYaw); sX.snap(tx); sY.snap(ty); }
    else { const n = 2, h = dt / n; for (let i = 0; i < n; i++) { sRoll.step(tRoll, h); sPitch.step(tPitch, h); sYaw.step(tYaw, h); sX.step(tx, h); sY.step(ty, h); } }
    U.uElev.value.set(clamp((tPitch - sPitch.x) * 3.0 + (tRoll - sRoll.x) * 3.2, -1, 1), clamp((tPitch - sPitch.x) * 3.0 - (tRoll - sRoll.x) * 3.2, -1, 1));

    // pose
    const intro = FROZEN !== null ? 1 : ez(seg((now - t0) / 1000, 0.1, 2.1)), out = 1 - intro;
    const hov = 1 - 0.5 * seg(f, 0.5, 1);
    const h = st.h + 0.07 * Math.sin(t * 0.83) + 0.03 * Math.sin(t * 1.9 + 1) + out * 1.1;
    const sx = (st.px + sX.x * 0.012) * vw, sy = (st.py + sY.x * 0.012) * vh;
    const gx = (sx / vw - 0.5) * VIEW * (vw / vh), gy = (0.5 - sy / vh) * VIEW, pk = (D - h) / D;
    glider.position.set(gx * pk + 0.03 * Math.sin(t * 0.5), gy * pk + 0.04 * Math.sin(t * 0.61 + 2), h);
    tmpE.set(sPitch.x + 0.035 * Math.sin(t * 0.62) * hov + 0.02 * Math.sin(t * 1.3) - out * 0.42, sRoll.x + 0.05 * Math.sin(t * 0.47 + 1) * hov - out * 0.3, sYaw.x + 0.024 * Math.sin(t * 0.39 + 2) + out * 0.34, 'ZXY');
    // cancel off-axis obliquity so a pose reads the same wherever it sits on the page
    tmpV.copy(glider.position).sub(camera.position).normalize(); qFix.setFromUnitVectors(FWD, tmpV);
    glider.quaternion.copy(qFix).multiply(st.q).multiply(tmpQ.setFromEuler(tmpE));
    glider.scale.setScalar(st.scale * (1 - out * 0.1));
    glider.updateMatrixWorld(true);
    gliderSh.position.copy(glider.position); gliderSh.quaternion.copy(glider.quaternion); gliderSh.scale.copy(glider.scale);
    {
      const k = FROZEN !== null ? 1 : 1 - Math.exp(-dtReal * 7);
      for (let i = 0; i < 3; i++) PF[i] += ((focus.i < 0 ? 1 : focus.i === i ? 1.35 : 0.85) - PF[i]) * k;
      focus.flow += ((focus.i === 3 ? 1 : 0) - focus.flow) * k;
      U.uFlow.value = st.flowAmt * (1 + 0.6 * focus.flow);
      flow.material.uniforms.uWidth.value = 1.15 * (1 + 0.45 * focus.flow);
    }
    prims.update(t, st.prim); primsSh.update(t, st.prim);
    flow.visible = st.flowAmt > 0.004; flowGround.visible = false;

    // prism spectrum on the table
    const gm = groundMat.uniforms;
    if (st.prim > 0.01) {
      prims.userData.prism.getWorldPosition(tmpV);
      { const zz = tmpV.z; tmpV2.set(tmpV.x * (D / (D - zz)) - (st.sun.x / st.sun.z) * zz * 0.25, tmpV.y * (D / (D - zz)) - (st.sun.y / st.sun.z) * zz * 0.25, 0).project(camera); }
      gm.uPrism.value.set(tmpV2.x * 0.5 + 0.5, tmpV2.y * 0.5 + 0.5, ez(seg(st.prim, 0.3, 1)), 0.2 * st.scale);
    } else gm.uPrism.value.z = 0;
    gm.uSun2.value.set(st.sun.x, st.sun.y).normalize();
    gm.uScroll.value = y / vh;
    gm.uShadowK.value = 0.34 * clamp(1 - 0.13 * (h - 2.2), 0.62, 1);

    // telemetry (3D worlds section)
    if ((tmN++ & 3) === 0 && st.flowAmt > 0.05) {
      const bank = (KF[2].e[1] * st.flowAmt + sRoll.x) * 57.2958, pitch = (sPitch.x + 0.07) * 57.2958;
      tm.bank.textContent = (bank >= 0 ? '+' : '−') + Math.abs(bank).toFixed(1) + '°';
      tm.pitch.textContent = (pitch >= 0 ? '+' : '−') + Math.abs(pitch).toFixed(1) + '°';
      tm.cl.textContent = clamp(0.38 + pitch * 0.055, 0, 1.4).toFixed(2);
    }

    // ---- render: shadow -> blur -> ground -> scene
    renderer.setRenderTarget(rtA); renderer.setClearColor(0x000000, 0); renderer.clear();
    renderer.render(shadowScene, camera);
    const r = clamp(0.55 + h * 0.42 * (mobile ? 0.6 : 1), 0.5, 2.4) * (vh / 1080 + 0.35);
    blur(rtA, rtB, r * 0.45, 0); blur(rtB, rtA, 0, r * 0.45); blur(rtA, rtB, r, 0); blur(rtB, rtA, 0, r);
    blur(rtA, rtC, 1.0, 0); blur(rtC, rtD, 0, 1.0); blur(rtD, rtC, 1.6, 0); blur(rtC, rtD, 0, 1.6);
    renderer.setRenderTarget(null); renderer.clear();
    quad.material = groundMat; renderer.render(quadScene, quadCam);
    renderer.render(scene, camera);

    // ---- adaptive resolution
    const ms = dtReal * 1000; emaMs = emaMs * 0.92 + ms * 0.08; frames++;
    stats.ms = emaMs; stats.fps = 1000 / emaMs;
    if (frames > 40 && FROZEN === null) {
      if (emaMs > 21) { slow++; fastN = 0; } else if (emaMs < 14) { fastN++; slow = 0; } else { slow = 0; fastN = 0; }
      if (slow > 24 && pixelScale > 0.5) { pixelScale = Math.max(0.5, pixelScale * 0.82); slow = 0; applyRes(); }
      if (fastN > 240 && pixelScale < 1) { pixelScale = Math.min(1, pixelScale * 1.12); fastN = 0; applyRes(); }
    }
  }

  /* ------------------------------------------------------------------ go */
  function jump() { const y = qs.has('k') ? KF[clamp(parseInt(qs.get('k')) || 0, 0, KF.length - 1)].s : START !== null ? START * maxScroll : null; if (y !== null) { window.scrollTo(0, y); sc.cur = sc.tgt = window.scrollY; sc.active = false; } }
  function start() {
    document.documentElement.classList.add(FROZEN !== null ? 'frozen' : 'live');
    requestAnimationFrame(() => document.documentElement.classList.add('on'));
    layout();
    jump();
    window.addEventListener('resize', layout);
    new ResizeObserver(() => { const m = Math.max(1, document.documentElement.scrollHeight - window.innerHeight); if (Math.abs(m - maxScroll) > 2) layout(); }).observe(document.body);
    window.__ptp = { ready: true, stats, st, glider, camera, poke() { if (FROZEN === null) { sRoll.v += 3.4; sPitch.v -= 1.8; } }, get scale() { return pixelScale; }, get max() { return maxScroll; }, gl: renderer.getContext() };
    requestAnimationFrame(frame);
  }
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  const fontsReady = document.fonts && document.fonts.ready ? Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1800))]) : Promise.resolve();
  layout(); requestAnimationFrame(() => {}); start();
  fontsReady.then(() => { layout(); jump(); });
})();
