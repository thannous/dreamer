/*!
 * symbol-relief.js · Noctalia · relief des tableaux de l'atlas
 * Fiches du site : réglages lus dans <script type="application/json" id="symbol-relief-config"> (voir « Sur les fiches du site » en fin de fichier).
 *
 * Donne une vraie profondeur à un tableau peint d'un seul tenant, à partir d'une carte de
 * profondeur en niveaux de gris (blanc = proche). Un seul canevas WebGL, posé sur l'image :
 *   - chaque pixel se décale selon sa distance (lancer de rayon court dans la carte), le plan
 *     de netteté `focus` reste immobile : le sujet ne bouge pas, le premier plan et le fond
 *     glissent en sens opposés ;
 *   - les deux textures du pack (calque et accent) vivent dans la même scène : sur un plan à
 *     leur propre distance, masquées par ce qui est peint devant elles, ou fixées à la surface ;
 *   - une lumière chaude suit le pointeur (ou la dérive au repos) : elle réveille les points
 *     déjà clairs et accroche les arêtes tournées vers elle.
 *   - la caméra avance dans la scène (à l'arrivée, au défilement) : le premier plan grandit plus
 *     vite que le fond ; les points clairs scintillent ; des poussières flottent sur trois plans.
 *   - rendu « cinéma » (setCine) : la scène est d'abord peinte hors écran avec sa profondeur, puis
 *     recomposée : mise au point qui suit le regard (ce qui s'éloigne du plan visé devient flou),
 *     halo des lumières, vignette, grain ;
 *   - scène vivante (config.life) : gerbes peintes qui s'embrasent par vagues et gerbes nouvelles
 *     qui éclatent, éclairent la fumée, l'eau et le contour des silhouettes ; lampes qui vacillent ;
 *     rayons de lumière ; surfaces qui ondulent (eau, voile) ; onde de lumière au clic.
 * Sources de mouvement, une seule à la fois : pointeur (ordinateur), doigt et défilement
 * (téléphone), dérive lente au repos. Aucun capteur, aucune permission.
 * Amélioration progressive : sans WebGL, image ou carte en échec, mouvement réduit → l'image
 * d'origine reste telle quelle. À l'arrêt (décalage nul), le canevas est identique à l'image.
 * Le rendu s'arrête hors écran et dans un onglet masqué, et baisse seul sa résolution si
 * l'appareil ne tient pas la cadence. Avec config.guard, un appareil qui reste sous 22 images par
 * seconde à la résolution la plus basse perd d'abord le rendu cinéma, puis le relief ; avec
 * config.hardware, un navigateur sans carte graphique ne démarre pas le relief et ne télécharge rien.
 * Contrôle, sur l'élément monté : [data-relief="pending|reduced|running|paused|off"].
 *
 * API : SymbolRelief.mount(hero, config) → { setEnabled, setIntensity, setCine, drive, destroy, state }
 *   drive({ dolly, zoom, focus }) : la page pilote la caméra (défilement) ; null rend la main au moteur.
 *   config = { img: HTMLImageElement, position: [x, y] (object-position, 0..1) ou fonction qui le rend,
 *              cors?: charger une copie lisible de l'image (image d'un autre domaine), insert?: fonction(canvas),
 *              guard?, hardware? (voir plus haut),
 *              depth: url, focus: 0..1, layers: [layer…], pivot?: [x, y] (sujet, en fractions de peinture),
 *              spark?: [seuil, force, finesse, vitesse], motes?: { density, fall, alpha, radius, color },
 *              cine?: 0..1, dofFocus?: plan net au repos, life?: { bursts, burstK, sky, skyR, water, lamps, rays, flows } }
 *   life.bursts = [[x, y, rayon (hauteurs de peinture), période, phase, r, g, b]…] gerbes ou guirlandes peintes
 *   life.burstK = [niveau éteint, éclat, vitesse du front, éclair], life.warm : seuls les tons chauds s'embrasent (guirlande)
 *   life.sky = [x0, y0, x1, y1] où naissent les gerbes nouvelles, life.skyR leur rayon, life.skyHide la profondeur qui les masque
 *   life.water = [ligne d'horizon y, colonne de référence x, force des reflets]
 *   life.lamps = [[x, y, rayon, force, r, g, b, vitesse]…], life.rays = { from, angle, spread, strength, z, count, reach, color }
 *   life.flows = [{ box: [x0, y0, x1, y1], amp: [x, y], scale, speed, ref: colonne ou -1, lum: [bas, haut], kind: 1 eau | 2 étoffe }]
 *   layer = { src, box: [x, y, w, h] (fractions de la peinture), motion: 'drift'|'flow'|'pulse',
 *             move?: [dx, dy] (en boîtes), dur, op: [min, max], copies?, blend?: 'screen',
 *             z?: distance du plan (0 loin … 1 proche), attach?: true (fixé à la surface),
 *             behind?: profondeur au-delà de laquelle la scène masque le calque,
 *             lit?: [bas, haut] luminance de la peinture sous laquelle le calque disparaît (derrière une vitre) }
 */
