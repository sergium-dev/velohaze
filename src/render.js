// The world, drawn with WebGL2 at about 270 lines and scaled up. Every shape is generated here; there are no image or model files.
import { STEP, noise, mix, clamp, smooth, rng, roadAt } from './world.js';
import { drawnRoute, shownSlope } from './camera.js';
import { CH, N, US, WIDE, landFor, shown } from './land.js';
import { EACH, buildings, hides, sightsOf } from './build.js';
import { builtAt } from './near.js';
import { SEA } from './gpx.js';
const AHEAD = 9, BEHIND = 1; // chunks kept ahead and behind
const NEAR = 1, DETAIL = 60; // chunks ahead with grass, bushes and rocks; metres within which trees are fully detailed
const SHADE = [512, 96, 120]; // a stretch's shadow picture: pixels, metres across, metres along
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// The look, written into the shaders as constants so it costs nothing to use. The light itself comes from sky.js.
const DENSITY = .0024, STYLE = {
  FACET: .35, BANDS: .25, WRAP: .72, KEY: 1.05, THROUGH: 1.05, RAGGED: .8, WET: .55, RAYS: .7, DITHER: 34, SAT: 1.06, CONTRAST: .22, TOP: .75, POOL: 14,
  GRASSA: hex('#7d8a3f'), GRASSB: hex('#4f6b38'), FLOOR: hex('#6b5a3c'), DIRT: hex('#a08a5c'), TAR: hex('#6d6873'), GRAVEL: hex('#b39672'), PAVE: hex('#9a8f88'), PAINT: hex('#efe2c4'), WHITE: hex('#dfe6f2'),
  GREENA: hex('#23483a'), GREENB: hex('#5d7a3a'), WARMA: hex('#ab7f36'), WARMB: hex('#a85a34'), BLOOMA: hex('#c4606a'), BLOOMB: hex('#e3a0a0'),
};

const NOISE = `
uniform sampler2D uN;float h1(float x){return fract(sin(x*127.1)*43758.5);}float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5);}
float n2(vec2 p){return textureLod(uN,p/64.,0.).r;}`; // smooth noise, worked out once at the start (see bakes) because it is used all over the screen
const SKY = `
uniform vec3 uHor,uZen,uSun,uAmb,uGnd,uFar,uDir,uKey; uniform float uDens,uHaze,uTime,uGlow;
vec3 sky(vec3 d){
  vec3 c=mix(uHor,uZen,pow(smoothstep(0.,TOP,max(d.y,0.)),.7));
  float s=max(dot(d,uDir),0.),s2=s*s,s6=s2*s2*s2,s24=s6*s6*s6*s6; vec3 g=uSun*(s6*.30+s24*s24*.42)*uGlow;
  return 1.-(1.-c)*(1.-min(g,1.)); // light adds up without burning out to white
}
vec3 valley(vec3 c,vec3 d,float k){ // on a steep descent you look down into the valley: fields and woods (k), far below
  return mix(c,mix(mix(GRASSB*.55,GRASSA,smoothstep(.36,.6,k))*(uAmb+uSun*.55),uFar,.35),smoothstep(-.03,-.3,d.y)*.72*(1.-uHaze)); }
vec3 fogged(vec3 c,vec3 p){ // things fade first to the colour of the middle distance, then into the sky
  float l=length(p); vec3 d=p/max(l,.001);
  float f=1.-exp(-pow(l*uDens,1.35)); f=max(f,(1.-exp(-l*uDens*3.))*smoothstep(-1.,-POOL,p.y)*(.6+2.4/POOL)); // mist pools in the valleys
  vec3 s=valley(sky(normalize(vec3(d.x,max(d.y,0.)*.5+.02,d.z))),d,.47);
  return mix(c,mix(mix(uFar,s,.35),s,smoothstep(.15,.9,f)),f);
}`;
const LIT = `
uniform vec3 uLamp,uFwd; uniform float uLampOn,uShadow,uWhite;
vec3 soften(vec3 c){float m=max(c.r,max(c.g,c.b));return m>.62?c*((.62+.36*(1.-exp((.62-m)/.36)))/m):c;} // bright colours level off instead of clipping
vec3 shade(vec3 c,vec3 n,vec3 p,float leaf,float rough,float dark){ // dark = how much of the sun is blocked here
  float s=1.-dark*uShadow, k=clamp(dot(n,uKey)*WRAP+1.-WRAP+rough,0.,1.); k=mix(k,smoothstep(.30,.36,k)*.5+smoothstep(.62,.68,k)*.5,BANDS)*s;
  float b=max(dot(normalize(p),uDir),0.),back=b*b*b;
  vec3 lamp=vec3(0.); if(uLampOn>0.){vec3 h=p-uLamp;float q=length(h);lamp=vec3(1.,.88,.66)*uLampOn*smoothstep(.86,.985,dot(h,uFwd)/q)*exp(-q*.05)*min(q*.35,1.);} // the bike's headlight, at night
  return soften(c*(mix(uGnd,uAmb,n.y*.5+.5)+uSun*(k*KEY+back*leaf*THROUGH*(.35+.65*s))*(1.-.7*uHaze)+lamp)); // back = sun shining through leaves
}`;
const FLAT = 'vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); if(dot(n,vP)>0.) n=-n;';
const BARS = `layout(location=0)in vec3 a;layout(location=1)in vec3 p;layout(location=2)in vec3 q;layout(location=3)in vec2 w;layout(location=4)in vec4 c;uniform mat4 uVP;uniform int uRiders;uniform float uUnder;out vec3 vP;out vec4 vC;out float vD;
void main(){vec3 d=q-p,y=normalize(d+vec3(1e-5)),f=abs(y.y)>.97?vec3(0,0,1):vec3(0,1,0),x=normalize(cross(f,y)),z=cross(y,x);vP=p+d*a.y+x*a.x*w.x+z*a.z*w.y;vC=c;vD=gl_InstanceID<uRiders?uUnder:0.;gl_Position=c.a>1.5?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);}`; // glow 2 = casts a shadow but isn't drawn
// c.a says what a corner belongs to: -1 a window lit at night, 0 fixed colour, 1 leaf, 2 grass. c.r is how light it is.
const PLANTS = `layout(location=0)in vec3 a;layout(location=1)in vec4 c;layout(location=2)in vec4 i;layout(location=3)in vec4 t;uniform mat4 uVP;uniform vec3 uOff;uniform float uTime2,uGone;out vec3 vP,vC,vL;out float vF;
void main(){float s=sin(t.x),k=cos(t.x);vec3 p=a*vec3(i.w*t.z,i.w,i.w*t.z);p=vec3(p.x*k-p.z*s,p.y,p.x*s+p.z*k);vL=p/i.w;
p.x+=sin(uTime2*1.3+i.x*.3+i.z*.2)*.03*p.y*clamp(c.a,0.,1.);vec3 o=i.xyz+uOff;o.y-=uGone*smoothstep(150.,300.,length(o.xz));vP=p+o;float v=t.y;vF=c.a+t.w*4.;
vec3 leaf=v<.62?mix(GREENA,GREENB,v/.62):v<.85?mix(WARMA,WARMB,(v-.62)/.23):mix(BLOOMA,BLOOMB,(v-.85)/.15);
vec3 grass=mix(GRASSA,GRASSB,fract(v)); vec3 tip=v<1.?grass*1.22:v<2.?BLOOMB:v<3.?WARMA*1.15:PAINT; // whole numbers above 0 are flowers
vC=c.a<.5?c.rgb:c.a<1.5?leaf*(.45+.85*c.r):mix(grass*.8,tip,c.r); gl_Position=uVP*vec4(vP,1.);}`;
const FULL = 'out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,.99999,1.);}';

