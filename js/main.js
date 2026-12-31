// Ovládání stránky: tři prohlížeče, volby materiálů a jednoduchá fyzika brzd.
import { THREE, Viewer, slot, paint, drop, reduced } from './kit.js';
import { CARBS, build, throttle, explode } from './carbs.js';
import { createEngine } from './engine.js';
import { createExhaust, createIgnition } from './extras.js';
import { Flames, Sound, timing } from './fx.js';
import { createBrake } from './brake.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

/* ---------- ovládací prvky ---------- */
function choice(panel, title, list, current, pick, wide) {
  const box = el('div', { className: 'opts' }), buttons = {};
  const set = id => { for (const k in buttons) buttons[k].setAttribute('aria-pressed', k === id); };
  for (const o of list) {
    const b = buttons[o.id] = el('button', { type: 'button' });
    if (o.c) { const i = el('i'); i.style.background = o.c; b.append(i); }
    b.append(o.name);
    b.onclick = () => { set(o.id); pick(o.id, o); };
    box.append(b);
  }
  set(current);
  panel.append(el('fieldset', { className: wide ? 'wide' : '' }, el('legend', { textContent: title }), box));
  return set;
}
function slider(panel, id, title, max, value, unit, input, min = 0, step = 1) {
  const out = el('output', { textContent: value + unit });
  const r = el('input', { type: 'range', id, min, max, step, value });
  const lab = el('label', { className: 'lab', htmlFor: id }, title, out);
  r.oninput = () => { out.textContent = r.value + unit; input(+r.value); };
  panel.append(el('div', {}, lab, r));
  return v => { r.value = v; r.oninput(); };
}
function toggle(text, on, fn) {
  const b = el('button', { type: 'button', textContent: text });
  b.setAttribute('aria-pressed', on);
  b.onclick = () => { on = !on; b.setAttribute('aria-pressed', on); fn(on); };
  return b;
}
function tools(stage, v, views) {
  const t = el('div', { className: 'tools' });
  const b = (text, label, fn, sq) => { const x = el('button', { type: 'button', textContent: text, className: sq ? 'sq' : '' }); if (label) x.setAttribute('aria-label', label); x.onclick = fn; t.append(x); };
  for (const [name, dir, before] of views) b(name, '', () => { before?.(); v.view(dir); });
  b('−', 'Oddálit', () => v.setZoom(1 / 1.2), true);
  b('+', 'Přiblížit', () => v.setZoom(1.2), true);
  stage.append(t);
  const cv = v.r.domElement; cv.tabIndex = 0; cv.setAttribute('aria-label', 'Otáčení šipkami vlevo a vpravo');
  cv.onkeydown = e => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { v.turn(e.key === 'ArrowLeft' ? -.2 : .2); e.preventDefault(); } };
}
function spec(dl, rows) {
  dl.replaceChildren(...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
}
/** Spustí scénu, až když se k ní návštěvník blíží. Když 3D selže, stránka to řekne a zbytek běží dál. */
function start(stage, fn, now) {
  const w = stage.querySelector('.wait');
  const go = () => {
    try { fn(); w.remove(); }
    catch (e) { console.error(e); w.textContent = 'Tento prohlížeč 3D model nezobrazí. Zkuste zapnout hardwarovou akceleraci (WebGL).'; }
  };
  if (now) return void setTimeout(go);
  const io = new IntersectionObserver(e => { if (e[0].isIntersecting) { io.disconnect(); go(); } }, { rootMargin: '500px' });
  io.observe(stage);
}

const C = {
  alu: { id: 'alu', name: 'Hliník', c: '#b4b7ba' }, polished: { id: 'polished', name: 'Leštěný hliník', c: 'linear-gradient(135deg,#fff,#9a9da1)' },
  chromate: { id: 'chromate', name: 'Žlutý chromát', c: 'linear-gradient(135deg,#e7cf72,#b98a4c 60%,#a9a77a)' }, magnesium: { id: 'magnesium', name: 'Hořčík', c: '#75705f' },
  black: { id: 'black', name: 'Černý elox', c: '#1b1c1e' }
};
let engineCarb = 'dcoe', mountOnEngine = id => { engineCarb = id; };

/* ---------- motor ---------- */
start($('stage-motor'), () => {
  const stage = $('stage-motor'), p = $('panel-motor');
  const v = new Viewer(stage, { cam: [-.75, .4, 1], target: [0, 1.25, .3], tint: 0x8d7a78, floor: -1.42, fit: 6.1, shadow: .45, spin: .6 });
  const rig = new THREE.Group(); v.scene.add(rig);
  const e = createEngine(), ex = createExhaust(), ig = createIgnition(), fire = new Flames(v), snd = new Sound();
  rig.add(e.g, ex.g, ig.g);
  const DEG = 180 / Math.PI, OFF = [0, 540, 180, 360], SLOW = 50;
  let rpm = 2500, adv = 26, type = 'points', auto = false, xray = false, spread = 0, u = 0, uTo = 0, burst = 0, next = 0, cut = 0, last = e.angle * DEG, t = timing(rpm, adv);

  // záběr podle výšky karburátorů, rozložení a pohledu na výfuk
  let rear = false;
  const aim = () => {
    const tall = engineCarb === 'dcoe' ? 0 : engineCarb === 'idf' ? 1 : .8;
    v.fit = 6.1 + tall * 1.1 * (1 - spread * .5) + spread * 2.9 + (rear ? 1 : 0);
    v.target.set(rear ? .7 : 0, 1.25 + tall * .5 * (1 - spread) + 1.7 * spread - (rear ? .25 : 0), rear ? -.3 : .3);
    v.c.target.copy(v.target); v.place();
  };
  const exhaustView = () => { rear = true; aim(); v.view([.35, .3, -1]); };
  const mount = id => { engineCarb = id; e.setCarb(id); gas(); aim(); };
  // vzhled
  const setCarb = choice(p, 'Karburátory', CARBS.filter(c => c.count).map(c => ({ id: c.id, name: (c.count > 1 ? c.count + '× ' : '') + c.name })), engineCarb, id => mount(id), true);
  mountOnEngine = (id, skin) => { setCarb(id); mount(id); paint(e.mats.carb, skin); };
  choice(p, 'Blok', [{ id: 'iron', name: 'Šedá litina', c: '#595b5e' }, C.alu, { id: 'enamelBlue', name: 'Modrý lak', c: '#17447c' }], 'iron', id => paint(e.mats.block, id));
  choice(p, 'Víka vaček', [{ id: 'crackle', name: 'Černá krakle', c: '#18191b' }, { id: 'redCrackle', name: 'Červená krakle', c: '#a80f12' }, C.polished, C.magnesium, { id: 'carbon', name: 'Karbon', c: 'repeating-linear-gradient(45deg,#111 0 3px,#454850 3px 6px)' }], 'crackle', id => paint(e.mats.cover, id));
  choice(p, 'Výfuk', [{ id: 'steel', name: 'Nerez', c: '#a9adb2' }, { id: 'titanium', name: 'Titan', c: 'linear-gradient(135deg,#b78fc9,#5f7fc4 55%,#c9a46a)' }, { id: 'ceramicBlack', name: 'Keramika', c: '#1e1f21' }, { id: 'iron', name: 'Litina', c: '#595b5e' }], 'steel', id => { paint(ex.mat, id); heat(); });

  // seřízení
  const state = el('p', { className: 'state wide' }); state.setAttribute('aria-live', 'polite');
  const heat = () => ex.setHeat(Math.min(1, t.late * (.35 + rpm / 9000)));
  const gas = () => e.setThrottle(cut > 0 ? 0 : (rpm - 800) / 6700);
  const tuneUp = () => {
    t = timing(rpm, adv); heat(); ig.setAdvance(adv);
    state.textContent = `${t.text}. Výkon asi ${t.power} % možného, ideál je teď ${t.best}°.`;
  };
  choice(p, 'Zapalování', [{ id: 'points', name: 'Rozdělovač' }, { id: 'electronic', name: 'Elektronické' }], type, id => {
    type = id; ig.setType(id); autoBtn.hidden = id !== 'electronic'; setAuto(id === 'electronic'); tuneUp();
  }, true);
  const setRpm = slider(p, 'rpm', 'Otáčky', 7500, rpm, ' /min', x => { rpm = x; if (auto) setAdv(timing(rpm, 0).best); gas(); tuneUp(); }, 800, 100);
  let own = false;
  const slideAdv = slider(p, 'predstih', 'Předstih zážehu', 45, adv, '° před HÚ', x => { adv = x; if (!own) setAuto(false); tuneUp(); });
  const setAdv = x => { own = true; slideAdv(x); own = false; };
  const autoBtn = el('button', { type: 'button', textContent: 'Předstih řídí jednotka', hidden: true });
  const setAuto = on => { auto = on; autoBtn.setAttribute('aria-pressed', on); if (on) setAdv(timing(rpm, 0).best); };
  autoBtn.onclick = () => setAuto(!auto);
  p.append(autoBtn, state);

  // výfuk
  const shoot = el('button', { type: 'button', className: 'go', textContent: 'Ubrat plyn a střílet do výfuku' });
  shoot.onclick = () => { if (snd.on) snd.init(); burst = 5 + Math.random() * 4 | 0; next = 0; cut = 1.5; gas(); if (!rear) exhaustView(); };
  const screw = el('button', { type: 'button', textContent: 'Odšroubovat výfuk' });
  screw.onclick = () => { uTo = uTo ? 0 : 1; screw.textContent = uTo ? 'Přišroubovat výfuk' : 'Odšroubovat výfuk'; exhaustView(); if (reduced) { u = uTo; ex.setUnscrew(u); } };
  const sound = toggle('Zvuk', false, on => { snd.on = on; if (on) snd.init(); });
  p.append(el('div', { className: 'wide stack' }, shoot, el('div', { className: 'opts' }, screw, sound)));
  slider(p, 'ex-motor', 'Rozložit na díly', 100, 0, ' %', x => {
    spread = x / 100; e.setExplode(spread); ig.setExplode(spread, e.offsets.head.y); ex.g.position.z = -1.1 * spread;
    rig.position.y = 1.5 * spread; aim();
  });
  tools(stage, v, [['Sání', [-.75, .4, 1], () => { rear = false; aim(); }], ['Výfuk', [.35, .3, -1], () => { rear = true; aim(); }], ['Zepředu', [-1, .22, .25], () => { rear = false; aim(); }]]);
  stage.querySelector('.tools').prepend(toggle('Rentgen', false, on => { xray = on; e.setXray(on); }));

  const at = q => [q[0], q[1] + rig.position.y, q[2]], bang = (pow = 1) => {
    if (u > .6) { const q = ex.ports[Math.random() * 4 | 0]; fire.fire(at(q), [0, -.1, -1], pow * .8); }
    else { const q = ex.outlet.p; fire.fire([q[0], q[1] + rig.position.y, q[2] + ex.g.position.z], ex.outlet.d, pow); }
    snd.pop(pow);
  };
  v.ticks.push(dt => {
    if (cut > 0 && (cut -= dt) <= 0) gas();
    const now = cut > 0 ? Math.max(800, rpm * (.55 + .45 * Math.max(0, cut - .5))) : rpm;
    const da = reduced ? 0 : now / 60 * Math.PI * 2 / SLOW * dt;
    e.update(da); ig.update(da);
    // jiskra na svíčce přesně o předstih dřív, než píst dojde do horní úvrati
    const a = e.angle * DEG, step = (a - last + 720) % 720; last = a;
    if (xray && spread < .02 && step > 0 && step < 180) OFF.forEach((o, i) => { const to = ((720 - adv + o - (a - step)) % 720 + 720) % 720; if (to <= step) fire.spark([[-1.35, -.45, .45, 1.35][i], 2.2, 0]); });
    if (burst > 0 && (next -= dt) <= 0) { burst--; next = .07 + Math.random() * .26; bang(.75 + Math.random() * .55); }
    else if (t.late > .3 && rpm > 1800 && Math.random() < dt * t.late * 1.3) bang(.5 + Math.random() * .4);
    if (u !== uTo) { u += Math.sign(uTo - u) * Math.min(dt / 2.4, Math.abs(uTo - u)); ex.setUnscrew(u); }
    fire.tick(dt); snd.engine(now, cut > 0 ? 0 : rpm / 7500);
  });
  const hush = on => { snd.seen = on; snd.engine(rpm, 0); };
  new IntersectionObserver(x => hush(x[0].isIntersecting), { threshold: .15 }).observe(stage);
  document.addEventListener('visibilitychange', () => hush(!document.hidden));
  ig.setType(type); mount(engineCarb); tuneUp();
}, true);

/* ---------- karburátory ---------- */
start($('stage-karburatory'), () => {
  const stage = $('stage-karburatory'), p = $('panel-karburatory');
  const v = new Viewer(stage, { cam: [-.7, .5, 1], tint: 0x8d8b88, fit: 3, floor: -1, shadow: .28, spin: .8, exposure: .95 });
  const mat = slot('alu'), hold = new THREE.Group(); v.scene.add(hold);
  let c, cur, gas = .35, ex = 0, skin = 'alu';
  // proud směsi: kuličky nasávané do hrdel, rychlost podle plynu
  const N = 72, flow = new THREE.InstancedMesh(new THREE.SphereGeometry(.018, 8, 6), new THREE.MeshBasicMaterial({ color: 0xb3161b }), N);
  flow.frustumCulled = false; v.scene.add(flow);
  const seeds = Array.from({ length: N }, () => [Math.random(), Math.random() * 6.283, Math.sqrt(Math.random())]), mx = new THREE.Matrix4(), pos = new THREE.Vector3();
  const pose = () => { throttle(c, gas); explode(c, ex); };
  const mountBtn = el('button', { type: 'button', className: 'go' });
  function show(id) {
    cur = CARBS.find(x => x.id === id);
    if (c) drop(hold.children[0]);
    c = build(cur, mat); hold.add(c.g); pose();
    const b = new THREE.Box3().setFromObject(c.g), s = b.getSize(new THREE.Vector3()), m = b.getCenter(new THREE.Vector3());
    c.g.position.set(-m.x, -b.min.y, -m.z); v.base = s;
    v.scene.children.find(o => o.material?.isShadowMaterial).position.y = -.005;
    $('carb-name').textContent = cur.name; $('carb-text').textContent = cur.text; spec($('carb-spec'), [['Proudění', cur.kind.toLowerCase()], ...cur.spec]);
    mountBtn.textContent = cur.count ? 'Namontovat na motor' : 'Na tento motor nepasuje'; mountBtn.disabled = !cur.count; mountBtn.style.opacity = cur.count ? 1 : .55;
    v.size(); frameUp();
  }
  function frameUp() {
    const s = v.base; v.fit = Math.max(Math.hypot(s.x, s.z) * .95, s.y * 1.5) + .2 + ex * 1.1;
    v.target.set(0, s.y * .52 + ex * .45, 0); v.c.target.copy(v.target); v.place();
  }
  choice(p, 'Typ', CARBS, 'dcoe', show, true);
  choice(p, 'Povrch tělesa', Object.values(C), 'alu', id => { skin = id; paint(mat, id); });
  slider(p, 'gas', 'Plyn', 100, gas * 100, ' %', x => { gas = x / 100; pose(); });
  slider(p, 'ex-carb', 'Rozložit na díly', 100, 0, ' %', x => { ex = x / 100; pose(); frameUp(); });
  mountBtn.onclick = () => { mountOnEngine(cur.id, skin); $('motor').scrollIntoView(); };
  p.append(mountBtn);
  show('dcoe');
  tools(stage, v, [['Zepředu', [-.2, .25, 1]], ['Shora', [0, 1, .35]], ['Zboku', [1, .3, .15]]]);
  v.ticks.push(dt => {
    flow.count = gas < .03 || ex > .05 ? 0 : N;
    seeds.forEach((s, i) => {
      const b = c.bores[i % c.bores.length], q = c.bores.length === 4 && i % 4 > 1 ? Math.max(0, (gas - .55) / .45) : gas;
      s[0] = (s[0] + dt * (.12 + q * 1.1)) % 1;
      const w = 1 + Math.max(0, .45 - s[0]) * 2.2, r = b.r * s[2] * w * .85, a = s[1], k = s[0] * b.len;
      const u = Math.cos(a) * r, z = Math.sin(a) * r;
      if (b.d[1]) pos.set(b.p[0] + u, b.p[1] - k, b.p[2] + z); else pos.set(b.p[0] + u, b.p[1] + z, b.p[2] - k);
      pos.add(c.g.position);
      const o = q > .02 ? Math.min(1, s[0] * 6, (1 - s[0]) * 6) : 0;
      mx.makeScale(o, o, o).setPosition(pos); flow.setMatrixAt(i, mx);
    });
    flow.instanceMatrix.needsUpdate = true;
  });
});

/* ---------- brzdy ---------- */
// ρ v g/cm³, c v J/kgK, max = orientační provozní maximum ve °C
const DISCS = [
  { id: 'discIron', name: 'Šedá litina', c: '#8f9194', rho: 7.2, cp: 500, max: 700, text: 'Nejběžnější volba. Levná, brzdí dobře i za studena a teplo ukládá do velké hmoty.' },
  { id: 'discSteel', name: 'Nerezová ocel', c: '#d2d5d9', rho: 7.8, cp: 480, max: 600, text: 'Typická pro motocykly. Nerezaví a snese tenký kotouč, teplo ale odvádí hůř než litina.' },
  { id: 'discCeramic', name: 'Karbon-keramika', c: 'repeating-linear-gradient(60deg,#4a4b4c 0 3px,#77787a 3px 5px)', rho: 2.4, cp: 800, max: 1000, text: 'Uhlíková vlákna v karbidu křemíku. Zhruba třetina hmotnosti litiny a téměř žádné vadnutí, ovšem za vysokou cenu.' },
  { id: 'discCarbon', name: 'Karbon-karbon', c: '#2c2c2e', rho: 1.8, cp: 1000, max: 1200, text: 'Čistě závodní materiál. Nejlehčí ze všech, ale za studena skoro nebrzdí.' }
];
start($('stage-brzdy'), () => {
  const stage = $('stage-brzdy'), p = $('panel-brzdy');
  const v = new Viewer(stage, { cam: [1, .35, 1.6], target: [0, 0, 0], tint: 0x7d7a77, floor: -1.75, fit: 4.3, shadow: .5, spin: 0 });
  const b = createBrake(); v.scene.add(b.g);
  let d = DISCS[0], temp = 20, speed = 200, held = false, press = 0, shown = '';
  const VOL = 1150;                                    // cm³, třecí mezikruží 330 × 32 mm s větráním
  const mass = () => d.rho * VOL / 1000;
  const say = () => {
    $('disc-text').textContent = d.text;
    spec($('disc-spec'), [['Hmotnost kotouče', 'asi ' + mass().toFixed(1).replace('.', ',') + ' kg'], ['Snese zhruba', d.max + ' °C']]);
  };
  choice(p, 'Materiál kotouče', DISCS, d.id, (id, o) => { d = o; paint(b.mats.disc, id); temp = 20; b.setHeat(temp); say(); }, true);
  choice(p, 'Provedení', [{ id: 'plain', name: 'Hladký' }, { id: 'drilled', name: 'Vrtaný' }, { id: 'slotted', name: 'Drážkovaný' }, { id: 'both', name: 'Obojí' }], 'drilled', id => b.setStyle(id));
  choice(p, 'Třmen', [{ id: 'enamelRed', name: 'Červený', c: '#c20f14' }, { id: 'enamelYellow', name: 'Žlutý', c: '#f2b705' }, { ...C.black }, { id: 'polished', name: 'Leštěný', c: 'linear-gradient(135deg,#fff,#9a9da1)' }, { id: 'titanium', name: 'Titan', c: 'linear-gradient(135deg,#b78fc9,#5f7fc4 55%,#c9a46a)' }], 'enamelRed', id => paint(b.mats.caliper, id));
  slider(p, 'ex-brzdy', 'Rozložit na díly', 100, 0, ' %', x => { b.setExplode(x / 100); v.fit = 4.3 + x / 100 * 1.2; v.place(); });
  const out = el('output'), bar = el('span'), go = el('button', { type: 'button', className: 'go', textContent: 'Držte a brzděte' });
  p.append(el('div', { className: 'wide' }, el('div', { className: 'lab' }, 'Teplota kotouče', out), el('div', { className: 'meter' }, bar)), el('div', { className: 'wide' }, go));
  const hold = on => { held = on; go.classList.toggle('down', on); };
  go.onpointerdown = e => { go.setPointerCapture(e.pointerId); hold(true); };
  go.onpointerup = go.onpointercancel = go.onlostpointercapture = go.onblur = () => hold(false);
  go.oncontextmenu = e => e.preventDefault();
  go.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') { hold(true); e.preventDefault(); } };
  go.onkeyup = () => hold(false);
  b.setStyle('drilled'); say();
  tools(stage, v, [['Zepředu', [1, .35, 1.6]], ['Hrana', [1, .4, .3]], ['Zezadu', [-.9, .4, -1.4]]]);
  v.ticks.push(dt => {
    press += ((held ? 1 : 0) - press) * Math.min(1, dt * 12);
    const before = speed;
    speed = held ? Math.max(0, speed - 62 * dt) : Math.min(200, speed + 55 * dt);
    if (held) {                                        // ½·m·Δv²; přední kotouč bere asi 35 % energie
      const E = .5 * 1200 * ((before / 3.6) ** 2 - (speed / 3.6) ** 2) * .35;
      temp += E / (mass() * d.cp);
    }
    temp += (20 - temp) * dt / 28;
    b.setPress(press); b.setHeat(temp); b.update((reduced ? 0 : speed / 200 * 7) * dt);
    const s = Math.round(temp) + ' °C při ' + Math.round(speed) + ' km/h' + (temp > d.max ? ', přehřátý' : '');
    if (s !== shown) { out.textContent = shown = s; bar.style.width = Math.min(100, temp / d.max * 100) + '%'; }
  });
});
