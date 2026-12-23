// Les shaders du relief : la scène (relief, matières, lumières), les normales, les flous, les faisceaux, la recomposition.
import { matterGlsl } from './matter.js';

const NOISE = `float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}`;

const SCENE_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 p;out vec2 v;
uniform float uTime;uniform vec4 uBurst[6],uBurstC[6],uBurstK,uLampC[4];
flat out vec4 vLamp;flat out vec4 vBu[6];
${NOISE}
void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);
 for(int i=0;i<4;i++){float fi=float(i);vLamp[i]=(vnoise(vec2(uTime*uLampC[i].a+fi*7.3,fi*3.1))-.5)*1.6+sin(uTime*uLampC[i].a*6.3+fi)*.12;}
 for(int i=0;i<6;i++){float w=max(uBurst[i].w,1e-3),tau=mod(uTime+uBurstC[i].a,w),die=1.-smoothstep(w*.5,w*.92,tau);vBu[i]=vec4(tau,die,exp(-tau*2.2)*uBurstK.w+die*.06*uBurstK.w,exp(-tau*5.)*uBurstK.w*.4);}
}`;
const QUAD_VERT = `#version 300 es
layout(location=0) in vec2 p;out vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}`;

// F : { steps, bursts, lamps, layers, sky, rays, spark, motes, water, zones: [], exact, relight, shadow }
function sceneFrag(F) {
  const zones = F.zones || [];
  return `#version 300 es
precision highp float;precision highp sampler2D;
#define STEPS ${F.steps}
#define NB ${F.bursts}
#define NL ${F.lamps}
#define NF ${F.flows}
#define NZ ${zones.length}
#define LAYERS ${F.layers}
#define SKY ${F.sky}
#define RAYS ${F.rays}
#define SPARK ${F.spark}
#define MOTES ${F.motes}
#define WATER ${F.water}
#define EXACT ${F.exact ? 1 : 0}
#define RELIGHT ${F.relight ? 1 : 0}
#define SHADOW ${F.shadow ? 1 : 0}
in vec2 v;flat in vec4 vLamp;flat in vec4 vBu[6];out vec4 outColor;
uniform sampler2D uImg,uDepth,uTex0,uTex1,uBack,uBound,uMask,uNoise,uNrm;
uniform float uBackOn,uFocus,uAspect,uDolly,uTime,uZoom,uFx,uWake,uHeld;uniform vec4 uCrop,uTouch,uBolt,uRip[4];uniform vec2 uShift,uTexel,uPivot,uZoomAt,uGaze;uniform vec3 uLight,uPartCol,uRayC,uLightC;
uniform vec4 uBox[2],uLay[2],uCopy[4];uniform vec2 uGate[2];uniform vec4 uSpark,uPart,uBurst[6],uBurstC[6],uBurstK,uShot[3],uSky,uWater,uLamp[4],uLampC[4],uRay,uRayB,uFlowBox[2],uFlowP[2],uFlowG[2],uWave;
#define LW vec3(.299,.587,.114)
#define D(q) textureLod(uDepth,q,0.).r
#define NR(q) textureLod(uNrm,vec2((q).x,1.-(q).y),0.)
#define STARRY ${zones.some((zone) => zone.kind === 'clouds') ? 1 : 0}
${NOISE}
// Bruit lu dans une petite texture : quatre valeurs indépendantes pour le prix d'une lecture.
vec4 N4(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(uNoise,(i+f+.5)/64.,0.);}
vec4 H4(vec2 i){return texelFetch(uNoise,ivec2(i)&63,0);}
// Vacillement de -1 à 1 : chaque case a son rythme, on fond les valeurs (et non les phases) d'une case à l'autre.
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
// Rien ne sort du cadre. Rendu d'origine : la hauteur au-dessus du plan de netteté revient à zéro sur les bords.
// Sinon, la caméra avance juste assez pour que le cadre reste plein (mount.js) : rien n'est tassé vers les bords, une lune reste
// ronde et un montant de fenêtre reste droit. Au-delà, chaque bord arrête seulement ce qui entrerait de l'extérieur : le proche
// (L > 0) et le lointain (L < 0) glissent en sens contraire, donc chacun a son bord.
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
// Une couronne de traits qui s'écartent du centre : chaque trait a sa portée, sa tête vive et sa traîne.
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
// Ce qu'une gerbe éclaire autour d'elle : la fumée, le contour des silhouettes proches, son reflet sur l'eau.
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
  // Bornes de la carte sur tout le trajet du regard, lues dans quatre cases : on ne saute que des niveaux dont la réponse est certaine.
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
  // Entre deux niveaux, le regard peut traverser le bord d'un objet : on essaie aussi la hauteur vue au niveau précédent.
  float hp=-9.;
  for(;k<STEPS;k++){
    if(hp>L){
      float h1=hgt(GO(hp));if(h1>=hp-.002){L=hp;break;}
      // Un poteau n'a pas partout la même profondeur : on réessaie à la hauteur lue, sinon le regard passe au travers.
      if(h1>L){float h2=hgt(GO(h1));if(h2>=h1-.002){L=h1;break;}if(h2>L&&hgt(GO(h2))>=h2-.002){L=h2;break;}}
    }
    if(L<=lb)break;
    float h=hgt(GO(L));if(h>=L)break;
    hp=h;pL=L;L-=dl;
  }
