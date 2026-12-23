import * as THREE from 'three';

/** Valores compartidos: TODAS las superficies leen los mismos objetos. */
export const LUCES = 6, PULSOS = 6;
export const U = {
  uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1, 1) },
  // cuánto respiran, fluyen, se curvan, se separan en colores, se deshacen
  uResp: { value: 0 }, uFluye: { value: 0 }, uCurva: { value: 0 }, uSepara: { value: 0 }, uDeshace: { value: 0 },
  // lo ya recorrido por el papel que fluye, el viento y las nubes: se suma cuadro a cuadro (multiplicar por el reloj aceleraría todo con los minutos)
  uCorre: { value: 0 }, uSopla: { value: 0 }, uNubes: { value: 0 },
  uEyes: { value: 0 }, uStorm: { value: 0 }, uWet: { value: 0 }, uWind: { value: 0 }, uGota: { value: 0 },
  uFogC: { value: new THREE.Color() }, uFogD: { value: 0.002 }, uFogAlt: { value: 0 },
  uSunC: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uSunI: { value: 1 },
  uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uCubre: { value: 0 }, uFrente: { value: 0 }, uStars: { value: 0 }, uNubeC: { value: new THREE.Color() }, uNubeS: { value: new THREE.Color() },
  uFlash: { value: new THREE.Vector4(0, 1, 0, 0) },
  uLuz: { value: Array.from({ length: LUCES }, () => new THREE.Vector4(0, -999, 0, 1)) }, uLuzC: { value: Array.from({ length: LUCES }, () => new THREE.Color(0)) },
  uPulso: { value: Array.from({ length: PULSOS }, () => new THREE.Vector4(0, 0, 0, 0)) }, uPulsoA: { value: new Float32Array(PULSOS) },
  uHoja: { value: 1 }, uCueva: { value: 0 }, uPlayer: { value: new THREE.Vector3() },
};
export type UName = keyof typeof U;

export const NOISE = /* glsl */`
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm3(vec2 p){ float s=0.,a=.5; for(int i=0;i<3;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
float fbm5(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
`;

