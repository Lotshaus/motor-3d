// Procedurální model kotoučové brzdy 330 × 32 mm s pevným šestipístovým třmenem.
// Osa kotouče = z, divák vidí stranu +z. Třmen se staví kolem osy +x a pak se celý natočí o CAL.
import { THREE, TAU, M, slot, add, group, cyl, rrect, holes, extrude, box, lathe, tube, label, hull, live, bake } from './kit.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const CAL = 20 * Math.PI / 180;                        // poloha třmenu nad „třetí hodinou“
const RO = 1.65, RI = 1.05, ZF = .16;                  // třecí pás a čelo kotouče
const HALF = .61, WIN = .46;                           // poloviční úhel třmenu a okna
const PISTONS = [[.31, .115], [0, .135], [-.32, .155]];// [úhel, poloměr], rostou ve směru výběhu
const PR = 1.34, GAP = .02;                            // roztečný poloměr pístů, vůle destiček
const { smoothstep, lerp } = THREE.MathUtils;

/* ---------- pomocná geometrie ---------- */
const pol = (r, a) => [r * Math.cos(a), r * Math.sin(a)];
const P3 = (r, a, z) => [...pol(r, a), z];
const poly = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(...p)));
/** Skupina na poloměru r a úhlu a: místní x míří ven, y po obvodu. */
const at = (parent, r, a, z = 0) => { const g = group(parent, ...P3(r, a, z)); g.rotation.z = a; return g; };
/** Zaoblený obdélník ohnutý do mezikruží r0..r1, a0..a1; twist(r) přidá úhel. */
function sector(r0, r1, a0, a1, round, n = 100, twist = () => 0) {
  const rm = (r0 + r1) / 2;
  const s = rrect((a1 - a0) * rm, r1 - r0, round, (a0 + a1) / 2 * rm, rm);
  return s.getSpacedPoints(n).slice(0, -1).map(p => pol(p.y, p.x / rm + twist(p.y)));
}
const flat = g => (g.index ? g.toNonIndexed() : g);
/** Zrcadlení podle roviny kotouče včetně pořadí vrcholů. */
function mirrorZ(src) {
  const g = src.clone();
  for (const n of ['position', 'normal', 'uv']) {
    const t = g.attributes[n], k = t.itemSize, a = t.array;
    for (let i = 0; i < a.length; i += 3 * k) for (let j = 0; j < k; j++) { const q = a[i + k + j]; a[i + k + j] = a[i + 2 * k + j]; a[i + 2 * k + j] = q; }
    if (k === 3) for (let i = 2; i < a.length; i += 3) a[i] = -a[i];
  }
  return g;
}
const circle = (r, n) => Array.from({ length: n }, (_, i) => pol(r, i / n * TAU));
/** Šroub s válcovou hlavou a vnitřním šestihranem; osa z, dosedá v 0, hlava míří do +z. */
function capScrew(parent, x, y, z, r, mat = M('steel'), dir = 1) {
  const g = group(parent, x, y, z); if (dir < 0) g.rotation.y = Math.PI;
  add(g, lathe([[r * 1.45, 0], [r * 1.45, r * .22], [r, r * .22], [r, r * 1.2], [r * .88, r * 1.35], [r * .55, r * 1.35], [r * .5, r * .75], [0, r * .75]], 'z', 24), mat);
  add(g, cyl(r * .52, r * .04, 'z', r * .52, 6), M('dark'), 0, 0, r * .8);
  return g;
}

/* ---------- kotouč ---------- */
const twist = r => .36 * ((r - RI) / (RO - RI)) ** 1.15;   // společné zakřivení lopatek, děr i drážek
const DEG = Math.PI / 180;

