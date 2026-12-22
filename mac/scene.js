/* Le décor de l'appli Radio : Paris en 3D autour de la tour Eiffel (qui émet vraiment la FM de Paris).
   Le son écouté part de l'émetteur et soulève les immeubles, anneau par anneau. Rien d'indispensable ici :
   sans 3D, la page marche pareil sur un simple dégradé de ciel. */
window.Decor = (() => {
"use strict";
const T = window.THREE, cv = document.getElementById("gl");
const still = matchMedia("(prefers-reduced-motion:reduce)");
const EIFFEL = [48.8584, 2.2945];
const PLACES = { issy: [48.824, 2.270], paris15: [48.841, 2.296], paris16a: [48.863, 2.270], paris16b: [48.853, 2.262], montrouge: [48.818, 2.317],
  puteaux: [48.884, 2.239], asnieres: [48.914, 2.285], chatenay: [48.766, 2.278], lilas: [48.880, 2.418], noisy: [48.890, 2.462], mesnil: [48.938, 2.128],
  orlyfr: [48.728, 2.367], orlyen: [48.728, 2.367] };          // centres des villes, pas les antennes elles-mêmes

/* ---------- Le soleil au-dessus de Paris ---------- */
function sun(d = new Date()) {
  const day = (d - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5, ut = d.getUTCHours() + d.getUTCMinutes() / 60, r = Math.PI / 180;
  const dec = -23.44 * Math.cos(r * 360 / 365 * (day + 10)) * r, B = r * 360 / 365 * (day - 81);
  const eq = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B), H = (15 * (ut + eq / 60 - 12) + 2.29) * r, la = 48.86 * r;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(dec) * Math.cos(la)) + Math.PI;
  return { alt: alt / r, az };
}
const api = { sun, ok: false, analyser: null, play() {}, stop() {}, bars() {}, found() {}, planes() {}, mode() {}, sky() {}, view() {}, zen() {}, bands: new Float32Array(64), labels: null };
if (!T || !cv) return api;
let R;
try { R = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" }); } catch (e) { return api; }
if (!R.capabilities.isWebGL2) return api;
R.outputColorSpace = T.LinearSRGBColorSpace;                     // couleurs écrites telles quelles dans les shaders
T.ColorManagement.enabled = false;
api.ok = true;

const rnd = (a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; })(7);
const V = (x, y, z) => new T.Vector3(x, y, z), C = h => new T.Color(h);
const scene = new T.Scene(), cam = new T.PerspectiveCamera(42, 1, .3, 700);
const place = ([la, lo]) => { const x = (lo - EIFFEL[1]) * 73.2, z = -(la - EIFFEL[0]) * 111.2, k = Math.hypot(x, z), r = 15 + 7 * Math.sqrt(k); return V(x / k * r, 0, z / k * r); };

/* ---------- Le son, gardé 5 secondes : 64 bandes × 128 instants ---------- */
const NB = 64, NT = 128, STEP = .72, hist = new Uint8Array(NB * NT);
const tex = new T.DataTexture(hist, NB, NT, T.RedFormat, T.UnsignedByteType);
tex.magFilter = tex.minFilter = T.LinearFilter; tex.wrapT = T.RepeatWrapping; tex.unpackAlignment = 1; tex.needsUpdate = true;
const U = { uT: { value: 0 }, uHist: { value: tex }, uHead: { value: 0 }, uSrc: { value: new T.Vector2() }, uCol: { value: C("#ffb45c") }, uNight: { value: 1 }, uAmp: { value: 1 },
  uFog: { value: C("#22345e") }, uTop: { value: C("#060b1f") }, uHor: { value: C("#22345e") }, uGlow: { value: C("#ff9a5c") }, uSun: { value: V(0, 1, 0) }, uSunC: { value: C("#fff") },
  uCloud: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uFar: { value: 95 }, uBass: { value: 0 }, uSpark: { value: 0 }, uPx: { value: 1 } };
const WAVE = `
uniform float uT,uHead,uAmp,uNight,uFar,uBass;uniform vec2 uSrc;uniform sampler2D uHist;uniform vec3 uCol,uFog,uSunC,uSun;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float wave(vec2 p){vec2 d=p-uSrc;float r=length(d),a=abs(atan(d.x,d.y))/3.14159;
 float b=mix(a,hash(floor(p*.7)),.12);
 return texture(uHist,vec2(b*.86+.02,(uHead-r/${STEP})/${NT}.))
   .r*smoothstep(${(NT - 4) * STEP},30.,r)*uAmp;}
float haze(float d){return smoothstep(uFar*.35,uFar*1.25,d);}`;
const mat = (vs, fs, o = {}) => new T.ShaderMaterial(Object.assign({ uniforms: U, vertexShader: WAVE + vs, fragmentShader: WAVE + fs }, o));

/* ---------- Ciel ---------- */
const sky = new T.Mesh(new T.SphereGeometry(400, 32, 20), mat(
  `varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  `varying vec3 d;uniform vec3 uTop,uHor,uGlow;uniform float uCloud;
  float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
  void main(){vec3 n=normalize(d);float h=max(n.y,0.);
   vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.62,h),.62));
   float s=max(dot(n,uSun),0.);float low=1.-smoothstep(0.,.34,h);
   c+=mix(uGlow,vec3(.55,.66,1.),uNight)*(pow(s,5.)*.45*low+pow(s,40.)*.35)*(1.-uNight*.6)+uGlow*uNight*.13*exp(-h*14.);
   c+=uSunC*smoothstep(.99955,.9997,s);
   vec2 g=vec2(atan(n.x,n.z)*70.,n.y*80.);vec2 id=floor(g);float q=hash(id);
   float st=step(.975,q)*smoothstep(.22,.0,length(fract(g)-.5-(vec2(hash(id+3.),hash(id+7.))-.5)*.5));
   c+=vec3(.9,.93,1.)*st*(.55+.45*sin(uT*(1.+q*3.)+q*90.))*uNight*smoothstep(.06,.3,h)*(1.-uCloud*.9);
   if(uCloud>.02&&h>.015){vec2 p=n.xz/(h+.16)*1.6+vec2(uT*.012,uT*.004);float f=ns(p)*.5+ns(p*2.1+4.)*.27+ns(p*4.3)*.15+ns(p*8.7)*.08;
    float m=smoothstep(.82-uCloud*.6,1.02-uCloud*.42,f+.12);vec3 k=mix(vec3(.97,.98,1.),mix(uHor,uGlow,.05)*1.2,clamp(uNight*1.1,0.,1.));
    c=mix(c,k*(.72+.36*f),m*smoothstep(.03,.3,h)*.88);}
   gl_FragColor=vec4(c,1.);}`, { side: T.BackSide, depthWrite: false }));
scene.add(sky);

/* ---------- La Seine et le Champ-de-Mars ---------- */
const seine = new T.CatmullRomCurve3([[96, 34], [70, 16], [46, 0], [26, -13], [9, -15], [-4, -8.5], [-13, 3], [-24, 20], [-40, 34], [-60, 32], [-78, 8], [-84, -30], [-76, -70]].map(p => V(p[0], .05, p[1])));
const sp = seine.getSpacedPoints(260), W = 2.5;
const nearSeine = (x, z) => { let m = 1e9; for (const p of sp) m = Math.min(m, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(m); };
{
  const pos = [], uv = [], ix = [];
  sp.forEach((p, i) => { const q = sp[Math.min(i + 1, 260)], o = sp[Math.max(i - 1, 0)], dx = q.x - o.x, dz = q.z - o.z, l = Math.hypot(dx, dz);
    for (const s of [-1, 1]) { pos.push(p.x - dz / l * W * s, .05, p.z + dx / l * W * s); uv.push(s, i); }
    if (i) { const k = i * 2; ix.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix);
  scene.add(new T.Mesh(g, mat(`varying vec2 v;varying vec3 w;varying float d;void main(){v=uv;w=position;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}`,
    `varying vec2 v;varying vec3 w;varying float d;uniform vec3 uHor,uTop,uGlow;void main(){float k=sin(w.x*2.3+uT*1.1+sin(w.z*3.1))*sin(w.z*2.7-uT*.8);
     vec3 c=mix(uTop,uHor,.45)*mix(1.,.95,uNight)+k*.03;float a=wave(w.xz);
     float lamp=smoothstep(.72,1.,abs(v.x))*step(.5,fract(v.y*.9))*uNight;c+=vec3(1.,.68,.32)*(lamp*.75+smoothstep(.2,1.,abs(v.x))*.22*uNight*(1.+k));
     c+=uCol*a*(.55+k*.4);gl_FragColor=vec4(mix(c,uFog,haze(d)),1.);}`, { side: T.DoubleSide })));
}
const cos4 = Math.SQRT1_2, inMars = (x, z) => { const a = (x + z) * cos4, b = (x - z) * cos4; return a > -9 && a < 27 && Math.abs(b) < 3.6; };   // pelouse vers le sud-est
const ground = new T.Mesh(new T.CircleGeometry(190, 72).rotateX(-Math.PI / 2), mat(
  `varying vec3 w;varying float d;void main(){w=position;vec4 m=modelViewMatrix*vec4(position,1.);d=-m.z;gl_Position=projectionMatrix*m;}`,
  `varying vec3 w;varying float d;uniform float uSnow;void main(){vec2 p=w.xz;float a=(p.x+p.y)*.70711,b=(p.x-p.y)*.70711;
   float lawn=step(3.,a)*step(a,26.)*step(abs(b),2.7)*step(.35,abs(b));
   vec3 day=mix(vec3(.80,.78,.73),vec3(.46,.66,.33),lawn);vec3 ni=mix(vec3(.075,.085,.135),vec3(.05,.12,.09),lawn);
   vec3 c=mix(day,ni,uNight);c=mix(c,mix(vec3(.95,.97,1.),vec3(.30,.34,.46),uNight),uSnow*.8);
   float r=length(p);c+=vec3(1.,.62,.25)*exp(-r*r/60.)*.55*uNight;
   float h=wave(p);c=mix(c,uCol,clamp(h*h*1.5,0.,.85)*mix(.75,1.,uNight));
   gl_FragColor=vec4(mix(c,uFog,haze(d)),1.);}`));
scene.add(ground);

/* ---------- Les immeubles : ils montent avec le son ---------- */
{
  const g = new T.BoxGeometry(1, 1, 1).translate(0, .5, 0), M = [], S = [], o = new T.Object3D();
  const add = (x, z, w, h, l, a) => { o.position.set(x, 0, z); o.rotation.y = a; o.scale.set(w, h, l); o.updateMatrix(); M.push(o.matrix.clone()); S.push(w, h, l, rnd()); };
  for (let i = -36; i <= 36; i++) for (let j = -36; j <= 36; j++) {
    const sec = Math.floor((Math.atan2(j, i) + Math.PI) / .9) * .37, x0 = i * 2.75, z0 = j * 2.75, x = x0 * Math.cos(sec) - z0 * Math.sin(sec), z = x0 * Math.sin(sec) + z0 * Math.cos(sec), r = Math.hypot(x, z);
    if (r < 6.5 || r > 99 || inMars(x, z) || nearSeine(x, z) < W + 1.7 || rnd() < .06) continue;
    add(x, z, 1.5 + rnd() * .75, .75 + rnd() * .65, 1.5 + rnd() * .75, -sec);
  }
  for (let i = 0; i < 16; i++) add(-62 + rnd() * 13, -52 + rnd() * 13, 1.7, 3.5 + rnd() * 4.5, 1.7, rnd());          // la Défense
  add(34, 25, 2, 7, 1.2, .5);                                                                                       // tour Montparnasse
  const im = new T.InstancedMesh(g, mat(
    `attribute vec4 dim;varying vec3 l,nn;varying vec4 dm;varying float d,a,hh;void main(){dm=dim;vec3 c=instanceMatrix[3].xyz;a=wave(c.xz);
     float lift=a*a*6.5*(.5+.5*dim.w)*smoothstep(4.,12.,length(c.xz-uSrc)+6.);hh=dim.y+lift;vec3 p=position;l=vec3(p.x*dim.x,p.y*hh,p.z*dim.z);
     vec4 w=instanceMatrix*vec4(p.x,p.y*hh/dim.y,p.z,1.);nn=normalize(mat3(instanceMatrix)*(normal/vec3(dim.x*dim.x,dim.y*dim.y,dim.z*dim.z)));
     if(abs(normal.x)>.5)l.x=l.z;l.z=normal.y;vec4 m=modelViewMatrix*w;d=-m.z;gl_Position=projectionMatrix*m;}`,
    `varying vec3 l,nn;varying vec4 dm;varying float d,a,hh;uniform float uSnow;void main(){float roof=step(.5,l.z);
     float sh=.62+.38*max(dot(nn,normalize(uSun+vec3(.2,.5,.3))),0.);
     vec3 wall=mix(vec3(.93,.87,.76),vec3(.86,.78,.68),dm.w)*sh;vec3 zinc=vec3(.55,.61,.68)*(.85+.3*dm.w);
     float top=smoothstep(.24,.2,hh-l.y);vec3 day=mix(mix(wall,zinc*.92*sh,top),zinc,roof);
     vec3 ni=mix(vec3(.12,.125,.20),vec3(.085,.10,.17),max(roof,top))*(.8+.5*dm.w);
     vec2 q=vec2(l.x*4.4,l.y*4.6),id=floor(q),f=fract(q);float win=step(.24,f.x)*step(f.x,.72)*step(.2,f.y)*step(f.y,.78)*(1.-roof)*(1.-top);
     float near=smoothstep(62.,22.,d),on=step(.56,hash(id+dm.w*91.+floor(uT*.03+dm.w*9.)*.37));
     day=mix(day,vec3(.36,.42,.50),win*.6*near);
     vec3 lamp=mix(vec3(1.,.74,.38),vec3(1.,.88,.66),hash(id+dm.w*17.));ni+=lamp*mix(.16*(1.-roof)*(.4+dm.w),win*on*.95,near);
     vec3 c=mix(day,ni,uNight);c=mix(c,mix(vec3(.97,.98,1.),vec3(.40,.45,.60),uNight),roof*uSnow);
     float e=a*a;c=mix(c,uCol*mix(.95,1.15,uNight),clamp(e*(roof*1.5+.7*l.y/hh)*1.35,0.,.93));
     gl_FragColor=vec4(mix(c,uFog,haze(d)),1.);}`), M.length);
  M.forEach((m, i) => im.setMatrixAt(i, m)); g.setAttribute("dim", new T.InstancedBufferAttribute(new Float32Array(S), 4)); im.frustumCulled = false; scene.add(im);
}

/* ---------- La tour Eiffel, poutre par poutre (1 unité = 30 m) ---------- */
const H = 10.9, spark = [];
{
  const K = [[0, 2.08, .84], [1.9, 1.17, .5], [3.83, .63, .33], [6.3, .32, 0], [9.2, .15, 0]];           // hauteur, demi-largeur, épaisseur d'un pied
  const at = (y, c) => { let i = 0; while (i < 3 && y > K[i + 1][0]) i++; const a = K[i], b = K[i + 1], t = (y - a[0]) / (b[0] - a[0]); return c === 1 ? a[1] * Math.pow(b[1] / a[1], t) : a[2] + (b[2] - a[2]) * t; };
  const g = new T.CylinderGeometry(1, 1, 1, 5, 1, true), M = [], o = new T.Object3D(), up = V(0, 1, 0);
  const beam = (a, b, r) => { const d = b.clone().sub(a), l = d.length(); o.position.copy(a).addScaledVector(d, .5); o.quaternion.setFromUnitVectors(up, d.divideScalar(l)); o.scale.set(r, l, r); o.updateMatrix(); M.push(o.matrix.clone());
    for (let k = 0; k < l * 2.2; k++) if (rnd() < .5) spark.push(a.clone().addScaledVector(d, rnd() * l)); };
  const leg = (y, sx, sz) => { const w = at(y, 1), t = at(y, 2); return [[w, w], [w - t, w], [w - t, w - t], [w, w - t]].map(p => V(p[0] * sx, y, p[1] * sz)); };
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let i = 0; i < 12; i++) {
    const a = leg(i * .319, sx, sz), b = leg((i + 1) * .319, sx, sz);
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; beam(a[k], b[k], .034); beam(a[k], b[n], .013); beam(a[n], b[k], .013); beam(b[k], b[n], .015); }
  }
  for (let i = 0; i < 18; i++) { const y = 3.83 + i * .3, z = y + .3, p = at(y, 1), q = at(z, 1), c = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let k = 0; k < 4; k++) { const n = c[(k + 1) % 4], m = c[k]; const A = V(m[0] * p, y, m[1] * p), B = V(n[0] * p, y, n[1] * p), D = V(m[0] * q, z, m[1] * q), E = V(n[0] * q, z, n[1] * q);
      beam(A, D, .032); beam(A, E, .013); beam(B, D, .013); beam(D, E, .013); if (p > .2) beam(A.clone().lerp(B, .5), D.clone().lerp(E, .5), .014); } }
  for (let k = 0; k < 4; k++) { let p = null; const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2);                          // les quatre arches
    for (let i = 0; i <= 18; i++) { const a = Math.PI * i / 18, x = Math.cos(a) * 1.42, y = .42 + Math.sin(a) * 1.22, w = at(y, 1) + .02, q = V(x * c - w * s, y, x * s + w * c); if (p) beam(p, q, .026); p = q; } }
  beam(V(0, 9.2, 0), V(0, H, 0), .03); for (const y of [9.75, 10.05, 10.35]) { beam(V(-.13, y, 0), V(.13, y, 0), .018); beam(V(0, y, -.13), V(0, y, .13), .018); }
  const body = mat(`varying float y,s;void main(){vec4 w=modelMatrix*(
#ifdef USE_INSTANCING
instanceMatrix*
#endif
vec4(position,1.));y=w.y;vec3 n=normalize(mat3(modelMatrix)*normal);
#ifdef USE_INSTANCING
n=normalize(mat3(instanceMatrix)*normal);
#endif
s=.5+.5*dot(n,normalize(uSun+vec3(-.3,.3,.5)));gl_Position=projectionMatrix*viewMatrix*w;}`,
    `varying float y,s;void main(){vec3 day=vec3(.50,.36,.25)*(.55+.75*s);vec3 ni=mix(vec3(1.,.60,.20),vec3(1.,.80,.42),smoothstep(0.,10.,y))*(.62+.5*s);
     vec3 c=mix(day,ni,uNight);float v=texture(uHist,vec2(.08,(uHead-y*1.1)/${NT}.)).r*uAmp;c=mix(c,mix(uCol,vec3(1.),.35)*1.1,clamp(v*v*1.3,0.,.8));gl_FragColor=vec4(c,1.);}`);
  const im = new T.InstancedMesh(g, body, M.length); M.forEach((m, i) => im.setMatrixAt(i, m)); im.frustumCulled = false; scene.add(im);
  for (const [y, w, h] of [[1.9, 1.3, .16], [3.83, .74, .13], [9.2, .24, .22]]) { const b = new T.Mesh(new T.BoxGeometry(w * 2, h, w * 2), body); b.position.y = y; scene.add(b); }
  for (const x of [-1, 1]) for (const z of [-1, 1]) { const b = new T.Mesh(new T.BoxGeometry(1.05, .16, 1.05), body); b.position.set(x * 1.66, .08, z * 1.66); scene.add(b); }
}
const dots = (n, fill, vs, fs, attrs = {}) => { const g = new T.BufferGeometry(), p = new Float32Array(n * 3), r = new Float32Array(n); for (let i = 0; i < n; i++) { fill(i, p); r[i] = rnd(); }
  g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setAttribute("r", new T.BufferAttribute(r, 1));
  const m = new T.Points(g, mat("attribute float r;uniform float uPx,uSpark,uSnow,uWet;" + vs, fs, Object.assign({ transparent: true, depthWrite: false, blending: T.AdditiveBlending }, attrs))); m.frustumCulled = false; scene.add(m); return m; };
const sparks = dots(Math.min(spark.length, 1100), (i, p) => spark[Math.floor(i * spark.length / Math.min(spark.length, 1100))].toArray(p, i * 3),
  `varying float a;void main(){float k=fract(uT*(1.1+r)+r*37.);a=pow(1.-k,8.)*uSpark;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=uPx*(60.+80.*r)/-m.z*(a+.02);}`,
  `varying float a;void main(){vec2 p=gl_PointCoord*2.-1.;float d=exp(-dot(p,p)*7.)+.5*max(0.,1.-abs(p.x)*9.-abs(p.y))+.5*max(0.,1.-abs(p.y)*9.-abs(p.x));gl_FragColor=vec4(1.,.96,.86,1.)*d*a;}`);

/* ---------- Halos, anneaux d'ondes, faisceau, colonnes de recherche ---------- */
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(.18, "rgba(255,255,255,.5)"); g.addColorStop(.5, "rgba(255,255,255,.1)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new T.CanvasTexture(c); })();
const halo = (c, s) => { const p = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: c, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); p.scale.setScalar(s); scene.add(p); return p; };
const tip = halo("#ffd08a", 5), foot = halo("#ff9a3c", 15); tip.position.y = H; foot.position.y = 1.2;
const src = V(0, H, 0), RINGS = 7, rings = [];
for (let i = 0; i < RINGS; i++) {
  const g = new T.RingGeometry(.985, 1, 160, 1).rotateX(-Math.PI / 2), u = { ...U, uK: { value: 0 }, uA: { value: 0 } };
  const m = new T.Mesh(g, new T.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.NormalBlending,
    vertexShader: WAVE + `uniform float uK;varying float e;void main(){float a=abs(atan(position.x,position.z))/3.14159;e=texture(uHist,vec2(a*.8+.02,(uHead-uK*34.)/${NT}.)).r*uAmp;float R=1.+uK*40.,w=length(position.xz);
      vec3 p=vec3(normalize(position.xz)*(R-(1.-w)*(8.+uK*4.)),0.).xzy;p.y=e*e*(1.5+uK*4.);gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: WAVE + `uniform float uA;varying float e;void main(){gl_FragColor=vec4(mix(uCol,vec3(1.),.25*uNight),uA*(.25+e));}` }));
  m.frustumCulled = false; scene.add(m); rings.push(m);
}
const beam = new T.Group();
{
  const g = new T.CylinderGeometry(3.6, .07, 60, 28, 1, true).translate(0, 30, 0).rotateZ(-Math.PI / 2 - .035);
  const m = mat(`varying float k,e;void main(){k=length(position)/60.;vec4 m=modelViewMatrix*vec4(position,1.);vec3 n=normalize(normalMatrix*normal);e=abs(dot(n,normalize(m.xyz)));gl_Position=projectionMatrix*m;}`,
    `varying float k,e;uniform float uB;void main(){gl_FragColor=vec4(mix(vec3(.75,.86,1.),uCol,.25),pow(1.-k,1.6)*pow(e,1.7)*.5*mix(.6,1.,uNight));}`.replace("uniform float uB;", ""), { transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending });
  const a = new T.Mesh(g, m), b = new T.Mesh(g, m); b.rotation.y = Math.PI; beam.add(a, b); beam.position.y = 9.3; scene.add(beam);
}
const COLS = 73, cols = new T.InstancedMesh(new T.BoxGeometry(.34, 1, .34).translate(0, .5, 0), new T.MeshBasicMaterial({ transparent: true, opacity: .92 }), COLS), lv = new Float32Array(COLS), lvTo = new Float32Array(COLS);
cols.frustumCulled = false; cols.visible = false; for (let i = 0; i < COLS; i++) cols.setColorAt(i, C("#fff")); scene.add(cols);
/* Un petit mât pour les relais et Orly */
const mast = new T.Group(); { const m = new T.MeshBasicMaterial({ color: "#c9d2e4" }); const bar = (a, b, r) => { const d = b.clone().sub(a), k = new T.Mesh(new T.CylinderGeometry(r, r, d.length(), 5), m); k.position.copy(a).addScaledVector(d, .5); k.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); mast.add(k); };
  for (let k = 0; k < 3; k++) { const p = (y, n = k) => { const a = n * 2.0944, w = .62 * (1 - y / 6.6); return V(Math.cos(a) * w, y, Math.sin(a) * w); }; for (let i = 0; i < 7; i++) { const y = i * .85; bar(p(y), p(y + .85), .04); bar(p(y), p(y + .85, k + 1), .018); bar(p(y + .85), p(y + .85, k + 1), .018); } }
  bar(V(0, 5.9, 0), V(0, 7.6, 0), .035); mast.userData.m = m; mast.visible = false; scene.add(mast); }
