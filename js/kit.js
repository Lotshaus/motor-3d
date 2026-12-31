// Společné nástroje: geometrie, materiály a 3D prohlížeč. Jednotka scény = 100 mm.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { THREE };

export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const TAU = Math.PI * 2;

/* ---------- textury ---------- */
function canvasTex(size, draw, repeat = 1, srgb = false) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const noise = (lo, hi, grain) => (g, s) => {
  for (let y = 0; y < s; y += grain) for (let x = 0; x < s; x += grain) {
    const v = lo + Math.random() * (hi - lo) | 0;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(x, y, grain, grain);
  }
};
const T = {
  cast: canvasTex(256, noise(95, 165, 2), 2),
  iron: canvasTex(256, noise(60, 190, 3), 1.6),
  crackle: canvasTex(512, (g, s) => {
    g.fillStyle = '#999'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#000'; g.lineWidth = 3;
    for (let i = 0; i < 900; i++) {
      let x = Math.random() * s, y = Math.random() * s;
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) g.lineTo(x += Math.random() * 24 - 12, y += Math.random() * 24 - 12);
      g.stroke();
    }
  }, 2),
  weave: canvasTex(128, (g, s) => {
    const n = 8, q = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const warp = (x + y) % 4 < 2, l = g.createLinearGradient(x * q, y * q, warp ? (x + 1) * q : x * q, warp ? y * q : (y + 1) * q);
      l.addColorStop(0, warp ? '#15161a' : '#25272d'); l.addColorStop(.5, warp ? '#3b3e46' : '#0f1013'); l.addColorStop(1, warp ? '#15161a' : '#25272d');
      g.fillStyle = l; g.fillRect(x * q, y * q, q, q);
    }
  }, 4, true),
  fibre: canvasTex(1024, (g, s) => {
    g.fillStyle = '#4a4b4c'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 9000; i++) {
      const x = Math.random() * s, y = Math.random() * s, a = Math.random() * TAU, l = 8 + Math.random() * 26, v = 45 + Math.random() * 85 | 0;
      g.strokeStyle = `rgba(${v},${v},${v + 3},.75)`; g.lineWidth = 1 + Math.random() * 3.5;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
  }, 1, true),
  rings: canvasTex(1024, (g, s) => {
    g.fillStyle = '#888'; g.fillRect(0, 0, s, s);
    for (let r = 2; r < s * .72; r += 1.5) {
      const v = 95 + Math.random() * 110 | 0;
      g.strokeStyle = `rgb(${v},${v},${v})`; g.lineWidth = 1.6;
      g.beginPath(); g.arc(s / 2, s / 2, r, 0, TAU); g.stroke();
    }
  })
};
for (const t of [T.fibre, T.rings]) { t.repeat.set(1 / 3.4, 1 / 3.4); t.offset.set(.5, .5); }

