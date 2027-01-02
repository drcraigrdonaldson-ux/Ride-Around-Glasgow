import { near, blocks, farShadow } from './cull.js';
// Ground, sky, trees, street furniture and the hand-built landmarks.
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { THREE, city, base, skyImg, ground, rng, cityMat, U, GRID, X0, Z0, X1, Z1, lerp, clamp, smooth, dist, blockArea, Q } from './core.js';
import { stoneMat } from './buildings.js';
import { statueGeo } from './people.js';

const V3 = THREE.Vector3;
export const col3 = (g, hex) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
const plain = g => { g = g.index ? g.toNonIndexed() : g; for (const k in g.attributes) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; };
export const merge = l => mergeGeometries(l.map(plain));
export const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
export const cyl = (r0, r1, h, x = 0, y = 0, z = 0, n = 16) => new THREE.CylinderGeometry(r1, r0, h, n).translate(x, y + h / 2, z);
export const ell = (a, b, c, x = 0, y = 0, z = 0, n = 14) => new THREE.SphereGeometry(1, n, Math.ceil(n * .7)).scale(a, b, c).translate(x, y, z);
export const lathe = (pts, n = 24) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n);
export const limb = (a, b, r0, r1, n = 8) => { const A = new V3(...a), B = new V3(...b), d = B.clone().sub(A), g = new THREE.CylinderGeometry(r1, r0, d.length(), n); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.normalize())); return g.translate(...A.add(B).multiplyScalar(.5).toArray()); };

