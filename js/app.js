import * as M from './model.js';
import * as S from './scenario.js';
import { lineChart } from './chart.js';
import * as H from './hypotheses.js';

const st = structuredClone(S.DEFAULTS);
const $ = (id) => document.getElementById(id);
const f2 = (v, d = 2) => (v === null || v === undefined || !isFinite(v)) ? '—' : (+v).toFixed(d);
const sci = (v, d = 2) => (!isFinite(v) || v === 0) ? (v === 0 ? '0' : '—') : (Math.abs(v) >= 1e4 || Math.abs(v) < 1e-2 ? v.toExponential(d) : (+v).toPrecision(d + 1));
const dateOf = (t) => { if (t === null || t === undefined) return 'no failure'; const y = Math.floor(t); const n = (y % 4 === 0) ? 366 : 365; const d = new Date(Date.UTC(y, 0, 1) + Math.floor((t - y) * n) * 864e5); return d.toISOString().slice(0, 10); };
const big = (v) => !isFinite(v) ? '—' : v < 1e4 ? Math.round(v).toLocaleString() : `${(v / 10 ** Math.floor(Math.log10(v))).toFixed(0)} × 10<sup>${Math.floor(Math.log10(v))}</sup>`;
const days = (a, b) => Math.round((a - b) * 365.25);

// ---------------------------------------------------------------- controls
const registry = [];
function group(parent, title) { const g = document.createElement('div'); g.className = 'group'; g.textContent = title; parent.appendChild(g); }
function slider(parent, key, label, min, max, step, opt = {}) {
  const w = document.createElement('div'); w.className = 'ctl';
  const log = !!opt.log;
  const toPos = (v) => log ? Math.log10(v) : v, fromPos = (p) => log ? 10 ** p : p;
  const show = opt.fmt || ((v) => (+v).toPrecision(3));
  w.innerHTML = `<label><span>${label}</span><span class="v"></span></label><input type="range">${opt.hint ? `<div class="hint">${opt.hint}</div>` : ''}`;
  const inp = w.querySelector('input'), v = w.querySelector('.v');
  inp.min = toPos(min); inp.max = toPos(max); inp.step = log ? 0.01 : step; inp.value = toPos(st[key]);
  const sync = () => { v.textContent = show(st[key]) + (opt.unit ? ' ' + opt.unit : ''); };
  inp.addEventListener('input', () => { st[key] = log ? +fromPos(+inp.value).toPrecision(4) : +inp.value; sync(); schedule(); });
  registry.push(() => { inp.value = toPos(st[key]); sync(); });
  sync(); parent.appendChild(w);
}
function select(parent, key, label, options, hint) {
  const w = document.createElement('div'); w.className = 'ctl';
  w.innerHTML = `<label><span>${label}</span></label><select>${options.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>${hint ? `<div class="hint">${hint}</div>` : ''}`;
  const s = w.querySelector('select'); s.value = st[key];
  s.addEventListener('change', () => { st[key] = s.value; schedule(); });
  registry.push(() => { s.value = st[key]; });
  parent.appendChild(w);
}
function check(parent, key, label, hint) {
  const w = document.createElement('div'); w.className = 'ctl check';
  w.innerHTML = `<label><input type="checkbox"> <span>${label}</span></label>${hint ? `<div class="hint">${hint}</div>` : ''}`;
  const c = w.querySelector('input'); c.checked = !!st[key];
  c.addEventListener('change', () => { st[key] = c.checked; schedule(); });
  registry.push(() => { c.checked = !!st[key]; });
  parent.appendChild(w);
}
function resetBtn(parent) {
  const b = document.createElement('button'); b.className = 'ghost'; b.textContent = 'Reset all to defaults';
  b.onclick = () => { Object.assign(st, structuredClone(S.DEFAULTS)); registry.forEach(f => f()); schedule(); };
  parent.appendChild(b);
}

const EP_LAWS = [
  ['workmanship', 'Ordinary creep, with M4N-T socket built worse (solved)'],
  ['required', 'Required multiplier (solved from the record)'],
  ['none', 'None: ordinary zinc creep only'],
  ['wind', 'Electron wind (physics, AC + rectified part)'],
  ['lowE', 'Low-energy EP (Bumgardner 2020 fit)'],
  ['dose', 'Committee LEP: charge-dose hypothesis'],
];

