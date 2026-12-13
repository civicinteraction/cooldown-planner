// Climate engine for the game: a small emulator fitted to FaIR 2.2.5 (see game/scripts/fit.py).
// The current-policies path is FaIR output; this code computes only the difference a plan makes.
// A plan is {power, electrify, industry, land: progress 0..1; methane: cut fraction; removal: GtCO2/yr; srm: W/m2},
// each an array with one value per year from 2026 to 2200. JavaScript port of plans.py + fit.py.
(function (root) {
  function Engine(D) { this.D = D; this.E = D.emulator; this.n = D.emulator.years.length; }
  Engine.prototype.drivers = function (plan) {
    var D = this.D, P = D.parameters, sh = P.ffi_sector_shares, mc = P.max_sector_cut, fs = P.ch4_fossil_share, b = D.base, n = this.n;
    var a0 = b.afolu[0], floor = D.rules.land_floor_gt, phiS = P.copollutant_fossil_share.Sulfur;
    var d = { dco2: [], dch4: [], S: [], cut: [], net: [], srm: plan.srm };
    for (var i = 0; i < n; i++) {
      var r = 1 - mc * (sh.power * plan.power[i] + sh.electrify * plan.electrify[i] + sh.industry * plan.industry[i]);
      var ffi = b.ffi[i] * r - plan.removal[i];
      var afolu = Math.min(b.afolu[i], a0 + (floor - a0) * plan.land[i]);
      d.dco2.push(ffi + afolu - b.ffi[i] - b.afolu[i]); d.net.push(ffi + afolu);
      d.dch4.push(b.ch4[i] * (fs * r + 1 - fs) * (1 - plan.methane[i]) - b.ch4[i]);
      d.S.push(b.sulfur[i] * (phiS * r + 1 - phiS)); d.cut.push(1 - r);
    }
    return d;
  };
  Engine.prototype.simulate = function (plan) {
    var E = this.E, n = this.n, d = this.drivers(plan), b = this.D.base, i, j;
    var pc = E.co2, a = [pc[0], pc[1], pc[2], 1 - pc[0] - pc[1] - pc[2]], tau = [1e9, pc[3], pc[4], pc[5]];
    var pools = [0, 0, 0, 0], dC = [0], cum = 0;
    for (i = 0; i < n - 1; i++) {
      cum += d.dco2[i]; var s = 0;
      for (j = 0; j < 4; j++) { pools[j] = pools[j] * Math.exp(-1 / tau[j]) + a[j] * d.dco2[i] / 7.81 * (1 + pc[6] * cum / 1000); s += pools[j]; }
      dC.push(s);
    }
    var dM = [0], dec = Math.exp(-1 / E.ch4[0]);
    for (i = 0; i < n - 1; i++) dM.push(dM[i] * dec + d.dch4[i] / E.ch4[1]);
    var pf = E.forcing, Cb = E.baseline.co2_ppm, Mb = E.baseline.ch4_ppb, dF = [];
    for (i = 0; i < n; i++) {
      var S = i ? d.S[i - 1] : b.sulfur[0], S0 = i ? b.sulfur[i - 1] : b.sulfur[0];
      dF.push(pf[0] * Math.log(1 + dC[i] / Cb[i]) + pf[1] * (Math.sqrt(Math.max(Mb[i] + dM[i], 1)) - Math.sqrt(Mb[i]))
        - pf[2] * (S - S0) - pf[3] * Math.log((1 + S / pf[4]) / (1 + S0 / pf[4])) - plan.srm[i]);
    }
    var out = { years: E.years, dT: {}, T: {}, co2ppm: [], dF: dF, netCO2: d.net, cut: d.cut }, off = E.years[0] - E.baseline.T_years[0];
    ["p5", "p17", "p50", "p83", "p95"].forEach(function (nm) {
      var p = E.temp[nm], box = [0, 0, 0], dT = [0], T = [E.baseline.T[nm][off]];
      for (var i = 0; i < n - 1; i++) {
        var s = 0;
        for (var j = 0; j < 3; j++) { var dd = Math.exp(-1 / p[3 + j]); box[j] = box[j] * dd + p[j] * dF[i + 1] * (1 - dd); s += box[j]; }
        dT.push(s); T.push(E.baseline.T[nm][off + i + 1] + s);
      }
      out.dT[nm] = dT; out.T[nm] = T;
    });
    for (i = 0; i < n; i++) out.co2ppm.push(Cb[i] + dC[i]);
    return out;
  };
  root.ClimateEngine = Engine;
  if (typeof module !== "undefined") module.exports = Engine;
})(typeof window !== "undefined" ? window : globalThis);
