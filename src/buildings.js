import { near, farShadow } from './cull.js';
// Every building from the map: walls with a procedural facade shader, plus real cornices, slate roofs, chimneys and shop signs.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import SHOPS from '../data/shops.json';
import { THREE, city, ground, rng, cityMat, pick, clamp, Q } from './core.js';
import { REPLACED, NAMED } from './facades.js';

export const ROOM_GLSL = /* glsl */`
float boxd(vec2 p,vec2 b){vec2 d=abs(p)-b;return max(d.x,d.y);}
float arch(vec2 p,vec2 b){ // box with a round top
  float r=b.x; float top=b.y-r; if(p.y>top) return length(vec2(p.x,p.y-top))-r; return max(abs(p.x)-b.x,-(p.y+b.y));}
vec3 room(vec2 p,vec3 v,vec2 sz,float dep,float id,float shop,out float em){ // look through the glass into a boxed room
  vec3 rd=vec3(-v.xy,-v.z)/max(v.z,.05); // z is into the wall
  vec2 q=p; vec2 tx=(sign(rd.xy)*sz-q)/(rd.xy+sign(rd.xy)*1e-4+1e-5); float tz=dep; float t=min(min(tx.x,tx.y),tz);
  vec2 h=q+rd.xy*t; float z=t; vec3 c; float r=h11(id*7.13+.3);
  vec3 wall=mix(vec3(.62,.55,.44),mix(vec3(.45,.5,.52),vec3(.6,.42,.36),h11(id*3.1)),h11(id+4.));
  if(shop>.5) wall=mix(mix(vec3(.4,.36,.3),vec3(.25,.28,.27),step(.35,r)),vec3(.2,.16,.14),step(.65,r));
  if(t>tz-.001){ c=wall;
    if(shop>.5){ float yb=h.y+sz.y; float seg=floor(h.x/2.2); float kind=h21(vec2(seg,id*3.));
      if(kind>.38){ vec2 g=vec2(h.x/.19,yb/.36); vec2 ic=floor(g),f=fract(g); float o=h21(ic+id*17.),hh=.35+.55*h21(ic+4.); vec3 sc=mix(vec3(.42,.37,.3),mix(vec3(.12,.15,.19),mix(vec3(.38,.16,.1),vec3(.2,.25,.17),step(.8,o)),step(.6,o)),step(.3,o))*(.7+.6*h21(ic+9.)); float on=step(.2,yb)*step(yb,2.3); c=mix(c,vec3(.17,.13,.1),on); c=mix(c,sc,on*step(.07,f.x)*step(f.x,.93)*step(.06,f.y)*step(f.y,hh)); c*=mix(1.,.6,on*smoothstep(hh,1.,f.y)); }
      else { vec2 q2=vec2((fract(h.x/2.2)-.5)*2.2,yb-1.5); float fr=boxd(q2,vec2(.62,.78)); c=mix(c,mix(vec3(.5,.45,.36),vec3(.16,.22,.24),texture2D(uN,q2*.35+kind*9.).r),smoothstep(.01,-.01,fr)); c=mix(c,vec3(.05),smoothstep(.02,.0,abs(fr)-.015)); } }
    else { vec2 a=abs(h-vec2(sz.x*(r-.5),.1))-vec2(.35,.28); c=mix(c,vec3(.25,.2,.17)+.3*h11(id*9.),step(max(a.x,a.y),0.)); }
  } else if(t>tx.y-.001){ c=rd.y>0.?vec3(.85):vec3(.3,.22,.16); if(shop>.5&&rd.y>0.) c=c*.55+2.6*smoothstep(.09,.05,length(vec2(fract(z*.9)-.5,fract(h.x*.8)-.5)/vec2(.9,.8))); }
  else c=wall*.8;
  c*=mix(1.,.45,z/dep);
  if(shop>.5){ // stands of goods at two depths, so they slide past each other as you ride by
    for(int k=0;k<2;k++){ float dz=.7+float(k)*1.1; if(t<dz) continue; vec2 d=q+rd.xy*dz; float yb=d.y+sz.y; float w=.85+.5*float(k); float ix=floor(d.x/w+float(k)*.5); float x=(fract(d.x/w+float(k)*.5)-.5)*w; float o=h21(vec2(ix,id+float(k)*7.)); if(o<.42) continue;
      float hh=.55+1.0*fract(o*7.); float m=boxd(vec2(x,yb-hh*.5),vec2(w*.36,hh*.5)); vec2 g=vec2(x/.105,yb/.19); float so=h21(floor(g)+ix*9.); vec3 tone=mix(vec3(.30,.25,.19),mix(vec3(.16,.18,.19),vec3(.27,.17,.13),step(.7,fract(o*13.))),step(.6,fract(o*13.)));vec3 sc=mix(vec3(.14,.105,.075),tone*(.65+.7*so),step(.18,fract(g.y))*step(.1,fract(g.x)));
      c=mix(c,sc*(.55+.45*smoothstep(0.,hh,yb)),smoothstep(.012,-.012,m)); } }
  em=1.; return c;}
`;
const FACADE = 'varying vec4 vF; flat varying vec4 vS; flat varying vec3 vT;\n' + ROOM_GLSL;
const FACADE_BODY = /* glsl */`
float fR=.9,fM=0.,fH=0.;
{
 float u=vF.x,v=vF.y,L=vF.z,H=vF.w; float st=vS.x,sd=vS.y,fr=vS.z,nb=vS.w;
 vec3 N=normalize(cross(vT,vec3(0.,1.,0.))); N=-N; vec3 V=normalize(cameraPosition-vW);
 vec3 vt=vec3(dot(V,vT),V.y,max(dot(V,normalize(vec3(-vT.z,0.,vT.x))),.04)); vt.z=max(abs(dot(V,normalize(vec3(-vT.z,0.,vT.x)))),.06);
 float px=max(fwidth(u),fwidth(v)); float near=1.-smoothstep(.02,.09,px);
 vec4 n1=texture2D(uN,vec2(u,v)*.035+sd*7.), n2=texture2D(uN,vec2(u,v)*.21+sd*3.); float grain=texture2D(uN,vec2(u,v)*1.9).a;
 vec3 base;
 if(st<.5) base=mix(vec3(.68,.53,.335),vec3(.60,.49,.34),h11(sd*31.)); else if(st<1.5) base=mix(vec3(.50,.235,.155),vec3(.42,.22,.16),h11(sd*31.));
 else if(st<2.5) base=vec3(.16,.19,.2); else if(st<3.5) base=mix(vec3(.5,.49,.46),vec3(.58,.54,.47),h11(sd*31.)); else base=mix(vec3(.36,.17,.12),vec3(.42,.26,.18),h11(sd*31.));
 if(h11(sd*77.)>.78&&st<.5) base*=vec3(.74,.72,.7); // never cleaned
 vec3 c=base; 
 // masonry: photographed stone, tinted per building
 float ly=st<.5?(h11(sd*77.)>.74?1.:0.):st<1.5?2.:st<2.5?4.:st<3.5?4.:3.; float ts=st>3.5?1.9:st>1.5?2.7:3.; vec3 ph=surf(vec2(u+sd*40.,v)/ts,ly); c*=mix(vec3(1.),ph,.92); vec2 wallN=gN; float drawn=(st>.5&&st<1.5||fr>1.5&&v<4.6)?1.:0.;
 vec2 bs=st>3.5?vec2(.225,.075):fr>1.5&&v<4.6?vec2(1.2,.52):vec2(.92,.36); vec2 q=vec2(u,v)/bs; q.x+=.5*mod(floor(q.y),2.); vec2 id=floor(q),f=(fract(q)-.5)*bs;
 float jw=st>3.5?.006:fr>1.5&&v<4.6?.03:.007; float jd=-boxd(f,bs*.5); float aw=max(px,.002);
 if(st<1.5||st>3.5){ c*=1.+(h21(id+sd*91.)-.5)*.2*drawn*near; float j=(1.-smoothstep(jw,jw+aw*1.5,jd))*drawn; float jf=jw/max(jw,px*1.2); c*=1.-j*jf*.45; fH-=j*.012*near; }
 else if(st<3.5&&st>2.5){ vec2 g=abs(fract(vec2(u/3.,v/3.6))-.5); c*=1.-.35*smoothstep(.495-px*.3,.5,max(g.x,g.y)); }
 c*=.8+.42*n2.r; c*=.9+.2*grain; fH+=(grain-.5)*.004*near;
 float soot=smoothstep(.45,.85,texture2D(uN,vec2(u*.13,v*.012)+sd).g*.7+n1.r*.5); 
 float top=H-v; soot=max(soot*.75,.75*smoothstep(2.6,0.,top)*n2.g); soot=max(soot,.55*smoothstep(1.4,0.,v)); 
 if(st<1.5||st>3.5) c=mix(c,c*vec3(.38,.37,.36),clamp(soot,0.,1.)*.4);
 // Glasgow sandstone: subtle sediment bands, uneven mineral tone and rain run-off beneath ledges.
 // Keep this shader-only so the extra surface character costs no additional draw calls or meshes.
 if(st<.5){
   float coursePhase=v*2.65+h11(sd*17.)*.22;
   float course=1.-.055*(1.-smoothstep(.0,.045,abs(fract(coursePhase)-.5)*.12));
   float mineral=texture2D(uN,vec2(u*.17+sd*11.,v*.31)).b;
   float grainFine=texture2D(uN,vec2(u*2.8+sd*31.,v*3.6)).r;
   float stainSeed=floor(u*1.35+sd*13.);
   float stain=h21(vec2(stainSeed,sd*47.));
   float streakX=fract(u*1.35+sd*13.);
   float streakWidth=.05+.10*stain;
   float streak=(1.-smoothstep(0.,streakWidth,abs(streakX-.5)))*smoothstep(3.4+2.*stain,.2,top)*step(.48,stain);
   float ledgeShade=(1.-smoothstep(0.,.18,fract(v*2.65+h11(sd*17.)*.22)))*.12;
   c*=course*(.94+.12*mineral+.045*(grainFine-.5));
   c*=1.-streak*.26;
   c*=1.-ledgeShade;
 }
 c=mix(c,c*vec3(.7,.85,.6),.4*smoothstep(.62,.8,n1.g)*smoothstep(5.,0.,v)*(1.-fr*.5));
 // layout
 float gf=fr>.5?4.6:3.9; float usable=H-gf-1.1; float nf=max(1.,floor(usable/3.6+.4)); float fh=usable/nf; if(H<7.5){gf=0.;nf=max(1.,floor((H-.8)/3.4));fh=(H-.8)/nf;}
 float bw=st>1.5&&st<2.5?1.6:2.55+h11(sd*13.)*.75; float nbay=max(1.,floor(L/bw)); bw=L/nbay;
 bool blank=v<nb||L<1.5||v>H-1.;
 float bay=floor(u/bw); float fl=floor((v-gf)/fh); vec2 wp=vec2((fract(u/bw)-.5)*bw,0.); float win=1e3; vec2 hs=vec2(.5); float cyc=0.; float ar=0.; float dep=.3; float shop=0.; float wid=0.;
 bool up=v>gf&&v<H-1.05;
 if(up&&!blank){
  float cy=v-gf-fl*fh; wid=bay*17.+fl*131.+sd*997.;
  if(st<1.5||st>3.5){ hs=vec2(min(.62,bw*.27),fh*(fl<.5&&fr>.5?.36:.31)); cyc=fh*.5; ar=step(.6,h11(sd*5.+3.))*step(nf-1.5,fl)+(fr>1.5&&fl<.5?1.:0.); if(fr<.5&&h21(vec2(wid,3.))<.3) hs=vec2(-9.); }
  else if(st<2.5){ hs=vec2(bw*.5-.045,fh*.5-.09); cyc=fh*.5; dep=.09; }
  else { hs=vec2(bw*.5-.13,fh*.27); cyc=fh*.56; dep=.2; }
  wp.y=cy-cyc; win=ar>.5?arch(wp,hs):boxd(wp,hs);
  if(st<1.5){ // dressed surround, sill, hood mould
   float s=smoothstep(.17+px,.17,win)*step(0.,win); c=mix(c,base*1.12*(.9+.2*n2.r),s*.8); fH+=s*.05;
   vec2 sp=vec2(wp.x,wp.y+hs.y+.1); float sl=boxd(sp,vec2(hs.x+.24,.09)); float k=smoothstep(px,0.,sl); c=mix(c,base*1.15,k); fH+=k*.1; 
   c*=1.-.45*smoothstep(.55,0.,-(wp.y+hs.y+.19))*step(wp.y,-hs.y-.19)*step(abs(wp.x),hs.x+.22)*(.5+n2.r*.6);
   if(fl<1.5&&fr>.5&&ar<.5){ vec2 hp=vec2(wp.x,wp.y-hs.y-.3); float tri=fl<.5&&h11(sd*9.)>.4?max(abs(hp.x)*.42+hp.y-.3,-hp.y-.06):boxd(hp,vec2(hs.x+.32,.08)); float kk=smoothstep(px,0.,max(tri,abs(hp.x)-hs.x-.34)); c=mix(c,base*1.18,kk); fH+=kk*.12; c*=1.-.4*(1.-kk)*smoothstep(-.3,0.,hp.y+.02)*step(hp.y,-.05)*step(abs(hp.x),hs.x+.3); }
  }
  // string course
  float sc=v-gf-fl*fh; if((st<1.5)&&fr>.5){ float k=smoothstep(.13+px,.13,abs(sc-.13)); c=mix(c,base*1.1,k*.7); fH+=k*.07; c*=1.-.35*smoothstep(.35,0.,fh-sc);} 
  // giant pilasters on grander fronts
  if(st<1.5&&fr>.5&&h11(sd*19.)>.5&&bw>2.3){ float pd=abs(abs(fract(u/bw)-.5)*bw-bw*.5)-.2; float k=smoothstep(px,0.,pd); c=mix(c,base*1.08*(.85+.3*n2.r),k*.7); fH+=k*.12; c*=1.-.25*(1.-k)*smoothstep(.18,0.,pd); }
 } else if(v<=gf&&!blank&&gf>0.){
  if(fr>.5&&fr<1.5){ // shopfront
   float nu=max(1.,floor(L/6.5+.5)),uw=L/nu,un=floor(u/uw); float uu=(fract(u/uw)-.5)*uw; float sid=h21(vec2(un+3.,sd*611.)); shop=1.; wid=sid*991.;
   vec3 paint=mix(vec3(.02,.05,.045),mix(vec3(.09,.012,.02),mix(vec3(.015,.025,.07),vec3(.03),step(.7,fract(sid*7.))),step(.5,fract(sid*3.))),step(.3,sid)); if(fract(sid*11.)>.8) paint=vec3(.55,.52,.45);
   float pier=uw*.5-.32; 
   if(abs(uu)<pier){ c=paint; fR=.35; fH+=.02;
     if(v>3.35&&v<4.2){ c=paint*1.2; fH+=.05; }
     c*=1.-.5*smoothstep(.3,0.,3.3-v)*step(v,3.3);
     vec2 p=vec2(uu,v-1.9); hs=vec2(pier-.1,1.38); wp=p; float mull=(pier*2.)/max(2.,floor(pier*2./1.7+.5)); float mx=abs(fract((uu+pier)/mull)-.5)*mull; 
     win=max(boxd(p,hs),mx-(mull*.5-.035)); win=max(win,-(abs(v-2.65)-.03)); dep=.12; 
     float dr=boxd(vec2(uu-(sid-.5)*uw*.3,v-1.2),vec2(.55,1.25)); if(dr<0.){ dep=.7; win=boxd(vec2(uu-(sid-.5)*uw*.3,v-1.25),vec2(.47,1.13)); }
   } else { c=base*(.85+.3*n2.r); fH+=.1; float k=smoothstep(.02,0.,abs(v-4.05)-.16); fH+=k*.06; }
   if(v>4.2) { c=mix(base*1.12,c,.2); fH+=.12; c*=1.-.3*smoothstep(.1,0.,v-4.2); }
  } else if(fr>1.5){ hs=vec2(min(.85,bw*.3),1.45); wp.y=v-2.1; win=arch(wp,hs); wid=bay+sd*77.; dep=.45; float k=smoothstep(.3+px,.3,win)*step(0.,win); c=mix(c,base*1.1,k*.6); fH+=k*.08; }
  else if(h21(vec2(bay,sd*51.))>.45){ hs=vec2(.55,.9); wp.y=v-2.1; win=boxd(wp,hs); wid=bay*3.+sd*77.; dep=.22; }
  if(fr<.5) c*=.82;
 }
 if(st>1.5&&st<2.5) fR=.5;
 fAO*=1.-.35*smoothstep(1.2,0.,v);
 // the window itself: set back into the wall, with a view into the room
 if(win<0.){
  vec2 bp=wp-vt.xy/vt.z*dep; float iw=shop>.5?-1.:(ar>.5?arch(bp,hs):boxd(bp,hs)); vec2 back=shop>.5?wp:bp;
  if(iw>0.&&near>.01&&shop<.5){ c=c*(bp.y>hs.y?.35:abs(bp.x)>hs.x?.62:1.05); fAO*=.7; fH=0.; }
  else { float bar=1.; 
   if(shop<.5){ float e=-iw; bar=step(.055,e); if(st<1.5||st>3.5){ bar*=step(.03,abs(back.y)); if(h11(sd*41.)>.5) bar*=step(.014,abs(back.x)); } else if(st>2.5) bar*=step(.03,abs(back.x)); }
   float fade=shop>.5?1.:mix(.92,1.,near); 
   if(bar<.5){ c=(st<1.5||st>3.5)?(h11(sd*43.)>.3?vec3(.62,.6,.55):vec3(.05,.06,.05)):vec3(.07); fR=.5; fAO*=.75; fH=0.; }
   else { float em; float r=h11(wid*1.37+.7); 
    vec3 rc=room(back,vt,shop>.5?vec2(hs.x+.3,1.5):hs+vec2(.55,.35),shop>.5?4.:2.8,wid,shop,em);
    float lit=shop>.5?step(.06,r):step(st>1.5&&st<3.5?.45:.62,r); vec3 warm=mix(vec3(1.,.72,.42),vec3(.85,.95,1.),step(.72,h11(wid*5.7)));
    float bl=h11(wid*2.9); float cur=shop>.5?0.:step(hs.y*(1.-bl*1.5),back.y)*step(.35,bl)+step(hs.x*.62,abs(back.x))*step(bl,.35);
    if(cur>.5) rc=mix(vec3(.75,.7,.6),vec3(.5,.3,.25),step(.8,h11(wid*8.)))*(.75+.25*sin(back.x*38.));
    float e=shop>.5?mix(.16,1.25,uNight):lit*mix(.04,1.15,uNight); fEm=rc*warm*e*(shop>.5?lit:1.);
    c=rc*.12*(1.-uNight)+.01; fR=.045+.03*n2.r; fM=0.; fAO=1.; fH=(n1.r-.5)*.03; gGlass=1.; wallN=vec2(0.); }
  } }
 if(shop>.5&&v<4.2){fH=0.;wallN=vec2(0.);} fH*=mix(.25,1.,near);gWN=wallN*near;diffuseColor.rgb=c;
}`;

