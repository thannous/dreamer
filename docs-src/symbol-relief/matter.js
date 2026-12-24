// Les matières : comment une zone peinte se met à vivre.
// Chaque matière rend un morceau de GLSL, exécuté là où le masque de sa zone est posé. Il agit sur :
//   wob  : déplacement de la peinture (en hauteurs de peinture) ; FLOW(v, T) : écoulement sans fin, v par cycle de T secondes ;
//   lit  : gain de lumière (0 = inchangé) ; glow : lumière ajoutée ; voile : (couleur, opacité) posée par-dessus.
// Il lit : q (point de la peinture), a (q en hauteurs de peinture), m (force de la zone), t (secondes), lum0, low (teinte
// fondue du voisinage), fine (ce qui dépasse du voisinage : point ou trait clair), z (profondeur, 1 = proche).
// Les réglages sont inscrits en dur dans le shader : une matière absente ne coûte rien.

const f = (x) => { let s = String(Number(Number(x).toFixed(5))); if (!/[.e]/.test(s)) s += '.'; return x < 0 ? `(${s})` : s; };   // un nombre négatif entre parenthèses : « a--1. » ne compile pas
const v2 = (p) => `vec2(${f(p[0])},${f(p[1])})`;
const unit = (deg) => { const r = (deg * Math.PI) / 180; return [Math.cos(r), -Math.sin(r)]; };   // 0 = vers la droite, 90 = vers le haut