function ringGeometry(style) {
  const drill = style === 'drilled' || style === 'both', slots = style === 'slotted' || style === 'both';
  const bores = [], grooves = [];
  if (drill) {
    const lines = [];                                  // řady leží vždy uprostřed mezi lopatkami
    if (style === 'both') for (let k = 0; k < 9; k++) lines.push(40 * k + 15, 40 * k + 25); else for (let k = 0; k < 18; k++) lines.push(20 * k + 5);
    lines.forEach((a, i) => {
      for (let k = 0; k < 5; k++) { const r = 1.125 + (k + (i % 2) * .5) * .1; bores.push([...pol(r, a * DEG + twist(r)), .034]); }
    });
  }
  if (slots) for (let k = 0; k < (style === 'both' ? 9 : 12); k++) {
    const a = k * (style === 'both' ? 40 : 30) * DEG;
    grooves.push(sector(1.1, 1.605, a - .023, a + .023, .03, 56, twist));
  }
  const ring = extra => {
    const s = poly(circle(RO, 200));
    s.holes.push(new THREE.Path(circle(RI, 140).map(p => new THREE.Vector2(...p))));
    for (const [x, y, r] of bores) s.holes.push(new THREE.Path(Array.from({ length: 14 }, (_, i) => new THREE.Vector2(x + r * Math.cos(i / 14 * TAU), y + r * Math.sin(i / 14 * TAU)))));
    for (const q of extra) s.holes.push(new THREE.Path(q.map(p => new THREE.Vector2(...p))));
    return s;
  };
  // nosná vrstva + lícní vrstva: drážky tak mají skutečné dno
  const base = new THREE.ExtrudeGeometry(ring([]), { depth: .064, bevelEnabled: false }).translate(0, 0, .06);
  const face = new THREE.ExtrudeGeometry(ring(grooves), { depth: .032, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelOffset: -.008, bevelSegments: 1 }).translate(0, 0, ZF - .04);
  const front = [base, face].map(g => toCreasedNormals(flat(g), .5));
  const list = [...front, ...front.map(mirrorZ)];
  for (let k = 0; k < 36; k++) {
    const a = k * 10 * DEG;
    list.push(toCreasedNormals(new THREE.ExtrudeGeometry(poly(sector(1.075, 1.635, a - .019, a + .019, .02, 44, twist)), { depth: .13, bevelEnabled: false }).translate(0, 0, -.065), .7));
  }
  for (let k = 0; k < 10; k++) {                       // úchyty plovoucího uložení
    const a = k * 36 * DEG, s = hull([[...pol(.955, a), .062], [...pol(1.1, a), .1]]);
    list.push(flat(extrude(s, .1, .008)).translate(0, 0, -.05));
  }
  const out = mergeGeometries(list);
  list.forEach(g => g.dispose()); base.dispose(); face.dispose();
  return out;
}