const wallMat = () => cityMat(new THREE.MeshStandardMaterial({ color: 0xffffff }), {
  key: 'facade', head: 'float gGlass=0.;vec2 gWN=vec2(0.);' + FACADE, color: FACADE_BODY,
  vhead: 'attribute vec4 aF;attribute vec4 aS;attribute vec2 aT;varying vec4 vF;flat varying vec4 vS;flat varying vec3 vT;', vbody: 'vF=aF;vS=aS;vT=vec3(aT.x,0.,aT.y);',
  rough: 'roughnessFactor=gGlass>.5?fR:mix(fR,fR*.6,uWet);if(gGlass<.5)diffuseColor.rgb*=mix(1.,.68,uWet);', metal: 'metalnessFactor=fM;',
  normal: 'normal=normalize(normal+(viewMatrix*vec4(vT*gWN.x+vec3(0.,1.,0.)*gWN.y,0.)).xyz*.8);normal=bump(normal,fH);', lamp: '(gGlass>.5?.05:.6)',
  ao: '{vec3 rv=reflect(-normalize(cameraPosition-vW),vec3(0.));if(gGlass>.5)reflectedLight.indirectSpecular*=1.5;}',
});

export const roofMat = () => cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }), { key: 'roof', color: `
 {vec3 w=normalize(cross(dFdx(vW),dFdy(vW)));float fl=step(.9,abs(w.y));vec2 a=normalize(w.xz+1e-4);vec2 p=mix(vec2(dot(vW.xz,vec2(-a.y,a.x)),vW.y*1.25),vW.xz,fl);
 diffuseColor.rgb*=surf(p/3.,fl>.5?7.:5.)*(.75+.5*texture2D(uN,vW.xz*.06).r);}` });
