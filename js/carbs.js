// Procedurální modely karburátorů. Příruba leží v počátku; horizontální typy
// sají ve směru +z, spádové ve směru +y.
import { THREE, M, add, group, cyl, rrect, holes, extrude, box, lathe, tube, bolt, bake } from './kit.js';

/* ---------- společné díly ---------- */
const pipe = (ri, ro, len) => lathe([[ri, 0], [ro, 0], [ro, len], [ri, len], [ri, 0]]);
const horn = (r, len) => {                             // hladký trychtýř s ohrnutým okrajem
  const out = [[r, 0], [r + .035, 0]], inn = [];
  for (let i = 0; i <= 14; i++) { const t = i / 14, f = .15 * t ** 3.2; out.push([r + .035 + f, len * t * .97]); inn.unshift([r + f, len * t * .98]); }
  return lathe([...out, [r + .2, len * .985], [r + .19, len + .015], [r + .16, len + .012], ...inn, [r, 0]]);
};
const venturi = (r, len) => lathe([[r, 0], [r * .8, len * .4], [r * .78, len * .55], [r, len], [r + .004, len], [r + .004, 0]]);

/** Jedno hrdlo podél +y: difuzor, zesilovač směsi a klapka. */
function bore(ctx, parent, x, z, r, len, flap = .16, order = 1) {
  const g = group(parent, x, 0, z);
  add(g, venturi(r, len * .55), M('polished'), 0, len * .3, 0);
  add(g, lathe([[r * .24, 0], [r * .34, .02], [r * .34, .13], [r * .24, .15], [r * .24, 0]]), M('brass'), 0, len * .62, 0);
  add(g, box(r * .74, .05, .035, .01, .005), M('brass'), r * .62, len * .62 + .07, 0);
  const s = group(g, 0, flap, 0);
  add(s, cyl(r * .97, .018), M('brass'));
  add(s, cyl(.03, r * 2.1, 'x'), M('steel'));
  ctx.flaps.push({ o: s, order });
  return g;
}
function lever(ctx, parent, x, y, z, side, order = 1) {
  const s = group(parent, x, y, z); s.userData.lever = true;
  add(s, cyl(.045, .24, 'x'), M('steel'));
  add(s, box(.045, .42, .13, .02, .01), M('steel'), side * .1, .13, 0);
  add(s, new THREE.SphereGeometry(.05, 20, 14), M('brass'), side * .15, .29, 0);
  const coil = [];
  for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 8; coil.push([side * (-.06 + i / 60 * .13), Math.cos(a) * .085, Math.sin(a) * .085]); }
  add(s, tube(coil, .012, 140, 6), M('darksteel'));
  ctx.flaps.push({ o: s, order });
}
function mixture(parent, x, y, z, axis = 'z') {
  const g = group(parent, x, y, z);
  if (axis === 'x') g.rotation.y = Math.PI / 2;
  add(g, cyl(.024, .24, 'z'), M('steel'));
  add(g, cyl(.05, .05, 'z', .05, 16), M('brass'), 0, 0, .12);
  add(g, box(.078, .012, .02, .003, .002), M('dark'), 0, 0, .14);
  const c = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 10; c.push([Math.cos(a) * .042, Math.sin(a) * .042, -.03 + i / 40 * .12]); }
  add(g, tube(c, .008, 100, 5), M('steel'));
}
function banjo(parent, x, y, z, side = 1) {
  const g = group(parent, x, y, z);
  add(g, cyl(.11, .15, 'y'), M('brass'));
  add(g, cyl(.075, .1, 'y', .075, 6), M('steel'), 0, .12, 0);
  add(g, cyl(.045, .34, 'x'), M('brass'), side * .22, 0, 0);
  for (const i of [0, 1, 2]) add(g, cyl(.06, .03, 'x', .045), M('brass'), side * (.26 + i * .05), 0, 0);
}
/** Víčko s membránou a šrouby. */
function diaphragm(parent, mat, x, y, z, r, axis = 'z', sign = 1) {
  const g = group(parent, x, y, z);
  if (axis === 'x') g.rotation.y = sign * Math.PI / 2; else if (sign < 0) g.rotation.y = Math.PI;
  add(g, box(r * 1.9, r * 1.9, .07, r * .45), mat, 0, 0, .035);
  add(g, lathe([[r * .72, 0], [r * .66, .07], [r * .3, .13], [0, .14]], 'z'), mat, 0, 0, .06);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) bolt(g, a * r * .7, b * r * .7, .09, 'z', .036);
}
const layer = (w, d, r, list, h, bevel = .03) => extrude(holes(rrect(w, d, r), list.map(([x, z, q]) => [x, -z, q])), h, bevel, 'y');

