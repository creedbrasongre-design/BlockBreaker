// ───────── shaders ─────────
const COMMON = `#version 300 es
precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2DArray; precision highp sampler2DArrayShadow;
#define PI 3.14159265
uniform mat4 uVP, uIVP; uniform vec3 uCam, uKeyDir, uKeyCol, uSunDir; uniform vec2 uRes; uniform float uTime, uNight, uUnder, uDay, uDist, uDeep, uRain, uWet, uEye; uniform vec2 uFall; uniform vec3 uAirL, uAirH;
vec3 deepAir(vec3 d){ return mix(uAirL,uAirH,smoothstep(-.35,.45,d.y)); } // the glow that hangs in the Underglow
float hash12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 unproj(vec2 uv,float d){ vec4 p=uIVP*vec4(uv*2.-1.,d*2.-1.,1.); return p.xyz/p.w; }
`;
const SKYFN = `
uniform sampler2D uSky; uniform sampler2D uNoise;
vec2 skyUV(vec3 d){ float e=asin(clamp(d.y,-1.,1.)); return vec2(atan(d.z,d.x)/(2.*PI)+.5,.5+.5*sign(e)*sqrt(abs(e)/(PI*.5))); }
vec3 skyAt(vec3 d){ if(uDeep>.5) return deepAir(d); return textureLod(uSky,skyUV(d),0.).rgb; }
vec3 skyAmb(vec3 n){ if(uDeep>.5) return deepAir(n); vec3 up=textureLod(uSky,vec2(.25,.92),5.).rgb*.5+textureLod(uSky,vec2(.75,.92),5.).rgb*.5; vec3 ho=textureLod(uSky,vec2(atan(n.z,n.x)/(2.*PI)+.5,.62),4.).rgb; vec3 a=mix(ho,up,clamp(n.y*.5+.5,0.,1.)); vec3 bounce=uKeyCol*max(uKeyDir.y,0.)*vec3(.055,.05,.035); return a*(.62+.38*n.y)+bounce*(1.-.6*n.y); }
float cloudCov(vec2 p){ vec2 q=p*.00115+uTime*vec2(.0011,.0004); float a=textureLod(uNoise,q,0.).r, b=textureLod(uNoise,q*3.7+.3,0.).g; return smoothstep(.50,.72,a*.8+b*.26); }
float cloudShade(vec3 w){ if(uKeyDir.y<.03) return 1.; vec2 p=w.xz+uKeyDir.xz/max(uKeyDir.y,.12)*(225.-w.y); return 1.-.72*cloudCov(p); }
`;
const VOLFN = `
uniform sampler3D uVol, uOcc;
vec3 vc(vec3 w){ return vec3(w.x/${W}.,w.z/${W}.,w.y/${H}.); }
vec3 blockCurve(vec3 l){ float m=max(l.r,max(l.g,l.b)); if(m<.01) return vec3(0); m=min(m,1.); return pow(clamp(l/max(l.r,max(l.g,l.b)),0.,1.),vec3(1.45))*(pow(m,2.5)*1.3+pow(m,8.)*1.4); }
`;
const SHADFN = `
uniform sampler2DArrayShadow uShadow; uniform sampler2DArray uShadowRaw; uniform mat4 uSM[3]; uniform vec3 uSMW; uniform float uSMR; uniform int uSoft;
int cascade(vec3 p,float dit,out vec3 c){ for(int i=0;i<3;i++){ c=(uSM[i]*vec4(p,1.)).xyz; vec2 a=abs(c.xy); if(max(a.x,a.y)<.96-dit*.1) { c=c*.5+.5; return i; } } return -1; }
float shadow1(vec3 p){ vec3 c; int i=cascade(p,0.,c); if(i<0) return 1.; return texture(uShadow,vec4(c.xy,float(i),c.z-.0006)); }
float shadowSoft(vec3 p,vec3 n,float ndl,vec2 fc,out float far){ float r=ign(fc); vec3 c; int i=cascade(p,r,c); far=0.; if(i<0){ far=1.; return 1.; }
  float w=uSMW[i], tex=w/uSMR; c=(uSM[i]*vec4(p+n*tex*(1.4+2.*(1.-ndl)),1.)).xyz*.5+.5; float z=c.z-.00025-.0002*float(i), a=r*6.2832, rad=1.3/uSMR, s=0.;
  if(uSoft>0){ float zb=0.,nb=0.; float sr=min(.55/w,.02); for(int k=0;k<6;k++){ float t=(float(k)+.5)/6., an=float(k)*2.4+a; float d=textureLod(uShadowRaw,vec3(c.xy+vec2(cos(an),sin(an))*sqrt(t)*sr,float(i)),0.).r; if(d<z){ zb+=d; nb+=1.; } } if(nb<.5) return 1.; zb/=nb; rad=clamp((z-zb)*400.*.02/w,1.2/uSMR,sr*1.4); }
  int N=uSoft>0?12:6; for(int k=0;k<N;k++){ if(k==4&&(s<.001||s>3.999)) return s*.25; float t=(float(k)+.5)/float(N), an=float(k)*2.4+a; s+=texture(uShadow,vec4(c.xy+vec2(cos(an),sin(an))*sqrt(t)*rad,float(i),z)); } return s/float(N); }
`;
const SH = {};
SH.quad = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*2.; uv=p; gl_Position=vec4(p*2.-1.,1.,1.); }`;
// ── chunk geometry ──
const CHUNKV = `
layout(location=0) in vec3 aP; layout(location=1) in uvec4 aI; layout(location=2) in uvec4 aF; uniform vec3 uOff; uniform float uWave,uGust;
const vec3 NN[7]=vec3[7](vec3(1,0,0),vec3(-1,0,0),vec3(0,1,0),vec3(0,-1,0),vec3(0,0,1),vec3(0,0,-1),vec3(0,1,0));
vec3 wpos; vec2 tuv; vec3 place(){ vec3 l=aP*vec3(1.,2.,1.)/256., p=l+uOff; wpos=p+uCam; uint f=aF.z;
  if((f&1u)==1u) tuv=vec2(aF.xy)/16.; else if(aI.y<2u) tuv=vec2(aI.y==0u?-l.z:l.z,-l.y); else if(aI.y<4u) tuv=l.xz; else tuv=vec2(aI.y==4u?l.x:-l.x,-l.y); if(aI.x==${LAYERS.lava}u){ tuv*=.5; if(aI.y==2u) tuv+=vec2(uTime*.02,sin(uTime*.25)*.12); else tuv.y-=uTime*.11; }
  float g=sin(uTime*.7+wpos.x*.05+wpos.z*.07)*.5+.6; float k=(f&2u)>0u?(1.-tuv.y)*.07:(f&8u)>0u?.017:0.; k*=.55+uGust*1.5;
  if(k>0.) p+=vec3(sin(uTime*1.3+wpos.x*.9+wpos.z*.4+wpos.y*.5),sin(uTime*1.1+wpos.x+wpos.y)*.35,cos(uTime*1.2+wpos.z*.8+wpos.x*.3))*k*g*uWave; if((f&8u)>0u) p+=vec3(sin(uTime*.95+wpos.x*.07+wpos.z*.05),0.,cos(uTime*.8+wpos.z*.08-wpos.x*.04))*(.012+uGust*.05)*uWave; return p; }`;
SH.chunkV = COMMON + CHUNKV + `out vec2 vT; out vec3 vW; flat out uvec3 vI; flat out vec3 vN; void main(){ vec3 p=place(); vT=tuv; vW=wpos; vI=uvec3(aI.x,aI.y,aF.z); vN=NN[aI.y]; gl_Position=uVP*vec4(p,1.); }`;
const GOUT = `layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
void emitG(vec3 alb,float em,vec3 n,float rough,vec3 gn,float mat){ o0=vec4(sqrt(clamp(alb,0.,1.)),em); o1=vec4(n*.5+.5,rough); o2=vec4(gn*.5+.5,mat); }`;
SH.chunkF = COMMON + GOUT + `in vec2 vT; in vec3 vW; flat in uvec3 vI; flat in vec3 vN; uniform sampler2DArray uTex,uNrm; uniform sampler2D uTint; uniform int uCut;
void main(){ vec3 tc=vec3(vT,float(vI.x)); vec4 a=texture(uTex,tc); uint f=vI.z; bool fol=(f&16u)>0u;
  if(uCut==1&&a.a<.5) discard; vec4 m=texture(uNrm,tc); vec3 N=vN;
  if((f&4u)>0u){ vec3 t=textureLod(uTint,vW.xz/${W}.,0.).rgb; t*=t*2.4; a.rgb=mix(a.rgb,a.rgb*t*1.5,uCut==1?1.:a.a); }
  vec3 U,V; if(vI.y<2u){U=vec3(0,0,vI.y==0u?-1.:1.);V=vec3(0,-1,0);} else if(vI.y<4u||vI.y==6u){U=vec3(1,0,0);V=vec3(0,0,1);} else {U=vec3(vI.y==4u?1.:-1.,0,0);V=vec3(0,-1,0);}
  vec2 k=(m.xy*2.-1.); float dist=length(vW-uCam); k*=smoothstep(90.,20.,dist)*(vI.y==6u?0.:1.); vec3 n=normalize(N+U*k.x+V*k.y);
  if(vI.y==6u&&fol) n=normalize(vec3(0,1,0)+.25*vec3(sin(vW.x*3.),0,cos(vW.z*3.)));
  float ma=fract(sin(dot(floor(vW-N*.01),vec3(12.98,78.2,37.7)))*4375.5); if(!fol) a.rgb*=.94+.12*ma;
  emitG(a.rgb,m.a,n,m.z,N,fol?1.:0.); }`;
SH.shadV = COMMON + CHUNKV + `uniform mat4 uLVP; out vec2 vT; flat out uint vL; void main(){ vec3 p=place(); vT=tuv; vL=aI.x; gl_Position=uLVP*vec4(p,1.); }`;
SH.shadF = COMMON + `in vec2 vT; flat in uint vL; uniform sampler2DArray uTex; uniform int uCut; void main(){ if(uCut==1&&texture(uTex,vec3(vT,float(vL))).a<.45) discard; }`;
// ── creatures, particles, items: instanced boxes ──
const BOXV = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec2 aT; layout(location=3) in vec4 m0; layout(location=4) in vec4 m1; layout(location=5) in vec4 m2; layout(location=6) in vec4 iC; layout(location=7) in vec4 iL;
vec3 bp(){ vec4 p=vec4(aP,1.); return vec3(dot(m0,p),dot(m1,p),dot(m2,p)); }`;
SH.boxV = COMMON + BOXV + `out vec2 vT; out vec3 vN; flat out vec4 vC; flat out vec4 vL; void main(){ vT=aT; vC=iC; vL=iL; vec3 s=vec3(dot(m0.xyz,m0.xyz),dot(m1.xyz,m1.xyz),1.); vec3 il=1./vec3(m0.x*m0.x+m1.x*m1.x+m2.x*m2.x,m0.y*m0.y+m1.y*m1.y+m2.y*m2.y,m0.z*m0.z+m1.z*m1.z+m2.z*m2.z); vec3 n=aN*il; vN=normalize(vec3(dot(m0.xyz,n),dot(m1.xyz,n),dot(m2.xyz,n))); if(aN.y>.5) vL.x=iL.y; gl_Position=uVP*vec4(bp(),1.); }`;
SH.boxF = COMMON + GOUT + `in vec2 vT; in vec3 vN; flat in vec4 vC; flat in vec4 vL; uniform sampler2DArray uTex,uNrm; void main(){ vec3 c=vC.rgb; float e=vC.a,r=.85; vec3 n=normalize(vN); if(vL.x>=0.){ vec4 a=texture(uTex,vec3(vT,vL.x)); if(vL.w>.5&&a.a<.5) discard; vec4 m=texture(uNrm,vec3(vT,vL.x)); c=vL.w<.5&&vL.z>.5?mix(a.rgb,a.rgb*c,a.a):vL.z>.5?a.rgb*c:a.rgb; e=max(e,m.a); r=m.z; } emitG(c,e,n,r,n,vL.w>.5?1.:0.); }`;
SH.boxSV = COMMON + BOXV + `uniform mat4 uLVP; void main(){ gl_Position=iL.z<-.5?vec4(2.,2.,2.,1.):uLVP*vec4(bp(),1.); }`;
SH.boxSF = COMMON + `void main(){}`;
// ── sky: single scattering through a real atmosphere profile, into a small lookup ──
SH.sky = COMMON + `in vec2 uv; out vec4 o;
const vec3 RB=vec3(5.8,13.5,33.1)*1e-6, OZ=vec3(.65,1.881,.085)*1e-6; const float MB=5e-6, RG=6360e3, RA=6460e3;
float isect(vec3 p,vec3 d,float r){ float b=dot(p,d), c=dot(p,p)-r*r, h=b*b-c; if(h<0.) return -1.; h=sqrt(h); float a=-b-h; return a>0.?a:-b+h; }
vec2 dens(float h){ return vec2(exp(-h/8000.),exp(-h/1200.)); }
vec3 scat(vec3 d,vec3 L,float I){ vec3 p=vec3(0,RG+300.,0); float t=isect(p,d,RA), g=isect(p,d,RG); if(d.y<0.&&g>0.) t=min(t,g); float ds=t/18.; vec3 R=vec3(0),M=vec3(0); vec2 od=vec2(0); float oz=0.;
 for(int i=0;i<18;i++){ vec3 q=p+d*ds*(float(i)+.5); float h=length(q)-RG; vec2 dn=dens(h)*ds; od+=dn; oz+=max(0.,1.-abs(h-25000.)/15000.)*ds; if(isect(q,L,RG)>0.&&dot(q,L)<0.) continue; float tl=isect(q,L,RA)/6.; vec2 ol=vec2(0); float o2=0.; for(int j=0;j<6;j++){ float hh=length(q+L*tl*(float(j)+.5))-RG; ol+=dens(hh)*tl; o2+=max(0.,1.-abs(hh-25000.)/15000.)*tl; } vec3 T=exp(-(RB*(od.x+ol.x)+MB*1.1*(od.y+ol.y)+OZ*(oz+o2))); R+=T*dn.x; M+=T*dn.y; }
 float mu=dot(d,L), g1=.76, g2=g1*g1; float pr=3./(16.*PI)*(1.+mu*mu), pm=3./(8.*PI)*((1.-g2)*(1.+mu*mu))/((2.+g2)*pow(1.+g2-2.*g1*mu,1.5)); return I*(R*RB*pr*1.35+M*MB*pm); }
void main(){ float az=(uv.x-.5)*2.*PI, v=uv.y*2.-1., e=sign(v)*v*v*PI*.5; float below=e<0.?1.:0.; float ee=max(e,.0); vec3 d=vec3(cos(az)*cos(ee),sin(ee),sin(az)*cos(ee)); vec3 c=scat(d,uSunDir,22.)+scat(d,-uSunDir,.10)*vec3(.7,.85,1.2);
 float up=max(d.y,0.); c+=mix(vec3(.010,.015,.032),vec3(.004,.007,.020),sqrt(up))*uNight; float su=smoothstep(-.02,.45,uSunDir.y); c+=vec3(.26,.48,.84)*su*(.75*exp(-up*4.5)+.14); if(below>.5) c*=mix(1.,.42,smoothstep(0.,.5,-e)); c=mix(c,(vec3(lum(c))*.42+vec3(.010,.012,.016)*uDay)*vec3(.86,.94,1.05),uRain*.88); o=vec4(c,1.); }`;
