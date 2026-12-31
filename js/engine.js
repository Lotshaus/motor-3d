// Procedurální řadový čtyřválec DOHC. Jednotka = 100 mm; osa klikového hřídele je X,
// sání +z, výfuk -z, rozvody a řemen -x, setrvačník +x.
import { THREE, M, TAU, slot, add, group, cyl, rrect, holes, extrude, lathe, tube, label, live, hull, bake } from './kit.js';
import { CARBS, build, throttle } from './carbs.js';

const PI = Math.PI, DEG = PI / 180;
const X = [-1.35, -.45, .45, 1.35];                     // osy válců
const R = .4, ROD = 1.35;                               // rameno kliky a délka ojnice
const FIRE = [0, 540, 180, 360].map(a => a * DEG);      // posun válců při pořadí 1-3-4-2
const THROW = [0, PI, PI, 0];
const CAM_Y = 3.05, CAM_Z = .446, TILT = .28;
const LOBE = { base: .16, nose: .08, d: .17 };          // vačka = obal dvou kružnic
const IN_C = 470 * DEG, EX_C = 250 * DEG;               // středy vaček po zážehové úvrati
const PUL = { crank: .42, pump: .33, alt: .2 }, PUMP = [1.58, -.05], ALT = [1.35, 1.05];   // [y, z]

/* ---------- pomůcky ---------- */
const poly = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
/** Souměrný profil v rovině (z, y): zadává se jen kladná strana shora dolů. */
const mirror = pts => poly([...pts, ...[...pts].reverse().map(([z, y]) => [-z, y])]);
/** Zaoblený kvádr s hustotou sítě podle velikosti – drobných dílů jsou stovky. */
function box(w, h, d, r = .05, bevel = .025) {
  if (Math.min(w, h, d) < .013) return new THREE.BoxGeometry(w, h, d);
  return extrude(rrect(w, h, r), d, bevel, 'z', r > .05 ? 4 : r > .02 ? 2 : 1).translate(0, 0, -d / 2);
}
/** Rotační díl s ostrými hranami. */
const turned = (pts, axis = 'x', seg = 48) => lathe(pts.flatMap((p, i) => i && i < pts.length - 1 ? [p, p] : [p]), axis, seg);
/** Šroub na ploše: (x,y,z) je bod na povrchu, s směr hlavy. */
function hex(p, x, y, z, axis, s, r, mat) {
  const at = d => [x + (axis === 'x' ? d * s : 0), y + (axis === 'y' ? d * s : 0), z + (axis === 'z' ? d * s : 0)];
  add(p, cyl(r * 1.45, r * .4, axis, r * 1.45, 16), mat, ...at(r * .2));
  add(p, cyl(r, r * 1.1, axis, r, 6), mat, ...at(r * .9));
}
/** Drážková řemenice kolem osy x, střed v počátku. */
const pulley = (r, w = .14) => turned([[.05, -w / 2], [r + .035, -w / 2], [r + .035, -w * .36], [r - .05, -w * .2], [r - .05, w * .2], [r + .035, w * .36], [r + .035, w / 2], [.05, w / 2]]);

/** Více stejných pohyblivých dílů jako instance; proto se vykreslí jedním voláním na materiál. */
function swarm(parent, proto, n) {
  bake(proto); proto.updateMatrixWorld(true);
  const list = [];
  proto.traverse(m => {
    if (!m.isMesh) return;
    const im = new THREE.InstancedMesh(m.geometry.clone().applyMatrix4(m.matrixWorld), m.material, n);
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    list.push(im);
  });
  list.forEach(im => parent.add(im));
  return list;
}
const mtx = new THREE.Matrix4();
/** Natočení kolem x, posun a měřítko podél vlastní osy y. */
function pose(list, i, x, y, z, a, s = 1) {
  const c = Math.cos(a), k = Math.sin(a);
  mtx.set(1, 0, 0, x, 0, c * s, -k, y, 0, k * s, c, z, 0, 0, 0, 1);
  for (const im of list) im.setMatrixAt(i, mtx);
}
const flush = list => { for (const im of list) im.instanceMatrix.needsUpdate = true; };