const P = {
  terrain: [`layout(location=0)in vec3 a;layout(location=2)in vec3 r;layout(location=3)in vec3 m;uniform mat4 uVP;uniform vec3 uOff,uMove;uniform float uGone;uniform vec4 uTurn;out vec3 vP,vR,vN;out vec2 vS;void main(){vS=vec2((dot(a.xz,uTurn.xy)+uMove.x)/ACROSS+.5,(dot(a.xz,uTurn.zw)+uMove.y+10.)/ALONG);vP=a+uOff;vP.y-=uGone*smoothstep(150.,300.,length(vP.xz));vR=r;vN=m;gl_Position=uVP*vec4(vP,1.);}`,
    `in vec3 vP,vR,vN;in vec2 vS;out vec4 o;uniform sampler2D uShade;uniform float uWet;uniform vec3 uMove;${NOISE}${SKY}${LIT}
void main(){float dark=texture(uShade,vS).r*smoothstep(.5,.42,max(abs(vS.x-.5),abs(vS.y-.5)*uMove.z)); vec3 n=normalize(mix(normalize(vN),normalize(cross(dFdx(vP),dFdy(vP)))*sign(cross(dFdx(vP),dFdy(vP)).y),FACET*.5)); float l=length(vP),near=1.-smoothstep(18.,70.,l),x=vR.x,s=vR.y;
  float big=n2(vec2(x*.16,s*.09)),tuft=n2(vec2(x*5.,s*2.6))*.6+n2(vec2(x*2.1,s*1.1)+30.)*.4,fine=h2(floor(vec2(x*7.,s*3.)));
  vec3 c=mix(GRASSA,GRASSB,smoothstep(.2,.8,n2(vec2(x,s)*.03+7.)*.6+big*.4)); c=mix(c,FLOOR,smoothstep(18.,50.,abs(x))*(.7-.35*uMove.z)); c*=1.+(smoothstep(.45,.6,tuft)-.5)*.26*near;
  float edge=abs(x)+(n2(vec2(s*1.1,sign(x)*9.))-.5)*.5+(fine-.5)*.22*near; // a ragged verge, not a ruled line
  c=mix(c,DIRT*(1.+(fine-.5)*.18*near),smoothstep(4.4,3.3,edge)*.85);
  c=mix(c,PAVE*(1.+(fine-.5)*.12*near),smoothstep(.2,.6,-vR.z)*smoothstep(6.6,6.2,edge)*(.75+.25*big)); // pavements in towns
  c=mix(c,WHITE,uWhite*smoothstep(.12,.42,tuft*.6+big*.4)); float gloss=0.,rough=(tuft-.5)*.3*near*step(3.,edge);
  if(edge<3.04){ n=vec3(0,1,0); float track=smoothstep(.55,.0,abs(abs(x)-1.25)),worn=n2(vec2(x*2.2,s*.35));
    vec3 tar=TAR*(1.+(worn-.5)*.22+(fine-.5)*.09*near-track*.08)*(1.-.34*uWet); float dash=step(abs(x),.07)*step(fract(s/6.4),.42),line=max(dash,step(2.62,abs(x))*step(abs(x),2.74))*smoothstep(.12,.45,tuft+.25);
    tar=mix(tar,PAINT,line*.85);
    vec3 gr=GRAVEL*(1.+(worn-.5)*.2+(fine-.5)*.2*near-track*.16); gr=mix(gr,mix(GRASSA,GRASSB,.5)*(.9+.3*tuft),smoothstep(.36,.12,abs(x)+(tuft-.5)*.6)*.75);
    c=mix(tar,gr,step(.5,vR.z)); float lying=uWhite*smoothstep(.75,.2,track+(worn-.5)*.5)*.8; c=mix(c,WHITE,lying); gloss=(1.-lying)*((1.-step(.5,vR.z))*(1.-line*.6)*(.7+.6*worn)+uWet*(.35+1.5*smoothstep(.5,.7,worn))); }
  c=shade(c,n,vP,0.,rough,dark); vec3 d=vP/l; if(gloss>0.) c=mix(c,sky(vec3(d.x,max(-d.y,.01),d.z)),min(gloss*WET*pow(1.-min(abs(d.y)*(1.6-.7*uWet),1.),5.),.8)); // a damp road picks up the sky
  o=vec4(fogged(c,vP),1.);}`],
  plants: [PLANTS, `in vec3 vP,vC,vL;in float vF;out vec4 o;uniform vec2 uMid;${NOISE}${SKY}${LIT}
void main(){${FLAT} float D=step(3.5,vF),K=vF-D*4.; vec3 r=K>1.5?vec3(0,1,0):normalize(vec3(vL.x,(vL.y-uMid.x)*uMid.y+.12,vL.z)); float leaf=clamp(K,0.,1.),l=length(vP),clump=h3(floor(vL*36.)),k=RAGGED*(1.-smoothstep(25.,95.,l))*step(.5,K)*step(K,1.5);
  if(abs(dot(n,vP/l))<.5*k*clump) discard; // ragged leaf edges
  n=normalize(mix(n,r,leaf*(1.-FACET))); vec3 c=mix(vC*(1.+(clump-.5)*.3*k),WHITE,uWhite*smoothstep(.05,.5,n.y+(clump-.5)*.5)*(K>1.5?.55:.92)); o=vec4(fogged(mix(shade(c,n,vP,leaf,(clump-.5)*.45*k,D),vec3(1.,.72,.38),step(K,-.5)*min(uLampOn,.95)),vP),1.);}`],
  bars: [BARS, `in vec3 vP;in vec4 vC;in float vD;out vec4 o;${SKY}${LIT}void main(){${FLAT}o=vec4(fogged(mix(shade(vC.rgb,n,vP,.35,0.,vD),vC.rgb,vC.a),vP*(1.-.55*vC.a)),1.);}`],
  // trees pressed flat along the light, seen from above: drawn once for each stretch of road
  bake: [`layout(location=0)in vec3 a;layout(location=2)in vec4 i;layout(location=3)in vec4 t;uniform vec3 uFrom,uMove;uniform vec4 uTurn;uniform vec2 uLean;
void main(){float s=sin(t.x),k=cos(t.x);vec3 p=a*vec3(i.w*t.z,i.w,i.w*t.z);vec2 g=vec2(p.x*k-p.z*s,p.x*s+p.z*k)+i.xz+uFrom.xz+uLean*max(p.y,0.);gl_Position=vec4((dot(g,uTurn.xy)+uMove.x)/ACROSS*2.,(dot(g,uTurn.zw)+uMove.y+10.)/ALONG*2.-1.,0.,1.);}`, 'out vec4 o;void main(){o=vec4(1.);}'],
  // the rider pressed flat onto the road
  under: [BARS.replace('gl_Position=c.a>1.5?vec4(2.,2.,2.,1.):uVP*vec4(vP,1.);', 'vec3 g=vP-uLean*max(dot(vP-uRoad,uUp),0.)/dot(uLean,uUp); g+=uUp*(.03-dot(g-uRoad,uUp)); gl_Position=uVP*vec4(g,1.);').replace('uniform mat4 uVP;', 'uniform mat4 uVP;uniform vec3 uLean,uRoad,uUp;'), 'uniform vec3 uTint;out vec4 o;void main(){o=vec4(uTint,1.);}'],
  // rain as streaks, snow as dots, in a box that moves with you. No buffers: every drop's place comes from its number
  fall: [`uniform mat4 uVP;uniform vec3 uEye,uGo,uAhead;uniform float uTime,uSpeed,uH,uSnowy;out float vA;
float h(float n){return fract(sin(n)*43758.5453);}
void main(){float id=float(uSnowy>.5?gl_VertexID:gl_VertexID/2),end=uSnowy>.5?0.:float(gl_VertexID&1);vec3 b=vec3(22.,12.,22.),r=vec3(h(id*1.17+.3),h(id*2.31+.7),h(id*3.73+.1));
  vec3 p=r*b-uEye;p.y-=uTime*uSpeed*(.8+.4*r.x);if(uSnowy>.5)p.xz+=vec2(sin(uTime*.9+id),cos(uTime*.7+id*1.3))*.5;p=mod(p,b)-b*.5+uAhead*9.;p+=uGo*end;gl_Position=uVP*vec4(p,1.);gl_PointSize=clamp(.045*uH/max(gl_Position.w,.3),1.,4.);vA=smoothstep(.4,2.,gl_Position.w);}`, 'in float vA;uniform vec4 uTint;out vec4 o;void main(){o=vec4(uTint.rgb,uTint.a*vA);}'],
  glow: [`layout(location=0)in vec4 a;layout(location=1)in vec4 c;uniform mat4 uVP;uniform float uH;out vec4 vC;void main(){gl_Position=uVP*vec4(a.xyz,1.);gl_PointSize=max(1.,a.w*uH/max(gl_Position.w,.2));vC=c;}`,
    `in vec4 vC;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;o=vec4(vC.rgb*vC.a*pow(max(1.-d,0.),2.),0.);}`],
  sky: [FULL, `in vec2 v;out vec4 o;uniform vec3 uX,uY,uZ;uniform vec2 uTan;uniform vec3 uDisc;uniform float uStars,uCover;uniform sampler2D uRidge;${NOISE}${SKY}
void main(){vec2 w=v*2.-1.;vec3 d=normalize(uZ+uX*w.x*uTan.x+uY*w.y*uTan.y);vec3 c=sky(d);float s=dot(d,uDir),az=atan(d.x,-d.z),clear=1.-uHaze;
  c=mix(c,uDisc,smoothstep(.9987,.9991,s)*(1.-.85*uHaze)*min(uGlow*1.4,1.)); // the sun, or the moon at night
  vec2 st=floor(d.xz/max(d.y,.05)*90.);c+=step(.9965,h2(st))*uStars*smoothstep(.15,.5,d.y)*clear*(.35+.65*h2(st+7.)); // stars
  float t=uTime*.004,lift=max(s,0.);
  if(d.y>.02){vec2 q=d.xz/(d.y+.12)*1.1+t;float k=n2(q*vec2(1.,2.6))*.55+n2(q*vec2(2.3,6.))*.3+n2(q*vec2(6.,15.))*.15,m=smoothstep(.66-.62*uCover,.92-.5*uCover,k)*smoothstep(.02,.2,d.y); // thin and lit from below, or thick and grey
    vec3 thin=mix(mix(uFar,uHor,.75),uSun*1.1,(.25+.6*lift*lift*lift)*min(uGlow,1.)),thick=mix(uFar,uHor,.35+.5*k); c=mix(c,mix(thin,thick,smoothstep(.55,.9,uCover)),m*(.62+.2*uCover));}
  float a=fract(az/6.2831853+.5);vec4 R=textureLod(uRidge,vec2(a,.5),0.),E=textureLod(uRidge,vec2(a+.0022,.5),0.)-textureLod(uRidge,vec2(a-.0022,.5),0.);
  if(d.y<.24){vec3 low=sky(normalize(vec3(d.x,.03,d.z)));float rock=n2(vec2(az*34.,d.y*70.))-.5;for(int i=0;i<4;i++){float f=float(i),top=(.21-f*.05)*R[i]+.015;
    if(d.y<top){float g=smoothstep(top,-.02,d.y),lit=smoothstep(-.05,.16,E[i]*1.6*sign(-uKey.x)+rock*.16)*(1.-g)*(f<3.?1.:.3); vec3 m=mix(uFar*(.92-f*.10),uHor,.42-f*.12)+uSun*lit*.13*min(uGlow,1.);c=mix(mix(m,mix(uHor,low,.5),g*.8),low,uHaze*.92);}}}
  if(d.y<-.02){vec2 q=d.xz/-d.y;c=valley(c,d,n2(q*2.6+9.)*.6+n2(q*7.)*.4);}
  o=vec4(c,0.);}`],
  post: [FULL, `in vec2 v;out vec4 o;uniform sampler2D uT;uniform vec3 uSun,uSunAt;uniform float uClear;
const float B[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){vec3 c=texture(uT,v).rgb;ivec2 p=ivec2(gl_FragCoord.xy)&3;float d=(B[p.x+p.y*4]+.5)/16.;
  if(uSunAt.z>0.){vec2 w=(uSunAt.xy-v)*vec2(1.4,1.);float far=exp(-length(w)*2.4)*uSunAt.z;if(far>.03){vec2 s=(uSunAt.xy-v)/7.,q=v+s*d;float r=0.;for(int i=0;i<6;i++){r+=1.-textureLod(uT,clamp(q,.002,.998),0.).a;q+=s;}vec3 g=uSun*r/6.*far*RAYS;c=1.-(1.-min(c,1.))*(1.-min(g,1.));}} // sunbeams: how much open sky lies between here and the sun
  float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,SAT*(.74+.30*uClear));c=mix(c,c*c*(3.-2.*c),CONTRAST);
  vec2 q=v-.5;c*=1.-dot(q,q)*.30;o=vec4(floor(clamp(c,0.,1.)*DITHER+d)/DITHER,1.);}`],
};
const num = (x) => (Array.isArray(x) ? `vec3(${x.map((y) => y.toFixed(4))})` : x.toFixed(4));
const HEAD = `#version 300 es\nprecision highp float;\n${Object.entries({ ...STYLE, ACROSS: SHADE[1], ALONG: SHADE[2] }).map(([k, x]) => `#define ${k} ${num(x)}`).join('\n')}\n`;
const FONT = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 1, 1], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], '+': [0, 2, 7, 2, 0], '-': [0, 0, 7, 0, 0] };