const MATTER = {
  // Surface d'eau vue en perspective : houle, reflets qui tremblent, éclats, ronds sous le doigt, impacts de pluie.
  water: {
    defaults: { horizon: -0.15, center: 0.5, amp: 0.035, scale: 1, speed: 1, gain: 0.6, shade: 0.6, swell: 0, rain: 0 },
    // Repère de la surface : Y avance comme le logarithme de la distance à l'horizon ; les vagues gardent ainsi une taille
    // proportionnelle à leur proximité, sans jamais devenir plus fines qu'un pixel au loin.
    glsl: (p) => `
      float dp=max(q.y-${f(p.horizon)},.008),fa=smoothstep(.0,.045,dp),ly=-log(dp),px=pow(dp,-.62);
      vec2 w=vec2((q.x-${f(p.center)})*uAspect*px,ly)*${f(p.scale)};
      vec4 n1=N4(w*vec2(1.1,1.7)+vec2(.05,.12)*t*${f(p.speed)});
      float p1=w.y*7.5+w.x*.7+t*${f(p.speed * 1.1)}+n1.x*2.6,p2=w.y*13.-w.x*1.6+t*${f(p.speed * 1.75)}+n1.y*3.4,p3=w.y*23.+w.x*3.1+t*${f(p.speed * 2.7)}+n1.z*3.6;
      vec4 n2=N4(vec2(w.x*7.,w.y*20.)+vec2(.35,1.4)*t*${f(p.speed)});
      float h=sin(p1)*.62+sin(p2)*.17+sin(p3)*.05,sl=cos(p1)*1.2+cos(p2)*1.05+cos(p3)*.85;
      vec2 rp=vec2(0.);float rl=0.;
      for(int i=0;i<4;i++){vec4 r=uRip[i];float ag=t-r.z;if(r.w>0.&&ag>0.&&ag<3.){
        vec2 d=(q-r.xy)*vec2(uAspect,2.6);float l=length(d),e=l-ag*.16;float g=exp(-e*e*900.)*exp(-ag*1.3)*r.w;float s=sin(e*150.);rp+=d/(l+1e-3)*s*g;rl+=s*g;}}
      wob+=(vec2(cos(p2*.7+w.x)*.55,h)+(n2.xy-.5)*vec2(1.1,.12))*${f(p.amp)}*dp*fa*m+rp*.006*m;
      vec4 g1=N4(vec2(w.x*19.,w.y*60.)+vec2(.9,3.1)*t*${f(p.speed)}),g2=N4(vec2(w.x*33.,w.y*97.)+vec2(-2.1,4.3)*t*${f(p.speed)});
      float gl=smoothstep(.56,.8,g1.x*.55+g2.y*.45)*fa,br=smoothstep(.1,.45,lum0);
      lit+=(sl*.06*${f(p.shade)}*(.35+lum0)+rl*.35)*fa*m+(gl*(.3+3.*max(fine,0.))-.07)*br*${f(p.gain)}*1.5*(1.-lum0*.55)*m;
      ${p.swell ? `FLOW(vec2(0.,dp*${f(p.swell * 0.16)}),${f(5.2 / p.speed)})` : ''}
      ${p.rain ? `{vec2 c=vec2(w.x*7.,w.y*11.);for(int k=0;k<2;k++){c+=float(k)*vec2(3.7,1.9);vec2 id=floor(c);vec4 r=H4(id+float(k)*17.);float ph=fract(t*(.55+.4*r.x)+r.y);vec2 d=fract(c)-.3-.4*r.zw;float e=(length(d)-ph*.42)*18.;float g=exp(-e*e)*(1.-ph)*(1.-ph);glow+=(low*2.2+.05)*g*${f(p.rain)}*fa*m;wob+=d*g*.004*m;}}` : ''}`,
  },
  // Eau qui file : rivière, cascade, ruissellement. `cap` est la direction du courant.
  stream: {
    defaults: { heading: -90, drift: 0.05, cycle: 1.6, amp: 0.006, scale: 1, speed: 1, gain: 0.5 },
    glsl: (p) => { const d = unit(p.heading); return `
      vec4 n=N4(a*${f(9 * p.scale)}-${v2(d)}*t*${f(1.6 * p.speed)});
      FLOW(${v2([d[0] * p.drift, d[1] * p.drift])}*(.7+n.w*.6),${f(p.cycle / p.speed)})
      wob+=(n.xy-.5)*${f(p.amp)}*m;
      lit+=(smoothstep(.55,.85,N4(vec2(dot(a,${v2([-d[1], d[0]])})*38.,dot(a,${v2(d)})*7.-t*${f(3.2 * p.speed)})*${f(p.scale)}).z)-.2)*${f(p.gain)}*(.25+lum0)*m;`; },
  },
  // Ciel de nuages : la masse dérive et se défait lentement, la lumière passe dessus.
  clouds: {
    defaults: { heading: 0, drift: 0.04, cycle: 16, amp: 0.006, scale: 1, speed: 1, shade: 0.28 },
    glsl: (p) => { const d = unit(p.heading); return `
      vec4 n=N4(a*${f(1.7 * p.scale)}+t*.015);
      FLOW(${v2([d[0] * p.drift, d[1] * p.drift])}+(n.xy-.5)*${f(p.drift * 0.9)},${f(p.cycle / p.speed)})
      wob+=(N4(a*${f(3.4 * p.scale)}+t*${f(0.05 * p.speed)}).xy-.5)*${f(p.amp)}*m;
      lit+=(N4(a*${f(1.1 * p.scale)}-${v2(d)}*t*${f(0.07 * p.speed)}).w-.5)*${f(p.shade)}*m;sky=1.;`; },
  },
  // Fumée, vapeur, encens : monte, s'enroule, se défait.
  smoke: {
    defaults: { heading: 90, drift: 0.035, cycle: 4.5, amp: 0.016, scale: 1, speed: 1, shade: 0.35 },
    glsl: (p) => { const d = unit(p.heading); return `
      vec4 n=N4(a*${f(5 * p.scale)}-${v2(d)}*t*${f(0.32 * p.speed)});
      vec4 n9=N4(a*${f(11 * p.scale)}-${v2(d)}*t*${f(0.6 * p.speed)}+n.xy*1.4);
      FLOW(${v2([d[0] * p.drift, d[1] * p.drift])}+(n.xy-.5)*${f(p.drift)},${f(p.cycle / p.speed)})
      wob+=((n.zw-.5)+(n9.xy-.5)*.5)*${f(p.amp)}*m;
      lit+=(n9.z-.5)*${f(p.shade)}*m;`; },
  },
  // Flammes : elles montent, se tordent et battent ; la zone doit couvrir la flamme et un peu d'air au-dessus.
  fire: {
    defaults: { drift: 0.03, cycle: 0.62, amp: 0.014, scale: 1, speed: 1, gain: 0.6 },
    glsl: (p) => `
      m*=smoothstep(.06,.26,dot(low,LW));
      vec4 n=N4(vec2(a.x*${f(16 * p.scale)},a.y*${f(9 * p.scale)}+t*${f(2.6 * p.speed)})),nb=N4(vec2(a.x*${f(34 * p.scale)}+3.,a.y*${f(20 * p.scale)}+t*${f(4.4 * p.speed)}));
      FLOW(vec2((n.z-.5)*${f(p.drift * 0.9)},${f(-p.drift)}*(.7+n.w*.7)),${f(p.cycle / p.speed)})
      wob+=vec2((n.x-.5)*1.5+(nb.x-.5)*.6,(n.y-.5)*1.1)*${f(p.amp)}*m;
      float fk=N4(vec2(t*${f(5.2 * p.speed)},.5)).x-.5;
      lit+=(fk*.8+(nb.z-.5)*1.1+.12)*${f(p.gain)}*smoothstep(.1,.45,lum0)*m;
      glow+=vec3(1.,.55,.2)*max(low.r-low.b,0.)*(.35+fk*.6)*${f(p.gain)}*.5*m;`,
  },
  // Vent : des rafales traversent l'image, les tiges plient depuis leur base (ancre) et frémissent. Suit aussi la main.
  wind: {
    defaults: { heading: 8, amp: 0.008, scale: 1, speed: 1, flutter: 0.3 },
    glsl: (p) => { const d = unit(p.heading), n = [-d[1], d[0]]; return `
      vec4 n=N4(a*${f(4.5 * p.scale)});
      float gu=smoothstep(.3,.75,N4(vec2(dot(a,${v2(d)})*1.1-t*${f(0.26 * p.speed)},dot(a,${v2(n)})*.8+t*.03)).x);
      float ph=n.x*9.+dot(a,${v2(d)})*${f(9 * p.scale)}-t*${f(1.7 * p.speed)};
      float sw=(sin(ph)*.6+sin(ph*2.3+n.y*7.)*.25)*(.35+gu)+gu*.55;
      ${anchor(p)}
      wob-=(${v2(d)}*sw+${v2(n)}*sin(ph*1.4+n.z*6.)*.35*(.3+gu))*${f(p.amp)}*an*m;
      ${p.flutter ? `wob+=(N4(a*${f(38 * p.scale)}+vec2(t*2.1,-t*1.7)*${f(p.speed)}).xy-.5)*${f(p.amp * p.flutter)}*(.25+gu)*an*m;` : ''}
      vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);wob-=uTouch.zw*exp(-dot(dt,dt)*28.)*an*m;
      lit+=(gu-.35)*.1*sw*m;`; },
  },
  // Étoffe, cheveux, voile : une onde part de l'attache (ancre) et s'amplifie vers le bord libre.
  cloth: {
    defaults: { heading: 0, amp: 0.009, scale: 1, speed: 1, fold: 0.35 },
    glsl: (p) => { const d = unit(p.heading), n = [-d[1], d[0]]; return `
      vec4 n=N4(a*${f(3 * p.scale)}+t*.05);
      float al=${p.anchor ? `length(a-${v2(p.anchor)}*vec2(uAspect,1.))` : `dot(a,${v2(d)})`};
      ${anchor(p)}
      float ph=al*${f(15 * p.scale)}-t*${f(1.5 * p.speed)}+n.x*4.;
      float s1=sin(ph),s2=sin(ph*1.9+n.y*5.);
      wob+=(${v2(n)}*(s1*.75+s2*.3)+${v2(d)}*cos(ph*.8+n.z*4.)*.4)*${f(p.amp)}*an*m;
      vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);wob-=uTouch.zw*.8*exp(-dot(dt,dt)*22.)*an*m;
      lit+=cos(ph)*${f(p.fold)}*.32*(.3+lum0)*an*m;`; },
  },
  // Objet suspendu : il se balance autour de son point d'attache (ancre obligatoire). amp = angle en radians.
  swing: {
    defaults: { amp: 0.02, speed: 1, phase: 0 },
    glsl: (p) => `
      vec2 d=a-${v2(p.anchor || [0.5, 0])}*vec2(uAspect,1.);float an=sin(t*${f(1.3 * p.speed)}+${f(p.phase)})*${f(p.amp)}*(.75+.25*sin(t*.31));
      wob+=vec2(-d.y,d.x)*an*m;`,
  },
  // Aile : elle se replie un peu autour de sa charnière (droite passant par l'ancre, dans la direction cap), puis se rouvre.
  wing: {
    defaults: { heading: 90, amp: 0.12, speed: 1, phase: 0, gain: 0.35 },
    glsl: (p) => { const d = unit(p.heading), n = [-d[1], d[0]]; return `
      float ws=t*${f(1.1 * p.speed)}+${f(p.phase)},wf=.5-.5*cos(ws+.9*sin(ws*.5)),pr=dot(a-${v2(p.anchor || [0.5, 0.5])}*vec2(uAspect,1.),${v2(n)});
      wob+=${v2(n)}*pr*(1./(1.-wf*${f(p.amp)})-1.)*m+${v2(d)}*sin(ws*2.)*abs(pr)*${f(p.amp * 0.12)}*m;
      lit-=wf*${f(p.gain)}*.5*m;`; },
  },
  // Souffle : la zone gonfle et se retire doucement autour d'un centre (poitrine, cœur, bulle).
  breath: {
    defaults: { amp: 0.012, speed: 1, gain: 0.1 },
    glsl: (p) => `
      float s=sin(t*${f(1.25 * p.speed)}),s3=s*.8+sin(t*${f(2.5 * p.speed)}+.6)*.2;
      wob-=(a-${v2(p.anchor || [0.5, 0.5])}*vec2(uAspect,1.))*s3*${f(p.amp)}*m;lit+=s3*${f(p.gain)}*m;`,
  },
  // Étoiles, points de lumière au loin : chacun scintille à son rythme ; parfois une étoile filante.
  stars: {
    defaults: { gain: 1.1, speed: 1, shooting: 1, threshold: 0.05 },
    glsl: (p) => `
      float bt=FK(a*${f(26)},t*${f(1.5 * p.speed)});
      float st=smoothstep(${f(p.threshold)},${f(p.threshold + 0.16)},fine);
      lit+=max((bt+.12)*${f(p.gain)},-.45)*st*m;
      ${p.shooting ? `{float sl=t/${f(17 / p.shooting)}+.55,id=floor(sl),e=fract(sl)*${f(17 / p.shooting)};vec4 r=H4(vec2(id,4.));
        if(e<1.3){vec2 o=vec2((.12+.7*r.x)*uAspect,.02+.2*r.y),dd=normalize(vec2(r.z>.5?1.:-1.,.32+.25*r.w));float al=dot(a-o,dd),pr=dot(a-o,vec2(-dd.y,dd.x)),hd=e*.55;
        float tl=smoothstep(hd-.2,hd,al)*(1.-smoothstep(hd,hd+.004,al))*step(0.,al);glow+=vec3(.92,.94,1.)*tl*tl*exp(-pr*pr*7e5)*sin(3.1416*e/1.3)*1.5*m;}}` : ''}`,
  },
  // Lumières peintes (lampes, bougies, fenêtres, guirlandes) : chacune respire seule, son halo avec elle.
  lamps: {
    defaults: { gain: 0.45, speed: 1, halo: 0.6, scale: 1, threshold: 0.3 },
    glsl: (p) => `
      float fk=FK(a*${f(4.5 * p.scale)},t*${f(p.speed)})*.75;
      float fg=fk*${f(p.gain)},fb=smoothstep(${f(p.threshold)},${f(p.threshold + 0.35)},lum0)*m;
      lit+=max(fg*(fg<0.?.7:1.),-.3)*fb;ember+=max(-fg,0.)*fb;
      glow+=low*max(dot(low,LW)-.08,0.)*max(.5+fk,0.)*${f(p.halo)}*m;`,
  },
  // Clarté d'une flamme sur ce qui l'entoure : tout bat ensemble, plus fort près de la source (ancre).
  glow: {
    defaults: { gain: 0.35, speed: 1, reach: 0.6, color: [1, 0.62, 0.3] },
    glsl: (p) => `
      vec4 n=N4(vec2(t*${f(4.6 * p.speed)},.5)),nb=N4(vec2(t*${f(1.3 * p.speed)},7.5));
      vec2 d=a-(${v2(p.anchor || [0.5, 0.5])}+(n.yz-.5)*vec2(.05,.03))*vec2(uAspect,1.);
      float fk=(n.x-.5)*.9+(nb.x-.5)*.7,at=exp(-dot(d,d)/${f(p.reach * p.reach)});
      float gg=(fk+.1)*at*${f(p.gain * 1.6)}*(.4+lum0*1.4)*m;lit+=max(gg*(gg<0.?.7:1.),-.4);ember+=min(max(-gg,0.),.5);glow+=vec3(${p.color.map(f)})*low*at*max(.12+fk*.35,0.)*${f(p.gain)}*m;`,
  },
  // Nuées d'orage : elles s'éclairent de l'intérieur, par à-coups espacés (l'heure et le lieu viennent du moteur).
  storm: {
    defaults: { gain: 1.5, radius: 0.4 },
    glsl: (p) => `
      vec2 d=a-uBolt.xy*vec2(uAspect,1.);float n=N4(a*5.+uBolt.w).x*.7+N4(a*13.+uBolt.w).y*.3;
      float e=exp(-dot(d,d)/${f(p.radius * p.radius)});
      lit+=uBolt.z*${f(p.gain)}*(e*(.35+n*1.5)+.1)*(.45+lum0)*m;glow+=vec3(.5,.45,.75)*uBolt.z*e*n*n*.3*${f(p.gain)}*m;`,
  },
  // Éclair peint : il s'efface dans la nuée et ne s'allume qu'à chaque décharge.
  bolt: {
    defaults: { rest: 0.25, gain: 1.1 },
    glsl: (p) => `
      float b=clamp(uBolt.z,0.,1.4),k=smoothstep(.02,.14,lum0-dot(textureLod(uImg,q,5.4).rgb,LW))*(1.-min(1.,${f(p.rest)}+b))*m;
      vec3 vb=textureLod(uImg,q,5.4).rgb;voile=vec4(mix(voile.rgb,vb*mix(.8,1.,smoothstep(.12,.4,dot(vb,LW))),step(voile.a,k)),max(voile.a,k));
      lit+=b*${f(p.gain)}*smoothstep(.25,.7,lum0)*m;`,
  },
  // Brume : des nappes passent, plus ou moins près ; la main les écarte. Leur teinte vient de la peinture.
  mist: {
    defaults: { heading: 0, opacity: 0.6, scale: 1, speed: 1, brightness: 1.2, shade: 0.45, drift: 0, threshold: 0.42 },
    glsl: (p) => { const d = unit(p.heading); return `
      vec2 b=a+sh*(.55-z)*vec2(uAspect,1.);
      vec4 n=N4(b*vec2(1.9,4.2)*${f(p.scale)}-${v2(d)}*t*${f(0.2 * p.speed)}+vec2(0.,t*.03)),nn=N4(b*vec2(4.3,9.5)*${f(p.scale)}-${v2(d)}*t*${f(0.42 * p.speed)}+n.xy*1.5);
      vec2 dt=(q-uTouch.xy)*vec2(uAspect,1.);
      float nk=n.x*.6+nn.y*.4,k=smoothstep(${f(p.threshold - 0.08)},${f(p.threshold + 0.3)},nk)*${f(p.opacity)}*(1.-.75*uHeld*exp(-dot(dt,dt)*18.))*m;
      lit+=(nk-.5)*${f(p.shade)}*2.*m;
      ${p.drift ? `FLOW(${v2([d[0] * p.drift, d[1] * p.drift])}+(n.zw-.5)*${f(p.drift * 0.7)},${f(9 / p.speed)})` : ''}
      voile=vec4(mix(voile.rgb,mix(low,textureLod(uImg,q,6.6).rgb,.65)*${f(p.brightness)}+.015,step(voile.a,k)),max(voile.a,k));`; },
  },
  // Fond marin : lumière dansante sur ce qui est immergé, lente ondulation.
  caustics: {
    defaults: { gain: 0.5, scale: 1, speed: 1, amp: 0.004 },
    glsl: (p) => `
      vec2 b=a*vec2(8.,12.)*${f(p.scale)};vec4 n=N4(b*.5+t*${f(0.16 * p.speed)});
      vec4 c1=N4(b+n.xy*2.2+t*${f(0.32 * p.speed)}),c2=N4(b*1.3-n.zw*2.-t*${f(0.27 * p.speed)}+7.);
      float k=max(1.-abs(c1.x-c2.x)*3.2,0.);k*=k;k*=k*(.35+n.z*1.1);
      lit+=(k*1.5-.16)*${f(p.gain)}*(.25+lum0)*m;glow+=low*k*${f(p.gain)}*.22*m;
      wob+=(n.xy-.5)*${f(p.amp)}*m;`,
  },
  // Métal, verre, soie, écailles, gemmes : une lumière glisse sur la matière, selon l'heure et le regard ; éclats rares.
  sheen: {
    defaults: { heading: 25, gain: 0.9, width: 0.16, period: 9, glint: 1 },
    glsl: (p) => { const d = unit(p.heading); return `
      float al=dot(a,${v2(d)}),ps=(fract(t/${f(p.period)})*2.6-.5)+uGaze.x*.22;
      float e=(al-ps*${f(1)})/${f(p.width)}+(N4(a*6.).x-.5)*.9;float bd=exp(-e*e);
      lit+=bd*${f(p.gain)}*(.12+lum0*1.1)*m;
      ${p.glint ? `float ec=FK(a*30.,t*.8),soft=dot(textureLod(uImg,q,1.3).rgb,LW)-dot(textureLod(uImg,q,3.5).rgb,LW);lit+=min(smoothstep(.5,.95,ec)*smoothstep(.02,.16,soft)*${f(p.glint * 1.4)},.4)*m;` : ''}`; },
  },
  // Énergie : une onde de lumière part d'un point (ancre) et ravive ce qui est déjà clair sur son passage.
  pulse: {
    defaults: { gain: 1, reach: 0.9, period: 6, threshold: 0.18 },
    glsl: (p) => `
      vec2 d=a-${v2(p.anchor || [0.5, 0.5])}*vec2(uAspect,1.);float r=length(d)+(N4(a*4.).x-.5)*.08,ph=fract(t/${f(p.period)})*${f(p.reach + 0.5)};
      float e=(r-ph)/.07,tr=exp(min(r-ph,0.)*4.5)*smoothstep(0.,.09,ph-r);float g=(exp(-e*e)+tr*.45)*(1.-smoothstep(${f(p.reach * 0.55)},${f(p.reach + 0.25)},ph));
      float br=smoothstep(${f(p.threshold)},${f(p.threshold + 0.3)},lum0);lit+=(g*1.3-.12)*br*(1.-.6*smoothstep(.5,.95,lum0))*${f(p.gain)}*m;glow+=col*g*br*.35*(1.-smoothstep(.45,.9,lum0))*${f(p.gain)}*m;`,
  },
};

// Ancre : ce qui touche l'attache ne bouge pas, l'effet grandit jusqu'à `reach`.
function anchor(p) {
  if (!p.anchor) return 'float an=1.;';
  return `float an=smoothstep(.02,${f(p.reach || 0.35)},length(a-${v2(p.anchor)}*vec2(uAspect,1.)));`;
}

function matterGlsl(zone, index) {
  const def = MATTER[zone.kind];
  if (!def) throw new Error('relief: matière inconnue ' + zone.kind);
  const p = Object.assign({}, def.defaults, zone);
  const c = 'rgb'[index];
  return `{float m=mk.${c}*lk;if(m>.004){${def.glsl(p)}}}`;
}

export { MATTER, matterGlsl, f };
