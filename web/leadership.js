// The United States view. Every figure comes from window.LEAD_DATA (written by scripts/leadership.py).
(function () {
  var D = window.LEAD_DATA, S = D.sources, C = D.counted, $ = function (id) { return document.getElementById(id); };
  var f1 = function (v) { return v.toFixed(1); }, f2 = function (v) { return v.toFixed(2); }, f0 = function (v) { return Math.round(v).toLocaleString("en-US"); };
  var deg = function (v) { return f1(v) + "°C"; };
  var esc = function (s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;"); };
  var state = { us: 0, row: 0, rest: 0 };
  var yi = function (y) { return D.years.indexOf(y); };
  var run = function (a, b, c) { return D.runs[a + "_" + b + "_" + c]; };

  function tile(k, v, r, kind, cls) {
    return '<div class="tile ' + (cls || "") + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="r">' + (r || "") + '</span><span class="tag">' + kind + "</span></div>";
  }
  // The four source lines every figure carries
  function about(src, extra) {
    var h = '<details class="about"><summary>About ' + (extra && extra.title ? extra.title : "these figures") + "</summary><dl>";
    h += "<dt>Kind</dt><dd>" + esc(src.kind) + "</dd><dt>Who</dt><dd>" + esc(src.who) + "</dd><dt>When</dt><dd>" + esc(src.when) + "</dd>";
    if (src.model) h += "<dt>Model and scenario</dt><dd>" + esc(src.model) + "</dd>";
    if (extra && extra.how) h += "<dt>How we used it</dt><dd>" + extra.how + "</dd>";
    h += "<dt>Leaves open</dt><dd>" + esc(src.not_settled) + (extra && extra.open ? " " + extra.open : "") + "</dd>";
    h += '<dt>Source</dt><dd><a href="' + src.url + '">' + esc(src.url.replace(/^https?:\/\//, "").split("/")[0]) + "</a></dd></dl></details>";
    return h;
  }

  // ---------- 1. where the US stands ----------
  var us = C["United States"], w = C.World;
  $("stand-tiles").innerHTML =
    tile("Share of the world's fossil CO2 in " + us.year, f1(us.share_co2) + "%", f1(us.co2_mt / 1000) + " of " + f1(w.co2_mt / 1000) + " billion tonnes", "counted") +
    tile("Share of all fossil CO2 emitted to date", f1(us.share_cumulative_co2) + "%", f0(us.cumulative_co2_mt / 1000) + " of " + f0(w.cumulative_co2_mt / 1000) + " billion tonnes", "counted") +
    tile("Share of the world's people", f1(us.share_population) + "%", f0(us.population / 1e6) + " million people", "counted") +
    tile("Fossil CO2 per person", f1(us.per_person_t) + " t", "world average " + f1(w.per_person_t) + " t", "counted") +
    tile("Change since the US peak in " + C.us_peak.year, f0(100 * (us.co2_mt / C.us_peak.co2_mt - 1)) + "%", f1(C.us_peak.co2_mt / 1000) + " to " + f1(us.co2_mt / 1000) + " billion tonnes a year", "counted");
  (function () {
    var names = [["United States", "United States"], ["China", "China"], ["European Union (27)", "European Union"], ["India", "India"]], h = "";
    [["share_co2", "Share of fossil CO2 in " + us.year], ["share_cumulative_co2", "Share of all fossil CO2 to date"]].forEach(function (m) {
      h += '<div class="g">' + m[1] + "</div>";
      names.forEach(function (n) {
        var c = C[n[0]];
        h += "<span>" + n[1] + '</span><span><div class="b" style="width:' + (c[m[0]] * 2.5) + '%"></div><div class="b soft" style="width:' + (c.share_population * 2.5) + '%;margin-top:2px"></div></span><span class="n">' + f1(c[m[0]]) + "% · people " + f1(c.share_population) + "%</span>";
      });
    });
    $("stand-bars").innerHTML = h;
  })();
  $("stand-about").innerHTML = about(S.owid, { open: "A second count that includes land use puts the United States at " + f0(C.carbonbrief_share_cumulative_incl_land) + "% of all CO2 since 1850 (" + esc(S.carbonbrief_cumulative.who) + ", " + f0(S.carbonbrief_cumulative.us_gt) + " of " + f0(S.carbonbrief_cumulative.world_gt) + ' billion tonnes; <a href="' + S.carbonbrief_cumulative.url + '">source</a>). Counting all greenhouse gases, the US share in ' + us.ghg_year + " was " + f1(us.share_ghg) + "%." });

  // ---------- 2. two dials ----------
  var dus = $("d-us"), drow = $("d-row"), drest = $("d-rest");
  dus.max = D.us_options.length - 1; drow.max = D.row_options.length - 1;
  $("l-rest").textContent = "Also add, worldwide: " + D.rest_options[1].label.replace(/^Plus /, "");
  $("p-us").textContent = "The year by which US fossil CO2 has fallen by 95%. The current trajectory is " + f0(100 * D.us_baseline_cut_2040_vs_2025) + "% below " + us.year + " by 2040, then level.";
  dus.addEventListener("input", function () { state.us = +dus.value; render(); });
  drow.addEventListener("input", function () { state.row = +drow.value; render(); });
  drest.addEventListener("change", function () { state.rest = drest.checked ? 1 : 0; render(); });
  $("reset").addEventListener("click", function () { state = { us: 0, row: 0, rest: 0 }; dus.value = 0; drow.value = 0; drest.checked = false; render(); });

  function chart(opts) {
    var W = 760, H = opts.h, m = { l: 44, r: 14, t: 12, b: 28 }, x0 = opts.x0 || 2000;
    var x = function (y) { return m.l + (y - x0) / (2200 - x0) * (W - m.l - m.r); };
    var yv = function (v) { return m.t + (opts.max - v) / (opts.max - opts.min) * (H - m.t - m.b); };
    var path = function (ys, vs) { return vs.map(function (v, i) { return (i ? "L" : "M") + x(ys[i]).toFixed(1) + " " + yv(Math.max(opts.min, Math.min(opts.max, v))).toFixed(1); }).join(""); };
    var band = function (ys, lo, hi) { return path(ys, hi) + path(ys.slice().reverse(), lo.slice().reverse()).replace("M", "L") + "Z"; };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + opts.label + '">';
    for (var v = opts.min; v <= opts.max + 1e-9; v += opts.step) {
      s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + yv(v) + '" y2="' + yv(v) + '" stroke="var(--line)"/>';
      s += '<text x="' + (m.l - 6) + '" y="' + (yv(v) + 4) + '" text-anchor="end">' + opts.fmt(v) + "</text>";
    }
    for (var yr = x0; yr <= 2200; yr += 25) s += '<text x="' + x(yr) + '" y="' + (H - 8) + '" text-anchor="middle">' + yr + "</text>";
    s += '<line x1="' + x(2026) + '" x2="' + x(2026) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="var(--muted)" stroke-dasharray="2 4"/><text x="' + (x(2026) + 5) + '" y="' + (m.t + 11) + '">today</text>';
    return s + opts.draw(x, yv, path, band) + "</svg>";
  }

  var sheetText = "";
  function render() {
    var a = state.us, b = state.row, c = state.rest, r = run(a, b, c), noUS = run(0, b, c), base = run(0, 0, 0), Y = D.years, j = yi(2100);
    $("o-us").textContent = D.us_options[a].label; $("o-row").textContent = D.row_options[b].label;
    $("chart-temp").innerHTML = chart({ h: 360, min: 0, max: 5, step: 1, fmt: function (v) { return v + "°C"; },
      label: "Global temperature above the 1850 to 1900 average, 2000 to 2200. With the chosen dials the middle estimate is " + deg(r.T[2][j]) + " in 2100.",
      draw: function (x, y, path, band) {
        return '<path d="' + band(Y, r.T[0], r.T[4]) + '" fill="var(--heat-soft)"/>' +
          '<path d="' + path(Y, base.T[2]) + '" fill="none" stroke="var(--base)" stroke-width="2" stroke-dasharray="6 4"/>' +
          '<path d="' + path(Y, noUS.T[2]) + '" fill="none" stroke="var(--accent)" stroke-width="2"/>' +
          '<path d="' + path(Y, r.T[2]) + '" fill="none" stroke="var(--heat)" stroke-width="2.6"/>';
      } });
    var rng = function (lo, hi, f) { return "5th to 95th percentile: " + f(lo) + " to " + f(hi); };
    var uo = r.us_own_effect, ro = r.row_effect;
    $("temp-tiles").innerHTML =
      tile("Warming in 2100 with these dials", deg(r.T[2][j]), rng(r.T[0][j], r.T[4][j], f1), "modeled") +
      tile("Middle estimate peaks", r.peak.year >= 2200 ? "still rising in 2200" : "in " + r.peak.year, r.peak.year >= 2200 ? "" : "at " + deg(r.peak.p50), "modeled") +
      tile("Cooler in 2100 because of the first dial", f2(uo[1][j]) + "°C", a ? rng(uo[0][j], uo[2][j], f2) : "the dial is at the current trajectory", "modeled", a ? "gain" : "") +
      tile("Cooler in 2100 because of the second dial", f2(ro[1][j]) + "°C", b ? rng(ro[0][j], ro[2][j], f2) : "the dial is at current policies", "modeled", b ? "gain" : "");
    $("chart-emis").innerHTML = chart({ h: 220, min: 0, max: 45, step: 15, fmt: function (v) { return v; }, label: "Fossil CO2 in billion tonnes a year for the United States and the rest of the world",
      draw: function (x, y, path) {
        // the split starts with the counted 2025 figure; dials act from 2026
        var k = yi(2025), ys = Y.slice(k), u0 = D.us_baseline_co2[k];
        var usL = [u0].concat(r.us_co2.slice(k + 1)), rowL = [D.world_baseline_co2[k] - u0].concat(r.row_co2.slice(k + 1));
        return '<path d="' + path(ys, rowL) + '" fill="none" stroke="var(--gain)" stroke-width="2.4"/><path d="' + path(ys, usL) + '" fill="none" stroke="var(--accent)" stroke-width="2.4"/>';
      } });
    $("emis-tiles").innerHTML =
      tile("United States, 2026 to 2100", f0(r.us_cumulative_2026_2100) + " Gt", "billion tonnes of fossil CO2", "modeled") +
      tile("Rest of the world, 2026 to 2100", f0(r.row_cumulative_2026_2100) + " Gt", "billion tonnes of fossil CO2", "modeled");
    // sheet
    var rows = [["United States", D.us_options[a].label], ["Rest of the world", D.row_options[b].label], ["Other levers worldwide", c ? D.rest_options[1].label.replace(/^Plus /, "") : "not added"]];
    $("sheet").innerHTML = "<tr><th>Dial</th><th>Ours</th><th>Yours</th></tr>" + rows.map(function (x) { return "<tr><td>" + x[0] + "</td><td>" + x[1] + '</td><td><div class="blank"></div></td></tr>'; }).join("");
    var foot = "With our dials the model's middle estimate for 2100 is " + deg(r.T[2][j]) + " above the 1850 to 1900 average (5th to 95th percentile " + f1(r.T[0][j]) + " to " + f1(r.T[4][j]) + "). Modeled with " + D.engine + ", on the " + D.baseline + ". The United States emitted " + f1(us.share_co2) + "% of the world's fossil CO2 in " + us.year + " (counted, " + S.owid.who + ").";
    $("sheet-foot").textContent = foot;
    sheetText = rows.map(function (x) { return x[0] + ": " + x[1] + "   |   yours: ________"; }).join("\n") + "\n\nQuestions to talk over:\n" +
      Array.prototype.map.call(document.querySelectorAll(".sheet ol li"), function (li, i) { return (i + 1) + ". " + li.textContent; }).join("\n") + "\n\n" + foot;
  }
  $("temp-about").innerHTML = '<details class="about"><summary>About these temperatures</summary><dl><dt>Kind</dt><dd>modeled</dd><dt>Who</dt><dd>This project, using the open FaIR climate emulator</dd><dt>When</dt><dd>Run in December 2026</dd><dt>Model and scenario</dd><dd>' + D.engine + ". Baseline: " + D.baseline + ". Each dial lowers that group's fossil CO2 along a smooth curve from 2026; methane and air pollutants tied to fossil fuels fall with it.</dd><dt>Leaves open</dt><dd>Whether one dial moves the other. The split of the baseline between the United States and everyone else is ours, not the baseline's. \"Cooler because of the first dial\" compares your dials with the same rest of world and the United States on its current trajectory. Tipping points are not in FaIR.</dd><dt>Source</dt><dd><a href=\"https://github.com/OMS-NetZero/FAIR\">FaIR</a>, <a href=\"https://github.com/civicinteraction/cooldown-planner\">this project's code</a></dd></dl></details>";
  $("emis-about").innerHTML = about(S.us_trajectory, { title: "the US current trajectory", how: "The US line starts from the counted " + us.year + " figure and falls to the midpoint of the published range, " + f0(100 * S.us_trajectory.low_cut_2040_vs_2025) + " to " + f0(100 * S.us_trajectory.high_cut_2040_vs_2025) + "% below " + us.year + " by 2040. Holding it level after 2040 is our assumption.", open: "A second projection, from " + esc(S.cat_usa.who) + ", has US emissions " + f0(100 * S.cat_usa.cut_2035_vs_2005_low) + " to " + f0(100 * S.cat_usa.cut_2035_vs_2005_high) + "% below 2005 in 2035." });

  // ---------- 3. routes to other countries ----------
  var L = D.learning, lr = L.rows[0];
  function ev(title, body, src, kind) {
    return '<div class="ev"><h3>' + title + '</h3><span class="tag">' + (kind || src.kind) + "</span><p>" + body + '</p><p class="open"><b>Leaves open:</b> ' + esc(src.not_settled) + '</p><p class="open">' + esc(src.who) + ", " + esc(src.when) + '. <a href="' + src.url + '">Source</a></p></div>';
  }
  $("reach").innerHTML =
    ev("Technology prices", "The more solar is built anywhere, the cheaper it gets everywhere: about " + f0(100 * S.solar_learning_rate.value) + "% cheaper for each doubling of the world total. The United States built at most " + f0(L.us_share_of_2025_additions_pct_upper) + "% of the world's new solar in 2025 and China about " + f0(L.china_share_of_2025_additions_pct) + "%. By that arithmetic, a United States building at " + lr.us_pace_multiple + " times its 2025 pace for ten years would lower the world price of solar by about " + f1(-lr.price_change_pct) + "%, and at " + L.rows[1].us_pace_multiple + " times by about " + f1(-L.rows[1].price_change_pct) + "%.", { kind: "modeled", who: S.solar_learning_rate.who + "; building counts from " + S.iea_2025.who, when: S.iea_2025.when, url: S.iea_2025.url, not_settled: "This is our arithmetic, not a published finding. It assumes the rest of the world keeps its 2025 pace. " + S.iea_2025.not_settled + " The effect could be larger for technologies that are still young, where one large buyer is most of the market; we have not sourced that." }, "modeled · our arithmetic") +
    ev("Money", esc(S.adb_2024.finding), S.adb_2024) +
    ev("Other countries' pledges", esc(S.saelen_2020.finding), S.saelen_2020) +
    ev("Where things stand", esc(S.cat_usa.finding), S.cat_usa);

  // ---------- 6. what representatives hear ----------
  var sp = S.sparkman_2022;
  $("hear-bars").innerHTML = sp.items.map(function (it) {
    return "<span>" + it[0] + '</span><span><div class="b" style="width:' + it[1] + '%"></div><div class="b soft" style="width:' + it[2] + '%;margin-top:2px"></div></span><span class="n">' + f0(it[1]) + "% · guessed " + f0(it[2]) + "%</span>";
  }).join("");
  $("hear-about").innerHTML = about(sp, { title: "this survey" });
  $("hear").innerHTML = ev("Phone calls from constituents", esc(S.bergan_cole_2015.finding), S.bergan_cole_2015) +
    ev("A poll of their own district", esc(S.butler_nickerson_2011.finding), S.butler_nickerson_2011) +
    ev("What politicians think voters think", esc(S.broockman_skovron_2018.finding), S.broockman_skovron_2018);

  $("next-market").textContent = "A first marker: on policies in place in mid 2026, " + S.us_trajectory.who + " projects US emissions " + f0(100 * S.us_trajectory.low_cut_2040_vs_2025) + " to " + f0(100 * S.us_trajectory.high_cut_2040_vs_2025) + "% below " + us.year + " by 2040 (modeled).";

  var LINKS = [
    ["Rhodium Group: Taking Stock", "https://rhg.com/research/taking-stock-2026/", "Yearly projection of US emissions under current policy"],
    ["Climate Action Tracker: United States", "https://climateactiontracker.org/countries/usa/", "Rates each country's policies and pledges"],
    ["Princeton REPEAT Project", "https://repeatproject.org/", "Models the effect of US federal energy laws"],
    ["Yale Climate Opinion Maps", "https://climatecommunication.yale.edu/visualizations-data/ycom-us/", "Survey estimates of climate views for every US state, district and county"],
    ["Our World in Data: CO2 by country", "https://ourworldindata.org/co2/country/united-states", "Counted emissions for every country, with downloads"],
    ["Carbon Brief", "https://www.carbonbrief.org/analysis-which-countries-are-historically-responsible-for-climate-change/", "Which countries are historically responsible for warming"],
    ["En-ROADS", "https://www.climateinteractive.org/en-roads/", "Global policy simulator from Climate Interactive and MIT Sloan"],
    ["Congress.gov", "https://www.congress.gov/", "Text, history and recorded votes for every federal bill"]];
  $("links").innerHTML = LINKS.map(function (l) { return '<li><a href="' + l[1] + '">' + l[0] + "</a><span>" + l[2] + "</span></li>"; }).join("");

  $("print").addEventListener("click", function () { try { window.print(); } catch (e) {} $("copied").textContent = "If no print window opened, use Copy as text."; });
  $("copy").addEventListener("click", function () {
    navigator.clipboard.writeText(sheetText).then(function () { $("copied").textContent = "Copied."; }, function () { $("copied").textContent = "Copying was blocked. Select the table and copy it by hand."; });
  });
  render();
})();