/** El cielo: capas de papel rasgado. Lo usan la cúpula, el agua y la niebla. */
export const SKY = /* glsl */`
uniform vec3 uZen,uHor,uSunC,uSunD,uNubeC,uNubeS; uniform float uCubre,uFrente,uStars,uSunI; uniform vec4 uFlash;
vec3 skyBase(vec3 d){
  float e=clamp(d.y,0.,1.);
  // el degradé también es papel: franjas anchas y suaves
  float k=pow(e,.5); k=mix(k,(floor(k*9.)+smoothstep(.0,.5,fract(k*9.)))/9.,.55);
  return mix(uHor,uZen,k);
}
vec3 sky(vec3 d, float detail){
  vec3 c=skyBase(d);
  float az=atan(d.x,-d.z), e=d.y;
  float ang=acos(clamp(dot(d,uSunD),-1.,1.));
  // el sol: círculos recortados, como anillos en el agua
  float an=ang*(1.+.05*sin(atan(d.y-uSunD.y,d.x-uSunD.x)*5.+uTime*.1));
  float ring=floor(an*7.5)+smoothstep(.0,.16,fract(an*7.5));
  c+=uSunC*uSunI*.17*exp(-ring*.75);
  float disk=smoothstep(.062,.055,ang);
  c=mix(c,uSunC*(1.1+uSunI*.6),disk*clamp(uSunI*1.4,0.,1.)*(1.-uCubre*.6));
  if(uStars>.01&&e>0.){ // estrellas: rombitos
    vec2 q=vec2(az*14.,e*22./(.4+e*.6)); vec2 id=floor(q); vec2 f=fract(q)-.5; vec2 r=(h22(id)-.5)*.7; f-=r; float s=h21(id+7.);
    float tw=.75+.25*sin(uTime*(.4+s)+s*40.);
    c+=vec3(1.,.95,.85)*uStars*step(.74,s)*tw*smoothstep(.10*s+.02,.0,abs(f.x)*1.35+abs(f.y))*smoothstep(.02,.2,e)*1.6;
  }
  // nubes altas: hojas rasgadas, cada una con su sombra
  if(e>.015&&uCubre>.01){
    vec2 uv=d.xz/(e+.16); uv=uv*.55+vec2(.006,.012)*uNubes;
    float n=detail>.5?fbm5(uv):fbm3(uv); n+=.035*sin(uTime*.4+uv.x*7.)*uFluye;
    float hz=smoothstep(.015,.13,e);
    for(int i=0;i<4;i++){
      float fi=float(i), th=.80-uCubre*.62+fi*.085;
      vec3 sp=vec3(-1.,0.,1.)*uSepara*.022;
      float sh=smoothstep(th-.075,th,n)*.26*hz; c*=1.-sh;
      vec3 a=smoothstep(vec3(th),vec3(th+.010),vec3(n)+sp)*hz;
      vec3 lc=mix(uNubeC,uNubeS,clamp(fi/3.*(.35+uStorm*.8),0.,1.));
      float lip=smoothstep(th+.035,th+.004,n);
      lc*=1.+.16*lip; lc+=uSunC*uSunI*.10*lip*exp(-ang*1.6);
      c=mix(c,lc,a*(.93-.05*fi));
    }
  }
  // el frente de tormenta: un muro de papeles oscuros hacia donde vamos
  if(uFrente>.01){
    float w=pow(max(cos(az),0.),.8);
    for(int j=0;j<5;j++){
      float fj=float(j);
      float nb=vn(vec2(az*(2.2+fj*.9)+fj*17.+uTime*.01*(fj+1.),fj*3.))*.16+vn(vec2(az*(9.+fj*3.)-uTime*.02,fj*9.))*.045;
      float top=uFrente*w*(.50-fj*.082)+(nb-.09)*uFrente*(.4+.6*w)*1.15;
      float sh=smoothstep(top+.05,top,e)*.22; c*=1.-sh*step(.001,uFrente);
      vec3 sp=vec3(-1.,0.,1.)*uSepara*.012;
      vec3 a=smoothstep(vec3(top+.004),vec3(top-.004),vec3(e)+sp);
      vec3 fc=mix(uNubeS*1.75,uNubeS*.62,fj/4.); fc=mix(fc,uHor*.9,.16*(1.-fj/4.));
      fc*=1.+.30*smoothstep(top-.022,top-.002,e);
      c=mix(c,fc,a*clamp(uFrente*2.5,0.,1.));
    }
  }
  float fl=uFlash.w*exp(-pow(acos(clamp(dot(d,normalize(uFlash.xyz+vec3(0,1e-4,0))),-1.,1.)),2.)*5.);
  c+=vec3(.62,.60,1.)*fl*(.35+.65*vn(d.xz/(abs(e)+.2)*2.));
  return c;
}
`;