export function createEngine() {
  const mats = { block: slot('iron'), head: slot('alu'), cover: slot('crackle'), carb: slot('alu') };
  // materiály pláště – v rentgenu zprůhlední
  const S = { sump: slot('alu'), front: slot('alu'), steel: slot('steel'), dark: slot('dark'), trim: slot('polished'), plug: slot('brass'), gasket: slot('bronze') };
  S.dark.polygonOffset = true; S.dark.polygonOffsetFactor = -1;
  const ghosts = new Set([mats.block, mats.head, mats.cover, ...Object.values(S)]);

  const g = new THREE.Group();
  const offsets = {
    block: [0, 0, 0], sump: [0, -1.5, 0], crank: [0, -.9, 0], pistons: [0, .6, 0], head: [0, 1.3, 0],
    cams: [0, 1.6, 0], covers: [0, 2, 0], intake: [0, 1.3, 1.2], front: [-1.2, 0, 0], flywheel: [1.2, 0, 0]
  };
  const part = {};
  for (const k in offsets) { offsets[k] = new THREE.Vector3(...offsets[k]); part[k] = live(group(g)); }

  makeBlock(part.block, mats.block, S);
  makeSump(part.sump, S);
  makeHead(part.head, mats.head, S);
  ghosts.add(makeCovers(part.covers, mats.cover, S));
  const spin = makeFront(part.front, S);
  makeFlywheel(part.flywheel);

  /* ---------- vnitřnosti ---------- */
  makeCrank(part.crank);
  const pistons = swarm(part.pistons, pistonProto(), 4), rods = swarm(part.pistons, rodProto(), 4);
  // žhnutí po zážehu: jen přičítá světlo, průhlednost plátna nemění
  const glow = new THREE.InstancedMesh(cyl(.375, 1, 'y', .375, 32).translate(0, .5, 0), new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor
  }), 4);
  glow.frustumCulled = false; glow.renderOrder = 5;
  const glows = [glow], hot = new THREE.Color();
  for (let i = 0; i < 4; i++) glow.setColorAt(i, hot.setRGB(0, 0, 0));
  part.pistons.add(glow);

  const inner = live(group(part.head));
  const valves = swarm(inner, valveProto(), 8), springs = swarm(inner, springProto(), 8);
  const cams = [1, -1].map(s => makeCam(part.cams, s));
  const chain = live(group(part.front)); makeChain(chain);

  for (const k in part) if (k !== 'intake') bake(part[k]);
  const shell = [];
  g.traverse(m => { if (m.isMesh && ghosts.has(m.material)) shell.push(m); });

  for (const m of shell) if (m.material === mats.cover) {  // jemnější zrno laku
    const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.array.length; i++) uv.array[i] *= 2;
  }

  /* ---------- stav ---------- */
  let theta = 0, pumpA = 0, altA = 0, xray = false, ex = 0, gas = 0, carbs = [], intake = null;
  const hidden = [part.crank, part.pistons, part.cams, inner, chain];
  const lift = phase => Math.max(0, LOBE.nose + LOBE.d * Math.cos(phase / 2) - LOBE.base);

  function posePublic() {
    part.flywheel.rotation.x = spin.crank.rotation.x = theta;
    spin.pump.rotation.x = pumpA; spin.alt.rotation.x = altA;
  }
  function poseInner() {
    part.crank.rotation.x = theta;
    cams[0].rotation.x = cams[1].rotation.x = theta / 2;
    for (let i = 0; i < 4; i++) {
      const a = theta + THROW[i], sy = R * Math.cos(a), sz = R * Math.sin(a), py = sy + Math.sqrt(ROD * ROD - sz * sz);
      pose(pistons, i, X[i], py, 0, 0);
      pose(rods, i, X[i], sy, sz, -Math.asin(sz / ROD));
      let loc = theta - FIRE[i]; if (loc < 0) loc += 2 * TAU;
      const heat = loc < 2.6 ? Math.min(1, loc / .12 + .25) * Math.exp(-loc * 1.15) * (1 - loc / 2.6) : 0;
      pose(glows, i, X[i], py + .345, 0, 0, heat > .004 ? Math.min(ex > 0 ? .22 : 1, Math.max(.05, 2.18 - py - .345)) : 0);
      glow.setColorAt(i, hot.setRGB(1.1 * heat, .36 * heat, .06 * heat));
      for (let e = 0; e < 2; e++) {                      // 0 sání, 1 výfuk
        const s = e ? -1 : 1, l = lift(loc - (e ? EX_C : IN_C)), sn = s * Math.sin(TILT), cs = Math.cos(TILT);
        pose(valves, i * 2 + e, X[i], 2.2 - cs * l, s * .2 - sn * l, s * TILT);
        pose(springs, i * 2 + e, X[i], 2.2 + cs * .33, s * .2 + sn * .33, s * TILT, (.3 - l) / .3);
      }
    }
    flush(pistons); flush(rods); flush(valves); flush(springs); flush(glows);
    glow.instanceColor.needsUpdate = true;
  }
  const inside = () => xray || ex > 0;
  function refresh() { const v = inside(); for (const o of hidden) o.visible = v; posePublic(); if (v) poseInner(); }
  function applyGas() {
    for (const c of carbs) { throttle(c, gas); if (c.pistons) for (const p of c.pistons) p.position.y = c.lift; }
  }

  const api = {
    g, mats, offsets,
    get angle() { return theta; },
    setCarb(id) {
      const cur = CARBS.find(c => c.id === id);
      if (!cur || !cur.count) return;
      if (intake) { intake.removeFromParent(); intake.traverse(m => m.geometry?.dispose()); }
      intake = group(part.intake); carbs = makeIntake(intake, cur, mats.carb);
      applyGas();
    },
    setThrottle(t) { gas = Math.min(1, Math.max(0, t)); applyGas(); },
    setXray(on) {
      if (on !== xray) {
        xray = on;
        for (const m of ghosts) {
          m.opacity = on ? .13 : 1; m.transparent = on || !!m.userData.clear; m.depthWrite = !on; m.needsUpdate = true;
        }
        for (const m of shell) m.castShadow = !on && !m.material.userData.clear;
      }
      refresh();
    },
    setExplode(e) {
      ex = Math.min(1, Math.max(0, e));
      for (const k in part) part[k].position.copy(offsets[k]).multiplyScalar(ex);
      refresh();
    },
    update(d) {
      theta = (theta + d) % (2 * TAU); if (theta < 0) theta += 2 * TAU;
      pumpA = (pumpA + d * PUL.crank / PUL.pump) % TAU; altA = (altA + d * PUL.crank / PUL.alt) % TAU;
      posePublic(); if (inside()) poseInner();
    }
  };
  api.setCarb('dcoe'); refresh();
  return api;
}

