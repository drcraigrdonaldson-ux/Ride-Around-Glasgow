// Rigged people from assets/people.bin: baked walk cycles for the crowd, live posing for the rider.
import { THREE, cityMat, clamp } from './core.js';
import meta from '../data/people.json';
let buf; export async function loadPeople() { buf = await (await fetch('assets/people.bin')).arrayBuffer(); }
export const META = meta;
export function geometry(e, rig = true, q = 10000) {
  const g = new THREE.BufferGeometry(), n = e.n, src = new Int16Array(buf, e.p, n * 3), P = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) P[i] = src[i] / q;
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, e.nr, n * 3), 3, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, e.i, e.t * 3), 1));
  if (rig) { g.setAttribute('aPart', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(buf, e.part, n)), 1)); g.setAttribute('aB', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(buf, e.b, n * 3)), 3)); g.setAttribute('aW', new THREE.BufferAttribute(new Uint8Array(buf, e.w, n * 3), 3, true)); } return g;
}
export const statueGeo = k => { const g = geometry(meta.statues[k], false, 5000); const p = g.attributes.normal, N = new Float32Array(p.count * 3); for (let i = 0; i < N.length; i++) N[i] = p.array[i] / 127; g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g; };
function clipTex(e) { const h = new Uint16Array(buf, e.clip, 4 * 32 * 16 * 12), t = new THREE.DataTexture(h, 48, 128, THREE.RGBAFormat, THREE.HalfFloatType); t.needsUpdate = true; return t; }
const LOOK = `{float k=vPt;vec3 c;if(k<.5){c=vS;fSkin=1.;}else if(k<1.5)c=vTp;else if(k<2.5)c=vLg;else if(k<3.5)c=vHr;else if(k<4.5)c=vec3(.035,.03,.028);else c=vR.z>.0&&vEyeN>.955?vec3(.03,.025,.02):vec3(.6,.57,.53);
 vec4 a=texture2D(uN,vR.xy*1.3+vR.z*.7),b=texture2D(uN,vR.xy*9.+vR.z*6.);if(k>.5&&k<2.5)c*=(.78+.42*a.r)*(.86+.28*b.a);if(k>2.5&&k<3.5)c*=.5+1.*texture2D(uN,vec2(vR.x*14.+vR.z*10.,vR.y*1.2)).a;if(k<.5)c*=.92+.16*a.r;
 if(k>.5&&k<1.5&&vR.z>.02&&vR.y<1.44){float zz=abs(vR.x+.002);c*=1.-.5*(1.-smoothstep(.002,.006,zz));} LOOKX diffuseColor.rgb=c;}`;
