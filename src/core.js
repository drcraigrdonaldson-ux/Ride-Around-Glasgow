// Shared state: map data, terrain, surface lookups, and the shader pieces every material uses.
import * as THREE from 'three';
import city from '../data/city.json';
import mapA from '../data/map_a.png';
import mapB from '../data/map_b.png';
import minimap from '../data/minimap.png';
export { THREE, city, minimap };

export const [X0, Z0, X1, Z1] = city.b;
export const GRID = 0.2168;                       // the city-centre street grid sits ~12.4 degrees off north
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const pick = (a, r) => a[Math.floor(r() * a.length)];

export const Q = {                                // quality, chosen at start and adjusted while running
  mobile: matchMedia('(pointer:coarse)').matches,
  shot: new URLSearchParams(location.search).has('shot'), detail: 1, level: 'medium',
};

// ---- terrain: measured ground levels (Scottish Government LiDAR), 2 m grid
import TI from '../data/terrain.json';
import terrainPng from '../data/terrain.png';
let TH; export const BASE = 9;                    // metres above sea level treated as zero
export const DROPS = [], LIFT = .11;               // dropped-kerb points, normal kerb height
export function ground(x, z, top) {              // the surface you stand on: road, or raised pavement
  const y = base(x, z), d = top ? 1 : dist(x, z, 0); if (d <= 0) return y;
  let k = Math.min(1, d / .06); for (const p of DROPS) { const a = p[0] - x, b = p[1] - z; if (a * a + b * b < 16) { const q = Math.hypot(a, b); k *= clamp((q - 1.5) / 1.6) * .92 + .08; } } return y + LIFT * k;
}
export function base(x, z) {
  const u = clamp((x - TI.x) / TI.step, 0, TI.w - 1.001), v = clamp((z - TI.z) / TI.step, 0, TI.h - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * TI.w + i;
  return lerp(lerp(TH[k], TH[k + 1], a), lerp(TH[k + TI.w], TH[k + TI.w + 1], a), b);
}
export function groundNormal(x, z, out) {
  const e = 2.5; return out.set(base(x - e, z) - base(x + e, z), 2 * e, base(x, z - e) - base(x, z + e)).normalize();
}

// ---- surface maps (signed distances in metres; negative = inside)
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
let A;
export const sdf = { road: 0, building: 1, ped: 2 };
export function dist(x, z, ch) {
  const u = clamp((x - X0) * 2 - .5, 0, city.w - 1.01), v = clamp((z - Z0) * 2 - .5, 0, city.h - 1.01), i = u | 0, j = v | 0, a = u - i, b = v - j;
  const g = (p, q) => A[(q * city.w + p) * 4 + ch];
  return (lerp(lerp(g(i, j), g(i + 1, j), a), lerp(g(i, j + 1), g(i + 1, j + 1), a), b) - 128) / 12;
}
export function blockArea(test, x0, z0, x1, z1) {   // stamp extra solid areas made by hand-built landmarks
  for (let z = z0; z < z1; z += .5) for (let x = x0; x < x1; x += .5) {
    const d = test(x, z); if (d > 8) continue;
    const i = Math.round((x - X0) * 2 - .5), j = Math.round((z - Z0) * 2 - .5); if (i < 0 || j < 0 || i >= city.w || j >= city.h) continue;
    const k = (j * city.w + i) * 4 + 1; A[k] = Math.min(A[k], clamp(128 + d * 12, 0, 255));
  }
}
const tex = (img) => { const t = new THREE.Texture(img); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; t.needsUpdate = true; return t; };

// ---- tiling noise: r,g = smooth fractal noise, b = fine grain, a = medium
function noiseTex() {
  const n = 256, d = new Uint8Array(n * n * 4), r = rng(7);
  const layer = (cells) => { const g = Float32Array.from({ length: cells * cells }, r); return (x, y) => { const u = x / n * cells, v = y / n * cells, i = u | 0, j = v | 0; let a = u - i, b = v - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const q = (p, s) => g[(s % cells) * cells + p % cells]; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); }; };
  const F = c0 => { const L = [c0, c0 * 2, c0 * 4, c0 * 8, c0 * 16].map(layer); return (x, y) => { let s = 0, a = .5; for (const l of L) { s += l(x, y) * a; a *= .5; } return s / .97; }; };
  const a = F(4), b = F(4), c = F(8);
  for (let y = 0, k = 0; y < n; y++) for (let x = 0; x < n; x++) { d[k++] = clamp((a(x, y) - .5) * 1.5 + .5) * 255; d[k++] = clamp((b(x, y) - .5) * 1.5 + .5) * 255; d[k++] = r() * 255; d[k++] = clamp((c(x, y) - .5) * 1.6 + .5) * 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export const U = {                                // uniforms shared by everything
  uTX: { value: null }, uTN: { value: null }, uP: { value: null }, uA: { value: null }, uB: { value: null }, uN: { value: null },
  uTime: { value: 0 }, uNight: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 0 },
  uRefl: { value: null }, uReflOn: { value: 0 }, uTM: { value: new THREE.Matrix4() }, uPl: { value: new THREE.Vector4(0, 1, 0, 0) },
  uBounds: { value: new THREE.Vector4(X0, Z0, X1 - X0, Z1 - Z0) },
};
export const skyImg = {};
export async function loadCore(progress = () => { }) {
  const LN = 9, S = Q.level === 'high' ? 1024 : 512, names = []; for (let i = 0; i < LN; i++) names.push('c' + i, 'n' + i); const skies = ['morning', 'day', 'dusk', 'rain']; let done = 0;
  const get = async n => { const i = await load('assets/' + n + '.jpg'); progress(++done / (names.length + skies.length)); return i; };
  const [a, b, imgs, sk] = await Promise.all([load(mapA), load(mapB), Promise.all(names.map(get)), Promise.all(skies.map(s => get('sky_' + s)))]);
  const cv = document.createElement('canvas'); cv.width = cv.height = S; const cg = cv.getContext('2d', { willReadFrequently: true });
  for (const [k, u] of [[0, 'uTX'], [1, 'uTN']]) { const d = new Uint8Array(S * S * 4 * LN); for (let i = 0; i < LN; i++) { cg.drawImage(imgs[i * 2 + k], 0, 0, S, S); d.set(cg.getImageData(0, 0, S, S).data, S * S * 4 * i); } const t = new THREE.DataArrayTexture(d, S, S, LN); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; U[u].value = t; }
  skies.forEach((s, i) => { const t = new THREE.Texture(sk[i]); t.colorSpace = THREE.NoColorSpace; t.wrapS = THREE.RepeatWrapping; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; skyImg[s] = t; });
  { const im = await load(terrainPng), q = document.createElement('canvas'); q.width = TI.w; q.height = TI.h; const x = q.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, TI.w, TI.h).data; TH = new Float32Array(TI.w * TI.h); for (let i = 0; i < TH.length; i++) TH[i] = (d[i * 4] * 256 + d[i * 4 + 1]) / 1000 + TI.lo - BASE;
    const h = new Uint16Array(TH.length); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(TH[i]); const t = new THREE.DataTexture(h, TI.w, TI.h, THREE.RedFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; U.uP.value = t; }
  const c = document.createElement('canvas'); c.width = city.w; c.height = city.h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(a, 0, 0);
  A = g.getImageData(0, 0, city.w, city.h).data;
  U.uA.value = tex(a); U.uB.value = tex(b); U.uN.value = noiseTex();
}

export const GLSL = /* glsl */`
uniform sampler2D uA,uB,uN; uniform float uTime,uNight,uWet,uRain,uSnow;
uniform highp sampler2DArray uTX,uTN; varying vec3 vW; vec2 gN=vec2(0.);float gTR=.8;
vec3 surf(vec2 p,float L){vec4 a=texture(uTX,vec3(p.x,-p.y,L));vec4 n=texture(uTN,vec3(p.x,-p.y,L));gN=n.gb*2.-1.;gN=vec2(n.b,n.g)*2.-1.;gTR=n.r;return a.rgb*a.rgb*2.5;}
vec2 mapUV(vec2 p){return (p-uBounds.xy)/uBounds.zw;}
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 lampLight(vec3 p){ // street lamps and shop windows, from the baked glow map
  vec3 b=texture2D(uB,mapUV(p.xz)).rgb; float y=max(0.,p.y-gy(p.xz));
  return uNight*(vec3(1.,.62,.3)*b.g*1.5*exp(-y*y/60.)+vec3(1.,.8,.55)*b.b*1.1*exp(-y*y/12.));}
`;
// ground height is also needed on the GPU for lamp falloff
export const GY = /* glsl */`uniform sampler2D uP; float gy(vec2 p){return texture2D(uP,(p-uBounds.xy)/uBounds.zw).r;}
`;

// Adds world position, lamp light, wetness and canyon shading to a standard material. extra.* inject more code.
export function cityMat(mat, extra = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, extra.uniforms || {});
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vW;\n${extra.vhead || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${extra.vbody || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 wp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp=instanceMatrix*wp;\n#endif\nvW=(modelMatrix*wp).xyz;}\n${extra.vend || ''}`);
    if (extra.vnormal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${extra.vnormal}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec4 uBounds;\n${GY}${GLSL}
vec3 bump(vec3 n,float h){vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}
${extra.head || ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\nfloat fAO=1.;vec3 fEm=vec3(0.);\n${extra.color || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.rough || (extra.dry ? '' : 'roughnessFactor=mix(roughnessFactor,roughnessFactor*.55,uWet);diffuseColor.rgb*=mix(1.,.72,uWet*step(.45,roughnessFactor));')}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${extra.metal || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra.normal || ''}\n${extra.snow === '0.' ? '' : `if(uSnow>.004){float sf=smoothstep(.45,.85,inverseTransformDirection(normal,viewMatrix).y)*(${extra.snow || '1.'});float sn=texture2D(uN,vW.xz*.11).r*.55+texture2D(uN,vW.xz*.83).g*.45;float sc=smoothstep(1.-uSnow*sf,1.25-uSnow*sf,sn+.42)*step(.02,sf);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.43,.455,.5)*(.82+.3*sn)*(.93+.14*texture2D(uN,vW.xz*3.1).b),sc);roughnessFactor=mix(roughnessFactor,.88,sc);metalnessFactor*=1.-sc;}`}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance+=fEm+diffuseColor.rgb*lampLight(vW)*${extra.lamp || '.55'};`)
      .replace('#include <aomap_fragment>', `{float yy=vW.y-gy(vW.xz);float can=mix(mix(.72,.5,uNight),1.,smoothstep(0.,20.,yy));float bd=(texture2D(uA,mapUV(vW.xz)).g*255.-128.)/12.;can=mix(can,1.,.6*smoothstep(3.,10.,bd));
 reflectedLight.indirectDiffuse*=can*fAO;reflectedLight.indirectSpecular*=mix(can,1.,.3)*fAO;}\n${extra.ao || ''}`)
      .replace('#include <opaque_fragment>', `${extra.out || ''}\n{uvec3 bt=floatBitsToUint(outgoingLight)&0x7f800000u;if(bt.x==0x7f800000u||bt.y==0x7f800000u||bt.z==0x7f800000u)outgoingLight=vec3(.05);outgoingLight=clamp(outgoingLight,0.,60.);}\n#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => extra.key || 'city' + (extra.dry ? 1 : 0);
  return mat;
}