/* ---------- blok ---------- */
function makeBlock(p, b, S) {
  const L = 3.9, out = [[.64, 2.15], [.64, 1.95], [.57, 1.88], [.57, 1.02], [.66, .86], [.85, .5], [.85, -.5]];
  const inn = [[.7, -.5], [.7, .42], [.52, .64]];
  // plášť s dutinou klikové skříně, čela a přepážky hlavních ložisek
  add(p, extrude(poly([...out, ...inn, ...[...inn].reverse().map(([z, y]) => [-z, y]), ...[...out].reverse().map(([z, y]) => [-z, y])]), L - .2, 0, 'x'), b, -L / 2 + .1);
  for (const x of [-1.95, 1.79]) add(p, extrude(mirror(out), .16, .02, 'x'), b, x);
  for (const x of [-.9, 0, .9]) add(p, extrude(poly([[.7, -.3], [.7, .42], [.5, .64], [-.5, .64], [-.7, .42], [-.7, -.3]]), .18, 0, 'x'), b, x - .09);
  // válce: vnější vyklenutí a vložky
  for (const x of X) {
    for (const s of [1, -1]) add(p, cyl(.47, 1.0, 'y', .47, 32), b, x, 1.42, s * .19);
    add(p, new THREE.CylinderGeometry(.42, .42, 1.5, 36, 1, true), b, x, 1.4, 0);
    add(p, cyl(.4, .006, 'y', .4, 40), S.dark, x, 2.183, 0);
    add(p, turned([[.4, 0], [.435, 0], [.435, .012], [.4, .012], [.4, 0]], 'y'), S.steel, x, 2.178, 0);
  }
  // těsnění hlavy
  add(p, extrude(rrect(3.88, 1.34, .08), .03, .004, 'y'), S.gasket, 0, 2.15, 0);
  // sedlo vany a šrouby příruby
  for (const s of [1, -1]) {
    add(p, box(3.86, .1, .09, .03, .015), b, 0, -.45, s * .87);
    add(p, box(3.86, .08, .06, .025, .015), b, 0, .5, s * .835);
    for (let i = 0; i < 9; i++) hex(p, -1.76 + i * .44, -.4, s * .875, 'y', 1, .034, S.steel);
    // svislá žebra skříně
    for (let i = 0; i < 9; i++) if (s < 0 || Math.abs(-1.8 + i * .45 + 1.2) > .3) add(p, box(.05, .86, .05, .02, .012), b, -1.8 + i * .45, .03, s * .86);
    // žebra mezi válci
    for (const x of [-1.86, -.9, 0, .9, 1.86]) add(p, box(.07, .92, .09, .025, .015), b, x, 1.42, s * .6);
    // zátky vodního prostoru
    for (const x of X) {
      add(p, cyl(.2, .03, 'z', .2, 32), b, x, 1.42, s * .665);
      add(p, turned([[0, 0], [.16, 0], [.16, .022], [.135, .022], [.125, .006], [0, .006]], 'z'), S.plug, x, 1.42, s * .678, s < 0 ? PI : 0);
    }
    for (const x of [-1.6, -.9, 0, .9, 1.6]) hex(p, x, .66, s * .77, 'z', s, .036, S.steel);
  }
  // zadní uložení hřídele
  add(p, turned([[.3, 0], [.44, 0], [.44, .035], [.3, .035]]), b, 1.94);
  // držák motoru na straně sání, na straně výfuku jen dosedací plocha
  const m = group(p, .5, .02, 0);
  add(m, box(.72, .5, .07, .08), b, 0, 0, .9);
  for (const x of [-.27, .27]) for (const y of [-.16, .16]) hex(m, x, y, .935, 'z', 1, .042, S.steel);
  for (const x of [-.12, .12]) add(m, extrude(poly([[-.9, .2], [-.9, -.2], [-1.32, -.2], [-1.32, -.12]]), .06, .012, 'x'), b, x - .03, 0, 0);
  add(m, extrude(rrect(.44, .4, .08, 0, -1.28), .06, .015, 'y'), b, 0, -.24, 0);
  add(m, turned([[0, -.24], [.17, -.24], [.19, -.2], [.16, -.12], [.19, -.04], [.17, 0], [0, 0]], 'y'), M('rubber'), 0, -.23, 1.3);
  add(m, cyl(.2, .03), M('steel'), 0, -.48, 1.3); add(m, cyl(.045, .16), M('steel'), 0, -.56, 1.3);
  hex(m, 0, -.18, 1.32, 'y', 1, .055, M('steel'));
  add(p, box(.7, .46, .05, .08), b, .5, .02, -.885);
  for (const x of [.24, .76]) for (const y of [-.13, .17]) hex(p, x, y, -.91, 'z', -1, .038, S.steel);
  // olejový filtr
  const f = group(p, -1.2, .35, .8);
  add(f, cyl(.27, .12, 'z'), b, 0, 0, .06);
  add(f, turned([[0, .12], [.2, .12], [.235, .14], [.245, .16], [.245, .2], [.23, .21], [.23, .56], [.2, .61], [.1, .62], [0, .62]], 'z'), M('enamelBlue'));
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; add(f, box(.03, .035, .12, .012, .008), M('enamelBlue'), Math.cos(a) * .222, Math.sin(a) * .222, .54, 0, 0, a); }
  add(f, box(.3, .13, .008, .02, .002), M('polished'), 0, .0, .622);
  // olejová měrka
  add(p, cyl(.05, .12, 'y'), S.steel, 1.62, .6, .8);
  add(p, tube([[1.62, .55, .8], [1.62, 1.0, .82], [1.64, 1.5, .85], [1.66, 1.92, .92]], .026, 30, 10), M('steel'));
  add(p, box(.12, .04, .06, .01), M('steel'), 1.62, 1.3, .8); add(p, box(.05, .04, .26, .01), M('steel'), 1.62, 1.3, .7);
  add(p, cyl(.04, .09), M('enamelYellow'), 1.662, 1.95, .925);
  add(p, new THREE.TorusGeometry(.065, .015, 10, 28), M('enamelYellow'), 1.664, 2.055, .93, 0, .4);
  // startér zabírající do věnce setrvačníku
  const st = group(p, 0, .7, 1.22);
  add(st, turned([[0, .95], [.17, .95], [.2, .99], [.2, 1.62], [.23, 1.62], [.23, 1.7], [.2, 1.78], [.14, 1.93], [0, 1.93]]), M('black'));
  add(st, turned([[.2, 1.05], [.206, 1.05], [.206, 1.1], [.2, 1.1]]), M('steel'));
  add(st, cyl(.1, .5, 'x'), M('steel'), 1.42, -.25, -.04); add(st, box(.36, .12, .12, .03), M('black'), 1.5, -.16, -.02);
  for (const z of [-.04, .03]) add(st, cyl(.02, .08, 'x', .02, 10), M('brass'), 1.14, -.25, z);
  add(st, cyl(.04, .1, 'x'), M('steel'), 1.97); add(st, cyl(.1, .09, 'x', .1, 14), M('steel'), 2.05);
  add(p, extrude(hull([[-.62, .62, .14], [-1.22, .7, .25]]), .07, .015, 'x'), b, 1.7);
  add(p, box(.12, .1, .36, .02), b, 1.12, .66, .86);
}

