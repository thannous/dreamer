(()=>{var r=t=>{let o=String(Number(Number(t).toFixed(5)));return/[.e]/.test(o)||(o+="."),t<0?`(${o})`:o},L=t=>`vec2(${r(t[0])},${r(t[1])})`,Ae=t=>{let o=t*Math.PI/180;return[Math.cos(o),-Math.sin(o)]},Mo={water:{defaults:{horizon:-.15,center:.5,amp:.035,scale:1,speed:1,gain:.6,shade:.6,swell:0,rain:0},glsl:t=>`
float dp=max(q.y-${r(t.horizon)},.008),fa=smoothstep(.0,.045,dp),ly=-log(dp),px=pow(dp,-.62);
vec2 w=vec2((q.x-${r(t.center)})*uAspect*px,ly)*${r(t.scale)};
vec4 n1=N4(w*vec2(1.1,1.7)+vec2(.05,.12)*t*${r(t.speed)});
float p1=w.y*7.5+w.x*.7+t*${r(t.speed*1.1)}+n1.x*2.6,p2=w.y*13.-w.x*1.6+t*${r(t.speed*1.75)}+n1.y*3.4,p3=w.y*23.+w.x*3.1+t*${r(t.speed*2.7)}+n1.z*3.6;
vec4 n2=N4(vec2(w.x*7.,w.y*20.)+vec2(.35,1.4)*t*${r(t.speed)});
float h=sin(p1)*.62+sin(p2)*.17+sin(p3)*.05,sl=cos(p1)*1.2+cos(p2)*1.05+cos(p3)*.85;
vec2 rp=vec2(0.);float rl=0.;
for(int i=0;i<4;i++){vec4 r=uRip[i];float ag=t-r.z;if(r.w>0.&&ag>0.&&ag<3.){
vec2 d=(q-r.xy)*vec2(uAspect,2.6);float l=length(d),e=l-ag*.16;float g=exp(-e*e*900.)*exp(-ag*1.3)*r.w;float s=sin(e*150.);rp+=d/(l+1e-3)*s*g;rl+=s*g;}}
wob+=(vec2(cos(p2*.7+w.x)*.55,h)+(n2.xy-.5)*vec2(1.1,.12))*${r(t.amp)}*dp*fa*m+rp*.006*m;
vec4 g1=N4(vec2(w.x*19.,w.y*60.)+vec2(.9,3.1)*t*${r(t.speed)}),g2=N4(vec2(w.x*33.,w.y*97.)+vec2(-2.1,4.3)*t*${r(t.speed)});
float gl=smoothstep(.56,.8,g1.x*.55+g2.y*.45)*fa,br=smoothstep(.1,.45,lum0);
lit+=(sl*.06*${r(t.shade)}*(.35+lum0)+rl*.35)*fa*m+(gl*(.3+3.*max(fine,0.))-.07)*br*${r(t.gain)}*1.5*(1.-lum0*.55)*m;
${t.swell?`FLOW(vec2(0.,dp*${r(t.swell*.16)}),${r(5.2/t.speed)})`:""}
${t.rain?`{vec2 c=vec2(w.x*7.,w.y*11.);for(int k=0;k<2;k++){c+=float(k)*vec2(3.7,1.9);vec2 id=floor(c);vec4 r=H4(id+float(k)*17.);float ph=fract(t*(.55+.4*r.x)+r.y);vec2 d=fract(c)-.3-.4*r.zw;float e=(length(d)-ph*.42)*18.;float g=exp(-e*e)*(1.-ph)*(1.-ph);glow+=(low*2.2+.05)*g*${r(t.rain)}*fa*m;wob+=d*g*.004*m;}}`:""}`},stream:{defaults:{heading:-90,drift:.05,cycle:1.6,amp:.006,scale:1,speed:1,gain:.5},glsl:t=>{let o=Ae(t.heading);return`
vec4 n=N4(a*${r(9*t.scale)}-${L(o)}*t*${r(1.6*t.speed)});
FLOW(${L([o[0]*t.drift,o[1]*t.drift])}*(.7+n.w*.6),${r(t.cycle/t.speed)})
wob+=(n.xy-.5)*${r(t.amp)}*m;
lit+=(smoothstep(.55,.85,N4(vec2(dot(a,${L([-o[1],o[0]])})*38.,dot(a,${L(o)})*7.-t*${r(3.2*t.speed)})*${r(t.scale)}).z)-.2)*${r(t.gain)}*(.25+lum0)*m;`}},clouds:{defaults:{heading:0,drift:.04,cycle:16,amp:.006,scale:1,speed:1,shade:.28},glsl:t=>{let o=Ae(t.heading);return`
vec4 n=N4(a*${r(1.7*t.scale)}+t*.015);
FLOW(${L([o[0]*t.drift,o[1]*t.drift])}+(n.xy-.5)*${r(t.drift*.9)},${r(t.cycle/t.speed)})
wob+=(N4(a*${r(3.4*t.scale)}+t*${r(.05*t.speed)}).xy-.5)*${r(t.amp)}*m;
lit+=(N4(a*${r(1.1*t.scale)}-${L(o)}*t*${r(.07*t.speed)}).w-.5)*${r(t.shade)}*m;sky=1.;`}},smoke:{defaults:{heading:90,drift:.035,cycle:4.5,amp:.016,scale:1,speed:1,shade:.35},glsl:t=>{let o=Ae(t.heading);return`
vec4 n=N4(a*${r(5*t.scale)}-${L(o)}*t*${r(.32*t.speed)});
vec4 n9=N4(a*${r(11*t.scale)}-${L(o)}*t*${r(.6*t.speed)}+n.xy*1.4);
FLOW(${L([o[0]*t.drift,o[1]*t.drift])}+(n.xy-.5)*${r(t.drift)},${r(t.cycle/t.speed)})
wob+=((n.zw-.5)+(n9.xy-.5)*.5)*${r(t.amp)}*m;
lit+=(n9.z-.5)*${r(t.shade)}*m;`}},fire:{defaults:{drift:.03,cycle:.62,amp:.014,scale:1,speed:1,gain:.6},glsl:t=>`
m*=smoothstep(.06,.26,dot(low,LW));
vec4 n=N4(vec2(a.x*${r(16*t.scale)},a.y*${r(9*t.scale)}+t*${r(2.6*t.speed)})),nb=N4(vec2(a.x*${r(34*t.scale)}+3.,a.y*${r(20*t.scale)}+t*${r(4.4*t.speed)}));
FLOW(vec2((n.z-.5)*${r(t.drift*.9)},${r(-t.drift)}*(.7+n.w*.7)),${r(t.cycle/t.speed)})
wob+=vec2((n.x-.5)*1.5+(nb.x-.5)*.6,(n.y-.5)*1.1)*${r(t.amp)}*m;
float fk=N4(vec2(t*${r(5.2*t.speed)},.5)).x-.5;
lit+=(fk*.8+(nb.z-.5)*1.1+.12)*${r(t.gain)}*smoothstep(.1,.45,lum0)*m;
glow+=vec3(1.,.55,.2)*max(low.r-low.b,0.)*(.35+fk*.6)*${r(t.gain)}*.5*m;`},wind:{defaults:{heading:8,amp:.008,scale:1,speed:1,flutter:.3},glsl:t=>{let o=Ae(t.heading),l=[-o[1],o[0]];return`
vec4 n=N4(a*${r(4.5*t.scale)});
float gu=smoothstep(.3,.75,N4(vec2(dot(a,${L(o)})*1.1-t*${r(.26*t.speed)},dot(a,${L(l)})*.8+t*.03)).x);
float ph=n.x*9.+dot(a,${L(o)})*${r(9*t.scale)}-t*${r(1.7*t.speed)};
float sw=(sin(ph)*.6+sin(ph*2.3+n.y*7.)*.25)*(.35+gu)+gu*.55;
${jt(t)}
wob-=(${L(o)}*sw+${L(l)}*sin(ph*1.4+n.z*6.)*.35*(.3+gu))*${r(t.amp)}*an*m;
${t.flutter?`wob+=(N4(a*${r(38*t.scale)}+vec2(t*2.1,-t*1.7)*${r(t.speed)}).xy-.5)*${r(t.amp*t.flutter)}*(.25+gu)*an*m;`:""}
vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);wob-=uTouch.zw*exp(-dot(dt,dt)*28.)*an*m;
lit+=(gu-.35)*.1*sw*m;`}},cloth:{defaults:{heading:0,amp:.009,scale:1,speed:1,fold:.35},glsl:t=>{let o=Ae(t.heading),l=[-o[1],o[0]];return`
vec4 n=N4(a*${r(3*t.scale)}+t*.05);
float al=${t.anchor?`length(a-${L(t.anchor)}*vec2(uAspect,1.))`:`dot(a,${L(o)})`};
${jt(t)}
float ph=al*${r(15*t.scale)}-t*${r(1.5*t.speed)}+n.x*4.;
float s1=sin(ph),s2=sin(ph*1.9+n.y*5.);
wob+=(${L(l)}*(s1*.75+s2*.3)+${L(o)}*cos(ph*.8+n.z*4.)*.4)*${r(t.amp)}*an*m;
vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);wob-=uTouch.zw*.8*exp(-dot(dt,dt)*22.)*an*m;
lit+=cos(ph)*${r(t.fold)}*.32*(.3+lum0)*an*m;`}},swing:{defaults:{amp:.02,speed:1,phase:0},glsl:t=>`
vec2 d=a-${L(t.anchor||[.5,0])}*vec2(uAspect,1.);float an=sin(t*${r(1.3*t.speed)}+${r(t.phase)})*${r(t.amp)}*(.75+.25*sin(t*.31));
wob+=vec2(-d.y,d.x)*an*m;`},wing:{defaults:{heading:90,amp:.12,speed:1,phase:0,gain:.35},glsl:t=>{let o=Ae(t.heading),l=[-o[1],o[0]];return`
float ws=t*${r(1.1*t.speed)}+${r(t.phase)},wf=.5-.5*cos(ws+.9*sin(ws*.5)),pr=dot(a-${L(t.anchor||[.5,.5])}*vec2(uAspect,1.),${L(l)});
wob+=${L(l)}*pr*(1./(1.-wf*${r(t.amp)})-1.)*m+${L(o)}*sin(ws*2.)*abs(pr)*${r(t.amp*.12)}*m;
lit-=wf*${r(t.gain)}*.5*m;`}},breath:{defaults:{amp:.012,speed:1,gain:.1},glsl:t=>`
float s=sin(t*${r(1.25*t.speed)}),s3=s*.8+sin(t*${r(2.5*t.speed)}+.6)*.2;
wob-=(a-${L(t.anchor||[.5,.5])}*vec2(uAspect,1.))*s3*${r(t.amp)}*m;lit+=s3*${r(t.gain)}*m;`},stars:{defaults:{gain:1.1,speed:1,shooting:1,threshold:.05},glsl:t=>`
float bt=FK(a*${r(26)},t*${r(1.5*t.speed)});
float st=smoothstep(${r(t.threshold)},${r(t.threshold+.16)},fine);
lit+=max((bt+.12)*${r(t.gain)},-.45)*st*m;
${t.shooting?`{float sl=t/${r(17/t.shooting)}+.55,id=floor(sl),e=fract(sl)*${r(17/t.shooting)};vec4 r=H4(vec2(id,4.));
if(e<1.3){vec2 o=vec2((.12+.7*r.x)*uAspect,.02+.2*r.y),dd=normalize(vec2(r.z>.5?1.:-1.,.32+.25*r.w));float al=dot(a-o,dd),pr=dot(a-o,vec2(-dd.y,dd.x)),hd=e*.55;
float tl=smoothstep(hd-.2,hd,al)*(1.-smoothstep(hd,hd+.004,al))*step(0.,al);glow+=vec3(.92,.94,1.)*tl*tl*exp(-pr*pr*7e5)*sin(3.1416*e/1.3)*1.5*m;}}`:""}`},lamps:{defaults:{gain:.45,speed:1,halo:.6,scale:1,threshold:.3},glsl:t=>`
float fk=FK(a*${r(4.5*t.scale)},t*${r(t.speed)})*.75;
float fg=fk*${r(t.gain)},fb=smoothstep(${r(t.threshold)},${r(t.threshold+.35)},lum0)*m;
lit+=max(fg*(fg<0.?.7:1.),-.3)*fb;ember+=max(-fg,0.)*fb;
glow+=low*max(dot(low,LW)-.08,0.)*max(.5+fk,0.)*${r(t.halo)}*m;`},glow:{defaults:{gain:.35,speed:1,reach:.6,color:[1,.62,.3]},glsl:t=>`
vec4 n=N4(vec2(t*${r(4.6*t.speed)},.5)),nb=N4(vec2(t*${r(1.3*t.speed)},7.5));
vec2 d=a-(${L(t.anchor||[.5,.5])}+(n.yz-.5)*vec2(.05,.03))*vec2(uAspect,1.);
float fk=(n.x-.5)*.9+(nb.x-.5)*.7,at=exp(-dot(d,d)/${r(t.reach*t.reach)});
float gg=(fk+.1)*at*${r(t.gain*1.6)}*(.4+lum0*1.4)*m;lit+=max(gg*(gg<0.?.7:1.),-.4);ember+=min(max(-gg,0.),.5);glow+=vec3(${t.color.map(r)})*low*at*max(.12+fk*.35,0.)*${r(t.gain)}*m;`},storm:{defaults:{gain:1.5,radius:.4},glsl:t=>`
vec2 d=a-uBolt.xy*vec2(uAspect,1.);float n=N4(a*5.+uBolt.w).x*.7+N4(a*13.+uBolt.w).y*.3;
float e=exp(-dot(d,d)/${r(t.radius*t.radius)});
lit+=uBolt.z*${r(t.gain)}*(e*(.35+n*1.5)+.1)*(.45+lum0)*m;glow+=vec3(.5,.45,.75)*uBolt.z*e*n*n*.3*${r(t.gain)}*m;`},bolt:{defaults:{rest:.25,gain:1.1},glsl:t=>`
float b=clamp(uBolt.z,0.,1.4),k=smoothstep(.02,.14,lum0-dot(textureLod(uImg,q,5.4).rgb,LW))*(1.-min(1.,${r(t.rest)}+b))*m;
vec3 vb=textureLod(uImg,q,5.4).rgb;voile=vec4(mix(voile.rgb,vb*mix(.8,1.,smoothstep(.12,.4,dot(vb,LW))),step(voile.a,k)),max(voile.a,k));
lit+=b*${r(t.gain)}*smoothstep(.25,.7,lum0)*m;`},mist:{defaults:{heading:0,opacity:.6,scale:1,speed:1,brightness:1.2,shade:.45,drift:0,threshold:.42},glsl:t=>{let o=Ae(t.heading);return`
vec2 b=a+sh*(.55-z)*vec2(uAspect,1.);
vec4 n=N4(b*vec2(1.9,4.2)*${r(t.scale)}-${L(o)}*t*${r(.2*t.speed)}+vec2(0.,t*.03)),nn=N4(b*vec2(4.3,9.5)*${r(t.scale)}-${L(o)}*t*${r(.42*t.speed)}+n.xy*1.5);
vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);
float nk=n.x*.6+nn.y*.4,k=smoothstep(${r(t.threshold-.08)},${r(t.threshold+.3)},nk)*${r(t.opacity)}*(1.-.75*uHeld*exp(-dot(dt,dt)*18.))*m;
lit+=(nk-.5)*${r(t.shade)}*2.*m;
${t.drift?`FLOW(${L([o[0]*t.drift,o[1]*t.drift])}+(n.zw-.5)*${r(t.drift*.7)},${r(9/t.speed)})`:""}
voile=vec4(mix(voile.rgb,mix(low,textureLod(uImg,q,6.6).rgb,.65)*${r(t.brightness)}+.015,step(voile.a,k)),max(voile.a,k));`}},caustics:{defaults:{gain:.5,scale:1,speed:1,amp:.004},glsl:t=>`
vec2 b=a*vec2(8.,12.)*${r(t.scale)};vec4 n=N4(b*.5+t*${r(.16*t.speed)});
vec4 c1=N4(b+n.xy*2.2+t*${r(.32*t.speed)}),c2=N4(b*1.3-n.zw*2.-t*${r(.27*t.speed)}+7.);
float k=max(1.-abs(c1.x-c2.x)*3.2,0.);k*=k;k*=k*(.35+n.z*1.1);
lit+=(k*1.5-.16)*${r(t.gain)}*(.25+lum0)*m;glow+=low*k*${r(t.gain)}*.22*m;
wob+=(n.xy-.5)*${r(t.amp)}*m;`},sheen:{defaults:{heading:25,gain:.9,width:.16,period:9,glint:1},glsl:t=>{let o=Ae(t.heading);return`
float al=dot(a,${L(o)}),ps=(fract(t/${r(t.period)})*2.6-.5)+uGaze.x*.22;
float e=(al-ps*${r(1)})/${r(t.width)}+(N4(a*6.).x-.5)*.9;float bd=exp(-e*e);
lit+=bd*${r(t.gain)}*(.12+lum0*1.1)*m;
${t.glint?`float ec=FK(a*30.,t*.8),soft=dot(textureLod(uImg,q,1.3).rgb,LW)-dot(textureLod(uImg,q,3.5).rgb,LW);lit+=min(smoothstep(.5,.95,ec)*smoothstep(.02,.16,soft)*${r(t.glint*1.4)},.4)*m;`:""}`}},pulse:{defaults:{gain:1,reach:.9,period:6,threshold:.18},glsl:t=>`
vec2 d=a-${L(t.anchor||[.5,.5])}*vec2(uAspect,1.);float r=length(d)+(N4(a*4.).x-.5)*.08,ph=fract(t/${r(t.period)})*${r(t.reach+.5)};
float e=(r-ph)/.07,tr=exp(min(r-ph,0.)*4.5)*smoothstep(0.,.09,ph-r);float g=(exp(-e*e)+tr*.45)*(1.-smoothstep(${r(t.reach*.55)},${r(t.reach+.25)},ph));
float br=smoothstep(${r(t.threshold)},${r(t.threshold+.3)},lum0);lit+=(g*1.3-.12)*br*(1.-.6*smoothstep(.5,.95,lum0))*${r(t.gain)}*m;glow+=col*g*br*.35*(1.-smoothstep(.45,.9,lum0))*${r(t.gain)}*m;`}};function jt(t){return t.anchor?`float an=smoothstep(.02,${r(t.reach||.35)},length(a-${L(t.anchor)}*vec2(uAspect,1.)));`:"float an=1.;"}function Ht(t,o){let l=Mo[t.kind];if(!l)throw new Error("relief: mati\xE8re inconnue "+t.kind);let v=Object.assign({},l.defaults,t);return`{float m=mk.${"rgb"[o]}*lk;if(m>.004){${l.glsl(v)}}}`}var Kt=`float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}`,Yt=`#version 300 es
precision highp float;
layout(location=0) in vec2 p;out vec2 v;
uniform float uTime;uniform vec4 uBurst[6],uBurstC[6],uBurstK,uLampC[4];
flat out vec4 vLamp;flat out vec4 vBu[6];
${Kt}
void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);
for(int i=0;i<4;i++){float fi=float(i);vLamp[i]=(vnoise(vec2(uTime*uLampC[i].a+fi*7.3,fi*3.1))-.5)*1.6+sin(uTime*uLampC[i].a*6.3+fi)*.12;}
for(int i=0;i<6;i++){float w=max(uBurst[i].w,1e-3),tau=mod(uTime+uBurstC[i].a,w),die=1.-smoothstep(w*.5,w*.92,tau);vBu[i]=vec4(tau,die,exp(-tau*2.2)*uBurstK.w+die*.06*uBurstK.w,exp(-tau*5.)*uBurstK.w*.4);}
}`,nt=`#version 300 es
layout(location=0) in vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;function Vt(t){let o=t.zones||[];return`#version 300 es
precision highp float;precision highp sampler2D;
#define STEPS ${t.steps}
#define NB ${t.bursts}
#define NL ${t.lamps}
#define NF ${t.flows}
#define NZ ${o.length}
#define LAYERS ${t.layers}
#define SKY ${t.sky}
#define RAYS ${t.rays}
#define SPARK ${t.spark}
#define MOTES ${t.motes}
#define WATER ${t.water}
#define EXACT ${t.exact?1:0}
#define RELIGHT ${t.relight?1:0}
#define SHADOW ${t.shadow?1:0}
in vec2 v;flat in vec4 vLamp;flat in vec4 vBu[6];out vec4 outColor;
uniform sampler2D uImg,uDepth,uTex0,uTex1,uBack,uBound,uMask,uNoise,uNrm;
uniform float uBackOn,uFocus,uAspect,uDolly,uTime,uZoom,uFx,uWake,uHeld;uniform vec4 uCrop,uTouch,uBolt,uRip[4];uniform vec2 uShift,uTexel,uPivot,uZoomAt,uGaze;uniform vec3 uLight,uPartCol,uRayC,uLightC;
uniform vec4 uBox[2],uLay[2],uCopy[4];uniform vec2 uGate[2];uniform vec4 uSpark,uPart,uBurst[6],uBurstC[6],uBurstK,uShot[3],uSky,uWater,uLamp[4],uLampC[4],uRay,uRayB,uFlowBox[2],uFlowP[2],uFlowG[2],uWave;
#define LW vec3(.299,.587,.114)
#define D(q) textureLod(uDepth,q,0.).r
#define NR(q) textureLod(uNrm,vec2((q).x,1.-(q).y),0.)
#define STARRY ${o.some(l=>l.kind==="clouds")?1:0}
${Kt}
vec4 N4(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/64.,0.);}
vec4 H4(vec2 i){return texelFetch(uNoise,ivec2(i)&63,0);}
vec4 fk4(vec4 a,vec4 b,vec4 c,vec4 d,float t){return sin(t*(.7+1.5*vec4(a.x,b.x,c.x,d.x))+6.2832*vec4(a.y,b.y,c.y,d.y))*.68+sin(t*(2.6+3.8*vec4(a.z,b.z,c.z,d.z))+6.2832*vec4(a.w,b.w,c.w,d.w))*.32;}
float FK(vec2 p,float t){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);vec4 v=fk4(H4(i),H4(i+vec2(1.,0.)),H4(i+vec2(0.,1.)),H4(i+1.),t);return mix(mix(v.x,v.y,f.x),mix(v.z,v.w,f.x),f.y);}
#if MOTES
float motes(vec2 uv,vec2 sh,float zp,float dens,float seed,float z){
if(z>=zp+.03)return 0.;
vec2 p=(uv-sh*(zp-uFocus))*vec2(uAspect,1.)*dens+vec2(seed*7.1+sin(uTime*.11+seed)*.3,seed*3.7-uTime*uPart.y*dens*(.7+seed*.2));
vec2 i=floor(p),f=fract(p);float h=hash(i+seed*13.);if(h<.45)return 0.;
float rad=uPart.w*(.5+h);
vec2 c=vec2(.25)+.5*vec2(hash(i+seed*5.+.37),hash(i+seed*9.+.71));float l=length(f-c);if(l>=rad)return 0.;
return (1.-smoothstep(rad*.15,rad,l))*(.55+.45*sin(uTime*(.6+h)+h*40.))*(1.-smoothstep(zp-.03,zp+.03,z));
}
#endif
#if EXACT
float edge(vec2 q){vec2 e=smoothstep(vec2(0.),vec2(.055),min(q,1.-q));return e.x*e.y;}
#else
#define edge(q) 1.
vec2 near,away;
vec2 hold(vec2 p,vec2 s,float d){return s*clamp(mix(1.-p,p,step(0.,s))/(abs(s)*d+1e-6),0.,1.);}
#endif
float hgt(vec2 q){return (D(q)-uFocus)*edge(q);}
float bhgt(vec2 q){return ((textureLod(uBack,q,0.).a*255.-64.)/191.-uFocus)*edge(q);}
float rimOf(vec2 dq,vec2 gr){return clamp(-dot(gr,normalize(dq+1e-4))*9.,-.6,1.);}
#if SKY
float ring(vec2 d,float tb,float R,float K,float seed){
float r0=min(length(d),R*1.15);d.y-=.3*r0*r0/R*smoothstep(0.,1.6,tb);
float r=length(d),an=atan(d.y,d.x);
float a=an/6.2831853*K+seed;float id=mod(floor(a),K),fr=fract(a)-.5;
float head=R*(.5+.55*hash(vec2(id,seed)))*(1.-exp(-tb*2.7));
float tail=head*smoothstep(.5,3.4,tb)*.85;
float along=smoothstep(tail,head,r)*(1.-smoothstep(head,head+R*.03,r));
float wid=fr*6.2831853/K*r,th=R*.004+r*.022;
float across=exp(-wid*wid/(th*th));
float hg=(r-head)/(R*.035);
float tw=tb>1.4?.5+.5*hash(vec2(id+floor(uTime*20.),seed)):1.;
float grain=.65+.35*vnoise(vec2(r/R*26.,id*3.7+seed));
return (along*sqrt(along)*across*grain+exp(-hg*hg)*across*1.6)*exp(-tb*.95)*tw;
}
#endif
vec3 glowOf(vec3 tint,vec2 at,float R,float fl,vec2 q,vec2 gr,float z,float lum,float wm){
vec2 dq=(at-q)*vec2(uAspect,1.);float d2=dot(dq,dq);
vec3 o=tint*fl*exp(-d2/(R*R*5.))*.2*(.2+lum);
o+=tint*fl*max(rimOf(dq,gr),0.)*exp(-d2*1.2)*.28*smoothstep(uSky.y-.05,uSky.y+.1,z);
#if WATER
if(wm>0.){float wx=dq.x/R,dep=q.y-uWater.x;
o+=tint*fl*exp(-wx*wx*.7)*exp(-dep*3.5)*(.5+.5*sin(q.y*300.-uTime*2.5+vnoise(q*vec2(30.,90.))*7.))*uWater.z*wm*(.25+lum*1.6);}
#endif
return o;
}
#if LAYERS
vec4 layer(sampler2D t,vec4 box,vec4 lay,vec4 c0,vec4 c1,vec2 gate,vec2 uv,vec2 sh,vec2 q,float z,float lum){
if(lay.w<.5||z>=lay.y+.035) return vec4(0.);
vec2 at=lay.x<0.?q:uv-sh*(lay.x-uFocus)*edge(uv);
vec2 b=(at-box.xy)/box.zw;
if(b.x<0.||b.y<0.||b.x>1.||b.y>1.) return vec4(0.);
vec4 s=vec4(0.);
vec2 t0=b-c0.xy;vec4 a=textureLod(t,t0,0.);a.a*=c0.z*step(0.,t0.x)*step(0.,t0.y)*step(t0.x,1.)*step(t0.y,1.);
s=vec4(a.rgb*a.a,a.a);
if(c1.z>0.){vec2 t1=b-c1.xy;vec4 d=textureLod(t,t1,0.);d.a*=c1.z*step(0.,t1.x)*step(0.,t1.y)*step(t1.x,1.)*step(t1.y,1.);s=vec4(s.rgb*(1.-d.a)+d.rgb*d.a,s.a+d.a*(1.-s.a));}
if(gate.x>=0.) s*=smoothstep(gate.x,gate.y,lum);
return s*(1.-smoothstep(lay.y-.035,lay.y+.035,z));
}
#endif
#if EXACT
#define RUN(L) sh
#else
#define RUN(L) ((L)>0.?near:away)
#endif
#define GO(L) (uv-RUN(L)*(L))
void main(){
vec2 uv=uCrop.xy+v*uCrop.zw;
uv=uZoomAt+(uv-uZoomAt)/uZoom;
float hi=1.-uFocus,lo=-uFocus,dl=1./float(STEPS);
vec2 sh=uShift+(uv-uPivot)*uDolly;
#if !EXACT
near=hold(uv,sh,1.-uFocus);away=-hold(uv,-sh,uFocus);
#endif
vec2 qa=GO(hi),qb=GO(lo),p0=clamp(min(qa,qb),0.,.99999),p1=clamp(max(qa,qb),0.,.99999);
vec2 ext=(p1-p0)*vec2(128.,64.);int lv=int(clamp(ceil(log2(max(max(ext.x,ext.y),1e-3))),0.,6.));
ivec2 sz=ivec2(128,64)>>lv,c0=ivec2(p0*vec2(sz)),c1=ivec2(p1*vec2(sz));
vec2 g0=texelFetch(uBound,c0,lv).rg,g1=texelFetch(uBound,c1,lv).rg,g2=texelFetch(uBound,ivec2(c0.x,c1.y),lv).rg,g3=texelFetch(uBound,ivec2(c1.x,c0.y),lv).rg;
float lb=min(min(g0.r,g1.r),min(g2.r,g3.r))-uFocus,ub=max(max(g0.g,g1.g),max(g2.g,g3.g))-uFocus,span=ub-lb;
#if EXACT
if(any(lessThan(p0,vec2(.062)))||any(greaterThan(p1,vec2(.938)))){lb=min(lb,0.);ub=max(ub,0.);span=1.;}
#endif
lb-=1e-4;ub+=1e-4;
#if EXACT
ub=hi;
#endif
int k=int(max(ceil((hi-ub)/dl),0.));float L=hi-float(k)*dl,pL=k>0?L+dl:L;
#if EXACT
for(;k<STEPS;k++){if(L<=lb||hgt(GO(L))>=L)break;pL=L;L-=dl;}
#else
float hp=-9.;
for(;k<STEPS;k++){
if(hp>L){
float h1=hgt(GO(hp));if(h1>=hp-.002){L=hp;break;}
if(h1>L){float h2=hgt(GO(h1));if(h2>=h1-.002){L=h1;break;}if(h2>L&&hgt(GO(h2))>=h2-.002){L=h2;break;}}
}
if(L<=lb)break;
float h=hgt(GO(L));if(h>=L)break;
hp=h;pL=L;L-=dl;
}
#endif
float a0=L,b=pL;
for(int i=0;i<5;i++){float m=.5*(a0+b);if(m<=lb||(m<=ub&&hgt(GO(m))>=m))a0=m;else b=m;}
float len=length(RUN(a0)/uTexel)+1e-4,e=1.5/len,wall=0.;
if(span>2.*e){float st=(hgt(GO(a0-e))-hgt(GO(a0+e)))/(2.*e);
#if EXACT
wall=smoothstep(1.,2.6,st);
#else
wall=smoothstep(.5,1.1,st)*smoothstep(.02,.045,st*2.*e);
#endif
}
vec2 q=GO(a0),gx=dFdx(q),gy=dFdy(q);
vec3 col=textureGrad(uImg,q,gx,gy).rgb;
float z=D(q);
#if !EXACT
if(uBackOn>.5&&wall<1.){
vec2 along=RUN(a0)/uTexel,across;along/=length(along)+1e-4;across=vec2(-along.y,along.x)*uTexel*1.25;along*=uTexel;
float d0=D(q+across),d1=D(q-across),jump=abs(d0-d1);
if(jump>.05)wall=max(wall,smoothstep(.05,.13,jump)*(1.-smoothstep(.5,.85,(z-min(d0,d1))/jump))*smoothstep(1.5,5.,len*jump));
float j3=max(D(q+along*2.),D(q+along*3.5))-z,j6=D(q+along*6.)-z;
wall=max(wall,max(smoothstep(.05,.12,j3)*smoothstep(2.,7.,len*j3),.6*smoothstep(.05,.12,j6)*smoothstep(4.,11.,len*j6)));
}
#endif
if(wall>0.){
if(uBackOn>.5){
float lk=a0;
#if EXACT
for(int i=0;i<4;i++){lk=bhgt(GO(lk));}
#else
float ds=(a0+uFocus)/9.,up=a0;
for(int i=0;i<9;i++){if(bhgt(GO(lk))>=lk)break;up=lk;lk-=ds;}
for(int i=0;i<4;i++){float m=.5*(lk+up);if(bhgt(GO(m))>=m)lk=m;else up=m;}
#endif
vec4 bk=textureLod(uBack,GO(lk),0.);
col=mix(col,bk.rgb,wall);z=mix(z,(bk.a*255.-64.)/191.,wall);
}else{
float ls=a0+6./len,sb=hgt(GO(ls));vec2 qm=GO(2.*ls-sb);
col=mix(col,texture(uImg,qm,1.5).rgb,wall);z=mix(z,D(qm),wall);
}
#if !EXACT
if(wall>.5)q=GO(a0+6./len);
#endif
}
float lum0=dot(col,LW);
vec2 wob=vec2(0.);
#if NZ
{
vec3 mk=textureLod(uMask,q,0.).rgb;
float lk=uFx*smoothstep(0.,.35,uWake-z*.8);
if(max(mk.r,max(mk.g,mk.b))*lk>.004){
vec2 a=q*vec2(uAspect,1.),ia=vec2(1./uAspect,1.);float t=uTime+40.;
vec3 low=textureLod(uImg,q,4.6).rgb;
float fine=lum0-dot(textureLod(uImg,q,3.).rgb,LW);
vec3 glow=vec3(0.),fs=vec3(0.);vec4 voile=vec4(0.);vec2 fl=vec2(0.);float lit=0.,ember=0.,fm=.01,fT=1.,sky=0.;
${o.map((l,v)=>`#define FLOW(V,T) {float k=m-max(${[0,1,2].filter(u=>u!==v&&u<o.length&&!(["storm","bolt","pulse","glow"].includes(o[u].kind)||o[u].kind==="mist"&&!o[u].drift)).map(u=>`mk.${"rgb"[u]}`).concat("0.","0.").slice(0,2).join(",")})*lk;if(k>fm){fm=k;fl=(V);fT=(T);fs=vec3(${[0,1,2].map(u=>u===v?"1.":"0.").join(",")});}}
${Ht(l,v)}
#undef FLOW`).join(`
`)}
vec2 o=wob*ia;vec3 nc=col;
if(fm>.012){
float ph=fract(t/fT+N4(a*2.3).x*.9),ph1=fract(ph+.5),w0=1.-abs(2.*ph-1.),w1=1.-w0;
vec2 fv=fl*ia*smoothstep(0.,.5,fm),q0=q+o-fv*(ph-.5),q1=q+o-fv*(ph1-.5);
w0*=smoothstep(.3,.75,dot(textureLod(uMask,q0,0.).rgb,fs));w1*=smoothstep(.3,.75,dot(textureLod(uMask,q1,0.).rgb,fs));
#if !EXACT
w0*=NR(q0).a;w1*=NR(q1).a;
#endif
float sw=w0+w1;
if(sw>.001){
float n0=w0/sw,n1=w1/sw;vec3 me=textureLod(uImg,q+o,4.).rgb;
vec3 c0=textureGrad(uImg,q0,gx,gy).rgb,c1=textureGrad(uImg,q1,gx,gy).rgb,star=vec3(0.);
#if STARRY
if(sky>.5){vec3 bs=textureLod(uImg,q,3.2).rgb;star=max(textureGrad(uImg,q,gx,gy).rgb-bs,0.)*NR(q).b;
c0=mix(c0,min(c0,textureLod(uImg,q0,3.2).rgb),NR(q0).b);c1=mix(c1,min(c1,textureLod(uImg,q1,3.2).rgb),NR(q1).b);}
#endif
vec3 mx=c0*n0+c1*n1,d0=c0-me,d1=c1-me,dm=mx-me;
float kc=clamp(sqrt((n0*dot(d0,d0)+n1*dot(d1,d1)+1e-5)/(dot(dm,dm)+1e-5)),1.,mix(1.,inversesqrt(n0*n0+n1*n1),.85));
mx=max(mx+dot(dm,LW)*(kc-1.),min(c0,c1)*.6)+star;
nc=mix(textureGrad(uImg,q+o,gx,gy).rgb,mx,smoothstep(0.,.3,sw)*smoothstep(.012,.12,fm));
}else nc=textureGrad(uImg,q+o,gx,gy).rgb;
}else if(dot(wob,wob)>1e-10)nc=textureGrad(uImg,q+o,gx,gy).rgb;
col=max(mix(nc,col,wall)*(1.+lit+ember*vec3(.34,.03,-.5)),0.)+max(glow,0.);
col=mix(col,voile.rgb,clamp(voile.a,0.,.9));
lum0=dot(col,LW);
}
}
#endif
#if NF
vec2 fd=vec2(0.);
for(int i=0;i<NF;i++){
vec4 g=uFlowG[i];
vec4 bx=uFlowBox[i],fp=uFlowP[i];
vec2 rel=(q-bx.xy)/(bx.zw-bx.xy);if(any(lessThanEqual(rel,vec2(0.)))||any(greaterThanEqual(rel,vec2(1.))))continue;
float m=smoothstep(0.,.12,rel.x)*smoothstep(0.,.12,rel.y)*smoothstep(0.,.12,1.-rel.x)*smoothstep(0.,.06,1.-rel.y);
if(g.x>=0.)m*=1.-smoothstep(.03,.09,z-D(vec2(g.x,q.y)));
if(g.z>0.)m*=smoothstep(g.y,g.z,lum0);
if(m<=0.)continue;
vec2 pn=q*vec2(uAspect,1.)*fp.z*(g.w<1.5?vec2(.22,3.2):vec2(1.));float ft=uTime*fp.w;
vec2 n=vec2(vnoise(pn+vec2(ft,-ft*.6)),vnoise(pn*1.3+vec2(-ft*.7,ft)+17.))-.5;
fd+=n*fp.xy*m*(g.w<1.5?.35+rel.y:1.);
}
fd*=uFx*(1.-wall);
if(dot(fd,fd)>1e-10){col=mix(texture(uImg,q+fd).rgb,col,wall);lum0=dot(col,LW);}
#endif
vec2 gr=vec2(D(q+vec2(uTexel.x*1.5,0.))-D(q-vec2(uTexel.x*1.5,0.)),D(q+vec2(0.,uTexel.y*1.5))-D(q-vec2(0.,uTexel.y*1.5)));
#if WATER
float wm=uWater.z>0.?(1.-smoothstep(.03,.09,z-D(vec2(uWater.y,q.y))))*smoothstep(uWater.x,uWater.x+.03,q.y):0.;
#else
float wm=0.;
#endif
vec3 add=vec3(0.);
#if NB || SPARK
float fin=0.;
if(lum0>min(NB>0?.2:9.,SPARK>0?uSpark.x:9.)){
vec2 o3=uTexel*3.;
float nb=(dot(textureGrad(uImg,q+vec2(o3.x,0.),gx,gy).rgb,LW)+dot(textureGrad(uImg,q-vec2(o3.x,0.),gx,gy).rgb,LW)+dot(textureGrad(uImg,q+vec2(0.,o3.y),gx,gy).rgb,LW)+dot(textureGrad(uImg,q-vec2(0.,o3.y),gx,gy).rgb,LW))*.25;
fin=lum0-nb;}
#endif
#if NB
if(uFx>0.){
float gw=smoothstep(.2,.5,lum0)*smoothstep(.02,.12,fin)*mix(1.,smoothstep(.02,.14,col.r-col.b),uSky.w)*uFx;
for(int i=0;i<NB;i++){
vec4 bu=uBurst[i],c=uBurstC[i],tm=vBu[i];
float r=length((q-bu.xy)*vec2(uAspect,1.))/bu.z;
if(i>0)gw=smoothstep(.2,.5,lum0)*smoothstep(.02,.12,fin)*mix(1.,smoothstep(.02,.14,col.r-col.b),uSky.w)*uFx;
if(gw>0.&&r<1.15){
float age=tm.x+log(1.-min(r,.96))/uBurstK.z;
float gain=mix(uBurstK.x,uBurstK.x+(1.-uBurstK.x)*tm.y+uBurstK.y*exp(-max(age,0.)*1.6),smoothstep(-.3,.05,age));
float gn=mix(1.,gain,gw*(1.-smoothstep(.9,1.15,r)));
col*=gn<1.?max(gn,min(1.,.3/max(lum0,.001))):gn;}
add+=c.rgb*exp(-r*r*34.)*tm.w+glowOf(c.rgb,bu.xy,bu.z,tm.z,q,gr,z,lum0,wm);
}
}
#endif
#if RELIGHT
if(uLight.z>0.){
vec4 nt=textureLod(uNrm,vec2(q.x+wob.x/uAspect,1.-q.y-wob.y),0.);vec2 nn=nt.xy*2.-1.;
vec2 dq=(uLight.xy-q)*vec2(uAspect,1.);float d2=dot(dq,dq);
vec3 l=normalize(vec3(dq,.3+max(0.,.35-z)*.5)),n=normalize(vec3(-nn*1.5,1.));
float at=exp(-d2*3.4),df=dot(n,l)-l.z,sp=pow(max(dot(reflect(-l,n),vec3(0.,0.,1.)),0.),22.);
float lum=dot(col,LW),sd=1.;at*=1.-.7*smoothstep(.45,.95,lum);
#if SHADOW
{float j=hash(gl_FragCoord.xy*.37+fract(uTime));for(int i=0;i<7;i++){float s=(float(i)+j)/7.;float dd=D(q+(uLight.xy-q)*s*.55)-z-s*.3;sd=min(sd,1.-smoothstep(.015,.1,dd)*.75);}}
#endif
col*=1.+uLight.z*at*sd*(exp(-d2*5.)*.32+df*1.25);
col+=mix(uLightC,uLightC*col/max(lum,.05),.6*smoothstep(.3,.7,lum))*uLight.z*at*sd*(sp*(.05+lum*.5)*(1.-lum*.55)*.8+smoothstep(.36,.9,lum)*(1.-lum*.7)*exp(-d2*5.)*.16);
col=max(col,0.);
}
#else
if(uLight.z>0.){
vec2 dq=(uLight.xy-q)*vec2(uAspect,1.);
float d2=dot(dq,dq);
float halo=exp(-d2*7.);
float rim=rimOf(dq,gr);
float lum=dot(col,LW);
vec3 warm=vec3(1.,.9,.74);
col*=1.+uLight.z*(halo*.2+rim*exp(-d2*3.2)*.55);
col+=warm*smoothstep(.36,.9,lum)*(1.-lum*.7)*halo*.3*uLight.z;
}
#endif
#if NL
for(int i=0;i<NL;i++){
vec4 l=uLamp[i];
vec2 dq=(l.xy-q)*vec2(uAspect,1.);float e2=dot(dq,dq)/(l.z*l.z);if(e2>12.)continue;
float f=vLamp[i],g=exp(-e2)*l.w*uFx;
col*=1.+g*(f*.8+max(rimOf(dq,gr),0.)*.5);
col+=uLampC[i].rgb*g*(.06+f*.05)*(.3+lum0);
}
#endif
#if SPARK
float sp=smoothstep(uSpark.x,uSpark.x+.22,lum0)*smoothstep(.03,.15,fin)*uSpark.y;
if(sp>0.){
float tt=uTime*uSpark.w,ft=floor(tt);vec2 qs=q*vec2(uAspect,1.)*uSpark.z;
sp*=smoothstep(.5,.85,mix(vnoise(qs+ft*17.3),vnoise(qs+(ft+1.)*17.3),smoothstep(0.,1.,fract(tt))));
col+=col*sp+vec3(1.,.9,.74)*sp*.22;
}
#endif
#if LAYERS
vec4 la=layer(uTex0,uBox[0],uLay[0],uCopy[0],uCopy[1],uGate[0],uv,sh,q,z,lum0);
col=uLay[0].z>.5?1.-(1.-col)*(1.-la.rgb):col*(1.-la.a)+la.rgb;
#endif
#if LAYERS>1
vec4 lc=layer(uTex1,uBox[1],uLay[1],uCopy[2],uCopy[3],uGate[1],uv,sh,q,z,lum0);
col=uLay[1].z>.5?1.-(1.-col)*(1.-lc.rgb):col*(1.-lc.a)+lc.rgb;
#endif
float shaft=0.;
#if RAYS
if(z<uRayB.y+.06){
vec2 dr=(uv-sh*(uRayB.y-uFocus)*edge(uv)-uRay.xy)*vec2(uAspect,1.);float rr=length(dr),an=atan(dr.x,dr.y);
float cone=1.-smoothstep(.5,1.,abs(an-uRay.z)/uRay.w);
if(cone>0.&&rr>.02){
float n=vnoise(vec2(an*uRayB.z+uTime*.03,uTime*.06))*.6+vnoise(vec2(an*uRayB.z*2.7-uTime*.05,3.))*.4;
shaft=smoothstep(.4,.78,n)*cone*exp(-rr*uRayB.w)*smoothstep(.02,.22,rr)*(1.-smoothstep(uRayB.y-.04,uRayB.y+.06,z))*uFx;
col+=uRayC*shaft*uRayB.x;}
}
#endif
#if MOTES
float mo=motes(uv,sh,uFocus-.1,uPart.x,1.,z)+motes(uv,sh,uFocus+.28,uPart.x*.62,2.,z)*.85+motes(uv,sh,1.14,uPart.x*.34,3.,z)*.6;
col+=uPartCol*mo*uPart.z*(1.+shaft*4.);
#endif
#if SKY
{vec2 pu=uv-sh*(uSky.x-uFocus)*edge(uv);float occ=1.-smoothstep(uSky.y-.03,uSky.y+.03,z);
for(int i=0;i<3;i++){
vec4 sv=uShot[i];float tau=uTime-sv.z;if(sv.w<=0.||tau<0.||tau>4.4)continue;
float hs=hash(vec2(sv.w,3.3));
vec3 tint=hs<.4?vec3(1.,.8,.5):hs<.7?vec3(1.,.62,.78):vec3(.82,.8,1.);
vec2 d0=(pu-sv.xy)*vec2(uAspect,1.);float R=uSky.z*(.7+.6*hash(vec2(sv.w,1.7)));
if(tau<.7){
float tr=tau/.7,yy=.5*(1.-tr)*(1.-tr),w=.0022+.002*R;
vec2 dh=d0-vec2(sin(yy*14.+sv.w)*.003,yy);
add+=vec3(1.,.86,.62)*(exp(-dh.x*dh.x/(w*w))*(1.-smoothstep(0.,.11,dh.y))*step(0.,dh.y)*.7+exp(-dot(dh,dh)/(w*w*4.))*1.6)*occ;
}else{
float tb=tau-.7;vec2 d=d0-vec2(0.,.03*tb*tb);float r=length(d),fl=exp(-tb*3.);
if(occ>0.&&r<R*1.6){float k=ring(d,tb,R,26.+floor(hs*14.),sv.w)+ring(d,tb,R*.55,14.,sv.w+3.1)*.8;
add+=(mix(tint,vec3(1.),min(k,1.)*.55)*k*2.1+tint*exp(-r*r/(R*R*.03))*fl*1.2)*occ;}
add+=glowOf(tint,sv.xy,R,fl*.9,q,gr,z,lum0,wm);
}
}}
#endif
col+=add*uFx;
if(uWave.w>0.){
float tw=uTime-uWave.w;
if(tw>0.&&tw<3.2){
float dw=(length(vec3((q.x-uWave.x)*uAspect,q.y-uWave.y,(z-uWave.z)*.7))-tw*.5)/.035;
float rg=exp(-dw*dw)*exp(-tw*1.2);
col*=1.+rg*1.3;col+=vec3(1.,.9,.74)*rg*.22*(.3+lum0);
}
}
outColor=vec4(col,z);
}`}var Zt=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uImg,uDepth;uniform vec2 uPx,uTexel;
float L(vec2 d,float l){return sqrt(dot(textureLod(uImg,v+d,l).rgb,vec3(.299,.587,.114))+.002);}
float D(vec2 d){return textureLod(uDepth,v+d,0.).r;}
void main(){
vec2 a=uPx*1.5,b=uPx*5.,c=uTexel*2.;
vec2 g=vec2(L(vec2(a.x,0.),.6)-L(vec2(-a.x,0.),.6),L(vec2(0.,a.y),.6)-L(vec2(0.,-a.y),.6))*1.1;
g+=vec2(L(vec2(b.x,0.),2.2)-L(vec2(-b.x,0.),2.2),L(vec2(0.,b.y),2.2)-L(vec2(0.,-b.y),2.2))*1.6;
vec2 d=vec2(D(vec2(c.x,0.))-D(vec2(-c.x,0.)),D(vec2(0.,c.y))-D(vec2(0.,-c.y)));
d/=1.+length(d)*7.;
g+=d*6.;g/=1.+length(g)*.7;
float st=0.;
for(int j=0;j<9;j++){vec2 p=vec2(j%3-1,j/3-1)*uPx*3.;float c0=L(p,.8),ring=0.;
for(int i=0;i<8;i++){float an=float(i)*.7854;ring=max(ring,L(p+vec2(cos(an),sin(an))*uPx*9.,1.));}
st=max(st,smoothstep(.03,.09,c0-ring)*(j==4?1.:.9));}
float z=D(vec2(0.)),up=0.;
for(int i=0;i<12;i++){float an=float(i)*.5236;vec2 p=vec2(cos(an),sin(an))*uTexel;up=max(up,max(D(p*3.),mix(z,D(p*6.5),.6))-z);}
o=vec4(g*.5+.5,st,1.-smoothstep(.035,.09,up));
}`,Qt=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec2 uDir;
void main(){vec2 t=vec2(v.x,1.-v.y);
o=texture(uSrc,t)*.227027+(texture(uSrc,t+uDir*1.384615)+texture(uSrc,t-uDir*1.384615))*.316216+(texture(uSrc,t+uDir*3.230769)+texture(uSrc,t-uDir*3.230769))*.07027;}`,Jt=`#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec4 uSun;uniform vec4 uCut;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec2 t=vec2(v.x,1.-v.y),s=vec2(uSun.x,1.-uSun.y),d=(s-t)*uSun.z/10.;float j=uCut.w>0.?hash(gl_FragCoord.xy)-.5:0.;vec3 c=vec3(0.);float k=1.,w=0.;
for(int i=0;i<10;i++){vec4 x=texture(uSrc,t+d*(float(i)+j));vec3 r=x.rgb;
if(uCut.w>0.){float l=dot(r,vec3(.299,.587,.114));vec2 e=(t+d*float(i)-s)*vec2(uSun.w,1.);r*=smoothstep(uCut.x,uCut.x+.3,l)*(1.-smoothstep(uCut.y,uCut.y+.15,x.a))*exp(-dot(e,e)*uCut.z);}
c+=r*k;w+=k;k*=.94;}
vec2 fa=(t-s)*vec2(uCut.w>0.?uSun.w:0.,uCut.w>0.?1.:0.);o=vec4(c/w*exp(-dot(fa,fa)*2.2),1.);}`,eo=t=>`#version 300 es
#define EXACT ${t?1:0}
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D uScene,uB1,uB2,uB3,uShaft;uniform vec4 uDof,uGrade;uniform vec2 uRes;uniform float uTime,uCut;uniform vec4 uSh;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 over(vec3 c){float l=mix(dot(c,vec3(.299,.587,.114)),max(c.r,max(c.g,c.b)),.35);return c*max(l-uGrade.x,0.)/max(l,.001);}
void main(){vec2 t=vec2(v.x,1.-v.y);
vec4 s=texture(uScene,t);
#if !EXACT
vec2 px=1./vec2(textureSize(uScene,0));
vec4 nw=texture(uScene,t+px*vec2(-1.,-1.)),ne=texture(uScene,t+px*vec2(1.,-1.)),sw=texture(uScene,t+px*vec2(-1.,1.)),se=texture(uScene,t+px);
float jump=max(max(nw.a,ne.a),max(max(sw.a,se.a),s.a))-min(min(nw.a,ne.a),min(min(sw.a,se.a),s.a));
if(jump>.05){
vec2 dir=vec2(-((nw.a+ne.a)-(sw.a+se.a)),(nw.a+sw.a)-(ne.a+se.a));
dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+.02),-6.,6.)*px;
vec3 near=.5*(texture(uScene,t-dir/6.).rgb+texture(uScene,t+dir/6.).rgb),wide=near*.5+.25*(texture(uScene,t-dir*.5).rgb+texture(uScene,t+dir*.5).rgb);
s.rgb=mix(s.rgb,wide,smoothstep(.05,.12,jump));
}
#endif
vec3 b1=texture(uB1,t).rgb,b3=texture(uB3,t).rgb;vec4 b2=texture(uB2,t);
float zn=max(max(s.a,b2.a)-uDof.x,0.),zf=max(uDof.x-s.a,0.)*.55;
float coc=clamp((max(zn,zf)-uDof.z)*uDof.y,0.,uDof.w);
vec3 col=mix(s.rgb,b1,smoothstep(0.,.5,coc));
col=mix(col,b2.rgb,smoothstep(.4,1.,coc)*.85);
#if EXACT
col+=(max(b2.rgb-uGrade.x,0.)*.7+max(b3-uGrade.x,0.)*1.1)*uGrade.y;
#else
float sl=dot(col,vec3(.299,.587,.114));
col+=(over(b2.rgb)*.7+over(b3)*1.1)*uGrade.y*(1.-.65*smoothstep(.45,.9,sl));
#endif
if(uSh.w>0.){vec3 r=texture(uShaft,t).rgb;r*=smoothstep(.0,.5,dot(r,vec3(.45)));float l=dot(col,vec3(.299,.587,.114));col+=r*uSh.rgb*uSh.w*.5*(1.-min(l*1.15,1.))*(1.-.8*smoothstep(uCut,uCut+.25,s.a));}
#if EXACT
vec3 hi=max(col-.82,0.);col=col-hi+hi/(1.+hi*1.5);
#else
float mx=max(col.r,max(col.g,col.b));
if(mx>.88){float t=(mx-.88)/.12;t*=t;t*=t;float mn=.88+.12*pow(t/(1.+t),.25);col=mix(col*(mn/mx),min(col,mn),mix(.35,.85,smoothstep(1.,1.8,mx)));}
#endif
vec2 c=v-.5;
col*=1.-dot(c,c)*uGrade.z;
col+=(hash(v*uRes+fract(uTime)*91.7)-.5)*uGrade.w;
o=vec4(col,1.);}`;var Bo={dust:{count:90,size:.0019,mode:0,shape:0,wind:[.006,-.004],z:[.15,.85],color:[1,.9,.74],strength:.55,lit:1},pollen:{count:60,size:.0028,mode:0,shape:0,wind:[.012,-.007],z:[.3,1.1],color:[1,.86,.6],strength:.7,lit:.7},fireflies:{count:16,size:.0046,mode:0,shape:5,wind:[.01,-.004],z:[.25,1],color:[1,.82,.42],strength:1.5,lit:0},snow:{count:420,size:.003,mode:1,shape:1,wind:[.02,.06],z:[.05,1.25],color:[.9,.92,1],strength:.75,lit:.35},rain:{count:420,size:.026,mode:1,shape:2,wind:[.1,1.25],z:[.05,1.25],color:[.78,.82,1],strength:.32,lit:.45},petals:{count:16,size:.0062,mode:1,shape:3,wind:[.035,.045],z:[.3,1.2],color:[.86,.7,.95],strength:.95,lit:.8},leaves:{count:12,size:.0068,mode:1,shape:3,wind:[.04,.05],z:[.3,1.2],color:[.72,.42,.24],strength:.95,lit:.8},embers:{count:70,size:.0024,mode:2,shape:4,wind:[.02,-.34],z:[.4,.9],color:[1,.52,.18],strength:2.2,lit:0,from:[.5,.7,.08,.02],life:3.4},sparks:{count:40,size:.0018,mode:2,shape:4,wind:[0,-.12],z:[.4,.9],color:[1,.85,.6],strength:2,lit:0,from:[.5,.5,.1,.1],life:2.2},bubbles:{count:34,size:.0036,mode:2,shape:6,wind:[0,-.16],z:[.3,1.1],color:[.8,.88,1],strength:.7,lit:.4,from:[.5,.95,.5,.05],life:6},spray:{count:60,size:.0017,mode:2,shape:0,fall:.05,wind:[.03,-.11],z:[.4,1],color:[.88,.92,1],strength:.6,lit:.5,from:[.5,.7,.1,.02],life:1.8}};function to(t){let o=Bo[t.kind];if(!o)throw new Error("relief: air inconnu "+t.kind);return Object.assign({box:[-.04,-.06,1.04,1.04]},o,t)}var qe=t=>`vec2(${r(t[0])},${r(t[1])})`;function oo(t,o){let l=t.box,v="vec2(uAspect,1.)",u=t.mode===2?`
float vie=${r(t.life)}*(.6+.8*r.w),ph=fract(t/vie+r.y),k=ph*vie;
vec2 P=(${qe(t.from)}+(vec2(r.x,r2.x)-.5)*${qe([t.from[2]*2,t.from[3]*2])})*${v};
P+=${qe(t.wind)}*k*(.55+.9*r.z);${t.fall?`P.y+=${r(t.fall)}*k*k;`:""}
P.x+=(sin(t*(1.1+r2.y*1.7)+r.x*40.)*.012+sin(t*.6+r2.z*30.)*.02)*(.3+k*.5);
float fade=smoothstep(0.,.08,ph)*(1.-smoothstep(.45,1.,ph));`:`
vec2 b0=${qe([l[0],l[1]])}*${v},bs=${qe([l[2]-l[0],l[3]-l[1]])}*${v};
float near=.55+z*.9;
vec2 P=r.xy*bs+${qe(t.wind)}*t*near*(.7+.6*r.w);
${t.shape===2?"":`P+=vec2(sin(t*(.5+r.z)+r.x*40.)+.4*sin(t*1.7+r.y*30.),${t.mode===1?".0":"cos(t*(.4+r.w*.6)+r.z*40.)"})*${r(t.mode===1?.02:.028)};`}
P=mod(P,bs);vec2 e=P/bs;P+=b0;
float fade=smoothstep(0.,.07,e.x)*smoothstep(0.,.05,e.y)*(1.-smoothstep(.93,1.,e.x))*(1.-smoothstep(.93,1.,e.y));`;return`#version 300 es
precision highp float;precision highp int;
uniform sampler2D uImg,uDepth;
uniform vec4 uCrop,uTouch,uAirQ;uniform vec2 uShift,uPivot,uZoomAt;uniform float uFocus,uDolly,uZoom,uTime,uAspect,uHeld;
out vec2 vP;flat out vec4 vC;flat out vec4 vS;
uvec4 pcg(uvec4 v){v=v*1664525u+1013904223u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;v^=v>>16u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;return v;}
vec4 rnd(uint i,uint s){return vec4(pcg(uvec4(i,s,i^s,7u))>>8u)/16777216.;}
void main(){
uint id=uint(gl_InstanceID);vec4 r=rnd(id,${o}u),r2=rnd(id,${o+91}u);float t=uTime+40.;
float z=mix(${r(t.z[0])},${r(t.z[1])},r2.w);
${u}
vec2 dt=P-uTouch.xy*${v};float dd=dot(dt,dt);P+=dt/(sqrt(dd)+.02)*exp(-dd*42.)*.03*uHeld;
vec2 q=P/${v},uv=q+(uShift+(q-uPivot)*uDolly)*(z-uFocus);
vec2 c=clamp(q,.002,.998);
float oc=1.-smoothstep(z-.03,z+.05,textureLod(uDepth,c,0.).r);
vec3 lo=textureLod(uImg,c,4.6).rgb;float lu=dot(lo,vec3(.299,.587,.114));
float R=${r(t.size)}*(.55+.9*r.w*r.w)*(.6+z*.8),coc=abs(z-uAirQ.x)*uAirQ.y*${t.shape===2?".0":".0085"},RR=R+coc;
float al=${r(t.strength)}*fade*oc*pow(R/RR,1.35)*mix(1.,smoothstep(.02,.34,lu)*1.5${t.shape===0?"*(1.-.65*smoothstep(.4,.8,lu))":""},${r(t.lit)})*uAirQ.z;
${t.shape===5?"float pu=sin(t*(.5+r.x*.7)+r.y*40.);al*=smoothstep(.15,.95,pu);":""}
${t.shape===0?"al*=.55+.45*sin(t*(.6+r.x)+r.y*40.);":""}
vec2 s=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vP=s;
vC=vec4(${t.shape===4?`mix(vec3(1.,.9,.66),vec3(${t.color.map(r)}),smoothstep(0.,.4,${t.mode===2?"ph":"r.x"}))`:`mix(vec3(${t.color.map(r)}),vec3(${t.color.map(r)})*(.35+lo*2.2),${r(t.lit*.6)})`},al);
vS=vec4(r2.x,r2.y,t,R/RR);
if(al<.004){gl_Position=vec4(2.,2.,0.,1.);return;}
${t.shape===2?`vec2 dir=normalize(${qe(t.wind)}),nr=vec2(-dir.y,dir.x);s=nr*s.x*(.0007+.0009*z)+dir*s.y*RR;`:t.shape===3?"float an=t*(.5+r2.x)*(r2.y>.5?1.:-1.)+r2.z*6.28,tw=cos(t*(1.+r2.y*1.4)+r2.x*20.);mat2 M=mat2(cos(an),sin(an),-sin(an),cos(an));s=M*(s*vec2(1.,.12+.55*abs(tw)))*RR;vC.rgb*=.7+.5*abs(tw);":"s*=RR*1.6;"}
vec2 w=((uv+s/${v}-uZoomAt)*uZoom+uZoomAt-uCrop.xy)/uCrop.zw;
gl_Position=vec4(w.x*2.-1.,1.-w.y*2.,0.,1.);
}`}function ao(t){return`#version 300 es
precision highp float;in vec2 vP;flat in vec4 vC;flat in vec4 vS;out vec4 o;
void main(){${["float a=exp(-dot(vP,vP)*4.)-.018;o=vec4(vC.rgb*a*vC.a,0.);","float l=length(vP*vec2(1.,1.+.25*vS.x));float a=mix(exp(-l*l*3.2)-.03,1.-smoothstep(.72,1.,l),smoothstep(.75,.35,vS.w)*.55);a=max(a,0.);o=vec4(vC.rgb*a*vC.a,a*vC.a*.45);","float a=exp(-vP.x*vP.x*3.)*smoothstep(-1.,.9,vP.y)*(1.-smoothstep(.86,1.,vP.y));o=vec4(vC.rgb*a*vC.a,0.);","vec2 p=vP;p.y*=1.25+.35*p.x;float l=length(p);float a=1.-smoothstep(mix(.45,.86,vS.w),1.,l);float vn=.82+.3*p.x+.12*(1.-smoothstep(0.,.1,abs(p.y)));o=vec4(vC.rgb*vn*a*vC.a,a*min(vC.a,1.));","float l=dot(vP,vP);float a=exp(-l*9.)*1.4+exp(-l*2.6)*.22-.02;o=vec4(vC.rgb*max(a,0.)*vC.a*(.7+.3*sin(vS.z*(9.+vS.x*11.)+vS.y*30.)),0.);","float l=dot(vP,vP);float a=exp(-l*16.)*1.7+exp(-l*2.8)*.3-.02;o=vec4(vC.rgb*max(a,0.)*vC.a,0.);","float l=length(vP)*1.15;float rg=smoothstep(.55,.92,l)*(1.-smoothstep(.93,1.,l));vec2 h=vP-vec2(-.35,-.38);float a=rg*.55+exp(-dot(h,h)*26.)*.9+(1.-smoothstep(.9,1.,l))*.05;o=vec4(vC.rgb*a*vC.a,0.);"][t.shape]}o.rgb=max(o.rgb,0.);}`}function ro(t,o,l,v){let u=o*l,x=5,c=new Float32Array(u),i,e,d,g;for(i=0;i<u;i++)c[i]=t[i*4]/255;function F(E){let D=new Float32Array(u);for(d=0;d<l;d++){let N=d*o,S=0,M=0;for(e=0;e<=x&&e<o;e++)S+=E[N+e],M++;for(e=0;e<o;e++)D[N+e]=S/M,e+x+1<o&&(S+=E[N+e+x+1],M++),e-x>=0&&(S-=E[N+e-x],M--)}return D}function Y(E){let D=new Float32Array(u),N=new Float64Array(o),S=0,M,G;for(d=0;d<=x&&d<l;d++){for(M=d*o,e=0;e<o;e++)N[e]+=E[M+e];S++}for(d=0;d<l;d++){for(M=d*o,e=0;e<o;e++)D[M+e]=N[e]/S;if(d+x+1<l){for(G=(d+x+1)*o,e=0;e<o;e++)N[e]+=E[G+e];S++}if(d-x>=0){for(G=(d-x)*o,e=0;e<o;e++)N[e]-=E[G+e];S--}}return D}function _(E,D){let N=o+2*x,S=new Float32Array(N),M=new Float32Array(u),G=new Float32Array(u),q,B,I,de,se,$e;for(d=0;d<l;d++){for(de=d*o,g=0;g<N;g++)S[g]=E[de+(g<x?0:g>=x+o?o-1:g-x)];for(q=1;q<=4;q*=2)for(g=0;g+q<N;g++)I=S[g+q],B=S[g],S[g]=D?I>B?I:B:I<B?I:B;for(e=0;e<o;e++)B=S[e],I=S[e+3],M[de+e]=D?I>B?I:B:I<B?I:B}let Pe=l+2*x,C=new Float32Array(Pe*o);for(g=0;g<Pe;g++)de=(g<x?0:g>=x+l?l-1:g-x)*o,C.set(M.subarray(de,de+o),g*o);for(q=1;q<=4;q*=2)for(g=0;g+q<Pe;g++)for(se=g*o,$e=(g+q)*o,e=0;e<o;e++)I=C[$e+e],B=C[se+e],C[se+e]=D?I>B?I:B:I<B?I:B;for(d=0;d<l;d++)for(se=d*o,$e=(d+3)*o,e=0;e<o;e++)B=C[se+e],I=C[$e+e],G[se+e]=D?I>B?I:B:I<B?I:B;return G}function P(E){return Y(F(Y(F(E))))}let oe=_(c,!1),j=_(c,!0),b=new Float32Array(u),R,k,ae,re;for(i=0;i<u;i++)re=(j[i]-oe[i]-6/255)/(18/255),re=re<0?0:re>1?1:re,b[i]=re*re*(3-2*re);if(v)R=P(c);else{for(R=new Float32Array(u),k=new Float32Array(u),i=0;i<u;i++)k[i]=1-b[i],R[i]=c[i]*k[i];for(R=P(R),k=P(k),i=0;i<u;i++)ae=k[i]>1e-4?R[i]/k[i]:c[i],R[i]=ae<oe[i]?oe[i]:ae>j[i]?j[i]:ae}for(i=0;i<u;i++)c[i]=R[i]+(c[i]-R[i])*b[i];let A=128,W=64,K=3,me=[],ye=new Uint8Array(A*W),ue=new Uint8Array(A*W),ne,Z;for(d=0;d<W;d++)for(e=0;e<A;e++){let E=Math.max(0,Math.floor(e*o/A)-K),D=Math.min(o-1,Math.ceil((e+1)*o/A)+K),N=Math.max(0,Math.floor(d*l/W)-K),S=Math.min(l-1,Math.ceil((d+1)*l/W)+K),M=9,G=-9;for(ne=N;ne<=S;ne++)for(i=E;i<=D;i++){let q=c[ne*o+i];q<M&&(M=q),q>G&&(G=q)}ye[d*A+e]=Math.max(0,Math.floor(M*255-.001)),ue[d*A+e]=Math.min(255,Math.ceil(G*255+.001))}for(;;){let E=new Uint8Array(A*W*2);for(i=0;i<A*W;i++)E[i*2]=ye[i],E[i*2+1]=ue[i];if(me.push({w:A,h:W,data:E}),me.length===7)break;let D=Math.max(1,A>>1),N=Math.max(1,W>>1),S=new Uint8Array(D*N),M=new Uint8Array(D*N);for(d=0;d<N;d++)for(e=0;e<D;e++){let G=255,q=0;for(ne=0;ne<2;ne++)for(i=0;i<2;i++)Z=Math.min(W-1,d*2+ne)*A+Math.min(A-1,e*2+i),ye[Z]<G&&(G=ye[Z]),ue[Z]>q&&(q=ue[Z]);S[d*D+e]=G,M[d*D+e]=q}ye=S,ue=M,A=D,W=N}return{data:c,width:o,height:l,levels:me}}function no(t,o){let l=t.getContext("2d",{willReadFrequently:!0}),v,u;for(l.fillStyle="#808080",l.fillRect(0,0,8,1),v=l.getImageData(0,0,8,1).data,u=0;u<32;u++)if(u%4<3&&Math.abs(v[u]-128)>4)throw new Error("relief: lecture");return l.drawImage(o,0,0),l.getImageData(0,0,t.width,t.height).data}function Co(t,o){return new Promise((l,v)=>{let u,x,c=(i,e)=>{x&&x.terminate(),u&&URL.revokeObjectURL(u),i(e)};try{let i="var prepare="+ro.toString()+",pixels="+no.toString()+';onmessage=function(e){createImageBitmap(e.data.blob,{premultiplyAlpha:"none",colorSpaceConversion:"none"}).then(function(b){var r=prepare(pixels(new OffscreenCanvas(b.width,b.height),b),b.width,b.height,e.data.exact);postMessage(r,[r.data.buffer]);}).catch(function(){postMessage(null);});};';u=URL.createObjectURL(new Blob([i],{type:"text/javascript"})),x=new Worker(u),x.onmessage=e=>e.data?c(l,e.data):c(v,new Error("relief: carte")),x.onerror=()=>c(v,new Error("relief: worker")),x.postMessage({blob:t,exact:o})}catch(i){c(v,i)}})}async function so(t,o,l){if(typeof Worker=="function"&&typeof OffscreenCanvas=="function"&&typeof createImageBitmap=="function")try{return await Co(t,l)}catch{}let v=await o(t),u=document.createElement("canvas");return u.width=v.naturalWidth||v.width,u.height=v.naturalHeight||v.height,ro(no(u,v),u.width,u.height,l)}var te=window,_o="(prefers-reduced-motion: reduce)",io=2,wt=2,lo=.03,T={img:0,depth:1,tex0:2,tex1:3,back:4,post:5,bound:8,mask:9,noise:10,nrm:11,b3:12,shaft:13},uo=t=>te.matchMedia?te.matchMedia(t):null,ee=(t,o,l)=>t<o?o:t>l?l:t,fo=t=>t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2,y=(t,o)=>t??o;function Do(t){let o="";try{if(o=String(t.getParameter(t.RENDERER)||""),!o||/^webkit webgl$/i.test(o)){let l=t.getExtension("WEBGL_debug_renderer_info");l&&(o=String(t.getParameter(l.UNMASKED_RENDERER_WEBGL)||""))}}catch{return!1}return/swiftshader|llvmpipe|softpipe|software|basic render/i.test(o)}function mo(t){return new Promise((o,l)=>{let v=new Image;v.crossOrigin="anonymous",v.decoding="async",v.onload=()=>o(v),v.onerror=()=>l(new Error("relief: "+t)),v.src=t})}async function ho(t){let o=await fetch(t,{mode:"cors",credentials:"omit"});if(!o.ok)throw new Error("relief: "+t);return o.blob()}async function vo(t){if(typeof createImageBitmap=="function")try{return await createImageBitmap(t,{premultiplyAlpha:"none",colorSpaceConversion:"none"})}catch{}let o=URL.createObjectURL(t);try{return await mo(o)}finally{URL.revokeObjectURL(o)}}var co=t=>ho(t).then(vo).catch(()=>mo(t));function No(t){return t.complete&&t.naturalWidth?Promise.resolve(t):new Promise((o,l)=>{t.addEventListener("load",()=>o(t),{once:!0}),t.addEventListener("error",()=>l(new Error("relief: image")),{once:!0})})}function Io(t,o,l,v){let u=t.move||[0,0],x=t.op||[1,1],c=t.dur||10,i=t.motion==="flow"?Math.min(wt,Math.max(1,t.copies||1)):1;for(let e=0;e<wt;e++){let d=(v+e)*4;if(e>=i){l[d]=l[d+1]=l[d+2]=l[d+3]=0;continue}if(t.motion==="flow"){let g=((o/c+.5+e/i)%1+1)%1,F=(x[0]+x[1])/2,Y=g<.18?g/.18*x[1]:g<.5?x[1]+(g-.18)/.32*(F-x[1]):g<.82?F+(g-.5)/.32*(x[1]-F):(1-g)/.18*x[1];l[d]=u[0]*(g*2-1),l[d+1]=u[1]*(g*2-1),l[d+2]=Y}else{let g=(o/c+.5)%2;g>1&&(g=2-g);let F=fo(g);l[d]=t.motion==="drift"?u[0]*(F*2-1):0,l[d+1]=t.motion==="drift"?u[1]*(F*2-1):0,l[d+2]=x[0]+(x[1]-x[0])*F}l[d+3]=0}}function st(t,o){let l=o.img,v=uo(_o),u=o.life||{},x=o.look||{},c={status:"pending",fps:0,scale:1,reason:""},i=document.createElement("canvas");i.className="srl-canvas",i.setAttribute("aria-hidden","true"),i.style.cssText="position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;opacity:0;transition:opacity .9s ease";let e=null,d={},g=null,F=null,Y=null,_=null,P=null,oe=[],j=null,b={},R=!1,k=!0,ae=null,re=null,A=y(o.cine,0),W=!1,K=null,me=y(o.focus,.4),ye=me,ue=1,ne=[.5,.5],Z={dolly:null,zoom:null,focus:null},E={zoom:1,at:[.5,.5]},D=-9,N=0,S=1.6,M=20261219,G=[0,0,0,0],q=new Float32Array(12),B=new Float32Array(16),I=0,de=[-9,-9,-9],se=[0,0,0,0],$e=-9,Pe=2.5,C=[.5,.5,0,0],it=!1,bt=0,je=y(o.intensity,1),Me=(o.layers||[]).slice(0,io),bo=(o.zones||[]).slice(0,3),we=0,Be=0,Et=1,ce=1,Rt=!1,he=0,Ce=0,X=0,Tt=!1,lt=!document.hidden,Q=[0,0],He=[0,0],ie=!1,be=0,ut=0,ct=0,ve=[.5,.4],_e=0,De=0,qt=new Float32Array(io*wt*4),At=0,Ke=0,Ft=0,ft=0,$t=0,mt=0,Le=60,Pt=0,z=[0,0,1,1],ke=[0,0],pe=!!o.capture,dt=0;function ze(a){if(c.status!=="off"){if(c.status="off",c.reason=a,t.setAttribute("data-relief","off"),Te(),i.style.opacity="0",a==="context")i.style.transition="none",i.style.visibility="hidden";else if(e){let n=e;ht(),e=null,setTimeout(()=>{i.style.visibility="hidden";let s=n.getExtension("WEBGL_lose_context");s&&s.loseContext()},1e3)}}}function ge(){let a=l.getBoundingClientRect(),n=Math.round(a.width),s=Math.round(a.height);if(!n||!s)return!1;we=n,Be=s,Et=Math.min(te.devicePixelRatio||1,2,Math.sqrt(34e5/(we*Be)))*ce;let h=Math.max(2,Math.round(we*Et)),p=Math.max(2,Math.round(Be*Et));(i.width!==h||i.height!==p)&&(i.width=h,i.height=p,Rt=!0);let m=l.naturalWidth,f=l.naturalHeight,$=typeof o.position=="function"?o.position():o.position||[.5,.5],U=Math.max(we/m,Be/f),O=m*U,H=f*U;z=[-(we-O)*$[0]/O,-(Be-H)*$[1]/H,we/O,Be/H];let fe=ee(we*.024,y(o.least,15),42)*je*y(o.amplitude,1);ke=[fe/O,fe*(o.exact?1:.65)/H];let V=o.pivot||[.5,.5];return ne=[ee(V[0],z[0],z[0]+z[2]),ee(V[1],z[1],z[1]+z[3])],e&&A>0&&Mt(h,p),!0}function xe(a,n,s){let h=e.createTexture();return e.activeTexture(e.TEXTURE0+a),e.bindTexture(e.TEXTURE_2D,h),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.LINEAR),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.CLAMP_TO_EDGE),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.CLAMP_TO_EDGE),s?s():n?e.texImage2D(e.TEXTURE_2D,0,e.RGBA,e.RGBA,e.UNSIGNED_BYTE,n):e.texImage2D(e.TEXTURE_2D,0,e.RGBA,1,1,0,e.RGBA,e.UNSIGNED_BYTE,new Uint8Array(4)),h}function Mt(a,n){if(j&&j.w===a&&j.h===n)return;ht();let s=(m,f,$)=>{let U=W&&!$,O=xe(T.post,null,()=>e.texImage2D(e.TEXTURE_2D,0,U?e.RGBA16F:e.RGBA,m,f,0,e.RGBA,U?e.HALF_FLOAT:e.UNSIGNED_BYTE,null)),H=e.createFramebuffer();return e.bindFramebuffer(e.FRAMEBUFFER,H),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,O,0),{t:O,f:H,w:m,h:f,ok:e.checkFramebufferStatus(e.FRAMEBUFFER)===e.FRAMEBUFFER_COMPLETE}},h=m=>s(Math.max(2,Math.round(a/m)),Math.max(2,Math.round(n/m))),p=[s(a,n)].concat([2,2,4,4,8,8].map(h));if(P&&p.push(h(4),h(4)),e.bindFramebuffer(e.FRAMEBUFFER,null),j={w:a,h:n,list:p,ok:p.every(m=>m.ok)},!j.ok&&W){W=!1,ht(),Mt(a,n);return}c.post=j.ok,c.hdr=W}function ht(){j&&(j.list.forEach(a=>{e.deleteFramebuffer(a.f),e.deleteTexture(a.t)}),j=null)}function Ee(a,n){e.activeTexture(e.TEXTURE0+a),e.bindTexture(e.TEXTURE_2D,n)}function Ye(a){e.bindFramebuffer(e.FRAMEBUFFER,a?a.f:null),e.viewport(0,0,a?a.w:i.width,a?a.h:i.height)}function Ne(a,n,s,h){Ye(a),Ee(T.post,n.t),e.uniform2f(Y.u.uDir,s/a.w,h/a.h),e.drawArrays(e.TRIANGLES,0,3)}function Re(){return M=M*1664525+1013904223>>>0,M/4294967296}function Bt(a,n){let s=N++%3*4;q[s]=a,q[s+1]=n,q[s+2]=X,q[s+3]=1+Re()*9}function Lt(a,n){if(!K)return y(o.focus,.4);let s=ee(Math.round(a*(K.width-1)),0,K.width-1),h=ee(Math.round(n*(K.height-1)),0,K.height-1);return K.data[h*K.width+s]}function Ct(a,n){let s=t.getBoundingClientRect(),h=z[0]+ee((a-s.left)/s.width,0,1)*z[2],p=z[1]+ee((n-s.top)/s.height,0,1)*z[3];return[E.at[0]+(h-E.at[0])/E.zoom,E.at[1]+(p-E.at[1])/E.zoom]}function Eo(){if(E.zoom=ue,E.at[0]=ne[0],E.at[1]=ne[1],o.exact)return;let a=y(o.focus,.4),n=o.pivot||[.5,.5],s=Math.max(_e,0)*lo*je*y(o.amplitude,1)*a,h=[0,1].map(m=>{let f=-Q[m]*ke[m],$=Math.hypot(f,.15*ke[m]),U=($+f)/2,O=($-f)/2,H=z[m]+z[m+2];return[Math.max(0,U*(1-a)+O*a+Math.max(n[m]-z[m],0)*s-Math.max(z[m],0)),Math.max(0,U*a+O*(1-a)+Math.max(H-n[m],0)*s-Math.max(1-H,0))]}),p=Math.max(1,...h.map((m,f)=>z[f+2]/(z[f+2]-m[0]-m[1])));p<1.0001||(E.zoom=ue*p,h.forEach((m,f)=>{let $=z[f]+m[0]+(z[f+2]*(1-1/p)-m[0]-m[1])/2;E.at[f]=(ne[f]*(1-1/ue)+($-z[f]/p)/ue)/(1-1/E.zoom)}))}function Ro(a){if(mt+=a,$t++,mt<1||pe)return!0;if(c.fps=Math.round($t/mt),mt=0,$t=0,c.fps>Le*1.2&&(Le=60),c.fps<Le*.73&&ce>.5?(Ke=0,ce===1&&(Pt=c.fps),++At>=2&&(ce=Math.max(.5,ce*.8),c.scale=ce,At=0,Ft++,ge())):c.fps<Le*.73&&c.fps>=26&&c.fps<Pt*1.15?(Le=c.fps,ce=c.scale=1,ge()):(At=0,Ke=c.fps>=Le*.95&&ce<1&&Ft<2?Ke+1:0,Ke>=6&&(Ke=0,ce=Math.min(1,ce*1.25),c.scale=ce,ge())),o.guard&&(ft=c.fps<22&&(ce<=.5||c.fps<12)?ft+1:0,ft>=3))if(ft=0,A>0)A=0,c.guard="cine",ht(),ge();else return c.guard="off",ze("slow"),!1;return!0}function To(){let a=o.flashes;if(!a)return;if(X>=Pe){let s=a.box||[0,0,1,.5],h=a.period||[7,16];se=[s[0]+Re()*(s[2]-s[0]),s[1]+Re()*(s[3]-s[1]),0,Re()*50],$e=X,Pe=X+h[0]+Re()*(h[1]-h[0])}let n=X-$e;se[2]=n<0||n>1.4?0:(Math.min(1,n/.03)*Math.exp(-n*8)+(n>.19?.75*Math.min(1,(n-.19)/.03)*Math.exp(-(n-.19)*5):0))*y(a.strength,1)}function Ie(a){if(he=0,!e||R||!we&&!ge())return;let n=Ce?(a-Ce)/1e3:.016,s=Math.max(.001,Math.min(.1,n));if(Ce=a,X+=s,!Ro(n))return;be+=((ie?0:1)-be)*(1-Math.exp(-s/(ie?.18:.9)));let h=X,p=2*Math.PI,m=y(o.sway,1),f=(Math.sin(h*p/19)*.55+Math.sin(h*p/7.3+1.2)*.1)*m,$=Math.sin(h*p/13+.8)*.3*m;De+=s;let U=Math.min(1,De/3.6),O=Math.sin(Math.PI*U)*(1-U)*y(o.intro,1),H=He[0]*(1-be)+f*be-O*1.5*(o.introSide||1),fe=He[1]*(1-be)+$*be-ut*1.15,V=(Z.dolly==null?fo(Math.min(1,De/3.2))*.4*m+ut*.8:Z.dolly)+Math.sin(h*p/23)*.14*be*m+(ie?.12:0);_e+=(V-_e)*(1-Math.exp(-s/.35));let Qe=1-Math.exp(-s/(ie?.11:.3));Q[0]+=(H-Q[0])*Qe,Q[1]+=(fe-Q[1])*Qe;let Je=o.light||[.5,.42],et=1-Math.exp(-s/.16),tt=ie?ve[0]:Je[0]+f*.16,ot=ie?ve[1]:Je[1]+$*.12;if(c.lx=c.lx==null?tt:c.lx+(tt-c.lx)*et,c.ly=c.ly==null?ot:c.ly+(ot-c.ly)*et,ct+=((ie?1:.42)-ct)*(1-Math.exp(-s/.5)),bt+=((ie&&it?1:0)-bt)*(1-Math.exp(-s/.35)),it){let Xe=1-Math.exp(-s/.09),le=C[0],at=C[1];C[0]+=(ve[0]-le)*Xe,C[1]+=(ve[1]-at)*Xe;let yt=l.naturalWidth/l.naturalHeight,rt=1-Math.exp(-s/.22);C[2]+=(ee((C[0]-le)*yt/s*.05,-.02,.02)-C[2])*rt,C[3]+=(ee((C[1]-at)/s*.05,-.02,.02)-C[3])*rt}ue+=(y(Z.zoom,1)-ue)*(1-Math.exp(-s/.3));let We=ie&&X-D<1.6?Lt(ve[0],ve[1]):y(Z.focus,ye);me+=(We-me)*(1-Math.exp(-s/(ie?.28:.6))),c.focusZ=me,A>0&&u.sky&&X>=S&&(Bt(u.sky[0]+Re()*(u.sky[2]-u.sky[0]),u.sky[1]+Re()*(u.sky[3]-u.sky[1])),S=X+1.7+Re()*2.6),To(),Dt(),c.cam=[Q[0],Q[1]],c.status==="ready"&&!pe&&(Ve()?he=te.requestAnimationFrame(Ie):Te())}function _t(a){Eo(),e.uniform1f(a.uZoom,E.zoom),e.uniform2f(a.uZoomAt,E.at[0],E.at[1]),e.uniform4f(a.uCrop,z[0],z[1],z[2],z[3]),e.uniform2f(a.uShift,-Q[0]*ke[0],-Q[1]*ke[1]),e.uniform1f(a.uDolly,_e*lo*je*y(o.amplitude,1)),e.uniform1f(a.uTime,X),e.uniform4f(a.uTouch,C[0],C[1],C[2],C[3]),e.uniform1f(a.uHeld,bt)}function Dt(){Rt=!1;let a=A>0&&j&&j.ok,n=a?j.list:null,s=g.u;e.bindVertexArray(ae),e.useProgram(g.pr),Ye(a?n[0]:null),_t(s),e.uniform1f(s.uFx,A),e.uniform1f(s.uWake,o.wake===!1?9:De/1.5),e.uniform4fv(s.uShot,q),e.uniform4f(s.uWave,G[0],G[1],G[2],G[3]),e.uniform4f(s.uBolt,se[0],se[1],se[2],se[3]),e.uniform4fv(s.uRip,B),e.uniform2f(s.uGaze,Q[0],Q[1]),e.uniform3f(s.uLight,c.lx,c.ly,ct*Math.min(1,je)*y(o.lightGain,1));for(let m=0;m<Me.length;m++)Io(Me[m],X+(Me[m].phase||0),qt,m*wt);if(e.uniform4fv(s.uCopy,qt),e.drawArrays(e.TRIANGLES,0,3),oe.length&&A>0){e.bindVertexArray(re),e.enable(e.BLEND),e.blendFunc(e.ONE,e.ONE_MINUS_SRC_ALPHA),e.colorMask(!0,!0,!0,!1);for(let m of oe)e.useProgram(m.pr),_t(m.u),e.uniform4f(m.u.uAirQ,me,y(x.dof,1.7)*A,ee((De-.5)/1.6,0,1)*A,0),e.drawArraysInstanced(e.TRIANGLE_STRIP,0,4,m.count);e.disable(e.BLEND),e.colorMask(!0,!0,!0,!0),e.bindVertexArray(ae)}if(!a)return;e.useProgram(Y.pr),Ne(n[1],n[0],1,0),Ne(n[2],n[1],0,1),Ne(n[3],n[2],1,0),Ne(n[4],n[3],0,1),Ne(n[5],n[4],1,0),Ne(n[6],n[5],0,1);let h=o.shafts;if(P&&h){let m=y(o.far,0)-y(o.focus,.4),f=-Q[0]*ke[0],$=-Q[1]*ke[1],U=h.from[0]+f*m,O=h.from[1]+$*m,H=((U-E.at[0])*E.zoom+E.at[0]-z[0])/z[2],fe=((O-E.at[1])*E.zoom+E.at[1]-z[1])/z[3];e.useProgram(P.pr);let V=y(h.length,.75);Ye(n[7]),Ee(T.post,n[4].t),e.uniform4f(P.u.uSun,H,fe,V,i.width/i.height),e.uniform4f(P.u.uCut,y(h.threshold,.32),y(h.front,.45),1/Math.pow(y(h.radius,.5),2),1),e.drawArrays(e.TRIANGLES,0,3),Ye(n[8]),Ee(T.post,n[7].t),e.uniform4f(P.u.uSun,H,fe,V*.12,1),e.uniform4f(P.u.uCut,0,0,0,0),e.drawArrays(e.TRIANGLES,0,3)}Ye(null),e.useProgram(_.pr),Ee(T.post,n[0].t),Ee(6,n[2].t),Ee(7,n[4].t),Ee(T.b3,n[6].t),P&&h&&Ee(T.shaft,n[8].t);let p=h&&h.color||[1,.92,.8];e.uniform1f(_.u.uCut,h?y(h.front,.45):1),e.uniform4f(_.u.uSh,p[0],p[1],p[2],P&&h?y(h.strength,1)*A:0),e.uniform4f(_.u.uDof,me,y(x.dof,1.7)*A,y(x.band,.13),y(x.maxBlur,.62)),e.uniform4f(_.u.uGrade,y(x.bloomAt,.7),y(x.bloom,.55)*A,y(x.vignette,.55)*A,y(x.grain,.035)*A),e.uniform2f(_.u.uRes,i.width,i.height),e.uniform1f(_.u.uTime,X),e.drawArrays(e.TRIANGLES,0,3)}function Ve(){return k&&Tt&&lt&&!(v&&v.matches)&&!R}function vt(){if(c.status==="ready"){if(!Ve()){Te();return}i.style.opacity="1",t.setAttribute("data-relief","running"),!he&&!pe&&(Ce=0,he=te.requestAnimationFrame(Ie))}}function Te(){he&&(te.cancelAnimationFrame(he),he=0),pe||(Ce=0),c.status==="ready"&&t.setAttribute("data-relief",v&&v.matches?"reduced":"paused"),(!k||v&&v.matches)&&(i.style.opacity="0")}function pt(a){if(a.pointerType==="touch"&&!a.isPrimary)return;let n=t.getBoundingClientRect();He[0]=ee((a.clientX-n.left)/n.width,0,1)*2-1,He[1]=a.pointerType==="touch"?0:ee((a.clientY-n.top)/n.height,0,1)*2-1;let s=Ct(a.clientX,a.clientY);ve[0]=s[0],ve[1]=s[1],it||(C[0]=s[0],C[1]=s[1],it=!0),ie=!0,D=X,X-de[2]>.13&&Math.hypot(s[0]-de[0],s[1]-de[1])>.018&&Nt(s,.55)}function Nt(a,n){let s=I++%4*4;B.set([a[0],a[1],X+40,n],s),de=[a[0],a[1],X]}function It(a){if(c.status!=="ready"||A<=0||!Ve()||a.target&&a.target.closest&&a.target.closest("a,button,input,select,textarea,label,summary"))return;let n=Ct(a.clientX,a.clientY),s=Lt(n[0],n[1]);G=[n[0],n[1],s,X+.001],Nt(n,1.3),u.sky&&s<y(u.skyHide,.2)&&n[1]<(u.water?u.water[0]-.04:1)&&Bt(n[0],n[1])}function Ze(){ie=!1}function kt(){let a=t.getBoundingClientRect();ut=ee(-a.top/Math.max(1,a.height),0,1)}function zt(){c.status==="ready"&&ge()&&!he&&Ve()&&!pe&&(he=te.requestAnimationFrame(Ie))}function Ao(){zt(),Rt&&e&&c.status==="ready"&&c.lx!=null&&Dt()}function Gt(){lt=!document.hidden,lt?vt():Te()}function Ut(){v.matches?Te():vt()}function Ot(a){a.pointerType==="touch"&&Ze()}let xt=null,gt=null,Se={passive:!0};function $o(){t.addEventListener("pointermove",pt,Se),t.addEventListener("pointerdown",pt,Se),t.addEventListener("pointerleave",Ze,Se),t.addEventListener("pointerup",Ot,Se),t.addEventListener("pointercancel",Ze,Se),t.addEventListener("click",It),te.addEventListener("scroll",kt,Se),te.addEventListener("resize",zt,Se),lt=!document.hidden,document.addEventListener("visibilitychange",Gt),v&&v.addEventListener("change",Ut),xt=new IntersectionObserver(a=>{Tt=a[a.length-1].isIntersecting,Tt?vt():Te()},{threshold:.02}),xt.observe(t),gt=new ResizeObserver(Ao),gt.observe(t)}function Lo(){let a={alpha:!1,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!1,powerPreference:"high-performance",preserveDrawingBuffer:pe,failIfMajorPerformanceCaveat:!!o.hardware};if(e=i.getContext("webgl2",a),e&&o.hardware&&Do(e)){let n=e.getExtension("WEBGL_lose_context");n&&n.loseContext(),e=null}return e?(d.parallel=e.getExtension("KHR_parallel_shader_compile"),W=!o.exact&&!!(e.getExtension("EXT_color_buffer_float")||e.getExtension("EXT_color_buffer_half_float")),!0):!1}function Ge(a,n){let s=e.createProgram(),h=[[e.VERTEX_SHADER,a],[e.FRAGMENT_SHADER,n]].map(([p,m])=>{let f=e.createShader(p);return e.shaderSource(f,m),e.compileShader(f),e.attachShader(s,f),f});return e.bindAttribLocation(s,0,"p"),e.linkProgram(s),{pr:s,shaders:h,u:null}}function Ue(a){if(!e.getProgramParameter(a.pr,e.LINK_STATUS))throw new Error(a.shaders.map(n=>e.getShaderInfoLog(n)).join(`
`)+(e.getProgramInfoLog(a.pr)||""));a.shaders.forEach(n=>e.deleteShader(n)),a.u={};for(let n=0,s=e.getProgramParameter(a.pr,e.ACTIVE_UNIFORMS);n<s;n++){let h=e.getActiveUniform(a.pr,n).name.replace(/\[0\]$/,"");a.u[h]=e.getUniformLocation(a.pr,h)}return a.u=new Proxy(a.u,{get:(n,s)=>s in n?n[s]:null}),a}function ko(a){return d.parallel?new Promise(n=>{let s=()=>{R||!e||e.isContextLost()||a.every(h=>e.getProgramParameter(h.pr,d.parallel.COMPLETION_STATUS_KHR))?n():setTimeout(s,12)};s()}):Promise.resolve()}let Wt=uo("(pointer: coarse)"),St=!!(Wt&&Wt.matches);function zo(){let a=!!o.exact,n=u.rays,s={steps:St?14:20,exact:a,relight:!a,shadow:!a&&!St&&o.shadows!==!1,bursts:Math.min(6,(u.bursts||[]).length),lamps:Math.min(4,(u.lamps||[]).length),flows:Math.min(2,(u.flows||[]).length),layers:Me.length,sky:u.sky?1:0,rays:n&&n.strength>0?1:0,spark:o.spark&&o.spark[1]>0?1:0,motes:o.motes&&o.motes.alpha>0?1:0,water:u.water&&u.water[2]>0?1:0,zones:bo};return g=Ge(Yt,Vt(s)),Y=Ge(nt,Qt),_=Ge(nt,eo(a)),a||(F=Ge(nt,Zt)),o.shafts&&(P=Ge(nt,Jt)),oe=(o.air||[]).map((h,p)=>{let m=to(h),f=Ge(oo(m,11+p*37),ao(m));return f.count=Math.max(1,Math.round(m.count*(St?.6:1))),f}),ko([g,Y,_,F,P].concat(oe).filter(Boolean))}function So(){let a=new Uint8Array(16384),n=1234567;for(let s=0;s<a.length;s++)n=n*1664525+1013904223>>>0,a[s]=n>>>24;return xe(T.noise,null,()=>{e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.REPEAT),e.texImage2D(e.TEXTURE_2D,0,e.RGBA,64,64,0,e.RGBA,e.UNSIGNED_BYTE,a)})}function qo(a,n,s,h,p){if(R||!e)return;if(e.isContextLost())return ze("context");try{Ue(g),Ue(Y),Ue(_),oe.forEach(Ue),F&&Ue(F),P&&Ue(P)}catch($){return c.error=String($&&$.message||$).slice(0,2e3),ze("shader")}ae=e.createVertexArray(),re=e.createVertexArray(),e.bindVertexArray(ae),e.bindBuffer(e.ARRAY_BUFFER,e.createBuffer()),e.bufferData(e.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),e.STATIC_DRAW),e.enableVertexAttribArray(0),e.vertexAttribPointer(0,2,e.FLOAT,!1,0,0),e.pixelStorei(e.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),e.pixelStorei(e.UNPACK_COLORSPACE_CONVERSION_WEBGL,e.NONE),e.pixelStorei(e.UNPACK_ALIGNMENT,1);let m=a.naturalWidth||a.width,f=a.naturalHeight||a.height;try{if(b.img=xe(T.img,a),e.generateMipmap(e.TEXTURE_2D),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.LINEAR_MIPMAP_LINEAR),o.exact||(e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_S,e.MIRRORED_REPEAT),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_WRAP_T,e.MIRRORED_REPEAT)),K=n,b.depth=xe(T.depth,null,()=>e.texImage2D(e.TEXTURE_2D,0,e.R16F,n.width,n.height,0,e.RED,e.FLOAT,n.data)),b.bound=xe(T.bound,null,()=>{n.levels.forEach(($,U)=>e.texImage2D(e.TEXTURE_2D,U,e.RG8,$.w,$.h,0,e.RG,e.UNSIGNED_BYTE,$.data)),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MIN_FILTER,e.NEAREST_MIPMAP_NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAG_FILTER,e.NEAREST),e.texParameteri(e.TEXTURE_2D,e.TEXTURE_MAX_LEVEL,n.levels.length-1)}),b.tex0=xe(T.tex0,p[0]||null),b.tex1=xe(T.tex1,p[1]||null),b.back=xe(T.back,s||null),b.mask=xe(T.mask,h||null),b.noise=So(),F){let $=Math.min(m,1024),U=Math.round(f*$/m);b.nrm=xe(T.nrm,null,()=>e.texImage2D(e.TEXTURE_2D,0,e.RGBA,$,U,0,e.RGBA,e.UNSIGNED_BYTE,null));let O=e.createFramebuffer();e.bindFramebuffer(e.FRAMEBUFFER,O),e.framebufferTexture2D(e.FRAMEBUFFER,e.COLOR_ATTACHMENT0,e.TEXTURE_2D,b.nrm,0),e.viewport(0,0,$,U),e.useProgram(F.pr),e.uniform1i(F.u.uImg,T.img),e.uniform1i(F.u.uDepth,T.depth),e.uniform2f(F.u.uPx,1/m,1/f),e.uniform2f(F.u.uTexel,1/n.width,1/n.height),e.activeTexture(e.TEXTURE0+T.nrm),e.bindTexture(e.TEXTURE_2D,null),e.drawArrays(e.TRIANGLES,0,3),e.bindFramebuffer(e.FRAMEBUFFER,null),e.deleteFramebuffer(O),e.bindTexture(e.TEXTURE_2D,b.nrm)}}catch{return ze("texture")}ye=me=y(o.dofFocus,o.subject?Lt(o.subject[0],o.subject[1]):y(o.focus,.4)),Fo(s,p,n,m/f),i.addEventListener("webglcontextlost",$=>{$.preventDefault(),ze("context")}),ge(),o.insert?o.insert(i):(o.host||l.parentNode).appendChild(i),c.status="ready",t.setAttribute("data-relief","paused"),$o(),kt()}function Fo(a,n,s,h){e.useProgram(Y.pr),e.uniform1i(Y.u.uSrc,T.post),e.useProgram(_.pr),e.uniform1i(_.u.uScene,T.post),e.uniform1i(_.u.uB1,6),e.uniform1i(_.u.uB2,7),e.uniform1i(_.u.uB3,T.b3),e.uniform1i(_.u.uShaft,T.shaft),P&&(e.useProgram(P.pr),e.uniform1i(P.u.uSrc,T.post));let p=o.pivot||[.5,.5],m=y(o.focus,.4);oe.forEach(w=>{e.useProgram(w.pr),e.uniform1i(w.u.uImg,T.img),e.uniform1i(w.u.uDepth,T.depth),e.uniform2f(w.u.uPivot,p[0],p[1]),e.uniform1f(w.u.uFocus,m),e.uniform1f(w.u.uAspect,h)}),e.useProgram(g.pr);let f=g.u;e.uniform1i(f.uImg,T.img),e.uniform1i(f.uDepth,T.depth),e.uniform1i(f.uTex0,T.tex0),e.uniform1i(f.uTex1,T.tex1),e.uniform1i(f.uBack,T.back),e.uniform1i(f.uBound,T.bound),e.uniform1i(f.uMask,T.mask),e.uniform1i(f.uNoise,T.noise),e.uniform1i(f.uNrm,T.nrm),e.uniform1f(f.uBackOn,a?1:0),e.uniform1f(f.uFocus,m),e.uniform2f(f.uTexel,1/s.width,1/s.height),e.uniform1f(f.uAspect,h),e.uniform2f(f.uPivot,p[0],p[1]);let $=o.lightColor||[1,.88,.7];e.uniform3f(f.uLightC,$[0],$[1],$[2]);let U=new Float32Array(8),O=new Float32Array(8),H=new Float32Array([-1,0,-1,0]);Me.forEach((w,J)=>{U.set(w.box,J*4),w.lit&&H.set(w.lit,J*2),O.set([w.attach?-1:y(w.z,.5),y(w.behind,9),w.blend==="screen"?1:0,n[J]?1:0],J*4)}),e.uniform4fv(f.uBox,U),e.uniform4fv(f.uLay,O),e.uniform2fv(f.uGate,H);let fe=o.spark||[1,0,60,1],V=o.motes||{density:8,fall:0,alpha:0,radius:.08,color:[1,1,1]};e.uniform4f(f.uSpark,fe[0],fe[1],fe[2],fe[3]),e.uniform4f(f.uPart,V.density,V.fall,V.alpha,V.radius),e.uniform3f(f.uPartCol,V.color[0],V.color[1],V.color[2]);let Qe=y(o.far,0),Je=new Float32Array(24),et=new Float32Array(24),tt=new Float32Array(16),ot=new Float32Array(16);(u.bursts||[]).slice(0,6).forEach((w,J)=>{Je.set([w[0],w[1],w[2],w[3]],J*4),et.set([y(w[5],1),y(w[6],.85),y(w[7],.6),w[4]||0],J*4)}),(u.lamps||[]).slice(0,4).forEach((w,J)=>{tt.set([w[0],w[1],w[2],w[3]],J*4),ot.set([y(w[4],1),y(w[5],.85),y(w[6],.6),w[7]||1],J*4)}),e.uniform4fv(f.uBurst,Je),e.uniform4fv(f.uBurstC,et);let We=u.burstK||[.4,1.6,3,1];e.uniform4f(f.uBurstK,We[0],We[1],We[2],We[3]),e.uniform4fv(f.uLamp,tt),e.uniform4fv(f.uLampC,ot),e.uniform4f(f.uSky,Qe+.02,y(u.skyHide,Qe+.2),u.sky?u.skyR||.16:0,u.warm?1:0);let Xe=u.water||[2,0,0];e.uniform4f(f.uWater,Xe[0],Xe[1],Xe[2],0);let le=u.rays;if(le){e.uniform4f(f.uRay,le.from[0],le.from[1],le.angle,le.spread),e.uniform4f(f.uRayB,le.strength,le.z,le.count||9,y(le.reach,1.2));let w=le.color||[1,1,1];e.uniform3f(f.uRayC,w[0],w[1],w[2])}let at=new Float32Array(8),yt=new Float32Array(8),rt=new Float32Array(8);(u.flows||[]).slice(0,2).forEach((w,J)=>{at.set(w.box,J*4),yt.set([w.amp[0],w.amp[1],w.scale||6,w.speed||.3],J*4),rt.set([y(w.ref,-1),w.lum?w.lum[0]:0,w.lum?w.lum[1]:0,w.kind||1],J*4)}),e.uniform4fv(f.uFlowBox,at),e.uniform4fv(f.uFlowP,yt),e.uniform4fv(f.uFlowG,rt)}t.setAttribute("data-relief","pending");let Oe=null;v&&v.matches&&!o.loadWhenReduced?(Oe=()=>{R||v.matches||c.status!=="pending"||e||(v.removeEventListener("change",Oe),Oe=null,Xt())},v.addEventListener("change",Oe),t.setAttribute("data-relief","reduced")):Xt();function Po(){let a=[],n=0,s=h=>{n&&a.push(h-n),n=h,c.status==="pending"&&!R&&a.length<24?te.requestAnimationFrame(s):a.length>3&&a.sort((p,m)=>p-m)[a.length>>2]>28&&(Le=30)};te.requestAnimationFrame(s)}function Xt(){if(!Lo())return ze("webgl");pe||Po();let a=p=>p?co(p).catch(()=>null):Promise.resolve(null),n=No(l).then(()=>o.cors?co(l.currentSrc||l.src):l),s=ho(o.depth).then(p=>so(p,vo,!!o.exact)),h=new Promise(p=>{p(zo())});Promise.all([n,s,a(o.back),a(o.mask),Promise.all(Me.map(p=>a(p.src))),h]).then(p=>{qo(p[0],p[1],p[2],p[3],p[4]);for(let m of[p[0],p[2],p[3]].concat(p[4]))m&&m.close&&m.close()}).catch(p=>{c.error=c.error||String(p&&p.message||p),ze("load")})}return{state:c,canvas:i,setEnabled(a){k=!!a,k?vt():Te()},setIntensity(a){je=a,c.status==="ready"&&ge()},setCine(a){A=ee(a,0,1),c.status==="ready"&&(ge(),!he&&Ve()&&!pe&&(he=te.requestAnimationFrame(Ie)))},drive(a){Z.dolly=a?y(a.dolly,null):null,Z.zoom=a?y(a.zoom,null):null,Z.focus=a?y(a.focus,null):null},tick(a){c.status!=="ready"||!pe||(dt+=a,Ie(dt))},pose(a,n,s){c.status!=="ready"||!pe||(ie=!0,be=0,X=n||0,ut=0,De=1e3,Q=[a[0],a[1]],He=[a[0],a[1]],_e=a[2]||0,Z.dolly=_e,S=1e9,s&&(ve[0]=c.lx=s[0],ve[1]=c.ly=s[1],ct=y(s[2],1)),i.style.transition="none",i.style.opacity="1",Ce=0,dt+=.001,Ie(dt))},destroy(){R=!0,Te();for(let[a,n]of[["pointermove",pt],["pointerdown",pt],["pointerleave",Ze],["pointercancel",Ze],["pointerup",Ot],["click",It]])t.removeEventListener(a,n);if(v&&(v.removeEventListener("change",Ut),Oe&&v.removeEventListener("change",Oe)),te.removeEventListener("scroll",kt),te.removeEventListener("resize",zt),document.removeEventListener("visibilitychange",Gt),xt&&xt.disconnect(),gt&&gt.disconnect(),i.parentNode&&i.parentNode.removeChild(i),t.removeAttribute("data-relief"),e){let a=e.getExtension("WEBGL_lose_context");a&&a.loseContext()}}}}var Fe=window,po="symbol-relief-style",Go='[data-relief]{touch-action:pan-y pinch-zoom}[data-relief="running"] .slp-stage,[data-relief="paused"] .slp-stage{visibility:hidden}@media print{.srl-canvas{display:none!important}}',xo=(...t)=>Object.assign({},...t),Uo=t=>String(t||"").split(/[?#]/)[0].split("/").pop(),go=t=>()=>{let o=/^(-?[\d.]+)% (-?[\d.]+)%$/.exec(Fe.getComputedStyle(t).objectPosition||"");return o?[o[1]/100,o[2]/100]:[.5,.5]};function yo(t,o){let l=Fe.SymbolReliefOptions||{},v=Fe.navigator&&Fe.navigator.connection;if(v&&(v.saveData||/(^|-)2g$/.test(v.effectiveType||"")))return;let u={cors:!0,hardware:!l.software,guard:!l.unguarded,capture:!!l.capture,intensity:t.intensity,cine:t.cine,spark:t.spark,motes:t.motes,exact:t.exact},x={hero:null,scene:null},c=b=>!!b&&b.state.status==="off"&&(b.state.reason==="slow"||b.state.reason==="webgl");if(!document.getElementById(po)){let b=document.createElement("style");b.id=po,b.textContent=Go,document.head.appendChild(b)}let i=document.querySelector(".symbol-hero"),e=i&&i.querySelector(".symbol-hero-media"),d=e&&e.querySelector("img"),g="";function F(){let b=Uo(d.currentSrc||d.src);for(let R in t.views)if(b.indexOf(t.views[R].match)===0)return R;return""}function Y(){let b=F();if(b===g||c(x.hero)||(x.hero&&(x.hero.destroy(),x.hero=null),g=b,!b))return;let R=t.views[b],k=R.pivot||R.subject;x.hero=st(i,xo(u,{look:t.look},R,{img:d,pivot:k,position:go(d),introSide:k&&k[0]>.5?1:-1,insert(ae){e.insertAdjacentElement("afterend",ae)}})),_()}function _(){if(!x.hero)return;let b=i.getBoundingClientRect(),R=Math.min(1,Math.max(0,-b.top/Math.max(1,b.height)));x.hero.drive(R<.015?null:{dolly:.4+1.1*R,zoom:1+.12*R*R*(3-2*R)})}i&&d&&t.views&&(d.addEventListener("load",Y),Fe.addEventListener("scroll",_,{passive:!0}),d.complete&&d.naturalWidth&&Y());let P=[],oe=null;function j(b){if(b===oe||c(x.hero)||c(x.scene))return;let R=P.find(K=>K.node===b),k=b.querySelector("img");if(!R||!k)return;x.scene&&x.scene.destroy(),oe=b;let{depth:ae,focus:re,far:A,amplitude:W}=R.scene;x.scene=st(b,xo(u,{img:k,depth:ae,focus:re,far:A,amplitude:W,least:t.exact?15:0,pivot:[.5,.5],light:[.5,.4],position:go(k),look:t.sceneLook,insert(K){k.insertAdjacentElement("afterend",K)}}))}if(Fe.IntersectionObserver&&t.scenes){let b=new IntersectionObserver(R=>{R.forEach(k=>{k.isIntersecting&&j(k.target)})},{rootMargin:"240px 0px"});t.scenes.forEach(R=>{let k=document.querySelector('[data-living-surface="'+R.surface+'"]');k&&(P.push({node:k,scene:R}),b.observe(k))})}o.page=x}function wo(t){let o=document.getElementById("symbol-relief-config");if(!o)return;let l;try{l=JSON.parse(o.textContent)}catch{return}let v=()=>{document.readyState==="complete"?yo(l,t):Fe.addEventListener("load",()=>yo(l,t),{once:!0})};document.prerendering?document.addEventListener("prerenderingchange",v,{once:!0}):v()}window.SymbolRelief={mount:st,page:null};wo(window.SymbolRelief);})();
