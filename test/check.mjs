import * as S from '../js/scenario.js';
const st = { ...S.DEFAULTS };
const req = S.solveRequiredM(st).M;
const dT = S.solveRequiredDT(st).dT;
const c = S.cascade({ ...st, epLaw: 'required', reqM: req });
console.log('required multiplier', req.toFixed(2), '| required dT', dT.toFixed(1), 'C');
console.log('cascade', c.events.map(e => `${e.id} ${e.t.toFixed(3)}`).join(', '));