// ── clouds + aurora, quarter resolution ──
SH.cloud = COMMON + SKYFN + `in vec2 uv; out vec4 o; uniform sampler2D uDepth; uniform int uSteps;
float dn(vec3 p){ float h=(p.y-205.)/58.; if(h<0.||h>1.) return 0.; vec2 q=p.xz*.00115+uTime*vec2(.0011,.0004); float a=textureLod(uNoise,q,0.).r, b=textureLod(uNoise,q*3.7+.3+h*.03,0.).g, c=textureLod(uNoise,q*13.+vec2(h*.4,-h*.3)+uTime*.002,0.).b; float s=a*.8+b*.26-.50+uRain*.42-abs(h-.32)*.27; return clamp((s-c*.10+.03)*7.,0.,1.); }
void main(){ vec3 d=normalize(unproj(uv,1.)); o=vec4(0,0,0,1); if(d.y<.015) return; { vec2 e=2.5/vec2(textureSize(uDepth,0))*2.; if(max(max(textureLod(uDepth,uv+e,0.).r,textureLod(uDepth,uv-e,0.).r),max(textureLod(uDepth,uv+vec2(e.x,-e.y),0.).r,textureLod(uDepth,uv+vec2(-e.x,e.y),0.).r))<1.&&textureLod(uDepth,uv,0.).r<1.) return; } const float BM[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.); ivec2 bq=ivec2(gl_FragCoord.xy)&3; float j=(BM[bq.x+bq.y*4]+.5)/16.; vec3 col=vec3(0); float T=1.;
 float t0=(205.-uCam.y)/d.y, t1=(263.-uCam.y)/d.y; float far=2600.; if(t0<far){ float st=min(t1-t0,420.)/float(uSteps); float mu=dot(d,uKeyDir); float ph=mix(.9,2.6,pow(max(mu,0.),6.))+3.*pow(max(mu,0.),40.); vec3 amb=skyAmb(vec3(0,1,0))*1.35;
  for(int i=0;i<uSteps;i++){ float t=t0+st*(float(i)+j); vec3 p=uCam+d*t; float s=dn(p); if(s<=.01) continue; float l=dn(p+uKeyDir*12.)*12.+dn(p+uKeyDir*34.)*26.; float be=exp(-l*.055)*.85+exp(-l*.012)*.15; float h=(p.y-205.)/58.; vec3 L=uKeyCol*be*ph*.34+amb*(.45+.6*h); float a=1.-exp(-s*st*.05); col+=T*a*L; T*=1.-a; if(T<.03) break; }
  float fz=smoothstep(far,far*.25,t0); vec3 hz=skyAt(d); col=mix(hz*(1.-T),col,fz); T=mix(1.,T,smoothstep(far,far*.6,t0)); float hb=smoothstep(.015,.13,d.y); col*=hb; T=mix(1.,T,hb); }
 if(uNight>.2&&uSteps>8){ vec3 au=vec3(0); for(int i=0;i<14;i++){ float hh=260.+float(i)*22.+j*22.; vec3 p=d*(hh/d.y)*.0011; if(length(p.xz)>3.5) break; float n=textureLod(uNoise,p.xz*.11+vec2(uTime*.0016,3.),0.).r, r=1.-abs(n-.5)*2.; float s=pow(r,26.)*smoothstep(.35,.75,textureLod(uNoise,p.xz*.05+.6,0.).g); s*=.6+.6*textureLod(uNoise,p.xz*1.3+uTime*.01,0.).b; float k=float(i)/14.; au+=mix(vec3(.08,1.,.55),vec3(.5,.18,.95),k)*s*exp(-k*2.2); } col+=T*au*.075*uNight*smoothstep(.02,.3,d.y); }
 o=vec4(col,T); }`;
