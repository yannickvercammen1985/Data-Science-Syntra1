// 3D-wereld (three.js). Leest enkel de uitkomst van engine.js; beslist zelf niets.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { STANDS, RUNWAYS, CONFIGS, PLATFORMS, ICEHOUSE, DESKS, DEPOT, PIERS, TERMINAL, LANES, route } from './geo.js';
import { ICECON } from './engine.js';

const S = 0.1;                                   // 1 eenheid = 10 m
const X = (u) => u * S, Z = (v) => -v * S;
const W3 = (p, y = 0) => new THREE.Vector3(X(p[0]), y, Z(p[1]));
const C = { ice: 0x4cb4ff, amber: 0xf5a524, green: 0x5fd39a, red: 0xff6b6b, sp: 0xff8a3d, ap: 0xc9b8ff };
const PS = 1.5;                                  // toestellen 1,5x zo groot getekend voor leesbaarheid
const DIM = { R: { L: 36, span: 29, r: 1.6 }, N: { L: 38, span: 36, r: 2.0 }, W: { L: 60, span: 58, r: 2.8 } };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

// ---------- hulpjes voor geometrie
const paint = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const box = (w, h, d, x, y, z, hex) => paint(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const merge = (l) => { l.forEach((g) => g.deleteAttribute('uv')); return mergeGeometries(l); };
function wing(rootX, tipX, rootC, tipC, z0, z1, y0, y1, th, hex) {      // trapezium met dikte
  const p = [[rootX, y0, z0], [rootX - rootC, y0, z0], [tipX - tipC, y1, z1], [tipX, y1, z1]], v = [], t = th / 2;
  const q = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d), up = p.map((a) => [a[0], a[1] + t, a[2]]), dn = p.map((a) => [a[0], a[1] - t, a[2]]);
  q(...up); q(dn[3], dn[2], dn[1], dn[0]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(dn[i], dn[j], up[j], up[i]); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals();
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(v.length / 3 * 2), 2)); return paint(g, hex);
}
function planeGeo(k) {      // neus naar +x, in eenheden van 10 m
  const { L, span, r } = DIM[k], s = S * PS, l = L * s, R = r * s, h = span / 2 * s, y = R * 1.75;
  const prof = [[0, 0], [.012, .35], [.035, .66], [.075, .9], [.12, 1], [.66, 1], [.78, .86], [.9, .5], [.98, .2], [1, .06]].map(([x, q]) => new THREE.Vector2(Math.max(.0001, q * R), x * l));
  const body = new THREE.LatheGeometry(prof, 20).rotateZ(Math.PI / 2).translate(l / 2, 0, 0).scale(1, 1, 1);
  body.translate(0, y, 0);
  const P = [paint(body, 0xf4f7fb)];
  // cockpit en ramenrij
  P.push(box(l * .035, R * .34, R * 1.25, l * .425, y + R * .52, 0, 0x101820));
  const nW = Math.round(L * .55);
  for (let i = 0; i < nW; i++) for (const sd of [1, -1]) P.push(box(l * .008, R * .2, R * .05, l * (.36 - .56 * i / nW), y + R * .32, sd * R * .945, 0x1c2a3a));
  for (const sd of [1, -1]) {
    P.push(sd > 0 ? wing(l * .1, -l * .1, l * .19, l * .045, R * .6, h, y - R * .45, y + R * .35, R * .16, 0xdfe6ee) : wing(l * .1, -l * .1, l * .19, l * .045, -R * .6, -h, y - R * .45, y + R * .35, R * .16, 0xdfe6ee));
    P.push(wing(-l * .39, -l * .455, l * .085, l * .035, sd * R * .2, sd * h * .36, y + R * .25, y + R * .45, R * .1, 0xdfe6ee));
    const er = R * (k === 'W' ? .56 : .5), ex = l * .065, ez = sd * h * .34;
    P.push(paint(new THREE.CylinderGeometry(er, er * .78, l * .095, 14).rotateZ(-Math.PI / 2).translate(ex, y - R * .92, ez), 0xb9c4d0));
    P.push(paint(new THREE.CylinderGeometry(er * .82, er * .82, .01, 14).rotateZ(-Math.PI / 2).translate(ex + l * .049, y - R * .92, ez), 0x141c26));
    P.push(box(l * .02, R * .9, R * .3, -l * .03, R * .45, sd * R * 1.0, 0x20262e));
  }
  P.push(box(l * .015, R * .8, R * .2, l * .38, R * .4, 0, 0x20262e));
  const fin = wing(-l * .335, -l * .45, l * .13, l * .05, 0, R * 3.1, 0, 0, R * .16, 0xffffff).rotateX(-Math.PI / 2).translate(0, y + R * .55, 0);
  return { body: merge(P), fin: merge([fin]) };
}
function truckGeo() {
  const u = .24;     // ~2,4x zo groot getekend
  const base = [box(u * 7.5, u * .5, u * 2.3, 0, u * .75, 0, 0x2a3440), box(u * 4.1, u * 1.9, u * 2.3, -u * 1.2, u * 1.95, 0, 0xe9eef4), box(u * 4.15, u * .25, u * 2.34, -u * 1.2, u * 1.6, 0, 0xf5a524)];
  for (const x of [2.5, -1.6, -2.9]) for (const z of [1, -1]) base.push(paint(new THREE.CylinderGeometry(u * .5, u * .5, u * .4, 12).rotateX(Math.PI / 2).translate(u * x, u * .5, z * u * 1.05), 0x0c1015));
  const cab = [box(u * 1.9, u * 1.9, u * 2.2, u * 2.4, u * 1.95, 0, 0xffffff)];
  const glass = [box(u * .08, u * .8, u * 1.9, u * 3.36, u * 2.3, 0, 0x16232f)];
  const boom = [box(u * 6.4, u * .32, u * .32, u * 3.2, 0, 0, 0xf0f3f7)], open = [box(u * 1.1, u * .9, u * 1.3, u * 6.7, 0, 0, 0xf5a524)], closed = [box(u * 1.4, u * 1.4, u * 1.5, u * 6.8, u * .1, 0, 0x9fd4ff)];
  return { base: merge([...base, ...glass]), cab: merge(cab), boomO: merge([...boom, ...open]), boomC: merge([...boom.map((g) => g.clone()), ...closed]) };
}
function tex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); } return t; }
const prand = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x); };

