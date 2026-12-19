/*!
 * symbol-relief.js — Noctalia · relief des tableaux de l'atlas (prototype)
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
 * Sources de mouvement, une seule à la fois : pointeur (ordinateur), doigt et défilement
 * (téléphone), dérive lente au repos. Aucun capteur, aucune permission.
 * Amélioration progressive : sans WebGL, image ou carte en échec, mouvement réduit → l'image
 * d'origine reste telle quelle. À l'arrêt (décalage nul), le canevas est identique à l'image.
 * Le rendu s'arrête hors écran et dans un onglet masqué, et baisse seul sa résolution si
 * l'appareil ne tient pas la cadence.
 *
 * API : SymbolRelief.mount(hero, config) → { setEnabled, setIntensity, destroy, state }
 *   config = { img: HTMLImageElement, position: [x, y] (object-position, 0..1),
 *              depth: url, focus: 0..1, layers: [layer…], pivot?: [x, y] (sujet, en fractions de peinture),
 *              spark?: [seuil, force, finesse, vitesse], motes?: { density, fall, alpha, radius, color } }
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
      '  float lum0=dot(col,vec3(.299,.587,.114));',
      // Lumière : halo doux, éclat des points clairs, arêtes tournées vers elle.
      '  if(uLight.z>0.){',
      '    vec2 dq=(uLight.xy-q)*vec2(uAspect,1.);',
      '    float d2=dot(dq,dq);',
      '    float halo=exp(-d2*7.);',
      '    float gx=texture2D(uDepth,q+vec2(uTexel.x*1.5,0.)).r-texture2D(uDepth,q-vec2(uTexel.x*1.5,0.)).r;',
      '    float gy=texture2D(uDepth,q+vec2(0.,uTexel.y*1.5)).r-texture2D(uDepth,q-vec2(0.,uTexel.y*1.5)).r;',
      '    float rim=clamp(-dot(vec2(gx,gy),normalize(dq+1e-4))*9.,-.6,1.);',
      '    float lum=dot(col,vec3(.299,.587,.114));',
      '    vec3 warm=vec3(1.,.9,.74);',
      '    col*=1.+uLight.z*(halo*.2+rim*exp(-d2*3.2)*.55);',
      '    col+=warm*smoothstep(.36,.9,lum)*(1.-lum*.7)*halo*.3*uLight.z;',
      '  }',
      // Scintillement : les points déjà clairs (guirlande, gerbes, reflets) s'avivent chacun à son rythme.
      '  if(uSpark.y>0.){',
      '    float tt=uTime*uSpark.w,ft=floor(tt);vec2 qs=q*vec2(uAspect,1.)*uSpark.z;',
      '    float tw=smoothstep(.5,.85,mix(vnoise(qs+ft*17.3),vnoise(qs+(ft+1.)*17.3),smoothstep(0.,1.,fract(tt))));',
      // Seuls les points et les traits fins s'avivent (plus clairs que leur voisinage), pas les grandes plages claires.
      '    vec2 o=uTexel*3.;vec3 lw=vec3(.299,.587,.114);',
      '    float nb=(dot(texture2D(uImg,q+vec2(o.x,0.)).rgb,lw)+dot(texture2D(uImg,q-vec2(o.x,0.)).rgb,lw)+dot(texture2D(uImg,q+vec2(0.,o.y)).rgb,lw)+dot(texture2D(uImg,q-vec2(0.,o.y)).rgb,lw))*.25;',
      '    float sp=smoothstep(uSpark.x,uSpark.x+.22,lum0)*smoothstep(.03,.15,lum0-nb)*tw*uSpark.y;',
      '    col+=col*sp+vec3(1.,.9,.74)*sp*.22;',
      '  }',
      '  vec4 la=layer(uTex0,uBox[0],uLay[0],uCopy[0],uCopy[1],uGate[0],uv,sh,q,z,lum0);',
      '  col=uLay[0].z>.5?1.-(1.-col)*(1.-la.rgb):col*(1.-la.a)+la.rgb;',
      '  vec4 lb=layer(uTex1,uBox[1],uLay[1],uCopy[2],uCopy[3],uGate[1],uv,sh,q,z,lum0);',
      '  col=uLay[1].z>.5?1.-(1.-col)*(1.-lb.rgb):col*(1.-lb.a)+lb.rgb;',
      // Poussières sur trois plans : derrière le sujet, devant lui, et tout près de l'œil.
      '  if(uPart.z>0.){',
      '    float m=motes(uv,sh,uFocus-.1,uPart.x,1.,z)+motes(uv,sh,uFocus+.28,uPart.x*.62,2.,z)*.85+motes(uv,sh,1.14,uPart.x*.34,3.,z)*.6;',
      '    col+=uPartCol*m*uPart.z;',
      '  }',
      '  gl_FragColor=vec4(col,1.);',
      '}'
    ].join('\n');
  }

  function mql(q) { return root.matchMedia ? root.matchMedia(q) : null; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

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

  function program(gl, steps) {
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, frag(steps)));
    gl.bindAttribLocation(pr, 0, 'p');
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    var u = {};
    ['uImg', 'uDepth', 'uTex0', 'uTex1', 'uCrop', 'uShift', 'uFocus', 'uTexel', 'uAspect', 'uLight', 'uBox', 'uLay', 'uCopy', 'uGate', 'uDolly', 'uPivot', 'uTime', 'uSpark', 'uPart', 'uPartCol', 'uBack', 'uBackOn'].forEach(function (n) {
      u[n] = gl.getUniformLocation(pr, n);
    });
    return { pr: pr, u: u };
  }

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
    var gl = null, prog = null, textures = [], destroyed = false, enabled = true;
    var intensity = config.intensity == null ? 1 : config.intensity;
    var layers = (config.layers || []).slice(0, MAX_LAYERS);
    var backImage = null;   // fond prolongé derrière les silhouettes (facultatif)
    var W = 0, H = 0, dpr = 1, quality = 1, steps = 0;
    var raf = 0, last = 0, t0 = 0, clock = 0;
    var visible = false, pageVisible = !document.hidden;
    // Caméra : cible (pointeur ou doigt), valeur lissée, poids de la dérive au repos, défilement.
    var cam = [0, 0], target = [0, 0], held = false, idle = 0, scroll = 0, lightK = 0, light = [0.5, 0.4];
    // Avancée de la caméra et entrée en scène : un balayage qui part de l'image fixe et y revient.
    var dolly = 0, introT = 0, DOLLY = 0.03;
    var copyState = new Float32Array(MAX_LAYERS * MAX_COPIES * 4);
    var slow = 0, frames = 0, acc = 0;
    var crop = [0, 0, 1, 1], pxToUv = [0, 0];
    // Captures image par image : l'horloge avance seulement par tick().
    var manual = !!config.capture, fake = 0;

    function fail(reason) {
      state.status = 'off'; state.reason = reason;
      hero.setAttribute('data-relief', 'off');
      stop();
      canvas.style.opacity = '0';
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
      return true;
    }

    function draw(now) {
      raf = 0;
      if (!gl || destroyed) return;
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0.016;
      last = now;
      clock += dt;
      // Cadence : si l'appareil peine, on rend moins de pixels plutôt que de saccader.
      acc += dt; frames++;
      if (acc >= 1 && !manual) {
        state.fps = Math.round(frames / acc);
        if (state.fps < 44 && quality > 0.5) { slow++; if (slow >= 2) { quality = Math.max(0.5, quality * 0.8); state.scale = quality; slow = 0; measure(); } }
        else slow = 0;
        acc = 0; frames = 0;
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
      var gd = ease(Math.min(1, introT / 3.2)) * 0.4 + Math.sin(tt * 2 * Math.PI / 23) * 0.14 * idle + scroll * 0.8 + (held ? 0.12 : 0);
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

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform4f(prog.u.uCrop, crop[0], crop[1], crop[2], crop[3]);
      // Regard déplacé vers la droite : le premier plan glisse vers la gauche.
      gl.uniform2f(prog.u.uShift, -cam[0] * pxToUv[0], -cam[1] * pxToUv[1]);
      gl.uniform1f(prog.u.uDolly, dolly * DOLLY * intensity);
      gl.uniform1f(prog.u.uTime, clock);
      gl.uniform3f(prog.u.uLight, state.lx, state.ly, lightK * Math.min(1, intensity) * (config.lightGain == null ? 1 : config.lightGain));
      for (var i = 0; i < layers.length; i++) copies(layers[i], clock + (layers[i].phase || 0), copyState, i * MAX_COPIES);
      gl.uniform4fv(prog.u.uCopy, copyState);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      state.cam = [cam[0], cam[1]];
      if (state.status === 'ready' && running() && !manual) raf = root.requestAnimationFrame(draw);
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
      if (state.status === 'ready') hero.setAttribute('data-relief', 'paused');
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
      light[0] = crop[0] + x * crop[2]; light[1] = crop[1] + y * crop[3];
      held = true;
    }
    function onLeave() { held = false; }
    function onScroll() {
      var r = hero.getBoundingClientRect();
      scroll = clamp(-r.top / Math.max(1, r.height), 0, 1);
    }
    function onResize() { if (state.status === 'ready' && measure() && !raf && running() && !manual) raf = root.requestAnimationFrame(draw); }
    function onVisibility() { pageVisible = !document.hidden; if (pageVisible) start(); else stop(); }
    function onReduced() { if (reduced.matches) stop(); else start(); }

    var io = null, ro = null;
    function listen() {
      hero.addEventListener('pointermove', onPointer, { passive: true });
      hero.addEventListener('pointerdown', onPointer, { passive: true });
      hero.addEventListener('pointerleave', onLeave, { passive: true });
      hero.addEventListener('pointerup', function (e) { if (e.pointerType === 'touch') onLeave(); }, { passive: true });
      hero.addEventListener('pointercancel', onLeave, { passive: true });
      root.addEventListener('scroll', onScroll, { passive: true });
      root.addEventListener('resize', onResize, { passive: true });
      document.addEventListener('visibilitychange', onVisibility);
      if (reduced) { if (reduced.addEventListener) reduced.addEventListener('change', onReduced); else if (reduced.addListener) reduced.addListener(onReduced); }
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

    function init(assets) {
      if (destroyed) return;
      var opts = { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!config.capture };
      // WebGL 2 d'abord : il filtre les textures à virgule, donc une profondeur sans paliers.
      var gl2 = canvas.getContext('webgl2', opts);
      gl = gl2 || canvas.getContext('webgl', opts) || canvas.getContext('experimental-webgl', opts);
      if (!gl) return fail('webgl');
      var coarse = mql('(pointer: coarse)');
      steps = coarse && coarse.matches ? 14 : 20;
      try { prog = program(gl, steps); } catch (e) { return fail('shader'); }
      gl.useProgram(prog.pr);
      var buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
      try {
        textures.push(texture(gl, 0, img));
        if (gl2) {   // niveaux réduits de la peinture : rendu plus propre quand elle est affichée en petit, et fond adouci sur les flancs
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        }
        var depth = smoothDepth(assets[0]);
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
      canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); fail('context'); });
      if (!measure()) return fail('size');
      (config.host || img.parentNode).appendChild(canvas);
      state.status = 'ready';
      hero.setAttribute('data-relief', 'paused');
      listen();
      onScroll();
      if (!root.IntersectionObserver) start();
    }

    hero.setAttribute('data-relief', 'pending');
    if (reduced && reduced.matches && !config.loadWhenReduced) {
      // Mouvement réduit dès l'arrivée : rien n'est téléchargé tant que le réglage ne change pas.
      var later = function () { if (!reduced.matches && state.status === 'pending' && !gl) { boot(); } };
      if (reduced.addEventListener) reduced.addEventListener('change', later); else if (reduced.addListener) reduced.addListener(later);
      hero.setAttribute('data-relief', 'reduced');
    } else boot();

    function boot() {
      var backLoad = config.back ? load(config.back).then(function (im) { backImage = im; }, function () {}) : null;
      Promise.all([backLoad, ready(img), load(config.depth)].concat(layers.map(function (l) { return load(l.src).catch(function () { return null; }); })))
        .then(function (r) { init(r.slice(2)); })
        .catch(function () { fail('load'); });
    }

    return {
      state: state,
      canvas: canvas,
      setEnabled: function (on) { enabled = !!on; if (enabled) start(); else stop(); },
      setIntensity: function (k) { intensity = k; if (state.status === 'ready') measure(); },
      // Pour les captures : avance l'horloge d'un pas et rend une image.
      tick: function (ms) { if (state.status !== 'ready' || !manual) return; fake += ms; draw(fake); },
      // Pour les captures : impose le regard, l'heure des textures et la lumière, puis rend une image.
      pose: function (c, time, lightAt) {
        if (state.status !== 'ready' || !manual) return;
        held = true; idle = 0; clock = time || 0; scroll = 0; introT = 1e3;
        cam = [c[0], c[1]]; target = [c[0], c[1]]; dolly = c[2] || 0;
        if (lightAt) { light = [lightAt[0], lightAt[1]]; state.lx = lightAt[0]; state.ly = lightAt[1]; lightK = lightAt[2] == null ? 1 : lightAt[2]; }
        canvas.style.transition = 'none'; canvas.style.opacity = '1';
        last = 0; fake += 1e-3; draw(fake);
      },
      destroy: function () {
        destroyed = true; stop();
        hero.removeEventListener('pointermove', onPointer); hero.removeEventListener('pointerdown', onPointer);
        hero.removeEventListener('pointerleave', onLeave); hero.removeEventListener('pointercancel', onLeave);
        root.removeEventListener('scroll', onScroll); root.removeEventListener('resize', onResize);
        document.removeEventListener('visibilitychange', onVisibility);
        if (io) io.disconnect(); if (ro) ro.disconnect();
        if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
        hero.removeAttribute('data-relief');
        if (gl) { var ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); }
      }
    };
  }

  root.SymbolRelief = { mount: mount };
})(window);
