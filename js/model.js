// Arecibo socket failure model — pure physics, no DOM.
// Units: SI internally unless a name says otherwise (kip, in, A/mm2).
// Every constant carries its source in /js/sources or the Assumptions tab.

export const C = {
  R: 8.314462618,          // J/mol/K
  kB: 1.380649e-23,        // J/K
  F: 96485.332,            // C/mol
  mu0: 4e-7 * Math.PI,     // H/m
  eta0: 376.73,            // ohm, impedance of free space
  KIP: 4448.2216,          // N per kip
  IN: 0.0254,              // m per inch
  YEAR: 365.25 * 86400,    // s
};

// ---------------------------------------------------------------------------
// Materials
// Zinc power-law-creep data after Frost & Ashby (1982), Deformation-Mechanism
// Maps, ch. 6 (h.c.p. metals). The dimensionless constant A is NOT taken from
// the book: it is calibrated (see calibrateA) because cast spelter zinc is
// coarse-grained, textured and impure relative to the map specimens.
// ---------------------------------------------------------------------------
export const ZINC = {
  name: 'Zinc (ASTM B6, 99.5%)',
  Tm: 692.7,               // K
  b: 2.66e-10,             // m, Burgers vector
  G0: 4.9e10,              // Pa, shear modulus at 300 K
  dG: -0.5,                // (Tm/G0) dG/dT
  D0v: 1.3e-5,             // m2/s, lattice diffusion pre-exponential
  Qv: 91.7e3,              // J/mol, lattice diffusion activation energy
  n: 4.5,                  // power-law exponent
  rho: 5.9e-8,             // ohm m, electrical resistivity at 20 C
  k: 116,                  // W/m/K thermal conductivity
  cp: 388, dens: 7140,
};

export const STEEL = { rho: 1.7e-7, muR: 100 };  // galvanized high-carbon wire (muR effective at GHz is uncertain)

// ---------------------------------------------------------------------------
// Cables (NASEM 2024 Fig. 1-7, after TT 2022) and sockets
// Le = embedded (basket) length; a typical open spelter socket basket is ~5x
// rope diameter. Not given in the report; adjustable.
// ---------------------------------------------------------------------------
export const CABLES = {
  origMain:   { label: 'Original main',     D_in: 3.0,   wires: 168, wire_in: 13/64, lbft: 19, MBS: 1044 },
  origBack:   { label: 'Original backstay', D_in: 3.25,  wires: 216, wire_in: 13/64, lbft: 22, MBS: 1212 },
  auxMain:    { label: 'Auxiliary main',    D_in: 3.25,  wires: 126, wire_in: 1/4,   lbft: 22, MBS: 1314 },
  auxBack:    { label: 'Auxiliary backstay',D_in: 3.625, wires: 165, wire_in: 0.24,  lbft: 28, MBS: 1614 }, // 142 x 1/4 + 23 x 3/16, area-equivalent
};

// ---------------------------------------------------------------------------
// Power-law creep, Frost & Ashby form:
//   gamma_dot = A * (D_v G b / k T) * (tau / G)^n
// ---------------------------------------------------------------------------
export function shearModulus(T, m = ZINC) {
  return m.G0 * (1 + m.dG * (T - 300) / m.Tm);
}
export function latticeD(T, m = ZINC) {
  return m.D0v * Math.exp(-m.Qv / (C.R * T));
}
export function plcRate(tau, T, A, m = ZINC) {
  const G = shearModulus(T, m);
  return A * (latticeD(T, m) * G * m.b / (C.kB * T)) * Math.pow(Math.max(tau, 0) / G, m.n);
}

// Average the Arrhenius part over a daily sinusoidal temperature cycle.
// Creep is so temperature-sensitive that the hot afternoon dominates.
// sunPk: extra socket temperature at solar noon (half-sine over daylight),
// from a surface heat balance  dT = alpha * G * A_proj / (h * A_surf).
export function cycleAveragedRate(tau, Tmean, Tamp, A, m = ZINC, steps = 48, sunPk = 0) {
  let s = 0;
  for (let i = 0; i < steps; i++) {
    const ph = Math.sin(2 * Math.PI * i / steps);
    const T = Tmean + Tamp * ph + sunPk * Math.max(0, ph);
    s += plcRate(tau, T, A, m);
  }
  return s / steps;
}
export function solarPeakRise({ alpha = 0.3, G = 1000, h = 15, shade = 0 }) {
  // cylinder in sun: projected/surface area = 1/pi
  return alpha * G * (1 - shade) / (h * Math.PI);
}

