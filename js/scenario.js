// Scenario layer: turns slider state into socket simulations and the
// Tower-4 failure cascade. Pure functions; used by the page and by tests.
import * as M from './model.js';

export const DEFAULTS = {
  // socket mechanics
  Le_in: 16, SCF: 4, Lz_cm: 5, Tmean_C: 23.7, Tamp_C: 4,
  // calibration reference: 'fleet' = a typical socket elsewhere, 'arecibo' = an ordinary socket under Arecibo's own conditions
  calMode: 'platform', fleetLoadFrac: 0.33, fleetT_C: 12, SCF_M4N: 1,
  // solar heating (peak rise at noon, degC); platform-end sockets partly shaded
  sunPk_tower: 6.4, sunPk_platform: 3.2, sunPk_main: 6.4,
  baseSlip_in: 0.0625, baseYears: 50,      // calibration: an ordinary socket creeps <= 1/16 in over 50 yr
  seat_in: 0.375, s_c_in: 0.75, s_f_in: 2.5, kw: 1.5, loss: 0.55,
  maria_ds_in: 0.25, maria_on: true, kJump: 1.0, beta_main: 0.808, qM4: [0.427, 0.457, 0.437, 1.25], autoBeta: true, sigmaSCF: 0.15,
  dTsun_tower_C: 0, dTsun_platform_C: 0,   // extra sustained offsets (hypothesis knob)
  // electromagnetics
  S_per_MW: 28, g: 1, duty430: 0.10, dutyS: 0.05, rect: 0.0, K_ew: 1e-3,
  sbandAfterMaria: true,
  phi_auxTower: 1.0, phi_auxPlatform: 0.1, phi_mainTower: 0.2,
  // EP law
  epLaw: 'workmanship',    // workmanship | none | wind | lowE | dose | required
  lowE_transfer: 1, dose_Qref: 1e5, dose_Mmax: 1, reqM: null,
  // galvanic
  anode: 'Mg', cathode: 'Zn', rhoFilm: 100, filmThk_um: 100, path_mm: 10, width_mm: 300, rp: 1, area_cm2: 100,
  galvanicPath: 0.5,
};

export function radarS(P, st) { return st.S_per_MW * P / 1e6; }

// Active radars at time t, honouring the Maria switch.
export function activeRadars(t, st) {
  return M.RADARS.filter(r => {
    let to = r.to;
    if (r.id === 'S2' && !st.sbandAfterMaria && t > M.OBS.maria) return false;
    return t >= r.from && t < to;
  });
}

// Current density in a socket's zinc while each radar is on.
export function socketJ(t, st, cable, phi) {
  return activeRadars(t, st).map(r => {
    const S = radarS(r.Pavg, st);
    const I = M.inducedCurrent({ S, D_m: cable.D_in * M.C.IN, g: st.g });
    const z = M.zincCurrentDensity({ I, phi, cable, f: r.f, Le_m: LeFor(st, cable) });
    const duty = r.id === '430' ? st.duty430 : st.dutyS;
    return { r, S, I, duty, ...z };
  });
}

// Electromagnetic creep multiplier, time-averaged over transmitter duty.
export function emMultFactory(st, cable, phi, loadFn) {
  return (t, Q) => {
    if (st.epLaw === 'none' || st.epLaw === 'workmanship') return { M: 1, j: 0 };
    if (st.epLaw === 'required') {
      // step on with the 1997 S-band upgrade at the required strength, scaled by path factor
      const on = t >= 1997 && (st.sbandAfterMaria || t < M.OBS.maria);
      return { M: on ? 1 + (st.reqM - 1) * phi : 1, j: 0 };
    }
    const parts = socketJ(t, st, cable, phi);
    let Mavg = 1, jbar = 0;
    for (const p of parts) {
      let Mon = 1;
      if (st.epLaw === 'wind') {
        const { tauMouth } = M.socketShear(loadFn(t), cable, LeFor(st, cable), st.SCF);
        Mon = M.epElectronWind({ tau: tauMouth, j_Amm2: p.j_Amm2, K_MPa_per_Amm2: st.K_ew, rectified: st.rect });
      } else if (st.epLaw === 'lowE') {
        Mon = M.epLowEnergy({ j_Amm2: p.j_Amm2, transfer: st.lowE_transfer });
      } else if (st.epLaw === 'dose') {
        Mon = M.epDose({ Q_Cmm2: Q, Qref_Cmm2: st.dose_Qref, Mmax: st.dose_Mmax });
      }
      Mavg += p.duty * (Mon - 1);
      jbar += p.duty * p.j_Amm2;
    }
    return { M: Mavg, j: jbar };
  };
}