#endif
  // Entre le dernier niveau manqué (b) et le premier touché (a), on resserre le point d'impact.
  float a0=L,b=pL;
  for(int i=0;i<5;i++){float m=.5*(a0+b);if(m<=lb||(m<=ub&&hgt(GO(m))>=m))a0=m;else b=m;}
  // Silhouette (saut de profondeur) : ce que l'objet proche cachait n'existe pas dans la peinture, on montre le fond prolongé.
  float len=length(RUN(a0)/uTexel)+1e-4,e=1.5/len,wall=0.;
  if(span>2.*e){float st=(hgt(GO(a0-e))-hgt(GO(a0+e)))/(2.*e);
#if EXACT
    wall=smoothstep(1.,2.6,st);
#else
    // Au-delà d'un étirement du double, la matière du bord ferait des filaments : le fond prend le relais plus tôt.
    // Il faut un vrai saut : l'inégalité d'un poteau vu de très côté n'est pas un contour.
    wall=smoothstep(.5,1.1,st)*smoothstep(.02,.045,st*2.*e);
#endif
  }
  vec2 q=GO(a0),gx=dFdx(q),gy=dFdy(q);
  vec3 col=textureGrad(uImg,q,gx,gy).rgb;
  float z=D(q);
#if !EXACT
  // Un regard qui rase un contour en touche la rampe sans la voir monter : on lit aussi la pente en travers. Sinon le liseré
  // sombre de l'objet se répète en tirets sur le ciel, le long d'une aile ou d'un horizon.
  if(uBackOn>.5&&wall<1.){
    vec2 along=RUN(a0)/uTexel,across;along/=length(along)+1e-4;across=vec2(-along.y,along.x)*uTexel*1.25;along*=uTexel;
    float d0=D(q+across),d1=D(q-across),jump=abs(d0-d1);
    if(jump>.05)wall=max(wall,smoothstep(.05,.13,jump)*(1.-smoothstep(.5,.85,(z-min(d0,d1))/jump))*smoothstep(1.5,5.,len*jump));
    // Du côté que l'objet vient de quitter, la peinture garde son liseré sur quelques pixels : le fond y continue, puis s'efface.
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
      // Le regard continue sa descente dans le fond, jusqu'à la première surface qu'il y rencontre.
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
    // Le fond découvert vit et s'éclaire comme la peinture qui le borde, de l'autre côté du contour.
    if(wall>.5)q=GO(a0+6./len);
#endif
  }
  float lum0=dot(col,LW);
  vec2 wob=vec2(0.);