export const stoneMat = () => cityMat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .88 }), { key: 'stone', color: `
 {vec3 w=abs(normalize(cross(dFdx(vW),dFdy(vW))));vec2 p=w.y>.6?vW.xz:w.x>w.z?vW.zy:vW.xy;vec4 a=texture2D(uN,p*.3),b=texture2D(uN,p*.05);diffuseColor.rgb*=surf(p/2.4,2.)*(.8+.4*a.r)*(.92+.16*texture2D(uN,p*1.7).a);diffuseColor.rgb*=mix(1.,.62,smoothstep(.5,.8,b.g));if(w.y<.3){vec2 bs=vec2(.95,.42),q=p/bs;q.x+=.5*mod(floor(q.y),2.);vec2 f=(fract(q)-.5)*bs;float e=max(fwidth(p.x),fwidth(p.y)),j=(1.-smoothstep(.008,.008+e*1.5,-max(abs(f.x)-bs.x*.5,abs(f.y)-bs.y*.5)))*.012/max(.012,e);diffuseColor.rgb*=(1.-.4*j)*(.9+.2*h21(floor(q)));}}` });

// ------- shop names: real businesses at their mapped positions (OpenStreetMap), in plain lettering. No logos.
// Bays with no business on record are left without a name.
function signs(bays, tiles, used) {
  const pairs = []; SHOPS.forEach(([n, x, z], i) => { if (used.has(n + x)) return; bays.forEach((b, j) => { const dx = x - b.x, dz = z - b.z, along = Math.abs(dx * b.tx + dz * b.tz), out = dx * b.nx + dz * b.nz; if (along < 9 && out < 2.5 && out > -16) pairs.push([along + Math.abs(out + 3) * .35, i, j]); }); });
  pairs.sort((a, b) => a[0] - b[0]); const si = new Set(), bj = new Set(), S = []; for (const [, i, j] of pairs) if (!si.has(i) && !bj.has(j)) { si.add(i); bj.add(j); S.push([SHOPS[i][0], bays[j]]); }
  const cols = 6, n = S.length, k = Q.level === 'high' ? .5 : .35, ch = 64, H = Math.ceil(n / cols) * ch, c = document.createElement('canvas'), r = rng(5); c.width = 4096 * k; c.height = H * k; const g = c.getContext('2d'); g.scale(k, k); g.textAlign = 'center'; g.textBaseline = 'middle';
  const fonts = ['600 40px Georgia,serif', '700 38px "Josefin Sans",Futura,sans-serif', '700 38px "Helvetica Neue",Arial,sans-serif', '600 40px Palatino,serif'], cw = 4096 / cols;
  S.forEach(([name, b], i) => { const x = i % cols, y = Math.floor(i / cols); g.font = pick(fonts, r); const w = g.measureText(name).width, q = Math.min(1, 500 / w); g.save(); g.translate((x + .5) * cw, (y + .5) * ch + 2); g.scale(q, 1); g.fillStyle = pick(['#f7f3e6', '#ffffff', '#f0d9a0', '#f7efe0', '#e6eeee'], r); g.fillText(name, 0, 0); g.restore();
    const f = Math.min(1, (w * q + 24) / cw), W = Math.min(b.w, .5 * f * cw / ch), h2 = W * ch / (cw * f) / 2, t = b.t, o = t.SG.length / 3, u0 = (x + .5 - f / 2) / cols, u1 = (x + .5 + f / 2) / cols, v1 = 1 - y * ch / H, v0 = 1 - (y + 1) * ch / H, hx = b.tx * W / 2, hz = b.tz * W / 2;
    t.SG.push(b.x - hx, b.y - h2, b.z - hz, b.x + hx, b.y - h2, b.z + hz, b.x + hx, b.y + h2, b.z + hz, b.x - hx, b.y + h2, b.z - hz); t.SU.push(u0, v0, u1, v0, u1, v1, u0, v1); t.SI.push(o, o + 1, o + 2, o, o + 2, o + 3); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; signs.count = n; return t;
}

const CIVIC = new Set(['City Chambers', 'City Chambers East', 'Gallery of Modern Art', "St George's Tron Parish Church", "Merchants' House", "Hutchesons' Hall", 'The Athenaeum Building', 'Former John Street Church', 'Glasgow Royal Concert Hall', 'Royal College Building']);
export const SKIP = new Set(['Gallery of Modern Art']);
const cx = p => p.reduce((s, q) => s + q[0], 0) / p.length, cz = p => p.reduce((s, q) => s + q[1], 0) / p.length;

const onEdge = (q, a, d) => { const dx = q[2] - q[0], dz = q[3] - q[1], L = Math.hypot(dx, dz), f = p => { const t = ((p[0] - q[0]) * dx + (p[1] - q[1]) * dz) / L; return t > -1 && t < L + 1 && Math.abs((p[0] - q[0]) * dz - (p[1] - q[1]) * dx) / L < .9; }; return f(a) && f(d); };
export function buildBuildings(scene) {
  const TILE = 150, tiles = new Map(), frontages = [], chim = [], pots = [], dorm = [];
  const tile = (x, z) => { const k = Math.floor(x / TILE) + ',' + Math.floor(z / TILE); if (!tiles.has(k)) tiles.set(k, { P: [], F: [], S: [], T: [], N: [], I: [], R: [], C: [], RC: [], CC: [], RI: [], CI: [], SG: [], SU: [], SI: [] }); return tiles.get(k); };
  const col = new THREE.Color();
  const plant = [], bays = [];
  city.buildings.forEach((b, bi) => {
    if (SKIP.has(b.n)) return;
    const o = b.r[0][0], X = cx(o), Z = cz(o), t = tile(X, Z), r = rng(bi * 977 + 13), seed = r();
    let g0 = Infinity, g1 = -Infinity; for (const p of o) { const g = ground(p[0], p[1]); g0 = Math.min(g0, g); g1 = Math.max(g1, g); }
    const top = (g0 + g1) / 2 + b.h; b.top = top; b.seed = seed; b.x = X; b.z = Z;
    if (b.c) { canopy(t, b, top); return; }
    const rise = clamp(b.rise ?? 2.9, 1.2, 5), stone = b.s < 1.5, civic = CIVIC.has(b.n);
    for (const [ring, fl] of b.r) for (let i = 0; i < ring.length; i++) {
      const a = ring[i], d = ring[(i + 1) % ring.length], L = Math.hypot(d[0] - a[0], d[1] - a[1]); if (L < .05) continue;
      if (REPLACED.some(q => onEdge(q, a, d))) continue;
      const gm = ground((a[0] + d[0]) / 2, (a[1] + d[1]) / 2), H = top - gm, [f, nb] = fl[i];
      const front = (f || civic && !nb) ? (civic ? 2 : (L > 4 && H > 8 && r() < .86 ? 1 : H > 8 ? 2 : 1)) : 0;
      // u runs left to right as seen from the street: outside is on the side away from the polygon
      let tx = (d[0] - a[0]) / L, tz = (d[1] - a[1]) / L; // rings are wound so the outside is at (tz,-tx)
      const nx = tz, nz = -tx; const s = t.P.length / 3, y0 = (b.y0 ? gm + b.y0 : gm - 2.5);
      t.P.push(a[0], y0, a[1], d[0], y0, d[1], d[0], top, d[1], a[0], top, a[1]);
      t.F.push(L, y0 - gm, L, H, 0, y0 - gm, L, H, 0, H, L, H, L, H, L, H);
      const cover = nb ? Math.max(0, nb - .5) : 0;
      for (let k = 0; k < 4; k++) { t.S.push(b.s, seed, front, cover); t.T.push(-tx, -tz); t.N.push(nx, 0, nz); }
      t.I.push(s, s + 2, s + 1, s, s + 3, s + 2);
      if (front && L > 3) frontages.push({ x: (a[0] + d[0]) / 2, z: (a[1] + d[1]) / 2, nx, nz, L, y: gm, front, b, tx: -tx, tz: -tz, ax: d[0], az: d[1] });
      if (front === 1 && L > 4 && H > 6) { // name boards
        const nu = Math.max(1, Math.floor(L / 6.5 + .5)), uw = L / nu;
        for (let k = 0; k < nu; k++) { const u = (k + .5) * uw; bays.push({ x: d[0] - tx * u + nx * .07, z: d[1] - tz * u + nz * .07, y: gm + 3.78, w: Math.min(uw - .6, 5.4), tx: -tx, tz: -tz, nx, nz, t }); }
      }
      // cornice and parapet as real geometry, so rooflines catch light and cast shadow
      if (stone && L > 1.2 && nb < b.h - 2 && b.h > 9) {
        const pr = front ? [[0, -1.0], [.18, -.95], [.22, -.62], [.62, -.42], [.72, -.38], [.72, -.16], [.3, -.1], [.12, 0], [.12, .75], [.2, .78], [.2, .92], [-.3, .92]] : [[0, -.3], [.2, -.25], [.2, 0], [0, .02], [0, .4], [-.3, .4]];
        col.set(b.s ? 0xa35a40 : 0xb89d73).multiplyScalar(.75 + seed * .35);
        const e = front ? .0 : 0;
        for (let k = 0; k < pr.length - 1; k++) { const [o1, y1] = pr[k], [o2, y2] = pr[k + 1], q = t.C.length / 3;
          t.C.push(a[0] + nx * o1 - tx * o1 * e, top + y1, a[1] + nz * o1, d[0] + nx * o1, top + y1, d[1] + nz * o1, d[0] + nx * o2, top + y2, d[1] + nz * o2, a[0] + nx * o2, top + y2, a[1] + nz * o2);
          for (let m = 0; m < 4; m++) t.CC.push(col.r, col.g, col.b); t.CI.push(q, q + 2, q + 1, q, q + 3, q + 2); }
      }
      if (stone && L > 7 && !f && nb > 0 && r() < .8) chim.push([(a[0] + d[0]) / 2 - nx * .8, top + 3, (a[1] + d[1]) / 2 - nz * .8, Math.atan2(tx, tz), Math.min(L * .4, 3.6), b.s]);
      if (stone && front && L > 8 && b.i.length && r() < .75) for (let u = 2.4; u < L - 2; u += 4.6) dorm.push([a[0] + tx * u - nx * 1.2, top + .2, a[1] + tz * u - nz * 1.2, Math.atan2(nx, nz)]);
    }
    if (b.r[0][0].some(p => Math.hypot(p[0] - 107.13, p[1] - 127.32) < .5)) b.own = 1;
    // roofs
    const V = r => r.map(p => new THREE.Vector2(p[0], p[1])), holes = b.r.slice(1).map(q => q[0]);
    const cap = (outer, hs, yf, color) => {
      const all = [...outer, ...hs.flat()], s = t.R.length / 3; let fs; try { fs = THREE.ShapeUtils.triangulateShape(V(outer), hs.map(V)); } catch { return; }
      col.set(color); all.forEach((p, i) => { t.R.push(p[0], yf(i, p), p[1]); t.RC.push(col.r, col.g, col.b); });
      for (const f of fs) { const [i, j, k] = f, A = all[i], B = all[j], C = all[k]; const w = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); w > 0 ? t.RI.push(s + i, s + k, s + j) : t.RI.push(s + i, s + j, s + k); }
    };
    if (b.n === 'Glasgow Queen Street') cap(o, holes, () => top, 0x9aa4a8);
    else if (b.i.length) { const no = o.length, slate = pick([0x3c4249, 0x454a50, 0x3a3d45, 0x4a4748], r); cap(o, [...holes, ...b.i], (i) => i < no + holes.flat().length ? top : top + rise, slate); for (const q of b.i) cap(q, [], () => top + rise, 0x55585c); }
    else { cap(o, holes, () => top, b.s === 2 ? 0x7c868e : 0x77787a); const xs = o.map(p => p[0]), zs = o.map(p => p[1]), w = Math.max(...xs) - Math.min(...xs), d = Math.max(...zs) - Math.min(...zs); if (w * d > 260 && b.h > 7) for (let k = 0; k < Math.min(12, w * d / 160); k++) plant.push([X + (r() - .5) * w * .45, top, Z + (r() - .5) * d * .45, 1.4 + r() * 4, .8 + r() * 2, 1.4 + r() * 3]); }
    if (0) cap(o, holes, () => top, b.s === 2 ? 0x66707a : 0x5a5c5e);
  });

  const wm = wallMat(), rm = roofMat(), cm = stoneMat(); cm.side = THREE.DoubleSide; rm.side = THREE.DoubleSide;
  const at = signs(bays, tiles, new Set(SHOPS.filter(q => NAMED.has(q[0]) && q[1] > -10 && q[1] < 90 && (q[2] > 40 && q[2] < 225 || q[1] > 30 && q[2] > -225 && q[2] < -150)).map(q => q[0] + q[1]))); const sm = cityMat(new THREE.MeshStandardMaterial({ map: at, emissiveMap: at, emissive: 0xffffff, emissiveIntensity: .25, transparent: true, alphaTest: .25, roughness: .5, polygonOffset: true, polygonOffsetFactor: -2 }), { key: 'sign' });
  const mk = (o, m, sh) => { const g = new THREE.BufferGeometry(); for (const k in o.a) g.setAttribute(k, new THREE.Float32BufferAttribute(o.a[k], o.n[k])); g.setIndex(o.i); if (!o.a.normal) g.computeVertexNormals(); const x = new THREE.Mesh(g, m); x.castShadow = sh; x.receiveShadow = true; x.matrixAutoUpdate = false; scene.add(x); return x; };
  for (const t of tiles.values()) {
    if (t.I.length) mk({ a: { position: t.P, normal: t.N, aF: t.F, aS: t.S, aT: t.T }, n: { position: 3, normal: 3, aF: 4, aS: 4, aT: 2 }, i: t.I }, wm, true);
    const flat = (P, C, I, m) => { if (!I.length) return; let g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g = g.toNonIndexed(); g.computeVertexNormals(); const x = new THREE.Mesh(g, m); x.castShadow = x.receiveShadow = true; scene.add(x); return [x]; };
    flat(t.R, t.RC, t.RI, rm); const cn = flat(t.C, t.CC, t.CI, cm); if (cn) farShadow(cn, 40, 230);
    if (t.SI.length) farShadow([mk({ a: { position: t.SG, uv: t.SU }, n: { position: 3, uv: 2 }, i: t.SI }, sm, false)], 0, 120);
  }
  // chimneys with clay pots, dormers
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), s = new THREE.Vector3();
  const inst = (geo, mat, n) => { const x = new THREE.InstancedMesh(geo, mat, n); x.castShadow = x.receiveShadow = true; x.frustumCulled = false; scene.add(x); return x; };
  const white = g => { const n = g.attributes.position.count; g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3)); return g; };
  const stack = mergeGeometries([new THREE.BoxGeometry(1, 3.6, 1).translate(0, -.2, 0), new THREE.BoxGeometry(1.08, .22, 1.2).translate(0, 1.6, 0)]);
  const im = inst(white(stack), cm, chim.length); const potList = [];
  chim.forEach((c, i) => { q.setFromAxisAngle(Y, c[3]); im.setMatrixAt(i, M.compose(v.set(c[0], c[1], c[2]), q, s.set(.95, 1, c[4]))); im.setColorAt(i, col.set(c[5] ? 0x8c5040 : 0x9d8a68)); const n = Math.max(2, Math.round(c[4] / .55)); for (let k = 0; k < n; k++) { const f = ((k + .5) / n - .5) * c[4] * .9; potList.push([c[0] + Math.sin(c[3]) * f, c[1] + 2.05, c[2] + Math.cos(c[3]) * f]); } });
  const pm = inst(white(new THREE.CylinderGeometry(.13, .17, .75, 8)), cm, potList.length); q.identity(); potList.forEach((p, i) => { pm.setMatrixAt(i, M.compose(v.set(...p), q, s.set(1, 1, 1))); pm.setColorAt(i, col.set(i % 3 ? 0xb5714c : 0xc9a06e)); });
  const pl = inst(white(new THREE.BoxGeometry(1, 1, 1).translate(0, .5, 0)), cm, Math.max(1, plant.length)); q.setFromAxisAngle(Y, -.2168); plant.forEach((p, i) => { pl.setMatrixAt(i, M.compose(v.set(p[0], p[1], p[2]), q, s.set(p[3], p[4], p[5]))); pl.setColorAt(i, col.set(i % 3 ? 0x8b9094 : 0x5f666b)); });
  const dg = mergeGeometries([new THREE.BoxGeometry(1.5, 1.7, 2.2).translate(0, .95, -.3), new THREE.CylinderGeometry(.01, 1.25, .7, 4, 1).rotateY(Math.PI / 4).scale(1, 1, 1.5).translate(0, 2.15, -.3)]);
  near(im, 260); near(pm, 120); near(pl, 260);
  const dm = inst(white(dg), cm, dorm.length), wg = new THREE.PlaneGeometry(.95, 1.15).translate(0, 1, .83);
  const wm2 = inst(wg, cityMat(new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: .08, emissive: 0xffb060, emissiveIntensity: 0 }), { key: 'dormglass', color: 'fEm=vec3(1.,.66,.36)*.7*uNight*step(.45,h21(floor(vW.xz*.4)));' }), dorm.length);
  dorm.forEach((d, i) => { q.setFromAxisAngle(Y, d[3]); M.compose(v.set(d[0], d[1], d[2]), q, s.set(1, 1, 1)); dm.setMatrixAt(i, M); wm2.setMatrixAt(i, M); dm.setColorAt(i, col.set(0x8d8168)); });
  near(dm, 220); near(wm2, 220);
  return { frontages, tiles: tiles.size };

  function canopy(t, b, top) { const o = b.r[0][0], s = t.R.length / 3, fs = THREE.ShapeUtils.triangulateShape(o.map(p => new THREE.Vector2(...p)), []); o.forEach(p => { t.R.push(p[0], top, p[1]); t.RC.push(.45, .5, .52); }); for (const f of fs) t.RI.push(s + f[0], s + f[1], s + f[2]); }
}
