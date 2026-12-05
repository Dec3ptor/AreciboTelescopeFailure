// First-principles tests of the committee's long-exposure, low-current
// electroplasticity (LEP) idea, and of the ordinary-creep alternative.
import * as M from './model.js';
import * as S from './scenario.js';

const kT = (T) => M.C.kB * T;
const E = 1.602176634e-19;

// --- Zinc constants needed here (Frost & Ashby 1982, zinc table) -----------
export const ZN_EXTRA = {
  ne: 1.31e29,          // m^-3 conduction electrons (2 per atom x 6.57e28 atoms/m3)
  rhoD_ND: 1e-25,       // ohm m^3 specific dislocation resistivity (typical metals 1e-25..1e-24)
  Zstar: 3,             // |effective valence| for electromigration in Zn (order of magnitude)
  D0b: 2.6e-5, Qb: 60.5e3, // m2/s, J/mol: boundary/core diffusion
};

// Electron-wind shear stress per unit current density from the free-electron
// momentum-transfer argument:  tau_ew = (rho_D/N_D) * n_e * e * j / b
export function windCoefficient_MPa_per_Amm2(x = ZN_EXTRA) {
  return x.rhoD_ND * x.ne * E / M.ZINC.b * 1e6 / 1e6; // Pa per A/m2 -> MPa per A/mm2
}

// Electromigration drift of zinc atoms along grain boundaries
// v = D_b Z* e rho j / kT   (only a DC component produces net drift)
export function electromigrationDrift(j_DC_Amm2, T, x = ZN_EXTRA) {
  const Db = x.D0b * Math.exp(-x.Qb / (M.C.R * T));
  return Db * x.Zstar * E * M.ZINC.rho * j_DC_Amm2 * 1e6 / kT(T); // m/s
}

// Barrier-lowering (charge imbalance at defects, Kim et al. 2020) as an
// upper bound: dF/kT = kappa*|j|, kappa set so the Bumgardner 2020 result
// (x1.38 creep at 0.035 A/mm2) holds with NO threshold. Symmetric in j, so AC survives.
export const KAPPA = Math.log(1.38) / 0.035;   // per A/mm2
export function barrierMultiplierAC(jrms_Amm2, kappa = KAPPA) {
  const jp = jrms_Amm2 * Math.SQRT2; let s = 0; const N = 64;
  for (let i = 0; i < N; i++) s += Math.exp(kappa * jp * Math.abs(Math.sin(2 * Math.PI * (i + 0.5) / N)));
  return s / N;
}

// Exposure "doses": what the committee's equivalence would compare.
export function doses(st) {
  const cab = M.CABLES.auxMain;
  let Q = 0, W = 0, hours = 0;
  for (let y = 1997; y < 2020.6; y += 0.05) {
    for (const p of S.socketJ(y, st, cab, st.phi_auxTower)) {
      const dt = p.duty * 0.05 * M.C.YEAR;
      Q += p.j_Amm2 * dt;                               // C/mm2 (|j| integral)
      W += M.ZINC.rho * (p.j_Amm2 * 1e6) ** 2 * dt;     // J/m3 Joule energy
      hours += dt / 3600;
    }
  }
  return {
    arecibo: { Q, W, hours, label: 'Arecibo aux tower socket, 1997–2020' },
    lab: [
      { label: 'Bumgardner 2020 (Al7050, 0.035 A/mm², ~1 h assumed)', j: 0.035, t: 3600 },
      { label: 'Conrad et al. (Zn crystals, 1,000 A/mm², 10 × 100 µs)', j: 1000, t: 1e-3 },
      { label: 'Stashenko 1983 (Zn creep, ~500 A/mm², ~1 s total)', j: 500, t: 1 },
    ].map(l => ({ ...l, Q: l.j * l.t, W: M.ZINC.rho * (l.j * 1e6) ** 2 * l.t })),
  };
}

