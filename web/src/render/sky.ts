import * as THREE from 'three';
import type { ThemeId } from '../track/tracks.ts';
import { propGlow, shared } from './materials.ts';

export interface Theme {
  id: ThemeId; sunDir: THREE.Vector3; sun: number; sunI: number; envI: number; fog: number; fogD: number; exposure: number;
  top: number; mid: number; hor: number; ground: number; cloud: number; cloudLit: number; cloudDark: number; night: boolean; sat: number; tint: [number, number, number];
}
const dir = (az: number, el: number) => { const a = az * Math.PI / 180, e = el * Math.PI / 180; return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); };
export const THEMES: Record<ThemeId, Theme> = {
  forest: { id: 'forest', sunDir: dir(-42, 40), sun: 0xffe6bd, sunI: 4.3, envI: 1.35, fog: 0xa9cdec, fogD: 0.00125, exposure: 1.22, top: 0x1c63c8, mid: 0x5ba6ee, hor: 0xcfe6f7, ground: 0x5c7a45, cloud: 0.52, cloudLit: 0xffffff, cloudDark: 0x9fb6d2, night: false, sat: 1.12, tint: [1.02, 1.0, 0.97] },
  snow: { id: 'snow', sunDir: dir(58, 22), sun: 0xffc48a, sunI: 3.9, envI: 1.15, fog: 0xd3c9dc, fogD: 0.0017, exposure: 0.92, top: 0x2f5fb4, mid: 0x86aee0, hor: 0xffd9b8, ground: 0xb9c8e0, cloud: 0.5, cloudLit: 0xffe6cf, cloudDark: 0x94a0c8, night: false, sat: 1.12, tint: [1.0, 0.99, 1.02] },
  city: { id: 'city', sunDir: dir(-150, 46), sun: 0xa9bcff, sunI: 1.9, envI: 1.35, fog: 0x1b1740, fogD: 0.0040, exposure: 1.18, top: 0x05061a, mid: 0x130f34, hor: 0x4a2360, ground: 0x0a0a16, cloud: 0.55, cloudLit: 0x4b3278, cloudDark: 0x0e0c22, night: true, sat: 1.15, tint: [1.0, 0.98, 1.04] },
};

