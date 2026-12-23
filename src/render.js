// The world, drawn with WebGL2 at about 270 lines and scaled up. Every shape is generated here; there are no image or model files.
import { STEP, noise, mix, clamp, smooth, rng, roadAt } from './world.js';
const CH = 100, AHEAD = 9, BEHIND = 1; // chunk length in metres, chunks kept ahead and behind
const US = [-150, -115, -85, -62, -45, -32, -22, -15, -10, -6.5, -4.2, -3, 0, 3, 4.2, 6.5, 10, 15, 22, 32, 45, 62, 85, 115, 150];

const SKY = `
uniform vec3 uHor,uZen,uSun,uAmb,uDir; uniform float uDens,uHaze,uTime;
vec3 sky(vec3 d){
  vec3 c=mix(uHor,uZen,pow(smoothstep(0.,.75,max(d.y,0.)),.7));
  float s=max(dot(d,uDir),0.);
  return c+uSun*(pow(s,6.)*.28+pow(s,40.)*.35)*(1.-.75*uHaze);
}
vec3 fogged(vec3 c,vec3 p){
  float l=length(p); vec3 d=p/max(l,.001);
  float f=1.-exp(-pow(l*uDens,1.35)); f=max(f,(1.-exp(-l*uDens*3.))*smoothstep(-1.,-14.,p.y)*.75); // mist pools in the valleys
  return mix(c,sky(normalize(vec3(d.x,max(d.y,0.)*.5+.02,d.z))),f);
}`;
const HEAD = '#version 300 es\nprecision highp float;\n';
const LIT = `vec3 shade(vec3 c,vec3 n){ float k=max(dot(n,uDir)*.75+.25,0.); return c*(uAmb*(.72+.38*n.y)+uSun*k*.75*(1.-.7*uHaze)); }
vec3 lit(vec3 c,vec3 p,vec3 n){ return shade(c,dot(n,p)>0.?-n:n); }`;
const FLAT = 'vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));';