// ── deferred lighting ──
SH.light = COMMON + SKYFN + VOLFN + SHADFN + `in vec2 uv; out vec4 o; uniform sampler2D g0,g1,g2,uDepth,uCloud; uniform int uLN,uTrace; uniform vec4 uLP[10]; uniform vec3 uLC[10]; uniform float uBase,uVoid;
float ggx(vec3 n,vec3 v,vec3 l,float r){ vec3 h=normalize(v+l); float a=r*r,a2=a*a,nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),.05),d=nh*nh*(a2-1.)+1.; float k=(r+1.)*(r+1.)/8.; float F=.04+.96*pow(1.-max(dot(v,h),0.),5.); return min(a2/(PI*d*d)*F/(4.*(nl*(1.-k)+k)*(nv*(1.-k)+k))*nl,14.); }
bool blocked(vec3 a,vec3 b){ vec3 d=b-a; ivec3 c=ivec3(floor(a)), e=ivec3(floor(b)), s=ivec3(sign(d)); vec3 iv=1./max(abs(d),vec3(1e-5)); vec3 t=(vec3(s)*(vec3(c)-a)+vec3(s)*.5+.5)*iv; for(int i=0;i<30;i++){ if(c==e) return false; if(t.x<t.y&&t.x<t.z){ if(t.x>1.) return false; c.x+=s.x; t.x+=iv.x; } else if(t.y<t.z){ if(t.y>1.) return false; c.y+=s.y; t.y+=iv.y; } else { if(t.z>1.) return false; c.z+=s.z; t.z+=iv.z; } if(c==e||c.y<0||c.y>=${H}) return false; ivec2 q=(c.xz%${W}+${W})%${W}; if(texelFetch(uOcc,ivec3(q,c.y),0).r<.5) return true; } return false; }
vec3 stars(vec3 d){ vec3 q=d*190.; vec3 c=floor(q); float h=hash12(c.xy+c.z*31.7); vec3 r=vec3(0); if(h>.9875){ vec3 f=fract(q)-.5; float tw=.65+.35*sin(uTime*2.3+h*4000.); r=mix(vec3(.65,.78,1.),vec3(1.,.82,.6),fract(h*917.))*smoothstep(.42,.0,length(f))*tw*pow(fract(h*331.),2.)*1.3; } float m=exp(-pow(abs(dot(d,normalize(vec3(.4,.55,-.73)))+.06*sin(d.x*7.))*4.2,2.)); float n=textureLod(uNoise,d.xz*.33+.1,0.).g; r+=vec3(.040,.045,.072)*m*(.35+n)*.9; return r; }
float caustic(vec3 w){ vec2 p=w.xz*.55+uKeyDir.xz*(float(${SEA}+1)-w.y)*.5; float a=0.; for(int i=0;i<3;i++){ float f=float(i); p=mat2(.8,.6,-.6,.8)*p*1.25; a+=abs(sin(p.x+uTime*(.9+f*.3)+sin(p.y*1.3+uTime*.7))+sin(p.y+uTime*.8)); } return pow(max(0.,1.35-a/3.),4.)*1.6; }
void main(){ float dz=textureLod(uDepth,uv,0.).r; vec3 P=unproj(uv,dz); vec3 V=normalize(P);
 if(dz>=1.&&uDeep>.5){ o=vec4(deepAir(V),0.); return; }
 if(dz>=1.&&(uVoid>.75||(uVoid>.25&&V.y<(uVoid-.5)*1.5))){ o=vec4(vec3(.0015),1.); return; }
 if(dz>=1.){ vec3 c=skyAt(normalize(vec3(V.x,max(V.y,.015),V.z))); float mu=dot(V,uSunDir); vec4 cl=textureLod(uCloud,uv,0.); if(V.y>0.) c+=stars(V)*uNight*smoothstep(0.,.25,V.y);
   float hor=smoothstep(-.02,.02,V.y); c+=vec3(1.,.86,.66)*(smoothstep(.99955,.99972,mu)*160.*uDay*(1.-uRain))*hor*mix(vec3(1.,.35,.1),vec3(1.),smoothstep(0.,.25,uSunDir.y));
   vec3 md=-uSunDir; float mm=dot(V,md); if(mm>.9988&&V.y>-.02){ vec3 a=normalize(cross(md,vec3(0,1,0))),b=cross(a,md); vec2 q=vec2(dot(V,a),dot(V,b))/.044; float rr=dot(q,q); if(rr<1.){ float cr=textureLod(uNoise,q*.12+.4,0.).g; vec3 n=vec3(q,sqrt(1.-rr)); float ph=clamp(dot(n,normalize(vec3(-.55,.25,.8)))*1.5,0.02,1.); c+=vec3(.95,.97,1.)*2.6*ph*(.55+.65*cr)*uNight*smoothstep(1.,.93,rr); } } c+=vec3(.25,.33,.5)*pow(max(mm,0.),420.)*.35*uNight*hor;
   c=c*cl.a+cl.rgb; o=vec4(c,0.); return; }
 vec4 a=textureLod(g0,uv,0.),b=textureLod(g1,uv,0.),c=textureLod(g2,uv,0.); vec3 alb=a.rgb*a.rgb, n=normalize(b.xyz*2.-1.), gn=normalize(c.xyz*2.-1.); float em=a.a*1.6, ro=max(b.a,.06), fol=c.a; bool farL=fol>.15&&fol<.5; if(farL) fol=0.; vec3 w=P+uCam; vec3 v=-V;
 vec3 sp=w+gn*.5*(1.-fol*.6); float oc=textureLod(uOcc,vc(sp),0.).r; vec4 l=textureLod(uVol,vc(sp),0.)/max(oc,.09); l=clamp(l,0.,1.); float ao=mix(.16,1.,oc*oc*(3.-2.*oc)); if(w.y>${H}.||farL) { l=vec4(0,0,0,1); ao=1.; }
 float sk=pow(l.a,2.1); vec3 amb=skyAmb(n)*sk*ao*1.12; if(uDeep>.5) amb=deepAir(n)*ao*2.8+vec3(.016,.016,.026)*ao; float ndl=dot(n,uKeyDir), gl=dot(gn,uKeyDir); float far,sh=1.; vec3 dir=vec3(0);
 if((gl>0.||fol>.5)&&l.a>.01){ sh=shadowSoft(P,gn,clamp(gl,0.,1.),gl_FragCoord.xy,far); if(far>.5) sh=smoothstep(.86,1.,l.a); sh*=cloudShade(w);
   float df=max(ndl,0.); float tr=0.; if(fol>.5){ df=.35+.4*max(ndl,0.); tr=pow(max(dot(-v,uKeyDir),0.),5.)*1.5; } vec3 sun=uKeyCol*sh; bool wet=!farL&&w.y<float(${SEA})+.88&&uUnder>-.5&&l.a<.985; if(wet){ float dep=float(${SEA})+.88-w.y; sun*=exp(-dep*vec3(.30,.085,.065))*(.55+caustic(w)); }
   dir=alb/PI*sun*(df+tr*(alb*1.6+.2))*3.1416*.34; if(fol<.5) dir+=sun*ggx(n,v,uKeyDir,ro)*.6; }
 vec3 bl=blockCurve(l.rgb)*mix(1.,ao,.6); if(uWet>.01&&fol<.5&&!farL&&uDeep<.5){ float wt=uWet*smoothstep(.88,1.,l.a)*smoothstep(.2,.9,gn.y), pd=smoothstep(.46,.62,textureLod(uNoise,w.xz*.045,0.).r*.7+textureLod(uNoise,w.xz*.31,0.).g*.35); alb*=1.-.34*wt; vec3 rn=normalize(mix(n,gn,.75*pd)); float fr=.03+.75*pow(1.-max(dot(rn,v),0.),5.); vec3 rd=reflect(V,rn); rd.y=abs(rd.y); dir+=skyAt(rd)*fr*wt*(.35+pd*.9)*sk; ro=mix(ro,.2,wt*.6); } vec3 r=alb*(amb+bl*uBase+vec3(.0022,.0026,.0036)*ao+vec3(.10,.115,.13)*uEye*ao)+dir;
 float jt=ign(gl_FragCoord.xy+17.); for(int i=0;i<uLN;i++){ vec3 L=uLP[i].xyz-P; float d=length(L), R=uLP[i].w; if(d>R) continue; vec3 ld=L/d; float nl=mix(max(dot(n,ld),0.),.55,fol); if(nl<=0.&&fol<.5) continue; if(uTrace>0&&dot(gn,ld)>-.05||fol>.5){ vec3 jo=(vec3(jt,fract(jt*7.13),fract(jt*3.7))-.5)*.22; if(uTrace>0&&blocked(w+gn*.03+ld*.02,uLP[i].xyz+uCam+jo)) continue; }
   float at=pow(1.-pow(d/R,2.),2.)/(1.+d*d*.42); r+=uLC[i]*at*(alb*nl+ggx(n,v,ld,max(ro,.12))*.35*(1.-fol)); }
 // soft environment sheen on polished blocks
 if(ro<.4){ vec3 rd=reflect(V,n); float f=.04+.6*pow(1.-max(dot(n,v),0.),5.); r+=(textureLod(uSky,skyUV(rd),2.+ro*6.).rgb*sk+bl*.5)*f*(1.-ro*2.); }
 r+=alb*em*em*vec3(5.2)+alb*em*.6; o=vec4(r,1.); }`;