(function (root) {
  'use strict';

  var MQ_REDUCED = '(prefers-reduced-motion: reduce)';
  var MAX_LAYERS = 2, MAX_COPIES = 2;

  var VERT = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';

  function frag(steps) {
    return [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH',
      'precision highp float;',
      '#else',
      'precision mediump float;',
      '#endif',
      '#define STEPS ' + steps,
      'varying vec2 v;',
      'uniform sampler2D uImg,uDepth,uTex0,uTex1,uBack;',
      'uniform float uBackOn;',      // 1 si le fond prolongé (config.back) est chargé
      'uniform vec4 uCrop;',        // peinture = uCrop.xy + écran * uCrop.zw
      'uniform vec2 uShift;',       // décalage de la caméra, en fractions de peinture par unité de profondeur
      'uniform float uFocus;',
      'uniform vec2 uTexel;',       // un texel de la carte de profondeur
      'uniform float uAspect;',     // largeur / hauteur de la peinture
      'uniform vec3 uLight;',       // position (peinture) et intensité de la lumière
      'uniform vec4 uBox[2];',
      'uniform vec4 uLay[2];',      // x: plan z (ou -1 = fixé à la surface), y: masque au-delà de, z: fondu (1 = screen), w: actif
      'uniform vec4 uCopy[4];',     // par copie : xy décalage (en boîtes), z opacité
      'uniform vec2 uGate[2];',     // visible seulement là où la peinture est claire (vitre) : seuils de luminance, x<0 = sans
      'uniform float uDolly;',      // avancée de la caméra : ce qui est proche grandit plus vite que le fond
      'uniform vec2 uPivot;',       // point vers lequel la caméra avance (le sujet)
      'uniform float uTime;',
      'uniform vec4 uSpark;',       // scintillement des points clairs : seuil, force, finesse, vitesse
      'uniform vec4 uPart;',        // poussières en suspension : densité, vitesse de chute, opacité, rayon
      'uniform vec3 uPartCol;',
      'uniform float uZoom;',       // la caméra se rapproche : zoom autour de uZoomAt (en coordonnées de peinture)
      'uniform vec2 uZoomAt;',
      'uniform float uFx;',         // force de la scène vivante (0 = aucune)
      'uniform vec4 uBurst[6];',    // gerbes peintes : x, y, rayon (hauteurs de peinture), période
      'uniform vec4 uBurstC[6];',   // couleur de l'éclat, phase
      'uniform vec4 uBurstK;',      // niveau éteint, éclat au passage du front, vitesse du front, éclair
      'uniform vec4 uShot[3];',     // gerbes nouvelles : x, y, départ, graine
      'uniform vec4 uSky;',         // leur plan : z, masqué au-delà de, rayon ; w = 1 si seuls les tons chauds s'embrasent (guirlande)
      'uniform vec4 uWater;',       // ligne d'horizon y, colonne de référence x, force des reflets
      'uniform vec4 uLamp[4];',     // lampes : x, y, rayon, force
      'uniform vec4 uLampC[4];',    // couleur, vitesse du vacillement
      'uniform vec4 uRay;',         // rayons : source x, y, angle central (0 = vers le bas), demi-ouverture
      'uniform vec4 uRayB;',        // force, plan z, nombre de faisceaux, portée
      'uniform vec3 uRayC;',
      'uniform vec4 uFlowBox[2];',  // surfaces qui ondulent : x0, y0, x1, y1
      'uniform vec4 uFlowP[2];',    // amplitude x, y, échelle, vitesse
      'uniform vec4 uFlowG[2];',    // colonne de référence (ou -1), luminance basse, haute, genre (1 eau, 2 étoffe, 0 = sans)
      'uniform vec4 uWave;',        // onde au clic : x, y, profondeur, départ
      '#define LW vec3(.299,.587,.114)',
      'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}',
      // Poussières sur un plan à la distance zp : elles glissent avec lui et passent derrière ce qui est peint plus près.
      'float motes(vec2 uv,vec2 sh,float zp,float dens,float seed,float z){',
      '  vec2 p=(uv-sh*(zp-uFocus))*vec2(uAspect,1.)*dens+vec2(seed*7.1+sin(uTime*.11+seed)*.3,seed*3.7-uTime*uPart.y*dens*(.7+seed*.2));',
      '  vec2 i=floor(p),f=fract(p);',
      '  float h=hash(i+seed*13.);',
      '  vec2 c=vec2(.25)+.5*vec2(hash(i+seed*5.+.37),hash(i+seed*9.+.71));',
      '  float rad=uPart.w*(.5+h);',
      '  float a=(1.-smoothstep(rad*.15,rad,length(f-c)))*step(.45,h)*(.55+.45*sin(uTime*(.6+h)+h*40.));',
      '  return a*(1.-smoothstep(zp-.03,zp+.03,z));',
      '}',
      // Hauteur au-dessus du plan de netteté, ramenée à zéro sur les bords : rien ne sort du cadre.
      'float edge(vec2 q){vec2 e=smoothstep(vec2(0.),vec2(.055),q)*smoothstep(vec2(0.),vec2(.055),1.-q);return e.x*e.y;}',
      'float hgt(vec2 q){return (texture2D(uDepth,q).r-uFocus)*edge(q);}',
      'float bhgt(vec2 q){return ((texture2D(uBack,q).a*255.-64.)/191.-uFocus)*edge(q);}',
      'float rimOf(vec2 dq,vec2 gr){return clamp(-dot(gr,normalize(dq+1e-4))*9.,-.6,1.);}',
      // Une couronne de traits qui s'écartent du centre : chaque trait a sa portée, sa tête vive et sa traîne.
      'float ring(vec2 d,float tb,float R,float K,float seed){',
      '  float r0=min(length(d),R*1.15);d.y-=.3*r0*r0/R*smoothstep(0.,1.6,tb);',   // les traits retombent en arc, comme sous leur poids
      '  float r=length(d),an=atan(d.y,d.x);',
      '  float a=an/6.2831853*K+seed;float id=mod(floor(a),K),fr=fract(a)-.5;',
      '  float head=R*(.5+.55*hash(vec2(id,seed)))*(1.-exp(-tb*2.7));',
      '  float tail=head*smoothstep(.5,3.4,tb)*.85;',
      '  float along=smoothstep(tail,head,r)*(1.-smoothstep(head,head+R*.03,r));',
      '  float wid=fr*6.2831853/K*r,th=R*.004+r*.022;',          // fin au centre, plus large vers la tête
      '  float across=exp(-wid*wid/(th*th));',
      '  float hg=(r-head)/(R*.035);',
      '  float tw=tb>1.4?.5+.5*hash(vec2(id+floor(uTime*20.),seed)):1.;',
      '  float grain=.65+.35*vnoise(vec2(r/R*26.,id*3.7+seed));', // matière du trait, pour qu'il ne soit pas un bâton lisse
      '  return (along*sqrt(along)*across*grain+exp(-hg*hg)*across*1.6)*exp(-tb*.95)*tw;',
      '}',
      // Ce qu'une gerbe éclaire autour d'elle : la fumée, le contour des silhouettes proches, son reflet sur l'eau.
      'vec3 glowOf(vec3 tint,vec2 at,float R,float fl,vec2 q,vec2 gr,float z,float lum,float wm){',
      '  vec2 dq=(at-q)*vec2(uAspect,1.);float d2=dot(dq,dq);',
      '  vec3 o=tint*fl*exp(-d2/(R*R*5.))*.2*(.2+lum);',
      '  o+=tint*fl*max(rimOf(dq,gr),0.)*exp(-d2*1.2)*.28*smoothstep(uSky.y-.05,uSky.y+.1,z);',
      '  if(wm>0.){float wx=dq.x/R,dep=q.y-uWater.x;',
      '    o+=tint*fl*exp(-wx*wx*.7)*exp(-dep*3.5)*(.5+.5*sin(q.y*300.-uTime*2.5+vnoise(q*vec2(30.,90.))*7.))*uWater.z*wm*(.25+lum*1.6);}',
      '  return o;',
      '}',
      'vec4 layer(sampler2D t,vec4 box,vec4 lay,vec4 c0,vec4 c1,vec2 gate,vec2 uv,vec2 sh,vec2 q,float z,float lum){',
      '  if(lay.w<.5) return vec4(0.);',
      '  vec2 at=lay.x<0.?q:uv-sh*(lay.x-uFocus)*edge(uv);',
      '  vec2 b=(at-box.xy)/box.zw;',
      '  if(b.x<0.||b.y<0.||b.x>1.||b.y>1.) return vec4(0.);',
      '  vec4 s=vec4(0.);',
      '  vec2 t0=b-c0.xy;vec4 a=texture2D(t,t0);a.a*=c0.z*step(0.,t0.x)*step(0.,t0.y)*step(t0.x,1.)*step(t0.y,1.);',
      '  s=vec4(a.rgb*a.a,a.a);',
      '  if(c1.z>0.){vec2 t1=b-c1.xy;vec4 d=texture2D(t,t1);d.a*=c1.z*step(0.,t1.x)*step(0.,t1.y)*step(t1.x,1.)*step(t1.y,1.);s=vec4(s.rgb*(1.-d.a)+d.rgb*d.a,s.a+d.a*(1.-s.a));}',
      '  if(gate.x>=0.) s*=smoothstep(gate.x,gate.y,lum);',
      '  return s*(1.-smoothstep(lay.y-.035,lay.y+.035,z));',
      '}',
      'void main(){',
      '  vec2 uv=uCrop.xy+v*uCrop.zw;',
      '  uv=uZoomAt+(uv-uZoomAt)/uZoom;',
      '  float hi=1.-uFocus,lo=-uFocus,dl=(hi-lo)/float(STEPS);',
      '  vec2 sh=uShift+(uv-uPivot)*uDolly;',
      '  float L=hi;vec2 q=uv-sh*L;float s=hgt(q);float pL=L;',
      '  for(int i=0;i<STEPS;i++){if(s>=L)break;pL=L;L-=dl;q=uv-sh*L;s=hgt(q);}',
      // Entre le dernier niveau manqué (b) et le premier touché (a), on resserre le point d'impact.
      '  float a=L,b=pL;',
      '  for(int i=0;i<5;i++){float m=.5*(a+b);if(hgt(uv-sh*m)>=m)a=m;else b=m;}',
      // Surface continue : on garde l'impact. Silhouette (saut de profondeur) : ce que l'objet proche
      // cachait n'existe pas, on prolonge le fond en miroir depuis le contour au lieu de l'étirer.
      // La pente du relief le long du regard dit de combien l'image s'étire (1 = pas du tout) ; au-delà de 2 c'est un flanc.
      '  float len=length(sh/uTexel)+1e-4,e=1.5/len;',
      '  float st=(hgt(uv-sh*(a-e))-hgt(uv-sh*(a+e)))/(2.*e);',
      '  float wall=smoothstep(1.,2.6,st);',
      '  q=uv-sh*a;',
      '  vec3 col=texture2D(uImg,q).rgb;',
      '  float z=texture2D(uDepth,q).r;',
      // Sur un flanc, ce que l'objet proche cachait n'existe pas dans la peinture.
      '  if(wall>0.){',
      '    if(uBackOn>.5){',
      // Fond prolongé fourni : on cherche où le regard le touche, il reste fixe sous l'objet qui glisse.
      '      float lb=a;for(int i=0;i<4;i++){lb=bhgt(uv-sh*lb);}',
      '      vec4 bk=texture2D(uBack,uv-sh*lb);',
      '      col=mix(col,bk.rgb,wall);z=mix(z,(bk.a*255.-64.)/191.,wall);',
      '    }else{',
      // Sans lui : le fond voisin, repris en miroir depuis le contour et adouci, plutôt que d'étirer le contour.
      '      float ls=a+6./len,sb=hgt(uv-sh*ls);vec2 qm=uv-sh*(2.*ls-sb);',
      '      col=mix(col,texture2D(uImg,qm,1.5).rgb,wall);z=mix(z,texture2D(uDepth,qm).r,wall);',
      '    }',
      '  }',
      '  float lum0=dot(col,LW);',
      // Surfaces vivantes : l'eau et les reflets ondulent, l'étoffe claire respire.
      '  vec2 fd=vec2(0.);',
      '  for(int i=0;i<2;i++){',
      '    vec4 g=uFlowG[i];if(g.w<.5)continue;',
      '    vec4 bx=uFlowBox[i],fp=uFlowP[i];',
      '    vec2 rel=(q-bx.xy)/(bx.zw-bx.xy);',
      '    float m=smoothstep(0.,.12,rel.x)*smoothstep(0.,.12,rel.y)*smoothstep(0.,.12,1.-rel.x)*smoothstep(0.,.06,1.-rel.y);',
      '    if(g.x>=0.)m*=1.-smoothstep(.03,.09,z-texture2D(uDepth,vec2(g.x,q.y)).r);',
      '    if(g.z>0.)m*=smoothstep(g.y,g.z,lum0);',
      '    vec2 pn=q*vec2(uAspect,1.)*fp.z*(g.w<1.5?vec2(.22,3.2):vec2(1.));float ft=uTime*fp.w;',
      '    vec2 n=vec2(vnoise(pn+vec2(ft,-ft*.6)),vnoise(pn*1.3+vec2(-ft*.7,ft)+17.))-.5;',
      '    fd+=n*fp.xy*m*(g.w<1.5?.35+rel.y:1.);',
      '  }',
      '  fd*=uFx*(1.-wall);',
      '  if(dot(fd,fd)>1e-10){col=mix(texture2D(uImg,q+fd).rgb,col,wall);lum0=dot(col,LW);}',
      // Pente du relief sous le pixel : elle dit vers où la surface est tournée, pour toutes les lumières.
      '  vec2 gr=vec2(texture2D(uDepth,q+vec2(uTexel.x*1.5,0.)).r-texture2D(uDepth,q-vec2(uTexel.x*1.5,0.)).r,texture2D(uDepth,q+vec2(0.,uTexel.y*1.5)).r-texture2D(uDepth,q-vec2(0.,uTexel.y*1.5)).r);',
      '  float wm=uWater.z>0.?(1.-smoothstep(.03,.09,z-texture2D(uDepth,vec2(uWater.y,q.y)).r))*smoothstep(uWater.x,uWater.x+.03,q.y):0.;',
      '  vec3 add=vec3(0.);',
      // Les points et les traits fins (plus clairs que leur voisinage) : eux seuls s'embrasent ou scintillent, pas les plages claires.
      '  vec2 o3=uTexel*3.;',
      '  float nb=(dot(texture2D(uImg,q+vec2(o3.x,0.)).rgb,LW)+dot(texture2D(uImg,q-vec2(o3.x,0.)).rgb,LW)+dot(texture2D(uImg,q+vec2(0.,o3.y)).rgb,LW)+dot(texture2D(uImg,q-vec2(0.,o3.y)).rgb,LW))*.25;',
      '  if(uFx>0.){',
      // Gerbes peintes : un front de lumière part du centre et embrase les traits ; elles s'éteignent avant la suivante.
      '  for(int i=0;i<6;i++){',
      '    vec4 bu=uBurst[i];if(bu.z<=0.)continue;',
      '    vec4 c=uBurstC[i];',
      '    float tau=mod(uTime+c.a,bu.w);',
      '    float r=length((q-bu.xy)*vec2(uAspect,1.))/bu.z;',
      '    float age=tau+log(1.-min(r,.96))/uBurstK.z;',
      '    float die=1.-smoothstep(bu.w*.5,bu.w*.92,tau);',
      '    float gain=mix(uBurstK.x,uBurstK.x+(1.-uBurstK.x)*die+uBurstK.y*exp(-max(age,0.)*1.6),smoothstep(-.3,.05,age));',
      // Éteinte, une gerbe garde la clarté d'une traînée de fumée : jamais plus sombre que le ciel autour.
      '    float gn=mix(1.,gain,smoothstep(.2,.5,lum0)*smoothstep(.02,.12,lum0-nb)*mix(1.,smoothstep(.02,.14,col.r-col.b),uSky.w)*(1.-smoothstep(.9,1.15,r))*uFx);',
      '    col*=gn<1.?max(gn,min(1.,.3/max(lum0,.001))):gn;',
      '    float fl=exp(-tau*2.2)*uBurstK.w;',
      '    add+=c.rgb*exp(-r*r*34.)*exp(-tau*5.)*uBurstK.w*.4+glowOf(c.rgb,bu.xy,bu.z,fl+die*.06*uBurstK.w,q,gr,z,lum0,wm);',
      '  }',
      '  }',
      // Lumière : halo doux, éclat des points clairs, arêtes tournées vers elle.
      '  if(uLight.z>0.){',
      '    vec2 dq=(uLight.xy-q)*vec2(uAspect,1.);',
      '    float d2=dot(dq,dq);',
      '    float halo=exp(-d2*7.);',
      '    float rim=rimOf(dq,gr);',
      '    float lum=dot(col,LW);',
      '    vec3 warm=vec3(1.,.9,.74);',
      '    col*=1.+uLight.z*(halo*.2+rim*exp(-d2*3.2)*.55);',
      '    col+=warm*smoothstep(.36,.9,lum)*(1.-lum*.7)*halo*.3*uLight.z;',
      '  }',
      // Lampes de la scène : elles vacillent autour de leur éclat peint et accrochent les arêtes voisines.
      '  for(int i=0;i<4;i++){',
      '    vec4 l=uLamp[i];if(l.w<=0.)continue;',
      '    vec2 dq=(l.xy-q)*vec2(uAspect,1.);float fi=float(i);',
      '    float f=(vnoise(vec2(uTime*uLampC[i].a+fi*7.3,fi*3.1))-.5)*1.6+sin(uTime*uLampC[i].a*6.3+fi)*.12;',
      '    float g=exp(-dot(dq,dq)/(l.z*l.z))*l.w*uFx;',
      '    col*=1.+g*(f*.8+max(rimOf(dq,gr),0.)*.5);',
      '    col+=uLampC[i].rgb*g*(.06+f*.05)*(.3+lum0);',
      '  }',
      // Scintillement : les points déjà clairs (guirlande, gerbes, reflets) s'avivent chacun à son rythme.
      '  if(uSpark.y>0.){',
      '    float tt=uTime*uSpark.w,ft=floor(tt);vec2 qs=q*vec2(uAspect,1.)*uSpark.z;',
      '    float tw=smoothstep(.5,.85,mix(vnoise(qs+ft*17.3),vnoise(qs+(ft+1.)*17.3),smoothstep(0.,1.,fract(tt))));',
      '    float sp=smoothstep(uSpark.x,uSpark.x+.22,lum0)*smoothstep(.03,.15,lum0-nb)*tw*uSpark.y;',
      '    col+=col*sp+vec3(1.,.9,.74)*sp*.22;',
      '  }',
      '  vec4 la=layer(uTex0,uBox[0],uLay[0],uCopy[0],uCopy[1],uGate[0],uv,sh,q,z,lum0);',
      '  col=uLay[0].z>.5?1.-(1.-col)*(1.-la.rgb):col*(1.-la.a)+la.rgb;',
      '  vec4 lb=layer(uTex1,uBox[1],uLay[1],uCopy[2],uCopy[3],uGate[1],uv,sh,q,z,lum0);',
      '  col=uLay[1].z>.5?1.-(1.-col)*(1.-lb.rgb):col*(1.-lb.a)+lb.rgb;',
      // Poussières sur trois plans : derrière le sujet, devant lui, et tout près de l'œil.
      // Rayons : des faisceaux tombent de la source, entre le fond et ce qui est peint plus près.
      '  float shaft=0.;',
      '  if(uRayB.x>0.){',
      '    vec2 dr=(uv-sh*(uRayB.y-uFocus)*edge(uv)-uRay.xy)*vec2(uAspect,1.);float rr=length(dr),an=atan(dr.x,dr.y);',
      '    float cone=1.-smoothstep(.5,1.,abs(an-uRay.z)/uRay.w);',
      '    float n=vnoise(vec2(an*uRayB.z+uTime*.03,uTime*.06))*.6+vnoise(vec2(an*uRayB.z*2.7-uTime*.05,3.))*.4;',
      '    shaft=smoothstep(.4,.78,n)*cone*exp(-rr*uRayB.w)*smoothstep(.02,.22,rr)*(1.-smoothstep(uRayB.y-.04,uRayB.y+.06,z))*uFx;',
      '    col+=uRayC*shaft*uRayB.x;',
      '  }',
      '  if(uPart.z>0.){',
      '    float m=motes(uv,sh,uFocus-.1,uPart.x,1.,z)+motes(uv,sh,uFocus+.28,uPart.x*.62,2.,z)*.85+motes(uv,sh,1.14,uPart.x*.34,3.,z)*.6;',
      '    col+=uPartCol*m*uPart.z*(1.+shaft*4.);',
      '  }',
      // Gerbes nouvelles : une fusée monte, éclate en couronne, retombe et s'éteint, sur le plan du ciel.
      '  if(uSky.z>0.){',
      '    vec2 pu=uv-sh*(uSky.x-uFocus)*edge(uv);float occ=1.-smoothstep(uSky.y-.03,uSky.y+.03,z);',
      '    for(int i=0;i<3;i++){',
      '      vec4 sv=uShot[i];float tau=uTime-sv.z;if(sv.w<=0.||tau<0.||tau>4.4)continue;',
      '      float hs=hash(vec2(sv.w,3.3));',
      '      vec3 tint=hs<.4?vec3(1.,.8,.5):hs<.7?vec3(1.,.62,.78):vec3(.82,.8,1.);',
      '      vec2 d0=(pu-sv.xy)*vec2(uAspect,1.);float R=uSky.z*(.7+.6*hash(vec2(sv.w,1.7)));',
      '      if(tau<.7){',
      '        float tr=tau/.7,yy=.5*(1.-tr)*(1.-tr),w=.0022+.002*R;',
      '        vec2 dh=d0-vec2(sin(yy*14.+sv.w)*.003,yy);',
      '        add+=vec3(1.,.86,.62)*(exp(-dh.x*dh.x/(w*w))*(1.-smoothstep(0.,.11,dh.y))*step(0.,dh.y)*.7+exp(-dot(dh,dh)/(w*w*4.))*1.6)*occ;',
      '      }else{',
      '        float tb=tau-.7;vec2 d=d0-vec2(0.,.03*tb*tb);float r=length(d);',
      '        float k=ring(d,tb,R,26.+floor(hs*14.),sv.w)+ring(d,tb,R*.55,14.,sv.w+3.1)*.8;',
      '        float fl=exp(-tb*3.);',
      '        add+=(mix(tint,vec3(1.),min(k,1.)*.55)*k*2.1+tint*exp(-r*r/(R*R*.03))*fl*1.2)*occ+glowOf(tint,sv.xy,R,fl*.9,q,gr,z,lum0,wm);',
      '      }',
      '    }',
      '  }',
      '  col+=add*uFx;',
      // Onde au clic : un anneau de lumière traverse la scène en suivant son relief.
      '  if(uWave.w>0.){',
      '    float tw=uTime-uWave.w;',
      '    if(tw>0.&&tw<3.2){',
      '      float dw=(length(vec3((q.x-uWave.x)*uAspect,q.y-uWave.y,(z-uWave.z)*.7))-tw*.5)/.035;',
      '      float rg=exp(-dw*dw)*exp(-tw*1.2);',
      '      col*=1.+rg*1.3;col+=vec3(1.,.9,.74)*rg*.22*(.3+lum0);',
      '    }',
      '  }',
      // La profondeur de ce qui est visible part avec la couleur : la mise au point s'en sert.
      '  gl_FragColor=vec4(col,z);',
      '}'
    ].join('\n');
  }

  var HEAD = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\nvarying vec2 v;';
  // Flou en deux passes (horizontale puis verticale), à résolution réduite.
  var BLUR = HEAD + [
    'uniform sampler2D uSrc;uniform vec2 uDir;',
    'void main(){',
    '  vec2 t=vec2(v.x,1.-v.y);',
    '  vec4 c=texture2D(uSrc,t)*.227027;',
    '  c+=(texture2D(uSrc,t+uDir*1.384615)+texture2D(uSrc,t-uDir*1.384615))*.316216;',
    '  c+=(texture2D(uSrc,t+uDir*3.230769)+texture2D(uSrc,t-uDir*3.230769))*.07027;',
    '  gl_FragColor=c;',
    '}'
  ].join('\n');
  // Recomposition : mise au point (ce qui s'écarte du plan visé prend le flou), halo, vignette, grain.
  var COMP = HEAD + [
    'uniform sampler2D uScene,uB1,uB2,uB3;',
    'uniform vec4 uDof;',     // plan net, force, tolérance autour du plan, flou maximal
    'uniform vec4 uGrade;',   // seuil du halo, force du halo, vignette, grain
    'uniform vec2 uRes;uniform float uTime;',
    'float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
    'void main(){',
    '  vec2 t=vec2(v.x,1.-v.y);',
    '  vec4 s=texture2D(uScene,t);',
    '  vec3 b1=texture2D(uB1,t).rgb,b3=texture2D(uB3,t).rgb;vec4 b2=texture2D(uB2,t);',
      // Un premier plan flou déborde sur ce qui l'entoure (profondeur floutée) ; le lointain se voile moins que lui.
    '  float zn=max(max(s.a,b2.a)-uDof.x,0.),zf=max(uDof.x-s.a,0.)*.55;',
    '  float coc=clamp((max(zn,zf)-uDof.z)*uDof.y,0.,uDof.w);',
    '  vec3 col=mix(s.rgb,b1,smoothstep(0.,.5,coc));',
    '  col=mix(col,b2.rgb,smoothstep(.4,1.,coc)*.85);',
    '  col+=(max(b2.rgb-uGrade.x,0.)*.7+max(b3-uGrade.x,0.)*1.1)*uGrade.y;',
    '  vec3 hi=max(col-.82,0.);col=col-hi+hi/(1.+hi*1.5);',   // les hautes lumières se tassent au lieu de brûler
    '  vec2 c=v-.5;',
    '  col*=1.-dot(c,c)*uGrade.z;',
    '  col+=(hash(v*uRes+fract(uTime)*91.7)-.5)*uGrade.w;',
    '  gl_FragColor=vec4(col,1.);',
    '}'
  ].join('\n');

  function mql(q) { return root.matchMedia ? root.matchMedia(q) : null; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  // Un rendu logiciel se reconnaît aussi à son nom : certains navigateurs l'accordent sans signaler de réserve.
  function software(gl) {
    var name = '';
    try {
      name = String(gl.getParameter(gl.RENDERER) || '');
      // Chrome et Safari ne donnent ici qu'un nom générique ; Firefox donne le vrai et déconseille l'extension.
      if (!name || /^webkit webgl$/i.test(name)) {
        var info = gl.getExtension('WEBGL_debug_renderer_info');
        if (info) name = String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL) || '');
      }
    } catch (e) { return false; }
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  }

  function load(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.crossOrigin = 'anonymous';
      im.decoding = 'async';
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('relief: ' + src)); };
      im.src = src;
    });
  }

  function ready(img) {
    if (img.complete && img.naturalWidth) return Promise.resolve(img);
    return new Promise(function (resolve, reject) {
      img.addEventListener('load', function () { resolve(img); }, { once: true });
      img.addEventListener('error', function () { reject(new Error('relief: image')); }, { once: true });
    });
  }

  function program(gl, source, names) {
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, source));
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    var u = {};
    names.forEach(function (n) {
      u[n] = gl.getUniformLocation(pr, n);
    });
    return { pr: pr, u: u };
  }

  var SCENE_UNIFORMS = ['uImg', 'uDepth', 'uTex0', 'uTex1', 'uCrop', 'uShift', 'uFocus', 'uTexel', 'uAspect', 'uLight', 'uBox', 'uLay', 'uCopy', 'uGate', 'uDolly', 'uPivot', 'uTime', 'uSpark', 'uPart', 'uPartCol', 'uBack', 'uBackOn',
    'uZoom', 'uZoomAt', 'uFx', 'uBurst', 'uBurstC', 'uBurstK', 'uShot', 'uSky', 'uWater', 'uLamp', 'uLampC', 'uRay', 'uRayB', 'uRayC', 'uFlowBox', 'uFlowP', 'uFlowG', 'uWave'];

  function texture(gl, unit, source) {
    var t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    return t;
  }

  // La carte arrive sur 8 bits : dans une pente douce, ses paliers d'un niveau dessineraient des
  // bandes dans le tableau dès qu'il se décale. On la relit en nombres à virgule et on lisse les
  // seules zones presque plates (écart local de quelques niveaux) ; les contours restent nets.
  function smoothDepth(image) {
    var w = image.naturalWidth, h = image.naturalHeight;
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(image, 0, 0);
    var px = cx.getImageData(0, 0, w, h).data, n = w * h, R = 5;
    var d = new Float32Array(n), i, x, y;
    for (i = 0; i < n; i++) d[i] = px[i * 4] / 255;
    function pass(src, horizontal, kind) {
      var out = new Float32Array(n), len = horizontal ? w : h, lines = horizontal ? h : w, step = horizontal ? 1 : w;
      for (var l = 0; l < lines; l++) {
        var base = horizontal ? l * w : l;
        for (var k = 0; k < len; k++) {
          var a = k - R < 0 ? 0 : k - R, b = k + R >= len ? len - 1 : k + R, v = src[base + a * step], j;
          if (kind === 0) { for (j = a + 1; j <= b; j++) v += src[base + j * step]; v /= b - a + 1; }
          else if (kind === 1) { for (j = a + 1; j <= b; j++) { var t = src[base + j * step]; if (t < v) v = t; } }
          else { for (j = a + 1; j <= b; j++) { var u = src[base + j * step]; if (u > v) v = u; } }
          out[base + k * step] = v;
        }
      }
      return out;
    }
    var mean = pass(pass(pass(pass(d, true, 0), false, 0), true, 0), false, 0);
    var lo = pass(pass(d, true, 1), false, 1), hi = pass(pass(d, true, 2), false, 2);
    for (i = 0; i < n; i++) {
      var t = (hi[i] - lo[i] - 6 / 255) / (18 / 255);
      t = t < 0 ? 0 : t > 1 ? 1 : t; t = t * t * (3 - 2 * t);
      d[i] = mean[i] + (d[i] - mean[i]) * t;
    }
    return { data: d, width: w, height: h };
  }

  // L'état d'un calque à l'instant t : décalages (en boîtes) et opacité de ses copies.
  // Mêmes cycles que le moteur CSS : drift en aller-retour, flow en passage avec fondu, pulse en respiration.
  function copies(layer, t, out, at) {
    var move = layer.move || [0, 0], op = layer.op || [1, 1], dur = layer.dur || 10;
    var n = layer.motion === 'flow' ? Math.min(MAX_COPIES, Math.max(1, layer.copies || 1)) : 1;
    for (var j = 0; j < MAX_COPIES; j++) {
      var o = (at + j) * 4;
      if (j >= n) { out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0; continue; }
      if (layer.motion === 'flow') {
        var ph = ((t / dur + 0.5 + j / n) % 1 + 1) % 1;
        var k = ph < 0.18 ? ph / 0.18 * op[1]
          : ph < 0.5 ? op[1] + (ph - 0.18) / 0.32 * ((op[0] + op[1]) / 2 - op[1])
          : ph < 0.82 ? (op[0] + op[1]) / 2 + (ph - 0.5) / 0.32 * (op[1] - (op[0] + op[1]) / 2)
          : (1 - ph) / 0.18 * op[1];
        out[o] = move[0] * (ph * 2 - 1); out[o + 1] = move[1] * (ph * 2 - 1); out[o + 2] = k;
      } else {
        var c = (t / dur + 0.5) % 2; if (c > 1) c = 2 - c;
        var e = ease(c);
        out[o] = layer.motion === 'drift' ? move[0] * (e * 2 - 1) : 0;
        out[o + 1] = layer.motion === 'drift' ? move[1] * (e * 2 - 1) : 0;
        out[o + 2] = op[0] + (op[1] - op[0]) * e;
      }
      out[o + 3] = 0;
    }
  }

  function mount(hero, config) {
    var img = config.img;
    var reduced = mql(MQ_REDUCED);
    var state = { status: 'pending', fps: 0, scale: 1, reason: '' };
    var canvas = document.createElement('canvas');
    canvas.className = 'srl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;display:block;pointer-events:none;opacity:0;transition:opacity .9s ease';
    var gl = null, prog = null, blur = null, comp = null, targets = null, textures = [], destroyed = false, enabled = true;
    // Rendu cinéma et scène vivante : 0 = sans (rendu direct, comme avant), 1 = tout.
    var cine = config.cine == null ? 0 : config.cine, life = config.life || {};
    var depthMap = null, focusZ = config.dofFocus == null ? (config.focus == null ? 0.4 : config.focus) : config.dofFocus;
    var zoom = 1, zoomAt = [0.5, 0.5], drive = { dolly: null, zoom: null, focus: null };
    var aimed = -9;
    var shots = new Float32Array(12), shotN = 0, nextShot = 1.6, seed = 20261219, wave = [0, 0, 0, 0];
    var intensity = config.intensity == null ? 1 : config.intensity;
    var layers = (config.layers || []).slice(0, MAX_LAYERS);
    var backImage = null;   // fond prolongé derrière les silhouettes (facultatif)
    var paint = img;        // source de la texture : l'image de la page, ou sa copie lisible (config.cors)
    var W = 0, H = 0, dpr = 1, quality = 1, steps = 0;
    var raf = 0, last = 0, t0 = 0, clock = 0;
    var visible = false, pageVisible = !document.hidden;
    // Caméra : cible (pointeur ou doigt), valeur lissée, poids de la dérive au repos, défilement.
    var cam = [0, 0], target = [0, 0], held = false, idle = 0, scroll = 0, lightK = 0, light = [0.5, 0.4];
    // Avancée de la caméra et entrée en scène : un balayage qui part de l'image fixe et y revient.
    var dolly = 0, introT = 0, DOLLY = 0.03;
    var copyState = new Float32Array(MAX_LAYERS * MAX_COPIES * 4);
    var slow = 0, low = 0, frames = 0, acc = 0;
    var crop = [0, 0, 1, 1], pxToUv = [0, 0];
    // Captures image par image : l'horloge avance seulement par tick().
    var manual = !!config.capture, fake = 0;

    function fail(reason) {
      if (state.status === 'off') return;   // la première raison reste (un contexte rendu se signale ensuite)
      state.status = 'off'; state.reason = reason;
      hero.setAttribute('data-relief', 'off');
      stop();
      canvas.style.opacity = '0';
      // Un appareil qui ne suit pas récupère aussi la mémoire de la scène.
      if (reason === 'slow' && gl) { dropTargets(); var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); gl = null; }
    }

    function measure() {
      var r = img.getBoundingClientRect();
      var w = Math.round(r.width), h = Math.round(r.height);
      if (!w || !h) return false;
      W = w; H = h;
      var raw = Math.min(root.devicePixelRatio || 1, 2) * quality;
      var cap = Math.sqrt(3.4e6 / (W * H));
      dpr = Math.min(raw, cap);
      var cw = Math.max(2, Math.round(W * dpr)), ch = Math.max(2, Math.round(H * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      // Même cadrage que object-fit: cover et object-position de l'image.
      var iw = img.naturalWidth, ih = img.naturalHeight;
      var pos = typeof config.position === 'function' ? config.position() : (config.position || [0.5, 0.5]);
      var k = Math.max(W / iw, H / ih), dw = iw * k, dh = ih * k;
      crop = [-(W - dw) * pos[0] / dw, -(H - dh) * pos[1] / dh, W / dw, H / dh];
      // Amplitude en pixels d'écran pour une unité de profondeur, convertie en fractions de peinture.
      var amp = clamp(W * 0.024, 15, 42) * intensity;
      pxToUv = [amp / dw, amp / dh];
      // La caméra se rapproche du sujet, sans jamais sortir du cadre visible.
      var pv = config.pivot || [0.5, 0.5];
      zoomAt = [clamp(pv[0], crop[0], crop[0] + crop[2]), clamp(pv[1], crop[1], crop[1] + crop[3])];
      if (gl && cine > 0) resizeTargets(cw, ch);
      return true;
    }

    // Images hors écran : la scène (couleur et profondeur), puis trois niveaux de flou de plus en plus larges.
    function resizeTargets(cw, ch) {
      if (targets && targets.w === cw && targets.h === ch) return;
      dropTargets();
      function make(w, h) {
        var t = texture(gl, 5, null);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        var f = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, f);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
        var ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
        return { t: t, f: f, w: w, h: h, ok: ok };
      }
      var size = function (d) { return [Math.max(2, Math.round(cw / d)), Math.max(2, Math.round(ch / d))]; };
      var list = [make(cw, ch)];
      [2, 2, 4, 4, 8, 8].forEach(function (d) { var z = size(d); list.push(make(z[0], z[1])); });
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      targets = { w: cw, h: ch, list: list, ok: list.every(function (x) { return x.ok; }) };
      state.post = targets.ok;
    }
    function dropTargets() {
      if (!targets) return;
      targets.list.forEach(function (x) { gl.deleteFramebuffer(x.f); gl.deleteTexture(x.t); });
      targets = null;
    }
    function bind(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }
    function pass(dst, src, dx, dy) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.f);
      gl.viewport(0, 0, dst.w, dst.h);
      bind(5, src.t);
      gl.uniform2f(blur.u.uDir, dx / dst.w, dy / dst.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    // Tirage reproductible (les films image par image donnent toujours la même scène).
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    function launch(x, y) { var o = (shotN++ % 3) * 4; shots[o] = x; shots[o + 1] = y; shots[o + 2] = clock; shots[o + 3] = 1 + rnd() * 9; }
    function depthAt(x, y) {
      if (!depthMap) return config.focus == null ? 0.4 : config.focus;
      var px = clamp(Math.round(x * (depthMap.width - 1)), 0, depthMap.width - 1), py = clamp(Math.round(y * (depthMap.height - 1)), 0, depthMap.height - 1);
      return depthMap.data[py * depthMap.width + px];
    }
    // Le point de la peinture sous un point de l'écran (cadrage et zoom compris, décalage du relief négligé).
    function paintAt(clientX, clientY) {
      var r = hero.getBoundingClientRect();
      var x = crop[0] + clamp((clientX - r.left) / r.width, 0, 1) * crop[2], y = crop[1] + clamp((clientY - r.top) / r.height, 0, 1) * crop[3];
      return [zoomAt[0] + (x - zoomAt[0]) / zoom, zoomAt[1] + (y - zoomAt[1]) / zoom];
    }

    function draw(now) {
      raf = 0;
      if (!gl || destroyed) return;
      // Le pas d'animation est borné (pas de saut après une image longue), la cadence se mesure sur le temps réel.
      var real = last ? (now - last) / 1000 : 0.016;
      var dt = Math.min(0.1, real);
      last = now;
      clock += dt;
      // Cadence : si l'appareil peine, on rend moins de pixels plutôt que de saccader.
      acc += real; frames++;
      if (acc >= 1 && !manual) {
        state.fps = Math.round(frames / acc);
        if (state.fps < 44 && quality > 0.5) { slow++; if (slow >= 2) { quality = Math.max(0.5, quality * 0.8); state.scale = quality; slow = 0; measure(); } }
        else slow = 0;
        acc = 0; frames = 0;
        // Garde-fou (config.guard) : trois secondes de suite sous 22 images par seconde, et le rendu cinéma
        // se retire ; trois de plus, et le relief rend la main à l'image d'origine. La résolution s'adapte
        // d'abord : le compte ne court qu'une fois celle-ci au plus bas, ou si la cadence est très loin du compte.
        if (config.guard) {
          low = state.fps < 22 && (quality <= 0.5 || state.fps < 12) ? low + 1 : 0;
          if (low >= 3) {
            low = 0;
            if (cine > 0) { cine = 0; state.guard = 'cine'; dropTargets(); measure(); }
            else { state.guard = 'off'; fail('slow'); return; }
          }
        }
      }
      // Une seule source pilote le cadre : le pointeur ou le doigt quand il est là, la dérive sinon.
      var want = held ? 0 : 1;
      idle += (want - idle) * (1 - Math.exp(-dt / (held ? 0.18 : 0.9)));
      var tt = clock;
      var dx = Math.sin(tt * 2 * Math.PI / 19) * 0.55 + Math.sin(tt * 2 * Math.PI / 7.3 + 1.2) * 0.1;
      var dy = Math.sin(tt * 2 * Math.PI / 13 + 0.8) * 0.3;
      introT += dt;
      var it = Math.min(1, introT / 3.6), sweep = Math.sin(Math.PI * it) * (1 - it);
      var gx = target[0] * (1 - idle) + dx * idle - sweep * 1.5 * (config.introSide || 1);
      var gy = target[1] * (1 - idle) + dy * idle - scroll * 1.15;
      // La caméra s'avance à l'arrivée, respire au repos, et entre dans la scène au défilement.
      var gd = (drive.dolly == null ? ease(Math.min(1, introT / 3.2)) * 0.4 + scroll * 0.8 : drive.dolly) + Math.sin(tt * 2 * Math.PI / 23) * 0.14 * idle + (held ? 0.12 : 0);
      dolly += (gd - dolly) * (1 - Math.exp(-dt / 0.35));
      var kf = 1 - Math.exp(-dt / (held ? 0.11 : 0.3));
      cam[0] += (gx - cam[0]) * kf;
      cam[1] += (gy - cam[1]) * kf;
      // Lumière : sous le pointeur, sinon elle suit lentement la dérive autour du point d'ancrage.
      var anchor = config.light || [0.5, 0.42];
      var lx = held ? light[0] : anchor[0] + dx * 0.16, ly = held ? light[1] : anchor[1] + dy * 0.12;
      state.lx = state.lx == null ? lx : state.lx + (lx - state.lx) * (1 - Math.exp(-dt / 0.16));
      state.ly = state.ly == null ? ly : state.ly + (ly - state.ly) * (1 - Math.exp(-dt / 0.16));
      lightK += ((held ? 1 : 0.42) - lightK) * (1 - Math.exp(-dt / 0.5));
      zoom += ((drive.zoom == null ? 1 : drive.zoom) - zoom) * (1 - Math.exp(-dt / 0.3));
      // Mise au point : sur ce que vise le pointeur, sinon sur le plan choisi par la page ou sur le sujet.
      var fz = held && clock - aimed < 1.6 ? depthAt(light[0], light[1]) : drive.focus == null ? (config.dofFocus == null ? (config.focus == null ? 0.4 : config.focus) : config.dofFocus) : drive.focus;
      focusZ += (fz - focusZ) * (1 - Math.exp(-dt / (held ? 0.28 : 0.6)));
      state.focusZ = focusZ;
      // Gerbes nouvelles : une de temps en temps, quelque part dans le ciel libre.
      if (cine > 0 && life.sky && clock >= nextShot) {
        launch(life.sky[0] + rnd() * (life.sky[2] - life.sky[0]), life.sky[1] + rnd() * (life.sky[3] - life.sky[1]));
        nextShot = clock + 1.7 + rnd() * 2.6;
      }

      var post = cine > 0 && targets && targets.ok;
      gl.useProgram(prog.pr);
      gl.bindFramebuffer(gl.FRAMEBUFFER, post ? targets.list[0].f : null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(prog.u.uZoom, zoom);
      gl.uniform2f(prog.u.uZoomAt, zoomAt[0], zoomAt[1]);
      gl.uniform1f(prog.u.uFx, cine);
      gl.uniform4fv(prog.u.uShot, shots);
      gl.uniform4f(prog.u.uWave, wave[0], wave[1], wave[2], wave[3]);
      gl.uniform4f(prog.u.uCrop, crop[0], crop[1], crop[2], crop[3]);
      // Regard déplacé vers la droite : le premier plan glisse vers la gauche.
      gl.uniform2f(prog.u.uShift, -cam[0] * pxToUv[0], -cam[1] * pxToUv[1]);
      gl.uniform1f(prog.u.uDolly, dolly * DOLLY * intensity);
      gl.uniform1f(prog.u.uTime, clock);
      gl.uniform3f(prog.u.uLight, state.lx, state.ly, lightK * Math.min(1, intensity) * (config.lightGain == null ? 1 : config.lightGain));
      for (var i = 0; i < layers.length; i++) copies(layers[i], clock + (layers[i].phase || 0), copyState, i * MAX_COPIES);
      gl.uniform4fv(prog.u.uCopy, copyState);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (post) {
        var T = targets.list;
        gl.useProgram(blur.pr);
        pass(T[1], T[0], 1, 0); pass(T[2], T[1], 0, 1);
        pass(T[3], T[2], 1, 0); pass(T[4], T[3], 0, 1);
        pass(T[5], T[4], 1, 0); pass(T[6], T[5], 0, 1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(comp.pr);
        bind(5, T[0].t); bind(6, T[2].t); bind(7, T[4].t); bind(4, T[6].t);
        var look = config.look || {};
        gl.uniform4f(comp.u.uDof, focusZ, (look.dof == null ? 1.7 : look.dof) * cine, look.band == null ? 0.13 : look.band, look.maxBlur == null ? 0.62 : look.maxBlur);
        gl.uniform4f(comp.u.uGrade, look.bloomAt == null ? 0.7 : look.bloomAt, (look.bloom == null ? 0.55 : look.bloom) * cine, (look.vignette == null ? 0.55 : look.vignette) * cine, (look.grain == null ? 0.035 : look.grain) * cine);
        gl.uniform2f(comp.u.uRes, canvas.width, canvas.height);
        gl.uniform1f(comp.u.uTime, clock);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        bind(4, textures[4]);
      }
      state.cam = [cam[0], cam[1]];
      // Lire reduced.matches ici peut devancer l'événement « change » du navigateur, qui ne part alors plus :
      // c'est donc la boucle elle-même qui s'arrête et rend l'image d'origine.
      if (state.status === 'ready' && !manual) { if (running()) raf = root.requestAnimationFrame(draw); else stop(); }
    }

    function running() { return enabled && visible && pageVisible && !(reduced && reduced.matches) && !destroyed; }
    function start() {
      if (state.status !== 'ready') return;
      if (!running()) { stop(); return; }
      canvas.style.opacity = '1';
      hero.setAttribute('data-relief', 'running');
      if (!raf && !manual) { last = 0; raf = root.requestAnimationFrame(draw); }
    }
    function stop() {
      if (raf) { root.cancelAnimationFrame(raf); raf = 0; }
      if (!manual) last = 0;   // une pause ne compte pas comme une image longue à la reprise
      // Mouvement réduit en cours de visite : même état qu'à l'arrivée, l'image d'origine seule.
      if (state.status === 'ready') hero.setAttribute('data-relief', reduced && reduced.matches ? 'reduced' : 'paused');
      // Mouvement réduit ou relief coupé : retour immédiat à l'image d'origine.
      if (!enabled || (reduced && reduced.matches)) canvas.style.opacity = '0';
    }

    function onPointer(e) {
      if (e.pointerType === 'touch' && !e.isPrimary) return;
      var r = hero.getBoundingClientRect();
      var x = clamp((e.clientX - r.left) / r.width, 0, 1), y = clamp((e.clientY - r.top) / r.height, 0, 1);
      target[0] = x * 2 - 1;
      // Au doigt, seul l'axe horizontal pilote le regard : le vertical appartient au défilement.
      target[1] = e.pointerType === 'touch' ? 0 : y * 2 - 1;
      // La lumière se pose là où pointe le regard, en coordonnées de peinture.
      var at = paintAt(e.clientX, e.clientY);
      light[0] = at[0]; light[1] = at[1];
      held = true; aimed = clock;   // la mise au point suit le pointeur tant qu'il bouge, puis revient au plan de la scène
    }
    // Clic ou tape : une onde de lumière part du point touché ; dans le ciel libre, une gerbe y éclate.
    function onClick(e) {
      if (state.status !== 'ready' || cine <= 0 || !running()) return;
      if (e.target && e.target.closest && e.target.closest('a,button,input,select,textarea,label,summary')) return;
      var at = paintAt(e.clientX, e.clientY), z = depthAt(at[0], at[1]);
      wave = [at[0], at[1], z, clock + 1e-3];
      if (life.sky && z < (life.skyHide == null ? 0.2 : life.skyHide) && at[1] < (life.water ? life.water[0] - 0.04 : 1)) launch(at[0], at[1]);
    }
    function onLeave() { held = false; }
    function onScroll() {
      var r = hero.getBoundingClientRect();
      scroll = clamp(-r.top / Math.max(1, r.height), 0, 1);
    }
    function onResize() { if (state.status === 'ready' && measure() && !raf && running() && !manual) raf = root.requestAnimationFrame(draw); }
    function onVisibility() { pageVisible = !document.hidden; if (pageVisible) start(); else stop(); }
    function onReduced() { if (reduced.matches) stop(); else start(); }
    function onTouchEnd(e) { if (e.pointerType === 'touch') onLeave(); }
    function watch(fn) { if (reduced.addEventListener) reduced.addEventListener('change', fn); else if (reduced.addListener) reduced.addListener(fn); }
    function unwatch(fn) { if (!reduced || !fn) return; if (reduced.removeEventListener) reduced.removeEventListener('change', fn); else if (reduced.removeListener) reduced.removeListener(fn); }

    var io = null, ro = null;
    function listen() {
      hero.addEventListener('pointermove', onPointer, { passive: true });
      hero.addEventListener('pointerdown', onPointer, { passive: true });
      hero.addEventListener('pointerleave', onLeave, { passive: true });
      hero.addEventListener('pointerup', onTouchEnd, { passive: true });
      hero.addEventListener('pointercancel', onLeave, { passive: true });
      hero.addEventListener('click', onClick);
      root.addEventListener('scroll', onScroll, { passive: true });
      root.addEventListener('resize', onResize, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
      if (reduced) watch(onReduced);
      if (root.IntersectionObserver) {
        io = new IntersectionObserver(function (entries) {
          visible = entries[entries.length - 1].isIntersecting;
          if (visible) start(); else stop();
        }, { threshold: 0.02 });
        io.observe(hero);
      } else { visible = true; }
      if (root.ResizeObserver) { ro = new ResizeObserver(onResize); ro.observe(hero); }
      // L'image peut changer de source (portrait ↔ paysage) : la scène est alors reconstruite par l'appelant.
    }

    var gl2 = null;
    function context() {
      var opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!config.capture,
        // Sur le site (config.hardware) : pas de relief sans carte graphique, un rendu logiciel saccaderait.
        failIfMajorPerformanceCaveat: !!config.hardware };
      // WebGL 2 d'abord : il filtre les textures à virgule, donc une profondeur sans paliers.
      gl2 = canvas.getContext('webgl2', opts);
      gl = gl2 || canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (gl && config.hardware && software(gl)) {
        var lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
        gl = gl2 = null;
      }
      return !!gl;
    }

    function init(assets) {
      if (destroyed) return;
      var coarse = mql('(pointer: coarse)');
      steps = coarse && coarse.matches ? 14 : 20;
      try { prog = program(gl, frag(steps), SCENE_UNIFORMS); } catch (e) { state.error = String(e && e.message || e).slice(0, 400); return fail('shader'); }
      // Recomposition : si elle ne compile pas, le relief reste, sans le rendu cinéma.
      try {
        blur = program(gl, BLUR, ['uSrc', 'uDir']);
        comp = program(gl, COMP, ['uScene', 'uB1', 'uB2', 'uB3', 'uDof', 'uGrade', 'uRes', 'uTime']);
        gl.useProgram(blur.pr); gl.uniform1i(blur.u.uSrc, 5);
        gl.useProgram(comp.pr); gl.uniform1i(comp.u.uScene, 5); gl.uniform1i(comp.u.uB1, 6); gl.uniform1i(comp.u.uB2, 7); gl.uniform1i(comp.u.uB3, 4);
      } catch (e) { blur = comp = null; state.error = String(e && e.message || e).slice(0, 400); }
      gl.useProgram(prog.pr);
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      try {
        textures.push(texture(gl, 0, paint));
        if (gl2) {   // niveaux réduits de la peinture : rendu plus propre quand elle est affichée en petit, et fond adouci sur les flancs
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }
        var depth = depthMap = smoothDepth(assets[0]);
        textures.push(texture(gl, 1, null));
        if (gl2) {
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, depth.width, depth.height, 0, gl.RED, gl.FLOAT, depth.data);
        } else {
          // Repli : 8 bits (de légères bandes peuvent apparaître aux fortes amplitudes).
          var bytes = new Uint8Array(depth.data.length);
          for (var b8 = 0; b8 < bytes.length; b8++) bytes[b8] = Math.round(depth.data[b8] * 255);
          gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, depth.width, depth.height, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, bytes);
        }
        state.depth = gl2 ? 'float' : 'byte';
        textures.push(texture(gl, 2, assets[1] || null));
        textures.push(texture(gl, 3, assets[2] || null));
        textures.push(texture(gl, 4, backImage));
      } catch (e) { return fail('texture'); }
      gl.uniform1i(prog.u.uImg, 0); gl.uniform1i(prog.u.uDepth, 1); gl.uniform1i(prog.u.uTex0, 2); gl.uniform1i(prog.u.uTex1, 3); gl.uniform1i(prog.u.uBack, 4);
      gl.uniform1f(prog.u.uBackOn, backImage ? 1 : 0);
      gl.uniform1f(prog.u.uFocus, config.focus == null ? 0.4 : config.focus);
      gl.uniform2f(prog.u.uTexel, 1 / assets[0].naturalWidth, 1 / assets[0].naturalHeight);
      gl.uniform1f(prog.u.uAspect, img.naturalWidth / img.naturalHeight);
      var box = new Float32Array(8), lay = new Float32Array(8), gate = new Float32Array([-1, 0, -1, 0]);
      layers.forEach(function (l, i) {
        box.set(l.box, i * 4);
        if (l.lit) gate.set(l.lit, i * 2);
        lay.set([l.attach ? -1 : (l.z == null ? 0.5 : l.z), l.behind == null ? 9 : l.behind, l.blend === 'screen' ? 1 : 0, assets[i + 1] ? 1 : 0], i * 4);
      });
      gl.uniform4fv(prog.u.uBox, box);
      gl.uniform4fv(prog.u.uLay, lay);
      gl.uniform2fv(prog.u.uGate, gate);
      var pivot = config.pivot || [0.5, 0.5], spark = config.spark || [1, 0, 60, 1], dust = config.motes || { density: 8, fall: 0, alpha: 0, radius: 0.08, color: [1, 1, 1] };
      gl.uniform2f(prog.u.uPivot, pivot[0], pivot[1]);
      gl.uniform4f(prog.u.uSpark, spark[0], spark[1], spark[2], spark[3]);
      gl.uniform4f(prog.u.uPart, dust.density, dust.fall, dust.alpha, dust.radius);
      gl.uniform3f(prog.u.uPartCol, dust.color[0], dust.color[1], dust.color[2]);
      // Scène vivante.
      var far = config.far == null ? 0 : config.far;
      var bursts = new Float32Array(24), burstC = new Float32Array(24), lamps = new Float32Array(16), lampC = new Float32Array(16);
      (life.bursts || []).slice(0, 6).forEach(function (b, i) { bursts.set([b[0], b[1], b[2], b[3]], i * 4); burstC.set([b[5] == null ? 1 : b[5], b[6] == null ? 0.85 : b[6], b[7] == null ? 0.6 : b[7], b[4] || 0], i * 4); });
      (life.lamps || []).slice(0, 4).forEach(function (l, i) { lamps.set([l[0], l[1], l[2], l[3]], i * 4); lampC.set([l[4] == null ? 1 : l[4], l[5] == null ? 0.85 : l[5], l[6] == null ? 0.6 : l[6], l[7] || 1], i * 4); });
      gl.uniform4fv(prog.u.uBurst, bursts); gl.uniform4fv(prog.u.uBurstC, burstC);
      var bk = life.burstK || [0.4, 1.6, 3, 1];
      gl.uniform4f(prog.u.uBurstK, bk[0], bk[1], bk[2], bk[3]);
      gl.uniform4fv(prog.u.uLamp, lamps); gl.uniform4fv(prog.u.uLampC, lampC);
      gl.uniform4f(prog.u.uSky, far + 0.02, life.skyHide == null ? far + 0.2 : life.skyHide, life.sky ? (life.skyR || 0.16) : 0, life.warm ? 1 : 0);
      var water = life.water || [2, 0, 0];
      gl.uniform4f(prog.u.uWater, water[0], water[1], water[2], 0);
      var rays = life.rays;
      gl.uniform4f(prog.u.uRay, rays ? rays.from[0] : 0, rays ? rays.from[1] : 0, rays ? rays.angle : 0, rays ? rays.spread : 1);
      gl.uniform4f(prog.u.uRayB, rays ? rays.strength : 0, rays ? rays.z : 0, rays ? (rays.count || 9) : 1, rays ? (rays.reach == null ? 1.2 : rays.reach) : 1);
      var rc = rays && rays.color || [1, 1, 1];
      gl.uniform3f(prog.u.uRayC, rc[0], rc[1], rc[2]);
      var fBox = new Float32Array(8), fP = new Float32Array(8), fG = new Float32Array(8);
      (life.flows || []).slice(0, 2).forEach(function (f, i) {
        fBox.set(f.box, i * 4);
        fP.set([f.amp[0], f.amp[1], f.scale || 6, f.speed || 0.3], i * 4);
        fG.set([f.ref == null ? -1 : f.ref, f.lum ? f.lum[0] : 0, f.lum ? f.lum[1] : 0, f.kind || 1], i * 4);
      });
      gl.uniform4fv(prog.u.uFlowBox, fBox); gl.uniform4fv(prog.u.uFlowP, fP); gl.uniform4fv(prog.u.uFlowG, fG);
      if (!blur) cine = 0;
      canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); fail('context'); });
      if (!measure()) return fail('size');
      if (config.insert) config.insert(canvas); else (config.host || img.parentNode).appendChild(canvas);
      state.status = 'ready';
      hero.setAttribute('data-relief', 'paused');
      listen();
      onScroll();
      if (!root.IntersectionObserver) start();
    }

    hero.setAttribute('data-relief', 'pending');
    var later = null;
    if (reduced && reduced.matches && !config.loadWhenReduced) {
      // Mouvement réduit dès l'arrivée : rien n'est téléchargé tant que le réglage ne change pas.
      later = function () {
        if (destroyed || reduced.matches || state.status !== 'pending' || gl) return;
        unwatch(later); later = null;
        boot();
      };
      watch(later);
      hero.setAttribute('data-relief', 'reduced');
    } else boot();

    function boot() {
      // Le contexte d'abord : sans lui, rien n'est téléchargé.
      if (!context()) return fail('webgl');
      var backLoad = config.back ? load(config.back).then(function (im) { backImage = im; }, function () {}) : null;
      // Une image servie par un autre domaine sans accord de lecture ne peut pas devenir une texture :
      // config.cors en charge une copie lisible, à la même adresse (donc depuis le cache du navigateur).
      var paintLoad = ready(img).then(function () {
        if (!config.cors) return img;
        return load(img.currentSrc || img.src).then(function (copy) { paint = copy; return copy; });
      });
      Promise.all([backLoad, paintLoad, load(config.depth)].concat(layers.map(function (l) { return load(l.src).catch(function () { return null; }); })))
        .then(function (r) { init(r.slice(2)); })
        .catch(function () { fail('load'); });
    }

    return {
      state: state,
      canvas: canvas,
      setEnabled: function (on) { enabled = !!on; if (enabled) start(); else stop(); },
      setIntensity: function (k) { intensity = k; if (state.status === 'ready') measure(); },
      // Rendu cinéma et scène vivante, de 0 (sans) à 1.
      // Demandé pendant le chargement, le niveau est gardé : seul un échec de la recomposition le coupe (voir init).
      setCine: function (k) {
        cine = clamp(k, 0, 1);
        if (state.status !== 'ready') return;
        if (!blur) cine = 0;
        measure();
        if (!raf && running() && !manual) raf = root.requestAnimationFrame(draw);
      },
      // La page pilote la caméra : avancée, zoom, plan net. Une valeur nulle rend la main au moteur.
      drive: function (o) { drive.dolly = o && o.dolly != null ? o.dolly : null; drive.zoom = o && o.zoom != null ? o.zoom : null; drive.focus = o && o.focus != null ? o.focus : null; },
      // Pour les captures : avance l'horloge d'un pas et rend une image.
      tick: function (ms) { if (state.status !== 'ready' || !manual) return; fake += ms; draw(fake); },
      // Pour les captures : impose le regard, l'heure des textures et la lumière, puis rend une image.
      pose: function (c, time, lightAt) {
        if (state.status !== 'ready' || !manual) return;
        held = true; idle = 0; clock = time || 0; scroll = 0; introT = 1e3;
        cam = [c[0], c[1]]; target = [c[0], c[1]]; dolly = c[2] || 0; drive.dolly = dolly; nextShot = 1e9;
        if (lightAt) { light = [lightAt[0], lightAt[1]]; state.lx = lightAt[0]; state.ly = lightAt[1]; lightK = lightAt[2] == null ? 1 : lightAt[2]; }
        canvas.style.transition = 'none'; canvas.style.opacity = '1';
        last = 0; fake += 1e-3; draw(fake);
      },
      destroy: function () {
        destroyed = true; stop();
        hero.removeEventListener('pointermove', onPointer); hero.removeEventListener('pointerdown', onPointer);
        hero.removeEventListener('pointerleave', onLeave); hero.removeEventListener('pointercancel', onLeave); hero.removeEventListener('click', onClick);
        hero.removeEventListener('pointerup', onTouchEnd);
        unwatch(onReduced); unwatch(later); later = null;
        root.removeEventListener('scroll', onScroll); root.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisibility);
        if (io) io.disconnect(); if (ro) ro.disconnect();
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        hero.removeAttribute('data-relief');
        if (gl) { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
      }
    };
  }

  // Sur les fiches du site.
  // La fiche décrit son relief dans <script type="application/json" id="symbol-relief-config"> :
  //   { intensity, cine, spark, motes,
  //     views: { landscape|portrait: { match, depth, back, focus, far, pivot, light, dofFocus, life, layers } },
  //     scenes: [{ surface, depth, focus, far }], sceneLook }
  // Le héros prend le réglage du cadrage affiché, reconnu au début du nom de son fichier (match), et le
  // reprend si le navigateur change de peinture ; le défilement fait avancer la caméra. Une scène ouverte reçoit
  // son relief quand elle approche de l'écran, une seule à la fois. Sans ce bloc (banc de réglage), rien ne
  // démarre seul.
  // Le moteur commun (js/symbol-living) reste en place : ses calques sont masqués tant que le relief tourne,
  // et reviennent s'il s'arrête (mouvement réduit, appareil trop lent, pas de carte graphique). À l'impression,
  // le canevas s'efface devant l'image de la page.
  var STYLE_ID = 'symbol-relief-style';
  var STYLE = '[data-relief]{touch-action:pan-y pinch-zoom}' +
    '[data-relief="running"] .slp-stage,[data-relief="paused"] .slp-stage{visibility:hidden}' +
    '@media print{.srl-canvas{display:none!important}}';

  function merge() {
    var out = {};
    for (var i = 0; i < arguments.length; i++) { var from = arguments[i] || {}; for (var key in from) if (Object.prototype.hasOwnProperty.call(from, key)) out[key] = from[key]; }
    return out;
  }
  function fileOf(src) { return String(src || '').split(/[?#]/)[0].split('/').pop(); }
  // Le cadrage de la page : object-position de l'image, lu au moment de mesurer.
  function positionOf(img) {
    return function () {
      var m = /^(-?[\d.]+)% (-?[\d.]+)%$/.exec(root.getComputedStyle(img).objectPosition || '');
      return m ? [m[1] / 100, m[2] / 100] : [0.5, 0.5];
    };
  }

  function site(page) {
    // Essais : window.SymbolReliefOptions = { software, unguarded, capture } avant le chargement de la page.
    var opts = root.SymbolReliefOptions || {};
    // Économie de données ou réseau lent : la fiche garde ses images, sans les fichiers du relief.
    var net = root.navigator && root.navigator.connection;
    if (net && (net.saveData || /(^|-)2g$|^3g$/.test(net.effectiveType || ''))) return;
    var common = { cors: true, hardware: !opts.software, guard: !opts.unguarded, capture: !!opts.capture, intensity: page.intensity, cine: page.cine, spark: page.spark, motes: page.motes };
    var api = { hero: null, scene: null };
    // Un appareil qui n'a pas tenu le relief n'est pas relancé au prochain changement de cadrage ou de scène.
    function spent(relief) { return !!relief && relief.state.status === 'off' && (relief.state.reason === 'slow' || relief.state.reason === 'webgl'); }
    if (!document.getElementById(STYLE_ID)) {
      var style = document.createElement('style');
      style.id = STYLE_ID; style.textContent = STYLE;
      document.head.appendChild(style);
    }

    var hero = document.querySelector('.symbol-hero');
    var picture = hero && hero.querySelector('.symbol-hero-media'), img = picture && picture.querySelector('img');
    var shown = '';
    function viewOf() {
      var file = fileOf(img.currentSrc || img.src);
      for (var name in page.views) if (file.indexOf(page.views[name].match) === 0) return name;
      return '';
    }
    function mountHero() {
      var name = viewOf();
      if (name === shown || spent(api.hero)) return;
      if (api.hero) { api.hero.destroy(); api.hero = null; }
      shown = name;
      if (!name) return;   // la peinture affichée n'est pas un cadrage du pack (image de repli) : pas de relief
      var view = page.views[name];
      api.hero = mount(hero, merge(common, view, {
        img: img, position: positionOf(img), introSide: view.pivot && view.pivot[0] > 0.5 ? 1 : -1,
        insert: function (canvas) { picture.insertAdjacentElement('afterend', canvas); }
      }));
      follow();
    }
    // En quittant le tableau, la caméra y entre un peu : le défilement la fait avancer vers le sujet.
    function follow() {
      if (!api.hero) return;
      var r = hero.getBoundingClientRect();
      var p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height)));
      api.hero.drive(p < 0.015 ? null : { dolly: 0.4 + 1.1 * p, zoom: 1 + 0.12 * p * p * (3 - 2 * p) });
    }
    if (hero && img && page.views) {
      img.addEventListener('load', mountHero);
      root.addEventListener('scroll', follow, { passive: true });
      if (img.complete && img.naturalWidth) mountHero();
    }

    var scenes = [], open = null;
    function mountScene(node) {
      if (node === open || spent(api.hero) || spent(api.scene)) return;
      var scene = null;
      scenes.forEach(function (entry) { if (entry.node === node) scene = entry.scene; });
      var im = node.querySelector('img');
      if (!scene || !im) return;
      if (api.scene) api.scene.destroy();
      open = node;
      api.scene = mount(node, merge(common, {
        img: im, depth: scene.depth, focus: scene.focus, far: scene.far, pivot: [0.5, 0.5], light: [0.5, 0.4],
        position: positionOf(im), look: page.sceneLook,
        insert: function (canvas) { im.insertAdjacentElement('afterend', canvas); }
      }));
    }
    if (root.IntersectionObserver && page.scenes) {
      var near = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) { if (entry.isIntersecting) mountScene(entry.target); });
      }, { rootMargin: '240px 0px' });
      page.scenes.forEach(function (scene) {
        var node = document.querySelector('[data-living-surface="' + scene.surface + '"]');
        if (node) { scenes.push({ node: node, scene: scene }); near.observe(node); }
      });
    }
    root.SymbolRelief.page = api;
  }

  root.SymbolRelief = { mount: mount, page: null };

  (function () {
    var node = document.getElementById('symbol-relief-config');
    if (!node) return;
    var page;
    try { page = JSON.parse(node.textContent); } catch (e) { return; }
    // Après le chargement de la page : le relief ne dispute rien à son premier affichage.
    if (document.readyState === 'complete') site(page);
    else root.addEventListener('load', function () { site(page); }, { once: true });
  })();
})(window);
