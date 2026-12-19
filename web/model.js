// Pure functions that turn lever choices into numbers. No typed figures:
// everything comes from window.MODEL_DATA (written by scripts/export.py).
(function (root) {
  function decode16(b64) {
    var bin = atob(b64), n = bin.length / 2, out = new Int16Array(n);
    for (var i = 0; i < n; i++) out[i] = (bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8)) << 16 >> 16;
    return out;
  }
  function Model(D) {
    this.D = D; this.g = D.grid; this.c = D.components;
    this.T = decode16(D.grid.T_int16_centi);
    this.E = decode16(D.grid.EEI_int16_centi);
    this.C = decode16(D.grid.CO2_int16_deci);
    this.ny = D.grid.years.length;
  }
  // choice: array of option indexes, in the order of D.levers
  Model.prototype.combo = function (choice) {
    var k = 0, dims = this.g.dims;
    for (var i = 0; i < dims.length; i++) k = k * dims[i] + choice[i];
    return k;
  };
  // FaIR surface temperature above 1850-1900: {years, p5, p17, p50, p83, p95}
  Model.prototype.temperature = function (choice) {
    var k = this.combo(choice), ny = this.ny, out = { years: this.g.years }, names = ["p5", "p17", "p50", "p83", "p95"];
    for (var p = 0; p < 5; p++) {
      out[names[p]] = [];
      for (var y = 0; y < ny; y++) out[names[p]].push(this.T[(k * 5 + p) * ny + y] / 100);
    }
    return out;
  };
  // FaIR top-of-atmosphere energy imbalance, W/m2: {years, p5, p50, p95}
  Model.prototype.imbalance = function (choice) {
    var k = this.combo(choice), ny = this.ny, out = { years: this.g.years }, names = ["p5", "p50", "p95"];
    for (var p = 0; p < 3; p++) {
      out[names[p]] = [];
      for (var y = 0; y < ny; y++) out[names[p]].push(this.E[(k * 3 + p) * ny + y] / 100);
    }
    return out;
  };
  Model.prototype.co2ppm = function (choice) {
    var k = this.combo(choice), out = [];
    for (var y = 0; y < this.ny; y++) out.push(this.C[k * this.ny + y] / 10);
    return out;
  };
  // Emissions the plan feeds to FaIR (same logic as scripts/levers.py), annual 2000-2200
  Model.prototype.emissions = function (choice) {
    var c = this.c, L = this.D.levers, idx = {};
    L.forEach(function (l, i) { idx[l.id] = choice[i]; });
    var n = c.years.length, r = [], ffi = [], land = [], removal = [], ch4 = [], net = [], S = ["power", "electrify", "industry"];
    for (var t = 0; t < n; t++) {
      var f = 0, m = 0;
      for (var k = 0; k < 3; k++) { f += c.sector[S[k]][idx[S[k]]][t]; m += c.ch4_fossil[S[k]][idx[S[k]]][t]; }
      ffi.push(f);
      r.push(c.ffi_base[t] > 1 ? f / c.ffi_base[t] : 1);      // fossil CO2 as a share of current policies
      removal.push(c.removal[idx.removal][t]);
      land.push(c.land[idx.land][t]);
      net.push(f - c.removal[idx.removal][t] + c.land[idx.land][t]);
      ch4.push(m * c.methane_keep[idx.methane][t] + c.ch4_other[idx.methane][t]);
    }
    return { years: c.years, fossilRemaining: r, fossilCO2: ffi, landCO2: land, removal: removal, netCO2: net, methane: ch4,
             landBase: c.land_base, netBase: c.ffi_base.map(function (v, t) { return v + c.land_base[t]; }) };
  };
  // Cooling from haze (particles from burning), FaIR, degrees C, negative = cooling: {years, p5, p50, p95}.
  // Depends only on the three fossil fuel levers (scripts/haze.py).
  Model.prototype.haze = function (choice) {
    var H = this.D.haze, self = this, k = 0, ny = H.years.length, out = { years: H.years }, names = ["p5", "p50", "p95"];
    H.levers.forEach(function (id, i) { k = k * H.dims[i] + choice[self.leverIndex(id)]; });
    for (var p = 0; p < 3; p++) { out[names[p]] = []; for (var y = 0; y < ny; y++) out[names[p]].push(H.cooling_centi[(k * 3 + p) * ny + y] / 100); }
    return out;
  };
  Model.prototype.defaults = function () { return this.D.levers.map(function (l) { return l.default || 0; }); };
  function sum(arr, years, a, b, f) { var s = 0; for (var i = 0; i < years.length; i++) if (years[i] >= a && years[i] <= b) s += f ? f(arr[i], i) : arr[i]; return s; }
  // Health gains from cleaner air, compared with current policies
  Model.prototype.health = function (choice, endYear) {
    var e = this.emissions(choice), S = this.D.sources, P = this.D.parameters;
    var yearsPerDeath = S.air_pollution_all_yll_2015.value / S.air_pollution_all_deaths_2015.value;
    var cut = function (r) { return 1 - r; };                       // share of fossil burning gone
    var shareSum = sum(e.fossilRemaining, e.years, P.start_year, endYear, cut);
    var d = S.air_pollution_fossil_deaths, le = S.life_expectancy_gain_no_fossil;
    var iEnd = e.years.indexOf(endYear), cutEnd = 1 - e.fossilRemaining[iEnd];
    return {
      yearsPerDeath: yearsPerDeath, shareCutAtEnd: cutEnd,
      lifeYears: { mid: d.value * yearsPerDeath * shareSum, low: d.low * yearsPerDeath * shareSum, high: d.high * yearsPerDeath * shareSum },
      lifeExpectancy: { mid: le.value * cutEnd, low: le.low * cutEnd, high: le.high * cutEnd }
    };
  };
  // Engineered removal under the chosen case: tonnes, the case's price range, and when it reaches 1 Gt a year
  Model.prototype.removal = function (choice, endYear) {
    var e = this.emissions(choice), P = this.D.parameters, R = this.D.removal, li = this.leverIndex("removal");
    var v = this.D.levers[li].options[choice[li]].value, cs = v ? R.cases[v.case] : null;
    var eng = sum(e.removal, e.years, P.start_year, endYear);
    var landExtra = sum(e.landCO2, e.years, P.start_year, endYear, function (x, i) { return e.landBase[i] - x; });
    var oneGt = null;
    for (var i = 0; i < e.years.length; i++) if (e.removal[i] >= 1) { oneGt = e.years[i]; break; }
    var price = cs ? cs.usd_per_tonne : null;
    return { caseInfo: cs, cap: v ? v.cap : 0, engineeredGt: eng, landExtraGt: landExtra, reachesOneGt: oneGt,
             timesToday: v ? v.cap / R.delivered.novel_gt_per_year : 0,
             billPerYear: price ? { low: v.cap * 1e9 * price[0], high: v.cap * 1e9 * price[1] } : null,
             billTotal: price ? { low: eng * 1e9 * price[0], high: eng * 1e9 * price[1] } : null };
  };
  Model.prototype.leverIndex = function (id) { for (var i = 0; i < this.D.levers.length; i++) if (this.D.levers[i].id === id) return i; return -1; };
  // Tonnes of CO2: put into the air, kept out by cutting, and taken back out, from start_year to endYear
  Model.prototype.carbon = function (choice, endYear) {
    var e = this.emissions(choice), P = this.D.parameters, R = this.D.removal;
    var emitted = sum(e.fossilCO2, e.years, P.start_year, endYear) + sum(e.landCO2, e.years, P.start_year, endYear);
    var base = sum(e.netBase, e.years, P.start_year, endYear);
    var removed = sum(e.removal, e.years, P.start_year, endYear);
    var c = R.cases.central, kept = base - emitted;
    return { emittedGt: emitted, baseGt: base, keptOutGt: kept, removedGt: removed, removedShare: emitted > 0 ? removed / emitted : null,
             // what it would take to remove the kept-out tonnes instead, at the central case
             insteadYears: kept / c.cap, insteadCost: { low: kept * 1e9 * c.usd_per_tonne[0], high: kept * 1e9 * c.usd_per_tonne[1] },
             // today's delivered engineered removal against one year's emissions
             todayEmissionsGt: e.netBase[e.years.indexOf(2025)],
             todayMinutes: R.delivered.novel_gt_per_year / e.netBase[e.years.indexOf(2025)] * 365 * 24 * 60 };
  };
  // The same plan with engineered removal set to None
  Model.prototype.withoutRemoval = function (choice) {
    var c = choice.slice(); c[this.leverIndex("removal")] = 0; return c;
  };
  // Summary read straight off the FaIR series
  Model.prototype.summary = function (choice) {
    var t = this.temperature(choice), e = this.imbalance(choice), ip = 0;
    for (var i = 0; i < t.years.length; i++) if (t.years[i] >= 2025 && t.p50[i] > t.p50[ip]) ip = i;
    var zero = null;
    for (var j = 0; j < e.years.length; j++) if (e.years[j] > 2025 && e.p50[j] <= 0) { zero = e.years[j]; break; }
    return { peak: { year: t.years[ip], mid: t.p50[ip], low: t.p5[ip], high: t.p95[ip], atEnd: ip === t.years.length - 1 }, imbalanceZeroYear: zero,
             at: function (year) { var k = t.years.indexOf(year); return { year: year, mid: t.p50[k], low: t.p5[k], high: t.p95[k], likelyLow: t.p17[k], likelyHigh: t.p83[k] }; } };
  };
  root.ClimateModel = Model;
  if (typeof module !== "undefined") module.exports = Model;
})(typeof window !== "undefined" ? window : globalThis);