/* ---------- horizontální Weber DCOE ---------- */
function dcoe(b) {
  const ctx = { flaps: [], parts: [], bores: [] }, g = ctx.g = new THREE.Group();
  const core = group(g); core.rotation.x = Math.PI / 2;               // lokální +y → globální +z
  const L = [[-.45, 0, .225], [.45, 0, .225]];
  add(core, layer(1.62, .66, .32, L, .11), b);
  for (const [x] of L) {
    add(core, pipe(.225, .315, .34), b, x, .1, 0);
    bore(ctx, core, x, 0, .225, 1.05);
    add(core, pipe(.225, .3, .2), b, x, .9, 0);
    ctx.bores.push({ p: [x, 0, 1.75], d: [0, 0, -1], r: .2, len: 1.7 });
  }
  add(core, layer(1.5, .86, .16, L, .56, .05), b, 0, .38, 0);
  add(core, layer(1.62, .72, .3, L, .07), b, 0, 1.06, 0);
  for (const x of [-.45, .45]) for (const s of [-1, 1]) { bolt(g, x + s * .29, s * .24, 1.16, 'z', .04); bolt(g, x + s * .29, -s * .27, .13, 'z', .045); }
  // přívod vzduchu
  const horns = group(g); ctx.parts.push({ o: horns, d: [0, 0, .8] });
  for (const x of [-.45, .45]) { const h = add(horns, horn(.225, .56), M('polished'), x, 0, 1.13); h.rotation.x = Math.PI / 2; }
  // víko plovákové komory s kontrolním víčkem trysek
  const lid = group(g); ctx.parts.push({ o: lid, d: [0, .8, 0] });
  add(lid, extrude(rrect(1.02, .74, .12, 0, -.7), .2, .04, 'y'), b, 0, .42, 0);
  add(lid, extrude(rrect(.8, .5, .2, 0, -.7), .1, .03, 'y'), b, 0, .6, 0);
  for (const x of [-.43, .43]) for (const z of [.42, .98]) bolt(lid, x, .65, z, 'y', .042);
  banjo(lid, .3, .77, .5, 1);
  const cap = group(lid, -.08, .69, .74); ctx.parts.push({ o: cap, d: [0, .5, 0] });
  add(cap, lathe([[.25, 0], [.25, .05], [.2, .1], [.07, .13], [.07, .2], [0, .2]]), M('polished'));
  add(cap, box(.32, .08, .035, .035, .01), M('brass'), 0, .22, 0);
  // hlavní a volnoběžné trysky pod víčkem
  const jets = group(g, 0, .44, .74); ctx.parts.push({ o: jets, d: [0, .55, 0] });
  for (const x of [-.18, .02]) { add(jets, cyl(.045, .3), M('brass'), x, 0, 0); add(jets, cyl(.065, .06, 'y', .065, 6), M('brass'), x, .13, 0); }
  // spodní víko a akcelerační pumpička
  add(g, lathe([[.34, 0], [.34, -.07], [.26, -.11], [0, -.11]]), b, 0, -.42, .68);
  for (let i = 0; i < 5; i++) bolt(g, Math.cos(i * 1.257) * .29, -.5, .68 + Math.sin(i * 1.257) * .29, 'y', .034);
  add(g, box(.3, .28, .3, .06), b, 0, .3, .24);
  add(g, cyl(.06, .1, 'y', .06, 6), M('brass'), 0, .47, .24);
  for (const x of [-.45, .45]) { mixture(g, x, .32, .24, 'x'); add(g, cyl(.05, .08, 'y', .05, 6), M('brass'), x + .16, .33, .3); }
  lever(ctx, g, .92, 0, .16, 1); add(g, cyl(.07, .12, 'x'), M('steel'), -.84, 0, .16);
  // průchozí hřídel mezi hrdly
  add(g, cyl(.032, 1.75, 'x'), M('steel'), 0, 0, .16);
  return ctx;
}