#if NZ
  // Matières : chaque zone du masque fait vivre ce qui y est peint.
  {
    vec3 mk=textureLod(uMask,q,0.).rgb;
    float lk=uFx*smoothstep(0.,.35,uWake-z*.8);
    if(max(mk.r,max(mk.g,mk.b))*lk>.004){
      vec2 a=q*vec2(uAspect,1.),ia=vec2(1./uAspect,1.);float t=uTime+40.;
      vec3 low=textureLod(uImg,q,4.6).rgb;
      float fine=lum0-dot(textureLod(uImg,q,3.).rgb,LW);
      vec3 glow=vec3(0.),fs=vec3(0.);vec4 voile=vec4(0.);vec2 fl=vec2(0.);float lit=0.,ember=0.,fm=.01,fT=1.,sky=0.;
${zones.map((zone, i) => `#define FLOW(V,T) {float k=m-max(${[0, 1, 2].filter((o) => o !== i && o < zones.length && !(['storm', 'bolt', 'pulse', 'glow'].includes(zones[o].kind) || (zones[o].kind === 'mist' && !zones[o].drift))).map((o) => `mk.${'rgb'[o]}`).concat('0.', '0.').slice(0, 2).join(',')})*lk;if(k>fm){fm=k;fl=(V);fT=(T);fs=vec3(${[0, 1, 2].map((o) => (o === i ? '1.' : '0.')).join(',')});}}
      ${matterGlsl(zone, i)}
#undef FLOW`).join('\n')}
      vec2 o=wob*ia;vec3 nc=col;
      if(fm>.012){
        // Écoulement sans fin : deux copies décalées d'un demi-cycle se relaient ; on rend au mélange le contraste qu'il perd.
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
          // Une étoile peinte ne suit pas les nuages : on l'ôte des copies qui coulent et on la rend à sa place.
          if(sky>.5){vec3 bs=textureLod(uImg,q,3.2).rgb;star=max(textureGrad(uImg,q,gx,gy).rgb-bs,0.)*NR(q).b;
            c0=mix(c0,min(c0,textureLod(uImg,q0,3.2).rgb),NR(q0).b);c1=mix(c1,min(c1,textureLod(uImg,q1,3.2).rgb),NR(q1).b);}
#endif
          vec3 mx=c0*n0+c1*n1,d0=c0-me,d1=c1-me,dm=mx-me;
          // Le fondu n'affadit que ce qui diffère d'une copie à l'autre : le contraste est rendu là, dans cette mesure, sans jamais creuser de noir.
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
  // Pente du relief sous le pixel : elle dit vers où la surface est tournée, pour toutes les lumières.
  vec2 gr=vec2(D(q+vec2(uTexel.x*1.5,0.))-D(q-vec2(uTexel.x*1.5,0.)),D(q+vec2(0.,uTexel.y*1.5))-D(q-vec2(0.,uTexel.y*1.5)));
#if WATER
  float wm=uWater.z>0.?(1.-smoothstep(.03,.09,z-D(vec2(uWater.y,q.y))))*smoothstep(uWater.x,uWater.x+.03,q.y):0.;
#else
  float wm=0.;
#endif
  vec3 add=vec3(0.);
#if NB || SPARK
  // Le voisinage ne sert qu'aux points déjà clairs : ailleurs les seuils annulent tout.
  float fin=0.;
  if(lum0>min(NB>0?.2:9.,SPARK>0?uSpark.x:9.)){
  vec2 o3=uTexel*3.;
  float nb=(dot(textureGrad(uImg,q+vec2(o3.x,0.),gx,gy).rgb,LW)+dot(textureGrad(uImg,q-vec2(o3.x,0.),gx,gy).rgb,LW)+dot(textureGrad(uImg,q+vec2(0.,o3.y),gx,gy).rgb,LW)+dot(textureGrad(uImg,q-vec2(0.,o3.y),gx,gy).rgb,LW))*.25;
  fin=lum0-nb;}
#endif
#if NB
  // Gerbes peintes : un front de lumière part du centre et embrase les traits ; elles s'éteignent avant la suivante.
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
  // Lumière mobile sur la matière : la touche et le relief prennent la lumière, les creux restent dans l'ombre.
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
  // Lampes de la scène : elles vacillent autour de leur éclat peint et accrochent les arêtes voisines.
  for(int i=0;i<NL;i++){
    vec4 l=uLamp[i];
    vec2 dq=(l.xy-q)*vec2(uAspect,1.);float e2=dot(dq,dq)/(l.z*l.z);if(e2>12.)continue;
    float f=vLamp[i],g=exp(-e2)*l.w*uFx;
    col*=1.+g*(f*.8+max(rimOf(dq,gr),0.)*.5);
    col+=uLampC[i].rgb*g*(.06+f*.05)*(.3+lum0);
  }
#endif
#if SPARK
  // Scintillement : les points déjà clairs s'avivent chacun à son rythme.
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
  // Rayons : des faisceaux tombent de la source, entre le fond et ce qui est peint plus près.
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
  // Poussières sur trois plans : derrière le sujet, devant lui, et tout près de l'œil.
  float mo=motes(uv,sh,uFocus-.1,uPart.x,1.,z)+motes(uv,sh,uFocus+.28,uPart.x*.62,2.,z)*.85+motes(uv,sh,1.14,uPart.x*.34,3.,z)*.6;
  col+=uPartCol*mo*uPart.z*(1.+shaft*4.);
#endif
#if SKY
  // Gerbes nouvelles : une fusée monte, éclate en couronne, retombe et s'éteint, sur le plan du ciel.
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
  // Onde au clic : un anneau de lumière traverse la scène en suivant son relief.
  if(uWave.w>0.){
    float tw=uTime-uWave.w;
    if(tw>0.&&tw<3.2){
      float dw=(length(vec3((q.x-uWave.x)*uAspect,q.y-uWave.y,(z-uWave.z)*.7))-tw*.5)/.035;
      float rg=exp(-dw*dw)*exp(-tw*1.2);
      col*=1.+rg*1.3;col+=vec3(1.,.9,.74)*rg*.22*(.3+lum0);
    }
  }
  // La profondeur de ce qui est visible part avec la couleur : la mise au point s'en sert.
  outColor=vec4(col,z);
}`;
}

// Normales de la matière (une seule fois au montage) : le relief de la scène, plus celui de la touche de peinture.
const NORMAL_FRAG = `#version 300 es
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
  // Étoile : un point plus clair que tout ce qui l'entoure ; un liseré de nuage, clair dans deux directions, n'en est pas un.
  float st=0.;
  for(int j=0;j<9;j++){vec2 p=vec2(j%3-1,j/3-1)*uPx*3.;float c0=L(p,.8),ring=0.;
    for(int i=0;i<8;i++){float an=float(i)*.7854;ring=max(ring,L(p+vec2(cos(an),sin(an))*uPx*9.,1.));}
    st=max(st,smoothstep(.03,.09,c0-ring)*(j==4?1.:.9));}
  // Écart : 0 tout contre un objet plus proche, 1 au large. Une matière qui s'écoule n'emporte pas le liseré d'une silhouette.
  float z=D(vec2(0.)),up=0.;
  for(int i=0;i<12;i++){float an=float(i)*.5236;vec2 p=vec2(cos(an),sin(an))*uTexel;up=max(up,max(D(p*3.),mix(z,D(p*6.5),.6))-z);}
  o=vec4(g*.5+.5,st,1.-smoothstep(.035,.09,up));
}`;

const BLUR_FRAG = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec2 uDir;
void main(){vec2 t=vec2(v.x,1.-v.y);
  o=texture(uSrc,t)*.227027+(texture(uSrc,t+uDir*1.384615)+texture(uSrc,t-uDir*1.384615))*.316216+(texture(uSrc,t+uDir*3.230769)+texture(uSrc,t-uDir*3.230769))*.07027;}`;

// Faisceaux : les clartés de l'image, étirées depuis leur source ; ce qui passe devant elle découpe la lumière.
const SHAFT_FRAG = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uSrc;uniform vec4 uSun;uniform vec4 uCut;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){vec2 t=vec2(v.x,1.-v.y),s=vec2(uSun.x,1.-uSun.y),d=(s-t)*uSun.z/10.;float j=uCut.w>0.?hash(gl_FragCoord.xy)-.5:0.;vec3 c=vec3(0.);float k=1.,w=0.;
  for(int i=0;i<10;i++){vec4 x=texture(uSrc,t+d*(float(i)+j));vec3 r=x.rgb;
    if(uCut.w>0.){float l=dot(r,vec3(.299,.587,.114));vec2 e=(t+d*float(i)-s)*vec2(uSun.w,1.);r*=smoothstep(uCut.x,uCut.x+.3,l)*(1.-smoothstep(uCut.y,uCut.y+.15,x.a))*exp(-dot(e,e)*uCut.z);}
    c+=r*k;w+=k;k*=.94;}
  vec2 fa=(t-s)*vec2(uCut.w>0.?uSun.w:0.,uCut.w>0.?1.:0.);o=vec4(c/w*exp(-dot(fa,fa)*2.2),1.);}`;

// Recomposition : mise au point (ce qui s'écarte du plan visé prend le flou), halo, faisceaux, vignette, grain.
const compFrag = (exact) => `#version 300 es
#define EXACT ${exact ? 1 : 0}
precision highp float;in vec2 v;out vec4 o;
uniform sampler2D uScene,uB1,uB2,uB3,uShaft;uniform vec4 uDof,uGrade;uniform vec2 uRes;uniform float uTime,uCut;uniform vec4 uSh;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 over(vec3 c){float l=mix(dot(c,vec3(.299,.587,.114)),max(c.r,max(c.g,c.b)),.35);return c*max(l-uGrade.x,0.)/max(l,.001);}
void main(){vec2 t=vec2(v.x,1.-v.y);
  vec4 s=texture(uScene,t);
#if !EXACT
  // Silhouettes : là où la profondeur saute, la couleur est lissée le long du contour, jamais en travers de la touche.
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
  // Un premier plan flou déborde sur ce qui l'entoure (profondeur floutée) ; le lointain se voile moins que lui.
  float zn=max(max(s.a,b2.a)-uDof.x,0.),zf=max(uDof.x-s.a,0.)*.55;
  float coc=clamp((max(zn,zf)-uDof.z)*uDof.y,0.,uDof.w);
  vec3 col=mix(s.rgb,b1,smoothstep(0.,.5,coc));
  col=mix(col,b2.rgb,smoothstep(.4,1.,coc)*.85);
#if EXACT
  col+=(max(b2.rgb-uGrade.x,0.)*.7+max(b3-uGrade.x,0.)*1.1)*uGrade.y;
#else
  // Halo : seuil commun aux trois couleurs, une lune pêche garde sa teinte ; il baigne le voisinage plus que la source elle-même.
  float sl=dot(col,vec3(.299,.587,.114));
  col+=(over(b2.rgb)*.7+over(b3)*1.1)*uGrade.y*(1.-.65*smoothstep(.45,.9,sl));
#endif
  // Les faisceaux passent derrière ce qui est proche, et s'ajoutent moins à ce qui est déjà clair.
  if(uSh.w>0.){vec3 r=texture(uShaft,t).rgb;r*=smoothstep(.0,.5,dot(r,vec3(.45)));float l=dot(col,vec3(.299,.587,.114));col+=r*uSh.rgb*uSh.w*.5*(1.-min(l*1.15,1.))*(1.-.8*smoothstep(uCut,uCut+.25,s.a));}
#if EXACT
  vec3 hi=max(col-.82,0.);col=col-hi+hi/(1.+hi*1.5);
#else
  // Épaule douce : une lumière ajoutée s'approche du blanc sans jamais y écraser la peinture, ni perdre sa teinte.
  float mx=max(col.r,max(col.g,col.b));
  if(mx>.88){float t=(mx-.88)/.12;t*=t;t*=t;float mn=.88+.12*pow(t/(1.+t),.25);col=mix(col*(mn/mx),min(col,mn),mix(.35,.85,smoothstep(1.,1.8,mx)));}
#endif
  vec2 c=v-.5;
  col*=1.-dot(c,c)*uGrade.z;
  col+=(hash(v*uRes+fract(uTime)*91.7)-.5)*uGrade.w;
  o=vec4(col,1.);}`;

export { SCENE_VERT, QUAD_VERT, sceneFrag, NORMAL_FRAG, BLUR_FRAG, SHAFT_FRAG, compFrag };
