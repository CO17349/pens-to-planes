/* Pens To Planes — the notebook's handwriting. Fountain-pen physics sketches drawn stroke by stroke
   into a canvas: red channel = cobalt ink, green channel = vermilion drafting marks. */
(function () {
  const PTP = (window.PTP = window.PTP || {});

  // single-stroke letterforms on a 4 x 6 grid (baseline 0, x-height 4)
  const G = {
    '0': '1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0', '1': '1,5 2,6 2,0', '2': '0,5 1,6 3,6 4,5 4,4 0,0 4,0',
    '3': '0,5 1,6 3,6 4,5 4,4 3,3 2,3|3,3 4,2 4,1 3,0 1,0 0,1', '4': '3,0 3,6 0,2 4,2',
    '5': '4,6 0,6 0,3.5 3,3.5 4,2.5 4,1 3,0 1,0 0,1', '6': '4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2.5 3,3.5 1,3.5 0,2.5',
    '7': '0,6 4,6 1.5,0', '8': '1,3.2 0,4 0,5 1,6 3,6 4,5 4,4 3,3.2 1,3.2 0,2.2 0,1 1,0 3,0 4,1 4,2.2 3,3.2',
    '9': '4,3.5 3,2.5 1,2.5 0,3.5 0,5 1,6 3,6 4,5 4,1 3,0 1,0 0,1',
    '.': '1.8,0 2.2,0.3', ',': '2,0.4 1.5,-0.8', '(': '3,7 2,5.5 1.7,3 2,0.5 3,-1', ')': '1,7 2,5.5 2.3,3 2,0.5 1,-1',
    '=': '0.5,2 3.5,2|0.5,3.6 3.5,3.6', '+': '0.5,2.8 3.5,2.8|2,1.2 2,4.4', '-': '0.5,2.8 3.5,2.8', '/': '0.5,-0.5 3.5,6.5',
    '°': '1,5 1.6,4.4 2.4,4.6 2.6,5.4 2,6 1.2,5.8 1,5',
    F: '0,0 0,6 4,6|0,3.2 3,3.2', L: '0,6 0,0 4,0', D: '0,0 0,6 2,6 4,4.5 4,1.5 2,0 0,0', R: '0,0 0,6 3,6 4,5 4,4 3,3 0,3|2,3 4,0',
    m: '0,0 0,4|0,3 1,4 2,3 2,0|2,3 3,4 4,3 4,0', a: '3.6,4 3.6,0|3.6,3 2.5,4 1,4 0,3 0,1 1,0 2.5,0 3.6,1',
    g: '3.6,4 3.6,-1 2.6,-2 1,-2 0.2,-1.3|3.6,3 2.5,4 1,4 0,3 0,1 1,0 2.5,0 3.6,1', x: '0,4 4,0|0,0 4,4',
    y: '0,4 2,0.3|4,4 1.2,-2', v: '0,4 2,0 4,4', n: '0,0 0,4|0,3 1.3,4 3,4 4,3 4,0', h: '0,6 0,0|0,3 1.3,4 3,4 4,3 4,0',
    i: '2,0 2,4|2,5.4 2,5.7', r: '0.5,0 0.5,4|0.5,3 1.8,4 3.5,3.8', t: '1.5,6 1.5,1 2.5,0 3.5,0.4|0.3,4 3.2,4',
    u: '0,4 0,1 1,0 2.7,0 4,1.2|4,4 4,0', s: '3.8,3.3 3,4 1,4 0.2,3.2 1,2.2 3,1.8 3.8,0.9 3,0 1,0 0.2,0.7',
    'θ': '1,0 0,1.5 0,4.5 1,6 2.6,6 3.6,4.5 3.6,1.5 2.6,0 1,0|0.2,3 3.4,3',
    e: '0.3,2.2 3.8,2.2 3.8,3 2.8,4 1.2,4 0.2,3 0.2,1 1.2,0 2.8,0 3.7,0.8', c: '3.7,3.2 2.8,4 1.2,4 0.2,3 0.2,1 1.2,0 2.8,0 3.7,0.8',
    o: '1.2,0 0.2,1 0.2,3 1.2,4 2.8,4 3.8,3 3.8,1 2.8,0 1.2,0', d: '3.7,6 3.7,0|3.7,3 2.6,4 1.1,4 0.1,3 0.1,1 1.1,0 2.6,0 3.7,1',
    l: '1.8,6 1.8,0.8 2.6,0', f: '3.4,5.6 2.6,6 1.8,5.4 1.8,0|0.6,3.8 3.2,3.8',
    p: '0.3,4 0.3,-2|0.3,3 1.4,4 2.9,4 3.9,3 3.9,1 2.9,0 1.4,0 0.3,1', w: '0,4 1,0 2,3 3,0 4,4', k: '0.3,6 0.3,0|3.6,4 0.3,1.6|1.5,2.5 3.8,0',
  };

  PTP.makeInk = function () {
    const W = 1536, H = Math.round(W * 1.41421356);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    let seed = 20261114;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    const jit = (a) => (rnd() - 0.5) * 2 * a;
    const X = (x) => ((x + 1) / 2) * W, Y = (y) => (1 - (y + 1.41421356) / 2.82842712) * H;
    const INK = 'rgb(255,0,0)', VER = 'rgb(0,255,0)';

    // one pen stroke: smoothed, slightly unsteady, pressure varies along its length
    function stroke(pts, { col = INK, w = 3.4, wob = 0.004, a = 0.95 } = {}) {
      if (pts.length < 2) return;
      w *= 1.22; a = Math.min(1, a * 1.12);
      const P = pts.map(([x, y]) => [X(x + jit(wob)), Y(y + jit(wob))]);
      ctx.strokeStyle = col;
      const passes = 2;
      for (let k = 0; k < passes; k++) {
        ctx.globalAlpha = a * (k ? 0.45 : 0.8);
        ctx.lineWidth = w * (k ? 0.55 : 1) * (0.85 + rnd() * 0.3);
        ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]);
        if (P.length === 2) ctx.lineTo(P[1][0] + jit(0.6), P[1][1] + jit(0.6));
        else {
          for (let i = 1; i < P.length - 1; i++) { const mx = (P[i][0] + P[i + 1][0]) / 2, my = (P[i][1] + P[i + 1][1]) / 2; ctx.quadraticCurveTo(P[i][0], P[i][1], mx, my); }
          ctx.lineTo(P[P.length - 1][0], P[P.length - 1][1]);
        }
        ctx.stroke();
      }
      // ink pooling where the nib lands and lifts
      ctx.globalAlpha = a * 0.5; ctx.fillStyle = col;
      for (const p of [P[0], P[P.length - 1]]) { ctx.beginPath(); ctx.arc(p[0], p[1], w * 0.62, 0, 6.283); ctx.fill(); }
    }
    const line = (x0, y0, x1, y1, o) => { const n = 5, pts = []; for (let i = 0; i <= n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]); stroke(pts, o); };
    const arrow = (x0, y0, x1, y1, o = {}) => {
      line(x0, y0, x1, y1, o);
      const ang = Math.atan2(y1 - y0, x1 - x0), L = o.head || 0.045;
      stroke([[x1 - L * Math.cos(ang - 0.42), y1 - L * Math.sin(ang - 0.42)], [x1, y1], [x1 - L * Math.cos(ang + 0.42), y1 - L * Math.sin(ang + 0.42)]], { ...o, wob: 0.002 });
    };
    const arc = (cx, cy, r, a0, a1, o, ry) => { const n = Math.max(8, Math.ceil(Math.abs(a1 - a0) * 9)), pts = []; for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n; pts.push([cx + r * Math.cos(t), cy + (ry || r) * Math.sin(t)]); } stroke(pts, o); };
    const dotted = (pts, o) => { for (let i = 0; i < pts.length - 1; i += 2) stroke([pts[i], pts[i + 1]], o); };
    function text(str, x, y, size, o = {}) {
      const u = size / 6; let cx = x; const slant = 0.16;
      for (const ch of str) {
        if (ch === ' ') { cx += u * 3.2; continue; }
        const g = G[ch]; if (!g) { cx += u * 3; continue; }
        const dy = jit(u * 0.25);
        for (const s of g.split('|')) stroke(s.split(' ').map((p) => { const [a, b] = p.split(',').map(Number); return [cx + (a + b * slant) * u, y + dy + b * u]; }), { w: 3.0, wob: u * 0.1, ...o });
        cx += u * (ch === 'm' || ch === 'w' ? 5.6 : ch === '.' || ch === ',' || ch === 'i' || ch === 'l' ? 3.6 : 5.2);
      }
      return cx;
    }

    // --- heading, underlined
    text('fig. 1', -0.66, 1.165, 0.085);
    stroke([[-0.67, 1.13], [-0.52, 1.122], [-0.36, 1.135], [-0.3, 1.128]], { w: 2.6 });
    text('5 . 10', 0.52, 1.17, 0.06, { w: 2.4, a: 0.7 });

    // --- 1. projectile: axes, launch vector, dotted arc, range
    {
      const ox = -0.6, oy = 0.34;
      arrow(ox, oy, ox + 1.05, oy, { w: 3.2 }); arrow(ox, oy, ox, oy + 0.62, { w: 3.2 });
      text('x', ox + 1.08, oy - 0.03, 0.07); text('y', ox - 0.03, oy + 0.67, 0.07);
      const pts = []; for (let i = 0; i <= 44; i++) { const t = i / 44; pts.push([ox + t * 0.92, oy + 4 * 0.44 * t * (1 - t)]); }
      dotted(pts, { w: 3.6 });
      arrow(ox, oy, ox + 0.21, oy + 0.33, { w: 4.2, head: 0.05 });
      text('v0', ox + 0.24, oy + 0.33, 0.075);
      arc(ox, oy, 0.12, 0, 1.0, { w: 2.6 }); text('θ', ox + 0.14, oy + 0.035, 0.065);
      line(ox, oy - 0.07, ox + 0.92, oy - 0.07, { w: 2.2, a: 0.7 }); line(ox, oy - 0.05, ox, oy - 0.09, { w: 2.2 }); line(ox + 0.92, oy - 0.05, ox + 0.92, oy - 0.09, { w: 2.2 });
      text('R', ox + 0.43, oy - 0.165, 0.07);
      stroke([[ox + 0.46, oy + 0.44], [ox + 0.46, oy + 0.02]], { w: 2, a: 0.5 }); text('h', ox + 0.49, oy + 0.2, 0.065, { a: 0.8 });
      text('(0,0)', ox - 0.1, oy - 0.1, 0.05, { w: 2.2, a: 0.75 });
    }
    // --- 2. prism: one ray in, a fan out
    {
      const cx = 0.5, cy = -0.12, s = 0.2;
      stroke([[cx - s, cy - s * 0.62], [cx + s, cy - s * 0.62], [cx, cy + s * 1.1], [cx - s, cy - s * 0.62]], { w: 3.6, wob: 0.002 });
      arrow(cx - 0.52, cy - 0.06, cx - 0.105, cy + 0.12, { w: 3 });
      line(cx - 0.105, cy + 0.12, cx + 0.1, cy + 0.14, { w: 2.4, a: 0.7 });
      for (const k of [0, 1, 2]) arrow(cx + 0.1, cy + 0.14, cx + 0.44, cy + 0.07 - k * 0.075, { w: 2.6, head: 0.035 });
      text('n = 1.5', cx - 0.17, cy - 0.27, 0.065);
      arc(cx - 0.105, cy + 0.12, 0.07, 2.2, 3.5, { w: 2.2 }); text('i', cx - 0.26, cy + 0.12, 0.06);
    }
    // --- 3. aerofoil on the right wing: streamlines, lift, drag
    {
      const cx = 0.53, cy = -0.98, c = 0.3;
      const top = [], bot = [];
      for (let i = 0; i <= 20; i++) { const t = i / 20, xx = cx - c + 2 * c * t; top.push([xx, cy + 0.12 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 1.0) * (1 - 0.25 * t)]); bot.push([xx, cy - 0.028 * Math.sin(Math.PI * t)]); }
      stroke(top, { w: 3.6, wob: 0.0015 }); stroke(bot, { w: 3.4, wob: 0.0015 });
      for (const k of [0.2, 0.3]) { const p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push([cx - c - 0.1 + (2 * c + 0.2) * t, cy + k * 0.62 + 0.07 * Math.sin(Math.PI * t) * (0.5 / (k * 3))]); } stroke(p, { w: 2.2, a: 0.7 }); }
      { const p = []; for (let i = 0; i <= 16; i++) { const t = i / 16; p.push([cx - c - 0.1 + (2 * c + 0.2) * t, cy - 0.085 - 0.012 * Math.sin(Math.PI * t)]); } stroke(p, { w: 2.2, a: 0.7 }); }
      arrow(cx - 0.05, cy + 0.06, cx - 0.05, cy + 0.36, { w: 4, head: 0.05 }); text('L', cx - 0.005, cy + 0.3, 0.07);
      arrow(cx + c, cy, cx + c + 0.2, cy, { w: 3.4 }); text('D', cx + c + 0.07, cy + 0.04, 0.065);
    }
    // --- 4. orbit on the left wing
    {
      const cx = -0.36, cy = -0.34;
      arc(cx, cy, 0.3, 0, 6.35, { w: 3 }, 0.17);
      arc(cx - 0.13, cy, 0.035, 0, 6.5, { w: 3.4 });
      for (let k = 0; k < 6; k++) { const a = (k / 6) * 6.283; line(cx - 0.13 + 0.05 * Math.cos(a), cy + 0.05 * Math.sin(a), cx - 0.13 + 0.075 * Math.cos(a), cy + 0.075 * Math.sin(a), { w: 2 }); }
      arc(cx + 0.27, cy + 0.075, 0.02, 0, 6.5, { w: 4 });
      line(cx - 0.13, cy, cx + 0.27, cy + 0.075, { w: 2, a: 0.6 }); text('r', cx + 0.05, cy + 0.07, 0.06, { a: 0.85 });
    }
    // --- 5. working, left wing
    text('F = ma', -0.62, -0.7, 0.085);
    text('g = 9.8', -0.62, -0.87, 0.075, { a: 0.9 });
    text('lift = drag ?', -0.62, -1.06, 0.062, { w: 2.6, a: 0.85 });
    stroke([[-0.63, -1.1], [-0.3, -1.095], [-0.08, -1.105]], { w: 2.2, a: 0.7 });
    // --- small wave, mid sheet
    { const p = []; for (let i = 0; i <= 40; i++) { const t = i / 40; p.push([-0.05 + t * 0.5, 0.92 + 0.05 * Math.sin(t * 6.283 * 2.5) * (1 - 0.3 * t)]); } stroke(p, { w: 2.8 }); line(-0.08, 0.92, 0.5, 0.92, { w: 1.8, a: 0.6 }); }

    // --- vermilion drafting marks: the fold angles, measured from the nose
    {
      const nx = 0, ny = 1.41421356, o = { col: VER, w: 2.6, wob: 0.0008 };
      arc(nx, ny, 0.42, -Math.PI / 2, -Math.PI / 4, o); arc(nx, ny, 0.64, -Math.PI / 2, -Math.PI / 2 + Math.PI / 8, o);
      text('45°', 0.19, ny - 0.56, 0.05, { col: VER, w: 2.2, wob: 0.0006 });
      text('22.5°', 0.035, ny - 0.76, 0.045, { col: VER, w: 2.2, wob: 0.0006 });
      for (const [px, py] of [[1, ny - 1], [-1, ny - 1], [1, ny - 2.41421], [-1, ny - 2.41421]]) { const s = Math.sign(px); line(px - s * 0.05, py, px - s * 0.012, py, o); }
      line(-0.03, 0, 0.03, 0, o); line(0, -0.03, 0, 0.03, o);
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8;
    return tex;
  };
})();