const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p*=2.03;a*=.5;}return s;}`;

export function createWorld(canvas, opts = {}) {
  const low = opts.low;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !low, powerPreference: 'high-performance', preserveDrawingBuffer: !!opts.keep });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = !low; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x0a1424, 0.0016);
  const cam = new THREE.PerspectiveCamera(42, 1, 1, 3000); cam.position.set(150, 150, 210);
  const ctl = new OrbitControls(cam, canvas); ctl.enableDamping = true; ctl.dampingFactor = .07; ctl.maxPolarAngle = 1.46; ctl.minDistance = 8; ctl.maxDistance = 520; ctl.target.set(5, 0, 0);
  const hemi = new THREE.HemisphereLight(0xb4cdec, 0x4a5058, .9), sun = new THREE.DirectionalLight(0xffd2a0, 0);
  sun.castShadow = !low; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -190, right: 190, top: 150, bottom: -150, near: 10, far: 700 }); sun.shadow.bias = -.0006;
  const moon = new THREE.DirectionalLight(0xc4dcff, .7); moon.position.set(-120, 220, 90); scene.add(hemi, sun, moon);

  // ---------- hemel
  const skyU = { day: { value: 0 }, glow: { value: 0 } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1500, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 p;void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 p;uniform float day,glow;${NOISE}
    void main(){float y=max(p.y,0.);vec3 n=mix(vec3(.035,.075,.15),vec3(.006,.012,.03),smoothstep(0.,.45,y));vec3 d=mix(vec3(.50,.60,.70),vec3(.16,.28,.44),smoothstep(0.,.55,y));
    vec3 c=mix(n,d,day);float e=pow(max(dot(normalize(vec3(p.x,0.,p.z)),normalize(vec3(.75,0.,.55))),0.),2.5);c+=vec3(1.,.42,.16)*e*exp(-y*7.)*glow;
    c+=vec3(.55,.34,.16)*pow(max(-p.x*.8+p.z*.1,0.),3.)*exp(-y*11.)*.35*(1.-day);
    float cl=fbm(p.xz/(y+.16)*1.6);c=mix(c,mix(vec3(.05,.08,.13),vec3(.62,.68,.74),day),smoothstep(.48,.85,cl)*smoothstep(.02,.3,y)*.55);gl_FragColor=vec4(c,1.);}` })));
  { const n = 1400, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const t = prand(i) * 6.283, y = .08 + .92 * prand(i + .5), r = Math.sqrt(1 - y * y); a.set([Math.cos(t) * r * 1400, y * 1400, Math.sin(t) * r * 1400], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); var stars = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xcfe2ff, size: 1.7, sizeAttenuation: false, transparent: true, fog: false })); scene.add(stars); }

  // ---------- besneeuwde grond
  const gU = { snow: { value: 1 } };
  const gm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .95 });
  gm.onBeforeCompile = (s) => { s.uniforms.snow = gU.snow; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 wp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nwp=(modelMatrix*vec4(position,1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 wp;uniform float snow;${NOISE}`).replace('#include <color_fragment>', `
      float n=fbm(wp*.045),m=fbm(wp*.35+7.);vec2 fld=floor(wp/vec2(46.,34.)+fbm(wp*.012)*2.2);float fr=h21(fld);
      vec3 grass=mix(vec3(.10,.15,.09),vec3(.17,.19,.11),m),field=mix(vec3(.20,.17,.12),vec3(.12,.18,.10),fr);float far=smoothstep(170.,240.,length(wp*vec2(.8,1.15)));
      vec3 g=mix(grass,field,far);vec3 sn=mix(vec3(.72,.78,.86),vec3(.93,.96,.99),n*.7+m*.3);float cov=smoothstep(.95-snow*.95,1.15-snow*.8,n*.75+m*.35+.12);diffuseColor.rgb=mix(g,sn,clamp(cov,0.,1.));`); };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600).rotateX(-Math.PI / 2), gm); ground.position.y = -.06; ground.receiveShadow = true; scene.add(ground);

  // ---------- verharding: aprons, taxiwegen, banen
  const asphalt = new THREE.MeshStandardMaterial({ roughness: .82, color: 0xffffff, vertexColors: false });
  asphalt.map = tex(256, 256, (g, w, h) => { g.fillStyle = '#3a434e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5000; i++) { const s = prand(i); g.fillStyle = `rgba(${s > .5 ? '205,222,240' : '14,20,28'},${.05 + .1 * prand(i + 3)})`; g.fillRect(prand(i + 1) * w, prand(i + 2) * h, 2, 2); } g.strokeStyle = 'rgba(15,20,28,.55)'; g.strokeRect(0, 0, w, h); }, [1, 1]);
  const slab = (u0, u1, v0, v1, y) => { const w = Math.abs(u1 - u0) * S, d = Math.abs(v1 - v0) * S, g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), uvA = g.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * w / 6, uvA.getY(i) * d / 6); const m = new THREE.Mesh(g, asphalt); m.position.set(X((u0 + u1) / 2), y, Z((v0 + v1) / 2)); m.receiveShadow = true; scene.add(m); };
  asphalt.map.wrapS = asphalt.map.wrapT = THREE.RepeatWrapping;
  slab(-900, 375, -790, 240, .0); slab(-1620, -820, -560, 150, .0); slab(-1420, -900, 60, 240, .005);
  for (const [a, b] of LANES) { const h = 17; slab(Math.min(a[0], b[0]) - h, Math.max(a[0], b[0]) + h, Math.min(a[1], b[1]) - h, Math.max(a[1], b[1]) + h, .012); }
  for (const p of Object.values(PLATFORMS)) slab(p.at[0] - 95, p.at[0] + 95, p.at[1] - 85, p.at[1] + 85, .016);
  const strip = (a, b, w, y, mat) => { const p = W3(a), q = W3(b), l = p.distanceTo(q), g = new THREE.PlaneGeometry(l, w * S).rotateX(-Math.PI / 2), m = new THREE.Mesh(g, mat); m.position.copy(p).add(q).multiplyScalar(.5); m.position.y = y; m.rotation.y = Math.atan2(-(q.z - p.z), q.x - p.x); m.receiveShadow = true; scene.add(m); return m; };
  const yel = new THREE.MeshBasicMaterial({ color: 0xc99a2e }), plainAsphalt = new THREE.MeshStandardMaterial({ color: 0x3a434e, roughness: .85 });
  for (const [a, b] of LANES) strip(a, b, 1.2, .03, yel);
  for (const s of STANDS) strip(s.pos, s.lane, .9, .03, yel);
  for (const c of Object.values(CONFIGS)) { strip(c.hold, c.start, 34, .014, plainAsphalt); strip(c.hold, c.start, 1.2, .032, yel); }
  for (const p of Object.values(PLATFORMS)) { strip(p.lane, p.at, 40, .015, plainAsphalt); strip(p.lane, p.at, 1.2, .032, yel); }
  strip([560, -170], [160, -170], 26, .013, plainAsphalt);
  const lights = { e: [], g: [], b: [], r: [] };
  for (const r of RUNWAYS) {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]);
    const t = tex(4096, 96, (g, w, h) => { g.fillStyle = '#2c343e'; g.fillRect(0, 0, w, h); for (let i = 0; i < 9000; i++) { g.fillStyle = `rgba(210,225,240,${.02 + .09 * prand(i)})`; g.fillRect(prand(i + 1) * w, prand(i + 2) * h, 6, 1.5); }
      g.fillStyle = '#e8eef4'; g.fillRect(0, 3, w, 2); g.fillRect(0, h - 5, w, 2); const m = w / len; for (let x = 330; x < len - 330; x += 60) g.fillRect(x * m, h / 2 - 1.5, 32 * m, 3);
      for (const e of [0, 1]) { g.save(); if (e) { g.translate(w, h); g.rotate(Math.PI); } for (let k = 0; k < 12; k++) g.fillRect(12 * m, 8 + k * 7, 40 * m, 3.4); for (const y of [24, 60]) g.fillRect(390 * m, y, 50 * m, 11); g.translate(130 * m, h / 2); g.rotate(Math.PI / 2); g.scale(1, 1.5); g.font = 'bold 40px IBM Plex Sans, Arial'; g.textAlign = 'center'; g.fillText(e ? r.nb : r.na, 0, 14); g.restore(); } });
    strip(r.a, r.b, r.w * 1.35, .02 + RUNWAYS.indexOf(r) * .004, new THREE.MeshStandardMaterial({ map: t, roughness: .8 }));
    const d = [(r.b[0] - r.a[0]) / len, (r.b[1] - r.a[1]) / len], n = [-d[1], d[0]];
    for (let s = 0; s <= len; s += 60) for (const sd of [-1, 1]) { const p = W3([r.a[0] + d[0] * s + n[0] * sd * r.w * .72, r.a[1] + d[1] * s + n[1] * sd * r.w * .72], .32); lights.e.push(p); }
    for (const [o, sg] of [[r.a, -1], [r.b, 1]]) { for (let k = -5; k <= 5; k++) lights.g.push(W3([o[0] + n[0] * k * 5.5, o[1] + n[1] * k * 5.5], .14)); for (let q = 1; q <= 12; q++) for (let k = -1; k <= 1; k++) lights.e.push(W3([o[0] + d[0] * sg * q * 60 + n[0] * k * 7, o[1] + d[1] * sg * q * 60 + n[1] * k * 7], .16)); }
  }
  for (const [a, b] of LANES) { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let s = 20; s < l; s += 38) { const f = s / l, dx = (b[1] - a[1]) / l, dy = (b[0] - a[0]) / l; for (const sd of [-1, 1]) lights.b.push(W3([mix(a[0], b[0], f) + dx * 18 * sd, mix(a[1], b[1], f) - dy * 18 * sd], .24)); } }
  const dot = tex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.75)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
  const pts = (l, color, size, op = 1) => { const m = new THREE.PointsMaterial({ map: dot, color, size, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending }); const o = new THREE.Points(new THREE.BufferGeometry().setFromPoints(l), m); scene.add(o); return o; };
  const lp = [pts(lights.e, 0xfff0cf, 1.7), pts(lights.g, 0x5fffa0, 1.5), pts(lights.b, 0x3f7bff, 1.05)];
  { const l = []; for (let i = 0; i < (low ? 700 : 1900); i++) { const a = prand(i) * 6.283, r = 270 + Math.pow(prand(i + .3), .6) * 850; const x = Math.cos(a) * r, z = Math.sin(a) * r; const dens = .25 + .75 * clamp((-x + z * .35) / 700); if (prand(i + .7) < dens) l.push(new THREE.Vector3(x, .6 + prand(i + .9) * 1.6, z)); } lp.push(pts(l, 0xffbd72, 3.4, .85)); }

  // ---------- schijnwerpers op de standplaatsen
  const pool = new THREE.MeshBasicMaterial({ map: tex(128, 128, (g) => { const q = g.createRadialGradient(64, 64, 0, 64, 64, 64); q.addColorStop(0, 'rgba(255,222,180,.40)'); q.addColorStop(.5, 'rgba(255,200,140,.15)'); q.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  { const l = [...STANDS.map((s) => [s.pos[0], s.pos[1], 15]), ...Object.values(PLATFORMS).map((s) => [s.at[0], s.at[1], 20])]; const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pool, l.length); l.forEach((s, i) => m.setMatrixAt(i, new THREE.Matrix4().makeScale(s[2], 1, s[2]).setPosition(X(s[0]), .045, Z(s[1])))); m.frustumCulled = false; m.renderOrder = 1; scene.add(m); }
  // ---------- gebouwen
  const win = (cols, rows, warm) => tex(cols * 8, rows * 12, (g, w, h) => { g.fillStyle = '#05080d'; g.fillRect(0, 0, w, h); for (let x = 0; x < cols; x++) for (let y = 0; y < rows; y++) { const q = prand(x * 31 + y * 7 + warm); if (q > .22) { g.fillStyle = q > .85 ? '#8fc4ff' : `rgba(255,${190 + q * 40 | 0},${120 + q * 60 | 0},${.45 + q * .5})`; g.fillRect(x * 8 + 1, y * 12 + 3, 6, 6); } } });
  const building = (u0, u1, v0, v1, h, hex, seed = 1, rows = 3) => { const w = (u1 - u0) * S, d = (v1 - v0) * S; const mk = (n) => new THREE.MeshStandardMaterial({ color: hex, roughness: .55, metalness: .25, emissive: 0xffffff, emissiveMap: win(Math.max(4, Math.round(n * 1.6)), rows, seed), emissiveIntensity: .95 }); const roof = new THREE.MeshStandardMaterial({ color: 0xb9c9da, roughness: .95 }); const a = mk(d), b = mk(w); const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [a, a, roof, roof, b, b]); m.position.set(X((u0 + u1) / 2), h / 2, Z((v0 + v1) / 2)); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  building(TERMINAL.u0, TERMINAL.u1, TERMINAL.v0, TERMINAL.v1, 3.4, 0x8295aa, 3, 5); building(-560, -60, -770, -690, 5, 0x9aabbf, 5, 7);
  for (const p of PIERS) { building(p.u - p.w / 2, p.u + p.w / 2, p.v0, p.v1, 1.9, 0x8ca0b6, p.u, 2); building(p.u - 7, p.u + 7, p.v0 + 30, p.v1 - 20, 2.5, 0x6fa8d8, p.u + 1, 1); }
  for (let k = 0; k < 5; k++) building(-1500 + k * 170, -1380 + k * 170, 830 + k * 72, 930 + k * 72, 2.4, 0x5f6f81, 40 + k, 1);   // vrachtzone, schematisch
  for (let k = 0; k < 4; k++) building(330 + k * 0 + (k % 2) * 90, 400 + (k % 2) * 90, -740 + (k >> 1) * 90, -670 + (k >> 1) * 90, 2.2, 0x6a7b8e, 60 + k, 2);
  const jb = []; for (const s of STANDS) if (s.area.startsWith('Pier')) jb.push([s.pos[0] + s.nose[0] * 30, s.pos[1] + 14]);
  const jbm = new THREE.InstancedMesh(new THREE.BoxGeometry(3.6, .45, .42), new THREE.MeshStandardMaterial({ color: 0x9db4ca, emissive: 0x30506e, emissiveIntensity: .5 }), jb.length); jb.forEach((p, i) => jbm.setMatrixAt(i, new THREE.Matrix4().makeTranslation(X(p[0]), 1.05, Z(p[1])))); jbm.castShadow = true; scene.add(jbm);
  { const t = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xa9bacb, roughness: .6 }); const a = new THREE.Mesh(new THREE.CylinderGeometry(.55, .8, 9, 20), m); a.position.y = 4.5; const b = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.1, 1.3, 20), new THREE.MeshStandardMaterial({ color: 0x16283a, emissive: 0x4cb4ff, emissiveIntensity: .55, roughness: .2 })); b.position.y = 9.6; const c = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 1.8, .25, 20), m); c.position.y = 10.4; t.add(a, b, c); t.children.forEach((q) => q.castShadow = true); t.position.copy(W3([680, -560])); scene.add(t); }

  // ---------- ICE HOUSE: de ene coördinator
  const hub = new THREE.Group(); hub.position.copy(W3(ICEHOUSE)); scene.add(hub); const HY = 15;
  hub.add(new THREE.Mesh(new THREE.CylinderGeometry(6, 6.6, 1.2, 6), new THREE.MeshStandardMaterial({ color: 0x223449, roughness: .4, metalness: .5 })).translateY(.6));
  hub.add(new THREE.Mesh(new THREE.CylinderGeometry(4.4, 5.2, 2.4, 6), new THREE.MeshStandardMaterial({ color: 0x10202f, emissive: 0x4cb4ff, emissiveIntensity: .45, roughness: .15, metalness: .4 })).translateY(2.2));
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 1.2, 9, 32, 1, true), new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, on: { value: 1 } }, vertexShader: 'varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 q;uniform float t,on;void main(){float a=(1.-q.y)*.35+.12*smoothstep(.9,1.,sin(q.y*40.-t*4.));gl_FragColor=vec4(.3,.7,1.,a*on);}' })); beam.position.y = 7.4; hub.add(beam);
  const sphU = { t: { value: 0 }, on: { value: 1 }, load: { value: 0 } };
  const orb = new THREE.Mesh(new THREE.SphereGeometry(5.2, 96, 64), new THREE.ShaderMaterial({ transparent: true, uniforms: sphU,
    vertexShader: 'varying vec3 n,v,o;void main(){o=normalize(position);n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}',
    fragmentShader: `varying vec3 n,v,o;uniform float t,on,load;${NOISE}
    void main(){float f=pow(clamp(1.-dot(n,v),0.,1.),2.2);float c1=fbm(o.xy*4.+o.z*3.+t*.05),c2=fbm(o.yz*9.-t*.04);
    float crack=smoothstep(.035,.0,abs(c1-.47))+.6*smoothstep(.02,.0,abs(c2-.5));float lat=abs(fract(asin(o.y)/3.14159*12.)-.5),lon=abs(fract(atan(o.z,o.x)/6.28318*24.+t*.006)-.5);float grid=smoothstep(.47,.5,max(lat,lon));
    vec3 deep=mix(vec3(.02,.09,.2),vec3(.08,.32,.56),c1);vec3 hot=mix(vec3(.45,.82,1.),vec3(1.,.68,.25),load);vec3 c=deep+hot*(crack*.55+grid*.28)+hot*f*1.5;
    float l=max(dot(n,normalize(vec3(.4,.7,.6))),0.);c+=vec3(.9,.97,1.)*pow(l,40.)*.9;gl_FragColor=vec4(c*mix(.18,1.,on),mix(.35,.94,on));}` })); orb.position.y = HY; hub.add(orb);
  const halo = new THREE.Mesh(new THREE.SphereGeometry(6.6, 48, 32), new THREE.ShaderMaterial({ transparent: true, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: sphU, vertexShader: 'varying vec3 n,v;void main(){n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);v=normalize(-m.xyz);gl_Position=projectionMatrix*m;}', fragmentShader: 'varying vec3 n,v;uniform float on,load;void main(){float a=pow(clamp(dot(-n,v),0.,1.),2.6);gl_FragColor=vec4(mix(vec3(.3,.7,1.),vec3(1.,.6,.2),load),a*.75*on);}' })); halo.position.y = HY; hub.add(halo);
  const rings = [0, 1, 2].map((k) => { const m = new THREE.Mesh(new THREE.TorusGeometry(7.4 + k * 1.1, .05, 8, 120), new THREE.MeshBasicMaterial({ color: [0x8fd2ff, 0x5fd39a, 0xf5a524][k], transparent: true, opacity: .75 })); m.position.y = HY; m.rotation.set(1.2 + k * .35, k * .8, 0); hub.add(m); return m; });
  const orbN = 60, orbG = new THREE.BufferGeometry(); orbG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(orbN * 3), 3)); orbG.setAttribute('color', new THREE.BufferAttribute(new Float32Array(orbN * 3), 3)); const orbP = new THREE.Points(orbG, new THREE.PointsMaterial({ map: dot, size: 1.9, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); orbP.frustumCulled = false; hub.add(orbP);
  const hubLight = new THREE.PointLight(0x4cb4ff, 260, 130, 1.8); hubLight.position.y = HY; hub.add(hubLight);
  const hit = new THREE.Mesh(new THREE.SphereGeometry(8, 12, 8), new THREE.MeshBasicMaterial({ visible: false })); hit.position.y = HY; hub.add(hit);

  // ---------- aparte dispatch per handler (vandaag)
  const desks = {}; for (const h of ['SP', 'AP']) { const g = new THREE.Group(), col = h === 'SP' ? C.sp : C.ap; const b = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 5), new THREE.MeshStandardMaterial({ color: 0x33414f, emissive: col, emissiveIntensity: .25, roughness: .4 })); b.position.y = 1.1; b.castShadow = true; const o = new THREE.Mesh(new THREE.SphereGeometry(1.5, 32, 20), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: .9 })); o.position.y = 5.2; const m = new THREE.Mesh(new THREE.CylinderGeometry(.1, .1, 3, 8), new THREE.MeshStandardMaterial({ color: 0x9aa9b8 })); m.position.y = 3.2; g.add(b, o, m); g.position.copy(W3([DESKS[h][0] - 65, DESKS[h][1]])); scene.add(g); desks[h] = { g, o, b }; }
  const platRing = new THREE.Mesh(new THREE.RingGeometry(9.8, 10.3, 72).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.ice, transparent: true, opacity: .8 })); platRing.position.y = .07; scene.add(platRing);

  // ---------- toestellen en trucks (instanced)
  const MAXF = 420, ob = new THREE.Object3D(), col = new THREE.Color(), planes = {};
  for (const k of ['R', 'N', 'W']) {
    const g = planeGeo(k), ice = new THREE.InstancedBufferAttribute(new Float32Array(MAXF * 2), 2); g.body.setAttribute('aIce', ice);
    const hl = DIM[k].L * S * PS / 2, m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .38, metalness: .15 });
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aIce;varying vec2 vI;varying vec3 vL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvI=aIce;vL=position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vI;varying vec3 vL;${NOISE}`).replace('#include <color_fragment>', `#include <color_fragment>\nfloat xx=.5-vL.x/${(hl * 2).toFixed(3)};float fz=vI.x*step(vI.y,xx+.02)*(.45+.75*fbm(vL.xz*5.));float edge=vI.x*step(.001,vI.y)*step(vI.y,.995)*smoothstep(.06,.0,abs(xx-vI.y));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.72,.98),clamp(fz,0.,.92));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.,.55,.12),edge*.8);`).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vec3(.05,.16,.3)*clamp(fz,0.,1.)+vec3(.9,.4,.05)*edge*.5;'); };
    const body = new THREE.InstancedMesh(g.body, m, MAXF), fin = new THREE.InstancedMesh(g.fin, new THREE.MeshStandardMaterial({ roughness: .4, emissive: 0xffffff, emissiveIntensity: .05 }), MAXF);
    for (const q of [body, fin]) { q.frustumCulled = false; q.castShadow = !low; q.count = 0; scene.add(q); } fin.setColorAt(0, col); planes[k] = { body, fin, ice, ids: [] };
  }
  const tg = truckGeo(), MAXT = 40, mk = (g, o) => { const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ roughness: .5, ...o }), MAXT); m.frustumCulled = false; m.castShadow = !low; m.count = 0; scene.add(m); return m; };
  const tr = { base: mk(tg.base, { vertexColors: true }), cab: mk(tg.cab, { emissive: 0xffffff, emissiveIntensity: .06 }), bo: mk(tg.boomO, { vertexColors: true }), bc: mk(tg.boomC, { vertexColors: true }) }; tr.cab.setColorAt(0, col);

  // ---------- dynamische punten: lampen, spray, datalijnen, sneeuw
  const dyn = (n, size, blend = THREE.AdditiveBlending, map = dot) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4), 4)); const o = new THREE.Points(g, new THREE.PointsMaterial({ map, size, vertexColors: true, transparent: true, depthWrite: false, blending: blend })); o.frustumCulled = false; scene.add(o); const p = g.attributes.position.array, c = g.attributes.color.array; let i = 0; return { o, begin() { i = 0; }, put(x, y, z, r, gg, b, a) { if (i >= n) return; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; c[i * 4] = r; c[i * 4 + 1] = gg; c[i * 4 + 2] = b; c[i * 4 + 3] = a; i++; }, end() { g.setDrawRange(0, i); g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true; } }; };
  const nav = dyn(1800, 1.25), spray = dyn(low ? 1400 : 4200, .95, THREE.NormalBlending), arcs = dyn(low ? 2600 : 6500, 1.15);
  const nS = low ? 1500 : 5000, sg = new THREE.BufferGeometry(), sp0 = new Float32Array(nS * 3); for (let i = 0; i < nS * 3; i++) sp0[i] = prand(i * 1.37); sg.setAttribute('position', new THREE.BufferAttribute(sp0, 3));
  const snU = { t: { value: 0 }, c: { value: new THREE.Vector3() }, a: { value: 0 }, px: { value: 1 } };
  const snow = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: snU, vertexShader: 'uniform float t,px;uniform vec3 c;varying float f;void main(){vec3 b=vec3(170.,80.,170.);vec3 p=position*b;p.x+=t*5.+sin(t*.7+position.y*40.)*2.;p.y-=t*(7.+4.*position.x);p.z+=t*2.;p=mod(p-c+b*.5,b)-b*.5+c;vec4 m=viewMatrix*vec4(p,1.);f=smoothstep(95.,30.,-m.z)*smoothstep(1.,6.,-m.z);gl_PointSize=min(px*42./max(-m.z,1.),px*4.);gl_Position=projectionMatrix*m;}', fragmentShader: 'uniform float a;varying float f;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.88,.94,1.,smoothstep(.5,.1,d)*f*a);}' })); snow.frustumCulled = false; scene.add(snow);

  // ---------- nabewerking
  let comp = null, bloom; if (!low) { comp = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); comp.addPass(new RenderPass(scene, cam)); bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .42, .5, .82); comp.addPass(bloom); comp.addPass(new OutputPass()); }
  let vw = 1, vh = 1; const resize = (w, h) => { vw = w; vh = h; const pr = Math.min(window.devicePixelRatio || 1, low ? 1.5 : 1.75); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); if (comp) { comp.setPixelRatio(pr); comp.setSize(w, h); } cam.aspect = w / h; cam.updateProjectionMatrix(); snU.px.value = pr; };

  // ================= toestand op tijdstip t =================
  let run = null, P = null, layers = { data: true, snow: true }, sel = null; const poses = { f: [], t: [] };
  const at = (pts, len, s) => { s = clamp(s, 0, len); for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s <= d || i === pts.length - 1) { const k = d ? s / d : 0; return [mix(pts[i - 1][0], pts[i][0], k), mix(pts[i - 1][1], pts[i][1], k)]; } s -= d; } return pts[0]; };
  const plen = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; };
  const turn = (a, b, k) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
  const onPath = (pts, len, s, e = 26) => { const a = at(pts, len, s - e), b = at(pts, len, s + e); const c = at(pts, len, s); const near = Math.min(s, len - s) < e; return { p: near ? c : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], h: Math.atan2(b[1] - a[1], b[0] - a[0]) }; };
  const segAt = (o, t) => { const s = o.segs; let i = o._i || 0; if (i >= s.length || s[i].t0 > t) i = 0; while (i < s.length - 1 && t >= s[i].t1) i++; o._i = i; return s[i]; };
  const backPath = () => { const c = CONFIGS[P.runway], far = P.runway === '07L' ? [1560, 480] : P.runway === '07R' ? [-860, 480] : [-1640, 480]; return route(c.hold, far); };

  function flightPose(f, t, rank) {
    const s = segAt(f, t); if (!s || t < s.t0 - .01) return null; const c = CONFIGS[P.runway];
    if (s.kind === 'gate' || (s.kind === 'ontijzen' && !s.platform) || s.kind === 'geannuleerd') { if (t > s.t1 + .01) return null; const st = STANDS[s.stand]; return { p: st.pos, h: Math.atan2(st.nose[1], st.nose[0]), y: 0, s }; }
    if (s.kind === 'ontijzen' || s.kind === 'wacht platform') { const pl = PLATFORMS[run.platId], h = Math.atan2(pl.at[1] - pl.lane[1], pl.at[0] - pl.lane[0]); const q = s.kind === 'ontijzen' ? [s.bay * 78, 0] : [0, 85 + 62 * (rank.plat.indexOf(f.i))]; return { p: [pl.at[0] + Math.sin(h) * q[0] - Math.cos(h) * q[1], pl.at[1] - Math.cos(h) * q[0] - Math.sin(h) * q[1]], h, y: 0, s }; }
    if (s.kind === 'taxi') {
      const len = s._l ??= plen(s.pts);
      if (s.push) { const st = f.stand, h0 = Math.atan2(st.nose[1], st.nose[0]), l0 = Math.hypot(s.pts[1][0] - s.pts[0][0], s.pts[1][1] - s.pts[0][1]), k = (t - s.t0) / s.push; if (k < 1) { const e = smooth(clamp(k * 1.25)), nx = s.pts[2] ? Math.atan2(s.pts[2][1] - s.pts[1][1], s.pts[2][0] - s.pts[1][0]) : h0; return { p: at(s.pts, len, l0 * e), h: turn(h0, nx, smooth(clamp((k - .5) * 2))), y: 0, s }; }
        const r = l0 + (len - l0) * clamp((t - s.t0 - s.push) / (s.t1 - s.t0 - s.push)), q = onPath(s.pts, len, r); if (r - l0 < 40) { const nx = Math.atan2(s.pts[2][1] - s.pts[1][1], s.pts[2][0] - s.pts[1][0]); return { p: at(s.pts, len, r), h: nx, y: 0, s }; } return { ...q, y: 0, s }; }
      return { ...onPath(s.pts, len, len * clamp((t - s.t0) / (s.t1 - s.t0))), y: 0, s };
    }
    if (s.kind === 'wacht baan') { const b = rank.back, q = Math.max(0, rank.hold.indexOf(f.i)) * 88, a = at(b.pts, b.len, q), n = at(b.pts, b.len, Math.max(0, q - 20)); const h = q > 0 ? Math.atan2(n[1] - a[1], n[0] - a[0]) : Math.atan2(c.start[1] - c.hold[1], c.start[0] - c.hold[0]); return { p: a, h, y: 0, s }; }
    if (s.kind === 'start') { const k = t - s.t0; if (k > 3.4) return null; const h = Math.atan2(c.dir[1], c.dir[0]); if (k < .5) { const e = k / .5; return { p: [mix(c.hold[0], c.start[0], e), mix(c.hold[1], c.start[1], e)], h: turn(Math.atan2(c.start[1] - c.hold[1], c.start[0] - c.hold[0]), h, smooth(clamp(e * 2 - 1))), y: 0, s }; }
      const q = k - .5, d = 1500 * q * q * .9, a = Math.max(0, d - 1500), y = a * .017 + a * a * .0000045; return { p: [c.start[0] + c.dir[0] * d, c.start[1] + c.dir[1] * d], h, y, pitch: clamp((d - 1350) / 500) * .2, s }; }
    return null;
  }
  function truckPose(x, i, t) {
    const s = segAt(x, t); if (!s) return null; const lane = 9;
    const park = (pos) => { if (x.station) { const pl = PLATFORMS[run.platId], k = run.trucks.filter((q) => q.station).indexOf(x), sd = k % 2 ? 1 : -1; return { p: [pl.at[0] + sd * (58 + (k >> 1) * 16), pl.at[1] + 30 - (k >> 1) * 10], h: Math.PI / 2 }; }
      const d = DEPOT[x.h]; if (pos[0] === d[0] && pos[1] === d[1]) { const n = run.trucks.filter((q) => q.h === x.h).indexOf(x); return { p: [d[0] + 34 + (n % 5) * 17, d[1] + 20 - (n / 5 | 0) * 32], h: Math.PI / 2 }; }
      const st = STANDS.find((q) => q.pos[0] === pos[0] && q.pos[1] === pos[1]) || STANDS[0], sd = i % 2 ? 1 : -1; return { p: [st.pos[0] - st.nose[0] * 26 + st.nose[1] * 34 * sd, st.pos[1] - st.nose[1] * 26 + st.nose[0] * 34 * sd], h: Math.atan2(st.nose[1], st.nose[0]) }; };
    if (s.kind === 'uit') { const q = park(s.at); return { ...q, s, off: true }; }
    if (s.kind === 'stil') return { ...park(s.at), s };
    if (s.kind === 'rijden') { if (t < s.t0) return { ...park(s.pts[0]), s }; const len = s._l ??= plen(s.pts), r = len * clamp((t - s.t0) / (s.t1 - s.t0)), q = onPath(s.pts, len, r, 14), a = park(s.pts[0]), b = park(s.pts[s.pts.length - 1]); let p = [q.p[0] + Math.sin(q.h) * lane, q.p[1] - Math.cos(q.h) * lane], h = q.h; const e = 75, k0 = smooth(clamp(r / e)), k1 = smooth(clamp((len - r) / e)); if (k0 < 1) { p = [mix(a.p[0], p[0], k0), mix(a.p[1], p[1], k0)]; h = turn(a.h, h, k0); } if (k1 < 1) { p = [mix(b.p[0], p[0], k1), mix(b.p[1], p[1], k1)]; h = turn(b.h, h, k1); } return { p, h, s }; }
    if (s.kind === 'spuiten') { const f = poses.f[s.f]; if (!f) return { ...park(s.at), s }; const F = run.flights[s.f], d = DIM[F.type], n = s.n ??= run.trucks.filter((q) => q.segs.some((z) => z.f === s.f && z.t0 === s.t0)).indexOf(x), two = F.type === 'W', k = clamp((t - s.t0) / (s.t1 - s.t0)); const a0 = two ? (n ? -.35 : .35) : .45, a1 = two ? (n ? -2.85 : 2.85) : 5.83, a = mix(a0, a1, k), ra = d.L * PS * .62, rb = d.span * PS * .62, q = [Math.cos(a) * ra, Math.sin(a) * rb], ch = Math.cos(f.h), sh = Math.sin(f.h); return { p: [f.p[0] + q[0] * ch - q[1] * sh, f.p[1] + q[0] * sh + q[1] * ch], h: f.h + a + Math.PI + (a1 > 0 ? -.0 : .0), s, spray: f, k, size: d }; }
    return null;
  }

  const v3 = new THREE.Vector3();
  function arc(a, b, t0, k, c, dense, base) { // komeet langs een boog
    const h = Math.min(26, 5 + a.distanceTo(b) * .16); for (let i = 0; i < dense; i++) { const q = i / (dense - 1), y = mix(a.y, b.y, q) + Math.sin(q * Math.PI) * h, d = k - q, g = d >= 0 && d < .3 ? (1 - d / .3) : 0, al = base + g * .95; if (al > .01) arcs.put(mix(a.x, b.x, q), y, mix(a.z, b.z, q), c.r, c.g, c.b, al); }
  }
  const CC = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, new THREE.Color(v)]));
  const stats = { waiting: 0 };

  function update(t, wall) {
    if (!run) return; const icy = run.mode === 'ice', hh = t / 60;
    // licht volgens de klok (zonsopgang rond 08:40 eind december)
    const day = smooth(clamp((hh - 7.6) / 2.2)) * .85, glow = Math.exp(-Math.pow((hh - 8.6) / .75, 2)); skyU.day.value = day; skyU.glow.value = glow; stars.material.opacity = clamp(1 - day * 2.2); stars.visible = stars.material.opacity > .01;
    hemi.intensity = mix(.5, 1.5, day); moon.intensity = mix(.62, .15, day); sun.intensity = mix(0, 2.1, clamp(day * 1.2)); const el = clamp((hh - 8.5) / 4); sun.position.set(230, 26 + el * 95, 190 - el * 10); sun.color.setHSL(.075 + el * .03, .85 - el * .3, .66 + el * .12); scene.fog.color.setRGB(mix(.02, .33, day), mix(.045, .42, day), mix(.09, .52, day)); lp.forEach((o, i) => { o.material.opacity = (i === 3 ? .85 : 1) * mix(1, .35, day); }); pool.opacity = mix(1, .12, day); for (const k in planes) planes[k].body.material.emissive.setRGB(.10 * (1 - day), .085 * (1 - day), .065 * (1 - day));
    const rank = { hold: [], plat: [], back: backPath() };
    for (const f of run.flights) { const s = segAt(f, t); if (s && t >= s.t0 && t < s.t1) { if (s.kind === 'wacht baan') rank.hold.push([s.t0, f.i]); else if (s.kind === 'wacht platform') rank.plat.push([s.t0, f.i]); } }
    rank.hold = rank.hold.sort((a, b) => a[0] - b[0]).map((x) => x[1]); rank.plat = rank.plat.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
    for (const k in planes) planes[k].ids.length = 0; nav.begin(); spray.begin(); arcs.begin(); let waiting = 0; const blink = (wall * 1.1) % 1 < .12;
    for (const f of run.flights) {
      const q = flightPose(f, t, rank); poses.f[f.i] = q; if (!q) continue; const g = planes[f.type], i = g.ids.length; if (i >= MAXF) continue; g.ids.push(f.i);
      ob.position.set(X(q.p[0]), q.y, Z(q.p[1])); ob.rotation.set(0, q.h, 0, 'YXZ'); ob.rotation.z = q.pitch || 0; ob.scale.setScalar(sel && sel.kind === 'f' && sel.i === f.i ? 1.12 : 1); ob.updateMatrix(); g.body.setMatrixAt(i, ob.matrix); g.fin.setMatrixAt(i, ob.matrix); g.fin.setColorAt(i, f.handler === 'SP' ? CC.sp : CC.ap);
      const seg = q.s, sprayed = f.sprayStart !== undefined; let ic = f.need ? 1 : 0, wipe = 0; if (f.need && seg.kind === 'ontijzen') wipe = clamp((t - seg.t0) / (seg.t1 - seg.t0)); else if (f.need) { const last = f.segs.filter((z) => z.kind === 'ontijzen' && z.t1 <= t).pop(); if (last && !(f.redo && (seg.kind === 'gate' || seg.kind === 'taxi') && f.segs.some((z) => z.kind === 'wacht baan' && z.t1 <= t && z.t1 >= last.t1) && seg.t0 >= last.t1 + 1)) ic = 0; }
      g.ice.setXY(i, ic, wipe); if (ic && f.reqAt <= t && seg.kind !== 'ontijzen') waiting++;
      const d = DIM[f.type], hs = d.span / 2 * PS, hl = d.L / 2 * PS, ch = Math.cos(q.h), sh = Math.sin(q.h), yy = q.y + d.r * S * PS * 1.9; const nl = (x, z, r, gg, b, a) => nav.put(X(q.p[0] + x * ch - z * sh), yy, Z(q.p[1] + x * sh + z * ch), r, gg, b, a);
      nl(-hl * .2, hs, 1, .15, .12, .9); nl(-hl * .2, -hs, .1, 1, .35, .9); if (blink || seg.kind === 'start') nl(-hl * .95, 0, 1, 1, 1, 1); if (seg.kind === 'start' || seg.kind === 'taxi') nl(hl * 1.02, 0, 1, .95, .8, 1);
      if (seg.kind === 'geannuleerd') for (let z = 0; z < 6; z++) nl(Math.cos(z) * 20, Math.sin(z) * 20, 1, .25, .2, .5 + .5 * Math.sin(wall * 6));
    }
    for (const k in planes) { const g = planes[k]; for (const m of [g.body, g.fin]) { m.count = g.ids.length; m.instanceMatrix.needsUpdate = true; } if (g.fin.instanceColor) g.fin.instanceColor.needsUpdate = true; g.ice.needsUpdate = true; }
    // trucks
    let no = 0, nc = 0; run.trucks.forEach((x, i) => {
      const q = truckPose(x, i, t); poses.t[i] = q; if (!q) return; ob.position.set(X(q.p[0]), .03, Z(q.p[1])); ob.rotation.set(0, q.h, 0); ob.scale.setScalar(sel && sel.kind === 't' && sel.i === i ? 1.35 : 1); ob.updateMatrix(); tr.base.setMatrixAt(i, ob.matrix); tr.cab.setMatrixAt(i, ob.matrix); tr.cab.setColorAt(i, q.off ? col.set(0x59636e) : x.h === 'SP' ? CC.sp : CC.ap);
      const on = q.s.kind === 'spuiten' && q.spray, u = .24; ob.position.set(X(q.p[0]) - Math.cos(q.h) * u * 2.6, u * 3.2, Z(q.p[1]) + Math.sin(q.h) * u * 2.6); ob.rotation.set(0, q.h, on ? .52 + .1 * Math.sin(wall * .9 + i) : .03, 'YXZ'); ob.updateMatrix(); (x.closed ? tr.bc : tr.bo).setMatrixAt(x.closed ? nc++ : no++, ob.matrix);
      const fl = .35 + .65 * Math.max(0, Math.sin(wall * 9 + i * 2)); if (!q.off) nav.put(X(q.p[0]), 1.0, Z(q.p[1]), 1, .6, .1, q.s.kind === 'stil' ? .25 : fl);
      if (on) { const L = u * 6.8, a = .52, bx = X(q.p[0]) + Math.cos(q.h) * (L * Math.cos(a) - u * 2.6), by = u * 3.2 + L * Math.sin(a), bz = Z(q.p[1]) - Math.sin(q.h) * (L * Math.cos(a) - u * 2.6), tx = X(q.spray.p[0]), tz = Z(q.spray.p[1]), ty = q.size.r * S * PS * 2.2, n = low ? 60 : 150, near = .42; const ex = mix(bx, tx, near + .3), ez = mix(bz, tz, near + .3);
        for (let z = 0; z < n; z++) { const r1 = prand(z + i * 50), r2 = prand(z * 2.1 + i), k = (r1 + wall * 1.5) % 1, sx = (r2 - .5) * 1.7 * k, sz = (prand(z * 3.3) - .5) * 1.7 * k; spray.put(mix(bx, ex, k) + sx, mix(by, ty, k) + Math.sin(k * 3.14) * .35 - Math.max(0, k - .75) * 2.6 + (prand(z * 4.7) - .5) * .5 * k, mix(bz, ez, k) + sz, 1, mix(.62, .82, k), mix(.25, .6, k), .5 * (1 - k * .75)); } }
    });
    tr.base.count = tr.cab.count = run.trucks.length; tr.bo.count = no; tr.bc.count = nc; for (const m of Object.values(tr)) m.instanceMatrix.needsUpdate = true; if (tr.cab.instanceColor) tr.cab.instanceColor.needsUpdate = true;
    // aanvragen en opdrachten: naar één coördinator, of naar twee losse desks
    const hubP = v3.copy(hub.position).setY(HY).clone(), deskP = (h) => desks[h].g.position.clone().setY(5.2); let act = 0;
    if (layers.data) { const WIN = 2.6; for (const e of run.events) { if (e.t > t) break; if (e.t < t - WIN || e.f === undefined) continue; const f = run.flights[e.f], q = poses.f[e.f], src = icy ? hubP : deskP(f.handler), k = (t - e.t) / WIN * 1.3; if (!q) continue; const pl = W3(q.p, 1.4 + q.y);
        if (e.kind === 'aanvraag' || e.kind === 'opnieuw') { arc(pl, src, e.t, k, e.kind === 'opnieuw' ? CC.red : CC.ice, 70, .1); act++; } else if (e.kind === 'toewijzing') { const i = run.trucks.findIndex((x) => x.id === e.truck), r = poses.t[i]; if (r) { arc(src, W3(r.p, 1), e.t, k, icy ? CC.green : f.handler === 'SP' ? CC.sp : CC.ap, 70, .1); act++; } } }
      run.trucks.forEach((x, i) => { const r = poses.t[i]; if (!r || r.off || r.s.kind === 'stil') return; const src = icy ? hubP : deskP(x.h); arc(src, W3(r.p, .9), 0, (wall * .35 + i * .13) % 1.3, icy ? CC.ice : x.h === 'SP' ? CC.sp : CC.ap, 42, .055); }); }
    nav.end(); spray.end(); arcs.end(); stats.waiting = waiting;
    // coördinator
    const on = icy ? 1 : .0; sphU.on.value += (on - sphU.on.value) * .08; beam.material.uniforms.on.value = sphU.on.value; sphU.t.value = beam.material.uniforms.t.value = wall; sphU.load.value += (clamp((waiting - 6) / 22) - sphU.load.value) * .05; hubLight.intensity = 260 * sphU.on.value; hubLight.color.copy(CC.ice).lerp(CC.amber, sphU.load.value); orb.rotation.y = wall * .12; rings.forEach((r, k) => { r.rotation.z = wall * (.25 + k * .13) * (k % 2 ? -1 : 1); r.material.opacity = .75 * sphU.on.value + .04; });
    { const p = orbG.attributes.position.array, c = orbG.attributes.color.array, n = icy ? Math.min(orbN, waiting) : 0; for (let i = 0; i < n; i++) { const a = wall * .7 + i / Math.max(1, n) * 6.283, r = 7.6 + (i % 3) * .9; p.set([Math.cos(a) * r, HY + Math.sin(a * 2 + i) * 1.6, Math.sin(a) * r], i * 3); const q = i > 12 ? CC.amber : CC.ice; c.set([q.r, q.g, q.b], i * 3); } orbG.setDrawRange(0, n); orbG.attributes.position.needsUpdate = orbG.attributes.color.needsUpdate = true; }
    for (const h in desks) { desks[h].o.material.opacity = icy ? .16 : .75 + .25 * Math.sin(wall * 5 + (h === 'AP' ? 2 : 0)); desks[h].b.material.emissiveIntensity = icy ? .04 : .35; }
    platRing.visible = !!run.platId; if (run.platId) { const p = PLATFORMS[run.platId].at; platRing.position.x = X(p[0]); platRing.position.z = Z(p[1]); platRing.material.opacity = .45 + .35 * Math.sin(wall * 2); }
    snU.t.value = wall; snU.a.value = layers.snow ? [0, .35, .65, 1][P.iceCon] : 0; snow.visible = snU.a.value > 0; snU.c.value.copy(cam.position); gU.snow.value += ((layers.snow ? [.22, .55, .8, 1] : [.1, .1, .1, .1])[P.iceCon] - gU.snow.value) * .06;
  }

  // ---------- camera
  let fly = null, follow = null; const views = () => { const pl = PLATFORMS[(run && run.platId) || CONFIGS[P.runway].platform].at, r = CONFIGS[P.runway], m = vw / vh < .9 ? 1.75 : 1; const V = (tu, tv, y, dx, dy, dz) => ({ t: new THREE.Vector3(X(tu), y, Z(tv)), p: new THREE.Vector3(X(tu) + dx * m, y + dy * m, Z(tv) + dz * m) });
    return { overzicht: m > 1 ? V(150, -160, 0, 22, 62, 118) : V(10, -20, 0, 34, 100, 190), icehouse: V(ICEHOUSE[0] - 60, ICEHOUSE[1] + 10, 10, 34, 17, 42), pier: V(-190, -260, 2, 34, 24, 40), platform: V(pl[0], pl[1], 1, 17, 12, 22), baan: V(r.start[0] + r.dir[0] * 260, r.start[1] + r.dir[1] * 260, 1, -r.dir[0] * 36 + 14, 13, r.dir[1] * 36 + 18) }; };
  const goto = (name, instant) => { const v = views()[name]; if (!v) return; follow = null; if (instant) { cam.position.copy(v.p); ctl.target.copy(v.t); ctl.update(); fly = null; } else fly = { a: cam.position.clone(), b: v.p, c: ctl.target.clone(), d: v.t, s: performance.now() }; };
  canvas.addEventListener('pointerdown', () => { fly = null; });
  function render(t, wall) {
    update(t, wall);
    if (fly) { const k = smooth(clamp((performance.now() - fly.s) / 1500)); cam.position.lerpVectors(fly.a, fly.b, k); ctl.target.lerpVectors(fly.c, fly.d, k); if (k >= 1) fly = null; }
    if (follow) { const q = follow.kind === 'f' ? poses.f[follow.i] : poses.t[follow.i]; if (q) { const p = W3(q.p, (q.y || 0) + 1), d = p.clone().sub(ctl.target).multiplyScalar(.12); ctl.target.add(d); cam.position.add(d); } }
    ctl.update(); if (cam.position.y < 1.2) cam.position.y = 1.2; comp ? comp.render() : renderer.render(scene, cam);
  }
  const project = (p, y) => { v3.set(X(p[0]), y, Z(p[1])).project(cam); return v3.z > 1 ? null : [(v3.x + 1) / 2 * vw, (1 - v3.y) / 2 * vh, cam.position.distanceTo(new THREE.Vector3(X(p[0]), y, Z(p[1])))]; };
  const pick = (mx, my) => { let best = null, bd = 34; run.trucks.forEach((x, i) => { const q = poses.t[i]; if (!q) return; const s = project(q.p, .8); if (!s) return; const d = Math.hypot(s[0] - mx, s[1] - my) * 1.15; if (d < bd) { bd = d; best = { kind: 't', i }; } }); run.flights.forEach((f) => { const q = poses.f[f.i]; if (!q) return; const s = project(q.p, q.y + .6); if (!s) return; const d = Math.hypot(s[0] - mx, s[1] - my); if (d < bd) { bd = d; best = { kind: 'f', i: f.i }; } });
    const h = project(ICEHOUSE, HY); if (h) { const edge = 5200 / h[2] * (vh / 900) * 1.05; if (Math.hypot(h[0] - mx, h[1] - my) < Math.max(20, Math.min(220, edge))) best = { kind: 'h' }; } return best; };
  const labels = [
    { id: 'ICE HOUSE', p: ICEHOUSE, y: HY + 8.6, c: 'hub' }, { id: 'Pier A', p: [-60, 190], y: 3 }, { id: 'Pier B', p: [-560, 0], y: 3 }, { id: 'Terminal', p: [-310, -760], y: 7 }, { id: 'Toren skeyes', p: [680, -560], y: 12 },
    { id: 'Dispatch Swissport', p: [DESKS.SP[0] - 65, DESKS.SP[1]], y: 7.5, c: 'sp', nu: 1 }, { id: 'Dispatch AviaPartner', p: [DESKS.AP[0] - 65, DESKS.AP[1]], y: 7.5, c: 'ap', nu: 1 },
    ...Object.entries(PLATFORMS).map(([k, v]) => ({ id: 'Platform ' + v.name, p: v.at, y: 3, plat: k })), ...Object.entries(CONFIGS).map(([k, v]) => ({ id: 'Baan ' + k, p: v.start, y: 2, rw: k })),
  ];
  return { render, resize, goto, pick, project, labels, poses, stats, cam, ctl, setRun: (r, p) => { r.flights.forEach((f) => { f.reqAt = f.reqT ?? 1e9; }); run = r; P = p; }, setSel: (s, fol) => { sel = s; follow = fol ? s : null; if (fol && s) { const q = s.kind === 'f' ? poses.f[s.i] : poses.t[s.i]; if (q) { const p = W3(q.p, 1); fly = { a: cam.position.clone(), b: p.clone().add(new THREE.Vector3(13, 9, 15)), c: ctl.target.clone(), d: p, s: performance.now() }; } } }, layers, icecon: ICECON };
}
