// Coordinates are in film widths, relative to the waterline. The moon, coast and
// tower share a projected sky, sampled again by the waves for the reflection.
export const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform sampler2D grain;
uniform float time;
uniform int story;

const vec3 ink = vec3(.02353,.03137,.0902);
const vec3 gold = vec3(1.,.68,.34);
const vec3 ice = vec3(.53,.83,1.);
const float PI = 3.14159265;
float dusk, wind, recall, lines, lens, pan, aa;
vec2 moon, light;
float sat(float v){return clamp(v,0.,1.);}
float noise(vec2 p){return texture2D(grain,(p+.5)/256.).r;}
float hash(vec2 p){return noise(floor(p)*vec2(1.,7.));}
float fbm(vec2 p){
  mat2 r=mat2(1.63,1.21,-1.21,1.63);
  float v=.51*noise(p);
  p=r*p+16.;v+=.25*noise(p);
  p=r*p+8.;v+=.13*noise(p);
  p=r*p+1.;v+=.07*noise(p);
  return v+.04*noise(r*p);
}
float band(float x,float w){return 1.-smoothstep(w-aa,w+aa,abs(x));}
float bloom(vec2 p,float r){return r*r/(dot(p,p)+r*r);}
float stroke(vec2 p,vec2 a,vec2 b,float progress){
  vec2 v=b-a;
  vec2 d=p-a-v*clamp(dot(p-a,v)/dot(v,v),0.,progress);
  return band(length(d),.00056)*smoothstep(.0,.08,progress);
}
float jewel(vec2 d){
  return 1.65*bloom(d,.0023)+.33*bloom(d,.008)+
    .58*(bloom(d*vec2(10.,1.),.008)+bloom(d*vec2(1.,10.),.007));
}
float stars(vec2 p,float n,float t){
  p*=n;
  vec2 id=floor(p);
  float seed=hash(id);
  vec2 d=fract(p)-.14-.72*vec2(hash(id+83.),hash(id+43.));
  float sparkle=.68+.32*cos(seed*453.+t);
  float r=mix(.013,.072,pow(seed,16.));
  return smoothstep(.44,.9,seed)*sparkle*bloom(d,r);
}
// A path is revealed one segment at a time, beginning at the lantern.
float thread(vec2 p){
  vec2 a=light;
  vec2 b=vec2(.055,.335),c=vec2(-.076,.318),d=vec2(-.148,.225);
  vec2 e=vec2(-.31,.187),f=vec2(-.37,.31);
  float t=lines*5.;
  float s=stroke(p,a,b,sat(t))+stroke(p,b,c,sat(t-1.))+
    stroke(p,c,d,sat(t-2.))+stroke(p,d,e,sat(t-3.))+stroke(p,e,f,sat(t-4.));
  return .54*s+jewel(p-b)*sat(t-.83)+jewel(p-c)*sat(t-1.83)+
    jewel(p-d)*sat(t-2.83)+jewel(p-e)*sat(t-3.83)+jewel(p-f)*sat(t-4.83);
}