export const VERT_HEAD = /* glsl */`
uniform float uTime,uCorre,uSopla,uResp,uFluye,uCurva,uDeshace,uWind,uEyes,uHoja; uniform vec3 uCam,uPlayer;
varying vec3 vP; varying vec3 vWN; varying float vPeri; varying float vAO; varying float vR; varying float vSeed;
#ifdef PASTO
varying vec4 vTin;
#endif
#ifdef TIENE_AO
attribute float aAO;
#endif
#ifdef HOJA
attribute vec3 aC;
#endif
#ifdef CUERPO
attribute float aPapel; varying vec3 vL,vLN; varying float vPap;
#endif
${NOISE}
vec3 deforma(vec3 p, vec3 n){
  vec3 d=p-uCam; float r=length(d.xz);
  vec4 c=projectionMatrix*viewMatrix*vec4(p,1.);
  float pr=c.w>.2?clamp(length(c.xy/c.w)*.8,0.,1.6):1.2; vPeri=pr; vR=length(d);
  float lejos=smoothstep(1.2,8.,r);
  // respirar
  float b=sin(uTime*.83+vn(p.xz*.16)*8.+p.y*.22)*.6+sin(uTime*.47+p.x*.13-p.z*.09)*.4;
  p+=n*b*uResp*(.10+.42*pr*pr)*lejos*(.6+min(r,70.)*.012);
  // curvarse: el horizonte se levanta y se enrosca alrededor de donde miro
  float k=uCurva*r*r*.00115*(.35+.65*min(pr,1.2)); p.y+=k*(1.+.25*sin(uTime*.13));
  float a=uCurva*r*.0042*sin(uTime*.09+r*.012); vec2 q=vec2(d.x,p.y-uCam.y); q=mat2(cos(a),sin(a),-sin(a),cos(a))*q; p.x=mix(p.x,uCam.x+q.x,1.); p.y=uCam.y+q.y;
  // despegarse
  if(uDeshace>.001){ float m=smoothstep(1.02-uDeshace*.62,1.35-uDeshace*.62,vn(p.xz*.33+uTime*.05)+.35*pr); p+=(n*2.4+vec3(0.,1.6,0.))*m*lejos*uDeshace; }
  return p;
}
`;

export const FRAG_HEAD = /* glsl */`
uniform float uTime,uCorre,uNubes,uResp,uFluye,uCurva,uSepara,uDeshace,uEyes,uStorm,uWet,uFogD,uFogAlt,uWind,uGota,uCueva; uniform vec3 uFogC,uCam; uniform vec2 uRes;
uniform vec4 uLuz[${LUCES}]; uniform vec3 uLuzC[${LUCES}]; uniform vec4 uPulso[${PULSOS}]; uniform float uPulsoA[${PULSOS}];
varying vec3 vP; varying vec3 vWN; varying float vPeri; varying float vAO; varying float vR; varying float vSeed;
#ifdef PASTO
varying vec4 vTin;
#endif
#ifdef CUERPO
varying vec3 vL,vLN; varying float vPap;
#endif
uniform float uPaso; uniform float uCara;
${NOISE}
${SKY}
// una hoja: canto iluminado donde empieza, sombra de la de arriba donde termina
float hoja(float h,float aw){ float f=fract(h); float s=smoothstep(.55,1.,f); float lip=1.-smoothstep(0.,max(.07,aw*1.6),f); float v=1.-.40*s*s+.26*lip; v*=.90+.20*h11(floor(h)); return mix(v,.93,smoothstep(.22,.8,aw)); }
vec2 plano(vec3 p,vec3 n){ vec3 a=abs(n); return a.y>.62?p.xz:(a.x>a.z?p.zy:p.xy); }
// el rombo de la cometa, con sus dos varillas
vec4 rombo(vec2 p){ vec2 r=vec2(p.x+p.y*.66,p.x-p.y*.66); vec2 id=floor(r),f=fract(r); float borde=min(min(f.x,1.-f.x),min(f.y,1.-f.y)); float vara=min(abs(f.x-f.y),abs(f.x+f.y-1.)); return vec4(id,borde,vara); }
vec3 tintaInterior(float h){ return mix(mix(vec3(.10,.16,.55),vec3(.06,.55,.60),h),vec3(1.,.42,.16),smoothstep(.72,1.,h)); }
`;

export type Kind = 'cuerpo' | 'terreno' | 'cosa' | 'hoja' | 'pasto' | 'madera' | 'roca';
export interface MatOpts { kind: Kind; color?: number; vertexColors?: boolean; ao?: boolean; paso?: number; side?: THREE.Side; glow?: number; cara?: boolean; paint?: THREE.Texture; map?: THREE.Texture; alphaTest?: number; far?: boolean; /** suelo de nube: las partes claras traen un poco de luz propia */ nube?: boolean; /** sin hojas a la vista: un solo bollo de papel */ liso?: boolean; head?: string; begin?: string; uniforms?: Record<string, THREE.IUniform>; key?: string; /** agregados al dibujo de la superficie: declaraciones, y qué hacer con el color de base */ fhead?: string; frag?: string }