function bakes() { // noise that repeats every 64 steps, and the outlines of four mountain ridges all the way round
  const q = rng(77), cell = Array.from({ length: 4096 }, () => q()), at = (x, y) => cell[(y & 63) * 64 + (x & 63)], n = new Uint8Array(256 * 256);
  const n2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), w = smooth(0, 1, y - j); return mix(mix(at(i, j), at(i + 1, j), u), mix(at(i, j + 1), at(i + 1, j + 1), u), w); };
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) n[y * 256 + x] = n2((x + .5) / 4, (y + .5) / 4) * 255;
  const W = 2048, ridges = new Uint8Array(W * 4), round = (a, f, k) => n2(a * f + k * 7, k * 3 + .5) * (1 - smooth(.94, 1, a)) + n2((a - 1) * f + k * 7, k * 3 + .5) * smooth(.94, 1, a); // joined up behind you
  for (let x = 0; x < W; x++) for (let i = 0; i < 4; i++) { const a = x / W, r = round(a, 20 + i * 13, i) * .6 + round(a, 57 + i * 31, i + 5) * .28 + round(a, 195, i + 9) * .09, tree = i === 3 ? .05 * Math.abs((a * 300 + round(a, 60, 14)) % 1 - .5) * 2 * round(a, 40, 15) : 0; ridges[x * 4 + i] = clamp(r + tree, 0, 1) * 255; }
  return { n, ridges, W };
}
function plantMeshes() { // position, colour, and what the corner belongs to (see PLANTS)
  const make = (f) => { const v = []; f((a, b, c, col, al, cb = col, cc = col) => { v.push(...a, ...col, al, ...b, ...cb, al, ...c, ...cc, al); }); return new Float32Array(v); };
  const ring = (n, r, y, o = 0) => Array.from({ length: n }, (_, i) => { const a = (i + o) / n * Math.PI * 2; return [Math.cos(a) * r, y, Math.sin(a) * r]; }), g = (x) => [x, x, x];
  const tier = (tri, n, r, y0, y1, o) => { const R = ring(n * 2, r, y0, o).map((p, i) => (i % 2 ? [p[0] * .68, p[1] + .035, p[2] * .68] : p)); R.forEach((p, i) => { const q = R[(i + 1) % R.length]; tri(p, [0, y1, 0], q, g(i % 2 ? .38 : .95), 1, g(.30 + y1 * .25), g(i % 2 ? .95 : .38)); }); }; // boughs: bright tips, dark inside
  const cone = (tri, n, r, y0, y1) => { const R = ring(n, r, y0); R.forEach((p, i) => tri(p, [0, y1, 0], R[(i + 1) % n], g(.62), 1, g(.5), g(.62))); };
  const trunk = (tri, n, r, h, c) => { const A = ring(n, r, -.06), B = ring(n, r * .7, h); for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(A[i], B[i], A[j], c, 0); tri(A[j], B[i], B[j], c, 0); } };
  const blob = (tri, cx, cy, cz, r, seed, al, lo, hi, col) => { const q = rng(seed), T = [cx, cy + r, cz], Bm = [cx, cy - r * .8, cz], U = ring(5, r * .87, cy + r * .4), L = ring(5, r * .98, cy - r * .3, .5); for (const p of [...U, ...L]) { p[0] += cx + (q() - .5) * r * .35; p[2] += cz + (q() - .5) * r * .35; p[1] += (q() - .5) * r * .25; }
    const s = (p) => col || g(.2 + .8 * smooth(lo, hi, p[1])), t = (a, b, c) => tri(a, b, c, s(a), al, s(b), s(c)); for (let i = 0; i < 5; i++) { const j = (i + 1) % 5; t(U[i], T, U[j]); t(L[i], U[i], U[j]); t(L[i], U[j], L[j]); t(L[i], L[j], Bm); } };
  const bark = [.34, .25, .22], pale = [.66, .60, .54];
  return [ // m = the mesh, mid = where its rounded shading is centred, far = the simple one used in the distance
    { mid: [0, 0], m: make((t) => { trunk(t, 4, .032, .2, bark); tier(t, 5, .27, .10, .42, 0); tier(t, 5, .225, .28, .60, .7); tier(t, 5, .175, .46, .76, .2); tier(t, 4, .125, .62, .90, .5); tier(t, 3, .075, .78, 1.02, 0); }), far: make((t) => { cone(t, 5, .25, .08, .5); cone(t, 5, .18, .36, .78); cone(t, 4, .10, .62, 1.02); }) }, // pine
    { mid: [.66, 1], m: make((t) => { trunk(t, 4, .03, .5, pale); for (const [x, y, z, r, k] of [[.01, .80, .02, .18, 3], [.14, .65, .09, .18, 5], [-.16, .66, .03, .175, 7], [.03, .59, -.15, .165, 11]]) blob(t, x, y, z, r, k, 1, .46, .95); }), far: make((t) => { trunk(t, 3, .03, .5, pale); const U = ring(6, .29, .64), s = [g(.55), g(.95), g(.25)]; U.forEach((p, i) => { const q = U[(i + 1) % 6]; t(p, [0, .96, 0], q, s[0], 1, s[1], s[0]); t(p, q, [0, .42, 0], s[0], 1, s[0], s[2]); }); }) }, // broadleaf
    { mid: [0, 1], m: make((t) => { for (const [X, Z, k] of [[0, 0, 1], [1.5, .5, .75], [-1.1, 1.3, .85], [-.5, -1.6, .65]]) for (let i = 0; i < 3; i++) { const a = i * 2.2 + X, r = (.2 + i * .13) * k, x = Math.cos(a), z = Math.sin(a); t([X + (x - z * .7) * .1, -.12, Z + (z + x * .7) * .1], [X + x * r, k - i * .2, Z + z * r], [X + (x + z * .7) * .1, -.12, Z + (z - x * .7) * .1], g(0), 2, g(1), g(0)); } }) }, // grass and flowers
    { mid: [0, 1], m: make((t) => blob(t, 0, .12, 0, .5, 9, 0, 0, 1, [.50, .47, .50])) }, // rock
    { mid: [.32, 1], m: make((t) => { blob(t, 0, .4, 0, .5, 13, 1, -.1, .8); blob(t, .4, .28, .1, .34, 17, 1, -.1, .8); }) }, // bush
  ];
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