// ---------------------------------------------------------------- ground
export function buildGround(scene) {
  const sheet = raised => { // carriageway sheet, or the pavement sheet that sits a kerb higher and is cut away over the road
    const S = raised ? 2 : 4, nx = Math.ceil((X1 - X0) / S), nz = Math.ceil((Z1 - Z0) / S), P = new Float32Array((nx + 1) * (nz + 1) * 3), N = new Float32Array(P.length), I = []; const v = new V3();
    for (let j = 0, k = 0; j <= nz; j++) for (let i = 0; i <= nx; i++, k += 3) { const x = lerp(X0, X1, i / nx), z = lerp(Z0, Z1, j / nz), e = 2; P[k] = x; P[k + 1] = raised ? ground(x, z, 1) : base(x, z); P[k + 2] = z; v.set(base(x - e, z) - base(x + e, z), 2 * e, base(x, z - e) - base(x, z + e)).normalize(); N[k] = v.x; N[k + 1] = v.y; N[k + 2] = v.z; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = lerp(X0, X1, (i + .5) / nx), z = lerp(Z0, Z1, (j + .5) / nz), d = dist(x, z, 0); if (raised ? d < -S : d > S * 1.5) continue; if (dist(x, z, 1) < -S * 1.5) continue; const a = j * (nx + 1) + i; I.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setIndex(I); g.setAttribute('aUp', new THREE.BufferAttribute(new Float32Array((nx + 1) * (nz + 1)).fill(raised), 1)); return g; };
  const m = cityMat(new THREE.MeshStandardMaterial({ roughness: .95 }), {
    key: 'ground', vhead: 'attribute float aUp;varying float vUp;', vbody: 'vUp=aUp;', head: `varying float vUp;uniform sampler2D uRefl;uniform float uReflOn;uniform mat4 uTM;uniform vec4 uPl;float gR=.95,gSn=1.,gPud=0.,gH=0.;vec3 gStone=vec3(1.);vec2 gWN=vec2(0.);`,
    color: /* glsl */`{
 vec2 w=vW.xz; vec3 a=(texture2D(uA,mapUV(w)).rgb*255.-128.)/12.; if(vUp>.5&&a.r<0.)discard; float gr=(texture2D(uB,mapUV(w)).r*255.-128.)/12.;
 vec2 q=mat2(.9766,.2151,-.2151,.9766)*w; q=vec2(.9766*w.x+.2151*w.y,-.2151*w.x+.9766*w.y); float px=max(fwidth(q.x),fwidth(q.y)); float nr=1.-smoothstep(.02,.12,px);
 vec4 n1=texture2D(uN,w*.011),n2=texture2D(uN,w*.07),n3=texture2D(uN,w*.6); float grain=texture2D(uN,w*3.1).a;
 float ed=a.r; float e=px;
 // asphalt
 vec3 as=vec3(.118,.118,.121)*(.75+.5*n1.r); as*=.8+.4*n2.a; as*=mix(1.,.7+.6*n3.b,nr*.8); float patch_=step(.62,h21(floor(q/vec2(5.3,3.7))))*step(.58,n1.g); as*=1.-.22*patch_;
 as=mix(as,as*.7,smoothstep(.5,.62,n2.g)*.5);
 // reinstated trenches with tarred joints, wandering cracks and sealed cracks
 {vec2 tc=vec2(7.7,4.3),tq=q/tc;vec2 ti=floor(tq);float tr=h21(ti+3.);vec2 tf=(fract(tq)-.5)*tc;vec2 th=vec2(.6+2.6*h21(ti+5.),.35+1.4*h21(ti+8.));float td=max(abs(tf.x-(h21(ti+1.)-.5)*1.5)-th.x,abs(tf.y)-th.y);float on=step(.52,tr);as=mix(as,as*mix(.66,1.22,step(.76,tr)),on*smoothstep(e,-e,td));as*=1.-.55*on*(1.-smoothstep(.018,.018+e,abs(td)))*min(1.,.05/max(e,.02));
 vec2 cw=w+(vec2(n3.r,n3.g)-.5)*.22+(vec2(n2.b,n2.a)-.5)*.5;float c1=abs(texture2D(uN,cw*.0125).g-.5),c2=abs(texture2D(uN,cw*.021+.37).r-.47),c3=abs(texture2D(uN,cw*.047+.7).r-.52);float g1=length(vec2(dFdx(cw.x),dFdy(cw.y)));
 float k1=(1.-smoothstep(.0,.0016+g1*.012,c1))*smoothstep(.4,.55,n1.r),k2=(1.-smoothstep(0.,.0035+g1*.014,c2))*smoothstep(.44,.6,n1.g),k3=(1.-smoothstep(0.,.0028+g1*.02,c3))*smoothstep(.56,.68,n1.a);float cf=1.-smoothstep(.03,.2,e);as*=1.-(.75*k1+.6*k3)*cf*nr-.15*k1;as=mix(as,vec3(.022),k2*.8*(1.-smoothstep(.1,.5,e)));
 float wh=smoothstep(.5,.0,abs(abs(ed+3.)-.8));as*=1.+.1*wh;}
 float yl=max(1.-smoothstep(.045,.045+e,abs(ed+.36)),1.-smoothstep(.045,.045+e,abs(ed+.56)))*step(e,.6);float wear=smoothstep(.3,.5,n3.a*.6+n2.r*.5);
 as=mix(as,vec3(.55,.37,.04),yl*(.35+.65*wear)*.9*min(1.,.075/max(e,.075))*step(a.b,40.)*smoothstep(-.1,.5,a.b)); as*=1.-.35*smoothstep(-.22,-.02,ed);
 {vec3 p1=surf(w/2.1,6.);vec2 g1=gN;vec3 p2=surf(q/3.1,7.);as*=mix(vec3(1.),p1*p1,.8);gStone=p2;gWN=ed<0.?g1:gN*.6;}
 // caithness flags
 vec2 fs=vec2(.9,.6),fq=q/fs;fq.x+=.5*mod(floor(fq.y),2.);vec2 fi=floor(fq),ff=(fract(fq)-.5)*fs;float fj=-max(abs(ff.x)-fs.x*.5,abs(ff.y)-fs.y*.5);float jt=(1.-smoothstep(.006,.006+e*1.3,fj))*.012/max(.012,e);
 vec3 fl=mix(vec3(.235,.23,.22),vec3(.29,.275,.25),h21(fi))*(.82+.36*n2.r)*(.9+.2*grain);fl*=(1.-.55*jt)*mix(vec3(1.),gStone,.85);
 // granite paving of the pedestrian streets: pale field, darker cross bands, small setts
 vec2 ss=vec2(.4,.2),sq=q/ss;sq.x+=.5*mod(floor(sq.y),2.);vec2 si=floor(sq),sf=(fract(sq)-.5)*ss;float sj=-max(abs(sf.x)-ss.x*.5,abs(sf.y)-ss.y*.5);float st=(1.-smoothstep(.005,.005+e*1.3,sj))*.01/max(.01,e);
 float band=step(.86,fract(q.y/7.2));vec3 gp=mix(mix(vec3(.33,.315,.3),vec3(.385,.36,.335),h21(si)),mix(vec3(.13,.13,.14),vec3(.18,.17,.17),h21(si+7.)),band);gp=mix(gp,vec3(.32,.2,.17)*(.8+.4*h21(si+3.)),step(.93,fract(q.x/5.4))*(1.-band)*.8);gp*=(.8+.4*n2.r)*(.9+.2*n3.b*nr);gp*=(1.-.5*st)*mix(vec3(1.),gStone,.8);
 // gum, stains
 vec2 gc=floor(w*1.7);vec2 go=fract(w*1.7)-.5-(vec2(h21(gc),h21(gc+9.))-.5)*.7;float gum=(1.-smoothstep(.02,.03+e,length(go)))*step(.72,h21(gc+4.));
 vec3 pv=mix(fl,gp,smoothstep(.3,-.3,a.b));pv*=1.-.3*gum*nr;pv*=1.-.28*smoothstep(.55,.75,n1.g);
 // tarmac footways around the station (surface=asphalt in OpenStreetMap, dark and gum-spotted in the 2024 photographs)
 {vec2 tq=q-vec2(38.*.9766-84.*.2151,-38.*.2151-84.*.9766);float tz=step(max(abs(tq.x)-62.,abs(tq.y)-50.),0.)*max(step(.3,a.b),step(12.,w.x));vec2 gc3=floor(w*3.1);vec2 g3=fract(w*3.1)-.5-(vec2(h21(gc3+2.),h21(gc3+6.))-.5)*.7;float gm3=(1.-smoothstep(.035,.045+e,length(g3)))*step(.45,h21(gc3+1.));
 vec3 tp=vec3(.098,.096,.094)*(.72+.5*n1.r)*(.82+.36*n2.a)*mix(1.,.72+.56*n3.b,nr*.8);tp=mix(tp,tp*.72,step(.66,h21(floor(q/vec2(4.1,2.7))+9.))*step(.5,n1.g));tp=mix(tp,vec3(.2,.19,.175),.55*gm3*nr);pv=mix(pv,tp,tz);jt*=1.-tz;}
 // George Square: the famous red surface
 vec2 sqc=q-vec2(145.6*.9766+10.5*.2151,-145.6*.2151+10.5*.9766);float sb=max(abs(sqc.x)-72.,abs(sqc.y)-44.);vec3 rd=mix(vec3(.30,.105,.075),vec3(.36,.15,.105),n2.r)*(.75+.5*n3.b*nr+.1);
 float insq=smoothstep(.2,-.2,sb)*step(0.,ed-.2);pv=mix(pv,rd,insq);
 float kerb=step(0.,ed)*(1.-smoothstep(.15,.15+e,ed));vec3 kc=vec3(.21,.205,.2)*(.8+.4*n2.a)*(1.-.4*step(fract((abs(dFdx(ed))>abs(dFdy(ed))?q.y:q.x)/.9),.012)*nr);
 vec3 c=mix(as,pv,step(0.,ed));c=mix(c,kc,kerb*(1.-insq));
 float onroad=1.-smoothstep(-.05,.05,ed);
 gH=mix(-jt*.003*(1.-smoothstep(.3,-.3,a.b))-st*.003*smoothstep(.3,-.3,a.b),(n3.b-.5)*.006,onroad)*nr; gR=mix(.82,.9,onroad);
 // grass
 float gm=smoothstep(.12,-.12,gr+(n3.a-.5)*.25);vec3 gc2=mix(vec3(.045,.085,.02),vec3(.09,.135,.035),n2.r*.6+n3.b*.4*nr+.1)*(1.-.12*step(.5,fract(q.x/1.6)));{vec3 t=surf(w/2.,8.);gc2*=t*1.15;if(gm>.5)gWN=gN;}c=mix(c,gc2,gm);gH=mix(gH,(n3.b+n3.a)*.03*nr,gm);
 // rain
 float low=smoothstep(.47,.63,n1.r*.45+n2.g*.55+smoothstep(-.7,0.,ed)*onroad*.09-.02)*(1.-gm);gPud=low*uWet;
 float wt=uWet*(1.-gm*.6);c*=mix(1.,.5,wt);c*=mix(1.,.75,gPud);gR=mix(gR,.34,wt);gR=mix(gR,.03,gPud);gH*=1.-gPud;
 if(uRain>.01&&px<.05){float rp=0.;for(int i=0;i<2;i++){vec2 r=w*(2.3+float(i)*1.7)+float(i)*4.7;vec2 ic=floor(r);float t=fract(uTime*1.4+h21(ic+float(i)*3.));vec2 o=fract(r)-.5-(vec2(h21(ic+2.),h21(ic+5.))-.5)*.5;float d=length(o);rp+=sin((d-t*.45)*60.)*smoothstep(.07,0.,abs(d-t*.45))*(1.-t);}gH+=rp*.0022*uRain*(.3+gPud);}
 float bd=a.g;fAO=mix(.68,1.,smoothstep(-.2,2.,bd));gSn=mix(.93,mix(.04+.2*smoothstep(.2,.45,abs(fract((.7-ed)/1.55)-.5))+.1*n1.r,.9,smoothstep(-1.,-.2,ed)),onroad);
 diffuseColor.rgb=c;}`,
    rough: 'roughnessFactor=gR;', snow: 'gSn', normal: 'gWN*=1.-gPud;gWN*=1.-smoothstep(12.,45.,length(vViewPosition));normal=normalize(normal+(viewMatrix*vec4(gWN.x,0.,-gWN.y,0.)).xyz*.3);normal=bump(normal,gH);', lamp: '1.25',
    out: /* glsl */`if(uReflOn>.5){vec3 nW=inverseTransformDirection(normal,viewMatrix);vec3 V=normalize(cameraPosition-vW);float F=.03+.97*pow(clamp(1.-dot(V,nW),0.,1.),4.2);vec4 tp=uTM*vec4(vW-uPl.xyz*(dot(uPl.xyz,vW)+uPl.w),1.);vec2 uv=tp.xy/tp.w+(nW.xz-uPl.xz)*vec2(.05,.12);
 float dst=length(cameraPosition-vW);float sp=mix(.055,.004,gPud);vec3 r=vec3(0.);float ws=0.;for(int i=-3;i<=3;i++){float k=exp(-float(i*i)*.18);r+=k*textureLod(uRefl,clamp(uv+vec2((h21(gl_FragCoord.xy+float(i))-.5)*sp*.5,float(i)*sp*.5),.001,.999),mix(2.6,.3,gPud)).rgb;ws+=k;}r/=ws;
 float k=uWet*F*mix(.42,1.,gPud)*(1.-smoothstep(90.,170.,dst));outgoingLight=mix(outgoingLight,r,clamp(k,0.,.9));}`,
  });
  const mesh = new THREE.Group(); for (const r of [0, 1]) mesh.add(blocks(sheet(r), m, 140)); scene.add(mesh);
  // the city beyond the edge: dark ground so the fog has something to sit on
  const far = new THREE.Mesh(new THREE.RingGeometry(300, 2600, 48, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2c2f33, roughness: 1 })); far.position.y = -3; scene.add(far);
  const hg = new THREE.PlaneGeometry(1, 1, 180, 1), hp = hg.attributes.position; for (let i = 0; i <= 180; i++) { const a = i / 180 * 6.2832, n = Math.cos(a), hh = 26 + 62 * smooth(.1, 1, n) + 22 * smooth(.3, 1, -n) + 16 * Math.sin(a * 5 + 1) * Math.abs(n) + 9 * Math.sin(a * 13) * Math.abs(n) + 4 * Math.sin(a * 31); const x = Math.sin(a) * 1250, z = -Math.cos(a) * 1250; hp.setXYZ(i, x, hh, z); hp.setXYZ(i + 181, x, -30, z); }
  const hills = new THREE.Mesh(hg, new THREE.MeshBasicMaterial({ color: 0x5b6a72, side: THREE.DoubleSide, fog: false })); hills.frustumCulled = false; scene.add(hills); mesh.userData.hills = hills;
  return mesh;
}