/* ---------- spádové typy ---------- */
function down(b, o) {
  const ctx = { flaps: [], parts: [], bores: [] }, g = ctx.g = new THREE.Group();
  const { L, w, d, bw = w, bd = d, bz = 0, h1 = .4, h2 = .55, h3 = .22 } = o, H = h1 + h2 + h3, r = .16;
  add(g, layer(w + .16, d + .06, .2, L, .1), b);
  add(g, layer(w, d, r, L, h1 - .06, .04), b, 0, .08, 0);
  add(g, layer(bw, bd, r, L.map(([x, z, q]) => [x, z - bz, q]), h2, .05), b, 0, h1, bz);
  L.forEach(([x, z, q], i) => { bore(ctx, g, x, z, q, H, .18, o.order?.[i] ?? 1); ctx.bores.push({ p: [x, H + .8, z], d: [0, -1, 0], r: q * .85, len: H + .8 }); });
  // odlitek: žebra, kanálky a zátky vývrtů na čelní i zadní stěně
  const fz = bz + bd / 2, rz = bz - bd / 2;
  for (const s of [-1, 1]) {
    add(g, cyl(.05, h2 * .82, 'y'), b, s * bw * .36, h1 + h2 / 2, fz);
    add(g, cyl(.055, .05, 'z'), M('brass'), s * bw * .36, h1 + h2 * .2, fz + .05);
    add(g, box(.05, h2 * .8, .08, .02, .015), b, s * bw * .22, h1 + h2 / 2, rz - .02);
  }
  add(g, cyl(.045, bw * .62, 'x'), b, 0, h1 + h2 * .84, fz + .005);
  const lid = ctx.lid = group(g, 0, h1 + h2, 0); ctx.parts.push({ o: lid, d: [0, .8, 0] });
  add(lid, layer(bw + .05, bd + .05, r, L.map(([x, z, q]) => [x, z - bz, q]), h3, .045), b, 0, .015, bz);
  for (const x of [-1, 1]) for (const z of [-1, 1]) bolt(lid, x * (bw / 2 - .1), h3 + .04, bz + z * (bd / 2 - .1), 'y', .042);
  for (const x of [-1, 1]) bolt(g, x * (w / 2 + .01), .13, 0, 'y', .05);
  ctx.H = H;
  return ctx;
}
function idf(b) {
  const L = [[-.45, 0, .22], [.45, 0, .22]];
  const c = down(b, { L, w: 1.45, d: .62, bd: .98, bz: .14, h1: .42, h2: .55, h3: .2 }), { g, lid } = c;
  const horns = group(lid, 0, .2, 0); c.parts.push({ o: horns, d: [0, .6, 0] });
  for (const [x] of L) add(horns, horn(.22, .5), M('polished'), x, 0, 0);
  banjo(lid, .28, .32, .42, 1);
  add(lid, cyl(.1, .12, 'y', .1, 6), M('brass'), -.28, .27, .44);
  diaphragm(g, b, 0, .68, .63, .23);
  for (const s of [-1, 1]) {
    add(g, cyl(.075, .16, 'x', .075, 6), M('brass'), s * .78, .74, .25);
    add(g, cyl(.05, .1, 'x', .05, 6), M('brass'), s * .78, .55, .4);
    mixture(g, s * .45, .27, .36);
  }
  lever(c, g, .82, .18, 0, 1); add(g, cyl(.032, 1.5, 'x'), M('steel'), 0, .18, 0);
  return c;
}
function ida(b) {
  const L = [[-.9, 0, .22], [0, 0, .22], [.9, 0, .22]];
  const c = down(b, { L, w: 2.4, d: .6, h1: .45, h2: .6, h3: .18 }), { g, lid } = c;
  const horns = group(lid, 0, .18, 0); c.parts.push({ o: horns, d: [0, .6, 0] });
  for (const [x] of L) add(horns, horn(.22, .85), M('polished'), x, 0, 0);
  for (const x of [-.45, .45]) {
    add(g, box(.62, .56, .5, .12, .05), b, x, .76, .45);
    add(lid, box(.68, .13, .54, .06, .03), b, x, .1, .45);
    bolt(lid, x - .24, .19, .62, 'y', .04); bolt(lid, x + .24, .19, .62, 'y', .04);
    banjo(lid, x, .25, .48, x > 0 ? 1 : -1);
    add(g, cyl(.09, .1, 'z', .09, 6), M('brass'), x, .66, .73);
  }
  for (const [x] of L) { mixture(g, x, .28, .36); add(g, cyl(.06, .12, 'z', .06, 6), M('brass'), x, .8, .34); }
  diaphragm(g, b, 0, .62, -.3, .2, 'z', -1);
  lever(c, g, 1.32, .18, 0, 1); add(g, cyl(.032, 2.5, 'x'), M('steel'), 0, .18, 0);
  return c;
}
/** Malý dvoustupňový karburátor: DGV a Jikov sdílejí stavbu, liší se výbavou. */
function twin(b, jikov) {
  const q = jikov ? [.14, .15] : [.16, .18], L = [[-.23, 0, q[0]], [.23, 0, q[1]]];
  const c = down(b, { L, w: .98, d: .62, bw: 1.02, bd: 1.08, bz: .2, h1: .34, h2: .5, h3: .2, order: [1, 2] }), { g, lid } = c;
  // vzduchové hrdlo se sytičem
  const top = group(lid, 0, .2, 0); c.parts.push({ o: top, d: [0, .5, 0] });
  const ring = holes(rrect(1.0, .54, .26), []); ring.holes.push(rrect(.9, .44, .21));
  add(top, extrude(ring, .24, .015, 'y'), b);
  for (const [x, , r] of jikov ? [L[0]] : L) { const f = add(top, cyl(r * 1.05, .014), M('brass'), x, .12, 0); f.rotation.x = 1.2; }
  add(top, cyl(.02, .98, 'x'), M('steel'), 0, .12, 0);
  for (const x of [-.4, .4]) bolt(lid, x, .25, .42, 'y', .04);
  banjo(lid, -.2, .28, .52, -1);
  if (jikov) {
    // automatický sytič, podtlaková komora 2. stupně a elektromagnet volnoběhu
    add(g, cyl(.27, .17, 'x'), M('plastic'), .62, .92, .1); add(g, cyl(.21, .1, 'x'), M('steel'), .74, .92, .1);
    add(g, box(.1, .09, .07, .01), M('plastic'), .83, .92, .1);
    add(g, lathe([[.24, 0], [.26, .04], [.26, .08], [.2, .2], [0, .22]], 'x'), M('chromate'), .54, .4, .38);
    add(g, tube([[.72, .4, .38], [.95, .42, .4], [.95, .15, .3], [.6, .06, .3]], .035, 40, 10), M('rubber'));
    add(g, cyl(.08, .3, 'z'), M('steel'), -.25, .55, .84); add(g, cyl(.05, .08, 'z'), M('plastic'), -.25, .55, 1.02);
    mixture(g, .1, .24, .38);
  } else {
    // vodou vyhřívaný automatický sytič
    add(g, cyl(.28, .2, 'x'), b, .62, .92, .1); add(g, cyl(.3, .05, 'x'), M('steel'), .73, .92, .1);
    add(g, cyl(.22, .18, 'x'), b, .83, .92, .1);
    for (const z of [-.05, .25]) add(g, cyl(.045, .22, 'x'), M('brass'), .98, .92, z);
    for (let i = 0; i < 3; i++) bolt(g, .77, .92 + Math.cos(i * 2.09) * .25, .1 + Math.sin(i * 2.09) * .25, 'x', .03);
    diaphragm(g, b, .52, .5, .4, .2, 'x', 1);
    mixture(g, -.23, .22, .38); add(g, cyl(.07, .14, 'x', .07, 6), M('brass'), -.55, .6, .1); add(g, cyl(.07, .14, 'x', .07, 6), M('brass'), -.55, .6, .4);
  }
  lever(c, g, -.62, .18, 0, -1); add(g, cyl(.028, 1.1, 'x'), M('steel'), 0, .18, 0);
  return c;
}
function holley(b) {
  const L = [[-.26, .3, .215], [.26, .3, .215], [-.26, -.3, .215], [.26, -.3, .215]];
  const c = down(b, { L, w: 1.28, d: 1.36, h1: .32, h2: .5, h3: .12, order: [1, 1, 2, 2] }), { g, lid } = c;
  const wall = rrect(1.2, 1.3, .5); wall.holes.push(rrect(1.1, 1.2, .46));
  add(lid, extrude(wall, .3, .02, 'y'), b, 0, .12, 0);
  const f = add(lid, box(1.02, .42, .016, .14, .004), M('chromate'), 0, .32, .3); f.rotation.x = .25;
  add(lid, cyl(.025, 1.24, 'x'), M('steel'), 0, .32, .3);
  add(lid, cyl(.03, 1.0), M('steel'), 0, .5, 0); add(lid, cyl(.09, .1, 'y', .09, 6), M('steel'), 0, 1.0, 0);
  for (const s of [1, -1]) {
    add(g, box(1.22, .52, .1, .05), M('polished'), 0, .58, s * .76);
    const bowl = group(g, 0, .56, s * .81); c.parts.push({ o: bowl, d: [0, 0, s * .7] });
    if (s < 0) bowl.rotation.y = Math.PI;
    const sh = new THREE.Shape([[-.62, -.24], [-.5, -.34], [.5, -.34], [.62, -.24], [.62, .18], [.42, .34], [-.42, .34], [-.62, .18]].map(p => new THREE.Vector2(...p)));
    add(bowl, extrude(sh, .5, .07), b);
    for (const x of [-.5, .5]) for (const y of [-.2, .16]) bolt(bowl, x, y, .52, 'z', .055);
    add(bowl, cyl(.09, .1, 'y', .09, 6), M('steel'), 0, .38, .22); add(bowl, cyl(.035, .2), M('brass'), 0, .42, .22);
    add(bowl, cyl(.075, .08, 'x', .075, 6), M('brass'), .66, 0, .22);
    add(bowl, cyl(.055, .3, 'x'), M('steel'), -.74, .06, .25);
    if (s > 0) { add(bowl, box(.4, .1, .3, .04), b, .25, -.38, .24); add(bowl, box(.62, .03, .1, .01, .008), M('steel'), .5, -.47, .24); }
  }
  // spojka paliva a podtlaková komora sekundáru
  add(g, tube([[-.9, .62, 1.06], [-1.02, .62, .7], [-1.02, .62, -.7], [-.9, .62, -1.06]], .05, 50, 12), M('steel'));
  const v = group(g, .74, .42, -.3); add(v, lathe([[.3, 0], [.3, .05], [.2, .16], [0, .19]]), b, 0, .12, 0); add(v, cyl(.3, .08), b, 0, .1, 0); add(v, cyl(.08, .3), b, 0, -.05, 0);
  for (let i = 0; i < 4; i++) bolt(v, Math.cos(i * 1.57 + .8) * .25, .19, Math.sin(i * 1.57 + .8) * .25, 'y', .032);
  lever(c, g, -.74, .18, .3, -1, 1); lever(c, g, -.74, .18, -.3, -1, 2);
  for (const z of [.3, -.3]) add(g, cyl(.03, 1.4, 'x'), M('steel'), 0, .18, z);
  return c;
}
function su(b) {
  const c = { flaps: [], parts: [], bores: [], pistons: [] }, g = c.g = new THREE.Group();
  const core = group(g); core.rotation.x = Math.PI / 2;
  const L = [[0, 0, .19]];
  add(core, layer(.98, .62, .22, L, .1), b); add(core, pipe(.19, .27, .3), b, 0, .08, 0);
  add(core, layer(.72, .7, .16, L, .46, .05), b, 0, .34, 0); add(core, layer(.92, .62, .24, L, .1), b, 0, .8, 0);
  const s = group(g, 0, 0, .2); s.add(new THREE.Group());
  add(s, cyl(.185, .018, 'y'), M('brass')); add(s, cyl(.03, 1.0, 'x'), M('steel')); s.userData.side = true; c.flaps.push({ o: s, order: 1, side: true });
  const hornG = group(g); c.parts.push({ o: hornG, d: [0, 0, .7] });
  const h = add(hornG, horn(.19, .42), M('polished'), 0, 0, .9); h.rotation.x = Math.PI / 2;
  // podtlaková komora (zvon), šoupátko a jehla
  add(g, cyl(.44, .12), b, 0, .4, .57);
  const bell = group(g, 0, .46, .57); c.parts.push({ o: bell, d: [0, 1.0, 0] });
  add(bell, lathe([[.42, 0], [.42, .42], [.38, .52], [.2, .6], [.15, .68], [.15, .98], [.12, 1.02], [0, 1.02]]), M('polished'));
  add(bell, lathe([[.42, 0], [.49, 0], [.49, .06], [.42, .06]]), M('polished'));
  add(bell, lathe([[.13, 0], [.13, .1], [.1, .15], [0, .16]]), M('plastic'), 0, 1.0, 0);
  for (let i = 0; i < 3; i++) bolt(bell, Math.cos(i * 2.09 + .5) * .455, .08, Math.sin(i * 2.09 + .5) * .455, 'y', .035);
  const p = group(g, 0, 0, .57); c.pistons.push(p); c.parts.push({ o: p, d: [0, .45, 0], keep: true });
  add(p, cyl(.17, .5), M('alu'), 0, .16, 0); add(p, cyl(.4, .1), M('alu'), 0, .5, 0); add(p, cyl(.022, .5, 'y', .03), M('brass'), 0, -.3, 0);
  add(g, cyl(.09, .4), M('brass'), 0, -.52, .57); add(g, cyl(.13, .1, 'y', .13, 6), M('brass'), 0, -.44, .57); add(g, cyl(.12, .06, 'y', .12, 6), M('brass'), 0, -.72, .57);
  // plováková komora
  const f = group(g, -.78, -.12, .57); add(f, lathe([[0, -.4], [.24, -.4], [.29, -.34], [.29, .24], [.33, .26], [.33, .33], [0, .33]]), b);
  const fl = group(f, 0, .33, 0); c.parts.push({ o: fl, d: [0, .6, 0] }); add(fl, lathe([[.33, 0], [.33, .08], [.22, .14], [0, .16]]), M('polished')); add(fl, cyl(.045, .3, 'x'), M('brass'), -.25, .12, 0);
  for (let i = 0; i < 3; i++) bolt(fl, Math.cos(i * 2.09) * .28, .11, Math.sin(i * 2.09) * .28, 'y', .033);
  add(g, box(.3, .16, .2, .05), b, -.42, -.2, .57);
  add(g, tube([[-.78, -.52, .57], [-.7, -.82, .57], [-.3, -.9, .57], [0, -.75, .57]], .035, 40, 10), M('rubber'));
  lever(c, g, .54, 0, .2, 1);
  c.bores.push({ p: [0, 0, 1.6], d: [0, 0, -1], r: .16, len: 1.6 });
  return c;
}