function buildControls() {
  // Timeline
  let c = $('ctlTimeline');
  group(c, 'Creep acceleration');
  select(c, 'epLaw', 'What makes M4N-T creep faster', EP_LAWS, 'Both "solved" options are fitted so M4N-T fails on 10 Aug 2020. The workmanship option raises the zinc stress in that one socket. The electrical option speeds creep in every socket in proportion to its current-path factor.');
  check(c, 'sbandAfterMaria', 'S-band radar operating after Maria', 'Planetary radar resumed in Dec 2017. The 430 MHz line feed was lost in the storm.');
  group(c, 'Current path to ground (φ)');
  slider(c, 'phi_auxTower', 'Aux main, tower end', 0, 1, 0.01, { hint: 'The current must cross all the zinc to reach the tower frame.' });
  slider(c, 'phi_auxPlatform', 'Aux main, platform end', 0, 1, 0.01);
  slider(c, 'phi_mainTower', 'Original main, tower end', 0, 1, 0.01, { hint: 'May be bypassed through contact with the saddle.' });
  group(c, 'Hurricane Maria (Sept 2017)');
  check(c, 'maria_on', 'Include Maria slip step');
  slider(c, 'maria_ds_in', 'Episodic slip in the storm', 0, 0.75, 0.01, { unit: 'in', fmt: (v) => v.toFixed(2) });
  group(c, 'Socket damage');
  slider(c, 's_c_in', 'Wedge-loss tipping point', 0.4, 1.5, 0.01, { unit: 'in', fmt: (v) => v.toFixed(2) });
  slider(c, 'kw', 'Stress rise past tipping', 0, 5, 0.05);
  slider(c, 'loss', 'Capacity lost at full pullout', 0, 0.9, 0.01);
  check(c, 'autoBeta', 'Auto-fit hidden damage to the 6 Nov failure');
  slider(c, 'beta_main', 'Hidden wire damage, mains', 0, 3, 0.01, { unit: 'MBS/in', fmt: (v) => v.toFixed(2), hint: 'Outer-wire breaks hidden in the socket. The committee puts the real M4 safety factor near 1.0.' });
  slider(c, 'kJump', 'Plastic slip on load jumps', 0, 3, 0.05);
  resetBtn(c);

  // Structure
  c = $('ctlStructure');
  group(c, 'Platform statics');
  st.W_kip = 1826; st.theta = 14.5; st.tiedown = 0;
  slider(c, 'W_kip', 'Suspended weight', 1200, 2200, 1, { unit: 'kip', fmt: (v) => v.toFixed(0), hint: '913 short tons after 1997 = 1,826 kip.' });
  slider(c, 'theta', 'Cable angle below horizontal at the platform', 8, 25, 0.1, { unit: '°', fmt: (v) => v.toFixed(1) });
  slider(c, 'tiedown', 'Total tie-down pull', 0, 300, 1, { unit: 'kip', fmt: (v) => v.toFixed(0), hint: 'Jacks added about 60 kip at night (2004 log).' });

  // Creep
  c = $('ctlCreep');
  st.creepLoad = 600; st.creepT = 26;
  group(c, 'Load case');
  slider(c, 'creepLoad', 'Aux main tension', 300, 1300, 1, { unit: 'kip', fmt: (v) => v.toFixed(0) });
  slider(c, 'creepT', 'Zinc temperature', 10, 70, 0.5, { unit: '°C', fmt: (v) => v.toFixed(1) });
  group(c, 'Socket geometry');
  slider(c, 'Le_in', 'Embedded (basket) length', 8, 30, 0.5, { unit: 'in', fmt: (v) => v.toFixed(1) });
  slider(c, 'SCF', 'Shear concentration at mouth', 1, 10, 0.1, { hint: 'Shear lag: the front of the socket carries most of the load (NESC FE model).' });
  slider(c, 'Lz_cm', 'Creeping zone length', 1, 15, 0.5, { unit: 'cm', fmt: (v) => v.toFixed(1), hint: 'NASEM: ~5 cm near the aperture.' });
  group(c, 'Calibration of A');
  select(c, 'calMode', 'Calibrate zinc creep against', [['platform', 'Arecibo aux platform-end sockets (no creep in 23 yr)'], ['fleet', 'A typical socket elsewhere (fleet)'], ['arecibo', 'An ordinary socket at Arecibo, no sun']], 'Platform: use the four sockets on the same cables that never moved past seating. Fleet: assume sockets elsewhere creep this little.');
  slider(c, 'baseSlip_in', 'Allowed creep', 0.005, 0.5, 0.005, { unit: 'in', fmt: (v) => v.toFixed(3), log: true, hint: 'Platform mode uses 23 yr. Other modes use the span below.' });
  slider(c, 'baseYears', '… over', 10, 100, 1, { unit: 'yr', fmt: (v) => v.toFixed(0) });
  slider(c, 'fleetLoadFrac', 'Fleet sustained load', 0.15, 0.5, 0.01, { fmt: (v) => Math.round(v * 100) + '% MBS', hint: 'Typical bridge hanger or stay: dead load is a third or less of breaking strength.' });
  slider(c, 'fleetT_C', 'Fleet mean temperature', 0, 30, 0.5, { unit: '°C', fmt: (v) => v.toFixed(1) });
  group(c, 'Arecibo climate and sun');
  slider(c, 'Tmean_C', 'Mean ambient', 18, 32, 0.1, { unit: '°C', fmt: (v) => v.toFixed(1), hint: 'Arecibo Observatory station, 1981–2010: 23.7 °C.' });
  slider(c, 'Tamp_C', 'Daily swing (±)', 0, 12, 0.5, { unit: '°C', fmt: (v) => v.toFixed(1) });
  slider(c, 'sunPk_tower', 'Noon solar rise, tower sockets', 0, 30, 0.1, { unit: '°C', fmt: (v) => v.toFixed(1), hint: 'Heat balance αG/(πh): α 0.3 (white paint), G 1,000 W/m², h 15 W/m²K → 6.4 °C.' });
  slider(c, 'sunPk_platform', 'Noon solar rise, platform sockets', 0, 30, 0.1, { unit: '°C', fmt: (v) => v.toFixed(1), hint: 'Assumed half-shaded by the platform structure.' });
  slider(c, 'sunPk_main', 'Noon solar rise, main tower sockets', 0, 30, 0.1, { unit: '°C', fmt: (v) => v.toFixed(1) });
  slider(c, 'dTsun_tower_C', 'Extra sustained heating, tower sockets', 0, 40, 0.5, { unit: '°C', fmt: (v) => v.toFixed(1), hint: 'Hypothesis knob, set to zero by default.' });
  group(c, 'Workmanship scatter');
  slider(c, 'sigmaSCF', 'Socket-to-socket stress scatter (σ, lognormal)', 0.05, 0.4, 0.01, { fmt: (v) => v.toFixed(2), hint: 'Hand-broomed, hand-poured sockets. 0.15 means a typical socket is within about ±15% of nominal.' });

  // EM
  c = $('ctlEM');
  group(c, 'Field on the cables');
  slider(c, 'S_per_MW', 'Power density per MW radiated', 1, 300, 1, { unit: 'W/m²', fmt: (v) => v.toFixed(0), log: true, hint: '28 W/m² ≈ 1 MW spread over the ~213 m illuminated aperture column. Tower tops can exceed the occupational limit (2005 RF safety report).' });
  slider(c, 'g', 'Coupling gain (resonance, standing waves)', 0.1, 100, 0.1, { log: true, fmt: (v) => v.toFixed(2) });
  slider(c, 'duty430', '430 MHz duty (fraction of year)', 0, 0.5, 0.01, { fmt: (v) => v.toFixed(2) });
  slider(c, 'dutyS', 'S-band duty (fraction of year)', 0, 0.5, 0.01, { fmt: (v) => v.toFixed(2) });
  group(c, 'Electroplastic laws');
  slider(c, 'K_ew', 'Electron-wind stress coefficient', 1e-5, 1e-1, 1e-5, { log: true, unit: 'MPa per A/mm²', fmt: (v) => v.toExponential(1) });
  slider(c, 'rect', 'Rectified fraction (Zn/ZnO/steel junctions)', 0, 1, 0.01, { hint: 'Corroded contacts can rectify RF into DC (the "rusty bolt" effect).' });
  slider(c, 'lowE_transfer', 'Low-energy EP transfer to zinc', 0, 5, 0.05);
  slider(c, 'dose_Qref', 'Dose law: reference charge', 1e2, 1e8, 1, { log: true, unit: 'C/mm²', fmt: (v) => v.toExponential(1) });
  slider(c, 'dose_Mmax', 'Dose law: saturation multiplier', 1, 200, 1, { log: true, fmt: (v) => v.toFixed(0) });

  // Galvanic
  c = $('ctlGalv');
  group(c, 'Couple');
  const metals = Object.entries(M.METALS).map(([k, v]) => [k, `${v.label} (${v.E.toFixed(2)} V)`]);
  select(c, 'anode', 'Plug / anode metal', metals, 'Potentials vs SCE in seawater (galvanic series).');
  select(c, 'cathode', 'Coupled to', metals);
  group(c, 'Electrolyte film');
  slider(c, 'rhoFilm', 'Film resistivity', 0.2, 1e5, 0.1, { log: true, unit: 'Ω·m', fmt: (v) => sci(v, 1), hint: 'Seawater 0.2 · salt-laden dew 1–10 · rain 100–1,000.' });
  slider(c, 'filmThk_um', 'Film thickness', 1, 2000, 1, { log: true, unit: 'µm', fmt: (v) => v.toFixed(0) });
  slider(c, 'path_mm', 'Ionic path length', 1, 200, 1, { log: true, unit: 'mm', fmt: (v) => v.toFixed(0) });
  slider(c, 'width_mm', 'Wetted contact width', 10, 1000, 1, { log: true, unit: 'mm', fmt: (v) => v.toFixed(0) });
  slider(c, 'area_cm2', 'Wetted area per electrode', 1, 2000, 1, { log: true, unit: 'cm²', fmt: (v) => v.toFixed(0) });
  slider(c, 'rp', 'Polarisation resistance', 0.01, 100, 0.01, { log: true, unit: 'Ω·m²', fmt: (v) => v.toPrecision(2) });
  slider(c, 'galvanicPath', 'Share of current crossing the zinc', 0, 1, 0.01);
}

// ---------------------------------------------------------------- compute
let pending = null;
function schedule() { clearTimeout(pending); pending = setTimeout(run, 120); }

let cache = {};
function run() {
  const t0 = performance.now();
  const key = JSON.stringify([st.Le_in, st.SCF, st.Lz_cm, st.Tmean_C, st.Tamp_C, st.baseSlip_in, st.baseYears, st.seat_in, st.s_c_in, st.s_f_in, st.kw, st.loss, st.maria_ds_in, st.maria_on, st.sbandAfterMaria, st.phi_auxTower, st.dTsun_tower_C, st.calMode, st.fleetLoadFrac, st.fleetT_C, st.sunPk_tower, st.sunPk_platform]);
  if (cache.key !== key) {
    const b = { ...st, SCF_M4N: 1 };
    cache = { key, req: S.solveRequiredM({ ...b, epLaw: 'none' }), reqDT: S.solveRequiredDT(b),
      reqOff: S.solveRequiredM({ ...b, sbandAfterMaria: false }), reqOn: S.solveRequiredM({ ...b, sbandAfterMaria: true }),
      w: H.solveWorkmanship(b) };
    cache.noMaria = S.auxPair({ ...b, epLaw: 'required', reqM: cache.req.M ?? 1, maria_on: false }).tower.failT;
    cache.noMariaW = S.auxPair({ ...b, epLaw: 'none', SCF_M4N: cache.w ?? 1, maria_on: false }).tower.failT;
  }
  st.reqM = cache.req.M ?? 1;
  st.SCF_M4N = st.epLaw === 'workmanship' ? (cache.w ?? 1) : 1;
  if (st.autoBeta) {
    const bkey = key + st.epLaw + JSON.stringify([st.qM4, st.kJump, st.phi_mainTower, st.sunPk_main, st.K_ew, st.rect, st.g, st.S_per_MW, st.duty430, st.dutyS, st.lowE_transfer, st.dose_Qref, st.dose_Mmax]);
    if (cache.bkey !== bkey) { cache.bkey = bkey; const r = S.solveBetaMain(st); if (r.beta !== null) st.beta_main = +r.beta.toFixed(3); registry.forEach(f => f()); }
  }
  const casc = S.cascade(st);
  const pair = S.auxPair(st);
  const mech = mechanisms();
  renderResults(casc, mech);
  renderCause();
  renderTimeline(casc, pair);
  renderStructure(casc);
  renderCreep();
  renderEM(mech);
  renderGalv();
  $('build').textContent = `· computed in ${Math.round(performance.now() - t0)} ms`;
}