const mastLight = halo("#ff4a3a", 2.6); mastLight.visible = false;

/* ---------- Pluie et neige ---------- */
const boxed = (i, p) => { p[i * 3] = rnd() * 44; p[i * 3 + 1] = rnd() * 30; p[i * 3 + 2] = rnd() * 44; };
const wrap = `vec3 c=cameraPosition;vec3 p=vec3(mod(q.x-c.x+22.,44.)-22.,mod(q.y,30.)-8.,mod(q.z-c.z+22.,44.)-22.)+vec3(c.x,c.y*.6,c.z);vec4 m=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;`;
const snow = dots(1500, boxed, `varying float a;void main(){vec3 q=position-vec3(sin(uT*.5+r*30.)*1.2,uT*(1.1+r*.8),uT*.3);${wrap}a=smoothstep(0.,4.,-m.z)*step(r,uSnow);gl_PointSize=uPx*(75.+75.*r)/max(-m.z,2.5);}`,
  `varying float a;void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vec4(1.,1.,1.,smoothstep(1.,.2,length(p))*a*.9);}`, { blending: T.NormalBlending });
const rain = dots(1700, boxed, `varying float a;void main(){vec3 q=position-vec3(0.,uT*(20.+r*8.),0.);${wrap}a=smoothstep(0.,5.,-m.z)*step(r,uWet);gl_PointSize=uPx*520./max(-m.z,5.);}`,
  `varying float a;void main(){vec2 p=gl_PointCoord*2.-1.;gl_FragColor=vec4(mix(vec3(.45,.55,.68),vec3(.75,.84,1.),uNight),smoothstep(.04,.0,abs(p.x))*smoothstep(1.,.1,abs(p.y))*a*.6);}`, { blending: T.NormalBlending });