const P = {
  terrain: [`${HEAD}layout(location=0)in vec3 a;layout(location=1)in vec3 c;layout(location=2)in vec3 r;uniform mat4 uVP;uniform vec3 uOff;out vec3 vP,vC;out vec3 vR;void main(){vP=a+uOff;vC=c;vR=r;gl_Position=uVP*vec4(vP,1.);}`,
    `${HEAD}in vec3 vP,vC,vR;out vec4 o;${SKY}${LIT}
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){${FLAT} if(n.y<0.) n=-n; vec3 c=vC; float u=abs(vR.x), near=1.-smoothstep(25.,90.,length(vP)); vec2 g=floor(vec2(vR.x,vR.y)*vec2(5.,2.5)); float r=h(g);
  if(u<3.){ // the path: tarmac with a worn centre line, or pale gravel with wheel tracks
    vec3 tar=vec3(.36,.34,.40)+(r-.5)*.05*near; float line=step(u,.07)*step(fract(vR.y/6.),.5); tar=mix(tar,vec3(.86,.80,.66),line*.8); tar=mix(tar,vec3(.80,.74,.62),step(2.72,u)*step(u,2.84)*.7);
    vec3 gr=vec3(.66,.55,.43)+(r-.5)*.08*near; gr*=1.-.16*smoothstep(.5,.0,abs(u-1.1));
    c=mix(tar,gr,step(.5,vR.z)); n=normalize(mix(n,vec3(0,1,0),.8));
  } else c*=1.+(r-.5)*.30*near;
  o=vec4(fogged(shade(c,n),vP),1.);}`],
  plants: [`${HEAD}layout(location=0)in vec3 a;layout(location=1)in vec4 c;layout(location=2)in vec4 i;layout(location=3)in vec4 t;uniform mat4 uVP;uniform vec3 uOff;uniform float uTime2;out vec3 vP,vC;
void main(){float s=sin(t.x),k=cos(t.x);vec3 p=a*vec3(i.w*t.z,i.w,i.w*t.z);p=vec3(p.x*k-p.z*s,p.y,p.x*s+p.z*k);p.x+=sin(uTime2*1.3+i.x*.3+i.z*.2)*.035*p.y*c.a;vP=p+i.xyz+uOff;
float v=t.y;vec3 leaf=v<.62?mix(vec3(.13,.30,.27),vec3(.24,.42,.28),v/.62):v<.85?mix(vec3(.62,.44,.20),vec3(.80,.47,.24),(v-.62)/.23):mix(vec3(.66,.30,.28),vec3(.80,.50,.52),(v-.85)/.15);
vC=mix(c.rgb,leaf*c.r*1.6,step(.5,c.a));gl_Position=uVP*vec4(vP,1.);}`,
    `${HEAD}in vec3 vP,vC;out vec4 o;${SKY}${LIT}void main(){${FLAT}o=vec4(fogged(lit(vC,vP,n),vP),1.);}`],
  bars: [`${HEAD}layout(location=0)in vec3 a;layout(location=1)in vec3 p;layout(location=2)in vec3 q;layout(location=3)in vec2 w;layout(location=4)in vec4 c;uniform mat4 uVP;out vec3 vP;out vec4 vC;
void main(){vec3 d=q-p,y=normalize(d+vec3(1e-5)),f=abs(y.y)>.97?vec3(0,0,1):vec3(0,1,0),x=normalize(cross(f,y)),z=cross(y,x);vP=p+d*a.y+x*a.x*w.x+z*a.z*w.y;vC=c;gl_Position=uVP*vec4(vP,1.);}`,
    `${HEAD}in vec3 vP;in vec4 vC;out vec4 o;${SKY}${LIT}void main(){${FLAT}o=vec4(fogged(mix(lit(vC.rgb,vP,n),vC.rgb,vC.a),vP*(1.-.55*vC.a)),1.);}`],
  glow: [`${HEAD}layout(location=0)in vec4 a;layout(location=1)in vec4 c;uniform mat4 uVP;uniform float uH;out vec4 vC;void main(){gl_Position=uVP*vec4(a.xyz,1.);gl_PointSize=max(1.,a.w*uH/max(gl_Position.w,.2));vC=c;}`,
    `${HEAD}in vec4 vC;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(vC.rgb*vC.a*pow(max(1.-d,0.),2.),1.);}`],
  sky: [`${HEAD}out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;gl_Position=vec4(v,.99999,1.);}`,
    `${HEAD}in vec2 v;out vec4 o;uniform vec3 uX,uY,uZ;uniform vec2 uTan;uniform float uNight;${SKY}
float h1(float x){return fract(sin(x*127.1)*43758.5);}float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float n1(float x){float i=floor(x),f=x-i;return mix(h1(i),h1(i+1.),f*f*(3.-2.*f));}
float n2(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}
void main(){vec3 d=normalize(uZ+uX*v.x*uTan.x+uY*v.y*uTan.y);vec3 c=sky(d);float s=dot(d,uDir);
  c=mix(c,uSun*1.25,smoothstep(.9986,.9990,s)*(1.-.85*uHaze)); // sun disc
  vec2 st=floor(d.xz/max(d.y,.05)*90.);c+=step(.9965,h2(st))*uNight*smoothstep(.15,.5,d.y)*(1.-uHaze)*.7; // last stars
  if(d.y>.02){vec2 q=d.xz/(d.y+.12)*1.1+uTime*.004;float k=n2(q*vec2(1.,2.6))*.6+n2(q*vec2(2.3,6.))*.4;c=mix(c,uHor*1.05+uSun*.12,smoothstep(.52,.8,k)*smoothstep(.02,.2,d.y)*.55);}
  float az=atan(d.x,-d.z);
  for(int i=0;i<3;i++){float f=float(i),r=n1(az*(3.2+f*2.1)+f*17.)*.6+n1(az*(9.+f*5.)+f*5.)*.28+n1(az*31.+f)*.07;float top=(.20-f*.055)*r+.015;
    if(d.y<top){vec3 m=mix(uZen*.75,uHor,.62-f*.17);c=mix(mix(m,uHor,smoothstep(top,-.03,d.y)*.7),sky(normalize(vec3(d.x,.03,d.z))),uHaze*.92);}}
  o=vec4(c,1.);}`],
  post: [`${HEAD}out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0.,1.);}`,
    `${HEAD}in vec2 v;out vec4 o;uniform sampler2D uT;uniform float uClear;
const float B[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){vec3 c=texture(uT,v).rgb;c=c/(1.+max(max(c.r,max(c.g,c.b))-.85,0.)*.6);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,.82+.38*uClear);
  vec2 q=v-.5;c*=1.-dot(q,q)*.42;ivec2 p=ivec2(gl_FragCoord.xy)&3;float b=(B[p.x+p.y*4]+.5)/16.;o=vec4(floor(clamp(c,0.,1.)*17.+b)/17.,1.);}`],
};

