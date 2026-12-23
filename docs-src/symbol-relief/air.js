// Ce qui flotte dans l'air : particules calculées entièrement par la carte graphique, sans état (position = heure + graine).
// Chacune a sa distance : elle glisse avec le relief, passe derrière ce qui est peint devant elle, et prend du flou hors du plan net.
import { f } from './matter.js';

// mode : 0 points qui errent, 1 chute continue, 2 émission depuis une source. shape : 0 grain, 1 flocon, 2 trait, 3 pétale, 4 braise, 5 luciole, 6 bulle.
const AIR = {
  dust: { count: 90, size: 0.0019, mode: 0, shape: 0, wind: [0.006, -0.004], z: [0.15, 0.85], color: [1, 0.9, 0.74], strength: 0.55, lit: 1 },
  pollen: { count: 60, size: 0.0028, mode: 0, shape: 0, wind: [0.012, -0.007], z: [0.3, 1.1], color: [1, 0.86, 0.6], strength: 0.7, lit: 0.7 },
  fireflies: { count: 16, size: 0.0046, mode: 0, shape: 5, wind: [0.01, -0.004], z: [0.25, 1], color: [1, 0.82, 0.42], strength: 1.5, lit: 0 },
  snow: { count: 420, size: 0.003, mode: 1, shape: 1, wind: [0.02, 0.06], z: [0.05, 1.25], color: [0.9, 0.92, 1], strength: 0.75, lit: 0.35 },
  rain: { count: 420, size: 0.026, mode: 1, shape: 2, wind: [0.1, 1.25], z: [0.05, 1.25], color: [0.78, 0.82, 1], strength: 0.32, lit: 0.45 },
  petals: { count: 16, size: 0.0062, mode: 1, shape: 3, wind: [0.035, 0.045], z: [0.3, 1.2], color: [0.86, 0.7, 0.95], strength: 0.95, lit: 0.8 },
  leaves: { count: 12, size: 0.0068, mode: 1, shape: 3, wind: [0.04, 0.05], z: [0.3, 1.2], color: [0.72, 0.42, 0.24], strength: 0.95, lit: 0.8 },
  embers: { count: 70, size: 0.0024, mode: 2, shape: 4, wind: [0.02, -0.34], z: [0.4, 0.9], color: [1, 0.52, 0.18], strength: 2.2, lit: 0, from: [0.5, 0.7, 0.08, 0.02], life: 3.4 },
  sparks: { count: 40, size: 0.0018, mode: 2, shape: 4, wind: [0, -0.12], z: [0.4, 0.9], color: [1, 0.85, 0.6], strength: 2, lit: 0, from: [0.5, 0.5, 0.1, 0.1], life: 2.2 },
  bubbles: { count: 34, size: 0.0036, mode: 2, shape: 6, wind: [0, -0.16], z: [0.3, 1.1], color: [0.8, 0.88, 1], strength: 0.7, lit: 0.4, from: [0.5, 0.95, 0.5, 0.05], life: 6 },
  spray: { count: 60, size: 0.0017, mode: 2, shape: 0, fall: 0.05, wind: [0.03, -0.11], z: [0.4, 1], color: [0.88, 0.92, 1], strength: 0.6, lit: 0.5, from: [0.5, 0.7, 0.1, 0.02], life: 1.8 },
};

function airOf(entry) {
  const d = AIR[entry.kind];
  if (!d) throw new Error('relief: air inconnu ' + entry.kind);
  return Object.assign({ box: [-0.04, -0.06, 1.04, 1.04] }, d, entry);
}

const v2 = (p) => `vec2(${f(p[0])},${f(p[1])})`;