/* ---------- Les avions captés ---------- */
const home = place(PLACES.issy), air = new T.Group(); air.visible = false; scene.add(air);
const planeGeo = (() => { const s = new T.Shape(), q = [[0, 1.5], [.13, 1.25], [.15, .45], [1.45, -.3], [1.45, -.52], [.15, -.12], [.1, -.95], [.5, -1.28], [.5, -1.44], [0, -1.3]]; s.moveTo(...q[0]); q.slice(1).forEach(p => s.lineTo(...p)); [...q].reverse().slice(1).forEach(p => s.lineTo(-p[0], p[1]));
  return new T.ExtrudeGeometry(s, { depth: .12, bevelEnabled: true, bevelSize: .05, bevelThickness: .07, bevelSegments: 2 }).rotateX(-Math.PI / 2); })();
const planeM = new T.MeshBasicMaterial({ color: "#fff" }), planeD = new T.MeshBasicMaterial({ color: "#8fa3c4" }), stick = new T.LineBasicMaterial({ color: "#ffffff", transparent: true, opacity: .35 });
const PL = {}, rad = km => 11 * Math.sqrt(km);
const circles = [10, 30, 60].map(k => { const m = new T.Mesh(new T.RingGeometry(rad(k) - .22, rad(k) + .22, 120).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: "#fff", transparent: true, opacity: .5, side: T.DoubleSide, depthWrite: false, depthTest: false })); m.position.set(home.x, 1.6, home.z); air.add(m); return { m, k }; });
const homeDot = halo("#ffb45c", 5); homeDot.position.copy(home).setY(2); homeDot.visible = false;
api.planes = list => {
  const keep = new Set();
  for (const p of list) { if (p.km == null || p.km > 90) continue; keep.add(p.hex);
    let o = PL[p.hex];
    if (!o) { o = PL[p.hex] = { g: new T.Group(), el: document.createElement("div"), trail: [] }; const b = new T.Mesh(planeGeo, planeM), s = new T.Mesh(planeGeo, planeD); s.scale.set(1.02, .5, 1.02); s.position.y = -.1; o.g.add(b, s); o.g.scale.setScalar(2.5);
      o.ln = new T.Line(new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(new Float32Array(6), 3)), stick); o.ln.frustumCulled = false;
      o.tr = new T.Line(new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(new Float32Array(180), 3)), new T.LineBasicMaterial({ color: "#ffb45c", transparent: true, opacity: .8 })); o.tr.frustumCulled = false; air.add(o.g, o.ln, o.tr); o.el.className = "lab"; api.labels && api.labels.append(o.el); }
    const a = p.dir * Math.PI / 180, r = rad(p.km); o.to = V(home.x + Math.sin(a) * r, 3.2 + (p.alt || 0) / 12000 * 26, home.z - Math.cos(a) * r);
    if (!o.at) { o.at = o.to.clone(); o.g.position.copy(o.at); }
    o.hd = -(+p.track || 0) * Math.PI / 180; o.el.textContent = (p.flight || p.hex) + (p.alt != null ? " · " + p.alt.toLocaleString("fr-FR") + " m" : ""); }
  for (const k in PL) if (!keep.has(k)) { const o = PL[k]; air.remove(o.g, o.ln, o.tr); o.ln.geometry.dispose(); o.tr.geometry.dispose(); o.el.remove(); delete PL[k]; }
};