// Mean shear on the wire/zinc interface: tension spread over the embedded
// surface of every wire. SCF concentrates it at the socket mouth (shear lag /
// the "arch action" region of the NESC FE model).
export function socketShear(T_kip, cable, Le_m, SCF) {
  const d = cable.wire_in * C.IN;
  const area = cable.wires * Math.PI * d * Le_m;
  const tauAvg = T_kip * C.KIP / area;
  return { tauAvg, tauMouth: tauAvg * SCF, area };
}

// ---------------------------------------------------------------------------
// Electromagnetics
// ---------------------------------------------------------------------------
export function skinDepth(f, rho, muR = 1) {
  return Math.sqrt(rho / (Math.PI * f * C.mu0 * muR));
}

// Plane-wave fields from an average power density S (W/m2).
export function fieldsFromS(S) {
  const Erms = Math.sqrt(S * C.eta0);
  return { Erms, Hrms: Erms / C.eta0, Epk: Erms * Math.SQRT2 };
}

// Radar eras (NASEM 2024 ch.1). Average powers; duty = fraction of the year
// the transmitter radiates; user-adjustable.
export const RADARS = [
  { id: '430', label: '430 MHz pulsed', f: 430e6, Pavg: 150e3, from: 1963.9, to: 2017.72, note: 'Line feed lost in Maria (Sept 2017)' },
  { id: 'S1',  label: 'S-band (1974)',  f: 2380e6, Pavg: 450e3, from: 1974.8, to: 1997.0 },
  { id: 'S2',  label: 'S-band (1997)',  f: 2380e6, Pavg: 1.0e6, from: 1997.0, to: 2020.6, note: 'Resumed Dec 2017 after Maria' },
];

// Induced RF current on a cable. Physical-optics estimate: surface current
// density K ~ 2 H_t on the lit side, ~0 in shadow => I ~ H * perimeter.
// g lumps standing-wave / resonance / polarisation coupling (unknown).
export function inducedCurrent({ S, D_m, g }) {
  const { Hrms } = fieldsFromS(S);
  return g * Hrms * Math.PI * D_m;
}

// Where the current crosses the zinc: along the wire surfaces, confined to
// the skin depth in zinc. phi = fraction of the cable current that must pass
// through this socket's zinc (1 = only path to ground).
export function zincCurrentDensity({ I, phi, cable, f, Le_m }) {
  const d = cable.wire_in * C.IN;
  const delta = skinDepth(f, ZINC.rho);
  // current enters across the front of the socket; conducting annulus around
  // every wire, one skin depth thick
  const Aring = cable.wires * Math.PI * d * delta;
  const j = (I * phi) / Aring;          // A/m2 (rms)
  const Rzn = ZINC.rho * Le_m / Aring;  // ohm, RF resistance of that path
  const P = (I * phi) ** 2 * Rzn;       // W dissipated in zinc
  return { j, j_Amm2: j * 1e-6, delta, Aring, Rzn, P };
}

// Steady temperature rise of a socket from a heat input P (W) shed by
// natural convection + radiation from its outer surface.
export function socketDeltaT(P, areaOut = 0.35, h = 12) {
  return P / (h * areaOut);
}

// ---------------------------------------------------------------------------
// Electroplasticity — three candidate laws, each returning a creep-rate
// multiplier >= 1. They disagree by orders of magnitude; that is the point.
// ---------------------------------------------------------------------------

// (1) Electron wind: an extra effective stress tau_ew = K * j acts on
// dislocations. For AC it reverses each half-cycle, so only the nonlinearity
// of the creep law (and any rectified DC part) survives the time average.
export function epElectronWind({ tau, j_Amm2, K_MPa_per_Amm2, rectified, n = ZINC.n, ac = true }) {
  const tew = K_MPa_per_Amm2 * 1e6 * j_Amm2 * Math.SQRT2; // peak
  if (!ac) return Math.pow((tau + tew) / tau, n);
  const dc = rectified * tew * (2 / Math.PI);
  let s = 0; const N = 64;
  for (let i = 0; i < N; i++) {
    const t = tau + dc + tew * (1 - rectified) * Math.sin(2 * Math.PI * i / N);
    s += Math.pow(Math.max(t, 0) / tau, n);
  }
  return s / N;
}