// light through the ride: before dawn, sunrise, morning
const LIGHT = [
  { hor: [.72, .50, .54], zen: [.15, .18, .36], sun: [1.0, .52, .34], amb: [.44, .44, .62], el: .09, night: 1 },
  { hor: [.95, .72, .56], zen: [.32, .44, .64], sun: [1.0, .72, .44], amb: [.56, .56, .68], el: .17, night: .15 },
  { hor: [.90, .87, .76], zen: [.40, .62, .74], sun: [1.0, .90, .66], amb: [.62, .68, .72], el: .36, night: 0 },
];
const FONT = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7] };

function plantMeshes() { // position, colour; alpha 1 = leaf (tinted per plant and swaying), 0 = fixed colour
  const make = (f) => { const v = []; f((a, b, c, col, al) => { for (const p of [a, b, c]) v.push(...p, ...col, al); }); return new Float32Array(v); };
  const ring = (n, r, y, o = 0) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
  const cone = (tri, n, r, y0, y1, shade, o) => { const R = ring(n, r, y0, o); for (let i = 0; i < n; i++) tri(R[i], [0, y1, 0], R[(i + 1) % n], [shade, shade, shade], 1); };
  const trunk = (tri, r, h, c) => { const A = ring(5, r, -0.06), B = ring(5, r * 0.7, h); for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; tri(A[i], B[i], A[j], c, 0); tri(A[j], B[i], B[j], c, 0); } };
  const blob = (tri, cx, cy, cz, r, seed, al, col) => { const q = rng(seed), T = [cx, cy + r, cz], Bm = [cx, cy - r * 0.8, cz], U = ring(6, r * 0.85, cy + r * 0.4), L = ring(6, r * 0.95, cy - r * 0.3, 0.5); for (const p of [...U, ...L]) { p[0] += cx + (q() - 0.5) * r * 0.35; p[2] += cz + (q() - 0.5) * r * 0.35; p[1] += (q() - 0.5) * r * 0.25; }
    for (let i = 0; i < 6; i++) { const j = (i + 1) % 6, a = col || [0.72, 0.72, 0.72], b = col || [0.58, 0.58, 0.58], c = col || [0.42, 0.42, 0.42]; tri(U[i], T, U[j], a, al); tri(L[i], U[i], U[j], b, al); tri(L[i], U[j], L[j], b, al); tri(L[i], L[j], Bm, c, al); } };
  return [
    make((t) => { trunk(t, 0.035, 0.2, [.24, .18, .17]); cone(t, 7, 0.27, 0.13, 0.52, 0.46, 0); cone(t, 7, 0.21, 0.35, 0.75, 0.56, 0.5); cone(t, 6, 0.14, 0.58, 1, 0.68, 0.2); }), // pine
    make((t) => { trunk(t, 0.028, 0.55, [.62, .57, .52]); blob(t, 0, 0.7, 0, 0.27, 3, 1); blob(t, 0.14, 0.55, 0.06, 0.18, 5, 1); }), // broadleaf
    make((t) => { for (let i = 0; i < 5; i++) { const a = i * 2.4, r = 0.25 + (i % 3) * 0.1, x = Math.cos(a), z = Math.sin(a); t([x * .08 - z * .06, 0, z * .08 + x * .06], [x * r, 1 - (i % 3) * 0.2, z * r], [x * .08 + z * .06, 0, z * .08 - x * .06], [.62, .62, .62], 1); } }), // grass
    make((t) => blob(t, 0, 0.12, 0, 0.5, 9, 0, [.40, .37, .42])), // rock
    make((t) => { blob(t, 0, 0.4, 0, 0.5, 13, 1); blob(t, 0.4, 0.28, 0.1, 0.34, 17, 1); }), // bush
  ];
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser can\'t draw the world. Try an up-to-date Chrome, Edge, Safari or Firefox.');
  const prog = {};
  for (const [k, [vs, fs]] of Object.entries(P)) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(k + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(k + ': ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; u[n] = gl.getUniformLocation(p, n); } prog[k] = { p, u };
  }
  const vbuf = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
  const attr = (loc, n, stride, off, div = 0) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div); };
  const meshes = plantMeshes().map((d) => ({ b: vbuf(d), n: d.length / 7 }));
  const empty = gl.createVertexArray();
  // shared index buffer for one terrain chunk
  const cols = US.length, rows = CH / STEP + 1, idx = []; for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, b = a + cols; (c < 12) ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, b, b + 1, a, b + 1, a + 1); }
  const ib = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
  // dynamic boxes: rider, lanterns, birds
  const box = []; { const f = [[0, 1, 2], [1, 0, 2], [2, 0, 1]]; for (const s of [-1, 1]) for (const [ax, u, w] of f) { const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; for (const [a, b] of q) { const p = [0, 0, 0]; p[ax] = s * .5; p[u] = a * .5; p[w] = b * .5; p[1] += .5; box.push(...p); } } }
  const MAXB = 900, bars = new Float32Array(MAXB * 12), barVAO = gl.createVertexArray(); gl.bindVertexArray(barVAO); vbuf(new Float32Array(box)); attr(0, 3, 3, 0); const barBuf = vbuf(bars, gl.DYNAMIC_DRAW); attr(1, 3, 12, 0, 1); attr(2, 3, 12, 3, 1); attr(3, 2, 12, 6, 1); attr(4, 4, 12, 8, 1);
  const MAXG = 200, glows = new Float32Array(MAXG * 8), glowVAO = gl.createVertexArray(); gl.bindVertexArray(glowVAO); const glowBuf = vbuf(glows, gl.DYNAMIC_DRAW); attr(0, 4, 8, 0); attr(1, 4, 8, 4);
  let nb = 0, ng = 0;
  const bar = (a, b, w, d, c, e = 0) => { if (nb < MAXB) bars.set([a[0], a[1], a[2], b[0], b[1], b[2], w, d, c[0], c[1], c[2], e], nb++ * 12); };
  const glow = (p, size, c, a) => { if (ng < MAXG) glows.set([p[0], p[1], p[2], size, c[0], c[1], c[2], a], ng++ * 8); };

  let W = 0, Hh = 0, fbo = gl.createFramebuffer(), tex, depth;
  function resize() {
    const dpr = devicePixelRatio || 1, dw = canvas.clientWidth * dpr, dh = canvas.clientHeight * dpr, k = Math.max(1, Math.round(dh / 270)), w = Math.max(2, Math.ceil(dw / k)), h = Math.max(2, Math.ceil(dh / k));
    if (w === W && h === Hh) return; W = canvas.width = w; Hh = canvas.height = h;
    if (tex) { gl.deleteTexture(tex); gl.deleteRenderbuffer(depth); }
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, W, Hh); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, Hh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }

  let R = null, chunks = new Map();
  const nearSample = (s) => clamp(Math.round(s / STEP), 0, R.n - 1);
  function ground(i, u) { // terrain height at road sample i, u metres to the right
    const h = R.H[i], x = R.X[i] + Math.cos(h) * u, z = R.Z[i] + Math.sin(h) * u, a = Math.abs(u), s = i * STEP;
    const side = (noise(s / 700, R.seed + 40) - 0.5) * 1.1, hills = noise(x / 34, z / 34) * 5 - 1.6, big = noise(x / 110, z / 110 + 50) * 34 - 9;
    return R.Y[i] - 0.05 * smooth(3, 5, a) - 0.35 * smooth(3, 4.6, a) * (1 - smooth(5, 9, a)) + hills * smooth(4.5, 28, a) + big * smooth(14, 120, a) + u * side * 0.42 * smooth(5, 40, a);
  }
  function gravelAt(s) { let a = 0, b = R.segs.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (R.segs[m].s <= s) a = m; else b = m - 1; } return R.segs[a].surface === 'gravel' ? 1 : 0; }
  function buildChunk(k) {
    const i0 = k * CH / STEP, ox = R.X[i0], oy = R.Y[i0], oz = R.Z[i0], v = new Float32Array(rows * cols * 9); let o = 0;
    for (let r = 0; r < rows; r++) { const i = Math.min(i0 + r, R.n - 1), h = R.H[i], cx = Math.cos(h), sx = Math.sin(h), s = i * STEP, gv = gravelAt(s), ext = i === 0 ? 40 : 0;
      for (const u of US) { const x = R.X[i] + cx * u, z = R.Z[i] + sx * u, a = Math.abs(u), m = noise(x / 45, z / 45 + 9), w = smooth(3, 10, a);
        const grass = [mix(.42, .30, m), mix(.50, .44, m), mix(.27, .30, m)], floor = [.34, .31, .27], f = smooth(18, 50, a) * 0.7;
        v.set([x - ox, ground(i, u) - oy, z - oz + ext, mix(.52, mix(grass[0], floor[0], f), w), mix(.47, mix(grass[1], floor[1], f), w), mix(.33, mix(grass[2], floor[2], f), w), u, (k * CH) % 600 + r * STEP - ext, gv], o); o += 9; } }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = [vbuf(v)]; attr(0, 3, 9, 0); attr(1, 3, 9, 3); attr(2, 3, 9, 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    // plants
    const q = rng(R.seed * 7919 + k), lists = meshes.map(() => []), s0 = k * CH, dens = smooth(0.25, 0.7, noise(s0 / 520, R.seed + 3)), warm = smooth(0.5, 0.75, noise(s0 / 900, R.seed + 5)), blossom = smooth(0.68, 0.8, noise(s0 / 1300, R.seed + 6));
    const put = (m, u, along, size, tint, fat = 1) => { const f = along / STEP, r = Math.min(Math.floor(f), rows - 2), t = f - r, i = Math.min(i0 + r, R.n - 2), h = mix(R.H[i], R.H[i + 1], t), x = mix(R.X[i], R.X[i + 1], t) + Math.cos(h) * u, z = mix(R.Z[i], R.Z[i + 1], t) + Math.sin(h) * u;
      // height of the drawn triangle, so nothing floats
      let c = 0; while (c < cols - 2 && US[c + 1] < u) c++; const w = (u - US[c]) / (US[c + 1] - US[c]), y = mix(mix(ground(i, US[c]), ground(i, US[c + 1]), w), mix(ground(i + 1, US[c]), ground(i + 1, US[c + 1]), w), t);
      lists[m].push(x - ox, y - oy - 0.05 * size, z - oz, size, q() * 6.28, tint, fat, 0); };
    const side = () => (q() < 0.5 ? -1 : 1);
    for (let i = Math.round(60 + 210 * dens); i > 0; i--) { const a = 7.5 + 130 * q() ** 1.5, leafy = q() < 0.16 + 0.55 * warm, tint = leafy ? (q() < warm ? mix(.62, .84, q()) : q() * .6) : q() * .5; if (a < 13 && q() < 0.5) continue; put(leafy ? 1 : 0, side() * a, q() * CH, leafy ? 5 + q() * 5 : 6 + q() * 10, q() < blossom * 0.7 && leafy ? .86 + q() * .13 : tint, 0.85 + q() * 0.4); }
    for (let i = 0; i < 420; i++) put(2, side() * (3.5 + 17 * q() ** 1.7), q() * CH, 0.35 + q() * 0.6, q() < 0.1 ? .86 + q() * .13 : q() < 0.25 ? .62 + q() * .12 : .25 + q() * .35, 0.8);
    for (let i = 0; i < 16; i++) put(3, side() * (5 + 60 * q() ** 2), q() * CH, 0.4 + 1.8 * q() ** 3, 0);
    for (let i = 0; i < 40; i++) put(4, side() * (5 + 45 * q() ** 1.4), q() * CH, 0.6 + q() * 1.3, q() < warm ? .62 + q() * .2 : q() * .5);
    const plants = lists.map((L, m) => { if (!L.length) return null; const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, meshes[m].b); attr(0, 3, 7, 0); attr(1, 4, 7, 3); bufs.push(vbuf(new Float32Array(L))); attr(2, 4, 8, 0, 1); attr(3, 4, 8, 4, 1); return { a, n: L.length / 8, m }; }).filter(Boolean);
    gl.bindVertexArray(null); return { k, ox, oy, oz, vao, plants, bufs };
  }
  const drop = (c) => { gl.deleteVertexArray(c.vao); for (const p of c.plants) gl.deleteVertexArray(p.a); for (const b of c.bufs) gl.deleteBuffer(b); };
  function setRoute(route) { for (const c of chunks.values()) drop(c); chunks.clear(); R = route; }

  // camera and rider, in metres relative to the camera so 300 km from the start is as steady as the first metre
  const cam = { x: 0, y: 0, z: 0, set: false }, A = {}, B = {}, C = {};
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };
  function drawRider(st, crank, wheel) {
    const f = norm([Math.sin(A.heading), A.grade / 100, -Math.cos(A.heading)]), lean = st.lean, r0 = [Math.cos(A.heading), 0, Math.sin(A.heading)], up0 = norm(cross(r0, f)), up = norm(up0.map((x, i) => x * Math.cos(lean) + r0[i] * Math.sin(lean))), r = norm(cross(f, up));
    const o = [A.x + r0[0] * st.u - cam.x, A.y - cam.y, A.z + r0[2] * st.u - cam.z], p = (x, y, z) => [0, 1, 2].map((i) => o[i] + f[i] * x + up[i] * y + r[i] * z);
    const bike = [.16, .52, .56], dark = [.12, .11, .15], skin = [.78, .56, .44], jersey = [.93, .55, .24], shorts = [.17, .17, .24], cream = [.94, .90, .80];
    for (const x of [-.46, .56]) { const n = 14; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + wheel, b = (i + 1) / n * 6.283 + wheel; bar(p(x + Math.cos(a) * .33, .34 + Math.sin(a) * .33, 0), p(x + Math.cos(b) * .33, .34 + Math.sin(b) * .33, 0), .045, .045, dark); } for (let i = 0; i < 3; i++) { const a = i * 1.047 + wheel; bar(p(x + Math.cos(a) * .31, .34 + Math.sin(a) * .31, 0), p(x - Math.cos(a) * .31, .34 - Math.sin(a) * .31, 0), .012, .012, [.5, .5, .55]); } }
    const bob = Math.sin(crank * 2) * .012, bb = [0, .29], tube = (a, b, w = .04) => bar(p(...a), p(...b), w, w, bike);
    tube([0, .29, 0], [-.16, .88, 0]); tube([-.13, .78, 0], [.42, .82, 0]); tube([0, .29, 0], [.45, .70, 0], .05); tube([-.46, .34, 0], [0, .29, 0], .028); tube([-.46, .34, 0], [-.13, .78, 0], .028); tube([.41, .86, 0], [.56, .34, 0], .034);
    bar(p(-.30, .93, 0), p(-.04, .94, 0), .13, .05, dark); bar(p(.50, .92, -.21), p(.50, .92, .21), .035, .035, dark); bar(p(.46, .86, 0), p(.50, .92, 0), .035, .035, dark);
    const hip = [-.18, 1.0 + bob], sh = [.24, 1.40 + bob];
    for (const s of [-1, 1]) {
      const a = -crank + (s > 0 ? 0 : Math.PI), ft = [bb[0] + Math.cos(a) * .17, bb[1] + Math.sin(a) * .17 + .05], dx = ft[0] - hip[0], dy = ft[1] - hip[1], d = Math.min(Math.hypot(dx, dy), .89), l1 = .45, l2 = .46, t = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), b = Math.atan2(dy, dx) + t, kn = [hip[0] + Math.cos(b) * l1, hip[1] + Math.sin(b) * l1];
      bar(p(bb[0], bb[1], s * .06), p(ft[0], ft[1] - .05, s * .09), .025, .025, [.55, .55, .6]);
      bar(p(hip[0], hip[1], s * .09), p(kn[0], kn[1], s * .11), .15, .14, shorts); bar(p(kn[0], kn[1], s * .11), p(ft[0] - .03, ft[1] + .04, s * .11), .095, .09, skin); bar(p(ft[0] - .09, ft[1], s * .11), p(ft[0] + .14, ft[1] - .01, s * .11), .085, .07, cream);
      bar(p(sh[0], sh[1] - .02, s * .19), p(.33, 1.13 + bob, s * .25), .085, .085, jersey); bar(p(.33, 1.13 + bob, s * .25), p(.52, .95, s * .2), .065, .065, skin);
    }
    bar(p(hip[0] - .03, hip[1] - .04, 0), p(sh[0], sh[1] + .03, 0), .36, .20, jersey); bar(p(sh[0], sh[1], 0), p(.33, 1.52 + bob, 0), .10, .11, skin); bar(p(.33, 1.50 + bob, 0), p(.37, 1.68 + bob, 0), .17, .19, skin); bar(p(.32, 1.61 + bob, 0), p(.37, 1.74 + bob, 0), .20, .27, cream);
    bar(p(-.24, .80, 0), p(-.24, .85, 0), .06, .04, [1, .22, .16], 1); glow(p(-.27, .83, 0), .5, [1, .2, .12], .5 + .3 * Math.sin(st.time * 5));
    // a soft contact shadow
    bar(p(-.8, .012, 0), p(.9, .012, 0), .42, .01, [.16, .15, .2], 0);
  }
  function drawLanterns(st) { // a gate at every knob change, with the level it asks for
    for (let i = Math.max(1, st.cueI - 1); i < st.cues.length; i++) { const c = st.cues[i]; if (c.s > st.s + 420 || c.s > R.length) break; if (c.s < st.s - 25) continue;
      roadAt(R, c.s, B); const rx = Math.cos(B.heading), rz = Math.sin(B.heading), p = (x, y) => [B.x + rx * x - cam.x, B.y + y - cam.y, B.z + rz * x - cam.z], up = c.level > (st.level ?? st.cues[i - 1].level), col = up ? [1, .66, .26] : [.55, .86, .80], wood = [.30, .22, .20];
      for (const x of [-3.9, 3.9]) { bar(p(x, -.4), p(x, 4.3), .16, .16, wood); const sw = Math.sin(st.time * 1.4 + x) * .06; bar(p(x * .86 + sw, 2.95), p(x * .86 + sw, 3.4), .30, .30, col, 1); bar(p(x * .86 + sw, 3.4), p(x * .86, 3.95), .03, .03, wood); glow(p(x * .86 + sw, 3.17), 3.6, col, .55); }
      bar(p(-4.3, 4.0), p(4.3, 4.0), .18, .16, wood);
      const str = String(c.level), px = .26; [...str].forEach((ch, k) => FONT[ch].forEach((row, y) => { for (let x = 0; x < 3; x++) if (row >> (2 - x) & 1) { const X = (x - 1 + (k - (str.length - 1) / 2) * 4) * px, Y = 4.35 + (4 - y) * px; bar(p(X - px * .45, Y), p(X + px * .45, Y), .1, px * .9, col, 1); } })); }
    // finish arch
    if (Math.abs(R.length - st.s) < 500) { roadAt(R, R.length, B); const rx = Math.cos(B.heading), rz = Math.sin(B.heading), p = (x, y) => [B.x + rx * x - cam.x, B.y + y - cam.y, B.z + rz * x - cam.z]; for (const x of [-4, 4]) bar(p(x, -.4), p(x, 5.5), .3, .3, [.94, .9, .8]); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) bar(p(-4 + i * .5, 5.25 + j * .5), p(-3.5 + i * .5, 5.25 + j * .5), .1, .5, (i + j) % 2 ? [.94, .9, .8] : [.15, .14, .2], .4); }
  }

  function draw(st) {
    resize(); const s = st.s; roadAt(R, s, A); roadAt(R, Math.max(0, s - 4.6), B); roadAt(R, s + 13, C);
    const back = s < 4.6 ? 4.6 - s : 0, ex = B.x - Math.sin(B.heading) * back + Math.cos(B.heading) * st.u * .5, ez = B.z + Math.cos(B.heading) * back + Math.sin(B.heading) * st.u * .5, ey = Math.max(B.y, A.y - 1.2) + 2.05;
    cam.x = ex; cam.z = ez; cam.y = ey;
    const T = [C.x + Math.cos(C.heading) * st.u * .4 - ex, C.y + 1.5 - ey, C.z + Math.sin(C.heading) * st.u * .4 - ez], F = norm(T), Rt = norm(cross(F, [st.lean * .25, 1, 0])), U = cross(Rt, F), ty = Math.tan((56 + Math.min(st.v, 28) * .55) * Math.PI / 360), tx = ty * W / Hh, n = .15, f = 1400;
    const VP = new Float32Array([Rt[0] / tx, U[0] / ty, F[0] * (f + n) / (f - n), F[0], Rt[1] / tx, U[1] / ty, F[1] * (f + n) / (f - n), F[1], Rt[2] / tx, U[2] / ty, F[2] * (f + n) / (f - n), F[2], 0, 0, -2 * f * n / (f - n), 0]);
    const q = clamp(st.light, 0, 1) * 2, i = Math.min(1, Math.floor(q)), t = q - i, L = (k) => LIGHT[i][k].map((x, j) => mix(x, LIGHT[i + 1][k][j], t)), haze = 1 - st.flow, el = mix(LIGHT[i].el, LIGHT[i + 1].el, t), grey = [.64, .63, .68];
    const hor = L('hor').map((x, j) => mix(x, grey[j] * (.75 + .3 * q / 2), haze * .55)), zen = L('zen').map((x, j) => mix(x, grey[j] * .8, haze * .6)), dir = norm([-.34, el, -1]);
    const env = (g) => { const u = prog[g].u; gl.useProgram(prog[g].p); if (u.uVP) gl.uniformMatrix4fv(u.uVP, false, VP); if (u.uHor) gl.uniform3fv(u.uHor, hor); if (u.uZen) gl.uniform3fv(u.uZen, zen); if (u.uSun) gl.uniform3fv(u.uSun, L('sun')); if (u.uAmb) gl.uniform3fv(u.uAmb, L('amb')); if (u.uDir) gl.uniform3fv(u.uDir, dir); if (u.uDens) gl.uniform1f(u.uDens, .0021 * 2 ** (haze * 3.1)); if (u.uHaze) gl.uniform1f(u.uHaze, haze); if (u.uTime) gl.uniform1f(u.uTime, st.time % 5000); return u; };

    const k0 = Math.floor(s / CH), last = Math.floor((R.n - 2) * STEP / CH) - 1; let made = 0;
    for (const [k, c] of chunks) if (k < k0 - BEHIND || k > k0 + AHEAD) { drop(c); chunks.delete(k); }
    for (let k = Math.max(0, k0 - BEHIND); k <= Math.min(last, k0 + AHEAD); k++) if (!chunks.has(k) && (made < 1 || k <= k0 + 2)) { chunks.set(k, buildChunk(k)); made++; } // at most one far chunk per frame

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, Hh); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    const vis = [...chunks.values()].sort((a, b) => a.k - b.k);
    let u = env('terrain'); for (const c of vis) { gl.uniform3f(u.uOff, c.ox - ex, c.oy - ey, c.oz - ez); gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0); }
    u = env('plants'); gl.uniform1f(u.uTime2, st.time % 5000); for (const c of vis) { gl.uniform3f(u.uOff, c.ox - ex, c.oy - ey, c.oz - ez); for (const pl of c.plants) { if (pl.m >= 2 && c.k > k0 + 2) continue; gl.bindVertexArray(pl.a); gl.drawArraysInstanced(gl.TRIANGLES, 0, meshes[pl.m].n, pl.n); } }
    nb = ng = 0; drawRider(st, st.crank, -st.s / .34); drawLanterns(st);
    for (let b = 0; b < 7; b++) { const a = st.time * .05 + b * .09, x = Math.sin(a) * 90 + b * 4, y = 34 + b % 3 * 2.5, z = -120 - Math.cos(a * .7) * 40 + (b % 4) * 5, w = Math.sin(st.time * 7 + b) * .55; for (const sd of [-1, 1]) bar([x, y, z], [x + sd * 1.3, y + w, z + .4], .4, .06, [.2, .19, .27]); }
    for (let g = 0; g < 46; g++) { const h = (g * 0.618) % 1, h2 = (g * 0.381) % 1, d = 3 + 34 * ((h2 * 41 - st.s * .029 + g) % 1 + 1) % 34, x = (h - .5) * 26, a = A.heading; glow([Math.sin(a) * d + Math.cos(a) * x, -1.2 + (g % 7) * .45 + Math.sin(st.time * .7 + g) * .3, -Math.cos(a) * d + Math.sin(a) * x], .10, [1, .86, .6], .55 * st.flow + .08); } // pollen in the light
    env('bars'); gl.bindVertexArray(barVAO); gl.bindBuffer(gl.ARRAY_BUFFER, barBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bars, 0, nb * 12); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, nb);
    u = env('sky'); gl.depthFunc(gl.LEQUAL); gl.uniform3fv(u.uX, Rt); gl.uniform3fv(u.uY, U); gl.uniform3fv(u.uZ, F); gl.uniform2f(u.uTan, tx, ty); gl.uniform1f(u.uNight, mix(LIGHT[i].night, LIGHT[i + 1].night, t)); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    u = env('glow'); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false); gl.uniform1f(u.uH, Hh / ty / 2); gl.bindVertexArray(glowVAO); gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, glows, 0, ng * 8); gl.drawArrays(gl.POINTS, 0, ng); gl.depthMask(true); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.DEPTH_TEST); gl.useProgram(prog.post.p); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1f(prog.post.u.uClear, st.flow); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { draw, setRoute, gl, info: () => ({ w: W, h: Hh, chunks: chunks.size, plants: [...chunks.values()].reduce((a, c) => a + c.plants.reduce((x, p) => x + p.n, 0), 0), error: gl.getError() }) };
}