/* ---------- Caméra : un plan différent à chaque station ---------- */
const SHOTS = [[-20, 10, 23, 4.4], [-9, 15, 30, 3.6], [25, 9, 20, 4.6], [-30, 13, -9, 4], [11, 11, -27, 4.4], [32, 17, 5, 3.4], [-22, 20, 24, 3]];
const camP = V(-46, 26, 52), camL = V(0, 5, 0), toP = V(), toL = V(), offs = new T.Vector2(), offTo = new T.Vector2(); let shot = 0, orbit = 0, zen = false, drag = 0, lift = 0, flyT = 0, md = "R", on = null, sweep = 0;
const aim = () => {
  if (md === "A") { toP.set(home.x - 20, 44, home.z + 62); toL.set(home.x + 3, 7, home.z - 4); }
  else if (md === "M") { toP.set(-30, 3.2, 27); toL.set(2, 13, 0); }
  else if (on && on.at) { const d = on.at.clone().setY(0).normalize(); toP.copy(on.at).addScaledVector(d, 12).add(V(d.z * 5, 4.6, -d.x * 5)); toL.copy(on.at).multiplyScalar(.72).setY(5.4); }
  else if (on && on.scan) { toP.set(-23, 11, 25); toL.set(0, 4.6, 0); }
  else { const s = SHOTS[shot % SHOTS.length]; toP.set(s[0], s[1], s[2]); toL.set(0, s[3], 0); }
  orbit = 0; flyT = 0;
};
api.view = (x, y) => { offTo.set(x, y); };
api.zen = b => { zen = b; if (!b) { drag = lift = 0; } };
{ let px = null, py; cv.addEventListener("pointerdown", e => { if (zen) { px = e.clientX; py = e.clientY; cv.setPointerCapture(e.pointerId); } });
  cv.addEventListener("pointermove", e => { if (px != null) { drag -= (e.clientX - px) * .006; lift = Math.max(-.5, Math.min(1.6, lift + (e.clientY - py) * .005)); px = e.clientX; py = e.clientY; } });
  for (const n of ["pointerup", "pointercancel"]) cv.addEventListener(n, () => px = null); }

