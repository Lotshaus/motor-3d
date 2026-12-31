// Výfuk a dvě zapalování (rozdělovač s kladívkem / bezrozdělovačové s ECU).
// Osa kliky = X, sání +z, výfuk -z, čelo -x, setrvačník +x. Jednotka = 100 mm.
import { THREE, M, slot, add, group, cyl, rrect, holes, extrude, lathe, tube, bolt, label, hull, live, bake, TAU } from './kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CX = [-1.35, -.45, .45, 1.35], V = (x, y, z) => new THREE.Vector3(x, y, z);
// malé kvádry: kratší oblouky rohů stačí
const box = (w, h, d, r = .05, bevel = .025) => extrude(rrect(w, h, r), d, bevel, 'z', 4).translate(0, 0, -d / 2);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), ease = t => t * t * (3 - 2 * t);

/* ====================================================================== výfuk */
const PORT_Y = 2.5, PORT_Z = -.76, FACE = -.885, TR = .185;
const TILT = .42, D = V(Math.sin(TILT), -Math.cos(TILT), 0), U = V(Math.cos(TILT), Math.sin(TILT), 0), W = V(0, 0, 1);
const C = V(.1, .72, -1.38), LOBE = .195;               // střed vstupu do sběrače 4-1

// šrouby příruby [x, y]: šikmo, aby matice při povolování minuly svody
const SA = .5, studs = i => [-1, 1].map(s => [s * .315 * Math.cos(SA), s * .315 * Math.sin(SA) * (i < 2 ? 1 : -1)]);
/** Osa svodu: rovně z hlavy, plynulý oblouk, rovně do sběrače. h0 = jak daleko se vykloní. */
function runner(i, h0, h1) {
  const outer = i === 0 || i === 3, side = i < 2 ? -1 : 1;
  const end = C.clone().addScaledVector(U, side * LOBE).addScaledVector(W, outer ? LOBE : -LOBE);
  const a = V(CX[i], PORT_Y, PORT_Z - .03), b = V(CX[i], PORT_Y, FACE - .05), p = new THREE.CurvePath();
  p.add(new THREE.LineCurve3(a, b));
  p.add(new THREE.CubicBezierCurve3(b, b.clone().add(V(0, 0, -h0)), end.clone().addScaledVector(D, -h1), end));
  p.add(new THREE.LineCurve3(end, end.clone().addScaledVector(D, .1)));
  return p;
}
/** Vnitřní svody mají kratší cestu – vyklonění se dopočítá, aby délky seděly. */
function runners() {
  const out = [runner(0, .5, .95), , , runner(3, .5, .75)], goal = (out[0].getLength() + out[3].getLength()) / 2;
  for (const i of [1, 2]) {
    let lo = .7, hi = 1.25;
    for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; runner(i, m, .8).getLength() < goal ? lo = m : hi = m; }
    out[i] = runner(i, lo, .8);
  }
  return out;
}
/** Obrátí plochu dovnitř (vnitřek trubky). */
function inside(g) {
  const a = g.index.array, n = g.attributes.normal.array;
  for (let i = 0; i < a.length; i += 3) { const t = a[i]; a[i] = a[i + 1]; a[i + 1] = t; }
  for (let i = 0; i < n.length; i++) n[i] = -n[i];
  return g;
}
/** Sběrač: čtyřlístek kolem svodů přechází v kruh. */
function collector(len, rOut) {
  const n = 72, m = 22, pos = [], uv = [], idx = [], rho = TR + .022, dd = LOBE * Math.SQRT2, p = V();
  for (let j = 0; j <= m; j++) {
    const s = j / m * len, k = ease(clamp((s - .14) / (len - .2)));
    for (let i = 0; i <= n; i++) {
      const a = i / n * TAU, f = ((a % (Math.PI / 2)) - Math.PI / 4), q = dd * Math.sin(f);
      const r = (dd * Math.cos(f) + Math.sqrt(rho * rho - q * q)) * (1 - k) + rOut * k;
      p.copy(C).addScaledVector(D, s).addScaledVector(U, r * Math.cos(a)).addScaledVector(W, r * Math.sin(a));
      pos.push(p.x, p.y, p.z); uv.push(i / n * 2, s);
      if (i < n && j < m) { const o = j * (n + 1) + i, u = o + n + 1; idx.push(o, o + 1, u, o + 1, u + 1, u); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal;
  for (let j = 0; j <= m; j++) {                         // hladký šev
    const a = j * (n + 1), b = a + n; p.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize();
    N.setXYZ(a, p.x, p.y, p.z); N.setXYZ(b, p.x, p.y, p.z);
  }
  // čelo mezi svody
  const cp = [C.x, C.y, C.z, ...pos.slice(0, (n + 1) * 3)], ci = [];
  for (let i = 1; i <= n; i++) ci.push(0, i + 1, i);
  const cap = new THREE.BufferGeometry();
  cap.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3)); cap.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(cp.length / 3 * 2), 2));
  cap.setIndex(ci); cap.computeVertexNormals();
  return [g, cap];
}
const coil = (from, to, r, wire, turns) => {
  const d = to.clone().sub(from), L = d.length(), pts = []; d.normalize();
  const a = V(0, 0, 1).cross(d).normalize(), b = d.clone().cross(a), n = turns * 8;
  for (let i = 0; i <= n; i++) { const t = i / n * turns * TAU; pts.push(from.clone().addScaledVector(d, i / n * L).addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r).toArray()); }
  return tube(pts, wire, n, 5);
};