/** Žár se přičítá ve shaderu podle polohy na kotouči, takže přežije přelakování a netýká se lopatek ani středu. */
function glowing(mat) {
  const heat = { value: new THREE.Color(0, 0, 0) };
  mat.onBeforeCompile = s => {
    s.uniforms.uHeat = heat;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vDisc;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDisc = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vDisc;\nuniform vec3 uHeat;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float hr = length(vDisc.xy);
        float hb = smoothstep(1.03, 1.26, hr) * (1. - .7 * smoothstep(1.42, 1.67, hr));
        hb *= .9 + .1 * sin(hr * 95.) * sin(hr * 37.);
        totalEmissiveRadiance += uHeat * hb * mix(.06, 1., smoothstep(.055, .12, abs(vDisc.z)));`);
  };
  mat.customProgramCacheKey = () => 'brake-heat';
  return heat.value;
}
const HEAT = [[450, 0, 0, 0], [550, .22, .002, 0], [680, .5, .018, 0], [800, 1.15, .1, 0], [1000, 2.2, .42, .01], [1200, 3.6, 1.35, .12]];

/* ---------- střed, náboj ---------- */
function bell(g) {
  const mat = M('black');
  // hvězdicová příruba s prsty pro plovoucí čepy
  const star = Array.from({ length: 240 }, (_, i) => { const a = i / 240 * TAU, c = Math.cos(a * 10); return pol(.925 + .092 * smoothstep(c, -.35, .55), a); });
  const fl = poly(star); fl.holes.push(new THREE.Path(circle(.83, 90).map(p => new THREE.Vector2(...p))));
  holes(fl, Array.from({ length: 10 }, (_, k) => [...pol(.955, k * 36 * DEG), .034]));
  add(g, toCreasedNormals(flat(extrude(fl, .08, .012, 'z', 12)), .24), mat, 0, 0, .052);
  add(g, lathe([[.83, .055], [.9, .055], [.9, .13], [.875, .15], [.835, .42], [.825, .47], [.79, .505], [.74, .51], [.74, .46], [.785, .44], [.83, .055]], 'z', 96), mat);
  // čelo s odlehčovacími okny
  const hat = poly(circle(.76, 96)); hat.holes.push(new THREE.Path(circle(.3, 60).map(p => new THREE.Vector2(...p))));
  for (let k = 0; k < 5; k++) hat.holes.push(new THREE.Path(sector(.42, .67, (k * 72 + 54 - 17) * DEG, (k * 72 + 54 + 17) * DEG, .06, 48).map(p => new THREE.Vector2(...p))));
  add(g, toCreasedNormals(flat(extrude(hat, .05, .012)), .24), mat, 0, 0, .462);
  for (let k = 0; k < 5; k++) add(g, lathe([[.062, 0], [.1, 0], [.1, .008], [.062, .008]], 'z', 28), M('steel'), ...pol(.57, (k * 72 + 18) * DEG), .51);
  for (const a of [54, 234]) capScrew(g, ...pol(.36, (a + 36) * DEG), .505, .022);
}
function bobbins(g) {
  for (let k = 0; k < 10; k++) {
    const b = at(g, .955, k * 36 * DEG);
    add(b, lathe([[0, -.075], [.05, -.075], [.05, -.052], [.032, -.052], [.032, .132], [.056, .132], [.056, .142], [.05, .15], [.036, .154], [.034, .146], [.018, .146], [.016, .13], [0, .13]], 'z', 24), M('steel'));
  }
}
function hub(g) {
  add(g, lathe([[0, -.62], [.3, -.62], [.34, -.58], [.34, .2], [.42, .3], [.66, .36], [.69, .385], [.69, .44], [.67, .458], [.29, .458], [.29, .53], [.275, .545], [0, .545]], 'z', 72), M('darksteel'));
  const thread = [[0, 0], [.055, 0], [.055, .08]];
  for (let i = 0; i < 13; i++) thread.push([.055, .09 + i * .022], [.046, .101 + i * .022]);
  thread.push([.046, .385], [.036, .41], [0, .41]);
  for (let k = 0; k < 5; k++) {
    const [x, y] = pol(.57, (k * 72 + 18) * DEG);
    add(g, lathe(thread, 'z', 20), M('steel'), x, y, .458);
    add(g, cyl(.085, .05, 'z', .085, 24), M('steel'), x, y, .36);
  }
  // krytka středu
  add(g, lathe([[.27, .53], [.27, .575], [.25, .6], [.215, .605], [.2, .59], [.185, .6], [.12, .632], [0, .64]], 'z', 64), M('polished'));
  // matice poloosy vzadu
  add(g, cyl(.17, .1, 'z', .17, 6), M('steel'), 0, 0, -.66);
  add(g, cyl(.1, .2, 'z', .1, 24), M('steel'), 0, 0, -.68);
}

/* ---------- třmen ---------- */
const faceZ = a => .79 - .07 * smoothstep(Math.abs(a), .38, HALF);
/** Vnější polovina třmenu: průřez (r, z) tažený po oblouku. */
function halfGeometry() {
  const secs = [], N = 92;
  const section = (a, end) => {
    const t = Math.max(0, 1 - (HALF - Math.abs(a)) / .06), i = .06 * (1 - Math.sqrt(Math.max(0, 1 - t * t)));
    const zi = end ? .205 : .39, zb = end ? .003 : .39, F = faceZ(a) - i, ri = 1.03 + i, ro = 1.965 - .035 * smoothstep(Math.abs(a), .3, HALF) - i;
    const p = [[ri, zi], [ri, .48], [ri, F - .13], [ri + .035, F - .05], [ri + .1, F]];
    for (let k = 1; k <= 4; k++) p.push([lerp(ri + .1, 1.72, k / 4), F]);
    for (let k = 1; k <= 7; k++) { const q = k / 7 * Math.PI / 2; p.push([1.72 + (ro - 1.72) * Math.sin(q), .5 + (F - .5) * Math.cos(q)]); }
    p.push([ro, zb + .012], [ro - .012, zb], [1.72, zb], [1.71, zb + .01], [1.71, zi]);
    return p.map(([r, z]) => P3(r, a, z));
  };
  const ends = [0, .004, .01, .02, .035, .06];
  for (const e of ends) secs.push(section(-HALF + e, true));
  secs.push(section(-WIN, true));
  for (let k = 0; k <= N; k++) secs.push(section(lerp(-WIN, WIN, k / N), false));
  secs.push(section(WIN, true));
  for (const e of [...ends].reverse()) secs.push(section(HALF - e, true));
  const v = [], n = secs[0].length, tri = (...q) => q.forEach(p => v.push(...p));
  for (let i = 0; i + 1 < secs.length; i++) for (let j = 0; j < n; j++) {
    const k = (j + 1) % n, a = secs[i][j], b = secs[i + 1][j], c = secs[i][k], d = secs[i + 1][k];
    tri(a, c, b); tri(b, c, d);
  }
  for (const [s, a, flip] of [[secs[0], -HALF, 1], [secs.at(-1), HALF, 0]]) {
    const q = s.map(([x, y, z]) => new THREE.Vector2(Math.hypot(x, y), z));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(q, [])) {
      const ccw = (q[j].x - q[i].x) * (q[k].y - q[i].y) - (q[j].y - q[i].y) * (q[k].x - q[i].x) > 0;
      // r × z míří proti směru rostoucího úhlu
      if (ccw === !!flip) tri(s[i], s[j], s[k]); else tri(s[i], s[k], s[j]);
    }
  }
  const g = new THREE.BufferGeometry(), uv = [];
  for (let i = 0; i < v.length; i += 3) uv.push(v[i], v[i + 1]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return toCreasedNormals(g, .55);
}
/** Díly společné oběma polovinám; s = +1 vnější, −1 vnitřní. */
function halfDetails(g, s, mat) {
  for (const [a, r] of PISTONS) {                      // zátky válců
    const c = at(g, PR, a, s * (faceZ(a) + .053)); if (s < 0) c.rotation.set(0, Math.PI, -a);
    const foot = [];                                   // vyboulení s vydutým přechodem do tělesa
    for (let k = 0; k <= 8; k++) { const q = k / 8 * Math.PI / 2; foot.push([r + .066 - .05 * Math.sin(q), -.063 + .05 * (1 - Math.cos(q))]); }
    add(c, lathe([...foot, [r + .012, -.004], [r + .002, .002], [r * .88, .002], [r * .86, -.004]], 'z', 56), mat);
    add(c, lathe([[r * .86, -.01], [r * .86, .012], [r * .8, .02], [r * .66, .02], [r * .62, .008], [r * .3, .008], [r * .27, .02], [0, .02]], 'z', 40), mat);
    add(c, cyl(r * .2, .012, 'z', r * .2, 6), M('darksteel'), 0, 0, .018);
    // manžeta kolem pístu na vnitřní stěně
    add(g, lathe([[r + .004, 0], [r + .026, 0], [r + .02, .018], [r + .004, .018]], 'z', 36), M('rubber'), ...pol(PR, a), s > 0 ? .374 : -.392);
  }
  for (const a of [-1, 1]) add(at(g, 1.838, a * .53, s * .592), lathe([[0, -.2], [.088, -.2], [.088, .1], [.075, .115], [0, .115]], 'z', 32), mat).rotation.x = s < 0 ? Math.PI : 0;
  for (const a of [-1, 1]) add(at(g, 1.77, a * .2, s * .57), lathe([[0, -.15], [.055, -.15], [.055, .2], [.045, .215], [0, .215]], 'z', 24), mat).rotation.x = s < 0 ? Math.PI : 0;
  // odvzdušňovací šroub na horním konci
  const b = at(g, 1.5, HALF, s * .5);
  add(b, cyl(.055, .05, 'y', .055, 6), M('steel'), 0, .02, 0);
  add(b, lathe([[.03, 0], [.03, .09], [.02, .1], [.02, .13], [.03, .145], [.03, .16], [.018, .19], [0, .19]], 'y', 18), M('steel'), 0, .03, 0);
  add(b, lathe([[.034, .12], [.04, .13], [.04, .2], [.03, .225], [0, .23]], 'y', 18), M('rubber'), 0, .03, 0);
  // převlečná matice propojovací trubky na dolním konci
  const n = at(g, 1.45, -HALF, s * .5);
  add(n, cyl(.055, .06, 'y', .055, 6), M('steel'), 0, -.025, 0);
  add(n, cyl(.045, .05, 'y', .034, 20), M('steel'), 0, -.075, 0);
}
function pistons(g, s) {
  for (const [a, r] of PISTONS) add(g, lathe([[0, .3], [r * .7, .3], [r * .7, .323], [r * .93, .323], [r, .332], [r, .46], [0, .46]], 'z', 40), M('steel'), ...pol(PR, a), 0).rotation.x = s < 0 ? Math.PI : 0;
}
/** Destička: plech s oky pro čepy a obložení se střední drážkou. */
function padSet(g, s) {
  const flip = q => (s > 0 ? q : mirrorZ(flat(q)));
  const back = poly(sector(1.075, 1.625, -.42, .42, .06, 160));
  add(g, flip(extrude(back, .05, .008)).translate(0, 0, s * .272), M('darksteel'));
  for (const a of [-.2, .2]) {
    const ear = holes(hull([[...pol(1.58, a), .1], [...pol(1.775, a), .062]]), [[...pol(1.77, a), .034]]);
    add(g, flip(extrude(ear, .046, .008)).translate(0, 0, s * .274), M('darksteel'));
  }
  for (const [a, b] of [[-.4, -.012], [.012, .4]]) add(g, flip(extrude(poly(sector(1.1, 1.605, a, b, .035, 90)), .094, .014)).translate(0, 0, s * (ZF + GAP)), M('pad'));
}
function hardware(g) {                                 // čepy destiček a přítlačná pružina
  for (const a of [-.2, .2]) {
    const c = at(g, 1.77, a);
    add(c, cyl(.028, 1.66, 'z', .028, 18), M('steel'));
    for (const s of [-1, 1]) add(c, cyl(.042, .05, 'z', .042, 20), M('steel'), 0, 0, s * .806);
  }
  const top = [], bot = [];
  for (let i = 0; i <= 60; i++) {
    const a = lerp(-.31, .31, i / 60), q = Math.abs(a);
    const r = 1.712 + .094 * Math.exp(-(((q - .2) / .055) ** 2)) + .03 * smoothstep(q, .27, .31);
    top.push(pol(r + .006, a)); bot.unshift(pol(r - .006, a));
  }
  add(g, toCreasedNormals(flat(new THREE.ExtrudeGeometry(poly([...top, ...bot]), { depth: .4, bevelEnabled: false }).translate(0, 0, -.2)), .6), M('polished'));
}
function bridge(g, mat) {                              // střední výztuha okna
  add(g, extrude(poly(sector(1.835, 1.945, -.055, .055, .03, 60)), .82, .015).translate(0, 0, -.41), mat);
}
function bodyBolts(g) {
  for (const a of [-1, 1]) {
    const [x, y] = pol(1.838, a * .53);
    capScrew(g, x, y, .706, .055);
    add(g, cyl(.04, 1.41, 'z', .04, 16), M('steel'), x, y, 0);
    capScrew(g, x, y, -.706, .055, M('steel'), -1);
  }
}
function crossover(g) {
  const p = [[1.45, -.665, .5], [1.5, -.72, .5], [1.66, -.75, .47], [1.79, -.757, .33], [1.82, -.757, .12]];
  add(g, tube([...p, ...p.map(([r, a, z]) => [r, a, -z]).reverse()].map(q => P3(...q)), .026, 90, 12), M('steel'));
}
function braid() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = '#2b2d30'; g.fillRect(0, 0, 64, 64); g.lineWidth = 9;
  for (const [d, col] of [[1, '#c9ccd0'], [-1, '#9a9da2']]) for (let i = -2; i < 4; i++) { g.strokeStyle = col; g.beginPath(); g.moveTo(i * 32, d > 0 ? 0 : 64); g.lineTo(i * 32 + 64, d > 0 ? 64 : 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(46, 4); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return new THREE.MeshPhysicalMaterial({ map: t, metalness: .85, roughness: .35 });
}
const HOSE_END = [.16, 1.02, -.93];                    // místo držáku na horním rameni těhlice
function hose(g, inv) {
  const a = .47, r = 1.42, z = -faceZ(a), c = at(g, r, a, z);
  add(c, cyl(.075, .03, 'z', .075, 28), M('steel'), 0, 0, -.012);
  add(c, cyl(.082, .06, 'z', .082, 28), M('steel'), 0, 0, -.055);
  add(c, cyl(.058, .05, 'z', .058, 6), M('steel'), 0, 0, -.108);
  add(c, cyl(.034, .15, 'y', .034, 18), M('steel'), 0, .11, 0 - .055);
  add(c, cyl(.046, .1, 'y', .046, 18), M('steel'), 0, .2, -.055);
  c.updateMatrix();
  const start = new THREE.Vector3(0, .22, -.055).applyMatrix4(c.matrix), dir = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), a);
  const e = new THREE.Vector3(...HOSE_END).applyMatrix4(inv), up = new THREE.Vector3(0, 1, 0).transformDirection(inv);
  const q = [start, start.clone().addScaledVector(dir, .12), start.clone().addScaledVector(dir, .36).add(new THREE.Vector3(0, 0, -.1)),
    e.clone().addScaledVector(up, .44).addScaledVector(dir, -.17).add(new THREE.Vector3(0, 0, -.09)), e.clone().addScaledVector(up, .22), e.clone().addScaledVector(up, .1)];
  add(g, tube(q.map(p => p.toArray()), .036, 110, 14), braid());
  const f = group(g, ...e); f.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
  add(f, cyl(.046, .13, 'y', .046, 18), M('steel'), 0, .1, 0);
  add(f, cyl(.06, .05, 'y', .06, 6), M('steel'), 0, .045, 0);
  add(f, cyl(.03, .16, 'y', .03, 16), M('steel'), 0, -.05, 0);
  add(f, cyl(.05, .04, 'y', .05, 6), M('steel'), 0, -.045, 0);
}

/* ---------- těhlice a kryt ---------- */
const EAR = .5, EARR = .92;                            // uchycení třmenu k rameni
function knuckle(g) {
  const cast = M('magnesium');
  add(g, lathe([[.4, -.4], [.62, -.4], [.66, -.38], [.7, -.38], [.72, -.4], [.72, -.45], [.7, -.47], [.6, -.52], [.57, -.6], [.57, -.86], [.54, -.92], [.43, -.94], [.41, -.92], [.41, -.86], [.36, -.86], [.36, -.42], [.4, -.4]], 'z', 80), cast);
  add(g, lathe([[.345, -.89], [.4, -.89], [.405, -.86], [.345, -.86]], 'z', 64), M('steel'));    // ložisko
  add(g, lathe([[.35, -.875], [.385, -.9], [.41, -.9], [.41, -.915], [.37, -.915], [.35, -.875]], 'z', 64), M('rubber'));
  const plate = (list, cut, d, z, b = .035) => {
    const s = hull(list); for (const c of cut) s.holes.push(c);
    add(g, toCreasedNormals(flat(extrude(s, d, b)), .24), cast, 0, 0, z);
  };
  const bore = () => { const p = new THREE.Path(); p.absarc(0, 0, .46, 0, TAU, true); return p; };
  const ring = (x, y, r) => { const p = new THREE.Path(); p.absarc(x, y, r, 0, TAU, true); return p; };
  // rameno třmenu: dvě oka v rozteči šroubů, mezi nimi odlehčení
  const e1 = pol(EARR, CAL + EAR), e2 = pol(EARR, CAL - EAR);
  const win = new THREE.Path(sector(.66, .84, CAL - .3, CAL + .3, .06, 50).map(p => new THREE.Vector2(...p)));
  plate([[0, 0, .56], [...e1, .105], [...e2, .105]], [bore(), win], .2, -.84);
  // horní a dolní závěs, řízení
  const arm = (x, y, r, z) => {
    plate([[0, 0, .5], [x, y, r]], [bore(), ring(x * .72, y * .72, r * .55)], .17, z);
    plate([[x * .45, y * .45, .07], [x, y, r * .55]], [ring(x * .72, y * .72, r * .55)], .06, z - .04, .02);
  };
  arm(0, 1.22, .13, -.82); arm(0, -1.24, .15, -.82); arm(-1.02, -.3, .11, -.8);
  for (const [x, y, r, s] of [[0, 1.22, .1, -1], [0, -1.24, .12, -1], [-1.02, -.3, .085, -1]]) {   // kulové čepy
    add(g, lathe([[0, 0], [r * 1.05, 0], [r * 1.1, .03], [r * .8, .1], [r * .5, .13], [0, .13]], 'z', 32), M('rubber'), x, y, -.8).rotation.x = Math.PI;
    add(g, cyl(r * .42, .34, 'z', r * .42, 20), M('steel'), x, y, -.97);
    add(g, cyl(r * .75, .07, 'z', r * .75, 6), M('steel'), x, y, -.625);
  }
  for (const e of [e1, e2]) {                          // šrouby třmenu zezadu
    capScrew(g, ...e, -.84, .06, M('steel'), -1);
    add(g, cyl(.04, .36, 'z', .04, 16), M('steel'), ...e, -.68);
  }
  // držák hadice na horním rameni
  const [hx, hy, hz] = HOSE_END;
  add(g, box(.16, .025, .3, .012, .006), M('steel'), hx, hy, hz + .04);
  add(g, box(.025, .17, .16, .012, .006), M('steel'), hx - .07, hy - .075, hz + .12);
  add(g, box(.17, .15, .025, .02, .006), M('steel'), hx - .08, hy - .08, hz + .105 - .012);
  capScrew(g, hx - .1, hy - .09, -.86, .03, M('steel'), -1);
}
function shield(g) {
  const pts = [], cut = .74, k = 150;
  for (let i = 0; i <= k; i++) { const a = lerp(cut, TAU - cut, i / k), d = Math.min(a - cut, TAU - cut - a); pts.push(pol(1.6 - .1 * Math.max(0, 1 - d / .07) ** 2, CAL + a)); }
  for (let i = 0; i <= 40; i++) { const a = lerp(-cut, cut, i / 40), d = cut - Math.abs(a); pts.push(pol(.86 + .1 * Math.max(0, 1 - d / .09) ** 2, CAL + a)); }
  const s = poly(pts); s.holes.push(new THREE.Path(circle(.5, 72).map(p => new THREE.Vector2(...p))));
  // větrací žaluzie na odvrácené straně od třmenu
  for (let i = -3; i <= 3; i++) s.holes.push(new THREE.Path(sector(1.0, 1.38, CAL + Math.PI + i * .2 - .03, CAL + Math.PI + i * .2 + .03, .035, 40).map(p => new THREE.Vector2(...p))));
  add(g, toCreasedNormals(flat(extrude(s, .022, .007)), .24), M('steel'), 0, 0, -.372);
  const rib = (r, a0, a1) => { const p = []; for (let i = 0; i <= 70; i++) p.push(P3(r, lerp(a0, a1, i / 70), -.36)); add(g, tube(p, .02, 140, 10), M('steel')); };
  rib(1.5, CAL + cut + .1, CAL + TAU - cut - .1); rib(.8, CAL + cut + .02, CAL + TAU - cut - .02);
  for (const a of [100, 190, 280]) capScrew(g, ...pol(.63, a * DEG), -.35, .028);
}

/* ---------- sestava ---------- */
export function createBrake() {
  const g = new THREE.Group(), mats = { disc: slot('discIron'), caliper: slot('enamelRed') }, heat = glowing(mats.disc);
  const moves = [];
  /** Pohyblivá skupina; dz = posun v rozloženém stavu, dr = odsun třmenu od osy. */
  const part = (parent, dz, dr = 0) => { const o = live(group(parent)); moves.push({ o, dz, dr }); return o; };

  const spin = live(group(g));
  const gDisc = part(spin, 0), gBell = part(spin, .8), gBob = part(spin, 1.05), gHub = part(spin, -.95);
  let ring = add(gDisc, ringGeometry('drilled'), mats.disc), current = 'drilled';
  bell(gBell); bobbins(gBob); hub(gHub);

  const cal = live(group(g)); cal.rotation.z = CAL; cal.updateMatrix();
  const inv = cal.matrix.clone().invert();
  const outer = part(cal, 1.35), inner = part(cal, -1.35), padO = part(cal, .6), padI = part(cal, -.6);
  const hw = part(cal, 0, .55), bolts = part(cal, 2.15), pipe = part(cal, 0, .3);
  const pisO = part(cal, 1.08), pisI = part(cal, -1.08);
  const body = halfGeometry();
  add(outer, body, mats.caliper); add(inner, mirrorZ(body), mats.caliper);
  halfDetails(outer, 1, mats.caliper); halfDetails(inner, -1, mats.caliper);
  bridge(hw, mats.caliper);
  // oka pro přišroubování k těhlici
  for (const a of [-EAR, EAR]) add(inner, extrude(hull([[...pol(EARR, a), .1], [...pol(1.14, a - .06 * Math.sign(a)), .15]]), .2, .03), mats.caliper, 0, 0, -.638);
  const text = label(outer, '6 PÍSTŮ', .68, .137, '#ffffff', 1.635, 0, faceZ(0) + .003);
  text.rotation.z = -Math.PI / 2;
  text.geometry.dispose(); text.geometry = new THREE.PlaneGeometry(.68, .137, 32, 1);
  { // nápis kopíruje oblouk třmenu
    const p = text.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = p.getX(i) / 1.635, r = 1.635 + p.getY(i); p.setXY(i, r * Math.sin(a), r * Math.cos(a) - 1.635); }
  }
  padSet(padO, 1); padSet(padI, -1); pistons(pisO, 1); pistons(pisI, -1);
  hardware(hw); bodyBolts(bolts); crossover(pipe); hose(inner, inv);

  const kn = part(g, -2.15), sh = part(g, -1.75);
  knuckle(kn); shield(sh);

  const state = { e: 0, p: 0 }, seat = GAP - .0015;
  const apply = () => {
    for (const { o, dz, dr } of moves) o.position.set(dr * state.e, 0, dz * state.e);
    const d = seat * state.p;
    padO.position.z -= d; pisO.position.z -= d; padI.position.z += d; pisI.position.z += d;
  };
  for (const { o } of moves) if (o !== gDisc) bake(o);
  apply();

  return {
    g, mats,
    setStyle(style) {
      if (style === current) return;
      current = style;
      const old = ring.geometry; ring.geometry = ringGeometry(style); old.dispose();
    },
    setExplode(e) { state.e = e; apply(); },
    setPress(p) { state.p = Math.min(1, Math.max(0, p)); apply(); },
    setHeat(t) {
      let i = 1; while (i < HEAT.length - 1 && t > HEAT[i][0]) i++;
      const a = HEAT[i - 1], b = HEAT[i], k = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0])));
      heat.setRGB(lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k), THREE.LinearSRGBColorSpace);
    },
    update(da) { spin.rotation.z = (spin.rotation.z + da) % TAU; }
  };
}