// (2) Low-energy EP, empirical: Bumgardner et al. 2020 saw up to +38% creep
// rate in Al7050 at 0.035–0.1 A/mm2 (DC). Saturating fit; transfer factor
// expresses how much of that you believe carries over to zinc.
export function epLowEnergy({ j_Amm2, Fmax = 0.38, j0 = 0.05, transfer = 1 }) {
  return 1 + transfer * Fmax * (1 - Math.exp(-j_Amm2 / j0));
}

// (3) Committee "LEP" hypothesis: low current x long time ~ high current x
// short time. Modelled as a charge-dose law: multiplier grows with cumulative
// charge density relative to a lab reference dose. Speculative by design.
export function epDose({ Q_Cmm2, Qref_Cmm2, Mmax }) {
  return 1 + (Mmax - 1) * (1 - Math.exp(-Q_Cmm2 / Qref_Cmm2));
}

// ---------------------------------------------------------------------------
// Electrochemistry — galvanic couples in a thin rain/condensate film.
// Potentials vs SCE in flowing seawater (galvanic series, e.g. ASTM G82 /
// LaQue). A thin atmospheric film is far more resistive; rho_film is an input.
// ---------------------------------------------------------------------------
export const METALS = {
  Mg:    { label: 'Magnesium',               E: -1.60, z: 2, M: 24.305, dens: 1740 },
  Zn:    { label: 'Zinc',                    E: -1.03, z: 2, M: 65.38,  dens: 7140 },
  Al:    { label: 'Aluminium (1100)',        E: -0.75, z: 3, M: 26.98,  dens: 2700 },
  Fe:    { label: 'Carbon steel',            E: -0.65, z: 2, M: 55.85,  dens: 7850 },
  Pb:    { label: 'Lead (paint)',            E: -0.50, z: 2, M: 207.2,  dens: 11340 },
  SS:    { label: 'Stainless 304 (passive)', E: -0.08, z: 2, M: 55.85,  dens: 7900 },
};

export function galvanicCouple({ anode, cathode, rhoFilm, filmThk_m, path_m, width_m, rp_ohm_m2, area_m2 }) {
  const a = METALS[anode], c = METALS[cathode];
  const dE = c.E - a.E;                                   // V, >0 means 'anode' corrodes
  const Rfilm = rhoFilm * path_m / (filmThk_m * width_m); // ohm
  const Rpol = 2 * rp_ohm_m2 / area_m2;                   // anodic + cathodic polarisation
  const I = Math.max(dE, 0) / (Rfilm + Rpol);
  const massLoss = I / (a.z * C.F) * a.M / 1000;          // kg/s of anode
  const thinning = massLoss / a.dens / area_m2;           // m/s
  const H2 = I / (2 * C.F);                               // mol/s evolved at the cathode
  return { dE, Rfilm, Rpol, I, massLoss_g_yr: massLoss * 1000 * C.YEAR, thinning_um_yr: thinning * 1e6 * C.YEAR, H2_mol_yr: H2 * C.YEAR };
}

// DC through the bulk zinc plug: spreads over the plug cross-section.
export function dcZincDensity(I, cable) {
  const D = cable.D_in * C.IN * 1.6;                // plug diameter near the mouth
  const A = Math.PI * D * D / 4 * 0.55;             // zinc fraction of the section
  return I / A * 1e-6;                              // A/mm2
}

// ---------------------------------------------------------------------------
// Socket slip integrator.
// slip rate = Lz * gamma_dot(tau_eff, T) * M_em(t)
// Tipping point: beyond s_c the wedge (radial compression) relaxes, the core
// sheds load to the outer wires, and the effective stress rises
//   tau_eff = tau_mouth * (1 + kw * max(0, s - s_c) / s_c)
// Capacity falls as outer wires break:
//   C(s) = MBS * (1 - loss * clamp((s - s_c)/(s_f - s_c)))
// Failure when T > C(s).
// ---------------------------------------------------------------------------
export function calibrateA({ cable, T_kip, Tmean, Tamp, Le_m, SCF, Lz_m, targetSlip_in, years, sunPk = 0 }) {
  const { tauMouth } = socketShear(T_kip, cable, Le_m, SCF);
  const r1 = cycleAveragedRate(tauMouth, Tmean, Tamp, 1, ZINC, 48, sunPk);
  const slip_m = targetSlip_in * C.IN;
  return slip_m / (Lz_m * r1 * years * C.YEAR);
}