export function createExhaust() {
  const g = new THREE.Group(), mat = slot('steel'), Y = -.95, Z = -1.5;
  const header = live(group(g)), outlet = { p: [3.3, Y, Z], d: [1, 0, 0] }, ports = CX.map(x => [x, PORT_Y, PORT_Z]);
  const shape = i => { const t = studs(i); return holes(hull([[0, 0, .25], ...t.map(q => [...q, .1])]), [[0, 0, .168], ...t.map(q => [...q, .042])]); };
  const paths = runners(), hot = [];
  const weld = (p, dir, r, w = .016) => {
    const m = add(header, new THREE.TorusGeometry(r, w, 6, 28), M('darksteel'), p.x, p.y, p.z);
    m.quaternion.setFromUnitVectors(W, dir); return m;
  };
  const glow = (geo, f) => {                             // barva vrcholu = teplota (1 u hlavy, 0 dole)
    const q = geo.index ? geo.toNonIndexed() : geo, P = q.attributes.position, c = new Float32Array(P.count * 4), U2 = q.attributes.uv;
    for (let i = 0; i < P.count; i++) { const h = f(U2.getX(i)); c.set([.3 + h * .7, .006 + h * h * .2, .003 + h ** 4 * .015, Math.min(1, h * 1.5) * .8], i * 4); }
    q.setAttribute('color', new THREE.BufferAttribute(c, 4)); q.deleteAttribute('uv'); hot.push(q);
  };
  paths.forEach((p, i) => {
    const x = CX[i], flange = shape(i);
    add(g, extrude(flange, .024, .004), M('bronze'), x, PORT_Y, PORT_Z - .024);           // těsnění zůstává na hlavě
    const fl = extrude(flange, .1, .018); add(header, fl, mat, x, PORT_Y, FACE);
    const t = new THREE.TubeGeometry(p, 60, TR, 20); add(header, t, mat);
    add(header, inside(new THREE.TubeGeometry(p, 26, .167, 16)), M('ceramicBlack'));
    weld(V(x, PORT_Y, FACE - .004), W, TR + .006);
    for (const [a, b] of studs(i)) add(g, cyl(.036, .34, 'z', .036, 14), M('steel'), x + a, PORT_Y + b, -.87);
    glow(t.clone(), u => clamp(1 - u / .78) ** 1.5);
    glow(fl.clone().translate(x, PORT_Y, FACE), () => .5);
  });
  // sběrač, pružiny nasouvacích spojů
  const LEN = .68, [body, cap] = collector(LEN, .222);
  add(header, body, mat); add(header, cap, mat);
  for (const a of [0, 1, 2, 3]) {
    const dir = V().addScaledVector(U, [1, 0, -1, 0][a]).addScaledVector(W, [0, 1, 0, -1][a]), at = (s, r) => C.clone().addScaledVector(D, s).addScaledVector(dir, r);
    const p = at(-.2, .33), q = at(.16, .33);
    add(header, coil(p, q, .03, .009, 9), M('steel'));
    for (const [e, s, r] of [[p, -.2, .16], [q, .16, .25]]) add(header, tube([at(s, r).toArray(), at(s, (r + .33) / 2).toArray(), e.toArray()], .012, 6, 6), M('steel'));
  }
  for (const s of [-1, 1]) for (const w of [-1, 1]) weld(C.clone().addScaledVector(D, -.2).addScaledVector(U, s * LOBE).addScaledVector(W, w * LOBE), D, TR + .002, .012);
  // spodní trubka podél motoru
  const e0 = C.clone().addScaledVector(D, LEN - .02), low = new THREE.CurvePath();
  low.add(new THREE.CubicBezierCurve3(e0, e0.clone().addScaledVector(D, .6), V(.72, Y, Z), V(1.3, Y, Z)));
  low.add(new THREE.LineCurve3(V(1.3, Y, Z), V(1.78, Y, Z)));
  add(header, new THREE.TubeGeometry(low, 60, .19, 28), mat);
  weld(C.clone().addScaledVector(D, LEN), D, .208, .02);
  // návarek lambda sondy se zátkou
  const lb = C.clone().addScaledVector(D, LEN - .1), n = V(0, 0, -1);
  add(header, cyl(.075, .1, 'z', .075, 24), mat, lb.x, lb.y, lb.z - .24); add(header, cyl(.062, .07, 'z', .062, 6), M('brass'), lb.x, lb.y, lb.z - .32);
  // spojka před tlumičem
  add(header, cyl(.215, .16, 'x'), M('darksteel'), 1.45, Y, Z);
  for (const x of [1.41, 1.49]) { add(header, new THREE.TorusGeometry(.216, .013, 8, 40), M('steel'), x, Y, Z, 0, Math.PI / 2); }
  add(header, box(.13, .07, .1, .02, .01), M('steel'), 1.45, Y, Z - .24); 
  // tlumič
  const S0 = 1.72, S1 = 2.86;
  add(header, lathe([[.19, S0 - .03], [.2, S0], [.27, S0 + .07], [.312, S0 + .1], [.318, S0 + .115], [.312, S0 + .13], [.302, S0 + .135], [.302, S1 - .135], [.312, S1 - .13], [.318, S1 - .115], [.312, S1 - .1], [.27, S1 - .07], [.2, S1], [.19, S1 + .03]], 'x', 64), mat, 0, Y, Z);
  for (const x of [S0 + .26, S1 - .26]) add(header, lathe([[.302, -.03], [.31, -.026], [.31, .026], [.302, .03]], 'x', 64), M('polished'), x, Y, Z);
  // leštěná rozšířená koncovka, dutá
  const T = 3.3, tip = [[.2, S1 - .01], [.205, S1 + .02], [.205, S1 + .12]];
  for (let i = 1; i <= 8; i++) tip.push([.205 + .06 * (i / 8) ** 1.8, S1 + .12 + (T - .02 - S1 - .12) * i / 8]);
  tip.push([.268, T - .008], [.262, T], [.25, T]);
  for (let i = 8; i >= 0; i--) tip.push([.17 + .072 * (i / 8) ** 1.8, S1 + .1 + (T - .02 - S1 - .1) * i / 8]);
  add(header, lathe(tip, 'x', 64), M('polished'), 0, Y, Z);
  add(header, inside(cyl(.17, .5, 'x', .17, 40)), M('ceramicBlack'), S1 - .14, Y, Z);
  add(header, cyl(.17, .01, 'x'), M('dark'), S1 - .36, Y, Z);
  weld(V(S1, Y, Z), V(1, 0, 0), .206, .014); weld(V(S0, Y, Z), V(1, 0, 0), .204, .014);

  // žhnutí: samostatná vrstva, takže přelakování ho nezruší
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const q of hot) for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'color'].includes(k)) q.deleteAttribute(k);
  const heat = live(new THREE.Mesh(mergeGeometries(hot), glowMat)); heat.visible = false; heat.renderOrder = 2; header.add(heat);
  hot.forEach(q => q.dispose());

  // matice – jedna instancovaná síť
  const nutGeo = mergeGeometries([extrude(holes(new THREE.Shape(Array.from({ length: 6 }, (_, i) => new THREE.Vector2(Math.cos(i / 6 * TAU) * .078, Math.sin(i / 6 * TAU) * .078))), [[0, 0, .037]]), .075, .008, 'z', 10).translate(0, 0, -.095), extrude(holes(rrect(.19, .19, .094), [[0, 0, .037]]), .02, .004, 'z', 12).translate(0, 0, -.02)]);
  const nuts = new THREE.InstancedMesh(nutGeo, M('brass'), 8); nuts.castShadow = nuts.receiveShadow = true; nuts.frustumCulled = false; live(nuts); g.add(nuts);
  const m4 = new THREE.Matrix4(), at = CX.flatMap((x, i) => studs(i).map(([a, b]) => [x + a, PORT_Y + b]));
  /** 0–.45 matice jedna po druhé, .45–1 celé svody ze šroubů. */
  function setUnscrew(u) {
    u = clamp(u);
    const a = clamp(u / .45), slide = -1.3 * ease(clamp((u - .45) / .55));
    for (let i = 0; i < 8; i++) {
      const t = ease(clamp((a - i * .095) / .335)), z = -1.58 * t;
      m4.makeRotationZ(i * .6 + t * TAU * 7); m4.setPosition(at[i][0], at[i][1], FACE + z);
      nuts.setMatrixAt(i, m4);
    }
    nuts.instanceMatrix.needsUpdate = true;
    header.position.z = slide; outlet.p[2] = Z + slide;
  }
  function setHeat(k) {
    k = clamp(k); heat.visible = k > .01;
    glowMat.opacity = Math.min(1, k * 1.5); glowMat.color.setRGB(.4 + .6 * k, k * k, k * k);          // tmavě rudá → oranžová
  }
  bake(header); bake(g); setUnscrew(0); setHeat(0);
  return { g, mat, setUnscrew, outlet, ports, setHeat, paths, nutAt: at };
}