const VARY = 'varying float vPt;varying float vEyeN;varying vec3 vR,vS,vTp,vLg,vHr;';
export function crowdMat(tex) {
  return cityMat(new THREE.MeshStandardMaterial({ roughness: .85 }), { key: 'crowd', uniforms: { uClip: { value: tex } }, vhead: `uniform sampler2D uClip;attribute float aPart;attribute vec3 aB,aW;attribute vec4 iA;attribute vec3 iT,iL,iS,iH;${VARY}
 mat4 bn(float b,int r){int x=int(b+.5)*3;vec4 A=texelFetch(uClip,ivec2(x,r),0),B=texelFetch(uClip,ivec2(x+1,r),0),C=texelFetch(uClip,ivec2(x+2,r),0);return mat4(A.x,B.x,C.x,0.,A.y,B.y,C.y,0.,A.z,B.z,C.z,0.,A.w,B.w,C.w,1.);}
 mat4 rig(){float f=fract(iA.x)*32.;int f0=int(f),f1=(f0+1)%32,o=(iA.y>.15?0:32)+(iA.z>.5?64:0);float t=fract(f);mat4 m=mat4(0.);for(int i=0;i<3;i++){float w=aW[i];if(w<.004)continue;m+=w*(bn(aB[i],o+f0)*(1.-t)+bn(aB[i],o+f1)*t);}return m;}`,
    vnormal: 'mat4 RG=rig();vEyeN=normal.z;objectNormal=mat3(RG)*objectNormal;', vbody: 'transformed=(RG*vec4(position,1.)).xyz;vPt=aPart;vR=position;vS=iS;vTp=iT;vLg=iL;vHr=iH;', head: VARY + 'float fSkin=0.;', color: LOOK.replace('LOOKX', ''), rough: 'roughnessFactor=fSkin>.5?.55:vPt>2.5&&vPt<3.5?.6:.88;roughnessFactor=mix(roughnessFactor,roughnessFactor*.7,uWet*uRain);' });
}
const depth = (tex, m) => { const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = s => { s.uniforms.uClip = { value: tex }; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform sampler2D uClip;attribute vec3 aB,aW;attribute vec4 iA;\n` + crowdMat.src).replace('#include <begin_vertex>', 'vec3 transformed=(rig()*vec4(position,1.)).xyz;'); }; return d; };
crowdMat.src = `mat4 bn(float b,int r){int x=int(b+.5)*3;vec4 A=texelFetch(uClip,ivec2(x,r),0),B=texelFetch(uClip,ivec2(x+1,r),0),C=texelFetch(uClip,ivec2(x+2,r),0);return mat4(A.x,B.x,C.x,0.,A.y,B.y,C.y,0.,A.z,B.z,C.z,0.,A.w,B.w,C.w,1.);}
mat4 rig(){float f=fract(iA.x)*32.;int f0=int(f),o=(iA.y>.15?0:32)+(iA.z>.5?64:0);mat4 m=mat4(0.);for(int i=0;i<3;i++){float w=aW[i];if(w<.004)continue;m+=w*bn(aB[i],o+f0);}return m;}`;
export class PeopleMesh { // near and far copies of each of the four builds; rows are repacked every frame
  constructor(scene, cap) { this.sets = [0, 1, 2, 3].map(v => { const tex = clipTex(meta.people[v]); return [meta.people[v], meta.far[v]].map((e, lod) => { const g = geometry(e), me = new THREE.InstancedMesh(g, crowdMat(tex), cap); for (const [k, s] of [['iA', 4], ['iT', 3], ['iL', 3], ['iS', 3], ['iH', 3]]) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); } me.customDepthMaterial = depth(tex); me.castShadow = true; me.receiveShadow = true; me.frustumCulled = false; me.count = 0; scene.add(me); return me; }); }); }
  begin() { for (const s of this.sets) for (const m of s) m.count = 0; }
  put(v, far, M, ph, amp, umb, c) { const m = this.sets[v][far ? 1 : 0], i = m.count++, a = m.geometry.attributes; m.setMatrixAt(i, M); a.iA.setXYZW(i, ph, amp, umb, 0); a.iT.setXYZ(i, ...c.t); a.iL.setXYZ(i, ...c.l); a.iS.setXYZ(i, ...c.s); a.iH.setXYZ(i, ...c.h); }
  end() { for (const s of this.sets) for (const m of s) { m.instanceMatrix.needsUpdate = true; for (const k of ['iA', 'iT', 'iL', 'iS', 'iH']) m.geometry.attributes[k].needsUpdate = true; } }
}
// one person posed bone by bone (absolute transforms)
export function rider(parent) {
  const e = meta.people[4], J = e.joints.map(j => new THREE.Vector3(...j)), B = Array.from({ length: 16 }, () => new THREE.Matrix4()), u = { uBn: { value: B } }, src = 'uniform mat4 uBn[16];attribute vec3 aB,aW;mat4 rig(){mat4 m=mat4(0.);for(int i=0;i<3;i++)m+=aW[i]*uBn[int(aB[i]+.5)];return m;}';
  const lin = h => { const c = new THREE.Color(h); return `vec3(${c.r.toFixed(4)},${c.g.toFixed(4)},${c.b.toFixed(4)})`; };
  const mat = cityMat(new THREE.MeshStandardMaterial({ roughness: .8 }), { key: 'rider', uniforms: u, vhead: `attribute float aPart;${VARY}${src}`, vnormal: 'mat4 RG=rig();vEyeN=normal.z;objectNormal=mat3(RG)*objectNormal;', vbody: `transformed=(RG*vec4(position,1.)).xyz;vPt=aPart;vR=position;vS=${lin(0xcf9b7e)};vTp=${lin(0x1d4552)};vLg=${lin(0x1f232b)};vHr=${lin(0x2a1a10)};`, head: VARY + 'float fSkin=0.;', color: LOOK.replace('LOOKX', 'if(k>.5&&k<1.5){float by=vR.y;c*=1.-.35*(1.-smoothstep(.0,.006,abs(by-1.33)));if(abs(vR.x)<.004&&vR.z>0.)c*=.4;if(abs(by-1.2)<.016&&abs(vR.x)<.19){c=vec3(.62,.66,.68);fEm=vec3(.05);}}'), rough: 'roughnessFactor=fSkin>.5?.55:.8;' });
  const m = new THREE.Mesh(geometry(e), mat); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.onBeforeCompile = s => { Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + src).replace('#include <begin_vertex>', 'vec3 transformed=(rig()*vec4(position,1.)).xyz;'); }; m.customDepthMaterial = d; parent.add(m);
  const q = new THREE.Quaternion(), T = new THREE.Matrix4(), v = new THREE.Vector3(); const set = (i, pos, rot) => { B[i].makeRotationFromQuaternion(rot).setPosition(pos); T.makeTranslation(-J[i].x, -J[i].y, -J[i].z); B[i].multiply(T); };
  return { J, B, H: e.H, set, aim(i, pos, dir, twist) { v.copy(J[i + 1]).sub(J[i]).normalize(); q.setFromUnitVectors(v, dir); if (twist) q.premultiply(twist); set(i, pos, q); return q; }, len: i => J[i + 1].distanceTo(J[i]) };
}