/* ---------- olejová vana ---------- */
function makeSump(p, S) {
  const m = S.sump, o = [[-1.86, -.5], [-1.86, -1.1], [-1.76, -1.2], [.3, -1.2], [.72, -.9], [1.86, -.86], [1.86, -.5]];
  const inn = [[1.8, -.5], [1.8, -.81], [.7, -.84], [.27, -1.14], [-1.74, -1.14], [-1.8, -1.08], [-1.8, -.5]];
  add(p, extrude(poly([...o, ...inn]), 1.44, 0), m, 0, 0, -.72);
  for (const z of [.68, -.76]) add(p, extrude(poly(o), .08, .02), m, 0, 0, z);
  const rim = rrect(3.84, 1.78, .08); rim.holes.push(rrect(3.5, 1.38, .06));
  add(p, extrude(rim, .07, .012, 'y'), m, 0, -.572, 0);
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) hex(p, -1.76 + i * .44, -.572, s * .83, 'y', -1, .034, S.steel);
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) add(p, box(1.9 - i * .01, .035, .07, .012, .01), m, -.74 - i * .015, -.68 - i * .085, s * .785);
  for (let i = 0; i < 9; i++) add(p, box(1.9, .1, .035, .015, .01), m, -.78, -1.22, -.6 + i * .15);
  add(p, box(.36, .28, .06, .06), m, .6, -.72, .75);
  add(p, cyl(.09, .05, 'z'), S.steel, .6, -.72, .8); hex(p, .6, -.72, .82, 'z', 1, .06, M('brass'));
}

/* ---------- hlava ---------- */
function makeHead(p, h, S) {
  const L = 3.9, w = .7;
  // kanály pro vačkové hřídele jsou shora otevřené, uzavírají je čela
  const side = [[0, 3.05], [.15, 3.05], [.15, 2.92], [.2, 2.72], [.62, 2.72], [.66, 2.8], [.66, 3.05], [w, 3.05], [w, 2.34], [.66, 2.3], [.66, 2.18]];
  add(p, extrude(mirror(side), L - .2, 0, 'x'), h, -L / 2 + .1);
  const end = [[w, 3.05], [w, 2.34], [.66, 2.3], [.66, 2.18]];
  for (const x of [-1.95, 1.79]) add(p, extrude(mirror(end), .16, .02, 'x'), h, x);
  // údolí svíček
  add(p, box(3.86, .036, .278, .01, .004), h, 0, 3.062, 0);
  for (const x of X) {
    add(p, turned([[.085, 0], [.115, 0], [.115, .004], [.085, .004], [.085, 0]], 'y'), S.steel, x, 3.078, 0); add(p, cyl(.085, .003), S.dark, x, 3.08, 0);
    add(p, cyl(.385, .006, 'y', .385, 40), S.dark, x, 2.179, 0);
    // výfukové a sací příruby s otvory
    add(p, extrude(holes(rrect(.66, .5, .16), [[0, 0, .17]]), .08, .015, 'z', 10), h, x, 2.5, -.76);
    add(p, cyl(.17, .004, 'z'), S.dark, x, 2.5, -.704);
    add(p, extrude(holes(rrect(.64, .48, .16), [[0, 0, .2]]), .04, .008, 'z', 10), h, x, 2.62, .68);
    add(p, cyl(.2, .004, 'z'), S.dark, x, 2.62, .702);
  }
  // ložiska vaček
  for (const x of [-1.62, -.9, 0, .9, 1.62]) for (const s of [1, -1]) {
    add(p, box(.14, .4, .44, .02, .01), h, x, 2.86, s * .43);
    for (const d of [-.16, .16]) hex(p, x, 3.06, s * .43 + d, 'y', 1, .028, S.steel);
  }
  // odlévaná žebra, šrouby a čelní zátky
  for (const s of [1, -1]) {
    for (const y of [2.93, 2.99]) add(p, box(3.8, .025, .05, .01, .008), h, 0, y, s * .7);
    for (const x of [-1.83, -.9, 0, .9, 1.83]) {
      add(p, box(.06, .5, .05, .02, .012), h, x, 2.6, s * .7);
      if (Math.abs(x) < 1) hex(p, x + (s > 0 ? .0 : 0), 2.3, s * .66, 'z', s, .036, S.steel);
    }
  }
  add(p, cyl(.2, .02, 'x'), h, 1.95, 2.55, -.25); add(p, cyl(.15, .03, 'x'), S.plug, 1.955, 2.55, -.25);
  add(p, cyl(.2, .02, 'x'), h, 1.95, 2.55, .25); add(p, cyl(.15, .03, 'x'), S.plug, 1.955, 2.55, .25);
  // termostat s hrdlem hadice
  const t = group(p, -1.79, 2.42, 0);
  add(t, cyl(.15, .1, 'z'), h, 0, 0, .74); add(t, turned([[0, 0], [.17, 0], [.17, .04], [.13, .1], [0, .14]], 'z'), S.steel, 0, 0, .79);
  add(t, tube([[0, 0, .84], [-.02, 0, .95], [-.12, 0, 1.02], [-.3, 0, 1.03]], .085, 24, 18), S.steel);
  add(t, cyl(.1, .22, 'x'), M('rubber'), -.32, 0, 1.03); add(t, cyl(.107, .04, 'x'), M('steel'), -.29, 0, 1.03);
}

