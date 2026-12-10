/* Pens To Planes — GLSL. Everything on screen is computed here: the fold, the paper, the light. */
(function () {
  const PTP = (window.PTP = window.PTP || {});

  const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash21(i),hash21(i+vec2(1,0)),f.x), mix(hash21(i+vec2(0,1)),hash21(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*vnoise(p); p=p*2.03+17.7; a*=0.5; } return s; }
`;

  /* The origami. Material point p (sheet coords) -> folded position. `c` is the centroid of the
     triangle the vertex belongs to, so every vertex of a facet takes the same rigid transform and
     creases stay exact. Folds: F2 corner to centre (45 deg), F3 edge to centre (22.5 deg), then
     keel, wings and winglets about lines of constant x in the flat-folded frame. */
  const FOLD = /* glsl */ `
#define PI 3.14159265359
uniform float uA, uB, uK, uWl, uEps;
uniform vec4 uTh;
uniform vec3 uKeel;
uniform float uTime, uFlutter, uCamber, uLift, uSeam;
uniform vec2 uElev;
const vec2 U2 = vec2(0.70710678, -0.70710678);
const vec2 U3 = vec2(0.38268343, -0.92387953);
vec2 refl2(vec2 v, vec2 u){ return 2.0*dot(u,v)*u - v; }
vec3 rotA(vec3 v, vec3 u, float th){ float c=cos(th), s=sin(th); return v*c + cross(u,v)*s + u*dot(u,v)*(1.0-c); }
float lay(float th){ return smoothstep(1.0, PI, th); }

vec3 foldPos(vec2 p, vec2 c, out vec2 q, out float layer){
  float s = c.x < 0.0 ? -1.0 : 1.0;
  vec3 P = vec3(p.x*s, p.y-uB, 0.0);
  vec2 cc = vec2(c.x*s, c.y-uB);
  vec2 qv = P.xy;
  float phi = atan(cc.x, -cc.y);
  float f2 = step(PI*0.25, phi);
  float f3 = step(PI*0.125, phi)*step(phi, PI*0.375);
  float th2 = s > 0.0 ? uTh.x : uTh.y;
  float th3 = s > 0.0 ? uTh.z : uTh.w;
  layer = 0.0;
  if(f2 > 0.5){ P = rotA(P, vec3(U2,0.0), th2); P.z += uEps*lay(th2); cc = refl2(cc, U2); qv = refl2(qv, U2); layer = 1.0; }
  if(f3 > 0.5){ float h = 1.5*uEps*lay(th3); P.z -= h; P = rotA(P, vec3(U3,0.0), th3); P.z += h; cc = refl2(cc, U3); qv = refl2(qv, U3); layer = f2 > 0.5 ? 2.0 : 3.0; }
  q = vec2(qv.x*s, qv.y+uB);

  // flat-folded frame: flutter, sag, camber, control surfaces
  vec2 w = vec2(P.x, P.y+uB);
  float xw = uA - uWl;
  float seam = smoothstep(0.0,0.16,w.x)*smoothstep(0.0,0.12,abs(w.x-uK))*smoothstep(0.0,0.1,abs(w.x-xw));
  float free = mix(1.0, seam, uSeam);
  float wx = w.x*s;
  float wave = sin(wx*1.7 + w.y*1.15 + uTime*0.9)*0.5 + sin(w.y*2.3 - wx*0.6 - uTime*0.63)*0.35 + sin(wx*3.1 + w.y*0.4 + uTime*1.37)*0.15;
  P.z += uFlutter * free * (0.028*wave*(0.35 + 0.4*dot(w,w)) + 0.05*w.x*w.x - 0.022*w.y*w.y + 0.012*wx*w.y);
  float span = clamp((w.x-uK)/(xw-uK), 0.0, 1.0);
  P.z += uCamber * seam * (0.05*sin(span*PI)*(0.5+0.5*cos(w.y*1.1)) );
  float el = s > 0.0 ? uElev.x : uElev.y;
  float hinge = smoothstep(-uB+0.42, -uB, w.y);
  P.z += uCamber * seam * el * hinge*hinge * 0.22 * smoothstep(0.0,0.2,span)*smoothstep(1.0,0.8,span);

  if(cc.x > xw){ vec2 r = vec2(P.x-xw, P.z); float g = uKeel.z; P.x = xw + r.x*cos(g) - r.y*sin(g); P.z = r.x*sin(g) + r.y*cos(g); }
  if(cc.x > uK){ vec2 r = vec2(P.x-uK, P.z); float bt = uKeel.y; P.x = uK + r.x*cos(bt) + r.y*sin(bt); P.z = -r.x*sin(bt) + r.y*cos(bt); }
  { float al = uKeel.x; vec2 r = vec2(P.x, P.z); P.x = r.x*cos(al) - r.y*sin(al); P.z = r.x*sin(al) + r.y*cos(al); }
  P.z -= uLift;
  P.x *= s; P.y += uB;
  return P;
}
`;

  const PAPER_VS_BODY = /* glsl */ `
invariant gl_Position;
attribute vec2 aCen;
varying vec2 vP; varying vec2 vQ; varying vec3 vN; varying vec3 vW; varying float vLayer;
uniform vec3 uSun; uniform float uShadowPass;
void main(){
  vec2 q; float layer; vec2 q2; float l2;
  vec3 P0 = foldPos(position.xy, aCen, q, layer);
  vec3 Px = foldPos(position.xy + vec2(0.006,0.0), aCen, q2, l2);
  vec3 Py = foldPos(position.xy + vec2(0.0,0.006), aCen, q2, l2);
  vec3 n = normalize(cross(Px-P0, Py-P0));
  vP = position.xy; vQ = q; vLayer = layer;
  vec4 W = modelMatrix * vec4(P0, 1.0);
  vN = normalize(mat3(modelMatrix) * n);
  if(uShadowPass > 0.5){ W.xy = W.xy*(22.0/(22.0-W.z)) - uSun.xy/uSun.z*(W.z*0.25); W.z = 0.0; }
  vW = W.xyz;
  gl_Position = projectionMatrix * viewMatrix * W;
}
`;

  PTP.paperVS = FOLD + PAPER_VS_BODY;

  const HOLES = /* glsl */ `
float holes(vec2 p){
  float d = 1e3;
  d = min(d, length(p - vec2(-uA+0.115,  0.0)));
  d = min(d, length(p - vec2(-uA+0.115,  0.86)));
  d = min(d, length(p - vec2(-uA+0.115, -0.86)));
  return d - 0.036;
}`;

  PTP.paperFS = /* glsl */ `
precision highp float;
#define PI 3.14159265359
varying vec2 vP; varying vec2 vQ; varying vec3 vN; varying vec3 vW; varying float vLayer;
uniform float uA, uB, uK, uWl, uTime;
uniform vec4 uTh; uniform vec3 uKeel;
uniform vec3 uSun, uSunCol, uSkyCol, uCam;
uniform sampler2D uInk;
uniform float uDraw[7]; uniform float uHeat[7];
uniform float uLattice, uPlan, uSolid, uHolo;
const vec2 U2 = vec2(0.70710678, -0.70710678);
const vec2 U3 = vec2(0.38268343, -0.92387953);
const vec2 U6 = vec2(0.92387953, -0.38268343);
${NOISE}
${HOLES}
float lineAA(float d, float w, float aa){ return 1.0 - smoothstep(w, w+aa, d); }
void main(){
  float hd = holes(vP);
  float aa = max(fwidth(vP.x), fwidth(vP.y)) * 1.2 + 1e-5;
  if(hd < 0.0) discard;

  vec3 V = normalize(uCam - vW);
  vec3 N = normalize(vN);
  float front = step(0.0, dot(N, V));
  N = mix(-N, N, front);
  float side = vP.x < 0.0 ? 1.0 : 0.0;   // 1 = left half
  float th2 = mix(uTh.x, uTh.y, side), th3 = mix(uTh.z, uTh.w, side);
  float p2 = smoothstep(0.0, PI, th2), p3 = smoothstep(0.0, PI, th3);
  float pk = smoothstep(0.0, 1.3, uKeel.x);

  // ---- paper body: cotton fibre, cockle, micro relief
  vec2 fp = vP;
  float grain = vnoise(fp*210.0)*0.5 + vnoise(fp*vec2(46.0, 380.0))*0.3 + vnoise(fp*vec2(420.0, 52.0))*0.2;
  float cloud = fbm(fp*3.2);
  vec3 dpx = dFdx(vW), dpy = dFdy(vW);
  vec2 dux = dFdx(vP), duy = dFdy(vP);
  vec3 T = normalize(dpx*duy.y - dpy*dux.y + 1e-6), Bt = normalize(-dpx*duy.x + dpy*dux.x + 1e-6);
  float e = 0.004;
  float g0 = fbm(fp*9.0), gx = fbm((fp+vec2(e,0.0))*9.0), gy = fbm((fp+vec2(0.0,e))*9.0);
  float h0 = vnoise(fp*150.0), hx = vnoise((fp+vec2(e*0.3,0.0))*150.0), hy = vnoise((fp+vec2(0.0,e*0.3))*150.0);
  vec2 bump = vec2(gx-g0, gy-g0)/e*0.010 + vec2(hx-h0, hy-h0)/(e*0.3)*0.0011;
  N = normalize(N - (T*bump.x + Bt*bump.y)*(front*2.0-1.0));

  vec3 paper = vec3(0.996, 0.990, 0.972) * (0.982 + 0.026*grain) * (0.992 + 0.016*cloud);
  vec3 inkCol = vec3(0.090, 0.200, 0.400);
  vec3 ruleCol = vec3(0.42, 0.56, 0.80);
  vec3 verm = vec3(0.851, 0.365, 0.224);

  // ---- ruled lines + margin (printed both sides)
  float ry = (uB - 0.34 - vP.y) / 0.0835;
  float rd = abs(fract(ry + 0.5) - 0.5) * 0.0835;
  float ruled = lineAA(rd, 0.0016, aa) * step(-0.5, ry) * step(ry, 29.5);
  float margin = lineAA(abs(vP.x - (-uA + 0.27)), 0.0022, aa);
  vec3 col = paper;
  ruled *= 1.0 - 0.85*smoothstep(0.0, 0.5, uKeel.z)*step(uA - uWl, abs(vQ.x));
  ruled *= 1.0 - 0.75*pk*(1.0 - smoothstep(uK*0.55, uK, abs(vQ.x)));
  col = mix(col, ruleCol, ruled*0.46);
  col = mix(col, verm, margin*0.62);

  // ---- fountain-pen sketches: full strength on the face, ghosted through the back
  vec2 uv = vec2(vP.x/(2.0*uA) + 0.5, vP.y/(2.0*uB) + 0.5);
  vec4 ink = texture2D(uInk, uv);
  vec4 inkSoft = texture2D(uInk, uv, 2.2);
  float feather = 0.9 + 0.25*(grain-0.5);
  col = mix(col, inkCol, mix(inkSoft.r*0.2, clamp(ink.r*1.3*feather,0.0,1.0)*0.9, front));
  col = mix(col, verm, mix(inkSoft.g*0.2, clamp(ink.g*1.4,0.0,1.0)*0.9, front));

  // ---- crease geometry in material space
  vec2 d = vec2(abs(vP.x), vP.y - uB);
  float r = length(d);
  float d45 = abs(d.x*U2.y - d.y*U2.x), d22 = abs(d.x*U3.y - d.y*U3.x), d67 = abs(d.x*U6.y - d.y*U6.x);
  float qx = abs(vQ.x);
  float dC = qx, dW = abs(qx - uK), dT = abs(qx - (uA - uWl));
  float qr = (uB - vQ.y)/(2.0*uB);
  float dr2 = mix(uDraw[0], uDraw[1], side), ht2 = mix(uHeat[0], uHeat[1], side);
  float dr3 = mix(uDraw[2], uDraw[3], side), ht3 = mix(uHeat[2], uHeat[3], side);
  float lw = 0.0026;
  float l45 = lineAA(d45, lw, aa), l22 = lineAA(d22, lw, aa), l67 = lineAA(d67, lw, aa)*step(0.0, d.x*U2.y - d.y*U2.x);
  float lC = lineAA(dC, lw, aa), lW = lineAA(dW, lw, aa), lT = lineAA(dT, lw, aa)*step(uB-2.0, -vQ.y+ (uB-2.0) + 2.0);
  float a2 = step(r/1.5, dr2), a3 = step(r/2.75, dr3);
  float aC = step(qr, uDraw[4]), aW = step(qr, uDraw[5]), aT = step(qr, uDraw[6]);
  // drafting plan: every crease still to come, as a fine dashed line
  float dash = step(0.5, fract(r*26.0)), dashq = step(0.5, fract(qr*74.0));
  float plan = max(max(l45*(1.0-a2), max(l22,l67)*(1.0-a3))*dash, max(max(lC*(1.0-aC), lW*(1.0-aW)), lT*(1.0-aT))*dashq);
  col = mix(col, mix(ruleCol, verm, 0.7), plan*0.34*uPlan);
  // scored: vermilion, laser-fine, cooling to an embossed crease once folded
  float sc = max(max(l45*a2*ht2, max(l22,l67)*a3*ht3), max(max(lC*aC*uHeat[4], lW*aW*uHeat[5]), lT*aT*uHeat[6]));
  float glow = max(max(exp(-d45*90.0)*a2*ht2, exp(-min(d22, d67+ (1.0-step(0.0, d.x*U2.y - d.y*U2.x)))*90.0)*a3*ht3), max(exp(-dC*90.0)*aC*uHeat[4], max(exp(-dW*90.0)*aW*uHeat[5], exp(-dT*90.0)*aT*uHeat[6])));
  col = mix(col, verm, clamp(sc,0.0,1.0)*0.95);
  col += verm*glow*0.10;
  float set = max(max(l45*a2*(1.0-ht2)*p2, max(l22,l67)*a3*(1.0-ht3)*p3), max(max(lC*aC*(1.0-uHeat[4]), lW*aW*(1.0-uHeat[5])), lT*aT*(1.0-uHeat[6]))*pk);

  // ---- luminous blueprint lattice inside the wing (flat-folded coordinates)
  float lat = 0.0, node = 0.0, pulse = 0.0;
  if(uLattice > 0.001){
    vec2 qd = vec2(qx, uB - vQ.y);
    float wing = smoothstep(uK+0.01, uK+0.05, qx)*(1.0 - smoothstep(uA-uWl-0.03, uA-uWl, qx));
    float reveal = smoothstep(0.0, 0.25, uLattice*1.25 - qd.y/(2.0*uB) + 0.02*sin(qx*18.0+uTime));
    float ribs = lineAA(abs(fract(qd.y/0.1835 + 0.5)-0.5)*0.1835, 0.0014, aa);
    float ang = atan(qd.x, qd.y);
    float sp = abs(fract(ang/(PI/32.0) + 0.5)-0.5)*(PI/32.0)*length(qd);
    float spars = lineAA(sp, 0.0014, aa)*step(PI/64.0, ang);
    float cells = lineAA(abs(fract(qx/0.0918 + 0.5)-0.5)*0.0918, 0.0012, aa)*0.45;
    vec2 cellId = vec2(floor(qd.y/0.1835 + 0.5), floor(ang/(PI/32.0) + 0.5));
    vec2 np = vec2(cellId.y*(PI/32.0), cellId.x*0.1835);
    vec2 npos = vec2(sin(np.x), cos(np.x))*np.y/max(cos(np.x),0.3);
    float hsh = hash21(cellId + 3.0);
    float nd = length(qd - npos);
    node = (1.0 - smoothstep(0.010, 0.010+aa, nd)) * step(0.72, hsh);
    float ring = lineAA(abs(nd - 0.024), 0.0015, aa) * step(0.82, hsh);
    lat = max(max(ribs, spars), max(cells, ring)) * wing * reveal;
    node *= wing*reveal;
    float trav = fract(uTime*0.11 + hsh);
    pulse = exp(-abs(fract(qd.y/(2.0*uB) - uTime*0.16) - 0.5)*26.0) * spars * wing * reveal;
    float halo = (exp(-sp*70.0)*0.5 + exp(-abs(fract(qd.y/0.1835 + 0.5)-0.5)*0.1835*70.0)*0.5) * wing * reveal;
    vec3 bp = vec3(0.13, 0.40, 0.98);
    col = mix(col, bp, clamp(lat*0.5 + halo*0.11, 0.0, 1.0)*uLattice);
    col = mix(col, verm, clamp(node + pulse*0.9, 0.0, 1.0)*uLattice);
  }

  // ---- light: raking sun, cool sky, light through the sheet
  float ndl = dot(N, uSun);
  float layers = step(0.5, vLayer);
  // contact shade where a folded flap sits above the base sheet
  float ao = 0.0;
  if(vLayer < 0.5){
    float e2 = (uB - 1.0) - vQ.y;                                   // below the first flap's free edge
    ao += exp(-max(e2,0.0)/0.045)*step(0.0,e2)*step(qx,1.0)*p2*(1.0-p3)*0.30;
    float e3 = -((qx) + (vQ.y - (uB-1.41421)))*0.70710678;            // outside the second flap's free edge
    ao += exp(-max(e3,0.0)/0.05)*step(0.0,e3)*p3*0.30;
  }
  ao += pk*front*smoothstep(uK, 0.0, qx)*0.26;                       // inside the keel
  ao += pk*(1.0-front)*smoothstep(uK+0.25, uK, qx)*0.16;             // under-wing root
  float lit = max(ndl, 0.0);
  float back = max(-ndl, 0.0);
  float thin = mix(1.0, 0.35, layers*max(p2,p3));
  vec3 light = uSkyCol*(0.765 + 0.03*N.z) + uSunCol*(0.54*lit) + vec3(1.0,0.90,0.74)*(0.36*back*thin + 0.03*thin);
  light *= 1.0 - ao;
  col *= light;
  float gz = pow(1.0 - max(dot(N,V),0.0), 3.0);
  col += uSunCol*0.045*pow(max(dot(N, normalize(uSun+V)),0.0), 22.0) + gz*0.05*uSkyCol;
  // holographic film on the wing surfaces
  vec3 holo = 0.5 + 0.5*cos(6.2831*(gz*1.6 + dot(N,uSun)*0.8 + vec3(0.0,0.33,0.67)));
  col = mix(col, col*(0.8+0.5*holo), uHolo*0.16*smoothstep(uK, uK+0.1, qx));
  // creases catch the light; cut edges read as a bright thread
  col += set*0.10*(0.4+lit);
  col -= lineAA(min(min(d45,d22),min(dC,dW)) - 0.004, lw, aa)*0.0;
  float dEdge = min(uA - abs(vP.x), uB - abs(vP.y));
  float edge = 1.0 - smoothstep(0.0, min(aa*1.6, 0.008), dEdge);
  col = mix(col, vec3(1.0,0.995,0.98)*(0.82+0.3*lit), edge*0.75);
  float hEdge = 1.0 - smoothstep(0.0, aa*1.5, hd);
  col = mix(col, col*0.86, hEdge);
  // soft shoulder so sunlit paper never clips flat
  col = mix(col, 1.0 - 0.12*exp(-(col-0.88)/0.12), step(0.88, col));

  float alpha = mix(0.82, 0.965, max(layers*max(p2,p3)*0.8, uSolid));
  alpha = mix(alpha, 1.0, max(edge*0.6, clamp(ink.r*front,0.0,1.0)*0.5));
  gl_FragColor = vec4(col*alpha, alpha);
}
`;

  PTP.shadowFS = /* glsl */ `
precision highp float;
varying vec2 vP; varying vec3 vW;
uniform float uA;
${HOLES}
void main(){ if(holes(vP) < 0.0) discard; gl_FragColor = vec4(0.30, 0.0, 0.0, 0.30); }
`;

  PTP.fsQuadVS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

  PTP.blurFS = /* glsl */ `
precision highp float;
varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uStep;
void main(){
  vec4 s = texture2D(uTex, vUv)*0.19648;
  s += (texture2D(uTex, vUv+uStep*1.4118) + texture2D(uTex, vUv-uStep*1.4118))*0.29690;
  s += (texture2D(uTex, vUv+uStep*3.2941) + texture2D(uTex, vUv-uStep*3.2941))*0.09447;
  s += (texture2D(uTex, vUv+uStep*5.1765) + texture2D(uTex, vUv-uStep*5.1765))*0.01038;
  gl_FragColor = s;
}
`;

  /* The drafting surface. It is the page itself: this pass only adds what the light does to it. */
  PTP.groundFS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D uShadow, uShadowWide;
uniform vec2 uRes; uniform float uTime, uShadowK, uView, uGobo, uScroll;
uniform vec4 uPrism;   // xy uv, z strength, w size
uniform vec2 uSun2;
${NOISE}
vec3 spectrum(float t){ return clamp(vec3(1.5-abs(4.0*t-1.0)*1.0, 1.5-abs(4.0*t-2.0), 1.5-abs(4.0*t-3.0)), 0.0, 1.0); }
void main(){
  float asp = uRes.x/uRes.y;
  vec2 w = (vUv-0.5)*vec2(asp,1.0)*uView;
  float s = texture2D(uShadow, vUv).r;
  float sw = texture2D(uShadowWide, vUv).r;
  float sh = (1.0 - exp(-2.3*s))*uShadowK;
  float amb = (1.0 - exp(-1.6*sw))*uShadowK*0.34;
  // window light: soft mullion shade drifting with the morning
  vec2 g = vec2(w.x*0.848 + w.y*0.53, -w.x*0.53 + w.y*0.848);
  g.x += uTime*0.045 + uScroll*0.35; g.y += uScroll*0.2;
  float bar = smoothstep(0.62, 0.0, abs(fract(g.x/6.4 + 0.3)-0.5)*6.4 - 0.20);
  float tr = smoothstep(0.5, 0.0, abs(fract(g.y/9.0 + 0.15)-0.5)*9.0 - 0.12);
  float fall = smoothstep(2.0, 9.5, length(w - vec2(-asp*uView*0.42, uView*0.46)));
  float shade = max(bar, tr*0.8)*0.040 + fall*0.030;
  shade *= uGobo * (0.9 + 0.2*fbm(w*0.35 + uTime*0.02));
  vec3 shCol = vec3(0.150, 0.185, 0.290);
  vec3 goboCol = vec3(0.22, 0.27, 0.40);
  float a1 = clamp(sh + amb*(1.0-sh), 0.0, 0.9);
  vec3 rgb = shCol*a1;
  float a = a1;
  rgb += goboCol*shade*(1.0-a); a += shade*(1.0-a);
  // prism: a small dispersed spectrum thrown along the sun direction
  if(uPrism.z > 0.001){
    vec2 pd = (vUv - uPrism.xy)*vec2(asp,1.0)*uView;
    vec2 ax = normalize(-uSun2);
    float along = dot(pd, ax), across = dot(pd, vec2(-ax.y, ax.x));
    float len = uPrism.w*2.6;
    float tA = along/len;
    float fan = 0.05 + max(tA+0.25,0.0)*0.30*uPrism.w*3.0;
    float tC = across/max(fan,1e-3)*0.5 + 0.5;
    float m = smoothstep(-0.25,0.0,tA)*smoothstep(1.0,0.5,tA)*smoothstep(0.0,0.1,tC)*smoothstep(1.0,0.9,tC);
    vec3 sp = spectrum(clamp(tC,0.0,1.0));
    float k = m*uPrism.z*0.55;
    rgb = rgb*(1.0-k) + mix(vec3(1.0), sp, 0.72)*k; a = a*(1.0-k) + k;
  }
  gl_FragColor = vec4(rgb, a);
}
`;

  /* Wind-tunnel streamlines, in glider space. */
  PTP.flowVS = /* glsl */ `
attribute float aT; attribute float aSide; attribute vec3 aSeed;
uniform float uTime, uB, uWidth, uProject, uFlow; uniform vec2 uRes; uniform vec3 uSun;
varying float vT; varying vec3 vSeed; varying float vFade;
vec3 path(float t, vec3 seed){
  float y = mix(2.25, -3.5, t);
  float x = seed.x, z = seed.y;
  float zw = 0.02;
  float hs = clamp((uB - y)*0.4142, 0.0, 0.86);
  float over = smoothstep(hs+0.30, hs-0.05, abs(x))*smoothstep(1.9,1.2,y)*smoothstep(-2.0,-1.3,y);
  float dz = z - zw;
  z += (dz >= 0.0 ? 1.0 : -1.0)*over*0.20*exp(-abs(dz)*2.6);
  x += (x >= 0.0 ? 1.0 : -1.0)*smoothstep(2.2,0.6,y)*smoothstep(-1.6,0.2,y)*0.10*exp(-abs(dz)*3.0)*(1.0-over);
  float behind = smoothstep(-1.1, -3.6, y);
  z -= behind*0.34*exp(-x*x*1.1);
  float tip = exp(-pow((abs(x)-0.92)/0.30, 2.0));
  float ang = behind*7.0 + seed.z*6.2831;
  float rad = 0.16*behind*tip*(0.6+seed.z);
  x += (x >= 0.0 ? 1.0 : -1.0)*(cos(ang)-1.0)*rad; z += sin(ang)*rad;
  z += 0.03*sin(y*1.7 + seed.z*20.0 + uTime*0.7);
  return vec3(x, y, z);
}
vec4 proj(vec3 p){
  vec4 W = modelMatrix*vec4(p,1.0);
  if(uProject > 0.5){ W.xy = W.xy*(22.0/(22.0-W.z)) - uSun.xy/uSun.z*(W.z*0.25); W.z = 0.0; }
  return projectionMatrix*viewMatrix*W;
}
void main(){
  vec4 c0 = proj(path(aT, aSeed));
  vec4 c1 = proj(path(aT+0.012, aSeed));
  vec2 dir = normalize((c1.xy/c1.w - c0.xy/c0.w)*uRes + 1e-6);
  vec2 nrm = vec2(-dir.y, dir.x);
  c0.xy += nrm*aSide*uWidth/uRes*c0.w*(0.6+0.8*aSeed.z);
  vT = aT; vSeed = aSeed; vFade = smoothstep(0.0,0.22,aT)*smoothstep(1.0,0.62,aT);
  gl_Position = c0;
}
`;
  PTP.flowFS = /* glsl */ `
precision highp float;
uniform float uTime, uFlow, uProject;
varying float vT; varying vec3 vSeed; varying float vFade;
void main(){
  float ph = fract(vT*2.6 - uTime*0.22*(0.7+0.6*vSeed.z) + vSeed.z*7.0);
  float pulse = smoothstep(0.0,0.5,ph)*smoothstep(1.0,0.86,ph);
  float accent = step(0.86, vSeed.z);
  vec3 col = mix(vec3(0.106,0.231,0.435), vec3(0.851,0.365,0.224), accent);
  float a = (0.07 + 0.50*pulse)*vFade*uFlow*(0.6+0.4*accent);
  if(uProject > 0.5){ col = vec3(0.12,0.18,0.32); a *= 0.10; }
  gl_FragColor = vec4(col*a, a);
}
`;

  /* Low-poly primitives riding the slipstream: faceted, lit like frosted acrylic. */
  PTP.primVS = /* glsl */ `
varying vec3 vW; uniform vec3 uSun; uniform float uShadowPass;
void main(){
  vec4 W = modelMatrix*vec4(position,1.0);
  if(uShadowPass > 0.5){ W.xy = W.xy*(22.0/(22.0-W.z)) - uSun.xy/uSun.z*(W.z*0.25); W.z = 0.0; }
  vW = W.xyz; gl_Position = projectionMatrix*viewMatrix*W;
}
`;
  PTP.primFS = /* glsl */ `
precision highp float;
varying vec3 vW; uniform vec3 uSun, uCam, uCol, uSunCol, uSkyCol; uniform float uAlpha, uGlass, uShadowPass, uFade;
void main(){
  if(uShadowPass > 0.5){ gl_FragColor = vec4(0.11*uFade*mix(1.0,0.5,uGlass)); return; }
  vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
  vec3 V = normalize(uCam - vW);
  if(dot(N,V) < 0.0) N = -N;
  float ndl = dot(N, uSun);
  float fr = pow(1.0 - max(dot(N,V),0.0), 2.5);
  vec3 col = uCol*(uSkyCol*0.62 + uSunCol*0.55*max(ndl,0.0)) + vec3(1.0,0.92,0.8)*0.22*max(-ndl,0.0)*uGlass;
  vec3 disp = 0.5 + 0.5*cos(6.2831*(fr*1.2 + ndl*0.5 + vec3(0.0,0.33,0.67)));
  col = mix(col, mix(vec3(1.0), disp, 0.55), uGlass*fr*0.75);
  col += pow(max(dot(N, normalize(uSun+V)),0.0), 40.0)*0.5*uGlass;
  float a = mix(uAlpha, 1.0, fr*uGlass)*uFade;
  gl_FragColor = vec4(min(col,1.0)*a, a);
}
`;
})();