// Multipliers each mechanism supplies to the aux tower socket, 1997–2017 era.
function mechanisms() {
  const cab = M.CABLES.auxMain, phi = st.phi_auxTower, t = 2005;
  const parts = S.socketJ(t, st, cab, phi);
  const T = st.Tmean_C + 273.15;
  const { tauMouth } = M.socketShear(600, cab, S.LeFor(st, M.CABLES.auxMain), st.SCF);
  let joule = 1, windAC = 1, windR = 1, lowE = 1;
  for (const p of parts) {
    const dT = M.socketDeltaT(p.P);
    joule += p.duty * (M.plcRate(tauMouth, T + dT, 1) / M.plcRate(tauMouth, T, 1) - 1);
    windAC += p.duty * (M.epElectronWind({ tau: tauMouth, j_Amm2: p.j_Amm2, K_MPa_per_Amm2: st.K_ew, rectified: 0 }) - 1);
    windR += p.duty * (M.epElectronWind({ tau: tauMouth, j_Amm2: p.j_Amm2, K_MPa_per_Amm2: st.K_ew, rectified: Math.max(st.rect, 0.1) }) - 1);
    lowE += p.duty * (M.epLowEnergy({ j_Amm2: p.j_Amm2, transfer: st.lowE_transfer }) - 1);
  }
  // dose: cumulative to mid-2020 from all eras
  let Q = 0;
  for (let y = 1963.9; y < 2020.6; y += 0.25) for (const p of S.socketJ(y, st, cab, phi)) Q += p.duty * p.j_Amm2 * 0.25 * M.C.YEAR;
  const dose = 1 + phi * (M.epDose({ Q_Cmm2: Q, Qref_Cmm2: st.dose_Qref, Mmax: st.dose_Mmax }) - 1);
  const solar = M.plcRate(tauMouth, T + st.dTsun_tower_C, 1) / M.plcRate(tauMouth, T, 1);
  const jS = parts.find(p => p.r.id === 'S2');
  return { parts, joule, windAC, windR, lowE, dose, Q, solar, jS, tauMouth };
}

// ---------------------------------------------------------------- results
function renderResults(casc, mech) {
  const ev = Object.fromEntries(casc.events.map(e => [e.id, e.t]));
  const req = cache.req.M, dT = cache.reqDT.dT;
  const jPeak = mech.jS ? mech.jS.j_Amm2 : 0;
  const audit = H.mechanismAudit({ ...st, SCF_M4N: 1 }, req || 1);
  const bestR = Math.min(...audit.rows.filter(r => r.ratio).map(r => r.ratio));
  const hh = H.harshness(st);
  const tiles = [
    ['Speed-up M4N-T needed', req ? '×' + f2(req, 1) : '>10⁵', 'Over the platform-end sockets on the same cables, from 1997, to fail on 10 Aug 2020'],
    ['Radar long-exposure shortfall', big(bestR) + '×', 'More current than the radar could induce, for the most favourable electroplastic mechanism'],
    ['Ordinary-creep alternative', cache.w ? '+' + f2((cache.w - 1) * 100, 0) + '% stress' : '—', `Extra local zinc stress in that one socket. Arecibo conditions are already ×${f2(hh.total, 0)} harsher than a typical socket.`],
    ['Model first failure', ev['M4N-T'] ? dateOf(ev['M4N-T']) : 'none', ev['M4N-T'] ? `${days(ev['M4N-T'], M.OBS.failures[0].t) >= 0 ? '+' : ''}${days(ev['M4N-T'], M.OBS.failures[0].t)} days vs. record (2020-08-10)` : 'With these settings M4N-T survives'],
  ];
  $('tiles').innerHTML = tiles.map(([k, n, s]) => `<div class="tile"><div class="k">${k}</div><div class="n">${n}</div><div class="s">${s}</div></div>`).join('');
  const lawName = EP_LAWS.find(l => l[0] === st.epLaw)[1];
  const mf = casc.events.filter(e => e.id.startsWith('M4-'));
  $('verdict').innerHTML = `
    <p><b>Short answer: probably not the radar.</b> Calibrated on the auxiliary platform-end sockets that never moved, the zinc at M4N-T's tower end had to creep about ${req ? f2(req, 0) : '—'}× faster. Followed from its governing equations, no electrical mechanism stores a long-term "dose", and the best of them falls short by ${big(bestR)}× in current. See <a href="#cause" data-jump="cause">Long exposure &amp; cause</a>.</p>
    <p><b>The likely cause</b> is ordinary power-law creep under unusual conditions. Arecibo's sockets carried about 46% of breaking strength as permanent dead load, at tropical temperatures, with sun on the tower tops: ×${f2(hh.total, 0)} faster creep than a typical socket. The 1997 cables used larger wires, which put ${Math.round((hh.tauAux / hh.tauMain - 1) * 100)}% more shear on the zinc. On top of that, one socket only had to be built about ${cache.w ? Math.round((cache.w - 1) * 100) : '—'}% worse than its siblings. Hurricane Maria pushed it past the point where the zinc wedge stops gripping.</p>
    <p>Timeline now driven by: <b>${lawName}</b>. Model cascade: M4N-T ${ev['M4N-T'] ? dateOf(ev['M4N-T']) : '—'}, ${mf[0] ? mf[0].id + ' ' + dateOf(mf[0].t) : 'no main failure'}, ${mf[1] ? mf[1].id + ' ' + dateOf(mf[1].t) : '—'}. Record: 10 Aug, 6 Nov, 1 Dec 2020.</p>
    <div class="flag">Socket filler: the report and the zinc samples tested (ASTM B6, 99.5% Zn) describe zinc. No magnesium plug appears in the record. The <a href="#galv" data-jump="galv">Galvanic / plug metal</a> tab lets you put Mg (or Al, Pb…) in the electrochemical circuit.</div>`;
  $('verdict').querySelectorAll('[data-jump]').forEach(a => a.onclick = (e) => { e.preventDefault(); show(a.dataset.jump); });

  // gap bars, log scale from 1 to max(req, best)*2
  const rows = [
    ['Joule heating (RF)', mech.joule], ['Electron wind, pure AC', mech.windAC], [`Electron wind, ${Math.round(Math.max(st.rect, 0.1) * 100)}% rectified`, mech.windR],
    ['Low-energy EP (Al7050 data)', mech.lowE], ['Charge-dose hypothesis (no data; set on Radar tab)', mech.dose],
    ['Ordinary creep: weaker M4N-T socket (+' + (cache.w ? Math.round((cache.w - 1) * 100) : 0) + '% stress)', cache.w ? Math.pow(cache.w, M.ZINC.n) : 1],
  ];
  const top = Math.max(req || 10, ...rows.map(r => r[1])) * 1.6;
  const pos = (v) => Math.max(0, Math.log10(Math.max(v, 1)) / Math.log10(top) * 100);
  $('gapChart').innerHTML = `<div class="bars">${rows.map(([k, v], i) => `<div class="row"><span>${k}</span><div class="track"><div class="fill" style="width:${pos(v)}%"></div>${req ? `<div class="req${i ? ' nolbl' : ''}" style="left:${pos(req)}%"></div>` : ''}</div><span class="val">×${v < 1.001 ? sci(v, 3) : f2(v, v < 10 ? 3 : 1)}</span></div>`).join('')}</div>`;
}