vec3 sky(vec2 p) {
  vec2 sp=p+vec2(pan,0.);
  float y=max(p.y,0.);
  vec3 horizon=mix(vec3(.82,.43,.45),vec3(.17,.58,.68),dusk);
  vec3 base=mix(ink,horizon,exp(-y*7.6));
  float mist=fbm(sp*vec2(4.,8.)-time*.018);
  base+=mix(vec3(.34,.18,.36),vec3(.12,.17,.42),dusk)*mist*exp(-abs(y-.15)*5.);
  float stripe=sp.y-.37-.19*sin(sp.x*4.+.55);
  base+=vec3(.28,.2,.39)*smoothstep(.37,.73,mist)*exp(-9.*abs(stripe));
  base+=(ice*stars(sp,76.,time)+vec3(1.,.82,.57)*stars(sp,29.,time*.65))*smoothstep(.04,.26,y);
  vec2 m=p-moon;
  float r=story==1?.107:.081;
  float dist=length(m);
  vec3 rim=mix(vec3(1.,.62,.35),ice,dusk);
  base+=rim*(.52*bloom(m,.11)+.16*bloom(m,.24));
  vec2 q=m/r;
  float z=sqrt(max(0.,1.-dot(q,q)));
  float dust=fbm(q*6.+4.*z);
  float phase=smoothstep(-.32,.62,dot(vec3(q,z),normalize(vec3(-.84,.22,-.48))));
  float halo=exp(-abs(dist-r)*94.);
  vec3 disk=vec3(.20,.15,.25)+rim*(.17+dust*.27+phase*(.7+dust*.51));
  base=mix(base,disk,1.-smoothstep(r-aa,r+aa,dist));
  base+=rim*(.27+.54*phase)*halo;

  // Low clouds drift much faster than the stars.
  vec2 cloud=sp*vec2(5.,12.)+vec2(-time*(.052+wind*.18),.03*time);
  float billows=fbm(cloud+mist*1.8);
  float density=smoothstep(.48-.12*wind,.68-.1*wind,billows+.04*mist);
  vec3 clouds=mix(vec3(.25,.13,.27),vec3(.055,.10,.2),dusk);
  clouds+=rim*(1.-density)*(.26+.69*bloom(m,.21));
  base=mix(base,clouds*(1.-wind*.49),density*.89);
  if(story==2) base+=gold*thread(p);

  // Three receding headlands. Uneven fractal ridges give a strong depth cue.
  for(int i=0;i<3;i++){
    float layer=float(i);
    float x=sp.x*(3.3+layer*1.7)+layer*11.+pan*layer;
    float ridge=fbm(vec2(x,layer+71.));
    float h=(.3+abs(p.x))*(ridge-.235)*(.77-layer*.19)-.009*layer;
    vec3 hill=mix(vec3(.21,.17,.34),vec3(.08,.14,.245),dusk);
    hill*=1.-.33*layer;
    hill+=horizon*(.58-.17*layer)*exp(-y*16.);
    base=mix(base,hill,smoothstep(h-aa,h+aa,y)*-1.+1.);
  }
  return base;
}

// Rounded masonry, windows, lantern gallery and a rotating Fresnel beam.
vec3 tower(vec3 col,vec2 p) {
  vec2 d=(p-light)/lens;
  float x=abs(d.x), y=d.y;
  float az=time*.74+1.;
  float sweep=sin(az);
  vec2 ray=p-light;
  float ahead=sign(sweep)*ray.x;
  float beam=exp(-abs(ray.y-.054*ahead*cos(az))/(.003+abs(ray.x)*.104));
  col+=gold*max(0.,.66-.87*ahead)*smoothstep(.0,.014,ahead)*abs(sweep)*beam;
  float width=.022-.049*y;
  float mask=band(d.x,width)*band(y+.102,.083);
  float shade=.24+.76*sqrt(max(0.,1.-pow(abs(clamp((d.x+.009)/max(width,.002),-1.,1.)),2.)));
  vec3 wall=mix(vec3(.32,.33,.50),vec3(.99,.78,.62),.56+.44*sin(az));
  wall*=shade*(.69+.23*noise(d*414.));
  wall*=1.-.66*(band(y+.065,.012)+band(y+.116,.013));
  col=mix(col,wall,mask);
  float windows=band(d.x+.006,.0032)*step(-.154,y)*step(y,-.029)*band(mod(y+.014,.049)-.0245,.0058);
  col=mix(col,vec3(1.,.74,.35),windows);
  float roof=band(y-.024,.009)*band(d.x,.033-(y-.015)*1.44);
  float trim=band(y+.017,.004)*band(d.x,.036)+band(y-.014,.002)*band(d.x,.028);
  trim+=band(x-.019,.002)*band(y,.015)+band(d.x,.0013)*band(y-.039,.008);
  trim+=band(y+.008,.0012)*band(d.x,.034)+band(mod(d.x+.004,.008)-.004,.00085)*band(d.x,.034)*band(y+.012,.004);
  col=mix(col,ink*.6,sat(roof+trim));
  float ridge=.071-.30*abs(d.x)+.05*(fbm(vec2(d.x*27.,15.))-.5);
  float rock=smoothstep(-aa,aa,ridge-p.y/lens);
  vec3 cliff=ink*.53+vec3(.13,.095,.15)*pow(noise(d*71.),2.)*smoothstep(.01,.08,p.y/lens);
  col=mix(col,cliff,rock);
  col+=gold*(1.9*bloom(ray,.011*lens)+.35*bloom(ray,.051*lens)+.52*jewel(ray));
  return col;
}