const SKY = /* glsl */`
uniform vec3 uTop, uMid, uHor, uGround, uSun, uLit, uDark, uDir; uniform float uCloud, uNight, uTime, uEnv; varying vec3 vD;
float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float v=0., a=.5; mat2 m = mat2(1.6,1.2,-1.2,1.6); for(int i=0;i<6;i++){ v+=vn(p)*a; p=m*p+3.1; a*=.5; } return v; }
void main(){
  vec3 d = normalize(vD); float y = d.y; vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.22, y)); c = mix(c, uTop, smoothstep(0.12, 0.8, y));
  float s = max(dot(d, uDir), 0.0);
  if (uNight < .5) {
    c += uSun * (pow(s, 6.0) * 0.16 + pow(s, 48.0) * 0.35); c += uSun * smoothstep(0.9994, 0.99965, s) * (uEnv > .5 ? 6.0 : 14.0);
  } else {
    vec2 g = d.xz / (abs(y) + .35) * 70.; vec2 id = floor(g); float r = h2(id); vec2 q = fract(g) - .5 - (vec2(h2(id+3.), h2(id+7.)) - .5) * .6; c += vec3(.8,.9,1.) * smoothstep(.965, 1., r) * smoothstep(.12, .0, length(q)) * smoothstep(.05,.35,y) * (.6 + .4 * sin(uTime * 2. + r * 90.)) * 1.4;
    c += vec3(.75,.85,1.) * (smoothstep(.9988, .9991, s) * 1.6 + pow(s, 200.) * .25 + pow(s, 12.) * .05);
    c += vec3(.55,.16,.5) * exp(-max(y,0.) * 9.) * .55 + vec3(.1,.3,.55) * exp(-max(y,0.) * 16.) * (.5 + .5 * sin(atan(d.x, d.z) * 2. + 1.)) * .5;
  }
  if (y > 0.0) {
    vec2 uv = d.xz / (y + 0.13) * 1.05 + uTime * vec2(.004, .0022); float n = fb(uv * 1.15); float cov = 1. - uCloud; float m = smoothstep(cov - .02, cov + .2, n);
    float n2 = fb(uv * 1.15 + uDir.xz * .13); float lit = clamp(.55 + (n - n2) * 5. + (1. - m) * .35, 0., 1.); vec3 cc = mix(uDark, uLit, lit); cc += uSun * pow(s, 10.) * .5 * (1. - m * .6) * (1. - uNight);
    c = mix(c, cc, m * smoothstep(0.015, .16, y) * .94);
  } else c = mix(uHor, uGround, smoothstep(0., .25, -y));
  gl_FragColor = vec4(c, 1.0);
}`;
export class Sky {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; light: THREE.DirectionalLight; theme!: Theme; env: THREE.Texture | null = null; private rt: THREE.WebGLRenderTarget | null = null;
  constructor(scene: THREE.Scene, shadow = 4096) {
    const c = () => ({ value: new THREE.Color() });
    this.mat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: { uTop: c(), uMid: c(), uHor: c(), uGround: c(), uSun: c(), uLit: c(), uDark: c(), uDir: { value: new THREE.Vector3() }, uCloud: { value: 0.5 }, uNight: { value: 0 }, uTime: shared.uTime, uEnv: { value: 0 } },
      vertexShader: 'varying vec3 vD; void main(){ vD = (modelMatrix * vec4(position, 0.0)).xyz; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }', fragmentShader: SKY });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; scene.add(this.mesh);
    const l = this.light = new THREE.DirectionalLight(0xffffff, 3); l.castShadow = true; l.shadow.mapSize.set(shadow, shadow); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.035; l.shadow.radius = 2.2; l.shadow.intensity = 0.9; scene.add(l, l.target);
  }
  apply(scene: THREE.Scene, r: THREE.WebGLRenderer, id: ThemeId) {
    const t = this.theme = THEMES[id], u = this.mat.uniforms;
    u.uTop.value.set(t.top); u.uMid.value.set(t.mid); u.uHor.value.set(t.hor); u.uGround.value.set(t.ground); u.uSun.value.set(t.sun); u.uLit.value.set(t.cloudLit); u.uDark.value.set(t.cloudDark); u.uDir.value.copy(t.sunDir); u.uCloud.value = t.cloud; u.uNight.value = t.night ? 1 : 0;
    this.light.color.set(t.sun); this.light.intensity = t.sunI; shared.uSnow.value = id === 'snow' ? 1 : 0; shared.uWet.value = id === 'city' ? 1 : 0; shared.uNight.value = t.night ? 1 : 0; propGlow.value = t.night ? 0.9 : id === 'snow' ? 0.45 : 0.22;
    scene.fog = new THREE.FogExp2(t.fog, t.fogD);
    const pm = new THREE.PMREMGenerator(r), es = new THREE.Scene(), m = new THREE.Mesh(this.mesh.geometry, this.mat); u.uEnv.value = 1; m.frustumCulled = false; es.add(m);
    if (t.night) for (const [x, y, z, w, h, c, k] of [[14, 3, 0, 4, 1, 0xff2e88, 9], [-14, 2, 4, 5, 1.2, 0x18c8ff, 9], [0, 5, -15, 7, .8, 0xffb02e, 7], [4, 3, 15, 5, .8, 0x8a4dff, 9], [0, 14, 0, 5, 1.4, 0xbfd4ff, 5]] as number[][]) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, w * .4), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) })); b.position.set(x, y, z); es.add(b); }
    this.rt?.dispose(); this.rt = pm.fromScene(es, 0.01, 0.1, 60); u.uEnv.value = 0; scene.environment = this.rt.texture; scene.environmentIntensity = t.envI; pm.dispose();
  }
  /** keep a texel-snapped shadow box ahead of the focus point */
  follow(p: THREE.Vector3, fwd: THREE.Vector3, half = 62) {
    const l = this.light, c = l.shadow.camera; if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 420; c.updateProjectionMatrix(); }
    const d = this.theme.sunDir, r = new THREE.Vector3(0, 1, 0).cross(d).normalize(), u = d.clone().cross(r), q = p.clone().addScaledVector(fwd, half * 0.55), tx = half * 2 / l.shadow.mapSize.x;
    const a = Math.round(q.dot(r) / tx) * tx, b = Math.round(q.dot(u) / tx) * tx, e = q.dot(d); l.target.position.set(0, 0, 0).addScaledVector(r, a).addScaledVector(u, b).addScaledVector(d, e); l.position.copy(l.target.position).addScaledVector(d, 200); l.target.updateMatrixWorld();
  }
}