// ---------------------------------------------------------------- cause
function renderCause() {
  const reqM = cache.req.M ?? 1, w = cache.w;
  const d = H.doses(st), a = H.mechanismAudit({ ...st, SCF_M4N: 1 }, reqM), h = H.harshness(st);
  const odds = w ? H.tailOdds(w, st.sigmaSCF) : null;
  const best = a.rows.reduce((m, r) => r.ratio && r.ratio < m.ratio ? r : m, { ratio: Infinity });

  $('doseTable').innerHTML = `<table><tr><th>Exposure</th><th class="num">Charge ∫|j|dt (C/mm²)</th><th class="num">Joule energy ∫ρj²dt (J/m³)</th></tr>
    <tr class="hl"><td>${d.arecibo.label} <span class="cap">(${Math.round(d.arecibo.hours).toLocaleString()} h transmitting)</span></td><td class="num">${sci(d.arecibo.Q, 1)}</td><td class="num">${sci(d.arecibo.W, 1)}</td></tr>
    ${d.lab.map(l => `<tr><td>${l.label}</td><td class="num">${sci(l.Q, 1)}</td><td class="num">${sci(l.W, 1)}</td></tr>`).join('')}</table>
    <p class="cap">By total charge, Arecibo's zinc received about ${big(d.arecibo.Q / d.lab[2].Q)}× more than the zinc creep experiments. By Joule energy, the two are comparable. That is why the idea is tempting. It only works if the zinc somehow <em>remembers</em> the current.</p>`;

  $('auditTable').innerHTML = `<table><tr><th>Mechanism</th><th>Governing law</th><th>Accumulates?</th><th>Survives 2.38 GHz AC?</th><th class="num">Gives at Arecibo</th><th class="num">j needed (A/mm²)</th><th class="num">× available</th><th class="num">Field needed (W/m²)</th></tr>
    ${a.rows.map(r => `<tr><td>${r.mech}</td><td class="cap">${r.law}</td><td>${r.memory}</td><td>${r.ac}</td><td class="num">×${r.gives < 1.0001 ? '1.000' : r.gives.toFixed(4)}</td><td class="num">${r.jNeed ? sci(r.jNeed, 1) : '—'}</td><td class="num">${r.ratio ? sci(r.ratio, 1) : '—'}</td><td class="num">${r.Sneed ? sci(r.Sneed, 1) : (r.note || '—')}</td></tr>`).join('')}</table>
    <p class="cap">Available: ${sci(a.jAvail, 2)} A/mm² rms in the aux tower-socket zinc under S-band, at ${f2(a.S, 0)} W/m² on the cables and ${Math.round(a.duty * 100)}% duty. To reach ×${f2(reqM, 1)} on average, the effect must be ×${f2(a.Mon, 0)} while transmitting. Occupational exposure limits are about 50 W/m². Every needed field is at least ${big(best.Sneed / 50)}× that limit.</p>`;

  const bars = [
    ['Sustained load, 46% vs ' + Math.round(st.fleetLoadFrac * 100) + '% MBS', h.load], ['Tropical climate, ' + st.Tmean_C + ' vs ' + st.fleetT_C + ' °C', h.climate], ['Sun on tower-top sockets', h.sun],
    ['Combined: Arecibo aux tower socket vs. a typical socket', h.total], ['Aux (¼ in wires) vs original main (13/64 in) zinc', h.auxVsMain], ['Tower end vs platform end, same cable', h.towerVsPlat],
  ];
  const top = Math.max(...bars.map(b => b[1])) * 1.3, pos = (v) => Math.log10(v) / Math.log10(top) * 100;
  $('harshBars').innerHTML = `<p class="cap">Creep-rate multipliers from the same power law. Nothing here is fitted except the zinc constant A, and A cancels in every ratio.</p>
    <div class="bars">${bars.map(([k, v], i) => `<div class="row"><span>${i === 3 ? '<b>' + k + '</b>' : k}</span><div class="track"><div class="fill" style="width:${pos(v)}%;${i === 3 ? '' : 'opacity:.75'}"></div></div><span class="val">×${f2(v, 1)}</span></div>`).join('')}</div>
    <div class="readout" style="margin-top:14px">
      <div><b>${w ? '+' + f2((w - 1) * 100, 0) + '%' : '—'}</b><span>Extra zinc stress in M4N-T's socket (brooming or casting) needed to fail it on 10 Aug 2020 with no electrical effect</span></div>
      <div><b>${odds ? f2(odds.expected, 1) : '—'}</b><span>Expected sockets that bad among Arecibo's 785, at σ = ${st.sigmaSCF}</span></div>
      <div><b>${f2(h.tauAux / h.tauMain, 2)}×</b><span>Zinc shear in aux vs main sockets at nearly the same cable safety factor (2.19 vs 2.10)</span></div>
      <div><b>${cache.noMariaW ? dateOf(cache.noMariaW) : 'after 2021'}</b><span>M4N-T failure in this scenario without Maria's slip</span></div>
    </div>`;

  const Y = '<b>Yes</b>', P = 'Partly', N = 'No';
  const rows = [
    ['Failure despite cable SF > 2', Y, Y, 'Creep is time-dependent. The safety factor measures fast-load strength.'],
    ['Never seen in a century elsewhere', P, Y, `LEP has the uniqueness but not the magnitude (§2). Ordinary creep: Arecibo is ×${f2(h.total, 0)} harsher than a ${Math.round(st.fleetLoadFrac * 100)}% MBS socket at ${st.fleetT_C} °C. Few spelter sockets carry ~46% MBS as permanent dead load in the tropics.`],
    ['Young aux socket failed before 57-year-old mains', P, Y, `Bigger wires mean less bonded zinc per unit of steel strength: ${f2(h.tauAux / h.tauMain, 2)}× the shear, ×${f2(h.auxVsMain, 1)} the creep rate.`],
    ['Aux platform ends: no creep in 23 yr', P, P, `Used here to calibrate. Shade and 15.7 kip less load give ×${f2(h.towerVsPlat, 1)} vs tower ends. The rest sits inside the 1/8 in reading increments.`],
    ['All tower ends ≥ their platform ends', P, P, 'Five known pairs: 1 in 32 by pure chance. Sun and cable weight bias it the same way. Most gaps are a single 1/8 in step.'],
    ['No measurable change 2003 → 2011', Y, Y, 'The predicted rate, a few hundredths of an inch per year, stays under the 1/8 in inspection resolution over 8 years.'],
    ['Acceleration after Maria (radar largely off)', N, Y, 'Storm slip pushes a creeping socket past wedge-loss into tertiary creep. A radar-driven effect should slow when the radar stops.'],
    ['Fewer wire breaks after 1974 / none in aux', P, N, 'Neither creep model predicts wire breaks. The dry-air system (1972 mains, 1995 aux) is the simpler explanation, and the report notes it.'],
  ];
  $('scorecard').innerHTML = `<table><tr><th>Observation</th><th>Radar LEP</th><th>Ordinary creep</th><th>Why</th></tr>${rows.map(r => `<tr><td>${r[0]}</td><td style="text-align:center">${r[1]}</td><td style="text-align:center">${r[2]}</td><td class="cap">${r[3]}</td></tr>`).join('')}</table><p class="cap">Yes: explains it quantitatively · Partly: consistent but not decisive · No: contradicts it or says nothing</p>`;

  $('causeVerdict').innerHTML = `<h2>Is long-exposure electroplasticity the cause?</h2>
    <p><b>Very unlikely, on first principles.</b> To fail M4N-T on schedule, its zinc had to creep about ×${f2(reqM, 1)} faster than the platform-end sockets on the same cables. Of the ways a current can act on zinc, only electromigration leaves a lasting change. At 2.38 GHz the current reverses before atoms can move, so even with generous rectification the net drift over 23 years is nanometres. Every other route works only while current flows, so no "dose" accumulates. The strongest of them needs about ${big(best.ratio)}× more current than the radar could induce, which means about ${big(best.Sneed)} W/m² on the cables, against roughly ${f2(a.S, 0)} W/m² available. The long-exposure equivalence holds on paper (§1) but has no mechanism behind it.</p>
    <h2>Then what was the cause?</h2>
    <p><b>Most likely ordinary power-law creep of the zinc, under conditions few spelter sockets ever see.</b> Combined with Maria and one below-average socket, that is enough:</p>
    <ul>
      <li><b>Permanent high load.</b> About 46% of breaking strength, almost all dead load, 24 hours a day for decades. With creep rising as stress<sup>4.5</sup>, that alone is ×${f2(h.load, 1)} versus a socket at ${Math.round(st.fleetLoadFrac * 100)}%.</li>
      <li><b>Heat.</b> A 23.7 °C site mean plus noon sun on tower-top sockets adds ×${f2(h.climate * h.sun, 1)} versus a ${st.fleetT_C} °C climate. Zinc sits at T/Tm ≈ 0.43 here, already in its creep range.</li>
      <li><b>The 1997 cable choice.</b> The auxiliary cables used ¼ in wires. At the same safety factor, that leaves ${Math.round((h.tauAux / h.tauMain - 1) * 100)}% more shear on the zinc than the original mains, and ×${f2(h.auxVsMain, 1)} the creep rate. This explains why the young aux socket went first.</li>
      <li><b>One weak socket.</b> M4N-T needs only about ${w ? Math.round((w - 1) * 100) : '—'}% more local zinc stress than its siblings, from brooming or casting. With hand-made sockets, about ${odds ? f2(odds.expected, 0) : '—'} of 785 would be that bad. TT and NASA both found brooming imperfections, though the committee did not rank M4N-T worst.</li>
      <li><b>Maria as the trigger.</b> Storm loading added slip that took the socket past the point where the zinc wedge stops gripping. From there, tertiary creep and load shedding onto the outer wires ran to failure. The mains then failed under redistributed load once hidden wire damage had cut their margin to about 1.0.</li>
    </ul>
    <div class="flag">This is the NASA/TT diagnosis (low socket margin under high sustained load), extended with two first-principles factors that answer the committee's "why only here?": tropical temperature with solar heating, and the larger wire size in the 1997 cables. It is a better-supported explanation, not a proof. The open inputs are the socket temperature history and the real brooming scatter. Both could be measured on the recovered sockets the committee asked NSF to release.</div>`;
}