// ── water and glass ──
SH.waterV = COMMON + CHUNKV + `out vec3 vP; out vec2 vT; flat out uvec3 vI; flat out vec3 vN; void main(){ vec3 p=place(); vT=tuv; vP=p; vI=uvec3(aI.x,aI.y,aF.z); vN=NN[aI.y]; gl_Position=uVP*vec4(p,1.); }`;
SH.waterF = COMMON + SKYFN + VOLFN + SHADFN + `in vec3 vP; in vec2 vT; flat in uvec3 vI; flat in vec3 vN; out vec4 o; uniform sampler2D uHdr,uDepth; uniform sampler2DArray uTex; uniform int uSSR;
float wh(vec2 p){ float t=uTime; float s=0.; s+=sin(dot(p,vec2(.62,.34))+t*1.1)*.5; s+=sin(dot(p,vec2(-.41,.93))*1.3+t*1.35)*.32; s+=sin(dot(p,vec2(1.7,-1.1))+t*1.9)*.16; s+=(textureLod(uNoise,p*.021+t*.006,0.).g+textureLod(uNoise,p*.034-t*.008,0.).b-1.)*1.7; return s; }
void main(){ vec3 V=normalize(vP), w=vP+uCam; vec2 suv=gl_FragCoord.xy/uRes; vec3 n=vN; if(!gl_FrontFacing) n=-n; float dist=length(vP);
 vec3 sp=w+vN*.4; float oc=textureLod(uOcc,vc(sp),0.).r; vec4 l=clamp(textureLod(uVol,vc(sp),0.)/max(oc,.09),0.,1.); float sk=pow(l.a,2.1); vec3 bl=blockCurve(l.rgb);
 if((vI.z&64u)>0u){ vec4 t=texture(uTex,vec3(vT,float(vI.x))); vec3 bg=textureLod(uHdr,suv+n.xz*.004,0.).rgb; float sh=shadow1(vP+vN*.05); if((vI.z&128u)>0u&&uUnder<.5){ vec2 q=suv+vec2(sin(suv.y*60.+uTime*1.3),cos(suv.x*52.+uTime*1.1))*.0012; float dd=textureLod(uDepth,q,0.).r, tw=dd>=1.?40.:max(length(unproj(q,dd))-dist-1.,0.); vec3 fw=w-vN*1.5; float fo=textureLod(uOcc,vc(fw),0.).r; vec4 fl=clamp(textureLod(uVol,vc(fw),0.)/max(fo,.09),0.,1.); float fs=pow(fl.a,1.6); vec3 aw=exp(-tw*vec3(.36,.095,.075)); bg=textureLod(uHdr,q,0.).rgb*aw+vec3(.012,.115,.125)*(skyAmb(vec3(0,1,0))*fs*1.1+uKeyCol*fs*max(uKeyDir.y,0.)*.16+blockCurve(fl.rgb)*.7)*(1.-aw); } vec3 lit=t.rgb*(skyAmb(n)*sk+bl+uKeyCol*sh*max(dot(n,uKeyDir),0.)*.34); vec3 c=mix(bg*mix(vec3(1),t.rgb*1.25,.92),lit,smoothstep(.45,1.,t.a)); vec3 rd=reflect(V,n); float f=.04+.8*pow(1.-max(dot(n,-V),0.),5.); c+=skyAt(rd)*sk*f+uKeyCol*sh*pow(max(dot(rd,uKeyDir),0.),900.)*8.; o=vec4(c,1.); return; }
 bool top=vI.y==2u, run=(vI.z&128u)>0u; if(top&&!gl_FrontFacing&&uUnder<.5) discard; float slope=0.; vec3 gn=vec3(0,1,0); if(top&&run){ gn=normalize(cross(dFdx(vP),dFdy(vP))); if(gn.y<0.) gn=-gn; if(!(gn.y>.05)) gn=vec3(0,1,0); slope=length(gn.xz); } if(top){ float e=.12, fl=smoothstep(110.,8.,dist); vec2 p=w.xz-gn.xz*uTime*2.6; float h0=wh(p); vec2 g=vec2(wh(p+vec2(e,0))-h0,wh(p+vec2(0,e))-h0)/e; vec3 k=normalize(vec3(-g.x*.085*mix(.35,1.,fl),1.,-g.y*.085*mix(.35,1.,fl))+vec3(gn.x,0.,gn.z)*1.6); n=gl_FrontFacing?k:-k; }
 else { vec3 a=abs(vN.x)>.5?vec3(0,0,1):vec3(1,0,0), b=abs(vN.y)>.5?vec3(0,0,1):vec3(0,1,0); vec2 p=vec2(dot(w,a),dot(w,b)+(run?uTime*3.2:0.)); float e=.12,h0=wh(p); n=normalize(n-(a*(wh(p+vec2(e,0))-h0)+b*(wh(p+vec2(0,e))-h0))/e*.07); }
 float d0=textureLod(uDepth,suv,0.).r; float zb=length(unproj(suv,d0)), th=max(zb-dist,0.); vec2 ru=suv+n.xz*.045*min(th*.35,1.)/(1.+dist*.06); float d1=textureLod(uDepth,ru,0.).r; float z1=length(unproj(ru,d1)); if(z1<dist||ru.x<0.||ru.x>1.||ru.y<0.||ru.y>1.){ ru=suv; z1=zb; d1=d0; } vec3 bg=textureLod(uHdr,ru,0.).rgb; th=d1>=1.?40.:max(z1-dist,0.);
 float sh=shadow1(vP+vec3(0,.06,0)); if(dist>uSMW.z*.45) sh=smoothstep(.86,1.,l.a); sh*=cloudShade(w);
 if(uUnder>.5){ vec3 rd=refract(V,n,1.33); float tir=dot(rd,rd)<.01?1.:0.; vec3 up=mix(d0>=1.?skyAt(rd):bg,vec3(.02,.14,.17)*((uKeyCol*.12+skyAmb(vec3(0,1,0)))*sk+bl*.8),max(tir,.12)); up+=uKeyCol*sh*pow(max(dot(rd,uKeyDir),0.),300.)*3.*(1.-tir); o=vec4(up,1.); return; }
 if(run) th+=1.1; vec3 ab=exp(-th*vec3(.36,.095,.075)); vec3 sc=vec3(.008,.125,.150)*(skyAmb(vec3(0,1,0))*sk*1.1+uKeyCol*sh*max(uKeyDir.y,0.)*.16+bl*.7); vec3 c=bg*ab+sc*(1.-ab);
 vec3 rd=reflect(V,n); if(rd.y<.02) rd=normalize(vec3(rd.x,.02+abs(rd.y)*.3,rd.z)); float f=(.02+.98*pow(1.-clamp(dot(n,-V),0.,1.),5.))*(top?1.:.3); vec3 rf=skyAt(rd); { float cc=cloudCov(w.xz+rd.xz/max(rd.y,.06)*190.)*smoothstep(.03,.2,rd.y); rf=mix(rf,uKeyCol*.30+skyAmb(vec3(0,1,0))*.7,cc*.75); } rf*=max(sk,.0); rf+=bl*.25;
 if(uSSR>0&&f>.03){ float j=ign(gl_FragCoord.xy); float t=.25+j*.3, st=.35; vec3 q; float hit=0.; vec2 hu; for(int i=0;i<uSSR;i++){ q=vP+rd*t; vec4 cp=uVP*vec4(q,1.); if(cp.w<.05) break; vec3 s=cp.xyz/cp.w*.5+.5; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.) break; float dd=textureLod(uDepth,s.xy,0.).r; if(dd<1.){ float zz=length(unproj(s.xy,dd)), zq=length(q); if(zq>zz&&zq-zz<st*2.5+.5){ float lo=t-st,hi=t; for(int k=0;k<5;k++){ float m=(lo+hi)*.5; vec4 cm=uVP*vec4(vP+rd*m,1.); vec2 mu=cm.xy/cm.w*.5+.5; float mz=length(unproj(mu,textureLod(uDepth,mu,0.).r)); if(length(vP+rd*m)>mz) hi=m; else lo=m; hu=mu; } hit=1.; break; } } t+=st; st*=1.14; } if(hit>.5){ vec2 ed=smoothstep(vec2(0),vec2(.12),hu)*smoothstep(vec2(0),vec2(.12),1.-hu); rf=mix(rf,textureLod(uHdr,hu,0.).rgb,ed.x*ed.y); } }
 c=mix(c,rf,f); { vec3 h=normalize(uKeyDir-V); float a=.0016, nh=max(dot(n,h),0.); float D=a/(PI*pow(nh*nh*(a-1.)+1.,2.)); c+=uKeyCol*sh*min(D,260.)*(.02+.98*pow(1.-max(dot(-V,h),0.),5.))*.32; }
 if(top){ float fo=smoothstep(.55,.0,th+textureLod(uNoise,w.xz*.09+uTime*.012,0.).b*.7-.25+sin(uTime*1.2+w.x*.7+w.z*.5)*.06); if(run) fo=fo*.35+smoothstep(.10,.55,slope)*smoothstep(.35,.75,textureLod(uNoise,(w.xz-gn.xz*uTime*2.6)*.13,0.).b)*.9; c=mix(c,(skyAmb(vec3(0,1,0))*sk+uKeyCol*sh*.3+bl)*.85,min(fo,1.)*.55); }
 if(!top&&run&&abs(vN.y)<.5){ vec2 q=vec2(dot(w,vec3(abs(vN.z),0.,abs(vN.x))),w.y+uTime*6.5); float s1=textureLod(uNoise,q*vec2(.31,.035),0.).g, s2=textureLod(uNoise,q*vec2(.9,.07)+.4,0.).r; c=mix(c,(skyAmb(vec3(0,1,0))*sk+uKeyCol*sh*.32+bl)*1.05,clamp(smoothstep(.34,.66,s1*.6+s2*.45)*.85,0.,.9)); }
 o=vec4(c,1.); }`;