/* ---------- materiály ---------- */
const P = o => new THREE.MeshPhysicalMaterial(o);
const LIB = {
  alu: () => P({ color: 0xb4b7ba, metalness: .92, roughness: .46, bumpMap: T.cast, bumpScale: .5 }),
  polished: () => P({ color: 0xe6e8ea, metalness: 1, roughness: .1 }),
  steel: () => P({ color: 0xa9adb2, metalness: 1, roughness: .27 }),
  darksteel: () => P({ color: 0x4d5055, metalness: 1, roughness: .4 }),
  brass: () => P({ color: 0xdcb45c, metalness: 1, roughness: .24 }),
  bronze: () => P({ color: 0x8d6a42, metalness: 1, roughness: .4 }),
  chromate: () => P({ color: 0xd8bd6a, metalness: .95, roughness: .34, iridescence: .22, iridescenceIOR: 1.5, bumpMap: T.cast, bumpScale: .3 }),
  magnesium: () => P({ color: 0x75705f, metalness: .75, roughness: .6, bumpMap: T.cast, bumpScale: .8 }),
  iron: () => P({ color: 0x595b5e, metalness: .75, roughness: .66, bumpMap: T.iron, bumpScale: 1.1 }),
  black: () => P({ color: 0x17181a, metalness: .55, roughness: .4 }),
  crackle: () => P({ color: 0x18191b, metalness: .15, roughness: .55, bumpMap: T.crackle, bumpScale: 2.2 }),
  redCrackle: () => P({ color: 0xa80f12, metalness: .1, roughness: .45, bumpMap: T.crackle, bumpScale: 2.2 }),
  enamelBlue: () => P({ color: 0x17447c, metalness: 0, roughness: .3, clearcoat: 1, clearcoatRoughness: .15, bumpMap: T.iron, bumpScale: .5 }),
  enamelRed: () => P({ color: 0xc20f14, metalness: 0, roughness: .28, clearcoat: 1, clearcoatRoughness: .06 }),
  enamelYellow: () => P({ color: 0xf2b705, metalness: 0, roughness: .28, clearcoat: 1, clearcoatRoughness: .06 }),
  carbon: () => P({ map: T.weave, metalness: .25, roughness: .4, clearcoat: 1, clearcoatRoughness: .05 }),
  titanium: () => P({ color: 0x8b86a8, metalness: 1, roughness: .26, iridescence: 1, iridescenceIOR: 2, iridescenceThicknessRange: [260, 480] }),
  ceramicBlack: () => P({ color: 0x1e1f21, metalness: .1, roughness: .85 }),
  rubber: () => P({ color: 0x101112, metalness: 0, roughness: .8 }),
  plastic: () => P({ color: 0x141517, metalness: 0, roughness: .38 }),
  dark: () => P({ color: 0x070708, metalness: 0, roughness: 1 }),
  discIron: () => P({ color: 0xa3a5a8, metalness: 1, roughness: .5, roughnessMap: T.rings, bumpMap: T.rings, bumpScale: .12 }),
  discSteel: () => P({ color: 0xd2d5d9, metalness: 1, roughness: .36, roughnessMap: T.rings }),
  discCeramic: () => P({ map: T.fibre, metalness: .3, roughness: .42 }),
  discCarbon: () => P({ color: 0x9a9a9e, map: T.fibre, metalness: .1, roughness: .8 }),
  pad: () => P({ color: 0x3a3431, metalness: .2, roughness: .95, bumpMap: T.iron, bumpScale: 1 })
};
const cache = {};
/** Sdílený materiál (nemění se). */
export const M = n => cache[n] ||= LIB[n]();
/** Vlastní kopie – pro díly, kterým návštěvník mění povrch. */
export const slot = n => LIB[n]();
/** Přelakuje slot na jiný materiál beze změny geometrie. */
export function paint(mat, name) {
  const { opacity, transparent, depthWrite } = mat;
  mat.copy(LIB[name]());
  Object.assign(mat, { opacity, transparent, depthWrite });
  mat.needsUpdate = true;
}

/* ---------- geometrie ---------- */
export function add(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.rotation.set(rx, ry, rz);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
export const group = (parent, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group(); g.position.set(x, y, z); parent?.add(g); return g;
};
/** Válec; osa 'x' | 'y' | 'z'. */
export function cyl(r, h, axis = 'y', r2 = r, seg = 40) {
  const g = new THREE.CylinderGeometry(r2, r, h, seg);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g;
}
export function rrect(w, h, r, cx = 0, cy = 0) {
  r = Math.min(r, w / 2 - .001, h / 2 - .001);
  const s = new THREE.Shape(), x = cx - w / 2, y = cy - h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}
export function holes(shape, list) {
  for (const [x, y, r] of list) { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); shape.holes.push(p); }
  return shape;
}
/** Vytažení tvaru; výsledná tloušťka včetně sražení je přesně d, začíná v 0. axis: směr vytažení. */
export function extrude(shape, d, bevel = .025, axis = 'z', seg = 24) {
  const b = Math.min(bevel, d / 3);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d - 2 * b, bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: seg });
  g.translate(0, 0, b);
  if (axis === 'y') g.rotateX(-Math.PI / 2);          // tvar (x,y) → (x,-z)
  if (axis === 'x') g.rotateY(Math.PI / 2);           // tvar (x,y) → (-z,y)
  return g;
}
/** Zaoblený kvádr se středem v počátku. */
export function box(w, h, d, r = .05, bevel = .025) {
  return extrude(rrect(w, h, r), d, bevel).translate(0, 0, -d / 2);
}
export function lathe(pts, axis = 'y', seg = 56) {
  const g = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return g;
}
export function tube(pts, r, seg = 48, rad = 18) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)), false, 'catmullrom', .5), seg, r, rad, false);
}
export function bolt(parent, x, y, z, axis = 'y', r = .055, mat = M('steel')) {
  const h = r * 1.1;
  add(parent, cyl(r, h, axis, r, 6), mat, x, y, z);
  add(parent, cyl(r * 1.45, h * .35, axis, r * 1.45, 20), mat, x - (axis === 'x' ? h / 2 : 0), y - (axis === 'y' ? h / 2 : 0), z - (axis === 'z' ? h / 2 : 0));
}
export function label(parent, text, w, h, color, x, y, z, rx = 0, ry = 0) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round(1024 * h / w);
  const g = c.getContext('2d');
  g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `italic 800 ${c.height * .82}px "Saira", "Arial Narrow", sans-serif`;
  g.fillText(text, 512, c.height * .54, 980);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = add(parent, new THREE.PlaneGeometry(w, h), P({ map: t, transparent: true, metalness: .3, roughness: .4, polygonOffset: true, polygonOffsetFactor: -2 }), x, y, z, rx, ry);
  m.castShadow = false;
  return m;
}