// ---------------------------------------------------------------- timeline
let tRange = [1995, 2021.2];
function renderTimeline(casc, pair) {
  const host = $('slipChart');
  if (!host.previousElementSibling.querySelector?.('button')) {
    const bar = document.createElement('div');
    [['1963–2021', [1963, 2021.2]], ['1995–2021', [1995, 2021.2]], ['2017–2021', [2017.3, 2021.1]]].forEach(([l, r], i) => {
      const b = document.createElement('button'); b.className = 'ghost' + (i === 1 ? ' on' : ''); b.textContent = l;
      b.onclick = () => { tRange = r; bar.querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); schedule(); };
      bar.appendChild(b);
    });
    host.parentElement.insertBefore(bar, host);
  }
  const clip = (h) => { const x = [], y = []; h.t.forEach((t, i) => { if (t >= tRange[0] && t <= tRange[1]) { x.push(t); y.push(h.s[i]); } }); return { x, y }; };
  const aux = clip(casc.aux.hist), plat = clip({ t: pair.plat.t, s: pair.plat.s });
  const series = [
    { ...aux, label: 'M4N-T aux tower socket', width: 2.2 },
    { ...plat, label: 'Aux platform socket (same cable)', dash: '6 4' },
    ...casc.mains.map((m, i) => ({ ...clip(m.hist), label: i === 0 ? 'M4 mains, tower sockets' : undefined, width: 1, opacity: m.id === 'M4-4' ? 0.9 : 0.45 })),
  ];
  const pts = M.OBS.slips.filter(o => o.t >= tRange[0] && o.t <= tRange[1]).map(o => ({ x: o.t, y: o.s, label: o.id, hollow: !o.id.startsWith('M4N') }));
  const vlines = [{ x: M.OBS.maria, label: 'Maria' }, ...M.OBS.failures.map((f, i) => ({ x: f.t, label: i === 0 ? 'failures' : '', row: 1 }))].filter(v => v.x >= tRange[0] && v.x <= tRange[1]);
  const bands = [{ x0: 1974.8, x1: 1997, label: 'S-band 450 kW' }, { x0: 1997, x1: 2020.6, label: 'S-band 1 MW', cls: 'b2' }];
  lineChart(host, { series, points: pts, vlines, bands, xmin: tRange[0], xmax: tRange[1], ymin: 0, xlabel: 'Year', ylabel: 'Cable pullout (in)', hlines: [{ y: st.s_c_in, label: 'wedge-loss tipping point' }], height: 340, xfmt: (v) => String(Math.round(v)) });

  // cascade table
  const rec = { 'M4N-T': M.OBS.failures[0].t, 'M4-4': M.OBS.failures[1].t };
  const mainsFail = casc.events.filter(e => e.id.startsWith('M4-'));
  const rows = [
    ['Aux M4N tower socket pulls out', casc.events.find(e => e.id === 'M4N-T')?.t, M.OBS.failures[0].t],
    ['First M4 main fails (record: M4-4)', mainsFail[0]?.t, M.OBS.failures[1].t, mainsFail[0]?.id],
    ['Second M4 main fails, platform falls (record: M4-2)', mainsFail[1]?.t, M.OBS.failures[2].t, mainsFail[1]?.id],
  ];
  $('cascadeTable').innerHTML = `<table><tr><th>Event</th><th>Model</th><th>Record</th><th class="num">Δ days</th></tr>${rows.map(([k, m, r, id]) => `<tr><td>${k}${id ? ` <span class="mono">(${id})</span>` : ''}</td><td>${dateOf(m)}</td><td>${dateOf(r)}</td><td class="num">${m ? days(m, r) : '—'}</td></tr>`).join('')}</table>`;

  // capacity chart (2017–2021)
  const cl = (h, k) => { const x = [], y = []; h.t.forEach((t, i) => { if (t >= 2017.5) { x.push(t); y.push(h[k][i]); } }); return { x, y }; };
  const m44 = casc.mains.find(m => m.id === 'M4-4'), m42 = casc.mains.find(m => m.id === 'M4-2');
  lineChart($('capChart'), {
    series: [
      { ...cl(casc.aux.hist, 'cap'), label: 'M4N-T capacity', width: 2 }, { ...cl(casc.aux.hist, 'load'), label: 'M4N-T load', dash: '2 3', width: 2 },
      { ...cl(m44.hist, 'cap'), label: 'M4-4 capacity', opacity: 0.6 }, { ...cl(m44.hist, 'load'), label: 'M4 main load', dash: '2 3', opacity: 0.6 },
      { ...cl(m42.hist, 'cap'), label: 'M4-2 capacity', opacity: 0.35 },
    ],
    vlines: M.OBS.failures.map(f => ({ x: f.t })), xmin: 2017.5, xmax: 2021.1, ylabel: 'kip', xlabel: 'Year', height: 280,
    xfmt: (v) => v.toFixed(1),
  });
}