/* ====================================================================== kabely */
/** Svazek kabelů v jedné síti; přepočítává se na místě bez alokací.
 *  Bod: [x, y, z, hlava, víčko, stranou, natočení] – váhy posunů při rozkladu a předstihu. */
class Loom {
  constructor(parent, mat, wires, per = 9, rad = 8) {
    this.w = wires; this.per = per; this.rad = rad;
    let nv = 0; const idx = [], uv = [];
    for (const w of wires) {
      w.at = nv; const rings = (w.p.length - 1) * per + 1;
      for (let j = 0; j < rings; j++) for (let i = 0; i <= rad; i++) {
        uv.push(i / rad, j / per);
        if (i < rad && j < rings - 1) { const a = nv + j * (rad + 1) + i, b = a + rad + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
      }
      nv += rings * (rad + 1);
    }
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(nv * 3); this.nor = new Float32Array(nv * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const n = Math.max(...wires.map(w => w.p.length));
    this.q = new Float32Array(n * 3); this.m = new Float32Array(n * 3); this.t = new Float32Array(n);
    const mesh = live(add(parent, g, mat)); mesh.frustumCulled = false;
  }
  /** hy: zdvih hlavy, cx: odsun víčka, az: odsun příslušenství, rot: natočení rozdělovače. */
  update(hy, cx, az, rot) {
    const { q, m, t, pos, nor, per, rad } = this, cs = Math.cos(rot), sn = Math.sin(rot);
    for (const w of this.w) {
      const P = w.p, n = P.length;
      for (let i = 0; i < n; i++) {
        const p = P[i], k = p[6] || 0, y = p[1] - DY, z = p[2] - DZ;
        q[i * 3] = p[0] + cx * (p[4] || 0);
        q[i * 3 + 1] = p[1] + (y * cs - z * sn - y) * k + hy * (p[3] || 0);
        q[i * 3 + 2] = p[2] + (y * sn + z * cs - z) * k + az * (p[5] || 0);
        t[i] = i ? t[i - 1] + Math.sqrt(Math.hypot(q[i * 3] - q[i * 3 - 3], q[i * 3 + 1] - q[i * 3 - 2], q[i * 3 + 2] - q[i * 3 - 1])) : 0;
      }
      for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) {
        const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
        if (a === i || b === i) { m[i * 3 + c] = (q[b * 3 + c] - q[a * 3 + c]) / (t[b] - t[a]); continue; }
        const h0 = t[i] - t[a], h1 = t[b] - t[i], d0 = (q[i * 3 + c] - q[a * 3 + c]) / h0, d1 = (q[b * 3 + c] - q[i * 3 + c]) / h1;
        m[i * 3 + c] = (d0 * h1 + d1 * h0) / (h0 + h1);
      }
      let v = w.at * 3, nx = .31, ny = .22, nz = .92;
      const total = (n - 1) * per;
      for (let j = 0; j <= total; j++) {
        const i = Math.min(n - 2, j / per | 0), s = j / per - i, h = t[i + 1] - t[i], s2 = s * s, s3 = s2 * s, a = i * 3, b = a + 3;
        const h00 = 2 * s3 - 3 * s2 + 1, h10 = (s3 - 2 * s2 + s) * h, h01 = 3 * s2 - 2 * s3, h11 = (s3 - s2) * h;
        const g00 = (6 * s2 - 6 * s) / h, g10 = 3 * s2 - 4 * s + 1, g11 = 3 * s2 - 2 * s;
        const x = h00 * q[a] + h10 * m[a] + h01 * q[b] + h11 * m[b], y = h00 * q[a + 1] + h10 * m[a + 1] + h01 * q[b + 1] + h11 * m[b + 1], z = h00 * q[a + 2] + h10 * m[a + 2] + h01 * q[b + 2] + h11 * m[b + 2];
        let tx = g00 * (q[a] - q[b]) + g10 * m[a] + g11 * m[b], ty = g00 * (q[a + 1] - q[b + 1]) + g10 * m[a + 1] + g11 * m[b + 1], tz = g00 * (q[a + 2] - q[b + 2]) + g10 * m[a + 2] + g11 * m[b + 2];
        let l = 1 / (Math.hypot(tx, ty, tz) || 1); tx *= l; ty *= l; tz *= l;
        const d = nx * tx + ny * ty + nz * tz; nx -= d * tx; ny -= d * ty; nz -= d * tz;      // přenos normály podél křivky
        l = 1 / (Math.hypot(nx, ny, nz) || 1); nx *= l; ny *= l; nz *= l;
        const bx = ty * nz - tz * ny, by = tz * nx - tx * nz, bz = tx * ny - ty * nx;
        for (let k = 0; k <= rad; k++, v += 3) {
          const c = Math.cos(k / rad * TAU), o = Math.sin(k / rad * TAU), ax = nx * c + bx * o, ay = ny * c + by * o, aw = nz * c + bz * o;
          nor[v] = ax; nor[v + 1] = ay; nor[v + 2] = aw; pos[v] = x + ax * w.r; pos[v + 1] = y + ay * w.r; pos[v + 2] = z + aw * w.r;
        }
      }
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.normal.needsUpdate = true;
  }
}

/* ====================================================================== zapalování */
const DY = 3.05, DZ = .446, SEAT = 3.08;                  // osa rozdělovače, dosedací plocha svíček
const CAP_OUT = .6, AUX_OUT = .45, WHEEL_OUT = 1.2;

function plugBase(p, x) {
  add(p, cyl(.092, .02, 'y', .092, 24), M('steel'), x, SEAT + .005, 0);
  add(p, cyl(.088, .09, 'y', .088, 6), M('steel'), x, SEAT + .055, 0);
  add(p, cyl(.06, .05, 'y', .05, 20), M('polished'), x, SEAT + .12, 0);
}
/** Lanka na čele a ozubení 36-1. */
function toothed(n, ro, ri) {
  const s = new THREE.Shape(), pt = (r, a) => [r * Math.cos(a), r * Math.sin(a)], st = TAU / n;
  s.moveTo(...pt(ri, 0));
  for (let i = 0; i < n - 1; i++) for (const [r, f] of [[ri, .02], [ro, .1], [ro, .3], [ro, .5], [ri, .58], [ri, .8]]) s.lineTo(...pt(r, (i + f) * st));
  for (const f of [.02, .3, .6]) s.lineTo(...pt(ri, (n - 1 + f) * st));
  s.closePath(); return s;
}

function points(g) {
  const root = group(g), head = live(group(root)), dist = live(group(head, 0, DY, DZ)), cap = live(group(dist)), rotor = live(group(head, 0, DY, DZ)), aux = live(group(root));
  const alu = M('alu'), steel = M('steel'), blk = M('plastic'), rub = M('rubber'), brass = M('brass');
  const LY = 3.545, lane = [-.093, -.031, .031, .093];
  // svíčky s pryžovými koncovkami
  for (const x of CX) {
    plugBase(head, x);
    add(head, tube([[x, SEAT + .1, 0], [x, 3.26, 0], [x + .02, 3.34, 0], [x + .085, 3.415, 0], [x + .16, 3.46, 0]], .056, 24, 16), rub);
    add(head, lathe([[.05, 0], [.078, .004], [.082, .03], [.07, .05], [.072, .08], [.058, .11]], 'y', 24), rub, x, SEAT + .1, 0);
  }
  // hřebínky držící kabely
  for (const x of [-.06, .84, 1.64]) {
    add(head, box(.05, .4, .05, .015, .008), blk, x, SEAT + .2, 0);
    add(head, box(.05, .035, .26, .012, .008), blk, x, LY - .045, 0);
    for (const z of [-.124, -.062, 0, .062, .124]) add(head, box(.05, .07, .011, .004, .003), blk, x, LY - .005, z);
    add(head, cyl(.05, .02, 'y', .05, 20), blk, x, SEAT + .008, 0);
  }
  // pevná příruba, třmen a stupnice
  add(head, extrude(hull([[0, 0, .2], [-.25, -.12, .06], [.25, .12, .06]]), .05, .012, 'x'), alu, 1.945, DY, DZ);
  for (const s of [-1, 1]) bolt(head, 2.02, DY + s * .12, DZ - s * .25, 'x', .036);
  const sector = new THREE.Shape(); sector.absarc(0, 0, .35, Math.PI / 2 - .4, Math.PI / 2 + .4, false); sector.absarc(0, 0, .13, Math.PI / 2 + .4, Math.PI / 2 - .4, true);
  add(head, extrude(sector, .02, .004, 'x'), steel, 1.995, DY, DZ);
  const cv = document.createElement('canvas'); cv.width = cv.height = 2048;
  const c = cv.getContext('2d'); c.fillStyle = '#e9e9e6'; c.fillRect(0, 0, 2048, 2048); c.translate(1024, 1024); c.fillStyle = '#111'; c.font = '700 84px "Saira", Arial, sans-serif'; c.textAlign = 'center';
  const px = 1024 / .345;
  for (let d = 0; d <= 45; d += 5) {
    c.save(); c.rotate((d / 2 - 11.25) * Math.PI / 180);
    const big = d % 15 === 0; c.fillRect(big ? -6 : -4, -.27 * px, big ? 12 : 8, (big ? .045 : .03) * px);
    if (big) c.fillText(d, 0, -.285 * px); c.restore();
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const face = add(head, new THREE.RingGeometry(.22, .345, 40, 1, Math.PI / 2 - .38, .76), new THREE.MeshPhysicalMaterial({ map: tex, metalness: .1, roughness: .5 }), 2.0165, DY, DZ, 0, Math.PI / 2); face.castShadow = false;
  // těleso
  add(dist, lathe([[0, 1.99], [.115, 1.99], [.115, 2.06], [.13, 2.075], [.13, 2.1], [.18, 2.14], [.2, 2.16], [.2, 2.31], [.21, 2.315], [.21, 2.34], [.19, 2.34], [.19, 2.3], [0, 2.3]], 'x'), alu);
  add(dist, lathe([[.115, 2.02], [.15, 2.022], [.15, 2.058], [.115, 2.06]], 'x'), M('darksteel'));
  add(dist, box(.036, .09, .05, .012, .008), M('darksteel'), 2.04, -.17, 0); bolt(dist, 2.04, -.185, .035, 'z', .022);
  const a0 = 11.25 * Math.PI / 180, ptr = group(dist, 2.035, 0, 0); ptr.rotation.x = a0;      // ručička
  add(ptr, box(.012, .14, .03, .004, .003), M('enamelRed'), 0, .18, 0); add(ptr, extrude(new THREE.Shape([[-.015, 0], [.015, 0], [0, .05]].map(p => new THREE.Vector2(...p))), .012, .002, 'x'), M('enamelRed'), -.006, .248, 0);
  // deska, kladívko a kondenzátor pod víčkem
  add(dist, cyl(.185, .012, 'x'), M('chromate'), 2.31, 0, 0);
  add(dist, box(.03, .035, .15, .008, .005), steel, 2.33, .085, .05); add(dist, box(.03, .035, .04, .008, .005), brass, 2.33, .082, -.045); add(dist, cyl(.02, .05, 'x', .02, 14), brass, 2.335, .09, .12);
  add(dist, cyl(.032, .1, 'z', .032, 18), steel, 2.345, -.125, .02);
  // spony víčka
  for (const s of [-1, 1]) {
    add(dist, tube([[2.2, 0, s * .205], [2.28, 0, s * .228], [2.38, 0, s * .232], [2.425, 0, s * .222], [2.44, 0, s * .2]], .011, 18, 6), steel);
    add(dist, box(.05, .07, .02, .008, .005), steel, 2.21, 0, s * .203);
    add(dist, box(.14, .055, .01, .01, .003), steel, 2.35, 0, s * .234);
  }
  // podtlaková komora – dolů k výfukové straně, mimo karburátory
  const vac = group(dist, 2.225, 0, 0); vac.rotation.x = Math.PI + .5;
  add(vac, box(.05, .22, .09, .015, .01), steel, 0, .25, 0);
  add(vac, lathe([[0, .3], [.1, .3], [.135, .325], [.145, .34], [.145, .355], [.135, .365], [.09, .42], [.035, .435], [.03, .44], [.026, .52], [0, .52]], 'y', 40), M('chromate'));
  add(vac, cyl(.034, .06, 'y', .034, 14), rub, 0, .52, 0);
  add(dist, box(.06, .05, .06, .012, .008), blk, 2.24, -.06, .2);                          // svorka primáru
  // víčko se čtyřmi vývody
  add(cap, lathe([[.19, 2.345], [.212, 2.345], [.212, 2.38], [.2, 2.395], [.198, 2.46], [.185, 2.485], [.1, 2.5], [0, 2.5]], 'x'), blk);
  add(cap, inside(lathe([[.186, 2.345], [.186, 2.45], [0, 2.46]], 'x')), M('dark'));
  add(cap, box(.05, .05, .05, .01), blk, 2.4, .2, 0);
  const TOWER = .122, TA = [1, 3, 5, 7].map(k => k * Math.PI / 4), tw = TA.map(a => [Math.cos(a) * TOWER, Math.sin(a) * TOWER]);
  for (const [y, z] of [[0, 0], ...tw]) {
    add(cap, cyl(.05, .11, 'x', .044, 20), blk, 2.53, y, z);
    add(cap, lathe([[.047, 2.55], [.056, 2.555], [.056, 2.6], [.05, 2.61], [.05, 2.64], [.034, 2.7], [.025, 2.702]], 'x', 20), rub, 0, y, z);
    if (y) add(cap, box(.05, .03, .022, .005, .003), brass, 2.425, y * 1.32, z * 1.32);
  }
  // palec rozdělovače
  add(rotor, cyl(.035, .1, 'x', .035, 16), steel, 2.33, 0, 0);
  add(rotor, extrude(rrect(.1, .1, .03), .035, .008, 'x'), M('darksteel'), 2.317, 0, 0);
  add(rotor, cyl(.06, .055, 'x', .052, 24), M('enamelRed'), 2.383, 0, 0); add(rotor, box(.03, .13, .07, .02, .008), M('enamelRed'), 2.395, .07, 0);
  add(rotor, box(.01, .15, .03, .004, .002), brass, 2.414, .08, 0); 
  // cívka na boku bloku
  const cx = .42, cy = 1.55, cz = .93;
  add(aux, lathe([[0, -.42], [.15, -.42], [.17, -.4], [.17, .27], [.178, .28], [.178, .3], [.165, .305]], 'x'), M('enamelBlue'), cx, cy, cz);
  add(aux, lathe([[.168, .295], [.165, .32], [.12, .34], [.062, .36], [.058, .45], [.05, .47], [0, .47]], 'x'), blk, cx, cy, cz);
  add(aux, lathe([[.052, .43], [.062, .435], [.062, .5], [.05, .54], [.034, .6], [.025, .602]], 'x', 20), rub, cx, cy, cz);
  for (const s of [-1, 1]) { add(aux, cyl(.022, .1, 'x', .022, 12), brass, cx + .37, cy + s * .115, cz); add(aux, cyl(.036, .025, 'x', .036, 6), brass, cx + .375, cy + s * .115, cz); }
  label(aux, '12 V', .34, .15, '#ffffff', cx - .06, cy, cz + .1725);
  add(aux, box(.62, .5, .06, .06, .015), steel, cx - .05, cy, .69);
  for (const s of [-1, 1]) {
    add(aux, lathe([[.17, -.045], [.183, -.045], [.183, .045], [.17, .045]], 'x'), steel, cx - .06 + s * .22, cy, cz);
    add(aux, box(.09, .1, .13, .02, .01), steel, cx - .06 + s * .22, cy, .745);
    for (const t of [-1, 1]) bolt(aux, cx - .05 + s * .25, cy + t * .19, .735, 'z', .034);
  }
  for (const s of [-1, 1]) for (const t of [-1, 1]) add(aux, cyl(.035, .1, 'z', .035, 14), steel, cx - .05 + s * .25, cy + t * .19, .65);
  // odrušovací kondenzátor na držáku a jeho vodič
  add(aux, cyl(.055, .22, 'x', .055, 24), steel, cx - .02, cy - .32, .8); add(aux, box(.1, .16, .03, .02, .008), steel, cx - .02, cy - .26, .735);
  add(aux, tube([[cx + .38, cy - .115, cz], [cx + .46, cy - .17, cz], [cx + .4, cy - .29, cz - .06], [cx + .24, cy - .33, .81], [cx + .08, cy - .32, .8]], .014, 36, 8), rub);

  // kabely: pořadí zapalování 1-3-4-2 dokola víčka
  const order = { 0: 0, 2: 1, 3: 2, 1: 3 }, HT = [];
  CX.forEach((x, i) => {
    const [ty, tz] = tw[order[i]], y = DY + ty, z = DZ + tz, up = ty > 0, l = lane[[3, 0, 2, 1][i]], out = up ? 2.98 : 3.1;
    const p = [[x + .14, 3.45, 0, 1], [x + .25, 3.505, l * .8, 1], [x + .42, LY, l, 1]];
    for (const q of [-.06, .84]) if (q > x + .5) p.push([q, LY, l, 1]);
    if (x < 1) p.push([1.45, LY, l, 1]);
    p.push([1.8, LY + .005, l, 1], [2.2, 3.6 + (up ? 0 : .07), l * 1.1 + (z - l) * .25, 1, .4], [2.62, 3.56 + (up ? 0 : .09), l + (z - l) * .68, 1, .85, 0, .3], [out - .07, 3.36 + (up ? 0 : .06), l + (z - l) * .94, 1, 1, 0, .7], [out, y + .12, z, 1, 1, 0, .9], [out - .1, y + .01, z, 1, 1, 0, 1], [2.68, y, z, 1, 1, 0, 1]);
    HT.push({ r: .027, p });
  });
  HT.push({ r: .027, p: [[cx + .55, cy, cz, 0, 0, 1], [cx + .72, cy, cz, 0, 0, 1], [1.6, 1.58, 1.03, 0, 0, .8], [2.05, 1.72, .97, 0, 0, .5], [2.6, 2.15, .82, .3, .4, .2], [3.0, 2.68, .62, .8, .9], [3.02, 2.98, .47, 1, 1], [2.9, DY, DZ, 1, 1], [2.68, DY, DZ, 1, 1]] });
  const ht = new Loom(root, M('enamelYellow'), HT);
  const lt = new Loom(root, rub, [{ r: .014, p: [[cx + .38, cy + .115, cz, 0, 0, 1], [cx + .52, cy + .14, cz, 0, 0, 1], [1.6, 1.72, 1.02, 0, 0, .8], [2.0, 1.86, .92, 0, 0, .5], [2.25, 2.25, .8, .4, 0, .2], [2.32, 2.7, .74, .9], [2.27, 2.92, .7, 1, 0, 0, 1], [2.24, DY - .06, DZ + .21, 1, 0, 0, 1]] }]);
  [cap, dist, rotor, aux, head].forEach(bake);
  return { root, head, dist, cap, rotor, aux, looms: [ht, lt], HT };
}

function electronic(g) {
  const root = group(g), head = live(group(root)), wheel = live(group(root)), aux = live(group(root)), fix = live(group(root));
  const alu = M('alu'), steel = M('steel'), blk = M('plastic'), rub = M('rubber');
  // ozubené kolo 36-1 na čele kliky
  const sh = holes(toothed(36, .555, .5), [[0, 0, .075], ...[0, 1, 2, 3, 4, 5].map(i => [Math.cos(i * TAU / 6) * .33, Math.sin(i * TAU / 6) * .33, .085])]);
  add(wheel, extrude(sh, .05, .006, 'x', 20), steel, -2.235, 0, 0);
  add(wheel, lathe([[.07, -2.25], [.2, -2.25], [.21, -2.24], [.21, -2.18], [.07, -2.18]], 'x'), M('darksteel'));
  for (let i = 0; i < 4; i++) add(wheel, cyl(.028, .035, 'x', .028, 6), M('brass'), -2.262, Math.cos(i * TAU / 4 + .4) * .145, Math.sin(i * TAU / 4 + .4) * .145);
  // Hallův snímač na konzole u věnce
  add(fix, box(.72, .2, .05, .05, .012), steel, -1.93, 0, .885);
  for (const x of [-1.84, -1.65]) { bolt(fix, x, 0, .925, 'z', .04); add(fix, cyl(.036, .09, 'z', .036, 14), steel, x, 0, .85); }
  add(fix, cyl(.05, .3, 'z', .058, 24), blk, -2.21, 0, .73); add(fix, cyl(.03, .02, 'z', .03, 20), steel, -2.21, 0, .578);
  add(fix, box(.15, .14, .06, .03, .012), blk, -2.21, 0, .94);
  add(fix, box(.09, .09, .1, .02, .01), blk, -2.21, 0, 1.0); add(fix, cyl(.034, .06, 'z', .026, 18), rub, -2.21, 0, 1.075);
  // zaslepení konce vačky
  add(head, lathe([[.2, 1.945], [.2, 1.985], [.17, 2.0], [.17, 2.04], [.15, 2.055], [0, 2.055]], 'x'), alu, 0, DY, DZ);
  add(head, extrude(hull([[0, 0, .19], [-.25, -.12, .06], [.25, .12, .06]]), .045, .012, 'x'), alu, 1.945, DY, DZ);
  for (const s of [-1, 1]) bolt(head, 2.01, DY + s * .12, DZ - s * .25, 'x', .036);
  // tužkové cívky
  const HZ = -.045, LZ = .098, LY = 3.52;
  for (const x of CX) {
    plugBase(head, x);
    add(head, lathe([[.078, SEAT + .1], [.082, SEAT + .13], [.068, SEAT + .15], [.068, 3.36], [.08, 3.38], [.08, 3.42]], 'y', 28), rub, x, 0, 0);
    add(head, box(.3, .2, .16, .04, .018), blk, x, 3.5, HZ);
    add(head, box(.2, .02, .1, .02, .006), M('darksteel'), x - .02, 3.604, HZ);
    add(head, box(.13, .11, .11, .02, .012), blk, x + .2, 3.5, HZ); add(head, box(.05, .025, .06, .006, .005), M('enamelYellow'), x + .2, 3.562, HZ);
    add(head, cyl(.036, .05, 'x', .026, 16), rub, x + .285, 3.5, HZ);
    add(head, box(.12, .03, .11, .03, .008), blk, x - .19, 3.44, HZ); add(head, cyl(.026, .36, 'y', .026, 14), steel, x - .2, 3.25, HZ); bolt(head, x - .2, 3.475, HZ, 'y', .03);
  }
  for (const x of [-.72, .18, 1.08, 1.72]) add(head, lathe([[.046, -.018], [.053, -.018], [.053, .018], [.046, .018]], 'x', 20), M('steel'), x, LY, LZ);
  // řídicí jednotka
  const ex = .5, ey = 1.55, ez = .9;
  add(aux, box(1.0, .74, .2, .05, .02), alu, ex, ey, ez);
  add(aux, box(1.06, .8, .05, .06, .015), alu, ex, ey, ez - .09);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) add(aux, box(.9, .022, .07, .008, .006), alu, ex, ey + s * (.17 + i * .042), ez + .125);
  add(aux, box(.7, .25, .03, .03, .01), M('black'), ex, ey, ez + .105);
  label(aux, 'ECU', .44, .19, '#ffffff', ex, ey, ez + .1215);
  for (const s of [-1, 1]) for (const t of [-1, 1]) { add(aux, box(.13, .12, .05, .03, .01), alu, ex + s * .5, ey + t * .3, ez - .09); bolt(aux, ex + s * .525, ey + t * .3, ez - .05, 'z', .032); add(aux, cyl(.045, .2, 'z', .045, 18), steel, ex + s * .525, ey + t * .3, .72); }
  // vícepólový konektor (vzadu) a konektor snímače (vpředu)
  const kx = ex + .5;
  add(aux, box(.1, .5, .15, .02, .012), blk, kx + .04, ey, ez + .01); add(aux, box(.13, .44, .125, .03, .015), M('ceramicBlack'), kx + .13, ey, ez + .01);
  add(aux, box(.03, .42, .012, .006, .004), M('enamelYellow'), kx + .13, ey, ez + .08);
  for (let i = 0; i < 9; i++) add(aux, box(.012, .02, .02, .003, .002), M('brass'), kx + .092, ey - .18 + i * .045, ez + .08);
  add(aux, cyl(.062, .09, 'x', .046, 20), rub, kx + .235, ey, ez + .01);
  add(aux, box(.1, .16, .12, .02, .012), blk, ex - .54, ey - .1, ez + .01); add(aux, cyl(.036, .06, 'x', .026, 16).rotateY(Math.PI), rub, ex - .615, ey - .1, ez + .01);

  const W = [{ r: .044, p: [[CX[0] + .33, LY, LZ, 1], [-.72, LY, LZ, 1], [-.27, LY, LZ, 1], [.18, LY, LZ, 1], [.63, LY, LZ, 1], [1.08, LY, LZ, 1], [1.5, LY, LZ, 1], [1.82, LY - .005, LZ, 1], [2.02, 3.4, .1, 1], [2.05, 3.1, .1, 1], [2.05, 2.65, .14, .85], [2.06, 2.22, .34, .4, 0, .1], [2.07, 1.98, .66, .1, 0, .5], [1.99, 1.76, .96, 0, 0, .8], [1.7, 1.62, 1.03, 0, 0, 1], [1.4, ey + .01, ez + .04, 0, 0, 1], [kx + .23, ey, ez + .01, 0, 0, 1]] }];
  for (const x of CX) W.push({ r: .022, p: [[x + .27, 3.5, HZ, 1], [x + .33, 3.5, HZ + .012, 1], [x + .41, 3.51, .04, 1], [x + .5, LY, LZ - .005, 1]] });
  W.push({ r: .024, p: [[-2.21, 0, 1.07], [-2.2, .02, 1.16], [-2.05, .1, 1.17], [-1.75, .3, 1.02], [-1.3, .72, .93], [-.8, 1.2, .9, 0, 0, .4], [-.4, ey - .12, ez, 0, 0, .9], [-.22, ey - .1, ez + .01, 0, 0, 1], [ex - .61, ey - .1, ez + .01, 0, 0, 1]] });
  const lm = new Loom(root, rub, W);
  [head, wheel, aux, fix].forEach(bake);
  return { root, head, wheel, aux, looms: [lm] };
}

export function createIgnition() {
  const g = new THREE.Group(), P = points(g), E = electronic(g), st = { adv: 10, e: 0, h: 0 };
  function pose() {
    const { adv, e, h } = st, y = e * h, rot = -adv / 2 * Math.PI / 180;
    P.head.position.y = E.head.position.y = y; P.aux.position.z = E.aux.position.z = AUX_OUT * e;
    P.cap.position.x = CAP_OUT * e; P.dist.rotation.x = rot; E.wheel.position.x = -WHEEL_OUT * e;
    for (const l of P.looms) l.update(y, CAP_OUT * e, AUX_OUT * e, rot);
    for (const l of E.looms) l.update(y, 0, AUX_OUT * e, 0);
  }
  P.rotor.rotation.x = TAU / 8;                           // při úhlu kliky 0 míří palec na vývod 1. válce
  pose();
  const api = {
    g, plugs: CX.map(x => [x, SEAT, 0]),
    setType(t) { P.root.visible = t === 'points'; E.root.visible = t === 'electronic'; },
    /** Předstih ve stupních kliky; rozdělovač se natáčí o polovinu. */
    setAdvance(d) { d = clamp(d, 0, 45); if (d !== st.adv) { st.adv = d; pose(); } },
    setExplode(e, h = 0) { h = h?.y ?? h; if (e !== st.e || h !== st.h) { st.e = e; st.h = h; pose(); } },
    update(da) { P.rotor.rotation.x = (P.rotor.rotation.x + da / 2) % TAU; E.wheel.rotation.x = (E.wheel.rotation.x + da) % TAU; },
    leads: P.HT
  };
  api.setType('points');
  return api;
}