/** Označí skupinu jako pohyblivou, bake() ji pak nechá na pokoji. */
export const live = o => { o.userData.live = true; return o; };
/** Konvexní obal kružnic [x, y, r] jako tvar – řemeny, ramena, konzoly. */
export function hull(circles) {
  const pts = [];
  for (const [x, y, r] of circles) for (let i = 0; i < 48; i++) pts.push([x + Math.cos(i / 48 * TAU) * r, y + Math.sin(i / 48 * TAU) * r]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => {
    const h = [];
    for (const q of list) {
      while (h.length > 1 && (h.at(-1)[0] - h.at(-2)[0]) * (q[1] - h.at(-2)[1]) - (h.at(-1)[1] - h.at(-2)[1]) * (q[0] - h.at(-2)[0]) <= 0) h.pop();
      h.push(q);
    }
    h.pop(); return h;
  };
  return new THREE.Shape([...half(pts), ...half([...pts].reverse())].map(q => new THREE.Vector2(...q)));
}

/* ---------- osvětlení odrazy ---------- */
function studio(tint) {
  const s = new THREE.Scene();
  // kopule s přechodem: tmavá zem, světlý obzor – leštěný kov pak má kontrast
  const dome = new THREE.SphereGeometry(14, 48, 32), pos = dome.attributes.position, col = [], base = new THREE.Color(tint), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = pos.getY(i) / 14, k = h < -.04 ? .22 + (h + 1) * .2 : 1.9 - Math.min(1, h * 1.6) * 1.55;
    c.copy(base).multiplyScalar(k); col.push(c.r, c.g, c.b);
  }
  dome.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  s.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const lamp = (w, h, x, y, z, p) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(p, p, p), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  lamp(9, 5, 0, 5.8, 1, 7); lamp(2, 8, -9, 1, 4, 9); lamp(2, 8, 9, 1, 2, 6); lamp(7, 1.2, 0, 1.5, 9.5, 5); lamp(6, 2, 2, 2, -9.5, 5);
  return s;
}

