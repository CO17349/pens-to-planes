/* Pens To Planes — the sheet mesh. A fine grid, sliced along every crease of the fold plan so that
   each triangle lies wholly inside one facet. Vertices carry their triangle's centroid. */
(function () {
  const PTP = (window.PTP = window.PTP || {});
  const A = 1.0, B = 1.41421356, K = 0.215, WL = 0.135;
  PTP.dims = { A, B, K, WL };

  PTP.buildSheet = function (nx = 84, ny = 118) {
    const vx = [], vy = [];
    let tris = [];
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { vx.push(-A + (2 * A * i) / nx); vy.push(-B + (2 * B * j) / ny); }
    const id = (i, j) => j * (nx + 1) + i;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
      if ((i + j) & 1) tris.push(a, b, c, a, c, d); else tris.push(a, b, d, b, c, d);
    }
    // crease lines in material space: point + direction
    const N = [0, B];
    const dir = (deg) => { const r = (deg * Math.PI) / 180; return [Math.sin(r), -Math.cos(r)]; };
    const reflP = (p, u) => { const v = [p[0] - N[0], p[1] - N[1]]; const k = 2 * (v[0] * u[0] + v[1] * u[1]); return [N[0] + k * u[0] - v[0], N[1] + k * u[1] - v[1]]; };
    const reflD = (d, u) => { const k = 2 * (d[0] * u[0] + d[1] * u[1]); return [k * u[0] - d[0], k * u[1] - d[1]]; };
    const U2 = dir(45), U3 = dir(22.5);
    const lines = [{ p: [0, 0], d: [0, 1] }];
    for (const sgn of [1, -1]) {
      for (const deg of [22.5, 45, 67.5]) { const d = dir(deg); lines.push({ p: N, d: [d[0] * sgn, d[1]] }); }
      for (const x0 of [K, A - WL]) {
        const base = { p: [x0, 0], d: [0, 1] };
        const vB = { p: reflP(base.p, U3), d: reflD(base.d, U3) };
        const vD = { p: reflP(base.p, U2), d: reflD(base.d, U2) };
        const vC = { p: reflP(vB.p, U2), d: reflD(vB.d, U2) };
        for (const L of [base, vB, vD, vC]) lines.push({ p: [L.p[0] * sgn, L.p[1]], d: [L.d[0] * sgn, L.d[1]] });
      }
    }
    const EPS = 1e-7;
    for (const L of lines) {
      const nxn = -L.d[1], nyn = L.d[0];
      const dist = (i) => { const v = (vx[i] - L.p[0]) * nxn + (vy[i] - L.p[1]) * nyn; return Math.abs(v) < EPS ? 0 : v; };
      const cache = new Map();
      const cut = (i, j, di, dj) => {
        const key = i < j ? i * 1e7 + j : j * 1e7 + i;
        let k = cache.get(key);
        if (k === undefined) { const t = di / (di - dj); vx.push(vx[i] + (vx[j] - vx[i]) * t); vy.push(vy[i] + (vy[j] - vy[i]) * t); k = vx.length - 1; cache.set(key, k); }
        return k;
      };
      const out = [];
      for (let t = 0; t < tris.length; t += 3) {
        const v = [tris[t], tris[t + 1], tris[t + 2]];
        const dd = v.map(dist);
        const pos = dd.filter((x) => x > 0).length, neg = dd.filter((x) => x < 0).length;
        if (pos === 0 || neg === 0) { out.push(v[0], v[1], v[2]); continue; }
        if (pos + neg === 2) { // one vertex on the line, the others astride it
          const z = dd.indexOf(0), a = (z + 1) % 3, b = (z + 2) % 3;
          const m = cut(v[a], v[b], dd[a], dd[b]);
          out.push(v[z], v[a], m, v[z], m, v[b]);
          continue;
        }
        // one vertex alone on its side
        let s = 0;
        for (let k = 0; k < 3; k++) if (Math.sign(dd[k]) !== Math.sign(dd[(k + 1) % 3]) && Math.sign(dd[k]) !== Math.sign(dd[(k + 2) % 3])) s = k;
        const a = (s + 1) % 3, b = (s + 2) % 3;
        const m1 = cut(v[s], v[a], dd[s], dd[a]), m2 = cut(v[s], v[b], dd[s], dd[b]);
        out.push(v[s], m1, m2, m1, v[a], v[b], m1, v[b], m2);
      }
      tris = out;
    }
    const n = tris.length;
    const pos = new Float32Array(n * 3), cen = new Float32Array(n * 2);
    let w = 0;
    for (let t = 0; t < n; t += 3) {
      const a = tris[t], b = tris[t + 1], c = tris[t + 2];
      const area = (vx[b] - vx[a]) * (vy[c] - vy[a]) - (vx[c] - vx[a]) * (vy[b] - vy[a]);
      if (Math.abs(area) < 1e-12) continue;
      const cx = (vx[a] + vx[b] + vx[c]) / 3, cy = (vy[a] + vy[b] + vy[c]) / 3;
      for (const k of [a, b, c]) { pos[w * 3] = vx[k]; pos[w * 3 + 1] = vy[k]; pos[w * 3 + 2] = 0; cen[w * 2] = cx; cen[w * 2 + 1] = cy; w++; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, w * 3), 3));
    g.setAttribute('aCen', new THREE.BufferAttribute(cen.subarray(0, w * 2), 2));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 4);
    return g;
  };

  /* Streamline ribbons: N lines x M points, expanded to screen-space strips in the vertex shader. */
  PTP.buildFlow = function (N = 15, M = 96) {
    const t = [], side = [], seed = [], idx = [];
    let rnd = 7;
    const rand = () => { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };
    for (let i = 0; i < N; i++) {
      const upper = i % 3 !== 2;
      const x0 = ((i / (N - 1)) * 2 - 1) * 1.22 + (rand() - 0.5) * 0.06;
      const z0 = upper ? 0.10 + rand() * 0.22 : -0.16 - rand() * 0.2;
      const r = rand();
      const base = (t.length);
      for (let j = 0; j < M; j++) for (const s of [-1, 1]) { t.push(j / (M - 1)); side.push(s); seed.push(x0, z0, r); }
      for (let j = 0; j < M - 1; j++) { const a = base + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(t.length * 3), 3));
    g.setAttribute('aT', new THREE.BufferAttribute(new Float32Array(t), 1));
    g.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(side), 1));
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(seed), 3));
    g.setIndex(idx);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 8);
    return g;
  };
})();
