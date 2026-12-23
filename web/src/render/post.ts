import * as THREE from 'three';
const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const mk = (fs: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
const v = (x: any = null) => ({ value: x });

/** HDR pipeline: MSAA scene -> SSAO -> bloom pyramid -> sun shafts -> speed blur / grade / tonemap */
export class Post {
  r: THREE.WebGLRenderer; w = 2; h = 2; scale = 1; ao = true; shafts = true; samples = 4;
  scene!: THREE.WebGLRenderTarget; aoA!: THREE.WebGLRenderTarget; aoB!: THREE.WebGLRenderTarget; mips: THREE.WebGLRenderTarget[] = []; ups: THREE.WebGLRenderTarget[] = []; ray!: THREE.WebGLRenderTarget; ray2!: THREE.WebGLRenderTarget;
  private q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private s = new THREE.Scene();
  mAO: THREE.ShaderMaterial; mBlur: THREE.ShaderMaterial; mPre: THREE.ShaderMaterial; mDown: THREE.ShaderMaterial; mUp: THREE.ShaderMaterial; mRay: THREE.ShaderMaterial; mMask: THREE.ShaderMaterial; mOut: THREE.ShaderMaterial;
  constructor(r: THREE.WebGLRenderer) {
    this.r = r; this.q.frustumCulled = false; this.s.add(this.q);
    const depth = `uniform sampler2D tD; uniform float uN, uF; float lin(vec2 u){ float z = texture2D(tD, u).x; return uN * uF / (uF - z * (uF - uN)); }`;
    this.mAO = mk(`${depth} uniform vec2 uP, uPx; varying vec2 vUv; vec3 vp(vec2 u){ float z = lin(u); return vec3((u * 2. - 1.) * uP * z, -z); }
      void main(){ vec3 p = vp(vUv); if (-p.z > 160.) { gl_FragColor = vec4(1.); return; }
        vec3 a = vp(vUv + vec2(uPx.x, 0.)) - p, b = p - vp(vUv - vec2(uPx.x, 0.)), c = vp(vUv + vec2(0., uPx.y)) - p, d = p - vp(vUv - vec2(0., uPx.y));
        vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));
        float R = mix(.55, 1.6, clamp(-p.z / 60., 0., 1.)); float ph = 6.2831 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); float o = 0.;
        for (int i = 0; i < 11; i++) { float f = (float(i) + .6) / 11.; float an = ph + f * 6.2831 * 2.618; vec2 off = vec2(cos(an), sin(an)) * f * R / (-p.z) / uP * .5; vec3 q = vp(vUv + off) - p; float l = length(q) + 1e-4; o += max(dot(q / l, n) - .12 , 0.) * smoothstep(R * 1.7, R * .2, l); }
        gl_FragColor = vec4(vec3(clamp(1. - o * 2.5 / 11., 0., 1.)), 1.); }`, { tD: v(), uN: v(0.1), uF: v(100), uP: v(new THREE.Vector2()), uPx: v(new THREE.Vector2()) });
    this.mBlur = mk(`${depth} uniform sampler2D tA; uniform vec2 uDir; varying vec2 vUv; void main(){ float z = lin(vUv); float s = 0., w = 0.; for (int i = -3; i <= 3; i++) { vec2 u = vUv + uDir * float(i) * 1.4; float g = exp(-float(i * i) / 6.) * exp(-abs(lin(u) - z) * 3. / (1. + z * .06)); s += texture2D(tA, u).r * g; w += g; } gl_FragColor = vec4(vec3(s / w), 1.); }`, { tA: v(), tD: v(), uN: v(0.1), uF: v(100), uDir: v(new THREE.Vector2()) });
    const down = `vec3 dn(sampler2D t, vec2 u, vec2 p){ vec3 a = texture2D(t, u).rgb * .125; a += (texture2D(t, u + p*vec2(-1,-1)).rgb + texture2D(t, u + p*vec2(1,-1)).rgb + texture2D(t, u + p*vec2(-1,1)).rgb + texture2D(t, u + p*vec2(1,1)).rgb) * .125; a += (texture2D(t, u + p*vec2(-2,-2)).rgb + texture2D(t, u + p*vec2(2,-2)).rgb + texture2D(t, u + p*vec2(-2,2)).rgb + texture2D(t, u + p*vec2(2,2)).rgb) * .03125; a += (texture2D(t, u + p*vec2(0,-2)).rgb + texture2D(t, u + p*vec2(0,2)).rgb + texture2D(t, u + p*vec2(-2,0)).rgb + texture2D(t, u + p*vec2(2,0)).rgb) * .0625; return a; }`;
    this.mPre = mk(`uniform sampler2D tA; uniform vec2 uPx; uniform float uT; varying vec2 vUv; ${down} void main(){ vec3 c = dn(tA, vUv, uPx); if (!(c.r + c.g + c.b < 1e5)) c = vec3(0.); c = min(c, vec3(24.)); float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uT, uT * 2.2, l), 1.); }`, { tA: v(), uPx: v(new THREE.Vector2()), uT: v(1.1) });
    this.mDown = mk(`uniform sampler2D tA; uniform vec2 uPx; varying vec2 vUv; ${down} void main(){ gl_FragColor = vec4(dn(tA, vUv, uPx), 1.); }`, { tA: v(), uPx: v(new THREE.Vector2()) });
    this.mUp = mk(`uniform sampler2D tA, tB; uniform vec2 uPx; varying vec2 vUv; void main(){ vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tA, vUv + uPx * vec2(x, y)).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); gl_FragColor = vec4(texture2D(tB, vUv).rgb + s / 16. * .85, 1.); }`, { tA: v(), tB: v(), uPx: v(new THREE.Vector2()) });
    this.mMask = mk(`uniform sampler2D tA, tD; uniform vec2 uSun; varying vec2 vUv; void main(){ float sky = step(.99999, texture2D(tD, vUv).x); vec3 c = min(texture2D(tA, vUv).rgb, vec3(3.)); float d = length((vUv - uSun) * vec2(1.7, 1.)); gl_FragColor = vec4(c * sky * smoothstep(.75, .0, d), 1.); }`, { tA: v(), tD: v(), uSun: v(new THREE.Vector2()) });
    this.mRay = mk(`uniform sampler2D tA; uniform vec2 uSun; uniform float uL; varying vec2 vUv; void main(){ vec2 d = (uSun - vUv) * uL / 14.; vec3 s = vec3(0.); vec2 u = vUv; float w = 1., t = 0.; for (int i = 0; i < 14; i++) { s += texture2D(tA, u).rgb * w; t += w; w *= .94; u += d; } gl_FragColor = vec4(s / t, 1.); }`, { tA: v(), uSun: v(new THREE.Vector2()), uL: v(0.7) });
    this.mOut = mk(`${depth} uniform sampler2D tA, tB, tO, tR; uniform float uExp, uSat, uBlur, uChroma, uVig, uRay, uTime, uBloom, uAO, uLines, uFade, uHurt; uniform vec3 uTint; uniform vec2 uC; varying vec2 vUv;
      float h1(float n){ return fract(sin(n) * 43758.5453); }
      vec3 grab(vec2 u){ vec3 c = texture2D(tA, u).rgb; if (uAO > .5) { float z = lin(u); c *= mix(1., texture2D(tO, u).r, smoothstep(150., 40., z)); } return c; }
      vec3 neutral(vec3 c){ float x = min(c.r, min(c.g, c.b)); float o = x < .08 ? x - 6.25 * x * x : .04; c -= o; float p = max(c.r, max(c.g, c.b)); const float S = .76; if (p < S) return c; float d = 1. - S; float np = 1. - d * d / (p + d - S); c *= np / p; float g = 1. - 1. / (.15 * (p - np) + 1.); return mix(c, vec3(np), g); }
      void main(){
        vec2 u = vUv, d = u - uC; float r = length(d * vec2(1.5, 1.)); vec3 c;
        if (uBlur > .003) { float m = smoothstep(.16, .85, r) * uBlur; float j = fract(52.9829 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))); c = vec3(0.); for (int i = 0; i < 14; i++) { float t = (float(i) + j) / 14.; c += min(grab(u - d * t * m * .13), vec3(4.)); } c /= 14.; }
        else c = grab(u);
        if (uChroma > .002) { float k = uChroma * r * r * .0045; c.r = mix(c.r, grab(u - d * k).r, .8); c.b = mix(c.b, grab(u + d * k).b, .8); }
        c += texture2D(tB, u).rgb * uBloom; c += texture2D(tR, u).rgb * uRay;
        if (uLines > .01) { float a = atan(d.y, d.x) * 28.; float id = floor(a); float t = floor(uTime * 24.); float n = h1(id + t * 7.13); float w = abs(fract(a) - .5); float len = mix(.62, .4, h1(id * 3.1 + t)); float ln = step(.72, n) * smoothstep(.5 * n, .0, w) * smoothstep(len, len + .4, r); c += vec3(.75, .9, 1.) * ln * uLines * .42; }
        c = neutral(max(c * uExp * uTint, 0.)); float l = dot(c, vec3(.2126, .7152, .0722)); c = max(mix(vec3(l), c, uSat), 0.);
        c = mix(c, c * c * (3. - 2. * c), .22); c *= 1. - uVig * smoothstep(.45, 1.25, r); c = mix(c, vec3(.9, .1, .1), uHurt * smoothstep(.4, 1.2, r) * .34);
        c = mix(pow(c, vec3(1. / 2.2)), 1.055 * pow(max(c, 0.), vec3(1. / 2.4)) - .055, .9); c += (h1(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) - .5) / 255.; gl_FragColor = vec4(c * (1. - uFade), 1.);
      }`, { tA: v(), tB: v(), tO: v(), tR: v(), tD: v(), uN: v(0.1), uF: v(100), uExp: v(1), uSat: v(1.1), uBlur: v(0), uChroma: v(0), uVig: v(0.28), uRay: v(0), uTime: v(0), uBloom: v(0.09), uAO: v(1), uLines: v(0), uFade: v(0), uHurt: v(0), uTint: v(new THREE.Vector3(1, 1, 1)), uC: v(new THREE.Vector2(0.5, 0.5)) });
    this.mOut.toneMapped = false;
  }
  get u() { return this.mOut.uniforms; }
  resize(w: number, h: number) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h)); if (w === this.w && h === this.h && this.scene) return; this.w = w; this.h = h;
    for (const t of [this.scene, this.aoA, this.aoB, this.ray, this.ray2, ...this.mips, ...this.ups]) t?.dispose();
    const HF = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }, dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.scene = new THREE.WebGLRenderTarget(w, h, { ...HF, depthBuffer: true, depthTexture: dt, samples: this.samples });
    const hw = w >> 1, hh = h >> 1; this.aoA = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false }); this.aoB = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false });
    this.mips = []; this.ups = []; let a = hw, b = hh; for (let i = 0; i < 6 && b > 8; i++) { this.mips.push(new THREE.WebGLRenderTarget(a, b, HF)); this.ups.push(new THREE.WebGLRenderTarget(a, b, HF)); a >>= 1; b >>= 1; }
    this.ray = new THREE.WebGLRenderTarget(w >> 2, h >> 2, HF); this.ray2 = new THREE.WebGLRenderTarget(w >> 2, h >> 2, HF);
  }
  private pass(m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget | null) { this.q.material = m; this.r.setRenderTarget(t); this.r.render(this.s, this.cam); }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, sunDir: THREE.Vector3 | null) {
    const r = this.r, D = this.scene.depthTexture; r.setRenderTarget(this.scene); r.clear(); r.render(scene, cam);
    for (const m of [this.mAO, this.mBlur, this.mOut]) { m.uniforms.tD.value = D; m.uniforms.uN.value = cam.near; m.uniforms.uF.value = cam.far; }
    if (this.ao) {
      const t = Math.tan(cam.fov * Math.PI / 360); this.mAO.uniforms.uP.value.set(t * cam.aspect, t); this.mAO.uniforms.uPx.value.set(1 / this.w, 1 / this.h); this.pass(this.mAO, this.aoA);
      this.mBlur.uniforms.tA.value = this.aoA.texture; this.mBlur.uniforms.uDir.value.set(2 / this.w, 0); this.pass(this.mBlur, this.aoB); this.mBlur.uniforms.tA.value = this.aoB.texture; this.mBlur.uniforms.uDir.value.set(0, 2 / this.h); this.pass(this.mBlur, this.aoA);
    }
    this.mPre.uniforms.tA.value = this.scene.texture; this.mPre.uniforms.uPx.value.set(1 / this.w, 1 / this.h); this.pass(this.mPre, this.mips[0]);
    for (let i = 1; i < this.mips.length; i++) { const s = this.mips[i - 1]; this.mDown.uniforms.tA.value = s.texture; this.mDown.uniforms.uPx.value.set(1 / s.width, 1 / s.height); this.pass(this.mDown, this.mips[i]); }
    let up = this.mips[this.mips.length - 1]; for (let i = this.mips.length - 2; i >= 0; i--) { this.mUp.uniforms.tA.value = up.texture; this.mUp.uniforms.tB.value = this.mips[i].texture; this.mUp.uniforms.uPx.value.set(1 / up.width, 1 / up.height); this.pass(this.mUp, this.ups[i]); up = this.ups[i]; }
    let ray = 0; if (sunDir && this.shafts) {
      const f = new THREE.Vector3(); cam.getWorldDirection(f); const k = f.dot(sunDir); if (k > 0.15) {
        const p = cam.position.clone().addScaledVector(sunDir, 500).project(cam), s = new THREE.Vector2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5); ray = Math.min(1, (k - 0.15) * 2) * 0.42 * Math.max(0, 1 - Math.max(0, Math.max(Math.abs(p.x), Math.abs(p.y)) - 1) * 1.4);
        if (ray > 0.01) { this.mMask.uniforms.tA.value = this.scene.texture; this.mMask.uniforms.tD.value = D; this.mMask.uniforms.uSun.value.copy(s); this.pass(this.mMask, this.ray); for (const L of [0.5, 0.16]) { this.mRay.uniforms.tA.value = this.ray.texture; this.mRay.uniforms.uSun.value.copy(s); this.mRay.uniforms.uL.value = L; this.pass(this.mRay, this.ray2); [this.ray, this.ray2] = [this.ray2, this.ray]; } }
      }
    }
    const u = this.u; u.tA.value = this.scene.texture; u.tB.value = up.texture; u.tO.value = this.aoA.texture; u.tR.value = this.ray.texture; u.uRay.value = ray; u.uAO.value = this.ao ? 1 : 0; this.pass(this.mOut, null);
  }
}
