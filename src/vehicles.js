// Vehicles converted from openly licensed models (credits in CREDITS.md): one material, any paint colour.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, cityMat, Q } from './core.js';
import meta from '../data/vehicles.json';
let buf, tex; export const VEH = meta;
export async function loadVehicles() {
  const S = Q.level === 'high' ? 512 : 256, n = meta.layers, img = src => new Promise((a, b) => { const i = new Image(); i.onload = () => a(i); i.onerror = b; i.src = src; });
  const [b, ...im] = await Promise.all([fetch('assets/vehicles.bin').then(r => r.arrayBuffer()), ...Array.from({ length: n }, (_, i) => img(`assets/v${i}.jpg`))]); buf = b;
  const c = document.createElement('canvas'); c.width = S; c.height = S * 2; const g = c.getContext('2d', { willReadFrequently: true }), d = new Uint8Array(S * S * 4 * n); im.forEach((m, l) => { g.drawImage(m, 0, 0, S, S * 2); const p = g.getImageData(0, 0, S, S * 2).data; for (let i = 0, o = l * S * S * 4; i < S * S; i++) { d[o + i * 4] = p[i * 4]; d[o + i * 4 + 1] = p[i * 4 + 1]; d[o + i * 4 + 2] = p[i * 4 + 2]; d[o + i * 4 + 3] = p[(i + S * S) * 4]; } });
  tex = new THREE.DataArrayTexture(d, S, S, n); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4; tex.needsUpdate = true;
}
// one kind of vehicle: full detail close by, a light version further off
export class Fleet {
  constructor(scene, k, n, r = 22, max = 230) { this.r = r; this.max = max; const m = Fleet.mat ||= vehicleMat(); this.m = [0, 1].map(lo => { const g = vehicleGeo(k, lo), me = new THREE.InstancedMesh(g, m, n), A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('iC', A); me.castShadow = me.receiveShadow = true; me.frustumCulled = false; scene.add(me); return { me, A, n: 0 }; }); }
  begin() { this.m[0].n = this.m[1].n = 0; }
  put(M, r, g, b, br, d) { if (d > this.max) return; const o = this.m[d < this.r * Q.detail ? 0 : 1]; o.me.setMatrixAt(o.n, M); o.A.setXYZW(o.n++, r, g, b, br); }
  end() { for (const o of this.m) { o.me.count = o.n; o.me.visible = o.n > 0; o.me.instanceMatrix.needsUpdate = o.A.needsUpdate = true; } }
}
export function vehicleGeo(k, lo) {
  const taxi = k === 'taxi', e = meta.cars[(taxi ? 'minivan' : k) + (lo ? '_lo' : '')], P = new Int16Array(buf, e.p, e.n * 3), N = new Int8Array(buf, e.nr, e.n * 3), U = new Uint16Array(buf, e.uv, e.n * 2), K = new Uint8Array(buf, e.k, e.n * 2), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(P, v => v / 5000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(N, v => v / 127), 3)); g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(U, v => v / 65535), 2)); g.setAttribute('aV', new THREE.BufferAttribute(Float32Array.from(K), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, e.i, e.t * 3).slice(), 1)); if (!taxi) return g;
  const s = new THREE.BoxGeometry(.62, .15, .17).translate(0, e.size[1] + .06, .55); s.setAttribute('aV', new THREE.BufferAttribute(new Float32Array(48).map((_, i) => i % 2 ? 0 : 8), 2)); return mergeGeometries([g, s]);
}
export const vehicleMat = () => cityMat(new THREE.MeshStandardMaterial({ roughness: .5 }), { key: 'vehicle', snow: '.86', dry: 1, uniforms: { uVeh: { value: tex } }, vhead: 'attribute vec2 aV;attribute vec4 iC;varying vec2 vU;flat varying vec2 vK;varying vec4 vC;varying vec3 vP;', vbody: 'vU=uv;vK=aV;vC=iC;vP=position;', head: 'uniform highp sampler2DArray uVeh;varying vec2 vU;flat varying vec2 vK;varying vec4 vC;varying vec3 vP;float rgh=.5,mtl=0.;',
  color: `{int k=int(vK.x+.5);vec4 t=texture(uVeh,vec3(vU,vK.y));vec3 l=pow(t.rgb,vec3(2.2)),c=l;float dirt=texture2D(uN,vP.zy*.6).r*smoothstep(.75,.15,vP.y);
 if(k==0){c=mix(l,vC.rgb*l/.31,t.a);rgh=mix(.55,.2,t.a);}if(k==5){c=vC.rgb*l*1.25;rgh=.3;}if(k==1){c=vec3(.012,.015,.017);rgh=.03;}
 if(k==2){float red=smoothstep(.12,.3,t.r-t.g)*step(vP.z,0.);float wh=(1.-smoothstep(.05,.2,t.r-t.b))*step(0.,vP.z);c=l*.8;rgh=.12;fEm=l*(red*(uNight*2.5+vC.a*7.)+wh*(.35+9.*uNight));}
 if(k==3){float tyre=step(max(t.r,max(t.g,t.b)),.13);c=l;rgh=mix(.32,.9,tyre);mtl=mix(.75,0.,tyre);}if(k==4){c=vec3(.02);rgh=.6;}if(k==6){c=vC.rgb;rgh=.3;}if(k==7){c=vec3(.42);rgh=.35;mtl=.8;}
 if(k==8){vec2 q=vP.xy;c=vec3(.5,.35,.1);fEm=vec3(1.,.62,.16)*(.5+1.6*uNight);}
 c=mix(c,vec3(.14,.12,.10),dirt*.55*step(.5,abs(float(k)-1.)));rgh=mix(rgh,.85,dirt*.6);diffuseColor.rgb=c;}`, rough: 'roughnessFactor=mix(rgh,rgh*.5,uWet);', metal: 'metalnessFactor=mtl;', lamp: '.3' });
