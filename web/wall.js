// Wall view. Temperatures come from the planner's FaIR grid (model.js); every effect is drawn from the published
// figures in data/sources/effects.json (via data.js), straight lines between published points, never beyond them.
(function () {
  var D = window.MODEL_DATA, M = new window.ClimateModel(D), X = D.effects, S = D.sources, $ = function (id) { return document.getElementById(id); };
  var choice = M.defaults(), year = 2050, seaMode = "2100";
  var f1 = function (v) { return v.toFixed(1); }, deg = function (v) { return f1(v) + "°C"; };
  function big(v) { var a = Math.abs(v); if (a >= 1e9) return (v / 1e9).toFixed(1) + " billion"; if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + " million"; return Math.round(v).toLocaleString("en-US"); }
  function tile(k, v, r, kind, cls) { return '<div class="tile ' + (cls || "") + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="r">' + (r || "") + '</span><span class="tag">' + kind + "</span></div>"; }
  // straight-line reading between published points [[x, y], ...]; stays at the end value outside them and says so
  function interp(pts, x) {
    if (x <= pts[0][0]) return { v: pts[0][1], edge: "low" };
    if (x >= pts[pts.length - 1][0]) return { v: pts[pts.length - 1][1], edge: "high" };
    for (var i = 1; i < pts.length; i++) if (x <= pts[i][0]) { var a = pts[i - 1], b = pts[i], u = (x - a[0]) / (b[0] - a[0]); return { v: a[1] + (b[1] - a[1]) * u, edge: null }; }
  }
  var edgeNote = function (e, lo, hi) { return e === "low" ? " At or below the lowest level published (" + lo + ")." : e === "high" ? " At or above the highest level published (" + hi + ")." : ""; };
  var mid = function (r) { return (r[0] + r[1]) / 2; };

  // ---------- controls ----------
  var C = $("controls");
  D.levers.forEach(function (l, i) {
    var d = document.createElement("div"); d.className = "lever";
    d.innerHTML = '<label for="lv-' + l.id + '"><span>' + l.name + '</span><output id="out-' + l.id + '"></output></label><input type="range" id="lv-' + l.id + '" min="0" max="' + (l.options.length - 1) + '" step="1" value="' + choice[i] + '">';
    C.appendChild(d); d.querySelector("input").addEventListener("input", function (e) { choice[i] = +e.target.value; render(); });
  });
  var yb = document.createElement("div"); yb.className = "yr";
  yb.innerHTML = '<label for="year">Year</label><b id="yearout"></b><input type="range" id="year" min="2025" max="2200" step="5" value="' + year + '" style="accent-color:var(--accent)"><div class="presets" id="presets"></div>';
  C.appendChild(yb); $("year").addEventListener("input", function (e) { year = +e.target.value; render(); });
  var PRESETS = [["Current policies", M.defaults()], ["Every lever at its fastest", D.levers.map(function (l) { return l.options.length - 1; })], ["Every lever rolled back", D.levers.map(function () { return 0; })]];
  PRESETS.forEach(function (p) { var b = document.createElement("button"); b.type = "button"; b.textContent = p[0]; b.addEventListener("click", function () { choice = p[1].slice(); syncSliders(); render(); }); $("presets").appendChild(b); });
  function syncSliders() { D.levers.forEach(function (l, i) { $("lv-" + l.id).value = choice[i]; }); }

  // ---------- screens ----------
  var SCREENS = [["temp", "s6", "The center: temperature"], ["sea", "s6", "Sea level"], ["tip", "s12", "Tipping points"],
    ["air", "s4", "Air"], ["fire", "s4", "Fire"], ["heat", "s4", "Heat you can feel"], ["water", "s4", "Rain, drought and food"], ["ocean", "s4", "Oceans"], ["ice", "s4", "Ice"], ["life", "s4", "Living things"]];
  SCREENS.forEach(function (s) { var e = document.createElement("section"); e.className = "panel scr " + s[1]; e.id = "scr-" + s[0]; e.innerHTML = "<h2>" + s[2] + '</h2><div class="body"></div>'; $("screens").appendChild(e); });
  var body = function (id) { return $("scr-" + id).querySelector(".body"); };

  function about(keys, extra) {
    var rows = keys.map(function (k) { var o = X[k]; if (!o || !o.who) return ""; var open = o.leaves_open || ""; if (o.read_via) open += " Read through a report on the study, not the study itself.";
      return "<tr><th>" + k.replace(/_/g, " ") + '</th><td><a href="' + o.url + '">' + o.who + "</a>, " + o.when + ". " + o.kind.charAt(0).toUpperCase() + o.kind.slice(1) + (o.model ? ". " + o.model : "") + ".</td><td>" + open + "</td></tr>"; }).join("");
    return '<details class="about"><summary>Sources, and what each leaves open</summary>' + (rows ? "<table>" + rows + "</table>" : "") + (extra ? '<p class="note">' + extra + "</p>" : "") + '<p class="note">None of these figures has been checked by a second person.</p></details>';
  }

  // ---------- scene helpers ----------
  var rect = function (x, y, w, h, fill, extra) { return '<rect x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + Math.max(h, 0).toFixed(1) + '" fill="' + fill + '" ' + (extra || "") + "/>"; };
  function seaScene(mode, lo, mi, hi) {
    var W = 620, H = 300, y0 = 250, yMax = mode === "2100" ? 3 : 30, px = (y0 - 20) / yMax, shore = 1;
    var Y = function (m) { return y0 - m * px; }, s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="A waterfront with the water level rising">';
    s += rect(0, 0, W, H, "#0f2a36");
    s += '<path d="M0 ' + Y(0) + " L300 " + Y(0) + " L300 " + Y(shore) + " L" + W + " " + Y(shore) + " L" + W + " " + H + " L0 " + H + 'Z" fill="#33423c"/>';
    var onLand = function (x, w, h, fill) { return rect(x, Y(shore + h), w, h * px, fill); };
    if (mode === "2100") {
      s += onLand(330, 10, 1.7, "#d9d2c3") + '<circle cx="335" cy="' + Y(shore + 1.95) + '" r="' + (0.25 * px) + '" fill="#d9d2c3"/>';       // person
      s += onLand(380, 70, 0.9, "#8a8f86");                                                                                                           // low wall
      s += onLand(470, 62, 1.5, "#9c4a3a") + onLand(476, 18, 0.9, "#1b2d36");                                                                         // car
      s += rect(150, Y(0.4) - 4, 150, 5, "#7a5c3c");                                                                                                  // dock
    } else {
      [[320, 40, 8, "#a8a091"], [372, 54, 20, "#7f8c93"], [436, 40, 28, "#8aa0a8"], [490, 70, 12, "#a8a091"], [570, 36, 22, "#7f8c93"]].forEach(function (b) { s += onLand(b[0], b[1], b[2], b[3]); });
      s += rect(150, Y(0.4) - 3, 150, 4, "#7a5c3c");
    }
    s += rect(0, Y(hi), W, (hi - mi) * px + 0.5, "rgba(63,155,214,.28)") + rect(0, Y(mi), W, H - Y(mi), "rgba(63,155,214,.55)");
    s += '<line x1="0" x2="' + W + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="#e8f0f0" stroke-dasharray="4 4" opacity=".7"/><text x="8" y="' + (Y(0) - 5) + '">sea level today</text>';
    var tick = mode === "2100" ? [1, 2, 3] : [5, 10, 15, 20, 25, 30]; tick.forEach(function (m) { s += '<line x1="40" x2="48" y1="' + Y(m) + '" y2="' + Y(m) + '" stroke="#9bb0b6"/><text x="52" y="' + (Y(m) + 4) + '">' + m + " m</text>"; });
    return s + "</svg>";
  }
  function skyline(share, label) {
    var W = 300, H = 200, b = [[10, 38, 70], [52, 34, 110], [90, 40, 80], [134, 30, 140], [168, 44, 96], [216, 30, 120], [250, 40, 78]], s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + label + '">';
    s += rect(0, 0, W, H, "#1c3b52") + '<circle cx="240" cy="48" r="22" fill="#f6dd8c" opacity="' + (0.35 + 0.65 * (1 - share)).toFixed(2) + '"/>';
    b.forEach(function (q) { s += rect(q[0], H - 20 - q[2], q[1], q[2], "#28404a"); for (var y = H - 14 - q[2]; y < H - 28; y += 14) for (var x = q[0] + 5; x < q[0] + q[1] - 8; x += 11) s += rect(x, y, 5, 7, "#f3d78a", 'opacity=".35"'); });
    s += rect(0, H - 20, W, 20, "#1d2b31") + rect(0, 0, W, H, "#b9a98c", 'opacity="' + (0.72 * share).toFixed(2) + '"');
    return s + "</svg>";
  }
  function cells(n, cols, count, fill, off, size, gap) {          // n cells; the first `count` (can be fractional) filled
    var rows = Math.ceil(n / cols), s = '<svg class="sm" viewBox="0 0 ' + cols * (size + gap) + " " + rows * (size + gap) + '" role="img" aria-label="A grid of ' + n + ' cells, ' + (Math.round(count * 10) / 10) + ' filled">';
    for (var i = 0; i < n; i++) { var f = Math.max(0, Math.min(1, count - i)); var x = (i % cols) * (size + gap), y = Math.floor(i / cols) * (size + gap);
      s += rect(x, y, size, size, off) + (f > 0 ? rect(x, y + size * (1 - f), size, size * f, fill) : ""); }
    return s + "</svg>";
  }

  function render() {
    D.levers.forEach(function (l, i) { $("out-" + l.id).textContent = l.options[choice[i]].label; });
    $("yearout").textContent = year;
    var t = M.temperature(choice), tb = M.temperature(baseChoice()), yi = t.years.indexOf(year), i25 = t.years.indexOf(2025);
    var Tnow = t.p50[yi], T25 = t.p50[i25], Tmax = -9, Thi = -9, tmaxYear = 2025;
    for (var i = i25; i <= yi; i++) { if (t.p50[i] > Tmax) { Tmax = t.p50[i]; tmaxYear = t.years[i]; } Thi = Math.max(Thi, t.p95[i]); }
    var c2100 = 0; for (var q = t.years.indexOf(2080); q <= t.years.indexOf(2100); q++) c2100 += t.p50[q] / 5;
    var sm = M.summary(choice);
    var spm = S.ipcc_spm6, lv = spm.levels, row = function (n) { return lv.map(function (l, k) { return [l, spm.rows[n].values[k]]; }); };

    // ---- center: temperature ----
    (function () {
      var W = 620, H = 300, m = { l: 40, r: 10, t: 10, b: 24 }, x = function (v) { return m.l + (v - 2000) / 200 * (W - m.l - m.r); }, y = function (v) { return m.t + (8 - v) / 8 * (H - m.t - m.b); };
      var path = function (ys, vs) { return vs.map(function (v, i) { return (i ? "L" : "M") + x(ys[i]).toFixed(1) + " " + y(Math.min(v, 8)).toFixed(1); }).join(""); };
      var bd = path(t.years, t.p95) + t.p5.map(function (v, i) { var j = t.p5.length - 1 - i; return "L" + x(t.years[j]).toFixed(1) + " " + y(Math.min(t.p5[j], 8)).toFixed(1); }).join("") + "Z";
      var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Modeled global temperature">';
      for (var v = 0; v <= 8; v++) s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#2b414b"/><text x="' + (m.l - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + "°</text>";
      for (var yr = 2000; yr <= 2200; yr += 25) s += '<text x="' + x(yr) + '" y="' + (H - 6) + '" text-anchor="middle">' + yr + "</text>";
      s += '<path d="' + bd + '" fill="rgba(240,121,94,.18)"/><path d="' + path(tb.years, tb.p50) + '" fill="none" stroke="#8fa1a7" stroke-width="2" stroke-dasharray="6 4"/><path d="' + path(t.years, t.p50) + '" fill="none" stroke="#f0795e" stroke-width="3"/>';
      s += '<line x1="' + x(year) + '" x2="' + x(year) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#e8f0f0" opacity=".7"/><circle cx="' + x(year) + '" cy="' + y(Tnow) + '" r="5" fill="#f0795e" stroke="#fff"/>';
      body("temp").innerHTML = s + '</svg><div class="legend"><span><i style="background:#f0795e"></i>Your plan, 5th to 95th percentile</span><span><i style="background:#8fa1a7"></i>Current policies</span></div><div class="tiles">' +
        tile("In " + year, deg(Tnow), "5th to 95th percentile: " + f1(t.p5[yi]) + " to " + f1(t.p95[yi]), "Modeled") +
        tile("Highest so far, by " + year, deg(Tmax), "Reached around " + tmaxYear + ". Effects marked 'peak so far' use this.", "Modeled") +
        tile("Current policies in " + year, deg(tb.p50[yi]), "Same year, same model", "Modeled") + "</div>" +
        ('<p class="note">Temperature: this project\'s runs of the FaIR climate model (calibration 1.5.0), above 1850 to 1900. Each effect screen says which warming it reads: the temperature in the year shown, the highest so far, or the 2080 to 2100 average.</p>');
    })();

    // ---- sea level ----
    (function () {
      var sp = X.sea_level_2100.points, lo, mi, hi, txt, e1, e2, lit = [];
      var A = sp.map(function (p) { return [mid(p.warming), p.rise_m]; });
      var iv = function (k) { return interp(A.map(function (a) { return [a[0], a[1][k]]; }), c2100); };
      var L = X.sea_level_2000_years.points, il = function (k) { return interp(L.map(function (p) { return [p.warming, p.rise_m[k]]; }), Tmax); };
      var a = iv(0), b = iv(1), c = il(0), d = il(1);
      if (seaMode === "2100") { lo = a.v; hi = b.v; mi = (lo + hi) / 2; e1 = a.edge; } else { lo = c.v; hi = d.v; mi = (lo + hi) / 2; e1 = c.edge; }
      X.tipping.elements.forEach(function (el) { if (el.links.indexOf("sea") >= 0 && Tmax >= el.low) lit.push(el.name.replace(" ice sheet", "").replace(" subglacial basins", " basins")); });
      var tabs = '<div class="tabs"><button type="button" class="' + (seaMode === "2100" ? "on" : "") + '" data-m="2100">By 2100</button><button type="button" class="' + (seaMode === "long" ? "on" : "") + '" data-m="long">Over 2,000 years</button></div>';
      body("sea").innerHTML = tabs + seaScene(seaMode, lo, mi, hi) +
        '<div class="tiles">' + (seaMode === "2100"
          ? tile("Added by 2100, against 1995 to 2014", f1(mi).replace(/\.0$/, "") + " m", "Likely range " + lo.toFixed(2) + " to " + hi.toFixed(2) + " m, for 2080 to 2100 warming of " + deg(c2100) + "." + edgeNote(e1, "1.4°C", "4.5°C"), "Modeled")
          : tile("Committed over 2,000 years", lo.toFixed(0) + " to " + hi.toFixed(0) + " m", "For the highest warming so far (" + deg(Tmax) + "). Low confidence." + edgeNote(e1, "1.5°C", "5°C"), "Modeled")) +
        tile("Already risen since 1993", X.sea_level_so_far.rise_cm_since_1993 + " cm", "Measured by satellite (NASA)", "Counted") +
        tile("Slow ice-sheet thresholds reached", lit.length + " of 3", (lit.length ? lit.join(", ") + " are inside their ranges at the highest warming so far. Melt past a threshold would add more, over centuries; the figures here do not include that." : "None of Greenland, West Antarctica or the East Antarctic basins is inside its range yet."), "Modeled", lit.length ? "warn" : "") + "</div>" +
        '<p class="note">The sea keeps rising for centuries after warming stops. The long view uses the highest warming so far, so it does not fall when the temperature does.</p>' + about(["sea_level_2100", "sea_level_2000_years", "sea_level_so_far"]);
      body("sea").querySelectorAll(".tabs button").forEach(function (b) { b.addEventListener("click", function () { seaMode = b.getAttribute("data-m"); render(); }); });
    })();

    // ---- tipping ruler ----
    (function () {
      var els = X.tipping.elements.slice().sort(function (a, b) { return a.best - b.best; }), W = 1180, rh = 27, m = { l: 250, r: 120, t: 34, b: 44 }, H = m.t + m.b + els.length * rh, x0 = 0.5, x1 = 6.5;
      var x = function (v) { return m.l + (Math.min(v, x1) - x0) / (x1 - x0) * (W - m.l - m.r); }, s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Tipping point thresholds against the plan\'s warming">';
      for (var v = 1; v <= 6; v++) s += '<line x1="' + x(v) + '" x2="' + x(v) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#2b414b"/><text x="' + x(v) + '" y="' + (H - 8) + '" text-anchor="middle">' + v + "°C</text>";
      var lit = 0, past = 0;
      els.forEach(function (e, i) {
        var y = m.t + i * rh, inRange = Tmax >= e.low, passed = Tmax >= e.best; if (inRange) lit++; if (passed) past++;
        var depth = Math.max(0, Math.min(1, (Tmax - e.low) / Math.max(e.high - e.low, 0.01)));
        s += '<text x="' + (m.l - 10) + '" y="' + (y + 16) + '" text-anchor="end" style="fill:' + (inRange ? "#e8f0f0" : "#9bb0b6") + '">' + e.name + "</text>";
        s += rect(x(e.low), y + 6, x(e.high) - x(e.low), 14, "rgba(127,184,224,.12)", 'stroke="#2b414b" rx="3"');
        if (inRange) s += rect(x(e.low), y + 6, x(Math.min(Tmax, e.high)) - x(e.low), 14, "rgba(242,193,78," + (0.35 + 0.6 * depth).toFixed(2) + ")", 'rx="3"');
        s += '<line x1="' + x(e.best) + '" x2="' + x(e.best) + '" y1="' + (y + 3) + '" y2="' + (y + 23) + '" stroke="#e8f0f0" stroke-width="2"/>';
        s += '<text x="' + (W - m.r + 8) + '" y="' + (y + 17) + '">' + (passed ? "past the middle" : inRange ? "inside range" : "not reached") + "</text>";
      });
      s += '<line x1="' + x(T25) + '" x2="' + x(T25) + '" y1="' + (m.t - 10) + '" y2="' + (H - m.b) + '" stroke="#8fa1a7" stroke-dasharray="3 4"/><text x="' + (x(T25) - 8) + '" y="14" text-anchor="end">today ' + f1(T25) + "°</text>";
      s += '<line x1="' + x(Tmax) + '" x2="' + x(Tmax) + '" y1="' + (m.t - 6) + '" y2="' + (H - m.b) + '" stroke="#f2c14e" stroke-width="3"/><text x="' + x(Tmax) + '" y="' + (H - m.b + 16) + '" text-anchor="middle" style="fill:#f2c14e">highest so far ' + f1(Tmax) + "°</text>";
      if (Thi > Tmax + 0.05) s += '<line x1="' + x(Thi) + '" x2="' + x(Thi) + '" y1="' + (m.t - 6) + '" y2="' + (H - m.b) + '" stroke="#f2c14e" stroke-dasharray="5 4"/>';
      s += '<circle cx="' + x(Tnow) + '" cy="' + (m.t - 14) + '" r="5" fill="none" stroke="#e8f0f0" stroke-width="2"/>';
      s += "</svg>";
      var gt = 3.664, today = M.emissions(choice).netBase[M.emissions(choice).years.indexOf(2025)], cl = 0, cp = 0, chk = [];
      els.forEach(function (e) { if (e.carbon_gtc) { if (Tmax >= e.low) cl += e.carbon_gtc[1] * gt; if (Tmax >= e.best) cp += e.carbon_gtc[1] * gt; } });
      var pos = X.positive_tipping;
      body("tip").innerHTML = '<p class="sub">Each bar is the range in which scientists expect a system to tip; the white mark is the middle estimate. The gold fill shows how far into the range your plan\'s <b>highest warming so far</b> has gone. It stays when the temperature comes back down. The hollow circle is the temperature in the year shown.</p>' + s +
        '<div class="legend"><span><i style="background:rgba(127,184,224,.3)"></i>Range of the threshold</span><span><i style="background:#f2c14e"></i>Reached by your plan (deeper gold is further in)</span><span><i style="background:#8fa1a7"></i>Today</span></div>' +
        '<div class="tiles">' + tile("Systems inside their range", lit + " of " + els.length, past + " past the middle estimate. Highest so far " + deg(Tmax) + ", reached around " + tmaxYear, "Modeled", lit ? "warn" : "") +
        tile("Highest warming, 95th percentile", deg(Thi), "A hotter outcome is possible under the same plan", "Modeled") +
        tile("Carbon that could be released", Math.round(cl).toLocaleString("en-US") + " billion tons of CO2", "Up to this much if every system inside its range tips; " + Math.round(cp).toLocaleString("en-US") + " from those past the middle estimate. Today's yearly emissions: " + Math.round(today) + " billion tons", "Modeled") + "</div>" +
        '<h3 style="font-size:1rem">The other kind: thresholds we cross by building</h3><div class="chips">' + pos.crossed.map(function (c) { return '<span class="chip yes">' + c + " (crossed)</span>"; }).join("") + pos.not_yet.map(function (c) { return '<span class="chip no">' + c + " (not yet)</span>"; }).join("") + "</div>" +
        '<p class="note">FaIR has no tipping points, so none of this changes the temperatures above. Thresholds are ranges from expert judgment and model studies, not lines. The sea level, carbon and living-things screens each note the systems linked to them. Overshoot matters: the Global Tipping Points Report says risk rises with every 0.1°C and every extra year above 1.5°C.</p>' +
        about(["tipping", "positive_tipping"]);
    })();

    // ---- air ----
    (function () {
      var e = M.emissions(choice), h = M.health(choice, year), ix = e.years.indexOf(year), i0 = e.years.indexOf(2025), share = Math.max(0, Math.min(1.3, e.fossilCO2[ix] / e.fossilCO2[i0])), d = Math.abs(h.lifeYears.mid);
      body("air").innerHTML = '<div class="pair"><div><p>2025</p>' + skyline(1, "Skyline in today's haze") + "</div><div><p>" + year + ", your plan</p>" + skyline(share, "Skyline in the haze your plan leaves") + "</div></div>" +
        '<div class="tiles">' + tile("Fossil burning in " + year + ", against 2025", Math.round(share * 100) + "%", "Haze, soot and the gases behind smog follow it", "Modeled") +
        tile("Years of life " + (h.lifeYears.mid < 0 ? "lost" : "gained") + ", 2026 to " + year, big(d), "Range: " + big(Math.min(Math.abs(h.lifeYears.low), Math.abs(h.lifeYears.high))) + " to " + big(Math.max(Math.abs(h.lifeYears.low), Math.abs(h.lifeYears.high))), "Modeled", h.lifeYears.mid < 0 ? "" : "gain") + "</div>" +
        '<p class="note">Drawn as a stylized skyline; the haze is darker the more fossil fuel is burned. Years of life are scaled from a published study of what removing all fossil burning would save; partway plans are overstated.</p>' + about(["smoke"], 'Years of life: Lelieveld and colleagues, <a href="' + S.air_pollution_fossil_deaths.url + '">BMJ 2023</a> and Cardiovascular Research 2020. Modeled: a world with all fossil burning removed, scaled by this project to your plan. Leaves open: where the gains fall, indoor smoke, population change.');
    })();

    // ---- fire ----
    (function () {
      var P = X.fire.points, inc = year < 2030 ? 0 : interp(P.map(function (p) { return [p.year, p.increase_pct]; }), year).v, base = 22, add = Math.round(base * inc / 100);
      var n = 96, cols = 12, s = '<svg class="sm" viewBox="0 0 ' + cols * 20 + " " + (n / cols) * 20 + '" role="img" aria-label="A forest map with burned patches">';
      var burnedCells = [], rnd = 7; for (var j = 0; j < n; j++) { rnd = (rnd * 31 + 11) % 97; burnedCells.push([rnd, j]); } burnedCells.sort(function (a, b) { return a[0] - b[0]; });
      var rank = {}; burnedCells.forEach(function (c, idx) { rank[c[1]] = idx; });
      for (var c = 0; c < n; c++) { var r = rank[c], col = r < base ? "#c2452d" : r < base + add ? "#f2c14e" : "#27493a"; s += rect((c % cols) * 20 + 1, Math.floor(c / cols) * 20 + 1, 18, 18, col, 'rx="2"'); }
      s += "</svg>";
      var sm2 = X.smoke;
      body("fire").innerHTML = s + '<div class="legend"><span><i style="background:#c2452d"></i>Burning in a typical bad year, today</span><span><i style="background:#f2c14e"></i>Added by ' + year + ' in the UN projection</span></div><div class="tiles">' +
        tile("More extreme fires by " + year + ", UN projection", year < 2030 ? "not given" : "+" + Math.round(inc) + "%", year < 2030 ? "The report starts at 2030" : "Dates, not warming levels. It does not change with your levers", "Modeled") +
        tile("US deaths a year from wildfire smoke", sm2.now.toLocaleString("en-US") + " now", "Modeled: about " + sm2.bau_2050.toLocaleString("en-US") + " by 2050 on current emissions, and " + sm2.cuts_note + " with strong cuts", "Modeled") + "</div>" +
        '<p class="note">Fire is not driven by your levers here. The published projections are tied to dates, and the smoke study found that strong emissions cuts lower the 2050 figure only slightly. The grid is a picture, not a map.</p>' + about(["fire", "smoke"]);
    })();

    // ---- heat ----
    (function () {
      var a = interp(row(0), Tnow), b = interp(row(1), Tnow), c = interp(row(2), Tnow);
      body("heat").innerHTML = '<p class="sub">A heatwave that came once a decade before 1900, in ' + year + ':</p>' + cells(10, 10, a.v, "#f0795e", "#2b414b", 24, 4) + '<p class="sub">Years, out of ten, with one</p>' +
        '<p class="sub">A heatwave that came once in 50 years:</p>' + cells(50, 10, c.v, "#f2c14e", "#2b414b", 14, 3) + '<p class="sub">Years, out of fifty, with one</p><div class="tiles">' +
        tile("Once-a-decade heatwave now comes", a.v.toFixed(1) + " times a decade", "At " + deg(Tnow) + " of warming" + edgeNote(a.edge, "1°C", "4°C"), "Modeled") +
        tile("And is hotter by", b.v.toFixed(1) + "°C", "Compared with its pre-1900 size", "Modeled") +
        tile("Once-in-50-years heatwave now comes", c.v.toFixed(1) + " times in 50 years", "", "Modeled") + "</div>" + about([], 'IPCC Sixth Assessment, Working Group I, <a href="' + spm.url + '">Figure SPM.6</a>, 2021. Modeled: median of CMIP6 models, against 1850 to 1900, read here at the temperature in the year shown. Leaves open: local weather; each value has a range not shown. ' + spm.check);
    })();

    // ---- water and food ----
    (function () {
      var dp = interp(row(3), Tnow), hv = interp(row(4), Tnow), dr = interp(row(5), Tnow), dT = Tnow - T25, crops = X.crops.per_degree;
      var bars = crops.map(function (c) { var ch = c.pct * dT, pm = c.pm == null ? 0 : c.pm * Math.abs(dT), sc = 100 / 30, cx = 150;
        return '<text x="0" y="14">' + c.crop + "</text>" + '<line x1="' + cx + '" x2="' + cx + '" y1="0" y2="20" stroke="#9bb0b6"/>' + rect(ch < 0 ? cx + ch * sc * 3 : cx, 2, Math.abs(ch) * sc * 3, 14, ch < 0 ? "#f0795e" : "#4cc4b0") + '<text x="' + (cx + 60) + '" y="14">' + (ch > 0 ? "+" : ch < 0 ? "−" : "") + Math.abs(ch).toFixed(1) + "%" + (pm >= 0.05 ? " (± " + pm.toFixed(1) + ")" : "") + "</text>"; });
      var svg = '<svg viewBox="0 0 330 ' + crops.length * 26 + '">' + bars.map(function (b, i) { return '<g transform="translate(0,' + i * 26 + ')">' + b + "</g>"; }).join("") + "</svg>";
      body("water").innerHTML = '<div class="tiles">' + tile("Downpour that came once a decade now comes", dp.v.toFixed(1) + " times a decade", "And is heavier by " + hv.v.toFixed(0) + "%" + edgeNote(dp.edge, "1°C", "4°C"), "Modeled") +
        tile("Farm drought that came once a decade (drying regions) now comes", dr.v.toFixed(1) + " times a decade", "At " + deg(Tnow) + " in " + year, "Modeled") + "</div>" +
        '<h3 style="font-size:1rem">Crop yields, change since 2025</h3>' + svg + '<p class="note">Change in world yield for the warming between 2025 (' + deg(T25) + ") and " + year + " (" + deg(Tnow) + "): " + (dT >= 0 ? "+" : "−") + Math.abs(dT).toFixed(2) + "°C, times the published loss per degree. Straight-line, with no adaptation and no CO2 fertilization, and it assumes yields recover as temperatures fall. Bars show the middle value; the whiskers in the numbers are the study's range (soybean's includes zero).</p>" + about(["crops"], 'Rain and drought: IPCC AR6 WGI <a href="' + spm.url + '">Figure SPM.6</a>, modeled, hand-transcribed and awaiting a person\'s check.');
    })();

    // ---- oceans ----
    (function () {
      var cp = X.coral.points, a = interp(cp.map(function (p) { return [p.warming, p.loss_pct[0]]; }), Tmax), b = interp(cp.map(function (p) { return [p.warming, p.loss_pct[1]]; }), Tmax), co2 = M.co2ppm(choice)[t.years.indexOf(year)];
      var avg = (a.v + b.v) / 2, s = '<svg class="sm" viewBox="0 0 300 200" role="img" aria-label="A reef drawn as a grid of coral, paler where it is lost">' + rect(0, 0, 300, 200, "#0f3b50");
      for (var i = 0; i < 100; i++) { var lost = i < Math.round(avg), cx = (i % 10) * 28 + 14 + ((Math.floor(i / 10) % 2) * 6), cy = Math.floor(i / 10) * 19 + 12;
        s += '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="' + (lost ? "#d8d5c6" : ["#e0745c", "#e8a14c", "#c45a8a", "#7fc4a4"][i % 4]) + '" opacity="' + (lost ? ".55" : ".95") + '"/>'; }
      body("ocean").innerHTML = s + "</svg>" + '<div class="legend"><span><i style="background:#d8d5c6"></i>Bleached or lost</span><span><i style="background:#e0745c"></i>Living coral</span></div><div class="tiles">' +
        tile("Coral reefs lost at the highest warming so far (" + deg(Tmax) + ")", Math.round(a.v) + " to " + Math.round(Math.min(b.v, 100)) + "%", "The report gives 70 to 90% at 1.5°C and more than 99% at 2°C." + edgeNote(a.edge, "1.5°C", "2°C"), "Modeled") +
        tile("CO2 in the air in " + year, Math.round(co2) + " ppm", "The ocean absorbs part of it and turns more acid. The IPCC calls deep-ocean acidification irreversible for centuries to millennia", "Modeled") + "</div>" +
        '<p class="note">The central reef threshold (1.2°C) is judged already passed. The loss shown is the last stretch of that, drawn as a stylized reef.</p>' + about(["coral"]);
    })();

    // ---- ice ----
    (function () {
      var ar = interp(X.arctic.points.map(function (p) { return [p.warming, 100 / p.one_in_years]; }), Tmax), gl = X.glaciers.points, g = interp(gl.map(function (p) { return [p.warming, p.glaciers_gone_pct]; }), c2100), gm = interp(gl.map(function (p) { return [p.warming, p.sea_level_mm]; }), c2100);
      var gs = '<svg class="sm" viewBox="0 0 300 70" role="img" aria-label="Twenty glaciers, some gone">'; for (var i = 0; i < 20; i++) { var gone = i < Math.round(g.v / 5), x = i * 15 + 2; gs += '<path d="M' + x + " 60 L" + (x + 6) + " " + (gone ? 52 : 20 + (i % 4) * 4) + " L" + (x + 12) + ' 60Z" fill="' + (gone ? "#3b4a44" : "#cfe6f2") + '"/>'; }
      body("ice").innerHTML = '<p class="sub">Arctic summers with no sea ice, out of every 100 years:</p>' + cells(100, 20, ar.v, "#7fb8e0", "#2b414b", 10, 2) + '<p class="sub">Glaciers (each icon is 5%) still standing by 2100, at 2080 to 2100 warming of ' + deg(c2100) + ":</p>" + gs + "</svg>" +
        '<div class="tiles">' + tile("Ice-free Arctic summers", Math.round(ar.v) + " in 100 years", "At the highest warming so far (" + deg(Tmax) + "). One in 100 at 1.5°C, one in 10 at 2°C" + edgeNote(ar.edge, "1.5°C", "2°C"), "Modeled") +
        tile("Glaciers gone by 2100", Math.round(g.v) + "%", "About " + Math.round(gm.v) + " mm of sea level" + edgeNote(g.edge, "1.5°C", "4°C"), "Modeled") + "</div>" +
        '<p class="note">The IPCC also says the Arctic is likely to be practically ice-free in September at least once before 2050 under every scenario it examined.</p>' + about(["arctic", "glaciers"]);
    })();

    // ---- living things ----
    (function () {
      var sp = interp(X.species.points.map(function (p) { return [p.warming, p.pct]; }), Tmax), s = '<svg class="sm" viewBox="0 0 300 200" role="img" aria-label="One hundred species, some at risk">', n = Math.round(sp.v);
      for (var i = 0; i < 100; i++) s += '<circle cx="' + ((i % 20) * 15 + 8) + '" cy="' + (Math.floor(i / 20) * 38 + 20) + '" r="6" fill="' + (i < n ? "#f2c14e" : "#4f8f6f") + '"/>';
      var L = D.howfast.life, lit = X.tipping.elements.filter(function (e) { return e.links.indexOf("life") >= 0 && Tmax >= e.low; });
      body("life").innerHTML = s + "</svg>" + '<div class="tiles">' + tile("Species at risk of extinction", sp.v.toFixed(1) + "%", "At the highest warming so far (" + deg(Tmax) + ")." + edgeNote(sp.edge, "1.3°C", "5.4°C") + " Of 100 species, the gold ones.", "Modeled") +
        tile("Climate zones move", L.climate_velocity_km_per_decade + " km a decade", "On average over land this century. Land species have been seen moving " + L.land_species_km_per_decade + " km a decade", "Modeled") +
        tile("Forest systems inside their tipping range", lit.length + " of 2", lit.length ? lit.map(function (e) { return e.name; }).join(", ") : "Amazon and boreal forest not reached", "Modeled", lit.length ? "warn" : "") + "</div>" +
        '<p class="note">At-risk share is from a review of 485 studies; whether a species is actually lost depends on how fast it can move or adapt, and speed is the subject of the planner\'s "how fast" section. Species found in one place only are at higher risk.</p>' + about(["species"]);
    })();

    $("foot").textContent = "Temperatures are modeled with FaIR 2.2.5 (calibration 1.5.0), this project's runs, December 2026. Effects are straight-line readings between published figures (linked under each screen), at the warming named on each screen. Illustrations are stylized. Metric tons throughout. Prototype figures, not yet checked by a second person.";
    try { history.replaceState(null, "", "#w-" + choice.join("") + "-" + year); } catch (err) { /* address not writable */ }
  }
  function baseChoice() { return M.defaults(); }
  (function () { var m = /^#w-(\d+)-(\d{4})$/.exec(location.hash || ""); if (m && m[1].length === D.levers.length) { var c = m[1].split("").map(Number); if (c.every(function (v, i) { return v < D.levers[i].options.length; })) { choice = c; year = Math.max(2025, Math.min(2200, +m[2])); syncSliders(); $("year").value = year; } } })();
  render();
})();