// ---------------------------------------------------------------- sky
export function buildSky(scene, renderer) {
  const u = { uSun: { value: new V3() }, uDay: { value: 1 }, uGold: { value: 0 }, uCloud: { value: .5 }, uTime: U.uTime, uN: U.uN, uBand: { value: 0 }, uS0: { value: skyImg.dusk }, uS1: { value: skyImg.dusk }, uR: { value: new THREE.Vector4(0, 0, 1, 1) }, uMix: { value: 0 }, uPh: { value: 1 }, uMist: { value: 0 }, uFogC: { value: new THREE.Color() } };
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: u, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position.z=gl_Position.w*.99999;}',
    fragmentShader: /* glsl */`varying vec3 d;uniform vec3 uSun;uniform float uDay,uGold,uCloud,uTime,uBand;uniform sampler2D uN,uS0,uS1;uniform vec4 uR;uniform float uMix,uPh,uMist;uniform vec3 uFogC;
 vec3 pic(sampler2D s,vec3 r,float o){float u=atan(r.x,-r.z)/6.28318+.5;u=fract(u+o);vec2 q=vec2(u,1.-acos(clamp(r.y,-1.,1.))/3.14159/.52);vec3 c=textureLod(s,vec2(q.x,max(q.y,.012)),0.).rgb;return pow(c,vec3(2.4))*7.;}
 vec3 base(vec3 r){float h=max(r.y,0.);vec3 day=mix(vec3(.62,.72,.82),vec3(.16,.32,.62),pow(h,.55));vec3 ngt=mix(vec3(.050,.052,.078),vec3(.008,.012,.028),pow(h,.5));ngt+=vec3(.10,.055,.025)*exp(-h*7.);
 float s=max(dot(normalize(r*vec3(1.,.6,1.)),normalize(uSun*vec3(1.,.6,1.))),0.);vec3 gold=mix(vec3(1.05,.42,.16),vec3(.16,.18,.36),smoothstep(0.,.55,h));gold=mix(gold*vec3(.5,.52,.78),gold,.25+.75*s*s);gold+=vec3(1.,.42,.12)*pow(s,8.)*exp(-h*4.);
 return mix(mix(ngt,day,uDay),gold,uGold);}
 void main(){vec3 r=normalize(d);vec3 c=base(r);float s=max(dot(r,uSun),0.);float up=smoothstep(-.06,.1,uSun.y);c+=(vec3(1.,.85,.6)*pow(s,900.)*18.+vec3(1.,.7,.4)*pow(s,24.)*.25)*up*(1.-uCloud*.75);
 if(r.y>.0){vec2 p=r.xz/(r.y+.12)*.09;float t=uTime*.0012;float f=texture2D(uN,p+t).r*.6+texture2D(uN,p*2.7-t*1.6).g*.28+texture2D(uN,p*7.+t*2.).a*.12;float f2=texture2D(uN,p+uSun.xz*.025+t).r*.6+texture2D(uN,(p+uSun.xz*.025)*2.7-t*1.6).g*.28+.06;
 float cv=smoothstep(.72-uCloud*.55,.92-uCloud*.32,f);float li=clamp((f-f2)*3.5+.55,0.,1.);vec3 lit=mix(mix(vec3(.035,.036,.05),vec3(.86,.88,.92),uDay),vec3(1.25,.55,.27),uGold*.85);vec3 dk=mix(mix(vec3(.016,.018,.03),vec3(.36,.4,.46),uDay),vec3(.21,.17,.26),uGold);
 vec3 cc=mix(dk,lit,li*(1.-uCloud*.45));c=mix(c,cc,cv*smoothstep(.0,.16,r.y)*.96);
 vec3 sp=floor(r*190.);float h=fract(sin(dot(sp,vec3(12.9,78.2,37.7)))*43758.5);c+=step(.9982,h)*(1.-uDay)*(1.-uGold)*(1.-cv)*.5*smoothstep(.1,.5,r.y);}
 if(uPh>.001){vec3 k=mix(pic(uS0,r,uR.x)*uR.z,pic(uS1,r,uR.y)*uR.w,uMix);float hz=smoothstep(.0,.05,r.y);c=mix(c,k,uPh);}
 c=mix(c,uFogC,uMist*mix(1.,.72,smoothstep(.1,.8,r.y)));
 // for reflections: stand-in for the street walls around you
 if(uBand>.5){float b=1.-smoothstep(.22,.5,r.y);vec3 w=mix(mix(vec3(.035,.03,.028),vec3(.20,.175,.14),uDay),vec3(.17,.11,.085),uGold);float win=step(.55,fract(atan(r.x,r.z)*9.))*step(.5,fract(r.y*16.));w+=win*vec3(1.,.6,.28)*.35*(1.-uDay)*step(0.,r.y);c=mix(c,r.y<0.?w*.55:w,b);}
 gl_FragColor=vec4(c,1.);}` });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m); mesh.frustumCulled = false; mesh.renderOrder = -1; scene.add(mesh);
  const es = new THREE.Scene(), em = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 20), m.clone()); em.material.uniforms = { ...u, uBand: { value: 1 } }; em.material.depthTest = false; es.add(em); em.frustumCulled = false;
  const pm = new THREE.PMREMGenerator(renderer); let rt;
  return { u, bake() { const n = pm.fromScene(es, .02); if (rt) rt.dispose(); rt = n; scene.environment = n.texture; } };
}