export const LeFor = (st, cable) => st.Le_in * M.C.IN * cable.D_in / 3.25;   // basket scales with rope diameter

export function calibratedA(st) {
  // 'platform': Arecibo's own aux platform-end sockets showed no creep beyond
  //   seating in 23 yr  -> <= baseSlip over 23 yr at their load, climate, shade
  // 'fleet':    a typical socket elsewhere -> <= baseSlip over baseYears at fleet load/temperature
  // 'arecibo':  an ordinary socket under Arecibo tower conditions (no sun) -> baseSlip over baseYears
  const mode = st.calMode;
  if (mode === 'platform') return M.calibrateA({
    cable: M.CABLES.auxMain, T_kip: 600 - 15.7, Tmean: st.Tmean_C + 273.15, Tamp: st.Tamp_C, sunPk: st.sunPk_platform,
    Le_m: LeFor(st, M.CABLES.auxMain), SCF: st.SCF, Lz_m: st.Lz_cm / 100, targetSlip_in: st.baseSlip_in, years: 23,
  });
  const fleet = mode === 'fleet';
  return M.calibrateA({
    cable: M.CABLES.auxMain, T_kip: fleet ? st.fleetLoadFrac * M.CABLES.auxMain.MBS : 600,
    Tmean: (fleet ? st.fleetT_C : st.Tmean_C) + 273.15, Tamp: st.Tamp_C, sunPk: 0,
    Le_m: LeFor(st, M.CABLES.auxMain), SCF: st.SCF, Lz_m: st.Lz_cm / 100,
    targetSlip_in: st.baseSlip_in, years: st.baseYears,
  });
}

function sockParams(st, A, o) {
  return {
    cable: o.cable, load: o.load, t0: o.t0, t1: o.t1, dt_yr: o.dt ?? 1 / 365,
    A, Le_m: LeFor(st, o.cable), SCF: st.SCF * (o.scfMult ?? 1), Lz_m: st.Lz_cm / 100,
    Tmean: st.Tmean_C + 273.15 + (o.dTsun ?? 0), Tamp: st.Tamp_C, dTsun: 0, sunPk: o.sunPk ?? 0,
    emMult: emMultFactory(st, o.cable, o.phi, o.load),
    s0_in: o.s0 ?? st.seat_in, seat_in: st.seat_in, beta: o.beta ?? 0, kJump: st.kJump, s_c_in: st.s_c_in, s_f_in: st.s_f_in, kw: st.kw, loss: st.loss * (o.quality ?? 1),
    events: st.maria_on ? [{ t: M.OBS.maria, ds_in: st.maria_ds_in * (o.mariaScale ?? 1) }] : [],
  };
}

// Single auxiliary main cable, tower vs platform end, 1997 -> 2021.
export function auxPair(st) {
  const A = calibratedA(st);
  const load = () => 600;
  const tower = M.simulateSocket(sockParams(st, A, { cable: M.CABLES.auxMain, load, t0: 1997, t1: 2021, phi: st.phi_auxTower, dTsun: st.dTsun_tower_C, sunPk: st.sunPk_tower, scfMult: st.SCF_M4N, dt: 1 / 120 }));
  const plat = M.simulateSocket(sockParams(st, A, { cable: M.CABLES.auxMain, load: () => 600 - 15.7, t0: 1997, t1: 2021, phi: st.phi_auxPlatform, dTsun: st.dTsun_platform_C, sunPk: st.sunPk_platform, dt: 1 / 120, mariaScale: 0 }));
  return { A, tower, plat };
}

// Find the uniform EM multiplier that makes M4N-T fail on its real date.
export function solveRequiredM(st) {
  const target = M.OBS.failures[0].t;
  let lo = 1, hi = 1e5;
  const fails = (m) => {
    const s2 = { ...st, epLaw: 'required', reqM: m };
    const r = auxPair(s2).tower;
    return r.failT ?? 9999;
  };
  if (fails(hi) > target) return { M: null };
  for (let i = 0; i < 40; i++) {
    const mid = Math.sqrt(lo * hi);
    if (fails(mid) > target) lo = mid; else hi = mid;
  }
  return { M: Math.sqrt(lo * hi) };
}

