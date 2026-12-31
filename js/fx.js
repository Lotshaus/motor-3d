// Plameny z výfuku, jiskry na svíčkách a zvuk motoru (vše vzniká v kódu).
import { THREE } from './kit.js';

const N = 220;
export class Flames {
  constructor(viewer) {
    this.v = viewer; this.i = 0; this.alive = 0;
    this.p = Array.from({ length: N }, () => ({ t: 1, life: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 0, blue: 0 }));
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    g.setAttribute('look', new THREE.BufferAttribute(new Float32Array(N * 3), 3));      // velikost, stáří, modrá
    this.mat = new THREE.ShaderMaterial({
      uniforms: { k: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 look; varying vec3 l; uniform float k;
        void main(){ l = look; vec4 m = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * m; gl_PointSize = look.x * k / -m.z; }`,
      fragmentShader: `varying vec3 l;
        void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = pow(max(0., 1. - d), 1.7) * (1. - l.y);
          vec3 hot = mix(vec3(1., .93, .62), vec3(1., .36, .04), smoothstep(0., .65, l.y + d * .35));
          gl_FragColor = vec4(mix(hot, vec3(.45, .7, 1.), l.z), a); }`
    });
    const m = new THREE.Points(g, this.mat); m.frustumCulled = false; m.renderOrder = 9; m.visible = false; this.m = m;
    viewer.scene.add(m);
    this.light = new THREE.PointLight(0xff8a30, 0, 7, 1.6); viewer.scene.add(this.light);
  }
  put(x, y, z, vx, vy, vz, s, life, blue) {
    const q = this.p[this.i = (this.i + 1) % N];
    q.t = 0; q.life = life; q.x = x; q.y = y; q.z = z; q.vx = vx; q.vy = vy; q.vz = vz; q.s = s; q.blue = blue;
  }
  /** Výšleh z místa p ve směru d. */
  fire(p, d, power = 1) {
    for (let i = 0; i < 34; i++) {
      const v = (1.5 + Math.random() * 7) * power, w = .55 * power, r = () => (Math.random() - .5) * w;
      this.put(p[0], p[1], p[2], d[0] * v + r(), d[1] * v + r() + .2, d[2] * v + r(), (.22 + Math.random() * .3) * power, .1 + Math.random() * .2, i < 7 ? .85 : 0);
    }
    this.light.position.set(p[0] + d[0] * .6, p[1] + d[1] * .6, p[2] + d[2] * .6); this.light.intensity = 26 * power;
  }
  spark(p) { this.put(p[0], p[1], p[2], 0, 0, 0, .55, .16, 1); this.put(p[0], p[1], p[2], 0, 0, 0, .22, .16, .4); }
  tick(dt) {
    this.light.intensity *= Math.exp(-dt * 16);
    const P = this.geo.attributes.position, L = this.geo.attributes.look; let n = 0;
    for (let i = 0; i < N; i++) {
      const q = this.p[i];
      if (q.t < 1) {
        q.t = Math.min(1, q.t + dt / q.life); n++;
        const drag = Math.exp(-dt * 5); q.vx *= drag; q.vy *= drag; q.vz *= drag;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      }
      P.setXYZ(i, q.x, q.y, q.z); L.setXYZ(i, q.t < 1 ? q.s * (1 + q.t * 1.4) : 0, q.t, q.blue);
    }
    if (this.m.visible = n > 0 || this.alive > 0) { P.needsUpdate = L.needsUpdate = true; }
    this.alive = n;
    this.mat.uniforms.k.value = this.v.r.domElement.height / (2 * Math.tan(this.v.camera.fov * Math.PI / 360));
  }
}

/** Zvuk: rozběhne se až po klepnutí, jak prohlížeče vyžadují. */
export class Sound {
  constructor() { this.on = false; this.seen = true; }
  init() {
    if (this.c) { this.c.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.c = new A(); this.out = c.createGain(); this.out.gain.value = .55; this.out.connect(c.destination);
    const real = new Float32Array(40), imag = new Float32Array(40);
    for (let i = 1; i < 40; i++) imag[i] = (i % 4 === 0 ? 1 : i % 2 === 0 ? .35 : .16) / Math.pow(i, .62) * (i % 3 ? 1 : -1);
    const o = this.o = c.createOscillator(); o.setPeriodicWave(c.createPeriodicWave(real, imag)); o.frequency.value = 20;
    const sh = c.createWaveShaper(); sh.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh((i / 128 - 1) * 3));
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 500;
    this.g = c.createGain(); this.g.gain.value = 0;
    o.connect(sh).connect(this.lp).connect(this.g).connect(this.out); o.start();
    const b = this.noise = c.createBuffer(1, c.sampleRate * .5, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  engine(rpm, load) {
    if (!this.c) return; const t = this.c.currentTime;
    this.o.frequency.setTargetAtTime(rpm / 120, t, .06);
    this.lp.frequency.setTargetAtTime(260 + rpm * .22 + load * 700, t, .08);
    this.g.gain.setTargetAtTime(this.on && this.seen && rpm > 0 ? .1 + load * .08 : 0, t, .08);
  }
  pop(power = 1) {
    if (!this.c || !this.on) return;
    const c = this.c, t = c.currentTime, n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    n.buffer = this.noise; n.playbackRate.value = .7 + Math.random() * .6;
    f.type = 'lowpass'; f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(220, t + .2);
    g.gain.setValueAtTime(.9 * power, t); g.gain.exponentialRampToValueAtTime(.001, t + .26);
    n.connect(f).connect(g).connect(this.out); n.start(t); n.stop(t + .3);
    const o = c.createOscillator(), h = c.createGain();
    o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + .18);
    h.gain.setValueAtTime(.8 * power, t); h.gain.exponentialRampToValueAtTime(.001, t + .22);
    o.connect(h).connect(this.out); o.start(t); o.stop(t + .24);
  }
}

/** Zjednodušené chování předstihu. Vrací odchylku od ideálu, výkon a popis. */
export function timing(rpm, adv) {
  const best = Math.min(34, 10 + Math.max(0, rpm - 800) / 2700 * 24), off = adv - best;
  const power = Math.max(40, Math.round(100 - off * off * .055));
  const text = off < -11 ? 'Pozdní zážeh: méně výkonu, žhavé svody, střílí do výfuku' : off < -5 ? 'Trochu pozdě' : off <= 5 ? 'Správně seřízeno' : off <= 9 ? 'Trochu brzy' : 'Příliš brzy: motor klepe, hrozí poškození pístů';
  return { best: Math.round(best), off, power, text, late: Math.min(1, Math.max(0, (-off - 5) / 20)) };
}