/* ---------- États ---------- */
const colTo = C("#ffb45c"); let burst = 0, tune = 0;
api.play = (id, color) => {
  const at = PLACES[id] && place(PLACES[id]), scan = /^(cherche|monde)/.test(id);
  if (on && on.id === id) return;
  on = { id, at, scan }; colTo.set(color); tune = 1; shot++; if (md === "R") aim();
  U.uSrc.value.set(at ? at.x : 0, at ? at.z : 0); src.copy(at || V(0, 0, 0)).setY(at ? 7.6 : H); hist.fill(0);
  mast.visible = mastLight.visible = !!at; if (at) { mast.position.copy(at); mastLight.position.copy(at).setY(7.7); }
  cols.visible = scan; lvTo.fill(0); lv.fill(0); if (scan) burst = 0;
};
api.stop = () => { if (!on) return; on = null; colTo.set("#ffb45c"); mast.visible = mastLight.visible = cols.visible = false; U.uSrc.value.set(0, 0); src.set(0, H, 0); if (md === "R") aim(); };
api.bars = b => { for (let i = 0; i < COLS; i++) lvTo[i] = b && i < b.length ? Math.max(0, Math.min(1, b[i] / 22)) : 0; };
api.found = f => { if (!on || on.f === f) return; on.f = f; if (f) { burst = 1; colTo.set("#ffd84a"); } else colTo.set("#7fd0ff"); };
api.mode = m => { if (md === m) return; md = m; air.visible = homeDot.visible = m === "A"; if (m !== "A") api.planes([]); aim(); };