// One explicit step. Returns the instantaneous slip rate (in/yr) and capacity.
// beta = hidden outer-wire damage: capacity lost per inch of slip beyond seating,
// as a fraction of MBS (the committee argues M4 mains were near SF 1.0).
export function socketState(p, s, L, t, Q) {
  const { tauMouth } = socketShear(L, p.cable, p.Le_m, p.SCF);
  const over = Math.max(0, s - p.s_c_in) / p.s_c_in;
  const tauEff = tauMouth * (1 + p.kw * over);
  const em = p.emMult ? p.emMult(t, Q) : { M: 1, j: 0 };
  const g = cycleAveragedRate(tauEff, p.Tmean, p.Tamp, p.A, ZINC, 48, p.sunPk || 0) * em.M;
  const rate_in_yr = p.Lz_m * g / C.IN * C.YEAR;
  const frac = Math.min(1, Math.max(0, (s - p.s_c_in) / (p.s_f_in - p.s_c_in)));
  const hidden = Math.max(0, 1 - (p.beta || 0) * Math.max(0, s - (p.seat_in ?? 0.375)));
  const cap = p.cable.MBS * (1 - p.loss * frac) * hidden;
  return { rate_in_yr, cap, M: em.M, j: em.j };
}

export function simulateSocket(p) {
  const out = { t: [], s: [], cap: [], load: [], rate: [], M: [], failT: null };
  let s = p.s0_in, Q = 0, prevL = null;
  const ev = (p.events || []).slice().sort((a, b) => a.t - b.t);
  let ei = 0;
  for (let t = p.t0; t <= p.t1 + 1e-9; t += p.dt_yr) {
    while (ei < ev.length && ev[ei].t <= t) { s += ev[ei].ds_in; ei++; }
    const L = p.load(t);
    if (prevL !== null && L > prevL && p.kJump) s += p.kJump * (L - prevL) / p.cable.MBS; // episodic plastic flow on a load jump
    prevL = L;
    const st = socketState(p, s, L, t, Q);
    Q += st.j * p.dt_yr * C.YEAR;
    out.t.push(t); out.s.push(s); out.cap.push(st.cap); out.load.push(L); out.rate.push(st.rate_in_yr); out.M.push(st.M);
    if (L >= st.cap || s >= p.s_f_in) { out.failT = t; break; }
    s += st.rate_in_yr * p.dt_yr;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Statics: vertical equilibrium of the platform. Three tower groups share the
// platform weight; each group's resultant pulls at angle theta below horizontal.
// ---------------------------------------------------------------------------
export function groupTension(W_kip, theta_deg, tiedown_kip = 0) {
  return (W_kip / 3 + tiedown_kip / 3) / Math.sin(theta_deg * Math.PI / 180);
}

// Tower-4 group force after each failure, from TT's analysis (NASEM Fig 2-7
// and text): 4 x 646, 3 x 800, 2 x 1062 kip. Pre-failure M4 tension follows
// from conserving the group force with M4N-T at ~600 kip.
export const T4_STATES = [
  { label: '1997–Aug 2020', M4: 496, nM4: 4, M4N: 600 },
  { label: 'After M4N-T (10 Aug 2020)', M4: 646, nM4: 4, M4N: 0 },
  { label: 'After M4-4 (6 Nov 2020)',  M4: 800, nM4: 3, M4N: 0 },
  { label: 'After M4-2 (1 Dec 2020)',  M4: 1062, nM4: 2, M4N: 0 },
];

// ---------------------------------------------------------------------------
// Observations used for comparison (NASEM 2024 ch.2–3)
// ---------------------------------------------------------------------------
export const OBS = {
  failures: [
    { id: 'M4N-T', t: 2020 + 222.5 / 366, label: 'Aux M4N tower socket pulls out' },   // 10 Aug 2020
    { id: 'M4-4T', t: 2020 + 310.5 / 366, label: 'Main M4-4 tower socket fails' },     // 6 Nov 2020
    { id: 'M4-2T', t: 2020 + 335.5 / 366, label: 'M4-2 fails — collapse' },            // 1 Dec 2020
  ],
  maria: 2017 + 262.5 / 365,                                                          // 20 Sep 2017
  slips: [ // in, post-Maria survey (Fig. 3-6) unless noted
    { id: 'M4N-T', s: 1.125, t: 2019.0 }, { id: 'B12W-G', s: 1.875, t: 2019.0 },
    { id: 'Aux platform (4 of 5)', s: 0.375, t: 2019.0 }, { id: 'B4S-G (Lehigh)', s: 0.875, t: 2021.0 },
    { id: 'All aux, A&W 2003/2011', s: 0.5, t: 2011.2 },
  ],
};