// ── volumetric light: sun shafts and lantern glow in the air ──
SH.vol = COMMON + SKYFN + VOLFN + SHADFN + `in vec2 uv; out vec4 o; uniform sampler2D uDepth; uniform int uSteps; uniform float uMist; uniform vec4 uLP[10]; uniform vec3 uLC[10]; uniform int uLN;
const float BM[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
void main(){ float dz=textureLod(uDepth,uv,0.).r; vec3 P=unproj(uv,dz); float D=length(P); vec3 V=P/D; ivec2 q=ivec2(gl_FragCoord.xy)&3; float j=(BM[q.x+q.y*4]+.5)/16.; float L=min(D,uUnder>.5?42.:110.); vec3 S=vec3(0); float T=1.; float mu=dot(V,uKeyDir), g=.72, pm=(1.-g*g)/(4.*PI*pow(1.+g*g-2.*g*mu,1.5)); vec3 amb=skyAmb(vec3(0,1,0)); float pt=0.;
 for(int i=0;i<uSteps;i++){ float f0=(float(i)+j)/float(uSteps); float t=L*f0*f0*.75+L*f0*.25; float dt=t-pt; pt=t; vec3 p=V*t, w=p+uCam; vec4 l=textureLod(uVol,vc(w),0.); if(w.y>=${H}.) l=vec4(0,0,0,1); float sh=shadow1(p)*(uKeyDir.y>.0?1.:0.); if(t>uSMW.z*.46) sh=step(.9,l.a);
  float de; vec3 al=vec3(1.); if(uUnder>.5){ de=.055; sh*=.6+textureLod(uNoise,(w.xz+uKeyDir.xz/max(uKeyDir.y,.2)*(39.-w.y))*.05+uTime*.01,0.).b*1.1; al=vec3(.16,.75,.85); } else { float m=exp(-max(w.y-36.,0.)*.055); float nn=textureLod(uNoise,w.xz*.006+vec2(uTime*.002,w.y*.012),0.).g; de=.0016+uMist*m*(.25+1.5*nn*nn); if(l.a<.4) de+=.006*(1.-l.a*2.5); }
  vec3 s=uKeyCol*sh*(pm*.95+.03)*al+amb*pow(l.a,2.)*.30*al+blockCurve(l.rgb)*.30; for(int k=0;k<uLN&&k<4;k++){ vec3 d=uLP[k].xyz-p; float dd=dot(d,d); s+=uLC[k]*.05/(1.+dd*2.5)*step(dd,uLP[k].w*uLP[k].w); }
  float a=1.-exp(-de*dt); S+=T*a*s*1.9; T*=1.-a; }
 if(uUnder>.5) T*=exp(-max(D-L,0.)*.1); o=vec4(S,T); }`;