/* ---------- víka vaček ---------- */
function makeCovers(p, c, S) {
  for (const s of [1, -1]) {
    const q = pts => poly(pts.map(([z, y]) => [-s * z, y]));
    add(p, extrude(q([[.145, 3.05], [.145, 3.38], [.165, 3.43], [.21, 3.46], [.41, 3.46], [.46, 3.44], [.67, 3.22], [.695, 3.16], [.695, 3.05]]), 3.86, .035, 'x', 12), c, -1.93);
    add(p, extrude(q([[.142, 3.05], [.142, 3.1], [.715, 3.1], [.715, 3.05]]), 3.88, .01, 'x'), c, -1.94);
    // podélná žebra s broušenými hřbety a šrouby mezi nimi
    for (const z of [.2, .26, .36, .42]) {
      add(p, box(3.5, .05, .022, .01, .004), c, 0, 3.475, s * z);
      add(p, box(3.46, .006, .016, .002, .001), S.trim, 0, 3.501, s * z);
    }
    for (const x of [-1.75, -.9, 0, .9, 1.75]) {
      if (s < 0 && x === .9) continue;
      add(p, cyl(.07, .05), c, x, 3.47, s * .31);
      add(p, turned([[0, 0], [.06, 0], [.06, .012], [.042, .012], [.042, .045], [.02, .062], [0, .065]], 'y', 20), S.trim, x, 3.495, s * .31);
    }
  }
  // olejové víčko
  const f = group(p, .9, 3.45, -.31);
  add(f, cyl(.16, .08), c, 0, .03, 0);
  add(f, turned([[0, .07], [.15, .07], [.165, .085], [.165, .14], [.14, .165], [0, .165]], 'y'), S.trim);
  for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; add(f, cyl(.014, .06, 'y', .014, 8), S.trim, Math.cos(a) * .165, .113, Math.sin(a) * .165); }
  add(f, box(.2, .05, .05, .02), S.trim, 0, .18, 0);
  // nápis na šikmé ploše sacího víka
  const l = label(p, 'DOHC 1600', 1.75, .225, '#eceef0', 0, 3.336, .5715, -Math.atan2(.21, .22));
  l.material.userData.clear = true;
  return l.material;
}

