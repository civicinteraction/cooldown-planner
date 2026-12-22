// Magic mode page. Every number is read from MAGIC.results (scripts/magic.py, FaIR) or MAGIC.sources
// (data/sources/magic.json); nothing is typed here.
(function () {
  var M = window.MAGIC, R = M.results, S = M.sources, A = R.assumptions;
  var Y0 = R.years[0];
  var state = { f: false, c: false, d: false, all: false, to: 2100 };
  var BASE = "f0c0d0";
  function key() { return state.all ? "all" : "f" + +state.f + "c" + +state.c + "d" + +state.d; }
  function T(k, p, y) { return R.scenarios[k].T_centi[p][y - Y0] / 100; } // p: 0..4 = 5,17,50,83,95
  function fmt(x, n) { return (x >= 0 ? "" : "\u2212") + Math.abs(x).toFixed(n == null ? 2 : n); }
  function sgn(x) { return (x > 0 ? "+" : x < 0 ? "\u2212" : "") + Math.abs(x).toFixed(2); }
  var $ = function (id) { return document.getElementById(id); };

  var TOG = [
    { id: "f", name: "All fossil fuel use ends", sub: "Coal, oil and gas burning stops in " + R.stop_year + ", with the methane and air pollution that go with it." },
    { id: "c", name: "All new cars are electric", sub: "Every car sold from " + R.stop_year + " is electric; gasoline cars leave the road as they wear out, over about " + Math.round(A.turnover_years_central) + " years." },
    { id: "d", name: "No new data centers", sub: "Data center electricity use stays at today's level instead of rising to " + S.data_centers.twh["2035"] + " TWh by 2035." },
    { id: "all", name: "Every human emission ends", sub: "The outer limit: all gases and particles from people stop in " + R.stop_year + ". Replaces the three above." }
  ];

  function buildToggles() {
    var h = "";
    TOG.forEach(function (t) {
      var dis = t.id !== "all" && state.all;
      h += '<label class="tg' + (state[t.id] ? " on" : "") + (dis ? " dis" : "") + '"><input type="checkbox" data-id="' + t.id + '"' + (state[t.id] ? " checked" : "") + (dis ? " disabled" : "") + '><div><b>' + t.name + '</b><span>' + t.sub + '</span></div></label>';
    });
    $("toggles").innerHTML = h;
    Array.prototype.forEach.call($("toggles").querySelectorAll("input"), function (el) {
      el.onchange = function () { state[el.getAttribute("data-id")] = el.checked; render(); };
    });
    var r = '<span>Show</span>';
    [2050, 2100, 2200].forEach(function (y) { r += '<button data-y="' + y + '" class="' + (state.to === y ? "on" : "") + '">2000 to ' + y + '</button>'; });
    $("range").innerHTML = r;
    Array.prototype.forEach.call($("range").querySelectorAll("button"), function (b) { b.onclick = function () { state.to = +b.getAttribute("data-y"); render(); }; });
  }

  function chart() {
    var W = 900, H = 380, L = 44, Rr = 14, Tp = 14, B = 30, k = key(), to = state.to;
    var yrs = []; for (var y = Y0; y <= to; y++) yrs.push(y);
    var lo = 1e9, hi = -1e9;
    [BASE, k].forEach(function (s) { yrs.forEach(function (y) { lo = Math.min(lo, T(s, 0, y)); hi = Math.max(hi, T(s, 4, y)); }); });
    lo = Math.min(lo, 0.5); hi = Math.max(hi, 1.6);
    lo = Math.floor(lo * 2) / 2; hi = Math.ceil(hi * 2) / 2;
    var X = function (y) { return L + (y - Y0) / (to - Y0) * (W - L - Rr); };
    var Yp = function (v) { return Tp + (hi - v) / (hi - lo) * (H - Tp - B); };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Modeled global temperature, selected what-if against current policies">';
    for (var v = lo; v <= hi + 1e-9; v += 0.5) s += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Yp(v) + '" y2="' + Yp(v) + '" stroke="#2b414b" stroke-width="1"/><text x="' + (L - 6) + '" y="' + (Yp(v) + 4) + '" text-anchor="end">' + v.toFixed(1) + '</text>';
    var step = to - Y0 > 120 ? 50 : 25;
    for (var yy = Y0; yy <= to; yy += step) s += '<text x="' + X(yy) + '" y="' + (H - 8) + '" text-anchor="middle">' + yy + '</text>';
    [[1.5, "1.5"], [1.0, "1.0"]].forEach(function (r) { if (r[0] >= lo && r[0] <= hi) s += '<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Yp(r[0]) + '" y2="' + Yp(r[0]) + '" stroke="#e8f0f0" stroke-dasharray="2 4" opacity=".55"/><text x="' + (W - Rr - 2) + '" y="' + (Yp(r[0]) - 4) + '" text-anchor="end">' + r[1] + '°C</text>'; });
    s += '<line x1="' + X(R.stop_year) + '" x2="' + X(R.stop_year) + '" y1="' + Tp + '" y2="' + (H - B) + '" stroke="#f2c14e" stroke-dasharray="4 4"/><text x="' + (X(R.stop_year) + 4) + '" y="' + (Tp + 11) + '" style="fill:#f2c14e">switched on, ' + R.stop_year + '</text>';
    function path(sc, p) { return yrs.map(function (y, i) { return (i ? "L" : "M") + X(y).toFixed(1) + " " + Yp(T(sc, p, y)).toFixed(1); }).join(""); }
    if (k !== BASE) {
      var band = path(k, 0) + yrs.slice().reverse().map(function (y) { return "L" + X(y).toFixed(1) + " " + Yp(T(k, 4, y)).toFixed(1); }).join("") + "Z";
      s += '<path d="' + band + '" fill="#7fb8e0" opacity=".2"/>';
    }
    var bb = path(BASE, 0) + yrs.slice().reverse().map(function (y) { return "L" + X(y).toFixed(1) + " " + Yp(T(BASE, 4, y)).toFixed(1); }).join("") + "Z";
    s += '<path d="' + bb + '" fill="#8fa1a7" opacity="' + (k === BASE ? .25 : .12) + '"/>';
    s += '<path d="' + path(BASE, 2) + '" fill="none" stroke="#f0795e" stroke-width="2.2" ' + (k === BASE ? "" : 'stroke-dasharray="6 4"') + '/>';
    if (k !== BASE) s += '<path d="' + path(k, 2) + '" fill="none" stroke="#4cc4b0" stroke-width="2.6"/>';
    $("chart").innerHTML = s + "</svg>";
    $("legend").innerHTML = '<span><i style="background:#f0795e"></i>Current policies (CMIP7 Medium), middle estimate</span>' + (k !== BASE ? '<span><i style="background:#4cc4b0"></i>With the what-if, middle estimate</span><span><i style="background:#7fb8e0;opacity:.5"></i>5th to 95th percentile, what-if</span>' : '<span><i style="background:#8fa1a7;opacity:.5"></i>5th to 95th percentile</span>');
  }

  function tile(k, v, r) { return '<div class="tile"><span class="tag">modeled</span><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="r">' + r + '</span></div>'; }

  function tiles() {
    var k = key(), h = "";
    [2030, 2050, 2100, 2200].forEach(function (y) {
      var t = T(k, 2, y), b = T(BASE, 2, y);
      h += tile("Temperature in " + y, fmt(t) + "°C", k === BASE ? "range " + fmt(T(k, 0, y)) + " to " + fmt(T(k, 4, y)) : sgn(t - b) + "°C against current policies (" + fmt(b) + "°C); range " + fmt(T(k, 0, y)) + " to " + fmt(T(k, 4, y)));
    });
    var pk = -1e9, py = 0; for (var y = R.stop_year; y <= 2200; y++) { var t = T(k, 2, y); if (t > pk) { pk = t; py = y; } }
    h += tile("Highest, " + R.stop_year + " to 2200", fmt(pk) + "°C", py === 2200 ? "still rising at 2200" : "reached in " + py);
    var n15 = 0; for (var y2 = R.stop_year; y2 <= 2200; y2++) if (T(k, 2, y2) >= 1.5) n15++;
    h += tile("Years at or above 1.5°C", n15 + " of " + (2200 - R.stop_year + 1), R.stop_year + " to 2200, middle estimate; 2026 is " + fmt(T(k, 2, 2026)) + "°C");
    $("tiles").innerHTML = h;
    var b2 = T(BASE, 2, 2100);
    $("tilesnote").textContent = k === BASE ? "This is the planner's current-policies pathway, the starting point every what-if is compared with." : "Compared with current policies, this what-if changes the middle estimate for 2100 by " + sgn(T(k, 2, 2100) - b2) + "°C. Figures are FaIR 2.2.5 output with calibration 1.5.0; the baseline is CMIP7 ScenarioMIP Medium.";
  }

  function haze() {
    var k = key(), p = $("haze");
    if (!(state.f || state.all)) { p.textContent = "This what-if changes almost nothing about the particles that burning puts in the air, so there is no short-term shift to show. Switch on 'All fossil fuel use ends' to see one."; return; }
    var best = -1e9, by = 0, cross = null;
    for (var y = R.stop_year; y <= 2100; y++) { var d = T(k, 2, y) - T(BASE, 2, y); if (d > best) { best = d; by = y; } }
    for (var y3 = by; y3 <= 2100; y3++) if (T(k, 2, y3) - T(BASE, 2, y3) < 0) { cross = y3; break; }
    p.innerHTML = "Burning fossil fuel also puts particles in the air that reflect sunlight, and they currently hold back some warming. Stopping the burning removes them quickly, while the carbon dioxide already in the air stays. In this model that makes the path <em>warmer than current policies</em> for a while: by up to <b>" + fmt(best) + "°C</b> in " + by + (cross ? ", and cooler than current policies from " + cross + " on" : "") + ". (<span class='tag'>modeled</span> FaIR middle estimate, " + R.stop_year + " to 2100; the ensemble range is wider.) The same effect is why the planner has a separate <a href='index.html'>haze and sunshade view</a>.";
  }

  function remain() {
    var k = key(), E = R.emissions[k], B = R.emissions[BASE], ys = R.emission_years, i25 = ys.indexOf(2025);
    var rows = [["Fossil CO2 (Gt a year)", "CO2 FFI", 1], ["Land-use CO2 (Gt a year)", "CO2 AFOLU", 1], ["Methane (Mt a year)", "CH4", 0], ["Nitrous oxide (Mt a year)", "N2O", 1]];
    var cols = [2025, 2027, 2050, 2100];
    var h = "<tr><th></th>" + cols.map(function (y) { return '<th class="n">' + y + "</th>"; }).join("") + "</tr>";
    rows.forEach(function (r) {
      h += "<tr><td>" + r[0] + "</td>" + cols.map(function (y) {
        var i = ys.indexOf(y), v = E[r[1]][i], v0 = E[r[1]][i25];
        return '<td class="n">' + v.toFixed(r[2]) + (y === 2025 || v0 === 0 ? "" : " (" + Math.round(v / v0 * 100) + "%)") + "</td>";
      }).join("") + "</tr>";
    });
    $("remain").innerHTML = h;
  }

  function how() {
    var c = S.cars_share, e = S.ev_lifecycle_cut, f = S.fleet_age, d = S.data_centers, ra = R.assumptions;
    var h = "<tr><th>What-if</th><th>What is assumed</th><th>Counted or modeled, who, when</th><th>What it leaves open</th></tr>";
    h += "<tr><td>All fossil fuel use ends</td><td>In " + R.stop_year + " fossil CO2 goes to zero, the 35% of methane tied to fossil fuel goes with it, and the sulfur, nitrogen, soot and organic-carbon shares tied to burning drop by the planner's rounded shares.</td><td>Modeled: the planner's own simplification on CMIP7 Medium (van Vuuren and colleagues, 2026), run in FaIR 2.2.5.</td><td>The model's fossil CO2 includes cement chemistry, so this slightly overstates what ending <em>burning</em> alone would do. No removal, no land change, no cost.</td></tr>";
    h += "<tr><td>All new cars are electric</td><td>Cars and buses are " + (ra.cars_share_of_fossil_co2 * 100).toFixed(1) + "% of fossil CO2 (" + c.transport_share_of_energy_co2 * 100 + "% transport share times " + c.passenger_vehicles_share_of_transport * 100 + "% passenger vehicles). Each electric car emits " + Math.round(ra.ev_cut_central * 100) + "% less over its life (average of four regions' midpoints; " + Math.round(ra.ev_cut_low * 100) + " to " + Math.round(ra.ev_cut_high * 100) + "% across them). The gasoline fleet turns over evenly in " + ra.turnover_years_central + " years, twice the U.S. average age of " + f.us_average_age_years + ".</td><td>Counted (IEA via <a href='" + c.url + "'>Our World in Data</a>, 2018 data); modeled (<a href='" + e.url + "'>ICCT</a>, cars registered 2021); counted (<a href='" + f.url + "'>S&amp;P Global Mobility</a>, U.S. 2025).</td><td>The 2018 share includes buses and may have changed. The fleet age is U.S. only. Life-cycle cuts include factory emissions and ignore cleaner grids later. Vans and trucks are not included. Fast and slow cases are in the data file (2100: " + fmt(T("cars_fast", 2, 2100)) + " and " + fmt(T("cars_slow", 2, 2100)) + "°C).</td></tr>";
    h += "<tr><td>No new data centers</td><td>Use stays at 2025's " + d.twh["2025"] + " TWh instead of reaching " + d.twh["2035"] + " TWh in 2035; each avoided TWh carries " + ra.dc_g_per_kwh + " g CO2 per kWh (" + d.emissions_2035_mt + " Mt over " + d.twh["2035"] + " TWh). The avoided amount is held flat after 2035.</td><td>Modeled: <a href='" + d.url + "'>IEA</a>, Stated Policies, April and November 2026.</td><td>Two different IEA reports are combined for the carbon intensity. It says nothing about what the computing would have been used for, or about uses that save energy. Nothing is extrapolated past 2035.</td></tr>";
    h += "<tr><td>Every human emission ends</td><td>Every gas and particle in the pathway goes to zero in " + R.stop_year + ", including land use, methane, nitrous oxide and the fluorinated gases.</td><td>Modeled: FaIR 2.2.5.</td><td>The outer limit. Not a pathway anyone has described. Emissions from natural sources, and any feedbacks from thawing ground or fires, are handled only as far as FaIR handles them.</td></tr>";
    $("how").innerHTML = h;
  }

  function render() { buildToggles(); chart(); tiles(); haze(); remain(); }
  how(); render();
})();