// ---------------------------------------------------------------- people as sculpture (also reused for the living)
export function figure({ coat = 0, arm = 0, stride = .16, robe = 0 } = {}) {
  const p = [];
  if (robe) p.push(lathe([[.42, 0], [.38, .3], [.27, .8], [.2, 1.02]], 18)); else { p.push(limb([-.09, .93, 0], [-.11, .48, stride * .5], .1, .07), limb([-.11, .48, stride * .5], [-.11, .06, stride * .3], .07, .05), limb([.09, .93, 0], [.11, .48, -stride * .4], .1, .07), limb([.11, .48, -stride * .4], [.11, .06, -stride], .07, .05), ell(.055, .05, .14, -.11, .05, stride * .3 + .06, 8), ell(.055, .05, .14, .11, .05, -stride + .06, 8)); }
  p.push(lathe([[.17, .86], [.17, 1.0], [.155, 1.12], [.2, 1.34], [.19, 1.44], [.07, 1.51], [.055, 1.56]], 14).scale(1, 1, .66));
  if (coat) p.push(lathe([[.27, .52], [.2, .95], [.18, 1.1]], 14).scale(1, 1, .75));
  p.push(ell(.085, .115, .1, 0, 1.67, .01, 12), ell(.02, .025, .03, 0, 1.655, .105, 6), ell(.095, .09, .105, 0, 1.71, -.02, 10));
  const e1 = [-.25, 1.17, .02], h1 = arm > 0 ? [-.12, 1.2, .24] : [-.23, .93, .1], e2 = arm > 1 ? [.33, 1.42, .1] : [.25, 1.17, .02], h2 = arm > 1 ? [.4, 1.62, .25] : [.25, .93, .08];
  p.push(limb([-.19, 1.42, 0], e1, .06, .05), limb(e1, h1, .048, .035), limb([.19, 1.42, 0], e2, .06, .05), limb(e2, h2, .048, .035), ell(.04, .05, .04, ...h1, 6), ell(.04, .05, .04, ...h2, 6));
  return merge(p);
}
const cone = (s = 1) => merge([col3(box(.36, .03, .36), 0xe2470d), col3(cyl(.14, .025, .68, 0, .03, 0, 16), 0xe8500f), col3(cyl(.107, .073, .2, 0, .28, 0, 16), 0xf2f2ee), col3(cyl(.052, .035, .1, 0, .55, 0, 16), 0xf2f2ee)]).scale(s, s, s);
export { cone };

