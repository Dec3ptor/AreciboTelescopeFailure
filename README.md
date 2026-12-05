# Arecibo Telescope Failure: Socket Creep Model

An interactive, first-principles model of the zinc spelter-socket failures that collapsed the Arecibo 305 m telescope (Aug–Dec 2020). It is built on the National Academies' 2024 failure analysis ([doi:10.17226/26982](https://doi.org/10.17226/26982)).

**Live page:** https://dec3ptor.github.io/AreciboTelescopeFailure/

## What it models
- **Structure**: tensions and safety factors (TT / NASEM Fig. 2-7), platform statics, and Tower-4 load redistribution.
- **Zinc creep**: Frost–Ashby power-law creep (n = 4.5, Q = 91.7 kJ/mol) with A calibrated to an ordinary socket. Includes shear-lag concentration at the socket mouth and a wedge-loss tipping point.
- **Radar currents**: plane-wave fields → induced cable current → skin-depth current density in zinc → Joule heating and three electroplasticity laws.
- **Galvanic / plug metal**: thin-film galvanic couples (Mg, Zn, Al, Pb, steel…) → DC current through the zinc, anode loss, and H₂ evolution.
- **Inverse results**: the creep multiplier (or temperature rise) needed to reproduce the recorded failure dates.

## Code
- `js/model.js`: physics only, no DOM. It runs in Node.
- `js/scenario.js`: maps settings to simulations, the failure cascade, and the inverse solvers.
- `js/app.js`, `js/chart.js`: UI and dependency-free SVG charts.

`node test/check.mjs` prints the headline numbers.