/* ---------- čelo motoru ---------- */
function makeFront(p, S) {
  const f = S.front, Y = r => [[0, 0, r[0]], [CAM_Z, CAM_Y, r[1]], [-CAM_Z, CAM_Y, r[1]]];
  add(p, extrude(hull(Y([.5, .3])), .06, .015, 'x'), f, -2.01);
  add(p, extrude(hull(Y([.44, .24])), .14, .03, 'x'), f, -2.13);
  hull(Y([.47, .27])).getSpacedPoints(18).slice(0, 18).forEach(q => hex(p, -2.01, q.y, -q.x, 'x', -1, .03, S.steel));
  for (const s of [1, -1]) {
    add(p, cyl(.2, .03, 'x', .2, 40), f, -2.135, CAM_Y, s * CAM_Z); add(p, cyl(.15, .02, 'x', .15, 40), S.trim, -2.155, CAM_Y, s * CAM_Z);
    for (let i = 0; i < 3; i++) hex(p, -2.162, CAM_Y + Math.cos(i * 2.09) * .1, s * CAM_Z + Math.sin(i * 2.09) * .1, 'x', -1, .018, S.steel);
    const rib = add(p, box(.04, .95, .04, .015, .01), f, -2.13, 2.42, s * .27); rib.rotation.x = s * .16;
  }
  add(p, box(.04, .95, .04, .015, .01), f, -2.13, 2.5, 0);
  add(p, turned([[.13, 0], [.3, 0], [.3, .02], [.26, .035], [.13, .035]]), f, -2.165);
  // vodní pumpa
  const w = group(p, 0, PUMP[0], PUMP[1]);
  add(w, turned([[0, -2.21], [.09, -2.21], [.1, -2.18], [.25, -2.17], [.29, -2.15], [.29, -2.1], [0, -2.1]]), f);
  for (let i = 0; i < 5; i++) hex(w, -2.165, Math.cos(i * 1.257) * .23, Math.sin(i * 1.257) * .23, 'x', -1, .028, S.steel);
  // řemenice
  const mk = (y, z) => live(group(p, -2.32, y, z)), spin = { crank: mk(0, 0), pump: mk(...PUMP), alt: mk(...ALT) };
  const c = spin.crank;
  add(c, pulley(PUL.crank, .15), M('darksteel')); add(c, turned([[0, -.13], [.1, -.13], [.13, -.1], [.13, .15], [0, .15]]), M('steel'));
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; add(c, cyl(.055, .006, 'x', .055, 20), M('dark'), -.077, Math.cos(a) * .27, Math.sin(a) * .27); }
  hex(c, -.13, 0, 0, 'x', -1, .075, M('steel')); add(c, box(.01, .1, .02, .003, .002), M('enamelYellow'), -.077, .39, 0);
  const u = spin.pump;
  add(u, pulley(PUL.pump), M('steel')); add(u, turned([[0, -.1], [.1, -.1], [.1, .12], [0, .12]]), M('steel'));
  for (let i = 0; i < 4; i++) { const a = i / 4 * TAU; hex(u, -.07, Math.cos(a) * .16, Math.sin(a) * .16, 'x', -1, .032, M('darksteel')); }
  for (let i = 0; i < 4; i++) { const a = (i + .5) / 4 * TAU; add(u, cyl(.045, .006, 'x', .045, 20), M('dark'), -.071, Math.cos(a) * .19, Math.sin(a) * .19); }
  const v = spin.alt;
  add(v, pulley(PUL.alt), M('steel')); hex(v, -.07, 0, 0, 'x', -1, .06, M('darksteel'));
  add(v, cyl(.04, .3, 'x'), M('steel'), .1);
  add(v, cyl(.29, .015, 'x', .29, 40), M('darksteel'), .1);
  for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; add(v, box(.045, .1, .012, .004, .003), M('darksteel'), .125, Math.cos(a) * .24, Math.sin(a) * .24, a + .5); }
  // klínový řemen
  const loop = d => hull([[0, 0, PUL.crank + d], [-PUMP[1], PUMP[0], PUL.pump + d], [-ALT[1], ALT[0], PUL.alt + d]]);
  const belt = loop(.022); belt.holes.push(loop(-.035));
  add(p, extrude(belt, .075, .012, 'x'), M('rubber'), -2.3575);
  // alternátor
  const a = group(p, 0, ALT[0], ALT[1]), al = M('alu'), dk = M('dark');
  add(a, turned([[0, -2.14], [.2, -2.14], [.33, -2.09], [.355, -2.05], [.355, -1.88], [0, -1.88]]), al);
  add(a, cyl(.335, .2, 'x', .335, 48), M('darksteel'), -1.79);
  add(a, turned([[0, -1.71], [.355, -1.71], [.355, -1.52], [.32, -1.45], [.2, -1.42], [0, -1.42]]), al);
  for (let i = 0; i < 16; i++) {
    const t = i / 16 * TAU, y = Math.cos(t), z = Math.sin(t);
    for (const x of [-1.985, -1.59]) add(a, box(.11, .012, .05, .005, .003), dk, x, y * .353, z * .353, t);
    add(a, box(.03, .1, .05, .005, .003), dk, -2.112, y * .265, z * .265, t);
    if (i % 4 === 1) hex(a, -2.07, y * .33, z * .33, 'x', -1, .022, M('steel'));
  }
  for (const [y, z] of [[.12, .1], [-.05, .16]]) { add(a, cyl(.03, .1, 'x', .03, 12), M('brass'), -1.38, y, z); add(a, cyl(.05, .05, 'x', .05, 6), M('plastic'), -1.41, y, z); }
  // držáky alternátoru: spodní čep a horní napínací vzpěra
  for (const x of [-2.02, -1.6]) {
    add(p, extrude(hull([[-ALT[1], ALT[0] - .36, .085], [-.62, .84, .13]]), .06, .012, 'x'), al, x);
    add(p, cyl(.09, .06, 'x'), al, x + .1, ALT[0] - .36, ALT[1]); add(p, box(.08, .1, .1, .02), al, x + .1, ALT[0] - .33, ALT[1]);
  }
  add(p, cyl(.035, .62, 'x'), M('steel'), -1.76, ALT[0] - .36, ALT[1]); hex(p, -2.07, ALT[0] - .36, ALT[1], 'x', -1, .05, M('steel'));
  add(p, extrude(hull([[-ALT[1], ALT[0] + .4, .06], [-.56, 1.92, .07]]), .035, .008, 'x'), M('steel'), -2.06);
  add(p, box(.08, .12, .1, .02), al, -2.0, ALT[0] + .37, ALT[1]);
  hex(p, -2.06, ALT[0] + .4, ALT[1], 'x', -1, .04, M('steel')); hex(p, -2.06, 1.92, .56, 'x', -1, .04, M('steel'));
  Object.values(spin).forEach(bake);
  return spin;
}
/** Rozvodový řetěz s koly – vidět jen v rentgenu a v rozloženém stavu. */
function makeChain(p) {
  const loop = d => hull([[0, 0, .13 + d], [CAM_Z, CAM_Y, .24 + d], [-CAM_Z, CAM_Y, .24 + d]]), c = loop(.018);
  c.holes.push(loop(-.012));
  add(p, extrude(c, .06, .008, 'x'), M('bronze'), -2.08);
  bake(p);
}

/* ---------- setrvačník ---------- */
function makeFlywheel(p) {
  add(p, turned([[0, 1.995], [.5, 1.995], [.56, 2.03], [1.1, 2.03], [1.14, 2.0], [1.24, 2.0], [1.24, 2.17], [1.2, 2.2], [0, 2.2]], 'x', 80), M('steel'));
  const n = 116, pts = [];
  for (let i = 0; i < n; i++) for (const [k, r] of [[0, 1.255], [.25, 1.255], [.4, 1.305], [.68, 1.305], [.84, 1.255]]) { const a = (i + k) / n * TAU; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const ring = poly(pts); holes(ring, [[0, 0, 1.2]]);
  add(p, extrude(ring, .1, 0, 'x', 40), M('steel'), 2.01);
  // přítlačný kotouč spojky s membránovou pružinou
  add(p, turned([[.5, 2.2], [1.08, 2.2], [1.08, 2.225], [.93, 2.225], [.9, 2.36], [.84, 2.4], [.6, 2.42], [.52, 2.42], [.5, 2.4]], 'x', 64), M('alu'));
  add(p, turned([[.17, 2.2], [.54, 2.2], [.54, 2.37], [.2, 2.42], [.17, 2.41]], 'x', 48), M('steel'));
  for (let i = 0; i < 18; i++) { const a = i / 18 * TAU; add(p, box(.006, .27, .014, .003, .001), M('dark'), 2.402, Math.cos(a) * .345, Math.sin(a) * .345, a).rotation.set(a, 0, 0); }
  add(p, cyl(.17, .1, 'x'), M('dark'), 2.3);
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; hex(p, 2.225, Math.cos(a) * 1.0, Math.sin(a) * 1.0, 'x', 1, .036, M('steel')); hex(p, 2.41, Math.cos(a) * .7, Math.sin(a) * .7, 'x', 1, .025, M('darksteel')); }
}