// ---------------------------------------------------------------- landmarks
export function buildLandmarks(scene) {
  const stone = [], metal = [], glass = [], paint = [], glow = [];
  const place = (list, geos, hex, x, z, ry = -GRID, y = ground(x, z), s = 1) => { const g = Array.isArray(geos) ? merge(geos) : plain(geos); if (hex != null) col3(g, hex); list.push(g.clone().scale(s, s, s).rotateY(ry).translate(x, y, z)); };
  const BL = 0xbfa476, BL2 = 0xcdb488, BRZ = 0x3d4a3c, LEAD = 0x6f7a7c;
  const column = (x, z, y, h, r) => [lathe([[r * 1.45, 0], [r * 1.45, h * .02], [r * 1.2, h * .035], [r * 1.05, h * .05], [r, h * .06], [r * .99, h * .35], [r * .84, h * .89], [r * .9, h * .9], [r * 1.0, h * .93], [r * 1.35, h * .985], [r * 1.35, h]], 20).translate(x, y, z), box(r * 2.9, h * .02, r * 2.9, x, y + h * .985, z)];
  const pediment = (w, h, d, x, y, z, ry = 0) => { const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]); return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2).rotateY(ry).translate(x, y, z); };

  { // the Duke of Wellington: 2.6 m pedestal and 3.6 m bronze (published sizes; LiDAR agrees at 6.2 m), facing bearing 100 degrees
    const x = 29.53, z = 128.71, y = ground(x, z), r = Math.atan2(Math.sin(100 * Math.PI / 180), -Math.cos(100 * Math.PI / 180)), G = 0x9a857c, k = 3.6 / 2.52;
    place(stone, [box(2.9, .22, 4.9), box(2.55, .2, 4.5, 0, .22, 0), box(2.2, .22, 4.15, 0, .42, 0), box(1.86, 1.5, 3.75, 0, .64, 0), box(2.06, .14, 3.98, 0, 2.14, 0), box(2.3, .2, 4.24, 0, 2.28, 0), box(2.0, .12, 3.9, 0, 2.48, 0)], G, x, z, r, y);
    const rel = (w, h) => { const g = new THREE.PlaneGeometry(w, h, 60, 26), p = g.attributes.position, q = rng(9), f = Array.from({ length: 16 }, () => [(q() - .5) * w * .9, (q() - .6) * h * .5, .08 + q() * .1, .2 + q() * .28]); for (let i = 0; i < p.count; i++) { let d = 0; for (const [a, b, c, e] of f) { const X = (p.getX(i) - a) / c, Y = (p.getY(i) - b) / e, l = X * X + Y * Y; if (l < 1) d = Math.max(d, Math.sqrt(1 - l) * .09); const hd = Math.hypot(p.getX(i) - a, p.getY(i) - b - e * 1.12); if (hd < .055) d = Math.max(d, .08); } p.setZ(i, d); } g.computeVertexNormals(); return g; };
    place(metal, [rel(3.2, 1.1).rotateY(Math.PI / 2).translate(.94, 1.4, 0), rel(3.2, 1.1).rotateY(-Math.PI / 2).translate(-.94, 1.4, 0), rel(1.3, 1.1).rotateY(Math.PI).translate(0, 1.4, -1.89), ...[.66, 2.1].flatMap(v => [box(2.0, .09, .1, 0, v, 1.9), box(2.0, .09, .1, 0, v, -1.9), box(.1, .09, 3.9, .95, v, 0), box(.1, .09, 3.9, -.95, v, 0)])], 0x4a4a36, x, z, r, y);
    const g = statueGeo('rider'); place(metal, g, 0x434a3a, x, z, r, y + 2.6, k); const p = g.attributes.position; let hy = -9, hz = 0, hx = 0; for (let i = 0; i < p.count; i++) if (p.getY(i) > hy) { hy = p.getY(i); hz = p.getZ(i); hx = p.getX(i); } const v = new V3(hx * k, 0, (hz - .02) * k).applyAxisAngle(new V3(0, 1, 0), r); const c = cone(.98).rotateX(-.07).rotateZ(.05); c.translate(0, -.16, 0); place(paint, c, null, x + v.x, z + v.z, r, y + 2.6 + hy * k); blockArea((a, b) => { const dx = a - x, dz = b - z, u = dx * Math.cos(r) - dz * Math.sin(r), w = dx * Math.sin(r) + dz * Math.cos(r); return Math.max(Math.abs(u) - 1.45, Math.abs(w) - 2.45); }, x - 9, z - 9, x + 9, z + 9); }
  { // City Chambers: stacked centre bay, pediment, corner cupolas and the tall tower
    const x = 227.4, z = 28.7, L = [], T = [];
    L.push(box(2.6, 9, 24, -1.3, 0, 0)); for (let i = 0; i < 3; i++) { const g = new THREE.TorusGeometry(1.9, .3, 8, 20, Math.PI).rotateY(Math.PI / 2).translate(-2.7, 4.2, (i - 1) * 6.4); L.push(g, box(.3, 4.2, .5, -2.7, 0, (i - 1) * 6.4 - 1.9), box(.3, 4.2, .5, -2.7, 0, (i - 1) * 6.4 + 1.9)); }
    for (let i = 0; i < 8; i++) { const zz = (i - 3.5) * 3.2; L.push(...column(-2.2, zz, 9, 6.6, .36), ...column(-2.1, zz, 16.4, 5.8, .31)); } L.push(box(3.2, .8, 25, -1.3, 15.6, 0), box(3.2, .8, 25, -1.3, 22.2, 0), box(3.4, 3.2, 25, -.6, 23, 0), box(3.9, .4, 26, -.9, 26.2, 0), pediment(20, 5.2, 3, -.7, 26.6, 0, Math.PI / 2));
    place(paint, [0, 1, 2].map(i => box(.1, 5.4, 3.6, -2.62, .1, (i - 1) * 6.4)), 0x12100e, x, z);
    for (const s of [-1, 1]) { const c = [1.8, s * 34]; L.push(box(7.6, 5, 7.6, c[0], 24, c[1]), box(8.4, .5, 8.4, c[0], 29, c[1]), cyl(2.9, 2.9, 4.2, c[0], 29.5, c[1], 20)); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; L.push(...column(c[0] + Math.cos(a) * 3.05, c[1] + Math.sin(a) * 3.05, 29.5, 4.2, .24)); } L.push(cyl(3.6, 3.6, .5, c[0], 33.7, c[1], 20)); T.push(lathe([[3.2, 0], [3.1, 1.2], [2.4, 2.8], [1.1, 4], [.5, 4.6], [.5, 6], [.05, 8]], 20).translate(c[0], 34.2, c[1])); }
    const tx = 17; L.push(box(11, 18, 11, tx, 24, 0), box(12.2, .8, 12.2, tx, 42, 0)); for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { L.push(cyl(1.1, 1.1, 5, tx + a * 5, 42.8, b * 5, 10), box(1.4, 18, 1.4, tx + a * 5.2, 24, b * 5.2)); T.push(ell(1.15, 1.7, 1.15, tx + a * 5, 48, b * 5, 10)); }
    L.push(box(8.4, 11, 8.4, tx, 42.8, 0), box(9.4, .6, 9.4, tx, 53.8, 0)); for (let f = 0; f < 4; f++) for (let k = -1.5; k < 2; k++) { const v = new V3(k * 2.3, 0, 4.7).applyAxisAngle(new V3(0, 1, 0), f * Math.PI / 2); L.push(...column(tx + v.x, v.z, 43.4, 9.6, .4)); }
    L.push(cyl(3.6, 3.2, 5, tx, 54.4, 0, 8)); T.push(lathe([[3.8, 0], [3.5, 1.6], [2.4, 3.4], [1.1, 4.6], [.8, 7], [.12, 9.4], [.05, 12]], 16).translate(tx, 59.2, 0)); place(stone, L, BL, x, z); place(metal, T, 0x76867f, x, z);
    place(paint, [-1, 1].map(s => box(.15, 9, 1.8, tx - 5.6, 29, s * 2.2)).concat([box(.1, 7, 1.7, tx - 4.25, 45, 0), box(.1, 7, 1.7, tx - 4.25, 45, 2.3), box(.1, 7, 1.7, tx - 4.25, 45, -2.3)]), 0x16181b, x, z);
  }
  { // Scott's column
    const [x, z] = [145.64, 10.52]; place(stone, [box(6.4, .5, 6.4), box(5.2, .5, 5.2, 0, .5, 0), box(3.7, 3.8, 3.7, 0, 1, 0), box(4.3, .5, 4.3, 0, 4.8, 0), ...column(0, 0, 5.3, 18, 1.15), cyl(.9, .8, 1.1, 0, 23.3, 0, 14)], 0xb4a17c, x, z); place(stone, statueGeo('gent'), 0xa9997a, x, z, -GRID + Math.PI, ground(x, z) + 24.4, 1.75);
    // Cenotaph with its lions
    const [a, b] = [197.18, 22.51]; const L = [box(9.5, .35, 13, 0, 0, 0), box(4, 1.2, 6.6, 1, .35, 0), box(2.6, 8, 4.6, 1, 1.55, 0), box(3, .5, 5, 1, 9.55, 0), box(2.2, .6, 3.8, 1, 10.05, 0)]; for (const s of [-1, 1]) { L.push(box(4.6, 1.3, 1.9, -1.8, .35, s * 5), ell(1.3, .55, .55, -1.5, 2.1, s * 5), ell(.58, .62, .6, -2.9, 2.75, s * 5), ell(.25, .22, .25, -3.45, 2.65, s * 5), limb([-2.6, 1.9, s * 5 - .3], [-3.7, 1.75, s * 5 - .3], .2, .16), limb([-2.6, 1.9, s * 5 + .3], [-3.7, 1.75, s * 5 + .3], .2, .16)); } place(stone, L, 0xa9a49a, a, b);
  }
  for (const [k, x, z, n] of city.pois) if (k === 'statue' && !/Wellington/.test(n)) {
    const eq = /Victoria|Albert/.test(n), face = Math.atan2(145.6 - x, 10.5 - z), near = Math.hypot(x - 145, z - 10) < 90; if (!n) continue;
    if (n === 'Donald Dewar') { place(stone, box(1.2, .9, 1.2), 0x77736c, x, z); place(metal, statueGeo('gent'), 0x384436, x, z, 0, ground(x, z) + .9, 1.6); continue; }
    if (eq) { place(stone, [box(3.4, .5, 5.4), box(2.4, 3.2, 4.2, 0, .5, 0), box(2.9, .3, 4.7, 0, 3.7, 0)], 0x9a938a, x, z, -GRID); place(metal, statueGeo(/Victoria/.test(n) ? 'queen' : 'rider'), BRZ, x, z, -GRID, ground(x, z) + 4, 1.35); }
    else { place(stone, [box(2.6, .35, 2.6), box(2.1, .35, 2.1, 0, .35, 0), box(1.5, 2.3, 1.5, 0, .7, 0), box(1.8, .25, 1.8, 0, 3, 0)], 0x8d857c, x, z, near ? face : 0); place(metal, statueGeo('gent'), BRZ, x, z, near ? face : 0, ground(x, z) + 3.25, 1.5); }
    glow.push([x, ground(x, z) + 3, z]);
  }
  { // St George's Tron: tower at the top of West George Street
    const x = -83, z = -85.5, L = [box(8.4, 21, 8.4), box(9.4, .6, 9.4, 0, 21, 0), box(6, 7, 6, 0, 21.6, 0), box(7, .5, 7, 0, 28.6, 0), cyl(2.6, 2.6, 4.6, 0, 29.1, 0, 16), cyl(3.1, 3.1, .4, 0, 33.7, 0, 16)]; for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) L.push(...column(a * 3.9, b * 3.9, 6, 13, .5), box(1.2, 6, 1.2, a * 3.9, 0, b * 3.9), lathe([[.55, 0], [.55, 1.4], [.4, 1.8], [.05, 4]], 8).translate(a * 3.7, 21.6, b * 3.7)); place(stone, L, 0x9b8a6d, x, z); place(metal, lathe([[2.8, 0], [2.5, 1.6], [1.5, 3], [.5, 3.8], [.35, 6], [.03, 9]], 16).translate(0, 34, 0), 0x67736f, x, z);
    const c = new THREE.CylinderGeometry(1.25, 1.25, .12, 28).rotateX(Math.PI / 2); for (let k = 0; k < 4; k++) { place(paint, c.clone().translate(0, 25.4, 3.05).rotateY(k * Math.PI / 2), 0xf0e8d2, x, z); place(paint, [box(.1, .95, .03, 0, 25.4, 3.13), box(.08, .7, .03, 0, 0, 0).rotateZ(-1.9).translate(0, 25.4, 3.13)].map(g => g.rotateY(k * Math.PI / 2)), 0x111111, x, z); }
  }
  { // Queen Street station: the great arched trainshed
    const L = 108, R = 25, N = 26, A = 11, ribs = [], gl = []; for (let i = 0; i <= 14; i++) for (let k = 0; k < 14; k++) { const f = a => [-R * Math.cos(a), 7 + Math.sin(a) * A, -i * L / 14]; ribs.push(limb(f(k / 14 * Math.PI), f((k + 1) / 14 * Math.PI), .22, .22, 5)); }
    for (let k = 0; k <= 14; k += 2) { const a = k / 14 * Math.PI; ribs.push(limb([-R * Math.cos(a), 7 + Math.sin(a) * A, 0], [-R * Math.cos(a), 7 + Math.sin(a) * A, -L], .1, .1, 4)); }
    const sh = new THREE.CylinderGeometry(R, R, L, N, 1, true, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(1, A / R, 1).translate(0, 7, -L / 2); const fan = new THREE.CircleGeometry(R, N, 0, Math.PI).scale(1, A / R, 1); gl.push(sh, fan.clone().translate(0, 7, 0), fan.clone().rotateY(Math.PI).translate(0, 7, -L));
    place(glass, gl, 0x9fb6bd, 81, -99, -GRID); place(metal, ribs, 0x5c6e78, 81, -99, -GRID); place(stone, [box(.8, 9.5, L, -R, -2.5, -L / 2), box(.8, 9.5, L, R, -2.5, -L / 2), box(2 * R, 9.5, .8, 0, -2.5, -L), box(2 * R, 9.5, .6, 0, -2.5, 0)], 0x8d7f66, 81, -99, -GRID);
    const c = Math.cos(GRID), s = Math.sin(GRID); blockArea((x, z) => { const dx = x - 81, dz = z + 99, a = dx * c + dz * s, b = -dx * s + dz * c; return Math.max(Math.abs(a) - R - .5, b - .5, -b - L - .5); }, 40, -230, 140, -70);
  }
  { // Concert Hall steps at the top of Buchanan Street
    const L = []; for (let i = 0; i < 12; i++) L.push(box(24 - i * .2, .17 * (i + 1), .42, 0, -.15, 4 - i * .4)); L.push(box(22, 2.1, 7, 0, -.15, -4.2)); place(stone, L, 0xa09684, -27, -316, -GRID * .4);
  }
  for (const [k, x, z, n] of city.pois) {
    if (k === 'subway' && n) { const y = ground(x, z); place(metal, [cyl(.08, .08, 4.2), box(1.5, 1.5, .16, 0, 4.1, 0)], 0x2b2e31, x, z); place(paint, [box(1.4, .42, .2, 0, 4.64, 0)], 0xe06a10, x, z); glow.push([x, y + 4.8, z]); }
    if (k === 'policebox') place(paint, [box(1.3, .15, 1.3), box(1.15, 2.3, 1.15, 0, .15, 0), box(1.3, .22, 1.3, 0, 2.4, 0), box(.95, .16, .95, 0, 2.62, 0), cyl(.09, .09, .28, 0, 2.78, 0, 8)], 0x7a1210, x, z);
  }
  { // Buchanan Street's glazed entrance canopies: slim bronze frames with glass, over the grander doors
    for (const [x, z, ry] of [[-107.5, 212, Math.PI / 2], [-119, 268, Math.PI / 2], [-93, 142, Math.PI / 2]]) { let px = x, pz = z; for (let k = 0; k < 30 && dist(px, pz, 1) > .4; k++) { px += .977 * .5; pz += .215 * .5; } const f = [], g = []; for (let i = 0; i <= 6; i++) { const u = -4.5 + i * 1.5; f.push(limb([u, 4.9, 0], [u, 4.4, 1.7], .035, .03, 5), limb([u, 4.4, 1.7], [u, 5.8, .05], .018, .018, 4)); } f.push(limb([-4.6, 4.4, 1.7], [4.6, 4.4, 1.7], .06, .06, 6), limb([-4.6, 4.9, .05], [4.6, 4.9, .05], .06, .06, 6)); const p = new THREE.PlaneGeometry(9.2, 1.78).rotateX(-Math.PI / 2 + .286).translate(0, 4.66, .85); g.push(p); place(metal, f, 0x5d4a2a, px, pz, -GRID - Math.PI / 2); place(glass, g, 0xbdd6d2, px, pz, -GRID - Math.PI / 2); }
  }
  const add = (l, m, sh = true) => { if (!l.length) return; const x = new THREE.Mesh(mergeGeometries(l), m); x.castShadow = sh; x.receiveShadow = true; scene.add(x); return x; };
  const addB = (l, m) => { let g = mergeGeometries(l); if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); const x = blocks(g, m, 60); x.children.forEach(c => { c.castShadow = true; }); farShadow(x, 70, m === sm ? 330 : 140); scene.add(x); return x; };
  const sm = stoneMat(); sm.side = THREE.DoubleSide; addB(stone, sm); addB(metal, cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .55, roughness: .5 }), { key: 'bronze', color: 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.30,.24),smoothstep(.5,.75,texture2D(uN,vW.xy*.35+vW.zy*.3).r)*.55);' }));
  add(paint, cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .45 }), { key: 'paint' }));
  const g = add(glass, cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .06, metalness: .2, transparent: true, opacity: .38, side: THREE.DoubleSide, depthWrite: false }), { key: 'glass', color: 'fEm=vec3(1.,.8,.5)*.35*uNight;' }), false); g.renderOrder = 2;
}