// Uniform temperature rise (no EM) that would do the same job.
export function solveRequiredDT(st) {
  const target = M.OBS.failures[0].t;
  let lo = 0, hi = 80;
  const fails = (dT) => auxPair({ ...st, epLaw: 'none', dTsun_tower_C: dT }).tower.failT ?? 9999;
  if (fails(hi) > target) return { dT: null };
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (fails(mid) > target) lo = mid; else hi = mid; }
  return { dT: (lo + hi) / 2 };
}

// Tower-4 cascade: M4N-T plus four M4 mains (original cable, 1963 ->), on a
// shared clock with load redistribution from TT's analysis (NASEM Fig 2-7).
// Mains differ only in workmanship/damage quality q (M4-4 had the most
// recorded wire breaks, so it is given the worst q by default).
export function cascade(st) {
  const A = calibratedA(st);
  const qual = st.qM4;
  const mk = (cable, phi, extra = {}) => sockParams(st, A, { cable, load: () => 0, t0: 0, t1: 0, phi, ...extra });
  const aux = { id: 'M4N-T', p: mk(M.CABLES.auxMain, st.phi_auxTower, { dTsun: st.dTsun_tower_C, sunPk: st.sunPk_tower, scfMult: st.SCF_M4N }), s: st.seat_in, Q: 0, alive: true, t0: 1997, hist: { t: [], s: [], cap: [], load: [] }, failT: null };
  const mains = qual.map((q, i) => ({ id: `M4-${i + 1}`, q, p: mk(M.CABLES.origMain, st.phi_mainTower, { beta: st.beta_main * q, sunPk: st.sunPk_main }), s: st.seat_in, Q: 0, alive: true, t0: 1963.9, hist: { t: [], s: [], cap: [], load: [] }, failT: null }));
  const all = [aux, ...mains];
  const events = [];
  const nMains = () => mains.filter(m => m.alive).length;
  const mainLoad = (t) => {
    if (aux.alive) return t < 1997 ? 1044 / 1.98 : 496;
    const n = nMains();
    const s4 = M.T4_STATES.find(s => s.nM4 === n && s.M4N === 0);
    return s4 ? s4.M4 : 1062 * 2 / Math.max(n, 1);
  };
  let prevMainL = null, mariaDone = false;
  for (let t = 1963.9; t <= 2021.5;) {
    const dt = t < 2017 ? 1 / 12 : 1 / 730;
    const Lm = mainLoad(t);
    const jump = prevMainL !== null && Lm > prevMainL ? Lm - prevMainL : 0;
    prevMainL = Lm;
    const maria = st.maria_on && !mariaDone && t >= M.OBS.maria;
    if (maria) mariaDone = true;
    for (const k of all) {
      if (!k.alive || t < k.t0) continue;
      const L = k === aux ? 600 : Lm;
      if (maria) k.s += st.maria_ds_in * (k === aux ? 1 : 0.5);
      if (jump && k !== aux) k.s += st.kJump * jump / k.p.cable.MBS;
      const s = M.socketState(k.p, k.s, L, t, k.Q);
      k.hist.t.push(t); k.hist.s.push(k.s); k.hist.cap.push(s.cap); k.hist.load.push(L);
      if (L >= s.cap || k.s >= st.s_f_in) { k.alive = false; k.failT = t; events.push({ id: k.id, t }); continue; }
      k.Q += s.j * dt * M.C.YEAR;
      k.s += s.rate_in_yr * dt;
    }
    if (nMains() <= 1) break;
    t += dt;
  }
  events.sort((a, b) => a.t - b.t);
  return { aux, mains, events };
}

// Hidden-damage coefficient that makes the first main fail on 6 Nov 2020.
export function solveBetaMain(st) {
  const target = M.OBS.failures[1].t;
  const first = (b) => { const c = cascade({ ...st, beta_main: b }); const e = c.events.find(x => x.id.startsWith('M4-')); return e ? e.t : 9999; };
  let lo = 0, hi = 4;
  if (first(hi) > target) return { beta: null };
  if (first(lo) <= target) return { beta: 0 };
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (first(mid) > target) lo = mid; else hi = mid; }
  return { beta: (lo + hi) / 2 };
}