// For each physical mechanism: does it accumulate, does AC survive, what
// does it give at Arecibo, and what current density would it need.
export function mechanismAudit(st, reqM) {
  const cab = M.CABLES.auxMain, Le = S.LeFor(st, cab);
  const T = st.Tmean_C + 273.15;
  const { tauMouth: tau } = M.socketShear(600, cab, Le, st.SCF);
  const parts = S.socketJ(2005, st, cab, st.phi_auxTower);
  const sb = parts.find(p => p.r.id === 'S2') || parts[0];
  const jAvail = sb.j_Amm2, duty = sb.duty;
  const Mon = 1 + (reqM - 1) / Math.max(duty, 1e-6);    // needed while transmitting
  const n = M.ZINC.n;
  const Kew = windCoefficient_MPa_per_Amm2();
  const Kew_hi = 1e-2;                                    // ab-initio upper range: ~MPa at 100 A/mm2
  const sNeed = (j) => sb.S * (j / jAvail) ** 2;          // power density scales with j^2
  // Joule
  const dTneed = Math.log(Mon) * M.C.R * T * T / M.ZINC.Qv;          // linearised Arrhenius
  const Pneed = dTneed * 12 * 0.35;                                   // W, convective loss
  const jJoule = Math.sqrt(Pneed / sb.Rzn) / sb.Aring * 1e-6;
  // electron wind (pure DC — best case)
  const tauEw = tau * (Math.pow(Mon, 1 / n) - 1) / 1e6;               // MPa
  const jWind = tauEw / Kew, jWindHi = tauEw / Kew_hi;
  // barrier lowering
  const jBar = Math.log(Mon) / KAPPA / Math.SQRT2 * 1.57;             // rms, |sin| mean ~ 2/pi
  // electromigration (DC, rectified fraction)
  const drift = electromigrationDrift(jAvail * Math.max(st.rect, 0.1), T) * 23 * M.C.YEAR;
  const rows = [
    { mech: 'Joule heating', law: 'ρj² → temperature', memory: 'No (heat leaves in seconds)', ac: 'Yes',
      gives: 1 + duty * (M.plcRate(tau, T + M.socketDeltaT(sb.P), 1) / M.plcRate(tau, T, 1) - 1), jNeed: jJoule },
    { mech: 'Electron wind, free-electron estimate', law: `τ = (ρ_D/N_D) n_e e j / b = ${Kew.toExponential(1)} MPa per A/mm²`, memory: 'No (force acts only while current flows)', ac: 'Cancels (2nd order only)',
      gives: 1 + duty * (M.epElectronWind({ tau, j_Amm2: jAvail, K_MPa_per_Amm2: Kew, rectified: 1 }) - 1), jNeed: jWind },
    { mech: 'Electron wind, ab-initio upper range', law: '~1 MPa at 100 A/mm² (10⁻² MPa per A/mm²)', memory: 'No', ac: 'Cancels',
      gives: 1 + duty * (M.epElectronWind({ tau, j_Amm2: jAvail, K_MPa_per_Amm2: Kew_hi, rectified: 1 }) - 1), jNeed: jWindHi },
    { mech: 'Barrier lowering at defects (upper bound)', law: `ΔF/kT = κ|j|, κ = ${KAPPA.toFixed(1)} per A/mm², from Al7050 with no threshold`, memory: 'No (bonding recovers when current stops)', ac: 'Yes (depends on |j|)',
      gives: 1 + duty * (barrierMultiplierAC(jAvail) - 1), jNeed: jBar },
    { mech: 'Electromigration of Zn atoms', law: 'v = D_b Z* e ρ j / kT', memory: 'Yes, the only one that does (atoms stay moved)', ac: 'Cancels; needs DC',
      gives: 1, jNeed: null, note: `${(drift * 1e9).toExponential(1)} nm of net atom drift in 23 yr at ${Math.round(Math.max(st.rect, 0.1) * 100)}% rectification` },
  ];
  rows.forEach(r => { r.ratio = r.jNeed ? r.jNeed / jAvail : null; r.Sneed = r.jNeed ? sNeed(r.jNeed) : null; });
  return { rows, jAvail, duty, Mon, tau, S: sb.S };
}

// ---------------------------------------------------------------------------
// Ordinary-creep explanation: how harsh is Arecibo relative to a typical
// spelter socket, and how much worse must M4N-T's own socket have been?
// ---------------------------------------------------------------------------
export function harshness(st) {
  const aux = M.CABLES.auxMain, main = M.CABLES.origMain;
  const R = (L, cab, T, sun) => M.cycleAveragedRate(M.socketShear(L, cab, S.LeFor(st, cab), st.SCF).tauMouth, T + 273.15, st.Tamp_C, 1, M.ZINC, 48, sun);
  const fleetL = st.fleetLoadFrac * aux.MBS;
  const base = R(fleetL, aux, st.fleetT_C, 0);
  const load = R(600, aux, st.fleetT_C, 0) / base;
  const climate = R(600, aux, st.Tmean_C, 0) / R(600, aux, st.fleetT_C, 0);
  const sun = R(600, aux, st.Tmean_C, st.sunPk_tower) / R(600, aux, st.Tmean_C, 0);
  const total = load * climate * sun;
  const auxVsMain = R(600, aux, st.Tmean_C, st.sunPk_tower) / R(496, main, st.Tmean_C, st.sunPk_main);
  const towerVsPlat = R(600, aux, st.Tmean_C, st.sunPk_tower) / R(600 - 15.7, aux, st.Tmean_C, st.sunPk_platform);
  return { load, climate, sun, total, auxVsMain, towerVsPlat,
    tauAux: M.socketShear(600, aux, S.LeFor(st, aux), 1).tauAvg, tauMain: M.socketShear(496, main, S.LeFor(st, main), 1).tauAvg };
}

// Workmanship: stress multiplier on M4N-T's socket (brooming/casting) that
// makes it fail on its real date with no electrical effect. Equivalent to
// reqM^(1/n) but solved directly so the tipping/tertiary physics is included.
export function solveWorkmanship(st) {
  const target = M.OBS.failures[0].t;
  const fails = (w) => S.auxPair({ ...st, epLaw: 'none', SCF_M4N: w }).tower.failT ?? 9999;
  let lo = 1, hi = 4;
  if (fails(hi) > target) return null;
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (fails(mid) > target) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// How likely is one socket in 785 to be that bad, if socket stress factors
// scatter lognormally with spread sigma? (n = 4.5 makes the tail matter.)
export function tailOdds(w, sigma, N = 785) {
  const z = Math.log(w) / sigma;
  const p = 0.5 * erfc(z / Math.SQRT2);
  return { p, expected: p * N, atLeastOne: 1 - Math.pow(1 - p, N) };
}
function erfc(x) { // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = t * (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) * Math.exp(-x * x);
  return x >= 0 ? y : 2 - y;
}