// ---------------------------------------------------------------- structure
const FIG27 = { // post-M4N-T stowed tensions (kip), MBS; NASEM Fig. 2-7
  'B12W': [598, 1614], 'B12 (×5)': [558, 1212], 'B12E': [703, 1614], 'M12W': [700, 1314], 'M12 (×4)': [516, 1044], 'M12E': [393, 1314],
  'M8N': [529, 1314], 'M8 (×4)': [497, 1044], 'M8S': [739, 1314], 'B8N': [593, 1614], 'B8 (×5)': [535, 1212], 'B8S': [598, 1614],
  'M4 (×4)': [646, 1044], 'M4S': [609, 1314], 'B4N': [655, 1614], 'B4 (×5)': [570, 1212], 'B4S': [655, 1614],
};
function renderStructure(casc) {
  const W = 640, H = 600, cx = 320, cy = 300;
  const pol = (r, a) => [cx + r * Math.cos(a * Math.PI / 180), cy - r * Math.sin(a * Math.PI / 180)];
  const towers = { 12: 90, 8: 210, 4: 330 };
  const weight = (name) => { const [T, Mbs] = FIG27[name] || [0, 1]; return 0.6 + 6 * (T / Mbs); };
  const seg = (a, b, name, dash) => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="currentColor" stroke-width="${weight(name).toFixed(2)}" ${dash ? `stroke-dasharray="${dash}"` : ''}/>`;
  const tag = (p, name, anchor = 'middle') => { const [T, Mbs] = FIG27[name]; return `<text x="${p[0].toFixed(0)}" y="${p[1].toFixed(0)}" text-anchor="${anchor}" paint-order="stroke" stroke="var(--bg)" stroke-width="4">${name.replace(' (×4)', '×4').replace(' (×5)', '×5')} · ${(Mbs / T).toFixed(1)}</text>`; };
  const lerp = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  let svg = `<svg class="plan" viewBox="-50 -30 740 520" width="100%" style="max-width:720px">`;
  const pv = [90, 210, 330].map(a => pol(52, a));
  svg += `<polygon points="${pv.map(p => p.join(',')).join(' ')}" fill="var(--wash)" stroke="currentColor"/><text x="${cx}" y="${cy + 4}" text-anchor="middle" class="muted">platform</text>`;
  for (const [tw, a] of Object.entries(towers)) {
    const T = pol(215, a), P = pol(52, a);
    const auxN = tw == 12 ? 'M12W' : `M${tw}N`, auxS = tw == 12 ? 'M12E' : `M${tw}S`;
    const bN = tw == 12 ? 'B12W' : `B${tw}N`, bS = tw == 12 ? 'B12E' : `B${tw}S`;
    const An = pol(290, a + 6), Am = pol(292, a), As = pol(290, a - 6);
    svg += seg(T, Am, `B${tw} (×5)`, '6 3') + seg(T, An, bN, '6 3') + seg(T, As, bS, '6 3');
    svg += seg(T, P, `M${tw} (×4)`);
    const Pn = pol(46, a + 40), Ps = pol(46, a - 40);
    if (FIG27[auxN]) svg += seg(T, Pn, auxN); else svg += `<line x1="${T[0]}" y1="${T[1]}" x2="${Pn[0]}" y2="${Pn[1]}" stroke="currentColor" stroke-dasharray="1 4"/>`;
    svg += seg(T, Ps, auxS);
    // labels, staggered along each line
    const off = (p, dx, dy) => [p[0] + dx, p[1] + dy];
    const nrm = [Math.cos((a + 90) * Math.PI / 180), -Math.sin((a + 90) * Math.PI / 180)];
    svg += tag(lerp(T, P, 0.5), `M${tw} (×4)`);
    svg += FIG27[auxN] ? tag(off(lerp(T, Pn, 0.3), nrm[0] * 26, nrm[1] * 26), auxN) : `<text x="${(lerp(T, Pn, 0.3)[0] + nrm[0] * 26).toFixed(0)}" y="${(lerp(T, Pn, 0.3)[1] + nrm[1] * 26).toFixed(0)}" text-anchor="middle" class="lbl">${auxN} failed</text>`;
    svg += tag(off(lerp(T, Ps, 0.3), -nrm[0] * 26, -nrm[1] * 26), auxS);
    const [tb, mb] = FIG27[`B${tw} (×5)`];
    const bl = pol(318, a);
    svg += `<text x="${bl[0].toFixed(0)}" y="${(bl[1] + 4).toFixed(0)}" text-anchor="middle" class="muted">B${tw}: SF ${(FIG27[bN][1] / FIG27[bN][0]).toFixed(1)} / ${(mb / tb).toFixed(1)} / ${(FIG27[bS][1] / FIG27[bS][0]).toFixed(1)}</text>`;
    svg += `<rect x="${T[0] - 7}" y="${T[1] - 7}" width="14" height="14" fill="var(--bg)" stroke="currentColor" stroke-width="1.5"/><text class="lbl" x="${(T[0] + (tw == 12 ? 40 : 0)).toFixed(0)}" y="${(T[1] + (tw == 12 ? 4 : 24)).toFixed(0)}" text-anchor="middle">Tower ${tw}</text>`;
  }
  svg += `</svg>`;
  const rows = Object.entries(FIG27).map(([k, [T, Mbs]]) => `<tr${Mbs / T < 1.85 ? ' class="hl"' : ''}><td>${k}</td><td class="num">${T}</td><td class="num">${Mbs}</td><td class="num">${(Mbs / T).toFixed(2)}</td></tr>`).join('');
  $('plan').innerHTML = svg + `<p class="cap">Plan view, not to scale. Dashed lines are backstays. Labels give the safety factor (MBS ÷ tension), and line weight scales with tension ÷ MBS.</p><details><summary class="cap" style="cursor:pointer">All tensions (kip)</summary><table><tr><th>Cable</th><th class="num">Tension</th><th class="num">MBS</th><th class="num">SF</th></tr>${rows}</table></details>`;

  // statics + T4
  const need = M.groupTension(st.W_kip, st.theta, st.tiedown);
  const tt = 4 * 496 + 600;
  const modelCap = (id) => { const m = casc.mains.find(x => x.id === id); return m ? Math.min(...m.hist.cap.slice(-5)) : null; };
  $('t4table').innerHTML = `
    <div class="readout" style="margin-bottom:14px"><div><b>${need.toFixed(0)} kip</b><span>Tower-group resultant from statics</span></div><div><b>${tt} kip</b><span>TT: 4 × 496 (M4) + 600 (M4N)</span></div><div><b>${((need / tt - 1) * 100).toFixed(1)}%</b><span>Difference. Tune the angle to close it.</span></div></div>
    <table><tr><th>State</th><th class="num">M4 each (kip)</th><th class="num">Group (kip)</th><th class="num">Nominal SF</th><th class="num">Model SF (M4-4)</th></tr>
    ${M.T4_STATES.map((s, i) => { const g = s.M4 * s.nM4 + s.M4N; const cap = i === 0 ? 1044 : i === 1 ? modelCap('M4-4') : null; return `<tr class="${i === 1 ? 'hl' : ''}"><td>${s.label}</td><td class="num">${s.M4}</td><td class="num">${g}</td><td class="num">${(1044 / s.M4).toFixed(2)}</td><td class="num">${cap ? (cap / s.M4).toFixed(2) : '—'}</td></tr>`; }).join('')}</table>
    <p class="cap">Group force falls (2,584 → 2,400 → 2,124 kip) as the platform tilts and load moves to towers 8 and 12. Model SF uses the degraded capacity the cascade computes for M4-4 when it fails.</p>`;
}

// ---------------------------------------------------------------- creep
function renderCreep() {
  const cab = M.CABLES.auxMain, Le = S.LeFor(st, M.CABLES.auxMain);
  const A = S.calibratedA(st);
  const T = st.creepT + 273.15;
  const sh = M.socketShear(st.creepLoad, cab, Le, st.SCF);
  const G = M.shearModulus(T);
  const g = M.plcRate(sh.tauMouth, T, A);
  const slipYr = st.Lz_cm / 100 * g * M.C.YEAR / M.C.IN;
  $('creepReadout').innerHTML = [
    [(sh.tauAvg / 1e6).toFixed(2) + ' MPa', 'Mean wire–zinc shear'], [(sh.tauMouth / 1e6).toFixed(1) + ' MPa', 'Shear at the mouth'],
    [sci(sh.tauMouth / G, 2), 'τ/G (power-law regime ~10⁻⁴–10⁻³)'], [(T / M.ZINC.Tm).toFixed(3), 'Homologous T/Tm'],
    [sci(g, 2) + ' s⁻¹', 'Shear strain rate'], [sci(slipYr, 2) + ' in/yr', 'Predicted pullout rate'],
    [sci(A, 2), 'Calibrated A (Frost–Ashby order 10⁵–10⁶)'], [(1314 / st.creepLoad).toFixed(2), 'Nominal safety factor'],
  ].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');

  const taus = []; for (let e = -0.3; e <= 1.7; e += 0.02) taus.push(10 ** e * 1e6);
  const temps = [20, 26, 35, 50];
  lineChart($('creepChart'), {
    series: temps.map((c, i) => ({ x: taus.map(t => t / 1e6), y: taus.map(t => M.plcRate(t, c + 273.15, A) * st.Lz_cm / 100 * M.C.YEAR / M.C.IN), label: `${c} °C`, width: c === 26 ? 2.2 : 1.2, dash: ['', '', '4 3', '1 3'][i], opacity: c === 26 ? 1 : 0.7 })),
    points: [[600, 'M4N 600'], [730, 'Maria peak'], [1314 / 1.6, 'SF 1.6']].map(([L, lab]) => { const t = M.socketShear(L, cab, Le, st.SCF).tauMouth; return { x: t / 1e6, y: M.plcRate(t, 299.15, A) * st.Lz_cm / 100 * M.C.YEAR / M.C.IN, label: lab }; }),
    hlines: [{ y: 0.75 / 23, label: 'observed M4N-T average, 1997–2019' }],
    logX: true, logY: true, xlabel: 'Shear stress at mouth (MPa)', ylabel: 'Pullout rate (in/yr)', height: 320,
  });
  const dTs = []; for (let d = 0; d <= 40; d += 0.5) dTs.push(d);
  lineChart($('tempChart'), {
    series: [{ x: dTs, y: dTs.map(d => M.plcRate(1e7, st.Tmean_C + 273.15 + d, 1) / M.plcRate(1e7, st.Tmean_C + 273.15, 1)), label: 'Creep-rate multiplier', width: 2 }],
    hlines: cache.req?.M ? [{ y: cache.req.M, label: `needed ×${f2(cache.req.M, 1)}` }] : [], logY: true,
    xlabel: 'Extra zinc temperature (°C)', ylabel: 'Rate multiplier', height: 240,
  });
}

// ---------------------------------------------------------------- EM
function renderEM(mech) {
  const t = 2005, cab = M.CABLES.auxMain;
  const sockets = [['Aux tower', st.phi_auxTower, M.CABLES.auxMain], ['Aux platform', st.phi_auxPlatform, M.CABLES.auxMain], ['Main tower', st.phi_mainTower, M.CABLES.origMain]];
  const rows = M.RADARS.map(r => {
    const Sx = S_of(r), f = M.fieldsFromS(Sx), I = M.inducedCurrent({ S: Sx, D_m: cab.D_in * M.C.IN, g: st.g });
    const per = sockets.map(([n, phi, c]) => M.zincCurrentDensity({ I, phi, cable: c, f: r.f, Le_m: S.LeFor(st, c) }));
    return { r, S: Sx, f, I, per };
  });
  function S_of(r) { return S.radarS(r.Pavg, st); }
  $('emTable').innerHTML = `<table>
    <tr><th>Transmitter</th><th class="num">S (W/m²)</th><th class="num">E rms (V/m)</th><th class="num">H rms (A/m)</th><th class="num">I cable (A)</th><th class="num">Skin δ Zn (µm)</th>${sockets.map(s => `<th class="num">j ${s[0]} (A/mm²)</th>`).join('')}<th class="num">Joule (W)</th></tr>
    ${rows.map(({ r, S: s, f, I, per }) => `<tr><td>${r.label}<br><span class="cap">${r.from.toFixed(0)}–${r.to.toFixed(0)}${r.note ? ' · ' + r.note : ''}</span></td><td class="num">${f2(s, 1)}</td><td class="num">${f2(f.Erms, 0)}</td><td class="num">${f2(f.Hrms, 3)}</td><td class="num">${sci(I, 2)}</td><td class="num">${f2(per[0].delta * 1e6, 2)}</td>${per.map(p => `<td class="num">${sci(p.j_Amm2, 2)}</td>`).join('')}<td class="num">${sci(per[0].P, 1)}</td></tr>`).join('')}
  </table><p class="cap">Physical-optics estimate: surface current ≈ H × cable perimeter × coupling gain. Current crosses the zinc along every wire surface, one skin depth deep. Values while transmitting. Multiply by duty for time averages.</p>`;

  // j vs thresholds: log bars
  const lo = -6, hi = 3, pos = (v) => (Math.log10(Math.max(v, 10 ** lo)) - lo) / (hi - lo) * 100;
  const refs = [
    ['Bumgardner 2020, Al7050 low-energy EP', 0.035], ['Typical EP threshold (Conrad; Al, Cu, Zn)', 10], ['Electrically-assisted forming', 100],
    ['Stashenko 1983, Zn single-crystal pulses', 500],
  ];
  const mine = rows.flatMap(({ r, per }) => [[`${r.label}: aux tower`, per[0].j_Amm2, true], [`${r.label}: main tower`, per[2].j_Amm2, true]]);
  $('jChart').innerHTML = `<div class="bars">${[...mine, ...refs].map(([k, v, me]) => `<div class="row"><span>${me ? '<b>' + k + '</b>' : k}</span><div class="track"><div class="fill" style="width:${pos(v)}%;${me ? '' : 'opacity:.35'}"></div></div><span class="val">${sci(v, 1)}</span></div>`).join('')}</div><p class="cap">Log scale, 10⁻⁶ to 10³ A/mm². The Stashenko value is order-of-magnitude, from pulsed tests cited in NASEM App. C.</p>`;

  const P_solar = 1000 * 0.35 * 0.12; // W: irradiance × absorptance (white paint) × projected area
  const sumJoule = rows.reduce((a, r) => a + r.per[0].P, 0);
  $('emNotes').innerHTML = `
    <h3>Reading this</h3>
    <p><b>Heat.</b> The radar dissipates about ${sci(sumJoule, 1)} W in the zinc of a socket. Midday sun puts roughly ${P_solar.toFixed(0)} W into the same painted socket. If temperature drove the acceleration, the sun would dominate it, and the sun shines on platform sockets too.</p>
    <p><b>Direction.</b> At 2.38 GHz the current reverses every 0.2 ns. Electron-wind force is linear in current, so it averages to zero. Only the creep law's curvature (∝ (τ<sub>ew</sub>/τ)²) and any rectified DC part survive. Corroded Zn/ZnO/steel contacts can rectify, and the zinc carbonate the committee saw makes that plausible. It has not been measured.</p>
    <p><b>Depth.</b> The skin depth in zinc is ${f2(M.skinDepth(2.38e9, M.ZINC.rho) * 1e6, 1)} µm at S-band. Any EP effect is confined to a film around each wire, exactly at the wire–zinc interface that carries the shear. That is a point <em>for</em> the hypothesis: the current is concentrated where it would matter.</p>
    <p><b>Timing.</b> After Maria the 430 MHz feed was gone, and S-band ran only in campaigns, yet pullout <em>accelerated</em>. If the radar kept running, the required multiplier is ×${f2(cache.reqOn?.M, 1)}. If it stopped after Maria, it rises to ×${f2(cache.reqOff?.M, 1)} for 1997–2017, and the 2017–2020 acceleration must come entirely from storm damage and tertiary creep. An electrical mechanism explains the slow 1997–2017 phase. It does not explain the fast final phase.</p>`;
}

// ---------------------------------------------------------------- galvanic
function renderGalv() {
  const base = { rhoFilm: st.rhoFilm, filmThk_m: st.filmThk_um * 1e-6, path_m: st.path_mm / 1000, width_m: st.width_mm / 1000, rp_ohm_m2: st.rp, area_m2: st.area_cm2 / 1e4 };
  const g = M.galvanicCouple({ anode: st.anode, cathode: st.cathode, ...base });
  const jdc = M.dcZincDensity(g.I * st.galvanicPath, M.CABLES.auxMain);
  const { tauMouth } = M.socketShear(600, M.CABLES.auxMain, S.LeFor(st, M.CABLES.auxMain), st.SCF);
  const ew = M.epElectronWind({ tau: tauMouth, j_Amm2: jdc / Math.SQRT2, K_MPa_per_Amm2: st.K_ew, rectified: 0, ac: false });
  const lowE = M.epLowEnergy({ j_Amm2: jdc, transfer: st.lowE_transfer });
  const a = M.METALS[st.anode], c = M.METALS[st.cathode];
  $('galvReadout').innerHTML = [
    [(g.dE >= 0 ? '' : '') + g.dE.toFixed(2) + ' V', `Driving potential, ${a.label} → ${c.label}`],
    [sci(g.Rfilm, 2) + ' Ω', 'Film (ionic) resistance'], [sci(g.Rpol, 2) + ' Ω', 'Polarisation resistance'],
    [sci(g.I * 1e3, 2) + ' mA', 'Couple current (wet)'], [sci(jdc, 2) + ' A/mm²', 'DC density in the zinc plug'],
    [sci(g.thinning_um_yr, 2) + ' µm/yr', `${a.label} consumed (wet time)`], [sci(g.H2_mol_yr * 22.4, 2) + ' L/yr', 'H₂ evolved at the cathode'],
    ['×' + sci(ew, 3), 'Electron-wind creep multiplier (DC)'], ['×' + sci(lowE, 3), 'Low-energy EP multiplier (DC)'],
  ].map(([b, s]) => `<div><b>${b}</b><span>${s}</span></div>`).join('');

  const rhos = []; for (let e = -1; e <= 5; e += 0.05) rhos.push(10 ** e);
  const galvSeries = ['Mg', 'Zn', 'Al', 'Pb', 'Fe'].filter(k => k !== st.cathode && M.METALS[k].E < M.METALS[st.cathode].E);
  if (!galvSeries.length) { $('galvChart').innerHTML = '<p class="cap">Nothing in the list is more active than this cathode, so no galvanic current flows.</p>'; } else lineChart($('galvChart'), {
    series: ['Mg', 'Zn', 'Al', 'Pb', 'Fe'].filter(k => k !== st.cathode && M.METALS[k].E < M.METALS[st.cathode].E).map((k, i) => ({ x: rhos, y: rhos.map(r => M.galvanicCouple({ anode: k, cathode: st.cathode, ...base, rhoFilm: r }).I * 1e3), label: `${M.METALS[k].label} → ${c.label}`, width: k === st.anode ? 2.4 : 1.2, dash: ['', '5 3', '2 3', '8 3 2 3', '1 2'][i] })),
    vlines: [{ x: st.rhoFilm, label: 'setting' }], logX: true, logY: true, xlabel: 'Film resistivity (Ω·m)', ylabel: 'Couple current (mA)', height: 300,
  });
  $('galvNotes').innerHTML = `
    <h3>What a magnesium plug would change</h3>
    <p>Magnesium sits about ${(M.METALS.Zn.E - M.METALS.Mg.E).toFixed(2)} V below zinc in the galvanic series. In a wet film, a Mg element in contact with the zinc and steel would become the anode for both. It would drive a DC current through the zinc that does <em>not</em> reverse, so electron-wind and polarity-dependent EP effects would not cancel the way radar current does. It would also push more cathodic current onto the steel wires, raising hydrogen evolution at the wires. NASEM Appendix C names hydrogen-assisted cracking as a known risk of zinc–steel couples.</p>
    <p>The catch is resistance. Atmospheric films are thin and resistive, so currents come out at milliamps or less, and the current spreads across a plug about 13 cm across. With these settings, the DC density in the zinc is ${sci(jdc, 1)} A/mm², about ${sci(0.035 / Math.max(jdc, 1e-30), 1)}× below the lowest EP threshold reported for any metal. The electrochemical effect on the zinc and on hydrogen is real. The mechanical creep effect is likely tiny unless the current is concentrated.</p>
    <p class="cap">Galvanic series potentials vs SCE in flowing seawater (ASTM G82 practice / LaQue). Film resistance ρL/(t·w). Polarisation is linearised (2·r<sub>p</sub>/A). Faraday's law gives anode loss and H₂ (×22.4 L/mol at STP).</p>`;
}