// ---------------------------------------------------------------- trees and street furniture
export function buildProps(scene) {
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new V3(0, 1, 0), v = new V3(), s = new V3(), C = new THREE.Color(), r = rng(99);
  const inst = (geo, mat, list, sh = true, colr) => { const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length)); list.forEach((p, i) => { q.setFromAxisAngle(Y, p[3] || 0); const k = p[4] || 1; m.setMatrixAt(i, M.compose(v.set(p[0], p[1], p[2]), q, s.set(k, k, k))); if (colr) m.setColorAt(i, colr(i, C)); }); m.count = list.length; m.castShadow = sh; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return near(m, list.length > 900 ? 190 : 150); };
  const std = (o, key) => cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { key });
  const iron = std({ metalness: .5, roughness: .45 }, 'iron');
  // lamps
  const lamps = city.lamps.filter(([x, z]) => dist(x, z, 1) > .4 /* mapped on the wall itself: a wall light, not a post */).map(([x, z]) => { const e = 1; const gx = dist(x + e, z, 0) - dist(x - e, z, 0), gz = dist(x, z + e, 0) - dist(x, z - e, 0); return [x, ground(x, z), z, Math.atan2(-gx, -gz)]; });
  const post = [lathe([[.2, 0], [.2, .12], [.15, .2], [.14, .9], [.09, 1.05], [.065, 1.2], [.05, 6.1], [.07, 6.15], [.03, 6.5]], 10), limb([0, 5.9, 0], [0, 6.35, .9], .035, .03, 6), limb([0, 5.4, 0], [0, 6.2, .7], .018, .018, 5), lathe([[.05, 6.36], [.1, 6.3], [.24, 6.14], [.25, 6.1]], 12).translate(0, 0, .95)];
  inst(col3(merge(post), 0x15191b), iron, lamps);
  const head = new THREE.SphereGeometry(.19, 12, 8).scale(1, .8, 1).translate(0, 6.06, .95), hm = new THREE.MeshBasicMaterial({ color: 0xffffff }); inst(head, hm, lamps, false);
  { // glow halos
    const g = new THREE.BufferGeometry(), P = []; for (const l of lamps) P.push(l[0] + Math.sin(l[3]) * .95, l[1] + 6.06, l[2] + Math.cos(l[3]) * .95); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight, uWet: U.uWet, uRain: U.uRain, uPx: { value: 1 } }, vertexShader: 'uniform float uPx;varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);f=smoothstep(260.,20.,-p.z);gl_Position=projectionMatrix*p;gl_PointSize=min(uPx*3.2/-p.z,uPx*.5);}', fragmentShader: 'uniform float uNight,uRain;varying float f;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),3.);gl_FragColor=vec4(vec3(1.,.62,.3)*a*uNight*(.35+.35*uRain)*f,1.);}' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 3; scene.add(p); var halo = m;
  }
  // trees: branching trunk plus leaf cards shaded like a rounded crown
  { const br = [], lf = { p: [], n: [], u: [] }, tr = rng(3), tips = [];
    const grow = (a, dir, len, rad, d) => { const b = a.clone().addScaledVector(dir, len); br.push(limb(a.toArray(), b.toArray(), rad, rad * .68, d > 1 ? 7 : 4)); if (d < 3) tips.push(b); if (!d) return; const n = d > 2 ? 4 : 3; for (let i = 0; i < n; i++) { const t = i / n * 6.283 + tr() * 1.4, k = .55 + tr() * .35, nd = dir.clone().multiplyScalar(1.05).add(new V3(Math.cos(t) * k, .15 + tr() * .3, Math.sin(t) * k)).normalize(); grow(b, nd, len * (.62 + tr() * .16), rad * .6, d - 1); } };
    grow(new V3(0, 0, 0), new V3(.03, 1, .02).normalize(), 2.7, .19, 3); const cc = new V3(0, 5.4, 0);
    for (const t of tips) for (let i = 0; i < 5; i++) { const c = t.clone().add(new V3(tr() - .5, tr() - .4, tr() - .5).multiplyScalar(1.5)), n = c.clone().sub(cc).normalize(), z = .55 + tr() * .45, a = new V3(tr() - .5, tr() - .5, tr() - .5).normalize(), e1 = a.clone().cross(n).normalize().multiplyScalar(z), e2 = n.clone().cross(e1).normalize().add(new V3(tr() - .5, tr() - .5, tr() - .5)).normalize().multiplyScalar(z); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { lf.p.push(c.x + e1.x * x + e2.x * y, c.y + e1.y * x + e2.y * y, c.z + e1.z * x + e2.z * y); lf.n.push(n.x, n.y + .3, n.z); lf.u.push(x * .5 + .5, y * .5 + .5); } }
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d'); for (let i = 0; i < 95; i++) { const a = tr() * 6.283, d = Math.sqrt(tr()) * 104; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(tr() * 6.283); g.fillStyle = `hsl(${74 + tr() * 32},${34 + tr() * 18}%,${17 + tr() * 17}%)`; g.beginPath(); g.moveTo(0, -17); g.quadraticCurveTo(12, -4, 0, 17); g.quadraticCurveTo(-12, -4, 0, -17); g.fill(); g.strokeStyle = 'rgba(190,200,120,.25)'; g.beginPath(); g.moveTo(0, -15); g.lineTo(0, 15); g.stroke(); g.restore(); }
    const lt = new THREE.CanvasTexture(cv); lt.colorSpace = THREE.SRGBColorSpace; const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lf.p, 3)); lg.setAttribute('normal', new THREE.Float32BufferAttribute(lf.n, 3)); lg.setAttribute('uv', new THREE.Float32BufferAttribute(lf.u, 2));
    const T = city.trees.map(([x, z]) => [x, ground(x, z) - .1, z, r() * 6, .85 + r() * .55]); inst(col3(merge(br), 0x4a4038), std({ roughness: .95 }, 'bark'), T);
    const lm = cityMat(new THREE.MeshStandardMaterial({ map: lt, alphaTest: .4, side: THREE.DoubleSide, roughness: .7 }), { key: 'leaf', dry: 1, uniforms: {}, vhead: 'uniform float uTime;uniform float uWind;', vbody: '{float k=.03+.07*uWind;transformed+=vec3(sin(uTime*1.7+position.y*2.+position.x),sin(uTime*2.3+position.x*3.)*.5,cos(uTime*1.4+position.z*2.))*k;}', normal: 'normal=normalize(vNormal);', color: 'fEm=diffuseColor.rgb*.05*(1.-uNight);' }); const L = inst(lg, lm, T); L.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: lt, alphaTest: .4 }); }
  // benches, bins, boxes, phones, bollards, bike stands, signals, stops
  const at = k => city.pois.filter(p => p[0] === k && dist(p[1], p[2], 1) > .3).map(p => { const [x, z] = [p[1], p[2]], gx = dist(x + 1, z, 1) - dist(x - 1, z, 1), gz = dist(x, z + 1, 1) - dist(x, z - 1, 1); return [x, ground(x, z), z, Math.atan2(gx, gz)]; });
  const wood = 0x5e4330, blk = 0x17191b;
  inst(merge([...[0, .14, .28].map(z => col3(box(1.7, .05, .11, 0, .43, z - .1), wood)), ...[.62, .78].map(y => col3(box(1.7, .11, .04, 0, y, -.24), wood)), ...[-.7, .7].flatMap(x => [col3(box(.06, .43, .42, x, 0, 0), blk), col3(box(.06, .5, .05, x, .43, -.26), blk)])]), iron, at('bench'));
  inst(merge([col3(cyl(.27, .29, .95), 0x22302a), col3(cyl(.31, .31, .07, 0, .95), 0x101412), col3(box(.36, .16, .05, 0, .72, .28), 0x050505), col3(cyl(.295, .295, .06, 0, .55), 0xb09040)]), iron, at('waste_basket'));
  inst(merge([col3(cyl(.27, .27, .16), 0x101010), col3(cyl(.23, .23, 1.15, 0, .16, 0, 20), 0xa30d0f), col3(cyl(.27, .27, .09, 0, 1.31, 0, 20), 0xa30d0f), col3(ell(.26, .11, .26, 0, 1.4, 0), 0xa30d0f), col3(box(.26, .05, .05, 0, 1.12, .215), 0x050505), col3(box(.16, .22, .02, 0, .8, .23), 0xe8e4d8)]), iron, at('post_box'));
  inst(merge([col3(box(.92, .14, .92), 0x9c0f10), ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => col3(box(.09, 2.1, .09, a * .4, .14, b * .4), 0x9c0f10)), ...[0, 1, 2, 3].map(k => col3(merge([...[.4, .75, 1.1, 1.45, 1.8].map(y => box(.76, .03, .03, 0, y, .4)), box(.03, 1.9, .03, -.18, .2, .4), box(.03, 1.9, .03, .18, .2, .4)]).rotateY(k * Math.PI / 2), 0x9c0f10)), col3(box(.95, .24, .95, 0, 2.2, 0), 0x9c0f10), col3(box(.66, .13, .97, 0, 2.26, 0), 0xf2ead2), col3(ell(.46, .16, .46, 0, 2.45, 0), 0x9c0f10), col3(box(.3, .5, .2, 0, 1.1, -.25), 0x1a1a1a)]), iron, at('telephone').filter((_, i) => i % 2 === 0));
  inst(col3(lathe([[.1, 0], [.1, .1], [.075, .16], [.07, .82], [.1, .86], [.1, .92], [.04, 1.0], [0, 1.02]], 12), blk), iron, at('bollard'));
  inst(col3(new THREE.TorusGeometry(.38, .028, 6, 16, Math.PI).translate(0, .42, 0), 0x9aa0a4).clone(), std({ metalness: .9, roughness: .3 }, 'steel'), at('bicycle_parking').flatMap(p => [0, 1, 2].map(k => [p[0] + (k - 1) * .9 * Math.cos(p[3]), p[1], p[2] - (k - 1) * .9 * Math.sin(p[3]), p[3] + 1.57])));
  inst(merge([col3(box(4, .1, 1.5, 0, 2.45, 0), 0x24282b), ...[-1.9, 1.9].map(x => col3(box(.08, 2.45, .08, x, 0, -.65), 0x24282b)), col3(box(3.8, .06, .35, 0, .5, -.45), 0x7a4a2a), col3(cyl(.04, .04, 3, 2.4, 0, .5, 8), 0x24282b), col3(box(.05, .5, .45, 2.4, 2.6, .5), 0xe8e6de)]), iron, at('bus_stop').filter((_, i) => i % 2 === 0).map(p => [p[0], p[1], p[2], p[3]]));
  inst(new THREE.PlaneGeometry(3.8, 1.9).translate(0, 1.35, -.68), cityMat(new THREE.MeshStandardMaterial({ color: 0xa8c4cc, transparent: true, opacity: .25, roughness: .05, side: THREE.DoubleSide, depthWrite: false }), { key: 'shglass' }), at('bus_stop').filter((_, i) => i % 2 === 0), false).renderOrder = 2;
  return { halo, headMat: hm };
}

