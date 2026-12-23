import * as THREE from 'three';

const V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
/** Último paso: revelar la imagen, resplandor suave, párpados y velo. No hay distorsiones acá: viven en el papel. */
export class Post {
  cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); scene = new THREE.Scene();
  main: THREE.WebGLRenderTarget; a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; samples = 4;
  bright: THREE.ShaderMaterial; blur: THREE.ShaderMaterial; out: THREE.ShaderMaterial;
  constructor(samples: number) {
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter } as const; this.samples = samples;
    this.main = new THREE.WebGLRenderTarget(4, 4, { ...o, samples }); this.a = new THREE.WebGLRenderTarget(4, 4, o); this.b = new THREE.WebGLRenderTarget(4, 4, o); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mk = (f: string, u: any) => new THREE.ShaderMaterial({ vertexShader: V, fragmentShader: f, uniforms: u, depthTest: false, depthWrite: false });
    this.bright = mk(`uniform sampler2D t; uniform vec2 px; varying vec2 vUv; void main(){ vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 o=vec2(float(i%2)-.5,float(i/2)-.5)*2.; vec3 s=min(texture2D(t,vUv+o*px).rgb,vec3(6.)); c+=s*smoothstep(.75,1.9,max(s.r,max(s.g,s.b))); } gl_FragColor=vec4(c*.25,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.blur = mk(`uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c=texture2D(t,vUv).rgb*.2; float w[4]; w[0]=.16; w[1]=.12; w[2]=.08; w[3]=.04; for(int i=0;i<4;i++){ vec2 o=d*(float(i)*1.7+1.); c+=(texture2D(t,vUv+o).rgb+texture2D(t,vUv-o).rgb)*w[i]; } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, d: { value: new THREE.Vector2() } });
    this.out = mk(`uniform sampler2D t,g; uniform float uLid,uVelo,uTime,uAsp,uBrillo,uCalma,uVin; uniform vec3 uVeloC; varying vec2 vUv;
      float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 c=texture2D(t,vUv).rgb+texture2D(g,vUv).rgb*.75; vec2 q=vUv*2.-1.; c*=uBrillo; c*=1.-uVin*dot(q,q)*.5;
        c=1.-exp(-c*1.55); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.10); c=pow(max(c,0.),vec3(1./2.2)); c=mix(c,smoothstep(0.,1.,c),.28);
        // párpados: dos bordes curvos que se encuentran
        if(uLid>.001){ float cu=.38*q.x*q.x; float l=mix(1.55,-.06,uLid); float up=smoothstep(l-.20,l+.02,q.y+cu),dn=smoothstep(l-.24,l+.02,-q.y+cu*1.15); float k=clamp(up+dn,0.,1.); vec3 piel=vec3(.055,.022,.03)*(1.+.5*vn(q*3.+uTime*.1)); c=mix(c,piel*(1.-uLid*.7),k); }
        // el velo entre escenas es una hoja rasgada que cubre
        if(uVelo>.001){ float n=vn(q*vec2(uAsp,1.)*2.3+3.)*.6+vn(q*vec2(uAsp,1.)*7.)*.25+vn(q*vec2(uAsp,1.)*24.)*.08; float e=uVelo*1.5-.22; float k=smoothstep(n-.006,n+.006,e); float s=smoothstep(n-.14,n,e)*(1.-k); c*=1.-.35*s; vec3 vc=uVeloC*(1.+.05*(vn(q*vec2(90.,20.))-.5)); vc*=1.-.14*smoothstep(.06,.0,abs(e-n)); c=mix(c,vc,k); }
        c+=(h(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.012; gl_FragColor=vec4(c,1.); }`,
      { t: { value: null }, g: { value: null }, uLid: { value: 0 }, uVelo: { value: 0 }, uVeloC: { value: new THREE.Color(0) }, uTime: { value: 0 }, uAsp: { value: 1 }, uBrillo: { value: 1 }, uCalma: { value: 0 }, uVin: { value: 0.35 } });
  }
  size(w: number, h: number) { w = Math.max(8, Math.floor(w)); h = Math.max(8, Math.floor(h)); if (this.main.width === w && this.main.height === h) return; this.main.setSize(w, h); this.a.setSize(w >> 2, h >> 2); this.b.setSize(w >> 2, h >> 2); }
  private pass(r: THREE.WebGLRenderer, m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); }
  finish(r: THREE.WebGLRenderer) {
    const { a, b } = this; this.bright.uniforms.t.value = this.main.texture; this.bright.uniforms.px.value.set(1 / this.main.width, 1 / this.main.height); this.pass(r, this.bright, a);
    for (let i = 0; i < 2; i++) { const s = 1 + i * 1.6; this.blur.uniforms.t.value = a.texture; this.blur.uniforms.d.value.set(s / a.width, 0); this.pass(r, this.blur, b); this.blur.uniforms.t.value = b.texture; this.blur.uniforms.d.value.set(0, s / a.height); this.pass(r, this.blur, a); }
    this.out.uniforms.t.value = this.main.texture; this.out.uniforms.g.value = a.texture; this.pass(r, this.out, null);
  }
}