// ---------------------------------------------------------------- sources
function renderSources() {
  $('sources').innerHTML = `
  <h2>Assumptions</h2>
  <table>
    <tr><th>Quantity</th><th>Value</th><th>Basis</th></tr>
    <tr><td>Cable data (diameters, wire counts, MBS)</td><td>Fig. 1-7</td><td>NASEM 2024 after TT 2022. Aux backstay wires area-averaged.</td></tr>
    <tr><td>Stowed tensions and SF</td><td>Fig. 2-7, text</td><td>TT analysis. Pre-failure M4 = 496 kip is inferred by conserving Tower-4 group force with M4N-T at ~600 kip.</td></tr>
    <tr><td>Zinc PLC constants</td><td>n = 4.5, Q = 91.7 kJ/mol, D₀ = 1.3×10⁻⁵ m²/s, G₀ = 49 GPa, b = 0.266 nm, Tm = 693 K</td><td>Frost &amp; Ashby (1982) ch. 6. A is calibrated (Assumption 1). The calibrated value lands at the book's order of magnitude, which is an independent check.</td></tr>
    <tr><td>1. Ordinary socket creep</td><td>${st.baseSlip_in} in / ${st.baseYears} yr</td><td>No spelter-socket creep failure in a century of use (NASEM Preface)</td></tr>
    <tr><td>Initial seating</td><td>⅜ in</td><td>Lehigh test: seating in the first 18 h of service load</td></tr>
    <tr><td>Embedded length, SCF, creep zone</td><td>${st.Le_in} in, ${st.SCF}, ${st.Lz_cm} cm</td><td>Basket ≈ 5 × rope diameter. Shear lag concentrates load at the mouth (NESC FE). 5 cm zone from NASEM ch. 3</td></tr>
    <tr><td>Tipping point and damage</td><td>s<sub>c</sub>, k<sub>w</sub>, loss, β</td><td>Phenomenological. NASEM describes wedge relief past partial pullout and load transfer to outer wires. β for the mains is fitted to the 6 Nov 2020 failure.</td></tr>
    <tr><td>Radar powers and dates</td><td>430 MHz 150 kW avg · S-band 450 kW (1974) · 1 MW CW (1997)</td><td>NASEM ch. 1. Post-Maria status from NASEM ch. 2 and JPL (Dec 2017).</td></tr>
    <tr><td>Field on cables</td><td>${st.S_per_MW} W/m² per MW</td><td>Power over the ~213 m illuminated aperture column. Order-of-magnitude only.</td></tr>
    <tr><td>Induced current</td><td>I ≈ g·H·πD</td><td>Physical optics. g carries all resonance and geometry uncertainty.</td></tr>
    <tr><td>Site temperature</td><td>23.7 °C mean</td><td>Arecibo Observatory station, 1981–2010 (CIMH Caribbean climatology)</td></tr>
    <tr><td>Calibration of A (default)</td><td>≤ 1/16 in creep in 23 yr</td><td>Aux platform-end sockets: 4 of 5 never moved past the ⅜ in seating (NASEM ch. 3)</td></tr>
    <tr><td>Solar heating</td><td>6.4 °C noon rise, tower sockets</td><td>Surface heat balance αG/(πh), α 0.3, G 1,000 W/m², h 15 W/m²K. Platform sockets assumed half-shaded.</td></tr>
    <tr><td>Fleet comparison</td><td>33% MBS sustained, 12 °C</td><td>Assumed typical bridge hanger or stay socket in a temperate climate. Adjustable.</td></tr>
    <tr><td>Electron wind coefficient</td><td>(ρ<sub>D</sub>/N<sub>D</sub>) n<sub>e</sub> e / b, ρ<sub>D</sub>/N<sub>D</sub> = 10⁻²⁵ Ω·m³</td><td>Free-electron estimate (Conrad; Lahiri et al. 2019). Ab-initio upper range: MPa at 10⁸–10⁹ A/m² (Gurrutxaga-Lerma).</td></tr>
    <tr><td>Electromigration</td><td>Z* = 3, boundary diffusion Q = 60.5 kJ/mol</td><td>Order-of-magnitude values for zinc</td></tr>
    <tr><td>EP laws</td><td>three options</td><td>Electron wind (Conrad), low-energy EP (Bumgardner 2020, Al7050), and the committee's long-term low-current hypothesis, written as a charge dose</td></tr>
  </table>
  <h2 style="margin-top:28px">Sources</h2>
  <ul>
    <li>National Academies of Sciences, Engineering, and Medicine (2024). <em>Failure Analysis of the Arecibo Observatory 305-Meter Telescope Collapse.</em> <a href="https://doi.org/10.17226/26982">doi:10.17226/26982</a></li>
    <li>Thornton Tomasetti (2022). <em>Arecibo Telescope Collapse: Forensic Investigation</em>, NN20209. <a href="https://www.thorntontomasetti.com/sites/default/files/2022-08/TT-Arecibo-Forensic-Investigation-Report.pdf">PDF</a></li>
    <li>Harrigan et al. (2021). <em>Arecibo Observatory Auxiliary M4N Socket Termination Failure Investigation</em>, NASA/TM-20210017934. <a href="https://ntrs.nasa.gov/citations/20210017934">NTRS</a></li>
    <li>Frost, H.J. &amp; Ashby, M.F. (1982). <em>Deformation-Mechanism Maps</em>, ch. 6 (zinc). <a href="https://defmech.engineering.dartmouth.edu/chapter_6.htm">online</a></li>
    <li>Bumgardner, C.H. et al. (2020). Low energy electroplasticity in aluminum alloys. <em>Mater. Sci. Eng. A</em> 798, 140235. <a href="https://doi.org/10.1016/j.msea.2020.140235">doi</a></li>
    <li>Conrad, H. (1998). Some effects of an electric field on the plastic deformation of metals and ceramics. <em>Mater. Res. Innov.</em> 2, 1–8.</li>
    <li>Stashenko, Troitskii &amp; Spitsyn (1983). Action of current pulses on zinc single crystals during creep. <em>Phys. Status Solidi (a)</em> 79, 549.</li>
    <li>Lahiri, Shanthraj &amp; Roters (2019). Understanding the mechanisms of electroplasticity from a crystal plasticity perspective. <em>MSMSE</em> 27, 085006.</li>
    <li>Conrad, Sprecher et al.: Zn single-crystal EP threshold 10³–10⁴ A/cm² (DTIC ADA301673).</li>
    <li>Gurrutxaga-Lerma, B. Ab initio theory of electron drag and wind forces on dislocations. <em>Phys. Rev. Materials</em>.</li>
    <li>Caribbean Institute for Meteorology and Hydrology: Arecibo Observatory mean temperature 1981–2010.</li>
    <li>Taylor et al. (2019). Arecibo radar observations of (3200) Phaethon, Dec 2017. <a href="https://arxiv.org/abs/1902.00969">arXiv:1902.00969</a></li>
  </ul>
  <p class="cap">Figures from the reports are not reproduced here. Numbers are cited with their figure or page.</p>`;
}

// ---------------------------------------------------------------- tabs
function show(id) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === id));
  document.querySelectorAll('.tab').forEach(s => s.classList.toggle('on', s.id === id));
  history.replaceState(null, '', '#' + id);
  schedule();
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => show(b.dataset.tab));
window.addEventListener('resize', schedule);
window.addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && document.getElementById(h)?.classList.contains('tab') && !document.getElementById(h).classList.contains('on')) show(h); });

buildControls();
renderSources();
show(location.hash.slice(1) || 'results');