// The smallest box around points that sit every `each` numbers in a list, from one point to another: [x, x, y, y, z, z]
function boxOf(v, each, from, to, wide = 0) { const b = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]; for (let i = from; i < to; i++) for (let j = 0; j < 3; j++) { const x = v[i * each + j], w = wide ? v[i * each + 3] * (j === 1 ? 1.1 : wide) : 0; if (x - w < b[j * 2]) b[j * 2] = x - w; if (x + w > b[j * 2 + 1]) b[j * 2 + 1] = x + w; } return b; }
function inView(M, b, ox, oy, oz) { // false when a box lies wholly to the left, right or behind, so there's no need to draw it
  for (const side of [1, -1, 0]) { const p = [0, 1, 2, 3].map((i) => M[i * 4 + 3] + side * M[i * 4]); if (p[3] + (p[0] * (ox + b[p[0] > 0 ? 1 : 0])) + (p[1] * (oy + b[p[1] > 0 ? 3 : 2])) + (p[2] * (oz + b[p[2] > 0 ? 5 : 4])) < 0) return false; }
  return true;
}

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser can\'t draw the world. Try an up-to-date Chrome, Edge, Safari or Firefox.');
  const prog = {};
  for (const [k, [vs, fs]] of Object.entries(P)) {
    const p = gl.createProgram();
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(t); gl.shaderSource(s, HEAD + src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(k + ': ' + gl.getShaderInfoLog(s)); gl.attachShader(p, s); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(k + ': ' + gl.getProgramInfoLog(p));
    const u = {}; for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const { name, type } = gl.getActiveUniform(p, i), at = gl.getUniformLocation(p, name); u[name] = at; (u.all ||= []).push([name, at, type]); } prog[k] = { p, u };
    gl.useProgram(p); for (const [name, unit] of [['uT', 0], ['uShade', 2], ['uN', 3], ['uRidge', 4]]) if (u[name]) gl.uniform1i(u[name], unit);
  }
  const vbuf = (data, usage = gl.STATIC_DRAW) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage); return b; };
  const attr = (loc, n, stride, off, div = 0) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); gl.vertexAttribDivisor(loc, div); };
  const mesh = (d) => ({ b: vbuf(d), n: d.length / 7 }), meshes = plantMeshes().map((x) => ({ mid: x.mid, m: mesh(x.m), far: x.far && mesh(x.far) }));
  const empty = gl.createVertexArray();
  { const { n, ridges, W } = bakes(), put = (unit, form, w, h, f, data) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, form, w, h); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, f, gl.UNSIGNED_BYTE, data); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); }; put(3, gl.R8, 256, 256, gl.RED, n); put(4, gl.RGBA8, W, 1, gl.RGBA, ridges); gl.activeTexture(gl.TEXTURE0); }
  // shared index buffer for one terrain chunk
  const cols = US.length, rows = N + 1, grid = (rows) => { const idx = []; for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) { const a = r * cols + c, b = a + cols; (c < 12) ? idx.push(a, b, a + 1, a + 1, b, b + 1) : idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const ib = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW); return { ib, n: idx.length }; }, grids = [null, grid(N + 1), grid(2 * N + 1)]; // the second has rows twice as close, for hairpins
  // dynamic boxes: rider, lanterns, birds
  const box = []; { const f = [[0, 1, 2], [1, 0, 2], [2, 0, 1]]; for (const s of [-1, 1]) for (const [ax, u, w] of f) { const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; for (const [a, b] of q) { const p = [0, 0, 0]; p[ax] = s * .5; p[u] = a * .5; p[w] = b * .5; p[1] += .5; box.push(...p); } } }
  const MAXB = 900, bars = new Float32Array(MAXB * 12), barVAO = gl.createVertexArray(); gl.bindVertexArray(barVAO); vbuf(new Float32Array(box)); attr(0, 3, 3, 0); const barBuf = vbuf(bars, gl.DYNAMIC_DRAW); attr(1, 3, 12, 0, 1); attr(2, 3, 12, 3, 1); attr(3, 2, 12, 6, 1); attr(4, 4, 12, 8, 1);
  const MAXG = 200, glows = new Float32Array(MAXG * 8), glowVAO = gl.createVertexArray(); gl.bindVertexArray(glowVAO); const glowBuf = vbuf(glows, gl.DYNAMIC_DRAW); attr(0, 4, 8, 0); attr(1, 4, 8, 4);
  let nb = 0, ng = 0;
  const bar = (a, b, w, d, c, e = 0) => { if (nb < MAXB) bars.set([a[0], a[1], a[2], b[0], b[1], b[2], w, d, c[0], c[1], c[2], e], nb++ * 12); };
  const glow = (p, size, c, a) => { if (ng < MAXG) glows.set([p[0], p[1], p[2], size, c[0], c[1], c[2], a], ng++ * 8); };

  let W = 0, Hh = 0, fbo = gl.createFramebuffer(), tex, depth;
  const target = (w, h) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); return t; };
  const bakeBuf = gl.createFramebuffer();
  function resize() {
    const dpr = devicePixelRatio || 1, dw = canvas.clientWidth * dpr, dh = canvas.clientHeight * dpr, k = Math.max(1, Math.round(dh / 270)), w = Math.max(2, Math.ceil(dw / k)), h = Math.max(2, Math.ceil(dh / k));
    if (w === W && h === Hh) return; W = canvas.width = w; Hh = canvas.height = h;
    if (tex) { gl.deleteTexture(tex); gl.deleteRenderbuffer(depth); }
    tex = target(W, Hh);
    depth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, W, Hh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, depth);
  }

  let R = null, chunks = new Map(), KEY = [0, 1, 0];
  const nearSample = (s) => clamp(Math.round(s / STEP), 0, R.n - 1);
  function ground(i, u) { // terrain height at road sample i, u metres to the right
    const h = R.H[i], x = R.X[i] + Math.cos(h) * u, z = R.Z[i] + Math.sin(h) * u, a = Math.abs(u), s = i * STEP;
    const side = (noise(s / 700, R.seed + 40) - 0.5) * 1.1, hills = noise(x / 34, z / 34) * 5 - 1.6, big = noise(x / 110, z / 110 + 50) * 34 - 9;
    return R.Y[i] - 0.05 * smooth(3, 5, a) - 0.35 * smooth(3, 4.6, a) * (1 - smooth(5, 9, a)) + hills * smooth(4.5, 28, a) + big * smooth(14, 120, a) + u * side * 0.42 * smooth(5, 40, a);
  }
  function gravelAt(s) { let a = 0, b = R.segs.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (R.segs[m].s <= s) a = m; else b = m - 1; } return R.segs[a].surface === 'gravel' ? 1 : 0; }
  function buildChunk(k) {
    const i0 = k * CH / STEP, ox = R.X[i0], oy = R.Y[i0], oz = R.Z[i0], land = R.real ? landFor(R, k) : null, fine = land ? land.fine : 1, rows = N * fine + 1, side0 = land ? WIDE : US, v = new Float32Array(rows * cols * 9); let o = 0;
    const at = (r, c) => { const i = clamp(i0 + r, 0, R.n - 1), h = R.H[i], u = US[c]; return [R.X[i] + Math.cos(h) * u, ground(i, u), R.Z[i] + Math.sin(h) * u]; }, G = land ? land.at : Array.from({ length: rows + 2 }, (_, r) => US.map((_, c) => at(r - 1, c)));
    for (let r = 0; r < rows; r++) { const i = Math.min(i0 + Math.floor(r / fine), R.n - 1), s = i * STEP, gv = gravelAt(s) || (R.near ? -builtAt(R.near, s) : 0), ext = k + r === 0 ? 40 : 0;
      for (let c = 0; c < cols; c++) { const [x, y, z] = G[r + 1][c], n = norm(cross(sub(G[r + 1][Math.min(c + 1, cols - 1)], G[r + 1][Math.max(c - 1, 0)]), sub(G[r + 2][c], G[r][c])));
        if (land) { const p = G[r + 1][c]; if (n[1] < 0) for (let j = 0; j < 3; j++) n[j] = -n[j]; v.set([x - ox - Math.sin(R.H[i]) * ext, y - oy - p[4], z - oz + Math.cos(R.H[i]) * ext, p[3], (k * CH) % 6400 + r * STEP / fine - ext, gv, ...n], o); } // where the road folds, rows can run backwards
        else v.set([x - ox, y - oy, z - oz + ext, US[c], (k * CH) % 6400 + r * STEP - ext, gv, ...n], o);
        o += 9; } }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = [vbuf(v)]; attr(0, 3, 9, 0); attr(2, 3, 9, 3); attr(3, 3, 9, 6); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, grids[fine].ib);
    // plants
    const q = rng(R.seed * 7919 + k), lists = meshes.map((_, m) => (m < 2 ? [[], []] : [])), s0 = k * CH, dens = smooth(0.25, 0.7, noise(s0 / 520, R.seed + 3)), warm = smooth(0.5, 0.75, noise(s0 / 900, R.seed + 5)), blossom = smooth(0.68, 0.8, noise(s0 / 1300, R.seed + 6));
    const spot = (u, along) => { const f = along / STEP * fine, r = Math.min(Math.floor(f), rows - 2), t = f - r, i = Math.min(i0 + r, R.n - 2), c = side0.reduce((a, x, j) => (x < u && j < cols - 1 ? j : a), 0), w = (u - side0[c]) / (side0[c + 1] - side0[c]); // on the drawn triangle, so nothing floats
      if (land) { const a = r + 1, b = r + 2; if (c < Math.max(land.own[a][0], land.own[b][0]) || c + 1 > Math.min(land.own[a][1], land.own[b][1])) return null; /* nearer to another stretch of road: that one grows its own */ const p = [0, 1, 2].map((j) => mix(mix(G[a][c][j], G[a][c + 1][j], w), mix(G[b][c][j], G[b][c + 1][j], w), t)); return [p[0] - ox, p[1] - oy, p[2] - oz]; }
      const h = mix(R.H[i], R.H[i + 1], t); return [mix(R.X[i], R.X[i + 1], t) + Math.cos(h) * u - ox, mix(mix(ground(i, US[c]), ground(i, US[c + 1]), w), mix(ground(i + 1, US[c]), ground(i + 1, US[c + 1]), w), t) - oy, mix(R.Z[i], R.Z[i + 1], t) + Math.sin(h) * u - oz]; };
    const made = R.near && buildings(R, k, CH, spot, oy + SEA), town = made && { ...made, data: null, vao: gl.createVertexArray() }; if (town) { gl.bindVertexArray(town.vao); bufs.push(vbuf(made.data)); attr(0, 3, EACH, 0); attr(1, 4, EACH, 3); attr(2, 4, EACH, 7); }
    const built = R.near ? [0, .5, 1].map((x) => builtAt(R.near, s0 + x * CH)) : null, sights = R.near ? sightsOf(R.near, s0 - 20, s0 + CH + 110) : []; // plants make way for houses, and for the view of a landmark
    const inTheWay = (m, u, along, [x, , z]) => { const b = mix(built[along < CH / 2 ? 0 : 1], built[along < CH / 2 ? 1 : 2], along / CH * 2 % 1); if (m === 2 || m === 3 ? b > .35 && Math.abs(u) < (m === 3 ? 30 : 6.8) : m < 2 && noise(x * 9.7, z * 9.7) < b * 1.1 - .1) return true; if (town && town.taken.some(([X, Z, r]) => Math.hypot(x - X, z - Z) < r + (m < 2 ? 2.5 : .5))) return true; return m < 2 && hides(sights, Math.sign(u), Math.abs(u), s0 + along); };
    const put = (m, u, along, size, tint, fat = 1) => { const p = spot(u, along); if (!p || (built && inTheWay(m, u, along, p))) { q(); if (m === 2) q(); return; } (m < 2 ? lists[m][+(along >= CH / 2)] : lists[m]).push(p[0], p[1] - 0.05 * size, p[2], size, q() * 6.28, m === 2 ? tint + .25 + q() * .5 : tint, fat, 0); };
    const side = () => (q() < 0.5 ? -1 : 1);
    for (let i = Math.round(60 + 210 * dens); i > 0; i--) { const a = 7.5 + 130 * q() ** 1.5, leafy = q() < 0.16 + 0.55 * warm, tint = leafy ? (q() < warm ? mix(.62, .84, q()) : q() * .6) : q() * .5; if (a < 13 && q() < 0.5) continue; put(leafy ? 1 : 0, side() * a, q() * CH, leafy ? 5 + q() * 5 : 6 + q() * 10, q() < blossom * 0.7 && leafy ? .86 + q() * .13 : tint, 0.75 + q() * 0.45); }
    const bloom = 1 + Math.floor(q() * 3), many = 0.03 + 0.16 * q() ** 2; for (let i = 0; i < 260; i++) { const u = 3.8 + 19 * q() ** 1.6; put(2, side() * u, q() * CH, (0.22 + q() * 0.42) * (0.7 + 0.5 * smooth(3.8, 7, u)), q() < many ? bloom : 0, 1.15); } // each stretch has its own flowers
    for (let i = 0; i < 16; i++) put(3, side() * (5 + 60 * q() ** 2), q() * CH, 0.4 + 1.8 * q() ** 3, 0);
    for (let i = 0; i < 40; i++) put(4, side() * (5 + 45 * q() ** 1.4), q() * CH, 0.6 + q() * 1.3, q() < warm ? .62 + q() * .2 : q() * .5);
    const plants = lists.map((parts, m) => { const [one, two] = m < 2 ? parts : [parts, []], list = new Float32Array([...one, ...two]); if (!list.length) return null; const data = vbuf(list); bufs.push(data);
      const vao = (d, from = 0) => { const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, d.b); attr(0, 3, 7, 0); attr(1, 4, 7, 3); gl.bindBuffer(gl.ARRAY_BUFFER, data); attr(2, 4, 8, from, 1); attr(3, 4, 8, from + 4, 1); return a; }, { m: full, far } = meshes[m];
      return { m, list, data, n: list.length / 8, halves: [one.length / 8, two.length / 8], box: m < 2 ? [boxOf(list, 8, 0, one.length / 8, .6), boxOf(list, 8, one.length / 8, list.length / 8, .6)] : [boxOf(list, 8, 0, list.length / 8, 2.6)], a: [vao(full), m < 2 && vao(full, one.length)], far: far && [vao(far), vao(far, one.length)] }; }).filter(Boolean); // full detail for each half, simple for each half
    let h = R.H[Math.min(i0 + rows / 2 | 0, R.n - 1)], move = [0, 0, 0], spots = null; if (land) { [h, move] = frame(i0, ox, oz); spots = [N / 4, N * 3 / 4].map((j) => { const i = Math.min(i0 + j, R.n - 1); return [R.X[i], R.Z[i]]; }); }
    const shade = gl.createTexture(); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, shade); gl.texStorage2D(gl.TEXTURE_2D, 8, gl.R8, SHADE[0], SHADE[0]); for (const [p, x] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, p, x); gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null); return { k, box: boxOf(v, 9, 0, rows * cols), ox, oy, oz, vao, plants, town, bufs, shade, turn: [Math.cos(h), Math.sin(h), Math.sin(h), -Math.cos(h)], move, spots, count: grids[fine].n, key: null };
  }
  function frame(i0, ox, oz) { // a shadow picture that fits a stretch of road, however it folds: its direction, and how far to move it
    const P = []; for (let j = 0; j <= N; j++) { const i = Math.min(i0 + j, R.n - 1); P.push([R.X[i] - ox, R.Z[i] - oz]); } const mx = P.reduce((a, p) => a + p[0], 0) / P.length, mz = P.reduce((a, p) => a + p[1], 0) / P.length; let xx = 0, zz = 0, xz = 0; for (const [x, z] of P) { xx += (x - mx) ** 2; zz += (z - mz) ** 2; xz += (x - mx) * (z - mz); }
    const a = Math.atan2(2 * xz, xx - zz) / 2, h = a + Math.PI / 2, mid = (f) => { const v = P.map(f); return (Math.min(...v) + Math.max(...v)) / 2; }, c = Math.cos(h), s = Math.sin(h); return [h, [-mid(([x, z]) => x * c + z * s), SHADE[2] / 2 - 10 - mid(([x, z]) => x * s - z * c), 1]];
  }
  const beside = (c) => [...chunks.values()].filter((d) => Math.abs(d.k - c.k) < 2 || c.spots && c.spots.some((a) => d.spots.some((b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 90))); // stretches whose trees can throw shadows here
  function shadedBy(c, x, z) { // is this spot, in metres from the stretch's start, in a tree's shadow?
    const lx = -KEY[0] / KEY[1], lz = -KEY[2] / KEY[1], l2 = lx * lx + lz * lz, l = Math.sqrt(l2);
    for (const p of c.plants) if (p.m < 2) for (let i = 0, L = p.list; i < L.length; i += 8) { const S = L[i + 3], dx = x - L[i], dz = z - L[i + 2]; if (Math.abs(dx) > 40 || Math.abs(dz) > 40) continue; const h = (dx * lx + dz * lz) / l2 / S, off = Math.abs(dx * lz - dz * lx) / l / S; if (p.m ? h > .42 && h < .96 && off < .27 : h > 0 && h < 1 && off < .25 * (1 - h)) return true; }
    for (const [X, Z, r, h] of c.town?.taken || []) { const dx = x - X, dz = z - Z, t = clamp((dx * lx + dz * lz) / l2, 0, h); if (Math.hypot(dx - lx * t, dz - lz * t) < r * .85) return true; }
    return false;
  }
  function bake(c) { // draw this stretch's shadows, including those thrown by its neighbours' trees
    c.key = KEY; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, bakeBuf); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, c.shade, 0); gl.viewport(0, 0, SHADE[0], SHADE[0]); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const { p, u } = prog.bake; gl.useProgram(p); gl.uniform4fv(u.uTurn, c.turn); gl.uniform3fv(u.uMove, c.move); gl.uniform2f(u.uLean, -KEY[0] / KEY[1], -KEY[2] / KEY[1]);
    for (const from of beside(c)) { gl.uniform3f(u.uFrom, from.ox - c.ox, 0, from.oz - c.oz); for (const pl of from.plants) if (pl.m !== 2) { gl.bindVertexArray((pl.far || pl.a)[0]); gl.drawArraysInstanced(gl.TRIANGLES, 0, (meshes[pl.m].far || meshes[pl.m].m).n, pl.n); } if (from.town) { gl.vertexAttrib4f(3, 0, 0, 1, 0); gl.bindVertexArray(from.town.vao); gl.drawArrays(gl.TRIANGLES, 0, from.town.far); } }
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, c.shade); gl.generateMipmap(gl.TEXTURE_2D); gl.activeTexture(gl.TEXTURE0);
    const grass = c.plants.find((x) => x.m === 2); if (grass) { const L = grass.list; for (let i = 0; i < L.length; i += 8) L[i + 7] = shadedBy(c, L[i], L[i + 2]) ? 1 : 0; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, grass.data); gl.bufferSubData(gl.ARRAY_BUFFER, 0, L); }
  }
  const drop = (c) => { gl.deleteVertexArray(c.vao); if (c.town) gl.deleteVertexArray(c.town.vao); gl.deleteTexture(c.shade); for (const p of c.plants) { for (const a of [...p.a, ...p.far || []]) if (a) gl.deleteVertexArray(a); } for (const b of c.bufs) gl.deleteBuffer(b); };
  function setRoute(route) { for (const c of chunks.values()) drop(c); chunks.clear(); R = drawnRoute(route); span = null; }

  // camera and rider, in metres relative to the camera so 300 km from the start is as steady as the first metre
  const cam = { x: 0, y: 0, z: 0 }, A = {}, B = {}, C = {};
  let span = null, spanAt = 0, riders = 0, turn = 0, shaded = 0, under = 0; // boxes that make up the rider, and how much a tree is shading them
  function frameOf(st, rock = 0) { // the rider's own directions: forward, up and right. rock = the bike swinging under a rider who stands up
    const tip = st.lean + rock, f = norm([Math.sin(A.heading), A.grade / 100, -Math.cos(A.heading)]), r0 = [Math.cos(A.heading), 0, Math.sin(A.heading)], up0 = norm(cross(r0, f)), up = norm(up0.map((x, i) => x * Math.cos(tip) + r0[i] * Math.sin(tip)));
    return { f, r0, up0, up, r: norm(cross(f, up)) };
  }
  function drawRider(st, crank, wheel, me, own, dark) { // own = seen through the rider's eyes, so the body only casts its shadow
    const { r0 } = me, up1 = st.pose.stand, o = [A.x + r0[0] * st.u - cam.x, A.y - cam.y, A.z + r0[2] * st.u - cam.z], bikeAt = st.pose.rock ? frameOf(st, st.pose.rock) : me, on = ({ f, up, r }) => (x, y, z) => [0, 1, 2].map((i) => o[i] + f[i] * x + up[i] * y + r[i] * z), p = on(bikeAt) /* the bike */, q = on(me) /* the body, which stays upright while the bike rocks */, half = (x, y, z) => { const a = p(x, y, z), b = q(x, y, z); return a.map((v, i) => (v + b[i]) / 2); }, body = (a, b, w, d, c, e = 0) => bar(a, b, w, d, c, own ? 2 : e);
    const bike = [.16, .52, .56], black = [.12, .11, .15], skin = [.78, .56, .44], jersey = [.93, .55, .24], shorts = [.17, .17, .24], cream = [.94, .90, .80];
    for (const x of [-.46, .56]) { const n = 14; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + wheel, b = (i + 1) / n * 6.283 + wheel; bar(p(x + Math.cos(a) * .33, .34 + Math.sin(a) * .33, 0), p(x + Math.cos(b) * .33, .34 + Math.sin(b) * .33, 0), .045, .045, black); } for (let i = 0; i < 3; i++) { const a = i * 1.047 + wheel; bar(p(x + Math.cos(a) * .31, .34 + Math.sin(a) * .31, 0), p(x - Math.cos(a) * .31, .34 - Math.sin(a) * .31, 0), .012, .012, [.5, .5, .55]); } }
    const bob = Math.sin(crank * 2) * .012, bb = [0, .29], tube = (a, b, w = .04) => bar(p(...a), p(...b), w, w, bike);
    tube([0, .29, 0], [-.16, .88, 0]); tube([-.13, .78, 0], [.42, .82, 0]); tube([0, .29, 0], [.45, .70, 0], .05); tube([-.46, .34, 0], [0, .29, 0], .028); tube([-.46, .34, 0], [-.13, .78, 0], .028); tube([.41, .86, 0], [.56, .34, 0], .034);
    body(p(-.30, .93, 0), p(-.04, .94, 0), .13, .05, black); bar(p(.50, .92, -.21), p(.50, .92, .21), .035, .035, black); bar(p(.46, .86, 0), p(.50, .92, 0), .035, .035, black);
    const hip = [-.18 + .15 * up1, 1.0 + .06 * up1 + bob], sh = [.24 + .10 * up1, 1.40 + .07 * up1 + bob], el = [.33 + .06 * up1, 1.13 + .05 * up1 + bob], head = [.10 * up1, .07 * up1 + bob]; // out of the saddle: hips up and forward
    for (const s of [-1, 1]) {
      const a = -crank + (s > 0 ? 0 : Math.PI), ft = [bb[0] + Math.cos(a) * .17, bb[1] + Math.sin(a) * .17 + .05], dx = ft[0] - hip[0], dy = ft[1] - hip[1], d = Math.min(Math.hypot(dx, dy), .89), l1 = .45, l2 = .46, t = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)), b = Math.atan2(dy, dx) + t, kn = [hip[0] + Math.cos(b) * l1, hip[1] + Math.sin(b) * l1];
      bar(p(bb[0], bb[1], s * .06), p(ft[0], ft[1] - .05, s * .09), .025, .025, [.55, .55, .6]);
      bar(q(hip[0], hip[1], s * .09), half(kn[0], kn[1], s * .11), .15, .14, shorts); bar(half(kn[0], kn[1], s * .11), p(ft[0] - .03, ft[1] + .04, s * .11), .095, .09, skin); bar(p(ft[0] - .09, ft[1], s * .11), p(ft[0] + .14, ft[1] - .01, s * .11), .085, .07, cream);
      body(q(sh[0], sh[1] - .02, s * .19), half(el[0], el[1], s * .25), .085, .085, jersey); body(half(el[0], el[1], s * .25), p(.52, .95, s * .2), .065, .065, skin);
      bar(p(.49, .93, s * .2), p(.61, .985, s * .2), .04, .045, black); bar(p(.52, .955, s * .2), p(.60, .99, s * .2), .05, .05, cream); // brake hoods and gloves
    }
    body(q(hip[0] - .04, hip[1] - .05, 0), q(hip[0] + .12, hip[1] + .11, 0), .30, .21, shorts); body(q(hip[0] + .06, hip[1] + .06, 0), q(sh[0] - .08, sh[1] - .04, 0), .31, .20, jersey); body(q(sh[0] - .13, sh[1] - .13, 0), q(sh[0] + .02, sh[1] + .05, 0), .40, .21, jersey); body(q(hip[0] + .10, hip[1] + .02, 0), q(hip[0] + .17, hip[1] + .10, 0), .24, .23, cream); body(q(sh[0], sh[1], 0), q(.33 + head[0], 1.52 + head[1], 0), .10, .11, skin); body(q(.33 + head[0], 1.50 + head[1], 0), q(.37 + head[0], 1.68 + head[1], 0), .17, .19, skin); body(q(.32 + head[0], 1.61 + head[1], 0), q(.37 + head[0], 1.74 + head[1], 0), .20, .27, cream);
    body(p(-.24, .80, 0), p(-.24, .85, 0), .06, .04, [1, .22, .16], 1); if (!own) glow(p(-.27, .83, 0), .5 + .3 * dark, [1, .2, .12], .5 + .3 * Math.sin(st.time * 5));
    bar(p(.545, .84, 0), p(.60, .84, 0), .045, .05, dark > .4 ? [1, .95, .8] : black, dark > .4 ? 1 : 0); // headlight
    riders = nb;
    if (own) for (const s of [-1, 1]) { const x = .12 + .05 * up1, y = 1.02 + .04 * up1 + bob; bar(q(-.42, 1.10 + .05 * up1, s * .30), half(x, y, s * .30), .10, .10, jersey); bar(half(x, y, s * .30), p(.53, .965, s * .205), .07, .065, skin); } // your arms
    // a soft contact shadow
    for (const x of [-.46, .56]) bar(p(x - .16, .012, 0), p(x + .16, .012, 0), .09, .01, [.14, .13, .18], 0);
  }
  function drawLanterns(st, dark) { // a gate at every knob change, with the level it asks for, or plus or minus (st.signs) where there are no levels
    for (let i = Math.max(1, st.cueI - 1); i < st.cues.length; i++) { const c = st.cues[i]; if (c.s > st.s + 420 || c.s > R.length) break; if (c.s < st.s - 25) continue;
      roadAt(R, c.s, B); const rx = Math.cos(B.heading), rz = Math.sin(B.heading), p = (x, y) => [B.x + rx * x - cam.x, B.y + y - cam.y, B.z + rz * x - cam.z], before = st.cues[i - 1].level, up = c.level > (st.signs ? before : st.level ?? before), col = up ? [1, .66, .26] : [.55, .86, .80], wood = [.30, .22, .20];
      for (const x of [-3.9, 3.9]) { bar(p(x, -.4), p(x, 4.3), .16, .16, wood); const sw = Math.sin(st.time * 1.4 + x) * .06; bar(p(x * .86 + sw, 2.95), p(x * .86 + sw, 3.4), .30, .30, col, 1); bar(p(x * .86 + sw, 3.4), p(x * .86, 3.95), .03, .03, wood); glow(p(x * .86 + sw, 3.17), 3.6 + 2 * dark, col, .55 + .25 * dark); }
      bar(p(-4.3, 4.0), p(4.3, 4.0), .18, .16, wood);
      const str = st.signs ? (up ? '+' : '-') : String(c.level), px = .26, half = str.length * .52 + .35; bar(p(-half, 5.05), p(half, 5.05), .08, 1.85, [.24, .18, .18]); /* the board */ [...str].forEach((ch, k) => FONT[ch].forEach((row, y) => { for (let x = 0; x < 3; x++) if (row >> (2 - x) & 1) { const X = (x - 1 + (k - (str.length - 1) / 2) * 4) * px, Y = 4.35 + (4 - y) * px; bar(p(X - px * .45, Y), p(X + px * .45, Y), .1, px * .9, col, 1); } })); }
    // finish arch
    if (Math.abs(R.length - st.s) < 500) { roadAt(R, R.length, B); const rx = Math.cos(B.heading), rz = Math.sin(B.heading), p = (x, y) => [B.x + rx * x - cam.x, B.y + y - cam.y, B.z + rz * x - cam.z]; for (const x of [-4, 4]) bar(p(x, -.4), p(x, 5.5), .3, .3, [.94, .9, .8]); for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) bar(p(-4 + i * .5, 5.25 + j * .5), p(-3.5 + i * .5, 5.25 + j * .5), .1, .5, (i + j) % 2 ? [.94, .9, .8] : [.15, .14, .2], .4); }
  }

  function draw(st) { // st.light comes from sky.js, st.weather too, st.first = first-person view, st.pose = where the camera moves to (camera.js), st.pan = how far to slide the picture right (1 = half its width)
    resize(); const s = st.s, L = st.light, w = st.weather, haze = 1 - st.flow, own = !!st.first, { x: mx, y: my, back: away, roll, wide } = st.pose, gap = 4.6 + away; roadAt(R, s, A); roadAt(R, Math.max(0, s - gap), B); roadAt(R, s + 13, C); const me = frameOf(st);
    let T, ty;
    if (own) { const at = (i) => me.f[i] * (-.38 - away) + me.up[i] * (1.5 + my) + me.r[i] * mx; cam.x = A.x + me.r0[0] * st.u + at(0); cam.y = A.y + at(1); cam.z = A.z + me.r0[2] * st.u + at(2); T = [C.x + Math.cos(C.heading) * st.u * .7 - cam.x, C.y - .35 - cam.y, C.z + Math.sin(C.heading) * st.u * .7 - cam.z]; ty = Math.tan((66 + wide + Math.min(st.v, 28) * .4) * Math.PI / 360); }
    else { const back = s < gap ? gap - s : 0, side = st.u + mx; cam.x = B.x - Math.sin(B.heading) * back + Math.cos(B.heading) * side; cam.z = B.z + Math.cos(B.heading) * back + Math.sin(B.heading) * side; cam.y = Math.max(B.y, A.y - 1.6) - Math.max(0, B.y - A.y) * .5 + 2.05 + my; T = [A.x + me.r0[0] * st.u - cam.x, 0, A.z + me.r0[2] * st.u - cam.z]; const far = 17.6 / Math.hypot(T[0], T[2]); T = [T[0] * far, C.y + 1.5 - cam.y, T[2] * far]; /* the rider is always in the middle */ ty = Math.tan((56 + wide + Math.min(st.v, 28) * .55) * Math.PI / 360); }
    { const d = Math.hypot(T[0], T[2]), slope = own ? (C.y - A.y) / 13 : (C.y - B.y) / (13 + gap); T[1] = d * Math.tan(Math.atan2(T[1], d) - shownSlope(Math.atan(slope), own)); }
    const tilt = st.lean * (own ? .4 : .25) + roll, ex = cam.x, ey = cam.y, ez = cam.z, F = norm(T), Rt = norm(cross(F, [tilt * Math.cos(A.heading), 1, tilt * Math.sin(A.heading)])), U = cross(Rt, F), tx = ty * W / Hh, n = .12, f = 1400, pan = st.pan || 0;
    const VP = new Float32Array([Rt[0] / tx + pan * F[0], U[0] / ty, F[0] * (f + n) / (f - n), F[0], Rt[1] / tx + pan * F[1], U[1] / ty, F[1] * (f + n) / (f - n), F[1], Rt[2] / tx + pan * F[2], U[2] / ty, F[2] * (f + n) / (f - n), F[2], 0, 0, -2 * f * n / (f - n), 0]);
    const bright = 1 - .74 * L.dark, grey = [.64 * bright, .63 * bright, .68 * bright], veil = (c, k, by) => c.map((x, j) => mix(x, grey[j] * k, haze * by)), glowing = L.clear * (1 - .75 * haze) * (L.night > .5 ? .4 : 1);
    KEY = L.key; const o = [A.x + me.r0[0] * st.u - ex, A.y - ey, A.z + me.r0[2] * st.u - ez], shadow = L.shadow * (1 - .8 * haze) * .94;
    const all = { uVP: VP, uHor: veil(L.hor, .95, .55), uZen: veil(L.zen, .8, .6), uFar: veil(L.far, .8, .5), uSun: L.sun, uAmb: L.amb, uGnd: L.gnd, uDir: L.disc, uKey: KEY, uDisc: L.night > .5 ? [.88, .92, 1] : [1, .97, .9].map((x, j) => mix(x, L.sun[j], .3)), uLamp: [0, 1, 2].map((j) => o[j] + me.f[j] * .6 + me.up[j] * .9), uFwd: norm([0, 1, 2].map((j) => me.f[j] - me.up0[j] * .07)),
      uDens: DENSITY * 2 ** (haze * 2.9 + w.rain * .35 + w.snow * .5), uHaze: haze, uTime: st.time % 5000, uGlow: glowing, uShadow: shadow, uLampOn: smooth(.35, .85, L.dark) * 1.5, uWhite: w.white, uWet: w.wet, uStars: L.stars, uCover: w.cover, uClear: st.flow, uUnder: under };
    const env = (g) => { const { p, u } = prog[g]; gl.useProgram(p); for (const [name, at, type] of u.all || []) { const x = all[name]; if (x === undefined) continue; if (type === gl.FLOAT) gl.uniform1f(at, x); else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, x); else gl.uniformMatrix4fv(at, false, x); } return u; };

    const k0 = Math.floor(s / CH), last = Math.floor((R.n - 2) * STEP / CH) - 1; let made = 0;
    if (!span || !R.real || spanAt !== Math.floor(s / 10)) { spanAt = Math.floor(s / 10); span = R.real ? shown(R, s, A.x, A.z, k0 - BEHIND, k0 + AHEAD) : [Math.max(0, k0 - BEHIND), Math.min(last, k0 + AHEAD)]; }
    for (const [k, c] of chunks) if (k < span[0] || k > span[1]) { drop(c); chunks.delete(k); }
    const build = (k) => { if (chunks.has(k) || made && (k > k0 + 2 || k < k0 - BEHIND)) return; const c = buildChunk(k); chunks.set(k, c); for (const d of beside(c)) d.key = null; made++; }; for (let k = Math.max(span[0], k0 - BEHIND); k <= span[1]; k++) build(k); for (let k = k0 - BEHIND - 1; k >= span[0]; k--) build(k); // at most one far chunk per frame

    let baked = 0; for (const c of [...chunks.values()].sort((a, b) => a.k - b.k)) if ((!c.key || dot(c.key, KEY) < .9996) && (baked < 1 || !c.key && c.k <= k0 + 1)) { bake(c); baked++; } // the sun moves slowly, so this is rare

    if (!(turn++ % 4)) { let n = 0; for (const x of [-.3, .5]) for (let k = k0 - 1; k <= k0 + 1; k++) { const c = chunks.get(k); if (c && shadedBy(c, A.x + me.r0[0] * st.u + me.f[0] * x - c.ox, A.z + me.r0[2] * st.u + me.f[2] * x - c.oz)) { n++; break; } } shaded = n / 2; } under += (shaded - under) * .2;
    nb = ng = 0; drawRider(st, st.crank, -st.s / .34, me, own, L.dark); drawLanterns(st, L.dark);
    if (L.dark < .6 && w.rain + w.snow < .3) for (let b = 0; b < 7; b++) { const a = st.time * .05 + b * .09, x = Math.sin(a) * 90 + b * 4, y = 34 + b % 3 * 2.5, z = -120 - Math.cos(a * .7) * 40 + (b % 4) * 5, up = Math.sin(st.time * 7 + b) * .55; for (const sd of [-1, 1]) bar([x, y, z], [x + sd * 1.3, y + up, z + .4], .4, .06, [.2, .19, .27]); }
    if (w.rain + w.snow < .3) for (let g = 0; g < 46; g++) { const h = (g * 0.618) % 1, h2 = (g * 0.381) % 1, d = 3 + 34 * ((h2 * 41 - st.s * .029 + g) % 1 + 1) % 34, x = (h - .5) * 26, a = A.heading, fly = L.dark > .6, on = fly ? Math.max(0, Math.sin(st.time * (.7 + h) + g * 2.4)) ** 3 : 1; if (fly && Math.abs(x) < 3) continue; // pollen in the light, fireflies at night
      glow([Math.sin(a) * d + Math.cos(a) * x, -1.2 + (g % 7) * .45 + Math.sin(st.time * .7 + g) * .3, -Math.cos(a) * d + Math.sin(a) * x], fly ? .22 : .10, fly ? [.75, 1, .4] : [1, .86, .6], (fly ? .9 : .55) * on * st.flow * (fly ? 1 : L.clear) + (fly ? 0 : .08)); }
    for (const c of chunks.values()) for (const [x, y, z, rx, rz] of c.town?.mills || []) { const o = [x + c.ox - ex, y + c.oy - ey, z + c.oz - ez], d = Math.hypot(o[0], o[2]); if (d > 500) continue; // turning sails
      const p = (a, b, f) => [o[0] + rx * a - rz * f, o[1] + b, o[2] + rz * a + rx * f]; bar(p(0, 0, 0), p(0, 0, 3.9), .5, .5, [.3, .22, .2]); for (let i = 0; i < 4; i++) { const a = st.time * .55 + i * Math.PI / 2, c1 = Math.cos(a), s1 = Math.sin(a), at = (r, w) => p(c1 * r - s1 * w, s1 * r + c1 * w, 3.7); bar(at(0, 0), at(10.5, 0), .26, .26, [.34, .25, .22]); bar(at(2.4, .95), at(10.3, .95), 1.7, .08, [.90, .86, .76]); } }
    // everything is uploaded before drawing starts: doing it halfway makes the GPU put the picture aside and fetch it again
    gl.bindBuffer(gl.ARRAY_BUFFER, barBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bars, 0, nb * 12); gl.bindBuffer(gl.ARRAY_BUFFER, glowBuf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, glows, 0, ng * 8);
    const vis = [...chunks.values()].sort((a, b) => a.k - b.k); let u;
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, Hh); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    u = env('bars'); gl.uniform1i(u.uRiders, riders); gl.bindVertexArray(barVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, nb);
    const mist = (c, u) => { // where folded road isn't shown to its end, its far land sinks out of sight (metres), so you never see it stop
      if (!c.spots) return gl.uniform1f(u.uGone, 0); const along = (c.k + .5) * CH - s, far = Math.min(...c.spots.map(([x, z]) => Math.hypot(x - ex, z - ez))); gl.uniform1f(u.uGone, 220 * Math.max(smooth(700, 1000, along), smooth(150, 450, -along)) * (1 - smooth(.6, .85, far / Math.abs(along)))); };
    u = env('plants'); gl.uniform1f(u.uTime2, st.time % 5000); gl.vertexAttrib4f(3, 0, 0, 1, 0); // houses are drawn by the same program as trees, each stretch in one go
    for (const c of vis) { const seen = c.spots?.map(([x, z]) => ((x - ex) * F[0] + (z - ez) * F[2] < -70 ? 0 : Math.hypot(x - ex, z - ez))); /* on a real route: how far each half is, 0 = behind you */ const near = c.k <= k0 + NEAR && (!seen || c.k >= k0 - BEHIND); if (seen ? !seen[0] && !seen[1] : c.k < k0 && s - k0 * CH > 30) continue; gl.uniform3f(u.uOff, c.ox - ex, c.oy - ey, c.oz - ez); mist(c, u);
      if (c.town && inView(VP, c.town.box, c.ox - ex, c.oy - ey, c.oz - ez)) { gl.bindVertexArray(c.town.vao); gl.drawArrays(gl.TRIANGLES, 0, (seen ? Math.min(...seen.filter(Boolean)) : c.k * CH - s) < 260 ? c.town.all : c.town.far); } // windows and doors only where you could see them
      for (const pl of c.plants) { const x = meshes[pl.m]; if (pl.m >= 2 && !near) continue; gl.uniform2fv(u.uMid, x.mid); const trees = (v, d, n, h = 0) => { if (n && inView(VP, pl.box[h], c.ox - ex, c.oy - ey, c.oz - ez)) { gl.bindVertexArray(v); gl.drawArraysInstanced(gl.TRIANGLES, 0, d.n, n); } };
        if (pl.m >= 2) trees(pl.a[0], x.m, pl.n); else if (seen) { for (const h of [0, 1]) if (seen[h]) { const full = seen[h] < DETAIL + 25; trees((full ? pl.a : pl.far)[h], full ? x.m : x.far, seen[h] > 575 ? Math.ceil(pl.halves[h] / 2) : pl.halves[h], h); } } else if (c.k * CH >= s + DETAIL && c.k <= k0 + 5) { if (inView(VP, pl.box[0], c.ox - ex, c.oy - ey, c.oz - ez) || inView(VP, pl.box[1], c.ox - ex, c.oy - ey, c.oz - ez)) { gl.bindVertexArray(pl.far[0]); gl.drawArraysInstanced(gl.TRIANGLES, 0, x.far.n, pl.n); } }
        else for (const h of [0, 1]) { const full = c.k * CH + h * CH / 2 < s + DETAIL; trees((full ? pl.a : pl.far)[h], full ? x.m : x.far, c.k > k0 + 5 ? Math.ceil(pl.halves[h] / 2) : pl.halves[h], h); } } } // past k0 + 5, half the trees: mist hides nearly all of them
    u = env('terrain'); gl.activeTexture(gl.TEXTURE2); for (const c of vis) { if (!inView(VP, c.box, c.ox - ex, c.oy - ey, c.oz - ez)) continue; gl.bindTexture(gl.TEXTURE_2D, c.shade); gl.uniform4fv(u.uTurn, c.turn); gl.uniform3fv(u.uMove, c.move); mist(c, u); gl.uniform3f(u.uOff, c.ox - ex, c.oy - ey, c.oz - ez); gl.bindVertexArray(c.vao); gl.drawElements(gl.TRIANGLES, c.count, gl.UNSIGNED_SHORT, 0); } gl.activeTexture(gl.TEXTURE0);
    if (shadow > .02) { // the rider's own shadow darkens the road once, however many boxes overlap
      const k = KEY[1] * STYLE.WRAP + 1 - STYLE.WRAP, tint = L.amb.map((a, j) => mix(1, a / (a + L.sun[j] * k * STYLE.KEY * (1 - .7 * haze)), shadow * (1 - under)));
      u = env('under'); gl.uniform3fv(u.uLean, KEY); gl.uniform3fv(u.uRoad, o); gl.uniform3fv(u.uUp, me.up0); gl.uniform3fv(u.uTint, tint); gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.BLEND); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); gl.depthMask(false);
      gl.bindVertexArray(barVAO); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, riders); gl.disable(gl.STENCIL_TEST); gl.disable(gl.BLEND); gl.depthMask(true); }
    u = env('sky'); gl.depthFunc(gl.LEQUAL); gl.uniform3fv(u.uX, Rt); gl.uniform3fv(u.uY, U); gl.uniform3fv(u.uZ, F.map((x, j) => x - Rt[j] * tx * pan)); gl.uniform2f(u.uTan, tx, ty); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.depthMask(false);
    u = env('glow'); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(u.uH, Hh / ty / 2); gl.bindVertexArray(glowVAO); gl.drawArrays(gl.POINTS, 0, ng);
    for (const [how, snowy, speed, many] of [[w.rain, 0, 10, 460], [w.snow, 1, 1.4, 620]]) if (how > .02) {
      u = env('fall'); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); const m = (x, b) => ((x % b) + b) % b, lit = snowy ? .3 + .65 * bright : .35 + .5 * bright; gl.uniform3f(u.uEye, m(ex, 22), m(ey, 12), m(ez, 22)); gl.uniform3f(u.uGo, -me.f[0] * st.v * .03, -.30, -me.f[2] * st.v * .03); gl.uniform3fv(u.uAhead, F); gl.uniform1f(u.uSpeed, speed); gl.uniform1f(u.uSnowy, snowy); gl.uniform1f(u.uH, Hh / ty / 2); gl.uniform4f(u.uTint, lit * .95, lit, lit * 1.06, snowy ? .9 : .34);
      gl.bindVertexArray(empty); gl.drawArrays(snowy ? gl.POINTS : gl.LINES, 0, Math.round(many * how) * (snowy ? 1 : 2)); }
    gl.depthMask(true); gl.disable(gl.BLEND);
    // the finished picture, with sunbeams
    const ahead = dot(L.disc, F), on = (a, t) => dot(L.disc, a) / Math.max(ahead, .01) / t * .5 + .5, sunX = on(Rt, tx) + pan / 2;
    gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); u = env('post'); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform3f(u.uSunAt, sunX, on(U, ty), smooth(.1, .5, ahead) * (1 - smooth(.6, 1.1, Math.abs(sunX - .5))) * st.flow * glowing); gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  return { draw, setRoute, gl, info: () => ({ w: W, h: Hh, chunks: chunks.size, plants: [...chunks.values()].reduce((a, c) => a + c.plants.reduce((x, p) => x + p.n, 0), 0), error: gl.getError() }) };
}