/* ---------- vnitřní díly ---------- */
function makeCrank(p) {
  const s = M('steel'), d = M('iron');
  for (const x of [-1.8, -.9, 0, .9, 1.8]) add(p, cyl(.2, .26, 'x', .2, 40), s, x);
  X.forEach((x, i) => {
    const t = group(p, x); t.rotation.x = THROW[i];
    add(t, cyl(.19, .36, 'x', .19, 40), s, 0, R, 0);
    for (const q of [-1, 1]) {
      add(t, extrude(hull([[0, R, .245], [0, 0, .28]]), .14, .02, 'x', 20), d, q * .25 - .07);
      const w = new THREE.Shape(); w.moveTo(.3, .12); w.lineTo(-.3, .12); w.absarc(0, 0, .56, PI + .12, TAU - .12); w.closePath();
      add(t, extrude(w, .12, .02, 'x', 24), d, q * .25 - .06);
    }
  });
  add(p, turned([[0, -2.3], [.1, -2.3], [.1, -2.0], [.16, -2.0], [.16, -1.92], [0, -1.92]]), s);
  add(p, cyl(.12, .05, 'x', .12, 20), s, -2.05);
  add(p, turned([[0, 1.9], [.29, 1.9], [.29, 1.985], [0, 1.985]]), s);
}
function pistonProto() {
  const p = new THREE.Group();
  add(p, turned([[0, .2], [.32, .2], [.33, -.24], [.385, -.24], [.39, .1], [.39, .12], [.37, .12], [.37, .15], [.39, .15], [.39, .18], [.37, .18], [.37, .205], [.39, .205], [.39, .245], [.37, .245], [.37, .27], [.39, .27], [.39, .325], [.375, .34], [.3, .34], [.28, .325], [0, .325]], 'y', 36), M('alu'));
  for (const y of [.122, .182, .247]) add(p, turned([[.36, 0], [.397, 0], [.397, .022], [.36, .022]], 'y'), M('darksteel'), 0, y, 0);
  add(p, cyl(.095, .74, 'x', .095, 28), M('steel'));
  return p;
}
function rodProto() {
  const p = new THREE.Group(), d = M('iron'), s = M('steel');
  const eye = (r, q, w) => turned([[r, -w / 2], [q, -w / 2], [q, w / 2], [r, w / 2], [r, -w / 2]]);
  add(p, eye(.19, .275, .3), d); add(p, eye(.095, .16, .28), d, 0, ROD, 0);
  add(p, extrude(poly([[-.13, .2], [.13, .2], [.075, 1.22], [-.075, 1.22]]), .05, .008, 'x'), d, -.025);
  for (const k of [-1, 1]) {
    add(p, extrude(poly([[k * .09, .22], [k * .14, .2], [k * .085, 1.23], [k * .05, 1.23]]), .15, .012, 'x'), d, -.075);
    add(p, box(.24, .24, .1, .03, .012), d, 0, 0, k * .27);
    add(p, cyl(.035, .36, 'y', .035, 14), s, 0, 0, k * .275); add(p, cyl(.05, .05, 'y', .05, 6), s, 0, -.15, k * .275);
  }
  return p;
}
function valveProto() {
  const p = new THREE.Group();
  add(p, lathe([[0, -.03], [.16, -.03], [.165, -.02], [.165, -.005], [.13, .02], [.06, .05], [.03, .1], [.024, .16], [.024, .62], [0, .62]], 'y', 32), M('steel'));
  add(p, turned([[0, .62], [.1, .62], [.1, .6], [.128, .6], [.128, .716], [.12, .725], [0, .725]], 'y', 36), M('steel'));
  return p;
}
function springProto() {
  const p = new THREE.Group(), pts = [];
  for (let i = 0; i <= 72; i++) { const t = i / 72, a = t * TAU * 5.5; pts.push([Math.cos(a) * .088, .012 + t * .276, Math.sin(a) * .088]); }
  add(p, tube(pts, .012, 110, 5), M('steel'));
  return p;
}
function makeCam(p, s) {
  const c = live(group(p, 0, CAM_Y, s * CAM_Z)), st = M('steel');
  add(c, cyl(.085, 3.86, 'x', .085, 28), st, -.02);
  for (const x of [-1.62, -.9, 0, .9, 1.62]) add(c, cyl(.115, .16, 'x', .115, 32), st, x);
  X.forEach((x, i) => {
    // vačka míří na zdvihátko právě ve svém středu časování
    const b = PI + s * TILT - (FIRE[i] + (s > 0 ? IN_C : EX_C)) / 2;
    add(c, extrude(hull([[0, 0, LOBE.base], [-Math.sin(b) * LOBE.d, Math.cos(b) * LOBE.d, LOBE.nose]]), .2, .012, 'x'), st, x - .1);
  });
  const n = 32, pts = [];
  for (let i = 0; i < n * 2; i++) { const a = i / n * PI, r = i % 2 ? .245 : .222; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const w = poly(pts); holes(w, [0, 1, 2, 3, 4].map(i => [Math.cos(i * 1.257) * .14, Math.sin(i * 1.257) * .14, .042]));
  add(c, extrude(w, .045, .004, 'x', 10), M('darksteel'), -2.0725); add(c, cyl(.07, .05, 'x', .07, 6), st, -2.09); add(c, cyl(.075, .16, 'x'), st, -1.99);
  bake(c);
  return c;
}

/* ---------- sací potrubí s karburátory ---------- */
function makeIntake(p, cur, mat) {
  const id = cur.id, m = M('alu'), st = M('steel'), gasket = M('dark'), list = [];
  const run = (pts, r = .235) => add(p, tube(pts, r, 32, 24), m);
  for (const x of X) {
    add(p, extrude(rrect(.64, .48, .16), .02, 0, 'z', 6), gasket, x, 2.62, .72);
    add(p, extrude(rrect(.66, .5, .16), .07, .015, 'z', 6), m, x, 2.62, .735);
    for (const s of [-1, 1]) hex(p, x + s * .265, 2.62 + s * .17, .805, 'z', 1, .036, st);
  }
  const put = (x, y, z) => {
    const c = build(cur, mat); c.g.position.set(x, y, z); p.add(c.g); list.push(c);
    c.parts.forEach(q => { q.o.userData.live = false; }); c.pistons?.forEach(live);
  };
  if (cur.count === 2) {
    const fy = id === 'idf' ? 3.1 : 2.72, fz = id === 'idf' ? 1.5 : 1.28;
    for (const c of [-.9, .9]) {
      if (id === 'idf') {
        for (const d of [-.45, .45]) run([[c + d, 2.62, .74], [c + d, 2.62, 1.05], [c + d, 2.72, 1.36], [c + d, 2.93, 1.49], [c + d, 3.06, 1.5]]);
        add(p, extrude(rrect(1.61, .68, .3, c, -fz), .07, .02, 'y', 10), m, 0, fy - .085, 0);
        add(p, extrude(rrect(1.6, .67, .3, c, -fz), .015, 0, 'y', 10), gasket, 0, fy - .015, 0);
        add(p, cyl(.09, .9, 'x'), m, c, 2.68, 1.22);
      } else {
        for (const d of [-.45, .45]) {
          if (id === 'su') run([[c + d, 2.62, .74], [c + d * .96, 2.63, .88], [c + d * .5, 2.69, 1.06], [c + d * .06, 2.72, 1.26]], .215);
          else run([[c + d, 2.62, .74], [c + d, 2.64, .9], [c + d, 2.7, 1.1], [c + d, 2.72, 1.24]], .255);
        }
        const [w, h, r] = id === 'su' ? [.98, .62, .22] : [1.62, .66, .32];
        add(p, extrude(rrect(w, h, r), .07, .02, 'z', 10), m, c, fy, fz - .085); add(p, extrude(rrect(w - .01, h - .01, r), .015, 0, 'z', 10), gasket, c, fy, fz - .015);
        if (id === 'dcoe') add(p, cyl(.08, .9, 'x'), m, c, 2.68, 1.0);
      }
      put(c, fy, fz);
    }
    // táhlo spojuje hřídele obou karburátorů, páka zůstává jen na posledním
    const [len, y, z] = id === 'idf' ? [.34, 3.28, 1.5] : id === 'su' ? [.86, 2.72, 1.48] : [.1, 2.72, 1.44];
    add(p, cyl(.04, len, 'x'), st, 0, y, z);
    for (const s of [-1, 1]) add(p, cyl(.055, .04, 'x'), M('brass'), s * (len / 2 - .02), y, z);
  } else {
    const big = id === 'holley', zc = big ? 2.3 : 1.55, w = big ? 1.62 : 1.34, d = big ? 1.5 : .84, y0 = 2.68;
    add(p, extrude(rrect(w, d, .22, 0, -zc), .34, .06, 'y', 8), m, 0, y0, 0);
    add(p, extrude(rrect(big ? 1.46 : 1.16, big ? 1.44 : .7, .16, 0, -zc), .08, .015, 'y', 8), m, 0, y0 + .33, 0);
    add(p, extrude(rrect(big ? 1.45 : 1.15, big ? 1.43 : .69, .16, 0, -zc), .012, 0, 'y', 8), gasket, 0, y0 + .408, 0);
    for (let i = 0; i < 5; i++) add(p, box(w * .8, .06, .03, .01, .008), m, 0, y0 - .01, zc - d * .36 + i * d * .18);
    for (const s of [-1, 1]) {
      if (big) {
        run([[s * 1.35, 2.62, .74], [s * 1.35, 2.62, 1.05], [s * 1.28, 2.7, 1.5], [s * 1.0, 2.83, 1.9], [s * .62, 2.85, 2.08]], .2);
        run([[s * .45, 2.62, .74], [s * .45, 2.63, 1.0], [s * .43, 2.76, 1.35], [s * .4, 2.85, 1.7]], .2);
      } else {
        run([[s * 1.35, 2.62, .74], [s * 1.35, 2.62, .95], [s * 1.24, 2.67, 1.25], [s * .95, 2.8, 1.47], [s * .5, 2.84, 1.53]], .19);
        run([[s * .45, 2.62, .74], [s * .45, 2.64, .9], [s * .42, 2.76, 1.1], [s * .38, 2.84, 1.35]], .19);
      }
    }
    put(0, y0 + .42, zc);
  }
  // páky by se mezi dvojicí srazily
  for (const c of list.slice(0, -1)) for (const f of c.flaps) if (f.o.userData.lever) { f.o.removeFromParent(); f.o.traverse(o => o.geometry?.dispose()); }
  bake(p);
  return list;
}