// The viewer looks across a rippled plane. Nearby crests travel faster and
// bend the reflected image more than the water at the horizon.
vec3 sea(vec2 p) {
  float depth=max(.002,-p.y);
  vec2 world=vec2(p.x+pan*.53,.76)/(depth+.066);
  vec2 waves=world*vec2(1.7,5.);
  float swell=sin(1.6*world.x+world.y*2.+time*1.6);
  float foam=fbm(waves+vec2(time*.67,time*2.7)+swell);
  float ripple=foam-.48+.22*swell*wind;
  float amp=1.+wind*2.4;
  vec2 mirror=vec2(p.x,depth)+vec2(.082,-.39)*ripple*amp*smoothstep(.0,.08,depth);
  mirror.y=max(.0,mirror.y);
  vec3 c=tower(sky(mirror),mirror);
  vec3 water=mix(vec3(.073,.092,.219),vec3(.034,.18,.24),dusk);
  float pattern=smoothstep(.38,.8,foam);
  c=mix(c,water,.45+pattern*.29);
  c*=.77+.52*ripple;
  float far=abs(mirror.x-moon.x);
  float glint=exp(-far/(.028+.23*depth));
  float wake=exp(-abs(mirror.x-light.x)/(.014+.076*depth));
  float spec=smoothstep(.58,.78,foam+.09*sin(waves.y*4.+time));
  c+=mix(gold,ice,dusk)*glint*(.16+1.97*spec);
  c+=gold*wake*(.14+2.42*spec);
  c+=ice*wind*smoothstep(.69,.85,foam)*.93;
  return c*(1.-smoothstep(.0,.49,depth)*.63);
}

void main(){
  vec2 uv=gl_FragCoord.xy/size;
  vec2 scale=size/min(size.x,size.y);
  vec2 p=(uv-.5)*scale+vec2(0.,.079);
  aa=.83/min(size.x,size.y);
  float t=time;
  recall=story==0?smoothstep(1.,7.,t)*(1.-smoothstep(11.,20.,t)):0.;
  float close=story==2?smoothstep(3.,10.,t)*(1.-smoothstep(11.,17.,t)*.62):0.;
  lines=story==2?smoothstep(11.6,20.,t):0.;
  wind=story==1?smoothstep(3.,8.,t)*(1.-smoothstep(10.,17.,t)):0.;
  dusk=story==0?.23+.17*cos(t*.23):story==1?.72+.25*wind:.92-.72*close;
  pan=.057*sin(t*.126+float(story)*1.6);
  lens=story==2?.54+close*.89:story==1?.59+.18*sin(t*.26):1.03+.16*sin(.12*t);
  light=vec2(.222-pan*1.28-.11*close,.207*lens);
  moon=vec2(-.155-pan*.57,.21+.036*sin(.14*t+1.)+.085*lines);
  if(story==1){
    p.y+=wind*(.044*sin(t*1.81)+.024*sin(p.x*7.+t*2.6));
    p.x+=.035*sin(.49*t);
  }
  vec3 col=p.y>=0.?tower(sky(p),p):sea(p);
  if(story==0){
    // A bank of moving fog parts around the three points of light.
    float v=fbm(p*vec2(4.,8.)-vec2(.23*t,.035*t));
    float veil=smoothstep(.13,.74,v+.06*sin(p.y*10.+t));
    col=mix(col,vec3(.36,.31,.49)+gold*v*.31,recall*veil*.84);
    vec2 k=p+vec2(.028*t,-.041*t);
    col+=gold*stars(k,19.,t)*(1.+recall);
    for(int i=0;i<3;i++){
      float j=float(i);
      vec2 dotPos=vec2(-.19+.19*j,.052+.022*sin(t*.83+j*3.1));
      float a=smoothstep(5.2+j,6.6+j,t)*(1.-smoothstep(12.+j,14.+j,t));
      col+=gold*jewel(p-dotPos)*a;
    }
  }else if(story==1){
    // Fine, slanting rain. No flashing lightning.
    vec2 streak=vec2(p.x-.4*p.y,p.y)*vec2(84.,7.);
    streak.y+=t*5.+hash(streak.xx)*29.;
    float drops=pow(1.-abs(fract(streak.x)-.5)*2.,10.);
    col=mix(col,ink,.38*wind)+ice*.28*wind*drops*smoothstep(.68,.95,hash(streak));
    col+=ice*.34*wind*pow(.5+.5*sin(p.x*5.-t*1.9),4.)*exp(-abs(p.y)*7.);
  }else{
    col+=gold*stars(p+vec2(.07*time,.04*time),14.,time)*.75;
  }
  col+=.022*(noise(gl_FragCoord.xy)-.5);
  col*=1.09-.39*dot(uv-.5,uv-.5);
  float edge=smoothstep(0.,.13,uv.y)*smoothstep(0.,.16,1.-uv.y);
  gl_FragColor=vec4(mix(ink,col,edge),1.);
}
`;