function airVert(o, seed) {
  const b = o.box, w = `vec2(uAspect,1.)`;
  const place = o.mode === 2 ? `
  float vie=${f(o.life)}*(.6+.8*r.w),ph=fract(t/vie+r.y),k=ph*vie;
  vec2 P=(${v2(o.from)}+(vec2(r.x,r2.x)-.5)*${v2([o.from[2] * 2, o.from[3] * 2])})*${w};
  P+=${v2(o.wind)}*k*(.55+.9*r.z);${o.fall ? `P.y+=${f(o.fall)}*k*k;` : ''}
  P.x+=(sin(t*(1.1+r2.y*1.7)+r.x*40.)*.012+sin(t*.6+r2.z*30.)*.02)*(.3+k*.5);
  float fade=smoothstep(0.,.08,ph)*(1.-smoothstep(.45,1.,ph));` : `
  vec2 b0=${v2([b[0], b[1]])}*${w},bs=${v2([b[2] - b[0], b[3] - b[1]])}*${w};
  float near=.55+z*.9;
  vec2 P=r.xy*bs+${v2(o.wind)}*t*near*(.7+.6*r.w);
  ${o.shape === 2 ? '' : `P+=vec2(sin(t*(.5+r.z)+r.x*40.)+.4*sin(t*1.7+r.y*30.),${o.mode === 1 ? '.0' : 'cos(t*(.4+r.w*.6)+r.z*40.)'})*${f(o.mode === 1 ? 0.02 : 0.028)};`}
  P=mod(P,bs);vec2 e=P/bs;P+=b0;
  float fade=smoothstep(0.,.07,e.x)*smoothstep(0.,.05,e.y)*(1.-smoothstep(.93,1.,e.x))*(1.-smoothstep(.93,1.,e.y));`;
  return `#version 300 es
precision highp float;precision highp int;
uniform sampler2D uImg,uDepth;
uniform vec4 uCrop,uTouch,uAirQ;uniform vec2 uShift,uPivot,uZoomAt;uniform float uFocus,uDolly,uZoom,uTime,uAspect,uHeld;
out vec2 vP;flat out vec4 vC;flat out vec4 vS;
uvec4 pcg(uvec4 v){v=v*1664525u+1013904223u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;v^=v>>16u;v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;return v;}
vec4 rnd(uint i,uint s){return vec4(pcg(uvec4(i,s,i^s,7u))>>8u)/16777216.;}
void main(){
  uint id=uint(gl_InstanceID);vec4 r=rnd(id,${seed}u),r2=rnd(id,${seed + 91}u);float t=uTime+40.;
  float z=mix(${f(o.z[0])},${f(o.z[1])},r2.w);
  ${place}
  vec2 dt=P-uTouch.xy*${w};float dd=dot(dt,dt);P+=dt/(sqrt(dd)+.02)*exp(-dd*42.)*.03*uHeld;
  vec2 q=P/${w},uv=q+(uShift+(q-uPivot)*uDolly)*(z-uFocus);
  vec2 c=clamp(q,.002,.998);
  float oc=1.-smoothstep(z-.03,z+.05,textureLod(uDepth,c,0.).r);
  vec3 lo=textureLod(uImg,c,4.6).rgb;float lu=dot(lo,vec3(.299,.587,.114));
  float R=${f(o.size)}*(.55+.9*r.w*r.w)*(.6+z*.8),coc=abs(z-uAirQ.x)*uAirQ.y*${o.shape === 2 ? '.0' : '.0085'},RR=R+coc;
  float al=${f(o.strength)}*fade*oc*pow(R/RR,1.35)*mix(1.,smoothstep(.02,.34,lu)*1.5${o.shape === 0 ? '*(1.-.65*smoothstep(.4,.8,lu))' : ''},${f(o.lit)})*uAirQ.z;
  ${o.shape === 5 ? 'float pu=sin(t*(.5+r.x*.7)+r.y*40.);al*=smoothstep(.15,.95,pu);' : ''}
  ${o.shape === 0 ? 'al*=.55+.45*sin(t*(.6+r.x)+r.y*40.);' : ''}
  vec2 s=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vP=s;
  vC=vec4(${o.shape === 4 ? `mix(vec3(1.,.9,.66),vec3(${o.color.map(f)}),smoothstep(0.,.4,${o.mode === 2 ? 'ph' : 'r.x'}))` : `mix(vec3(${o.color.map(f)}),vec3(${o.color.map(f)})*(.35+lo*2.2),${f(o.lit * 0.6)})`},al);
  vS=vec4(r2.x,r2.y,t,R/RR);
  if(al<.004){gl_Position=vec4(2.,2.,0.,1.);return;}
  ${o.shape === 2 ? `vec2 dir=normalize(${v2(o.wind)}),nr=vec2(-dir.y,dir.x);s=nr*s.x*(.0007+.0009*z)+dir*s.y*RR;`
    : o.shape === 3 ? `float an=t*(.5+r2.x)*(r2.y>.5?1.:-1.)+r2.z*6.28,tw=cos(t*(1.+r2.y*1.4)+r2.x*20.);mat2 M=mat2(cos(an),sin(an),-sin(an),cos(an));s=M*(s*vec2(1.,.12+.55*abs(tw)))*RR;vC.rgb*=.7+.5*abs(tw);`
      : 's*=RR*1.6;'}
  vec2 w=((uv+s/${w}-uZoomAt)*uZoom+uZoomAt-uCrop.xy)/uCrop.zw;
  gl_Position=vec4(w.x*2.-1.,1.-w.y*2.,0.,1.);
}`;
}

function airFrag(o) {
  const shape = [
    'float a=exp(-dot(vP,vP)*4.)-.018;o=vec4(vC.rgb*a*vC.a,0.);',
    'float l=length(vP*vec2(1.,1.+.25*vS.x));float a=mix(exp(-l*l*3.2)-.03,1.-smoothstep(.72,1.,l),smoothstep(.75,.35,vS.w)*.55);a=max(a,0.);o=vec4(vC.rgb*a*vC.a,a*vC.a*.45);',
    'float a=exp(-vP.x*vP.x*3.)*smoothstep(-1.,.9,vP.y)*(1.-smoothstep(.86,1.,vP.y));o=vec4(vC.rgb*a*vC.a,0.);',
    'vec2 p=vP;p.y*=1.25+.35*p.x;float l=length(p);float a=1.-smoothstep(mix(.45,.86,vS.w),1.,l);float vn=.82+.3*p.x+.12*(1.-smoothstep(0.,.1,abs(p.y)));o=vec4(vC.rgb*vn*a*vC.a,a*min(vC.a,1.));',
    'float l=dot(vP,vP);float a=exp(-l*9.)*1.4+exp(-l*2.6)*.22-.02;o=vec4(vC.rgb*max(a,0.)*vC.a*(.7+.3*sin(vS.z*(9.+vS.x*11.)+vS.y*30.)),0.);',
    'float l=dot(vP,vP);float a=exp(-l*16.)*1.7+exp(-l*2.8)*.3-.02;o=vec4(vC.rgb*max(a,0.)*vC.a,0.);',
    'float l=length(vP)*1.15;float rg=smoothstep(.55,.92,l)*(1.-smoothstep(.93,1.,l));vec2 h=vP-vec2(-.35,-.38);float a=rg*.55+exp(-dot(h,h)*26.)*.9+(1.-smoothstep(.9,1.,l))*.05;o=vec4(vC.rgb*a*vC.a,0.);',
  ][o.shape];
  return `#version 300 es
precision highp float;in vec2 vP;flat in vec4 vC;flat in vec4 vS;out vec4 o;
void main(){${shape}o.rgb=max(o.rgb,0.);}`;
}

export { AIR, airOf, airVert, airFrag };