const MIX = (a, b, t) => C(a).lerp(C(b), t);
let wx = { cloud: .25, rain: 0, snow: 0 };
api.sky = o => { if (o) wx = o; const s = api.fake || sun(), h = s.alt, n = Math.max(0, Math.min(1, (4 - h) / 9)), tw = Math.exp(-((h + 1) ** 2) / 30), g = wx.cloud * wx.cloud;
  const top = MIX("#2f86d6", "#070d26", n).lerp(C("#2b3f86"), tw * .55).lerp(MIX("#8fa1b3", "#10172c", n), g * .75), hor = MIX("#cfe7f5", "#22315c", n).lerp(C("#ff9d6b"), tw * (.75 - g * .45)).lerp(MIX("#ccd5dc", "#2b3550", n), g * .7);
  U.uTop.value.copy(top); U.uHor.value.copy(hor);  U.uNight.value = n; U.uCloud.value = wx.cloud; U.uWet.value = wx.rain; U.uSnow.value = wx.snow;
  U.uGlow.value.copy(MIX("#ffe9b8", "#ff9550", Math.max(n, tw))); U.uFog.value.copy(hor).add(C('#ff9550').multiplyScalar(.13 * n)); const a = Math.max(h, 6) * Math.PI / 180;
  if (h > -4) { U.uSun.value.set(Math.sin(s.az) * Math.cos(a), Math.sin(a), -Math.cos(s.az) * Math.cos(a)); U.uSunC.value.copy(MIX("#fff6d8", "#ff8a4a", Math.min(1, n * 1.4))).multiplyScalar(1 - g); }
  else { U.uSun.value.set(.62, .42, -.66).normalize(); U.uSunC.value.set("#f4efdc").multiplyScalar(.95 - g * .9); U.uGlow.value.set("#ff9550"); }
  mast.userData.m.color.set(n > .5 ? "#c9d2e4" : "#a83a2c"); planeM.color.set(n > .5 ? "#ffffff" : "#1f3a63"); planeD.color.set(n > .5 ? "#8fa3c4" : "#10213d");
  stick.color.set(n > .5 ? "#ffffff" : "#1f3a63"); circles.forEach(c => c.m.material.color.set(n > .5 ? "#ffffff" : "#1f3a63"));
  const d = new Date(), hr = d.getHours(); U.uSpark.value = n > .9 && d.getMinutes() < 5 && (hr >= 17 || hr < 1) ? 1 : 0;       // elle scintille 5 minutes à chaque heure, comme la vraie
  return n < .15; };