/* ---------- prohlížeč ---------- */
export class Viewer {
  constructor(el, { cam, target = [0, 0, 0], tint = 0x2a2523, floor = -2, shadow = .4, exposure = 1, spin = .5, fit = 5 }) {
    this.el = el; this.fit = fit;
    const r = this.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.pr = Math.min(devicePixelRatio, 2); r.setPixelRatio(this.pr);
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = exposure;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = true; this.age = 0; this.slow = 0; this.n = 0;
    el.prepend(r.domElement);
    this.scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(studio(tint), .02).texture; pm.dispose();
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-3, 9, 5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 24 });
    sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; sun.shadow.radius = 6;
    this.scene.add(sun);
    const g = add(this.scene, new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: shadow }), 0, floor, 0, -Math.PI / 2);
    g.castShadow = false;
    this.camera = new THREE.PerspectiveCamera(28, 1, .1, 80);
    this.home = new THREE.Vector3(...cam); this.target = new THREE.Vector3(...target);
    const c = this.c = new OrbitControls(this.camera, r.domElement);
    c.enableDamping = true; c.enablePan = false; c.enableZoom = false;
    c.maxPolarAngle = Math.PI * .54; c.minPolarAngle = .15;
    c.autoRotate = !reduced && spin > 0; c.autoRotateSpeed = spin;
    c.addEventListener('start', () => { c.autoRotate = false; this.goal = null; });
    r.domElement.style.touchAction = 'pan-y';          // svislý tah stránku posouvá, vodorovný otáčí
    this.zoom = 1; this.ticks = []; this.clock = new THREE.Clock(); this.t = 0;
    this.size(); this.view(cam, true);
    this.ro = new ResizeObserver(() => { this.size(); this.place(); }); this.ro.observe(el);
    this.io = new IntersectionObserver(e => { this.on = e[0].isIntersecting; }, { rootMargin: '80px' }); this.io.observe(el);
    const loop = () => {
      requestAnimationFrame(loop);
      const raw = this.clock.getDelta();
      if (this.on && !document.hidden) { this.adapt(raw); this.frame(Math.min(raw, .05)); }
    };
    requestAnimationFrame(loop);
  }
  /** Když snímky nestíhají, sníží rozlišení místo plynulosti. */
  adapt(raw) {
    if (raw > .25) return;                             // návrat na kartu nebo do záběru
    this.slow += raw; if (++this.n < 40) return;
    const avg = this.slow / this.n; this.slow = this.n = 0;
    if (avg > 1 / 42 && this.pr > .8) { this.pr = Math.max(.8, this.pr * .82); this.r.setPixelRatio(this.pr); this.size(); }
  }
  size() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1;
    this.r.setSize(w, h, false);
    // na širokém okně leží nadpis přes plátno: model se vejde do volné plochy pod ním
    const head = this.el.parentElement?.querySelector('.head'), wide = matchMedia('(min-width:960px)').matches;
    this.top = wide && head ? head.offsetTop + head.offsetHeight : 0; this.bot = 58;
    this.free = Math.max(.4, (h - this.top - this.bot) / h);
    this.camera.aspect = w / h;
    this.camera.setViewOffset(w, h, 0, -(this.top - this.bot) / 2, w, h);
  }
  /** Vzdálenost, při které se model o šířce/výšce fit vejde do záběru. */
  get dist() {
    const v = Math.tan(this.camera.fov * Math.PI / 360) * 2;
    return this.fit / v * Math.max(.98 / this.free, 1.02 / this.camera.aspect) / this.zoom;
  }
  place() {
    this.camera.position.sub(this.c.target).setLength(this.dist).add(this.c.target);
  }
  view(dir, now) {
    const d = new THREE.Vector3(...dir).normalize();
    if (now || reduced) { this.c.target.copy(this.target); this.camera.position.copy(d).multiplyScalar(this.dist).add(this.target); this.c.update(); }
    else { this.goal = d; this.c.autoRotate = false; }
  }
  setZoom(k) { this.zoom = Math.min(3, Math.max(.6, this.zoom * k)); this.place(); }
  turn(a) { this.c.autoRotate = false; this.goal = null; this.camera.position.sub(this.c.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), a).add(this.c.target); }
  frame(dt) {
    this.t += dt;
    if (this.goal) {
      const p = this.camera.position.clone().sub(this.c.target).normalize();
      if (p.distanceTo(this.goal) < .01) this.goal = null;
      else this.camera.position.copy(p.lerp(this.goal, 1 - Math.exp(-dt * 5)).setLength(this.dist).add(this.c.target));
    }
    for (const f of this.ticks) f(dt, this.t);
    this.c.update(dt);
    if ((this.age += dt) > .1) { this.age = 0; this.r.shadowMap.needsUpdate = true; }   // stíny stačí 10× za sekundu
    this.r.render(this.scene, this.camera);
  }
}
/** Uvolní geometrie odebraného modelu. */
export function drop(o) { o.parent?.remove(o); o.traverse(m => m.geometry?.dispose()); }

/** Sloučí nehybné díly skupiny podle materiálu (méně vykreslovacích volání).
 *  Pohyblivé podskupiny a sítě označte předem userData.live = true; uvnitř nich zavolejte bake zvlášť. */
export function bake(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [];
  (function walk(o) {
    for (const k of o.children) {
      if (k.userData.live) continue;
      if (k.isMesh && !k.isInstancedMesh && !k.children.length && !Array.isArray(k.material)) {
        const key = k.material.uuid + k.castShadow + k.visible;
        if (!by.has(key)) by.set(key, []);
        by.get(key).push(k);
      } else walk(k);
    }
  })(root);
  for (const list of by.values()) {
    if (list.length < 2) continue;
    const geos = list.map(m => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
      g.morphAttributes = {}; g.clearGroups();
      return g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
    });
    const one = mergeGeometries(geos); geos.forEach(g => g.dispose());
    if (!one) continue;
    const m = new THREE.Mesh(one, list[0].material);
    m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.visible = list[0].visible;
    gone.push(...list); root.add(m);
  }
  for (const m of new Set(gone)) { m.removeFromParent(); }
  return root;
}