/* ---------- katalog ---------- */
export const CARBS = [
  { id: 'dcoe', name: 'Weber 45 DCOE', kind: 'Horizontální', make: dcoe, count: 2, side: true,
    text: 'Dvě hrdla, každé pro jeden válec. Obě klapky sedí na společné hřídeli a otvírají se současně. Klasika závodních čtyřválců.',
    spec: [['Hrdla', '2 × 45 mm'], ['Klapky', 'současně'], ['Typické použití', 'sportovní čtyřválce DOHC']] },
  { id: 'idf', name: 'Weber 44 IDF', kind: 'Spádový', make: idf, count: 2,
    text: 'Spádový bratr DCOE. Je nízký a hodí se tam, kde kanály hlavy míří vzhůru – hlavně na ploché motory.',
    spec: [['Hrdla', '2 × 44 mm'], ['Klapky', 'současně'], ['Typické použití', 'ploché čtyřválce']] },
  { id: 'dgv', name: 'Weber 32/36 DGV', kind: 'Spádový', make: b => twin(b, false), count: 1,
    text: 'Dvoustupňový karburátor pro celý motor. Do části plynu jede jen menší hrdlo, větší se přidá až při sešlápnutí.',
    spec: [['Hrdla', '32 + 36 mm'], ['Klapky', 'postupně, mechanicky'], ['Typické použití', 'sériové čtyřválce a přestavby']] },
  { id: 'ida', name: 'Weber 40 IDA 3C', kind: 'Spádový', make: ida, count: 0,
    text: 'Tři hrdla v řadě, jeden kus na každou trojici válců. Na náš čtyřválec nepasuje, patří na plochý šestiválec.',
    spec: [['Hrdla', '3 × 40 mm'], ['Klapky', 'současně'], ['Typické použití', 'ploché šestiválce']] },
  { id: 'su', name: 'SU HS4', kind: 'Horizontální', make: su, count: 2, side: true,
    text: 'Proměnný difuzor. Podtlak ve zvonu zvedá šoupátko s jehlou, takže se průřez i dávka paliva mění plynule.',
    spec: [['Hrdlo', '1 × 38 mm (1½″)'], ['Klapka', 'jedna + šoupátko'], ['Typické použití', 'britské vozy']] },
  { id: 'holley', name: 'Holley 4150', kind: 'Spádový', make: holley, count: 1,
    text: 'Čtyřhrdlo s plovákovou komorou vpředu i vzadu. Druhý pár klapek se otvírá až při vyšším zatížení.',
    spec: [['Hrdla', '4 (2 + 2)'], ['Klapky', 'postupně'], ['Typické použití', 'americké osmiválce']] },
  { id: 'jikov', name: 'Jikov 28-30 LEKR', kind: 'Spádový', make: b => twin(b, true), count: 1,
    text: 'Český dvoustupňový karburátor příbuzný typu Pierburg 2E3. Druhý stupeň otvírá podtlaková komora, start řídí poloautomatický sytič.',
    spec: [['Hrdla', '28 + 30 mm'], ['Klapky', 'postupně, podtlakem'], ['Typické použití', 'Škoda Favorit 1,3']] }
];

/** Postaví karburátor a sloučí jeho nehybné díly. */
export function build(cur, mat) {
  const c = cur.make(mat), live = [...c.flaps.map(f => f.o), ...c.parts.map(p => p.o)];
  live.forEach(o => { o.userData.live = true; });
  bake(c.g); live.forEach(bake);
  return c;
}
/** Natočí klapky (0–1). Druhý stupeň se přidává od 55 % plynu. */
export function throttle(c, t) {
  for (const f of c.flaps) {
    const k = f.order === 2 ? Math.max(0, (t - .55) / .45) : t;
    f.o.rotation.x = (f.side ? Math.PI / 2 - .12 : .12) + (f.side ? -1 : 1) * k * 1.42;
  }
  c.lift = t * .3;
}
/** Rozloží karburátor na díly (0–1). */
export function explode(c, e) {
  for (const p of c.parts) {
    p.home ||= p.o.position.clone();
    p.o.position.set(p.home.x + p.d[0] * e, p.home.y + p.d[1] * e + (p.keep ? (c.lift || 0) : 0), p.home.z + p.d[2] * e);
  }
}