export function paper(o: MatOpts): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ color: o.color ?? 0xffffff, vertexColors: !!o.vertexColors, side: o.side ?? THREE.FrontSide, map: o.map ?? null, alphaTest: o.alphaTest ?? 0 });
  const uPaso = { value: o.paso ?? 1 }, uCara = { value: o.cara ? 1 : 0 }, uGlow = { value: o.glow ?? (o.nube ? 0.4 : 0) };
  m.userData.uGlow = uGlow; m.userData.uCara = uCara;
  const D = `${o.ao ? '#define TIENE_AO\n' : ''}${o.kind === 'hoja' ? '#define HOJA\n' : ''}${o.kind === 'pasto' ? '#define PASTO\n' : ''}${o.kind === 'terreno' || o.kind === 'roca' ? '#define CURVAS\n' : ''}${o.kind === 'terreno' ? '#define SUELO\n' : ''}${o.kind === 'madera' ? '#define VETA\n' : ''}${o.cara ? '#define CARA\n' : ''}${o.kind === 'cuerpo' ? '#define CUERPO\n' : ''}${o.far ? '#define LEJOS\n' : ''}${o.nube ? '#define NUBE\n' : ''}${o.liso ? '#define LISO\n' : ''}`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uPaso, uCara, uGlow }, o.uniforms ?? {});
    if (o.head) s.vertexShader = s.vertexShader.replace('void main() {', o.head + '\nvoid main() {');
    if (o.begin) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', o.begin);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + D + VERT_HEAD)
      .replace('#include <project_vertex>', /* glsl */`
        vec4 mvPosition=vec4(transformed,1.);
        vec3 wn=objectNormal;
        #ifdef USE_INSTANCING
          #ifdef HOJA
            // las hojas crecen desde su centro cuando hay menos
            mvPosition.xyz=aC+(mvPosition.xyz-aC)*uHoja;
          #endif
          mvPosition=instanceMatrix*mvPosition; wn=mat3(instanceMatrix)*wn;
        #endif
        vec4 wp=modelMatrix*mvPosition; wn=normalize(mat3(modelMatrix)*wn);
        #ifdef HOJA
          float vh=(.25+uWind*1.5); vec3 w0=wp.xyz;
          wp.x+=(sin(uTime*1.7+w0.z*.45+w0.y*.6)+sin(uTime*4.1+w0.x*2.3+w0.y*3.))*.045*vh;
          wp.y+=sin(uTime*3.3+w0.x*3.1+w0.z*2.7)*.035*vh;
          wp.z+=(sin(uTime*1.3+w0.x*.4)*.10+uWind*.10*vn(w0.xz*.1+uTime*.5))*vh;
        #endif
        vP=wp.xyz; vWN=wn; vAO=1.; vSeed=0.;
        #ifdef USE_INSTANCING
          vSeed=h21(instanceMatrix[3].xz);
        #endif
        #ifdef PASTO
          vAO=vTin.a;
        #endif
        #ifdef CUERPO
          vL=position; vLN=normal; vPap=aPapel;
        #endif
        #ifdef TIENE_AO
          vAO=aAO;
        #endif
        wp.xyz=deforma(wp.xyz,wn);
        mvPosition=viewMatrix*wp; gl_Position=projectionMatrix*mvPosition;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uGlow;\n' + D + FRAG_HEAD + (o.fhead ?? ''))
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        ${o.frag ?? ''}
        vec3 N=normalize(vWN); vec3 V=normalize(uCam-vP); float pr=vPeri; float fz=clamp(vR/90.,0.,1.);
        #ifdef CUERPO
          vec3 qL=vL*uPaso; vec2 pl=plano(qL*.3,normalize(vLN)); float pap=mix(vPap,1.,clamp(uFluye*1.1-.3,0.,.75));
        #else
          vec2 pl=plano(vP,N);
        #endif
        #ifdef NUBE
          // piso de nube: bollos recortados, cada uno delante del que sigue; claros en el lomo y lila donde apoyan
          { float esN=smoothstep(.20,.42,diffuseColor.b)*(1.-smoothstep(40.,130.,vR)); if(esN>.01){ float so=0.,pe=0.,fi=0.;
            for(int o=0;o<2;o++){ float es=o==0?.60:1.70; vec2 bp=vP.xz*es+float(o)*7.3; float wn=.10+.05*float(o); bp+=(vec2(vn(vP.xz*2.1+3.),vn(vP.xz*2.1+31.))-.5)*wn; vec2 bi=floor(bp); float z0=-1e6,t=1.,l=0.;
              for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){ vec2 q=bi+vec2(i,j); vec2 c=q+.3+.4*h22(q); float R=.94+.20*h21(q+5.); vec2 e=bp-c; float d=length(e)/R; if(d<1.&&c.y>z0){ z0=c.y; t=d; l=-e.y/R; } }
              float an=fwidth(bp.x)+fwidth(bp.y),w=(o==0?1.:.6)*(1.-smoothstep(.30,1.1,an)); so+=w*smoothstep(.0,.92,l); fi+=w*smoothstep(1.-max(.13,an*1.3),1.,t)*smoothstep(.1,.7,l); pe+=w; }
            if(pe>.01){ float ap=esN*min(pe,1.); so/=pe; diffuseColor.rgb*=mix(vec3(1.),mix(vec3(.56,.55,.88),vec3(1.13,1.04,.96),so),ap); diffuseColor.rgb+=vec3(.12,.09,.05)*min(fi,1.)*ap; } } }
        #endif
        float bri=0.; vec3 capas=vec3(1.); float lineaI=0.; float haloI=0.; float tinteI=.3;
        #ifdef CURVAS
          float hh=vP.y*uPaso+(fbm3(vP.xz*.11)-.4)*1.5+(vn(vP.xz*1.9+vP.y*.7)-.5)*.16+(vn(vP.xz*7.+vP.y*3.)-.5)*.05*(1.-fz);
          hh+=uCorre*.075+uFluye*(.30+pr)*1.1*vn(vP.xz*.07+uTime*.035)+uFluye*pr*.55*sin(uTime*.31+vP.x*.07+vP.y*.5);
          float aw=fwidth(hh);
          #ifdef NUBE
            float llano=smoothstep(.72,.93,N.y),pl1=1.,pl2=1.;
          #else
            float llano=smoothstep(.93,.992,N.y),pl1=.78,pl2=.7; // en piso plano los bordes serían manchas: ahí casi se borran
          #endif
          float sp=min(uSepara*(.10+pr*.9)*.17,aw*(3.+uRes.y*.010))*(1.-.85*llano);
          capas=mix(vec3(hoja(hh-sp,aw),hoja(hh,aw),hoja(hh+sp,aw)),vec3(1.),llano*pl1);
          float ff=fract(hh); lineaI=(1.-smoothstep(0.,max(.05,aw*2.),ff))*(1.-smoothstep(.4,1.2,aw)); { float an=1./max(aw*20.,.02); haloI=(exp(-ff*an)+.6*exp(-(1.-ff)*an*1.8))*(1.-smoothstep(.12,.5,aw)); } lineaI*=uEyes>.001?step(ff,max(.012,aw*2.4))*.999+.001:1.; tinteI=h11(floor(hh)+3.);
          // cada hoja, un papel apenas distinto
          float tw=h11(floor(hh)+9.); diffuseColor.rgb*=mix(mix(vec3(1.06,1.,.92),vec3(.92,.98,1.08),tw),vec3(1.),llano*pl2);
        #else
          #ifdef VETA
            // la madera: vetas que rodean nudos. Cerca del borde de la vista, los nudos vienen de a dos y miran
            float an=atan(N.x,N.z); float hv=an*3.2+vn(vec2(an*2.,vP.y*.8))*3.+vP.y*.35+uFluye*(.3+pr)*sin(vP.y*1.3-uTime*.5)*.8;
            float cy=floor(vP.y*.62+vSeed*3.), fy=(fract(vP.y*.62+vSeed*3.)-.5)/.62; float a0=h11(cy+vSeed*57.)*6.283-3.1416; float da=mod(an-a0+3.1416,6.2832)-3.1416;
            float cara=clamp(uFluye*1.5-.25,0.,1.)*smoothstep(.30,.75,pr)*step(.35,h11(cy*3.+vSeed*91.)); float de=length(vec2(abs(da)-mix(.0,.46,cara),fy*2.1)*vec2(1.,1.+.5*cara));
            float ojo=smoothstep(.62,.18,de); hv=mix(hv,de*11.-uCorre*.25,ojo*(.55+.45*cara)); float pup=smoothstep(.17,.09,de)*cara+.5*smoothstep(.10,.05,de);
            float aw=fwidth(hv); float sp=uSepara*(.10+pr)*.3;
            capas=vec3(hoja(hv*.5-sp,aw*.5),hoja(hv*.5,aw*.5),hoja(hv*.5+sp,aw*.5)); lineaI=(1.-smoothstep(0.,max(.08,aw*2.),fract(hv*.5)))*(1.-smoothstep(.4,1.,aw)); haloI=exp(-fract(hv*.5)/max(aw*10.,.02))*(1.-smoothstep(.2,.8,aw)); tinteI=.55+.4*cara; diffuseColor.rgb*=1.-.75*pup; capas+=.5*cara*smoothstep(.05,.03,length(vec2(abs(da)-.40,fy*2.1+.05)));
          #elif defined(CUERPO)
            // el papel va pegado al cuerpo: se mueve con él, y en la piel casi no se nota
            float hv=qL.y*1.3+vn(pl*2.3)*1.6+vn(pl*9.)*.2+uCorre*.11+uFluye*(.3+pr)*.5*sin(uTime*.23+vP.y*.6); float aw=fwidth(hv); float sp=uSepara*(.10+pr)*.22;
            capas=mix(vec3(1.),vec3(hoja(hv-sp,aw),hoja(hv,aw),hoja(hv+sp,aw)),.5*pap); lineaI=(1.-smoothstep(0.,max(.06,aw*2.),fract(hv)))*.8*(1.-smoothstep(.4,1.,aw)); tinteI=.8;
          #else
            float hv=(vP.y*1.3+vn(pl*2.3)*.9+vn(pl*9.)*.12)*uPaso+uCorre*.11+uFluye*(.3+pr)*.6*sin(uTime*.23+vP.y*.4); float aw=fwidth(hv); float sp=min(uSepara*(.10+pr)*.22,aw*(3.+uRes.y*.010));
            capas=mix(vec3(1.),vec3(hoja(hv-sp,aw),hoja(hv,aw),hoja(hv+sp,aw)),.55); lineaI=(1.-smoothstep(0.,max(.06,aw*2.),fract(hv)))*.8*(1.-smoothstep(.4,1.,aw)); tinteI=h11(floor(hv)+1.);
          #endif
        #endif
        #ifdef PASTO
          capas=vec3(1.); lineaI=.0; diffuseColor.rgb*=vTin.rgb;
        #endif
        #ifdef LISO
          capas=vec3(1.);
        #endif
        diffuseColor.rgb*=capas;
        // fibra del papel
        float fib=(vn(pl*vec2(46.,7.))-.5)*.11+(vn(pl*vec2(6.,38.))-.5)*.07;
        #if defined(LISO) || defined(NUBE)
          fib*=.35;
        #endif
        diffuseColor.rgb*=1.+fib*(1.-smoothstep(4.,26.,vR));
        // pliegues en rombo
        vec4 rb=rombo(pl*.42+vec2(0.,uCorre*.02)); float pli=(smoothstep(.035,.0,rb.z)+.5*smoothstep(.02,.0,rb.w))*(1.-smoothstep(.03,.12,fwidth(pl.x)+fwidth(pl.y)));
        diffuseColor.rgb*=1.-.22*pli*clamp(uFluye*1.2-.25,0.,1.)*clamp(pr*1.3-.2,0.,1.)*(1.-fz);
        // mojado: oscurece y la tinta chorrea por las paredes
        float moj=uWet*(1.-uCueva*.5); float pared=1.-smoothstep(.45,.85,N.y);
        #ifdef PASTO
          moj*=.5;
        #endif
        float cho=mix(smoothstep(.55,.9,vn(vec2(dot(vP.xz,vec2(1.,.73))*2.6,vP.y*.22+uTime*.22))),.24,smoothstep(12.,42.,vR)); // de lejos sólo oscurece: las rayas finas harían una cuadrícula
        diffuseColor.rgb*=1.-moj*(.24+.30*cho*pared); 
        // deshacerse: rombos que se van
        if(uDeshace>.002){ float lv=exp2(floor(max(-1.,log2(vR/22.)))); vec4 rd=rombo(pl*.42/lv+lv*3.7); float hs=h21(rd.xy+17.); float cut=uDeshace*(.42+.72*min(pr,1.2))*smoothstep(3.,14.,vR)*1.06; float q=hs-cut; if(q<0.) discard; bri=smoothstep(.12,.0,q)*(smoothstep(.09,.0,rd.z)+.5*smoothstep(.035,.0,rd.w))*step(.001,cut)*smoothstep(4.,13.,vR); }
      `)
      .replace('#include <normal_fragment_begin>', o.kind === 'hoja' || o.kind === 'pasto' ? 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;' : '#include <normal_fragment_begin>')
      .replace('#include <opaque_fragment>', /* glsl */`
        vec3 baseC=diffuseColor.rgb;
        #if defined(HOJA) || defined(PASTO)
          outgoingLight+=baseC*uSunC*uSunI*(.10+.34*pow(max(dot(-V,uSunD),0.),4.));
        #endif
        #ifdef CUERPO
          { float ri=pow(1.-max(dot(N,V),0.),2.5); outgoingLight+=baseC*(uSunC*uSunI*(.5*clamp(dot(N,uSunD)*.6+.5,0.,1.))+skyBase(vec3(N.x,abs(N.y),N.z))*.3)*ri; }
        #endif
        outgoingLight*=vAO;
        for(int i=0;i<${LUCES};i++){ vec3 L=uLuz[i].xyz-vP; float d2=dot(L,L); float r=uLuz[i].w; float at=pow(clamp(1.-d2/(r*r),0.,1.),2.)/(1.+d2*.16);
          #if defined(HOJA) || defined(PASTO)
            float nl=.6;
          #else
            float nl=dot(N,L)/sqrt(d2+.01)*.5+.5; nl*=nl;
          #endif
          outgoingLight+=(baseC*1.35+.012)*uLuzC[i]*at*nl; }
        // charcos y brillo de papel mojado
        #ifndef PASTO
        { float fr=pow(1.-max(dot(N,V),0.),4.); float ch=smoothstep(.93,.99,N.y)*smoothstep(.56,.66,vn(vP.xz*.55+3.)); 
          #ifndef SUELO
            ch*=.15; // la piedra brilla, pero no hace charco
          #endif
          float s=uWet*vAO*(fr*.34+ch*(.26+.6*fr)); 
          if(s>.01){ vec3 rn=N; rn.xz+=(vn(vP.xz*5.+uTime*1.5)-.5)*.10*uGota; vec3 rd=reflect(-V,normalize(rn)); rd.y=abs(rd.y); outgoingLight=mix(outgoingLight,skyBase(rd)*mix(vec3(.62),baseC+.35,.5)+uSunC*uSunI*.5*pow(max(dot(rd,uSunD),0.),24.),clamp(s,0.,.75)); } }
        #endif
        #ifdef NUBE
          outgoingLight+=baseC*uGlow*smoothstep(.20,.42,baseC.b);
        #else
          outgoingLight+=baseC*uGlow;
        #endif
        outgoingLight+=vec3(1.,.45,.18)*bri*1.6;
        // sonidos que se ven: anillos que recorren las superficies
        float an2=0.; vec3 anC=vec3(0.);
        for(int i=0;i<${PULSOS};i++){ float a=uPulsoA[i]; if(a>.003){ float d=distance(vP,uPulso[i].xyz)-uPulso[i].w; float k=exp(-d*d*30.)+.5*exp(-pow(d+.6,2.)*42.)+.25*exp(-pow(d+1.15,2.)*54.); an2+=k*a; } }
        anC=mix(vec3(.35,.75,1.),vec3(1.,.72,.35),mix(clamp(tinteI,0.,1.),.82,smoothstep(.5,.85,N.y))); // en el piso, dorados: si cambiaran con cada hoja, una hoja ancha parecería agua
        outgoingLight+=anC*an2*(uFluye*.30);
        // niebla: el mismo papel, más lejos
        { float dd=vR*uFogD*(1.+uFogAlt*clamp((uCam.y-4.-vP.y)*.022,-.62,1.5)); float f=1.-exp(-pow(dd,1.25)); vec3 vd=-V; vec3 fc=uFogC; fc=mix(fc,uSunC*uSunI*.55+uFogC*.4,.42*pow(max(dot(vd,uSunD),0.),6.)*(1.-uStorm*.7)); 
          #ifdef LEJOS
            f=clamp(f*1.05,0.,1.);
          #endif
          outgoingLight=mix(outgoingLight,fc,f); }
        // ojos cerrados: queda el calor de cada luz, el canto de las hojas que sigue brillando y lo que suena
        if(uEyes>.001){ float at=exp(-vR*.030), late=.72+.28*sin(uTime*.6+vP.y*.8+vR*.12); vec3 in1=vec3(.004,.005,.016), cal=vec3(0.);
          float ond=0.; for(int i=0;i<${LUCES};i++){ vec3 L=uLuz[i].xyz-vP; float d2=dot(L,L), r=uLuz[i].w, at2=pow(clamp(1.-d2/(r*r),0.,1.),2.)/(1.+d2*.30), k=max(uLuzC[i].r,uLuzC[i].b)*at2; cal+=uLuzC[i]*at2; ond+=min(k,.9)*smoothstep(.8,1.9,sqrt(d2))*pow(.5+.5*cos(sqrt(d2)*5.2-uTime*1.25),14.); } float ca=clamp(max(cal.r,max(cal.g,cal.b))*1.4,0.,1.); // el calor llega en ondas, como una gota en el agua
          vec3 ti=mix(vec3(.10,.17,.55),vec3(.10,.42,.58),tinteI); ti=ca<.5?mix(ti,vec3(.62,.20,.46),ca*2.):mix(vec3(.62,.20,.46),vec3(1.,.42,.12),ca*2.-1.);
          #if defined(HOJA) || defined(PASTO)
            float pu=1.;
            #ifdef PASTO
              pu=smoothstep(.45,1.,vAO);
            #endif
            in1+=mix(ti,vec3(.10,.30,.52),.25)*(.05+.16*ca)*at*pu*late;
          #else
            in1+=ti*(lineaI*.55+haloI*.16)*at*late;
          #endif
          float bo=pow(1.-max(dot(N,V),0.),2.4);
          #ifdef CUERPO
            in1+=(baseC*1.1+vec3(.02,.016,.012))*(bo*1.5+.05)*(1.+ca*1.4);
          #else
            in1+=ti*bo*.05*at;
          #endif
          #ifdef CUERPO
            ond*=.15;
          #endif
          in1+=cal*(.016+.045*baseC)+ti*min(ond,1.4)*.30+(anC*1.5+ti*pli)*an2+vec3(1.,.45,.18)*bri; 
          in1+=baseC*uGlow*.8; outgoingLight=mix(outgoingLight,in1,uEyes); }
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
  };
  m.customProgramCacheKey = () => D + o.kind + (o.key ?? '');
  m.fog = false;
  return m;
}