// festoon lights strung over Buchanan Street and Royal Exchange Square's canopy of light
export function buildFestoon(scene) {
  const P = [], W = [], r = rng(17); const span = (x0, y0, z0, x1, y1, z1, sag, n) => { let l; for (let i = 0; i <= n; i++) { const t = i / n, p = [lerp(x0, x1, t), lerp(y0, y1, t) - sag * 4 * t * (1 - t), lerp(z0, z1, t)]; P.push(...p); if (l) W.push(...l, ...p); l = p; } };
  const edge = (x, z, dx, dz) => { for (let d = 0; d < 22; d += .4) if (dist(x + dx * d, z + dz * d, 1) < .1) return d; return 0; };
  for (const [n, pts] of city.names) if (n === 'Buchanan Street') for (let i = 0; i < pts.length - 1; i++) { const [a, b] = pts[i], [c, d] = pts[i + 1], L = Math.hypot(c - a, d - b), dx = (c - a) / L, dz = (d - b) / L; for (let s = 4; s < L; s += n[0] === 'B' ? 11 : 4) { const x = a + dx * s, z = b + dz * s, e1 = edge(x, z, -dz, dx), e2 = edge(x, z, dz, -dx); if (e1 && e2 && e1 + e2 < 34) { const y = ground(x, z) + 8.4; span(x - dz * e1, y + 1, z + dx * e1, x + dz * e2, y + 1, z - dx * e2, 1.5, Math.round((e1 + e2) * 1.5)); } } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uNight: U.uNight, uPx: { value: 1 } }, vertexShader: 'uniform float uPx;varying float f;void main(){vec4 p=modelViewMatrix*vec4(position,1.);f=smoothstep(170.,15.,-p.z);gl_Position=projectionMatrix*p;gl_PointSize=clamp(uPx*.36/-p.z,1.5,60.);}', fragmentShader: 'uniform float uNight;varying float f;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(.34,.2,d)*2.6+pow(max(0.,1.-d),3.)*.6;gl_FragColor=vec4(vec3(1.,.66,.32)*a*(uNight*.95+.05)*f,1.);}' });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 3; scene.add(p);
  const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(W, 3)); scene.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: .5 }))); return m;
}