SH.volBlur = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn,uDepth; void main(){ vec2 px=1./vec2(textureSize(uIn,0)); float d=length(unproj(uv,textureLod(uDepth,uv,0.).r)); vec4 s=vec4(0); float ws=0.; for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ vec2 q=uv+(vec2(x,y)+.0)*px; float e=length(unproj(q,textureLod(uDepth,q,0.).r)); float w=exp(-abs(min(d,200.)-min(e,200.))/(1.+.08*d)*1.5)+1e-4; s+=textureLod(uIn,q,0.)*w; ws+=w; } o=s/ws; }`;
SH.cblur = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn; void main(){ vec2 px=1./vec2(textureSize(uIn,0)); vec4 s=vec4(0); for(int y=-2;y<2;y++) for(int x=-2;x<2;x++) s+=textureLod(uIn,uv+vec2(x,y)*px,0.); o=s/16.; }`;
SH.down = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn; uniform float uFirst; vec3 s(vec2 d){ vec3 c=textureLod(uIn,uv+d/vec2(textureSize(uIn,0)),0.).rgb; if(uFirst>.5){ c=min(c,vec3(60.)); c/=1.+lum(c)*.12; } return c; }
void main(){ vec3 a=s(vec2(0)); vec3 b=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 c=s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)); vec3 d=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)); vec3 r=a*.125+b*.125+c*.0625+d*.03125; if(any(isnan(r))||any(isinf(r))) r=vec3(0); o=vec4(max(r,0.),1.); }`;
SH.up = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn; void main(){ vec2 p=1./vec2(textureSize(uIn,0)); vec3 c=vec3(0); for(int y=-1;y<2;y++) for(int x=-1;x<2;x++) c+=textureLod(uIn,uv+vec2(x,y)*p,0.).rgb*float((2-abs(x))*(2-abs(y)))/16.; o=vec4(c,1.); }`;
SH.expo = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn,uPrev; uniform float uDt; void main(){ float s=0.,w=0.; for(int y=0;y<8;y++) for(int x=0;x<8;x++){ vec2 p=(vec2(x,y)+.5)/8.; float k=exp(-dot(p-.5,p-.5)*3.); s+=log(max(lum(textureLod(uIn,p,0.).rgb),1e-4))*k; w+=k; } float L=exp(s/w); float e=clamp(.20/pow(L+.012,.74),.32,2.05); float p=texelFetch(uPrev,ivec2(0),0).r; if(!(p>0.)||uDt<0.) p=e; o=vec4(mix(p,e,1.-exp(-max(uDt,0.)*(e<p?2.6:1.1))),L,0.,1.); }`;
SH.comp = COMMON + SKYFN + VOLFN + `in vec2 uv; out vec4 o; uniform sampler2D uHdr,uDepth,uVolT,uBloom,uExp; uniform float uHurt,uFlash,uGain,uVoid; uniform vec2 uSunUV;
vec3 aces(vec3 c){ c=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*c; vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081; c=a/b; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
void main(){ vec2 q=uv; if(uUnder>.5) q+=vec2(sin(uv.y*18.+uTime*1.7),cos(uv.x*15.+uTime*1.4))*.0022; vec3 c=textureLod(uHdr,q,0.).rgb; float dz=textureLod(uDepth,q,0.).r; vec3 P=unproj(q,dz); float D=length(P); vec3 V=P/D;
 if(dz<1.&&uUnder<.5){ float hgt=clamp((P.y+uCam.y-50.)/90.,0.,1.); float f=uDeep>.5?1.-exp(-pow(D/125.,1.7)):1.-exp(-pow(D/(mix(400.,560.,hgt)*(1.-uRain*.62-uFall.y*.2)),1.3)); f=max(f,smoothstep(uDist*.62,uDist*.96,length(P.xz))); vec3 hv=normalize(vec3(V.x,max(V.y,.015),V.z)); vec3 fc=uVoid>.55?vec3(.0015):skyAt(hv); c=mix(c,fc,clamp(f,0.,1.)); }
 vec4 v=textureLod(uVolT,q,0.); c=c*v.a+v.rgb;
 if(uFall.x+uFall.y>.02&&uUnder<.5&&uDeep<.5){ float hl=max(length(V.xz),.05), az=atan(V.z,V.x)/(2.*PI)+.5, steep=smoothstep(.08,.4,hl), rA=0., sA=0.; for(int i=0;i<6;i++){ float fi=float(i), d=1.5*pow(1.72,fi); vec3 q=V*(d/hl); if(length(q)>D) break; vec3 wq=q+uCam; float op=wq.y>${H}.-2.?1.:textureLod(uVol,vc(wq),0.).a; if(op<.86) continue;
   float n=floor(34.*pow(1.38,fi)), cu=az*n, id=floor(cu), h1=hash12(vec2(id,fi*17.+3.)), wd=6.2832*d/n; float px=max(.012,d*.0016);
   if(uFall.x>.02){ float yy=wq.y/3.4+uTime*(5.2+h1*1.4)+h1*31., k=floor(yy), s=fract(yy), h2=hash12(vec2(id+k*7.,fi+k)); float x=(fract(cu)-.5+(h2-.5)*.7)*wd; rA+=step(1.-uFall.x*.8,h2+.1)*smoothstep(px*1.8,0.,abs(x))*smoothstep(0.,.08,s)*smoothstep(.62,.2,s)*(1.-fi*.09); }
   if(uFall.y>.02){ float yy=wq.y/1.1+uTime*(.95+h1*.5)+h1*19., k=floor(yy), s=fract(yy)-.5, h2=hash12(vec2(id*3.+k*5.,fi+k)); float x=(fract(cu)-.5+(h2-.5)*.6)*wd+sin(uTime*1.3+h2*40.)*.12; rA+=0.; sA+=step(1.-uFall.y*.75,h2+.05)*smoothstep(.055+px*2.,.02,length(vec2(x,(s+(h1-.5)*.4)*1.1))); } }
   vec3 sk=skyAmb(vec3(0,1,0)); c=mix(c,sk*1.5+vec3(.006,.008,.011),min(rA*.30,.6)*steep); c=mix(c,sk*2.4+vec3(.012),min(sA*.85,1.)*steep); }
 vec3 b=textureLod(uBloom,uv,0.).rgb; c=mix(c,b,.085)+b*.035; float e=texelFetch(uExp,ivec2(0),0).r*uGain; c*=e;
 vec2 r=uv-.5; c*=1.-dot(r,r)*.55; c=aces(c*1.12); float g=lum(c); c=pow(c,vec3(1./2.2)); { float mx=max(c.r,max(c.g,c.b)), mn=min(c.r,min(c.g,c.b)), st=mx-mn, l=dot(c,vec3(.299,.587,.114)); c=mix(vec3(l),c,1.16+.34*(1.-st)*smoothstep(.02,.25,mx)); c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.16); }
 c=mix(c,vec3(.5,.02,.05),uHurt*smoothstep(.15,.75,length(r))); c=mix(c,vec3(1.,.96,.84),uFlash); c+=(hash12(gl_FragCoord.xy+fract(uTime)*61.)-.5)/255.; o=vec4(c,lum(c)); }`;
SH.fxaa = COMMON + `in vec2 uv; out vec4 o; uniform sampler2D uIn; vec4 t(vec2 p){ return textureLod(uIn,p,0.); }
void main(){ vec2 p=1./vec2(textureSize(uIn,0)); vec4 m=t(uv); float a=t(uv+vec2(-1,-1)*p).a,b=t(uv+vec2(1,-1)*p).a,c=t(uv+vec2(-1,1)*p).a,d=t(uv+vec2(1,1)*p).a; float mn=min(m.a,min(min(a,b),min(c,d))),mx=max(m.a,max(max(a,b),max(c,d))); if(mx-mn<max(.035,mx*.09)){ vec3 bl=(t(uv+vec2(1,0)*p).rgb+t(uv-vec2(1,0)*p).rgb+t(uv+vec2(0,1)*p).rgb+t(uv-vec2(0,1)*p).rgb)*.25; o=vec4(clamp(m.rgb+(m.rgb-bl)*.22,0.,1.),1.); return; }
 vec2 dir=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float rd=max((a+b+c+d)*.03125,.0078); dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+rd),-8.,8.)*p; vec3 A=.5*(t(uv+dir*(1./3.-.5)).rgb+t(uv+dir*(2./3.-.5)).rgb), Bc=A*.5+.25*(t(uv-dir*.5).rgb+t(uv+dir*.5).rgb); float lb=lum(Bc); o=vec4(lb<mn||lb>mx?A:Bc,1.); }`;