api.sky(); aim();

/* ---------- Boucle ---------- */
const buf = new Uint8Array(1024), row = new Float32Array(NB); let head = 0, acc = 0, peak = .3, last = 0, w = 0, h = 0, dpr = Math.min(devicePixelRatio || 1, 2), slow = 0, skip = 0;
function size() { w = innerWidth; h = innerHeight; R.setPixelRatio(dpr); R.setSize(w, h, false); cam.aspect = w / h; U.uPx.value = h * dpr / 844; }
addEventListener("resize", size); size();
function sound(dt, t) {
  const an = api.analyser, real = an && api.live; let m = 0;
  if (real) { an.getByteFrequencyData(buf); const hz = an.context.sampleRate / 2048;
    for (let i = 0; i < NB; i++) { const f0 = 60 * Math.pow(160, i / NB), a = Math.max(1, Math.floor(f0 / hz)), b = Math.max(a + 1, Math.ceil(60 * Math.pow(160, (i + 1) / NB) / hz)); let s = 0; for (let k = a; k < b && k < 1024; k++) s = Math.max(s, buf[k]); row[i] = Math.pow(s / 255, 1.5) * (.8 + i / NB * .7); m = Math.max(m, row[i]); }
    peak = Math.max(.22, peak * (1 - dt * .25), m); for (let i = 0; i < NB; i++) row[i] = Math.min(1, row[i] / peak * .95); }
  else { const k = on && !on.scan ? .28 : .34; for (let i = 0; i < NB; i++) row[i] = k * Math.pow(.5 + .5 * Math.sin(t * 1.15), 7) + .1 * Math.max(0, Math.sin(i * .35 + t * .7)); }
  if (burst > 0) for (let i = 0; i < NB; i++) row[i] = Math.max(row[i], burst > .75 ? 1 : 0);
  if (tune > .02) for (let i = 0; i < NB; i++) row[i] = Math.max(row[i], tune * (.35 + .5 * Math.random()));
  for (let i = 0; i < NB; i++) api.bands[i] += (row[i] - api.bands[i]) * Math.min(1, dt * 18);
  acc += dt * 25; while (acc >= 1) { acc--; head = (head + 1) % NT; for (let i = 0; i < NB; i++) hist[head * NB + i] = row[i] * 255; tex.needsUpdate = true; }
  U.uHead.value = head + acc - .5; U.uBass.value = api.bands[4];
}
const tmp = V(), o3 = new T.Object3D(), kc = C("#fff");
function label(el, p) { tmp.copy(p).project(cam); const vis = tmp.z < 1 && Math.abs(tmp.x) < 1.1; el.style.display = vis ? "" : "none"; if (vis) el.style.transform = `translate(${Math.max(75, Math.min(w - 75, (tmp.x + 1) / 2 * w)).toFixed(1)}px,${((1 - tmp.y) / 2 * h).toFixed(1)}px) translate(-50%,-130%)`; }
function draw(now) {
  const raw = (now - last) / 1000; last = now; const dt = Math.min(raw, .1), t = U.uT.value += dt, calm = still.matches;
  if (raw < .25 && raw > .036) { if (++slow > 50 && dpr > .9) { dpr = Math.max(.9, dpr * .8); slow = 0; size(); } } else if (slow > 0) slow -= .5;       // appareil trop lent : image moins fine
  sound(dt, t); burst = Math.max(0, burst - dt * 1.5); tune = Math.max(0, tune - dt * 1.4);
  U.uCol.value.lerp(colTo, Math.min(1, dt * 4)); U.uAmp.value = calm ? .35 : 1;
  flyT += dt; const k = calm ? 1 : 1 - Math.exp(-dt * Math.min(2.4, .5 + flyT * 1.3)); if (!calm) orbit += dt * (md === "A" ? .012 : .022);
  const a = (md === "A" ? Math.sin(orbit) * .35 : Math.sin(orbit) * .55) + drag, cx = md === "A" ? home.x : on && on.at && md === "R" ? toL.x : 0, cz = md === "A" ? home.z : on && on.at && md === "R" ? toL.z : 0, dx = toP.x - cx, dz = toP.z - cz;
  const narrow = md === "A" ? Math.min(1.6, Math.max(1, .8 / cam.aspect)) : cam.aspect < .8 ? 1.4 : 1;
  tmp.set(cx + (dx * Math.cos(a) - dz * Math.sin(a)) * narrow, toP.y * (1 + Math.max(-.6, lift)) + Math.max(0, lift) * 8, cz + (dx * Math.sin(a) + dz * Math.cos(a)) * narrow); camP.lerp(tmp, k); camP.y = Math.max(1.6, camP.y); camL.lerp(toL, k);
  offs.lerp(zen ? tmp2.set(0, 0) : offTo, Math.min(1, dt * 5)); cam.setViewOffset(w, h, offs.x, offs.y, w, h); cam.position.copy(camP); cam.lookAt(camL); sky.position.copy(camP);
  const n = U.uNight.value, b = api.bands[4]; U.uFar.value += ((md === 'A' ? 230 : 95) - U.uFar.value) * Math.min(1, dt * 2);
  tip.material.color.copy(U.uCol.value); tip.material.opacity = (.35 + b * .65) * (.35 + .65 * n); tip.scale.setScalar(3 + b * 5 + burst * 14); foot.material.opacity = .38 * n;
  rings.forEach((m, i) => { const q = (t * .16 + i / RINGS) % 1; m.position.copy(src); m.material.uniforms.uK.value = q; m.material.uniforms.uA.value = Math.min(1, q * 8) * Math.pow(1 - q, 1.5) * (on ? .95 : .4) * (md === "A" ? 0 : 1); });
  const bs = on && on.scan && !on.f ? 1 : n > .5 ? .55 : 0; beam.visible = bs > 0 && !calm; beam.scale.set(1, bs, bs); sweep += dt * (on && on.scan && !on.f ? 1.15 : .3); beam.rotation.y = sweep;
  mastLight.material.opacity = .45 + .55 * Math.pow(.5 + .5 * Math.sin(t * 3), 3); if (mast.visible) mastLight.scale.setScalar(2 + b * 3);
  homeDot.scale.setScalar(4 + Math.sin(t * 3) * .8); snow.visible = U.uSnow.value > 0; rain.visible = U.uWet.value > 0; sparks.visible = U.uSpark.value > 0;
  if (cols.visible) { for (let i = 0; i < COLS; i++) { lv[i] += (lvTo[i] - lv[i]) * Math.min(1, dt * 5); const q = i / COLS * Math.PI * 2, e = lv[i], z = Math.pow(Math.max(0, Math.cos(q + sweep)), 30) + Math.pow(Math.max(0, Math.cos(q + sweep + Math.PI)), 30); o3.position.set(Math.cos(q) * 6.4, .1, Math.sin(q) * 6.4); o3.rotation.y = -q; o3.scale.set(1, .25 + e * 6 + z * .7, 1); o3.updateMatrix(); cols.setMatrixAt(i, o3.matrix); cols.setColorAt(i, kc.set("#3f86c9").lerp(C("#ffd84a"), Math.min(1, e * 1.5)).lerp(C("#ffffff"), z * .6)); } cols.instanceMatrix.needsUpdate = cols.instanceColor.needsUpdate = true; }
  cam.updateMatrixWorld();
  if (md === "A") for (const id in PL) { const p = PL[id]; p.at.lerp(p.to, Math.min(1, dt * 1.2)); p.g.position.copy(p.at); p.g.rotation.y = p.hd; const l = p.ln.geometry.attributes.position; l.array.set([p.at.x, p.at.y, p.at.z, p.at.x, 1.5, p.at.z]); l.needsUpdate = true;
      const z = p.trail; if (!z.length || z[z.length - 1].distanceToSquared(p.at) > .05) { z.push(p.at.clone()); if (z.length > 60) z.shift(); } const q = p.tr.geometry.attributes.position; z.forEach((v, i) => v.toArray(q.array, i * 3)); q.needsUpdate = true; p.tr.geometry.setDrawRange(0, z.length); label(p.el, p.at); }
  R.render(scene, cam); api.frames = (api.frames || 0) + 1;
}
const tmp2 = new T.Vector2();
api.eco = 1;                                                     // 1 = tout, 2 ou plus = une image sur n (page descendue, rien en cours)
function loop(now) { requestAnimationFrame(loop); if (document.hidden || api.off) return; if (++skip % api.eco) return; draw(now); api.after && api.after(now); }
requestAnimationFrame(t => { last = t; loop(t); });
api.dbg = { cam, R, U, snow, rain };
return api;
})();
