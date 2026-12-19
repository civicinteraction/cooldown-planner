// Page behaviour. All numbers come from model.js, which reads data.js.
(function () {
  var D = window.MODEL_DATA, M = new window.ClimateModel(D), S = D.sources;
  var $ = function (id) { return document.getElementById(id); };
  var choice = M.defaults();
  var baseChoice = choice.slice();
  var target = { temp: 1.5, year: 2100 };

  // ---------- formatting ----------
  var f1 = function (v) { return v.toFixed(1); };
  var deg = function (v) { return f1(v) + "°C"; };
  function big(v) {
    var a = Math.abs(v);
    if (a >= 1e13) return Math.round(v / 1e12).toLocaleString("en-US") + " trillion";
    if (a >= 1e12) return (v / 1e12).toFixed(1) + " trillion";
    if (a >= 1e9) return (v / 1e9).toFixed(a >= 1e10 ? 0 : 1) + " billion";
    if (a >= 1e6) return (v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + " million";
    return Math.round(v).toLocaleString("en-US");
  }
  function tile(k, v, r, kind, cls) {
    return '<div class="tile ' + (cls || "") + '"><span class="k">' + k + '</span><span class="v">' + v + '</span><span class="r">' + (r || "") + '</span><span class="tag">' + kind + "</span></div>";
  }

  // ---------- levers ----------
  var box = $("levers");
  D.levers.forEach(function (l, i) {
    var d = document.createElement("div"); d.className = "lever";
    d.innerHTML = '<label for="lv-' + l.id + '"><span>' + l.name + '</span><output id="out-' + l.id + '"></output></label>' +
      '<input type="range" id="lv-' + l.id + '" min="0" max="' + (l.options.length - 1) + '" step="1" value="' + choice[i] + '">' +
      (l.default ? '<div class="scale"><span style="left:' + (l.default / (l.options.length - 1) * 100) + '%">▲ current policies</span></div>' : "") + "<p>" + l.what + "</p>";
    box.appendChild(d);
    var inp = d.querySelector("input");
    inp.addEventListener("input", function () { choice[i] = +inp.value; render(); });
  });
  $("reset").addEventListener("click", function () {
    choice = baseChoice.slice();
    D.levers.forEach(function (l, i) { $("lv-" + l.id).value = choice[i]; });
    render();
  });
  var tt = $("target-temp"), ty = $("target-year");
  [1.0, 1.2, 1.5, 1.7, 2.0, 2.5, 3.0].forEach(function (v) { tt.add(new Option(deg(v), v)); });
  D.grid.years.filter(function (y) { return y >= 2050 && y % 10 === 0; }).forEach(function (y) { ty.add(new Option(y, y)); });
  tt.value = target.temp; ty.value = target.year;
  tt.addEventListener("change", function () { target.temp = +tt.value; render(); });
  ty.addEventListener("change", function () { target.year = +ty.value; render(); });

  // ---------- charts ----------
  function chart(opts) {
    var W = 760, H = opts.h, m = { l: 44, r: 14, t: 12, b: 28 };
    var x = function (y) { return m.l + (y - 2000) / 200 * (W - m.l - m.r); };
    var yv = function (v) { return m.t + (opts.max - v) / (opts.max - opts.min) * (H - m.t - m.b); };
    var path = function (ys, vs) { return vs.map(function (v, i) { return (i ? "L" : "M") + x(ys[i]).toFixed(1) + " " + yv(v).toFixed(1); }).join(""); };
    var band = function (ys, lo, hi) { return path(ys, hi) + lo.map(function (v, i) { var j = lo.length - 1 - i; return "L" + x(ys[j]).toFixed(1) + " " + yv(lo[j]).toFixed(1); }).join("") + "Z"; };
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + opts.label + '">';
    for (var v = opts.min; v <= opts.max + 1e-9; v += opts.step) {
      s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + yv(v) + '" y2="' + yv(v) + '" stroke="var(--line)" stroke-width="' + (Math.abs(v) < 1e-9 ? 1.6 : 1) + '"/>';
      s += '<text x="' + (m.l - 6) + '" y="' + (yv(v) + 4) + '" text-anchor="end">' + opts.fmt(v) + "</text>";
    }
    for (var yr = 2000; yr <= 2200; yr += 25) s += '<text x="' + x(yr) + '" y="' + (H - 8) + '" text-anchor="middle">' + yr + "</text>";
    s += '<line x1="' + x(2026) + '" x2="' + x(2026) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="var(--muted)" stroke-dasharray="2 4"/><text x="' + (x(2026) + 5) + '" y="' + (m.t + 11) + '">today</text>';
    s += opts.draw(x, yv, path, band) + "</svg>";
    return s;
  }

  function render() {
    D.levers.forEach(function (l, i) { $("out-" + l.id).textContent = l.options[choice[i]].label; });
    try { history.replaceState(null, "", "#p2-" + choice.join("") + "-" + Math.round(target.temp * 10) + "-" + target.year); } catch (err) { /* address not writable here */ }
    var t = M.temperature(choice), tb = M.temperature(baseChoice), sm = M.summary(choice), sb = M.summary(baseChoice);
    var same = choice.join() === baseChoice.join();

    $("chart-temp").innerHTML = chart({ h: 400, min: 0, max: 8, step: 1, fmt: function (v) { return v + "°C"; },
      label: "Modeled global temperature above 1850 to 1900, for your plan and for current policies",
      draw: function (x, y, path, band) {
        var cap = function (a) { return a.map(function (v) { return Math.min(v, 8); }); };
        return '<path d="' + band(t.years, cap(t.p5), cap(t.p95)) + '" fill="var(--heat-softer)"/>' +
          '<path d="' + band(t.years, cap(t.p17), cap(t.p83)) + '" fill="var(--heat-soft)"/>' +
          '<path d="' + path(tb.years, tb.p50) + '" fill="none" stroke="var(--base)" stroke-width="2" stroke-dasharray="6 4"/>' +
          '<path d="' + path(t.years, t.p50) + '" fill="none" stroke="var(--heat)" stroke-width="2.6"/>' +
          '<g stroke="var(--accent)" stroke-width="2"><line x1="' + (x(target.year) - 9) + '" x2="' + (x(target.year) + 9) + '" y1="' + y(target.temp) + '" y2="' + y(target.temp) + '"/><line x1="' + x(target.year) + '" x2="' + x(target.year) + '" y1="' + (y(target.temp) - 9) + '" y2="' + (y(target.temp) + 9) + '"/></g>';
      } });

    var a2100 = sm.at(2100), aT = sm.at(target.year), bT = sb.at(target.year);
    var rng = function (o) { return "5th to 95th percentile: " + f1(o.low) + " to " + f1(o.high); };
    $("tiles-temp").innerHTML =
      tile(sm.peak.atEnd ? "Highest by 2200 (still rising)" : "Peak, around " + sm.peak.year, deg(sm.peak.mid), rng(sm.peak), "Modeled") +
      tile("In 2100", deg(a2100.mid), rng(a2100), "Modeled") +
      tile("In " + target.year + ", your target year", deg(aT.mid), rng(aT) + ". Your target: " + deg(target.temp), "Modeled") +
      tile("Current policies in " + target.year, deg(bT.mid), rng(bT), "Modeled");

    var TS = [2035, 2050, 2100, 2200], sgn = function (v) { return (v > 0.004 ? "+" : v < -0.004 ? "−" : "") + Math.abs(v).toFixed(2) + "°C"; };
    var tsCell = function (o) { return '<td class="n">' + o.mid.toFixed(2) + "°C (" + f1(o.low) + " to " + f1(o.high) + ")</td>"; };
    $("timescales").innerHTML = '<tr><th style="min-width:11em">Middle estimate (5th to 95th percentile)</th>' + TS.map(function (y) { return '<th class="n">' + y + "</th>"; }).join("") + "</tr>" +
      "<tr><td>Current policies</td>" + TS.map(function (y) { return tsCell(sb.at(y)); }).join("") + "</tr>" +
      "<tr><td>Your plan</td>" + TS.map(function (y) { return tsCell(sm.at(y)); }).join("") + "</tr>" +
      "<tr><td>Difference between the middle estimates</td>" + TS.map(function (y) { return '<td class="n">' + sgn(sm.at(y).mid - sb.at(y).mid) + "</td>"; }).join("") + "</tr>";

    var e = M.imbalance(choice), eb = M.imbalance(baseChoice);
    $("chart-eei").innerHTML = chart({ h: 240, min: -1, max: 3, step: 1, fmt: function (v) { return v.toFixed(0); },
      label: "Modeled energy imbalance in watts per square metre",
      draw: function (x, y, path, band) {
        var cl = function (a) { return a.map(function (v) { return Math.max(-1, Math.min(3, v)); }); };
        return '<path d="' + band(e.years, cl(e.p5), cl(e.p95)) + '" fill="var(--heat-softer)"/>' +
          '<path d="' + path(eb.years, cl(eb.p50)) + '" fill="none" stroke="var(--base)" stroke-width="2" stroke-dasharray="6 4"/>' +
          '<path d="' + path(e.years, cl(e.p50)) + '" fill="none" stroke="var(--heat)" stroke-width="2.4"/>';
      } });
    $("tiles-eei").innerHTML =
      tile("Planet stops gaining heat (middle estimate)", sm.imbalanceZeroYear ? "around " + sm.imbalanceZeroYear : "not by 2200", "Current policies: " + (sb.imbalanceZeroYear ? "around " + sb.imbalanceZeroYear : "not by 2200"), "Modeled") +
      tile("Heat gain in 2050", e.p50[e.years.indexOf(2050)].toFixed(2) + " W/m²", "Current policies: " + eb.p50[eb.years.indexOf(2050)].toFixed(2) + " W/m²", "Modeled");

    // ---- the blanket and the sunshade ----
    var hz = M.haze(choice), hb = M.haze(baseChoice), gas = t.p50.map(function (v, i) { return v - hz.p50[i]; });
    var iy = function (y) { return t.years.indexOf(y); }, d2 = function (v) { return Math.abs(v).toFixed(2) + "°C"; };
    $("chart-shade").innerHTML = chart({ h: 320, min: -1, max: 5, step: 1, fmt: function (v) { return v + "°C"; },
      label: "Modeled warming from gases, cooling from haze, and the two together, for your plan",
      draw: function (x, y, path, band) {
        var cl = function (a) { return a.map(function (v) { return Math.max(-1, Math.min(5, v)); }); };
        return '<path d="' + band(hz.years, cl(hz.p5), cl(hz.p95)) + '" fill="var(--accent)" opacity=".14"/>' +
          '<path d="' + path(hb.years, cl(hb.p50)) + '" fill="none" stroke="var(--base)" stroke-width="2" stroke-dasharray="6 4"/>' +
          '<path d="' + path(t.years, cl(gas)) + '" fill="none" stroke="var(--heat)" stroke-width="2.4"/>' +
          '<path d="' + path(hz.years, cl(hz.p50)) + '" fill="none" stroke="var(--accent)" stroke-width="2.4"/>' +
          '<path d="' + path(t.years, cl(t.p50)) + '" fill="none" stroke="var(--ink)" stroke-width="2.6"/>';
      } });
    var lost = function (h, y) { return h.p50[iy(y)] - h.p50[iy(2025)]; };          // positive = cooling lost since 2025
    var hRange = function (h, y) { return "5th to 95th percentile: " + Math.abs(h.p95[iy(y)]).toFixed(1) + " to " + Math.abs(h.p5[iy(y)]).toFixed(1); };
    var mi = M.leverIndex("methane"), cM = choice.slice(); cM[mi] = D.levers[mi].default;
    var dM = M.summary(cM).at(2050).mid - sm.at(2050).mid, hs50 = M.health(choice, 2050);
    var lp = lost(hz, 2050), lb = lost(hb, 2050);
    $("tiles-shade").innerHTML =
      tile("Cooling from the haze today", d2(hz.p50[iy(2025)]), hRange(hz, 2025), "Modeled") +
      tile("Cooling from the haze in 2050, your plan", d2(hz.p50[iy(2050)]), "Current policies: " + d2(hb.p50[iy(2050)]), "Modeled") +
      tile("Cooling " + (lp < 0 ? "added" : "lost") + " between 2025 and 2050 as the haze " + (lp < 0 ? "thickens" : "thins"), d2(lp), "Current policies " + (lb < 0 ? "add " : "lose ") + d2(lb) + " with no extra action", "Modeled") +
      tile("Warming from the gases in 2050, your plan", d2(gas[iy(2050)]), "Current policies: " + d2(tb.p50[iy(2050)] - hb.p50[iy(2050)]), "Modeled") +
      (choice[mi] === D.levers[mi].default ? tile("Your methane setting", "Current policies", "Move the methane lever to see what it offsets by 2050", "Modeled")
        : tile("Warming " + (dM < 0 ? "added" : "avoided") + " in 2050 by your methane setting", d2(dM), "Methane also clears from the air quickly, in about a decade", "Modeled", dM < 0 ? "" : "gain")) +
      tile("Years of life " + (hs50.lifeYears.mid < -0.5 ? "lost" : "gained") + " from the same change in the air, 2026 to 2050", big(Math.abs(hs50.lifeYears.mid)), same ? "Your plan matches current policies" : "Range: " + big(Math.min(Math.abs(hs50.lifeYears.low), Math.abs(hs50.lifeYears.high))) + " to " + big(Math.max(Math.abs(hs50.lifeYears.low), Math.abs(hs50.lifeYears.high))), "Modeled", hs50.lifeYears.mid < -0.5 || same ? "" : "gain");
    var roll = choice.map(function () { return 0; }), hr = M.haze(roll), tr = M.temperature(roll), PF = S.haze_fossil_instant_warming, PM = S.haze_all_with_methane_ozone, PA = S.haze_all_instant_warming;
    var thin = 0; for (var q = iy(2025); q < hz.years.length; q++) if (Math.abs(hz.p50[q]) <= Math.abs(hz.p50[iy(2025)]) / 2) { thin = hz.years[q]; break; }
    $("shade-points").innerHTML =
      "<li><strong>It is warming already owed.</strong> The gases line is what the blanket has already done. In 2025 it stands at " + d2(gas[iy(2025)]) + ", and the haze hides " + d2(hz.p50[iy(2025)]) + " of it, leaving the " + d2(t.p50[iy(2025)]) + " the model shows for today. Clearing the haze uncovers that part. It does not create it.</li>" +
      "<li><strong>The sunshade is the same pollution that shortens lives.</strong> The cooling lost and the years of life gained in the tiles above come from the same act and are shown side by side.</li>" +
      "<li><strong>More burning thickens both, at different speeds.</strong> With every lever rolled back, the haze cools by " + d2(hr.p50[iy(2100)]) + " in 2100 against " + d2(hb.p50[iy(2100)]) + " under current policies, while the gases warm by " + d2(tr.p50[iy(2100)] - hr.p50[iy(2100)]) + " against " + d2(tb.p50[iy(2100)] - hb.p50[iy(2100)]) + ". Under current policies the haze thins anyway: sulfur emissions fall " + Math.round(-D.haze.baseline_sulfur_change["2050"] * 100) + "% by 2050 in that pathway.</li>" +
      "<li><strong>There is a counterweight, and time.</strong> Methane also clears quickly, and the methane tile shows what your setting offsets. One study modeled all fossil-fuel haze vanishing at once and found " + PF.value + "°C of added warming; with all human-made haze gone it found " + PA.value + "°C, or " + PM.value + "°C when methane and ozone were cut at the same time (" + PF.who + ", modeled). In your plan the haze " + (thin ? "takes until about " + thin + " to thin by half" : "does not thin by half before 2200") + ".</li>";

    var h50 = M.health(choice, 2050), h100 = M.health(choice, 2100), rm = M.removal(choice, 2100);
    var g = "", worse = h100.lifeYears.mid < 0, gc = worse ? "" : "gain", ab = Math.abs;
    var rgn = function (o) { return same ? "" : "Range: " + big(Math.min(ab(o.low), ab(o.high))) + " to " + big(Math.max(ab(o.low), ab(o.high))); };
    var c50 = h50.shareCutAtEnd;
    g += tile((c50 < 0 ? "More" : "Less") + " fossil-fuel air pollution in 2050 than under current policies", Math.round(ab(c50) * 100) + "%", "Follows fossil fuel burning", "Modeled", c50 < 0 ? "" : "gain");
    g += tile("Years of life " + (h50.lifeYears.mid < 0 ? "lost" : "gained") + ", 2026 to 2050", big(ab(h50.lifeYears.mid)), rgn(h50.lifeYears), "Modeled", h50.lifeYears.mid < 0 ? "" : "gain");
    g += tile("Years of life " + (worse ? "lost" : "gained") + ", 2026 to 2100", big(ab(h100.lifeYears.mid)), rgn(h100.lifeYears), "Modeled", gc);
    g += tile((h50.lifeExpectancy.mid < 0 ? "Taken from" : "Added to") + " average life expectancy by 2050", ab(h50.lifeExpectancy.mid).toFixed(1) + " years", same ? "" : "Range: " + Math.min(ab(h50.lifeExpectancy.low), ab(h50.lifeExpectancy.high)).toFixed(1) + " to " + Math.max(ab(h50.lifeExpectancy.low), ab(h50.lifeExpectancy.high)).toFixed(1), "Modeled", h50.lifeExpectancy.mid < 0 ? "" : "gain");
    g += rm.landExtraGt < 0 ? tile("CO2 added by forest loss by 2100, beyond current policies", Math.round(-rm.landExtraGt) + " Gt", "Gt = billion tonnes", "Modeled")
                            : tile("CO2 taken up by forests and land by 2100, beyond current policies", Math.round(rm.landExtraGt) + " Gt", "Gt = billion tonnes", "Modeled", "gain");
    $("tiles-gain").innerHTML = g;

    // ---- taking carbon back out ----
    var cb = M.carbon(choice, 2100), del = D.removal.delivered, li = M.leverIndex("removal");
    var maxGt = cb.todayEmissionsGt, pct = function (v) { return (v / maxGt * 100).toFixed(4) + "%"; };
    var bar = function (lab, gt, txt, col) { return '<span class="lab">' + lab + '</span><div><div class="track"><div class="fill" style="width:' + pct(gt) + ";background:" + col + '"></div></div><span class="lab">' + txt + "</span></div>"; };
    $("scale-bars").innerHTML = '<div class="bars">' +
      bar("CO2 emitted in a year", cb.todayEmissionsGt, f1(cb.todayEmissionsGt) + " Gt (billion tonnes), 2025", "var(--heat)") +
      bar("Removed by forests and land", del.all_gt_per_year, del.all_gt_per_year + " Gt a year", "var(--gain)") +
      bar("Removed by engineered methods", del.novel_gt_per_year, (del.novel_gt_per_year * 1000) + " million tonnes a year. At this scale the bar is thinner than one pixel.", "var(--gain)") +
      (rm.cap ? bar("Your setting's ceiling", rm.cap, rm.cap + " Gt a year", "var(--accent)") : "") + "</div>";
    $("tiles-today").innerHTML =
      tile("Engineered removal delivered today equals", Math.round(cb.todayMinutes) + " minutes", "of one year's CO2 emissions", "Counted") +
      (rm.cap ? tile("Your setting's ceiling is", Math.round(rm.timesToday).toLocaleString("en-US") + " times", "today's delivered engineered removal", "Modeled") +
                tile("Your setting reaches 1 Gt a year", rm.reachesOneGt ? "around " + rm.reachesOneGt : "not by 2200", "Growing " + Math.round(rm.caseInfo.growth * 100) + "% every year from today", "Modeled")
              : tile("Your setting", "No engineered removal", "Move the last lever to add it", "Modeled"));
    var f2 = function (v) { return v.toFixed(2); };
    var cell = function (o) { return '<td class="n">' + f2(o.mid) + "°C (" + f1(o.low) + " to " + f1(o.high) + ")</td>"; };
    var pkTxt = function (p) { return '<td class="n">' + f2(p.mid) + "°C" + (p.atEnd ? ", still rising" : " around " + p.year) + " (" + f1(p.low) + " to " + f1(p.high) + ")</td>"; };
    $("removal-compare").innerHTML = '<tr><th style="min-width:13em">Engineered removal</th><th class="n">Peak</th><th class="n">2100</th><th class="n">2150</th><th class="n">2200</th></tr>' +
      D.levers[li].options.map(function (o, i) { var c = choice.slice(); c[li] = i; var x = M.summary(c);
        return "<tr><td>" + o.label + (i === choice[li] ? " <strong>(your setting)</strong>" : "") + "</td>" + pkTxt(x.peak) + cell(x.at(2100)) + cell(x.at(2150)) + cell(x.at(2200)) + "</tr>"; }).join("");
    $("tiles-carbon").innerHTML =
      tile("CO2 put into the air under your plan", Math.round(cb.emittedGt).toLocaleString("en-US") + " Gt", "Current policies: " + Math.round(cb.baseGt).toLocaleString("en-US") + " Gt", "Modeled") +
      (cb.keptOutGt < 0 ? tile("Added to the air beyond current policies", Math.round(-cb.keptOutGt).toLocaleString("en-US") + " Gt", "From the levers set to rolled back", "Modeled")
                        : tile("Kept out of the air by cutting emissions", Math.round(cb.keptOutGt).toLocaleString("en-US") + " Gt", "Compared with current policies", "Modeled", "gain")) +
      tile("Taken back out by engineered removal", Math.round(cb.removedGt).toLocaleString("en-US") + " Gt", rm.cap ? "Equal to " + (cb.removedShare === null ? "more than all" : Math.round(cb.removedShare * 100) + "%") + " of what your plan emits. Cost: $" + big(rm.billTotal.low) + " to $" + big(rm.billTotal.high) : "No engineered removal chosen", "Modeled");
    var cc = D.removal.cases.central;
    $("instead-note").textContent = same ? "Every tonne emitted stays in the model's accounts until something takes it out. Under current policies " + Math.round(cb.baseGt).toLocaleString("en-US") + " Gt are emitted by 2100. Removing that much at the central case's ceiling of " + cc.cap + " Gt a year would take " + Math.round(cb.baseGt / cc.cap) + " years (modeled, our arithmetic)."
      : cb.keptOutGt < 0 ? "Your plan puts " + Math.round(-cb.keptOutGt).toLocaleString("en-US") + " Gt more CO2 into the air by 2100 than current policies. Removing that much would take " + Math.round(-cb.insteadYears) + " years at the central case's ceiling of " + cc.cap + " Gt a year, and cost $" + big(-cb.insteadCost.low) + " to $" + big(-cb.insteadCost.high) + " at $" + cc.usd_per_tonne[0] + " to $" + cc.usd_per_tonne[1] + " a tonne (modeled, our arithmetic)."
      : "A tonne that is never emitted never has to be removed. Removing the " + Math.round(cb.keptOutGt).toLocaleString("en-US") + " Gt your plan keeps out of the air would instead take " + Math.round(cb.insteadYears) + " years at the central case's ceiling of " + cc.cap + " Gt a year, and cost $" + big(cb.insteadCost.low) + " to $" + big(cb.insteadCost.high) + " at $" + cc.usd_per_tonne[0] + " to $" + cc.usd_per_tonne[1] + " a tonne (modeled, our arithmetic).";

    var pk = sm.peak;
    $("deg-note").textContent = "Your plan's middle estimate " + (pk.atEnd ? "is still rising in 2200, at " : "peaks at ") + deg(pk.mid) + " and is " + deg(a2100.mid) + " in 2100. Current policies reach " + deg(sb.at(2100).mid) + " in 2100. The table shows what the IPCC found at four levels of warming.";

    // sheet
    var rows = "<tr><th>Lever</th><th>My choice</th><th>Your choice</th></tr>";
    D.levers.forEach(function (l, i) { rows += "<tr><td>" + l.name + "</td><td>" + l.options[choice[i]].label + '</td><td><div class="blank"></div></td></tr>'; });
    rows += "<tr><td>Target</td><td>" + deg(target.temp) + " by " + target.year + '</td><td><div class="blank"></div></td></tr>';
    rows += "<tr><td>Modeled peak (middle estimate, with 5th to 95th percentile)</td><td>" + deg(pk.mid) + (pk.atEnd ? ", still rising in 2200" : " around " + pk.year) + " (" + f1(pk.low) + " to " + f1(pk.high) + ')</td><td><div class="blank"></div></td></tr>';
    rows += "<tr><td>Modeled temperature in " + target.year + "</td><td>" + deg(aT.mid) + " (" + f1(aT.low) + " to " + f1(aT.high) + ')</td><td><div class="blank"></div></td></tr>';
    rows += "<tr><td>Modeled years of life gained by 2050 from cleaner air</td><td>" + big(h50.lifeYears.mid) + (same ? "" : " (" + big(h50.lifeYears.low) + " to " + big(h50.lifeYears.high) + ")") + '</td><td><div class="blank"></div></td></tr>';
    $("sheet").innerHTML = rows;
    sheetText = D.levers.map(function (l, i) { return l.name + ": " + l.options[choice[i]].label + "   |   yours: ________"; }).join("\n") +
      "\nTarget: " + deg(target.temp) + " by " + target.year + "   |   yours: ________" +
      "\nModeled peak: " + deg(pk.mid) + (pk.atEnd ? ", still rising in 2200" : " around " + pk.year) + " (5th to 95th percentile " + f1(pk.low) + " to " + f1(pk.high) + ")" +
      "\nModeled temperature in " + target.year + ": " + deg(aT.mid) + " (" + f1(aT.low) + " to " + f1(aT.high) + ")" +
      "\nModeled years of life gained by 2050 from cleaner air: " + big(h50.lifeYears.mid) +
      "\n\nQuestions to talk over:\n" + Array.prototype.map.call(document.querySelectorAll(".sheet ol li"), function (li, i) { return (i + 1) + ". " + li.textContent; }).join("\n") +
      "\n\n" + $("sheet-foot").textContent;
  }
  var sheetText = "";

  // ---------- static, source-driven text ----------
  var SC = D.scenarios;
  $("src-scen").href = SC.url;
  $("scen-note").textContent = "Current policies here is the " + SC.medium.name + " pathway, described by its authors as \"" + SC.medium.described_as.toLowerCase() + "\". Rolled back moves a lever to the " + SC.high.name + " pathway, described as \"" + SC.high.described_as.toLowerCase() + "\".";
  $("members").textContent = D.grid.ensemble_members + " of the " + D.grid.ensemble_total;
  $("src-bmj").href = S.air_pollution_fossil_deaths.url; $("src-cvr").href = S.life_expectancy_gain_no_fossil.url;
  $("src-ipcc").href = S.ipcc_spm6.url; $("src-cdr").href = D.removal.delivered.url; $("src-eth").href = D.removal.dac_cost.url;
  var usd = function (r) { return "$" + r[0].toLocaleString("en-US") + " to $" + r[1].toLocaleString("en-US"); };
  $("dac-today").textContent = usd(D.removal.dac_cost.today_usd_per_tonne); $("dac-2050").textContent = usd(D.removal.dac_cost.projected_2050_usd_per_tonne);
  var ct = '<tr><th>Removal case</th><th class="n">Ceiling, Gt a year (range)</th><th class="n">Growth a year</th><th class="n">Price a tonne</th><th>What has to be true</th></tr>';
  ["dac_fails", "central", "high"].forEach(function (k) { var c = D.removal.cases[k]; ct += "<tr><td>" + c.label + '</td><td class="n">' + c.cap + " (" + c.cap_range[0] + " to " + c.cap_range[1] + ')</td><td class="n">' + Math.round(c.growth * 100) + '%</td><td class="n">' + usd(c.usd_per_tonne) + "</td><td>" + c.needs + "</td></tr>"; });
  $("case-table").innerHTML = ct;
  var dl = "", ccap = D.removal.cases.central.cap;
  Object.keys(D.delay.plans).forEach(function (k) {
    var p = D.delay.plans[k];
    dl += "<h3>" + p.label + '</h3><p class="note">' + D.levers.map(function (l, i) { return l.name + ": " + p.settings[i].charAt(0).toLowerCase() + p.settings[i].slice(1); }).join("; ") + '.</p><div class="scroll"><table><tr><th>Plan starts</th><th class="n">Peak (5th to 95th percentile)</th><th class="n">Peak year</th><th class="n">In 2100</th><th class="n">Extra CO2 emitted by 2100</th><th class="n">Years to remove the extra at ' + ccap + " Gt a year</th></tr>";
    p.rows.forEach(function (r) { dl += "<tr><td>" + r.start + '</td><td class="n">' + r.peak.toFixed(2) + "°C (" + f1(r.peak_low) + " to " + f1(r.peak_high) + ')</td><td class="n">' + r.peak_year + '</td><td class="n">' + r.t2100.toFixed(2) + '°C</td><td class="n">' + (r.delay ? Math.round(r.extra_emitted).toLocaleString("en-US") + " Gt" : "") + '</td><td class="n">' + (r.delay ? Math.round(r.extra_emitted / ccap) : "") + "</td></tr>"; });
    dl += "</table></div>";
  });
  $("delay-tables").innerHTML = dl;
  $("ypd").textContent = (S.air_pollution_all_yll_2015.value / S.air_pollution_all_deaths_2015.value).toFixed(1);
  var ft = S.fast_transition_saving;
  $("energy-note").innerHTML = "This prototype does not yet work out what your energy choices cost or save. For reference, one published study (" + '<a href="' + ft.url + '">' + ft.who + "</a>) modeled a world with a nearly fossil-free energy system by about 2050 and estimated it would cost at least $" + big(ft.value) + " less than continuing today's fossil fuel use. Modeled; their scenario, not yours. It does not settle how costs fall on different countries or households.";
  $("sheet-foot").textContent = "Temperatures are modeled with FaIR 2.2.5 (calibration 1.5.0), global average above 1850 to 1900. Life years are modeled by scaling Lelieveld and colleagues (BMJ 2023). Prototype figures, not yet checked by a second person.";
  var sp = S.ipcc_spm6, tb = "<tr><th>Compared with 1850 to 1900</th>" + sp.levels.map(function (l) { return '<th class="n">at ' + deg(l) + "</th>"; }).join("") + "</tr>";
  sp.rows.forEach(function (r) { tb += "<tr><td>" + r.label + "</td>" + r.values.map(function (v) { return '<td class="n">' + v + (r.unit === "%" ? "%" : r.unit === "°C" ? "°C" : " times") + "</td>"; }).join("") + "</tr>"; });
  $("deg-table").innerHTML = tb;

  var LINKS = [
    ["En-ROADS", "https://en-roads.climateinteractive.org/", "Climate Interactive and MIT Sloan. The best-known lever simulator, with many more levers."],
    ["C-ROADS", "https://www.climateinteractive.org/c-roads/", "Adds up country pledges; used in the World Climate role-play."],
    ["Climate Action Tracker", "https://climateactiontracker.org/", "Where current policies and pledges are heading, country by country."],
    ["FaIR", "https://github.com/OMS-NetZero/FAIR", "The open climate emulator behind this page."],
    ["MAGICC", "https://live.magicc.org/", "The other emulator used by the IPCC; runs in the browser."],
    ["IPCC Interactive Atlas", "https://interactive-atlas.ipcc.ch/", "Regional climate changes at each level of warming."],
    ["IPCC AR6 Scenario Explorer", "https://data.ece.iiasa.ac.at/ar6/", "Thousands of expert pathways, hosted by IIASA."],
    ["Global Carbon Budget", "https://globalcarbonbudget.org/", "Yearly count of CO2 emissions and sinks."],
    ["Indicators of Global Climate Change", "https://www.igcc.earth/", "Yearly update of the IPCC's headline numbers."],
    ["Climate TRACE", "https://climatetrace.org/", "Emissions tracked source by source from satellites and other data."],
    ["Our World in Data", "https://ourworldindata.org/co2-and-greenhouse-gas-emissions", "Charts and downloadable data on emissions and energy."],
    ["Project Drawdown", "https://drawdown.org/", "A catalogue of climate solutions and their potential."],
    ["Energy Policy Simulator", "https://energypolicy.solutions/", "Energy Innovation. Open-source policy model for several large emitters."],
    ["Princeton REPEAT", "https://repeatproject.org/", "Rapid analysis of US energy and climate policy."],
    ["Net-Zero America", "https://netzeroamerica.princeton.edu/", "Princeton. State-level build-out, costs and jobs for US net-zero paths."],
    ["State of Carbon Dioxide Removal", "https://www.stateofcdr.org/", "Independent tracker of how much CO2 is being removed and how."],
    ["State of Global Air", "https://www.stateofglobalair.org/", "Air pollution and health, country by country."],
    ["Lancet Countdown", "https://lancetcountdown.org/", "Yearly report on health and climate change."],
    ["Global Tipping Points", "https://global-tipping-points.org/", "Assessment of climate tipping points, including positive ones."],
    ["Yale Program on Climate Change Communication", "https://climatecommunication.yale.edu/", "Surveys of what people think and feel about climate."],
    ["MEER", "https://www.meer.org/", "Nonprofit working on reflective surfaces for local cooling."],
    ["Volts", "https://www.volts.wtf/", "David Roberts's interviews on clean energy and politics."]
  ];
  $("links").innerHTML = LINKS.map(function (l) { return '<li><a href="' + l[1] + '">' + l[0] + "</a><span>" + l[2] + "</span></li>"; }).join("");

  // ---------- the sunshade section: static text and the conversation card ----------
  $("src-haze").href = S.haze_fossil_instant_warming.url;
  $("shade-check").textContent = "Tested with every other lever at its fastest and rolled back: the haze line moved by at most " + D.haze.other_levers_check.largest_difference_degC.toFixed(2) + "°C.";
  $("shade-reflect").textContent = "Proposals to reflect sunlight on purpose would replace, deliberately, a shade that burning has provided by accident. They are not in this model yet.";
  // ---------- conversation cards ----------
  function addCard(title, lines, figs, ask, foot) {
    var w = document.createElement("div"); w.className = "cardwrap";
    w.innerHTML = '<div class="halfsheet"><h3>' + title + "</h3>" + lines.map(function (l) { return "<p>" + l + "</p>"; }).join("") +
      '<div class="figs">' + figs.map(function (f) { return "<div><b>" + f[0] + "</b><span>" + f[1] + "</span></div>"; }).join("") + "</div>" +
      '<p class="ask">' + ask + '</p><p class="foot">' + foot + "</p></div>" +
      '<div class="row no-print"><button type="button">Print this card</button><button type="button">Copy as text</button><span role="status" style="font-size:.85rem;color:var(--gain)"></span></div>';
    var text = title.toUpperCase() + "\n\n" + lines.join("\n") + "\n\n" + figs.map(function (f) { return f[0] + " " + f[1]; }).join("\n") + "\n\n" + ask + "\n\n" + foot;
    var b = w.querySelectorAll("button"), st = w.querySelector("[role=status]");
    b[0].addEventListener("click", function () {
      document.body.classList.add("print-card"); w.classList.add("printing");
      try { window.print(); } catch (err) { /* fall through */ }
      setTimeout(function () { document.body.classList.remove("print-card"); w.classList.remove("printing"); }, 500);
      st.textContent = "If no print window opened, use your browser's own Print command, or copy the card as text.";
    });
    b[1].addEventListener("click", function () {
      navigator.clipboard.writeText(text).then(function () { st.textContent = "Copied."; }, function () { st.textContent = "Copying was blocked. Select the card and copy it by hand."; });
    });
    $("cards").appendChild(w);
  }
  var UNCHECKED = " Not yet checked by a second person.";
  (function () {
    var ex = D.levers.map(function (l) { return l.options.length - 1; }), h = M.haze(ex), i25 = h.years.indexOf(2025), i50 = h.years.indexOf(2050);
    var now = Math.abs(h.p50[i25]), lostC = h.p50[i50] - h.p50[i25], hl = M.health(ex, 2050);
    addCard("The blanket and the sunshade",
      ["Burning fossil fuels puts up a blanket and a sunshade at the same time.",
       "The blanket is CO2. It traps heat and stays for centuries. The sunshade is the haze of pollution particles. It reflects some sunlight and washes out of the air in days to weeks.",
       "Stop burning and the sunshade clears almost at once, while the blanket stays. The warming this uncovers was already caused by the blanket. The haze was hiding it."],
      [[now.toFixed(1) + "°C", "of cooling comes from the haze today (" + Math.abs(h.p95[i25]).toFixed(1) + " to " + Math.abs(h.p5[i25]).toFixed(1) + "). Modeled."],
       [lostC.toFixed(1) + "°C", "of that cooling is lost by 2050 in a plan that cuts fossil fuels as fast as this model allows. Modeled."],
       [big(hl.lifeYears.mid), "years of life gained by 2050 from the cleaner air in the same plan (" + big(hl.lifeYears.low) + " to " + big(hl.lifeYears.high) + "). Modeled."]],
      "The same act clears the air and uncovers hidden warming. What would you want to know before deciding how fast to do it?",
      "Figures: this project's runs of the FaIR 2.2.5 climate model (calibration 1.5.0), December 2026, middle estimates with 5th to 95th percentiles; example plan with every lever at its fastest setting. Life years scaled from Lelieveld and colleagues (BMJ 2023), with that study's range. Leaves open: how strongly particles cool is the least certain part of the climate picture, and where the health gains fall." + UNCHECKED);
  })();

  // ---------- how fast, compared with what ----------
  (function () {
    var F = D.howfast, P = D.howfast_sources, R = F.rates, L = F.long;
    function xy(o) {       // a small line chart with its own x range
      var W = o.w || 560, H = o.h || 260, m = { l: 44, r: 12, t: 10, b: 28 };
      var x = function (v) { return m.l + (v - o.x0) / (o.x1 - o.x0) * (W - m.l - m.r); }, y = function (v) { return m.t + (o.max - v) / (o.max - o.min) * (H - m.t - m.b); };
      var path = function (xs, vs) { return vs.map(function (v, i) { return (i ? "L" : "M") + x(xs[i]).toFixed(1) + " " + y(v).toFixed(1); }).join(""); };
      var band = function (xs, lo, hi) { return path(xs, hi) + lo.map(function (v, i) { var j = lo.length - 1 - i; return "L" + x(xs[j]).toFixed(1) + " " + y(lo[j]).toFixed(1); }).join("") + "Z"; };
      var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + o.label + '">';
      for (var v = o.min; v <= o.max + 1e-9; v += o.step) s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="var(--line)" stroke-width="' + (Math.abs(v) < 1e-9 ? 1.6 : 1) + '"/><text x="' + (m.l - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + o.fmt(v) + "</text>";
      o.ticks.forEach(function (t) { s += '<text x="' + x(t[0]) + '" y="' + (H - 8) + '" text-anchor="middle">' + t[1] + "</text>"; });
      return s + o.draw(path, band) + "</svg>";
    }
    var degf = function (v) { return (Math.round(v * 10) / 10) + "°C"; }, ho = L.holocene, tk = L.two_thousand, ms = L.measured;
    var meas = function (path) { return '<path d="' + path(ms.years, ms.values) + '" fill="none" stroke="var(--heat)" stroke-width="2.2"/>'; };
    $("chart-12k").innerHTML = xy({ x0: -10050, x1: 2030, min: -1, max: 2, step: 0.5, fmt: degf, label: "Global temperature over the last 12,000 years, against 1850 to 1900",
      ticks: [[-10000, "10,000 BCE"], [-6000, "6000 BCE"], [-2000, "2000 BCE"], [2000, "2000 CE"]],
      draw: function (path, band) { return '<path d="' + band(ho.years, ho.p5, ho.p95) + '" fill="var(--base)" opacity=".22"/><path d="' + path(ho.years, ho.p50) + '" fill="none" stroke="var(--base)" stroke-width="2"/>' + meas(path); } });
    $("chart-2k").innerHTML = xy({ x0: 0, x1: 2030, min: -1, max: 2, step: 0.5, fmt: degf, label: "Global temperature over the last 2,000 years, against 1850 to 1900",
      ticks: [[1, "1 CE"], [500, "500"], [1000, "1000"], [1500, "1500"], [2000, "2000"]],
      draw: function (path) { return '<path d="' + path(tk.years, tk.values) + '" fill="none" stroke="var(--base)" stroke-width="1.2"/>' + meas(path); } });

    var f50 = R.fastest_50_years_before_1850, m50 = R.measured_last_50_years, dis = P.rate_since_2015_disputed;
    var rows = [
      ["End of the last ice age, average over about " + P.deglaciation.duration_years.toLocaleString("en-US") + " years", R.deglaciation_average, "Modeled", "var(--base)"],
      ["End of the last ice age, fastest stretch", R.deglaciation_peak, "Modeled", "var(--base)"],
      ["Fastest 50 years between year 1 and 1850 (" + f50.from + " to " + f50.to + ")", f50.rate, "Modeled", "var(--base)"],
      ["Measured, " + m50.from + " to " + m50.to, m50.rate, "Counted", "var(--heat)"],
      ["Human-caused warming now", R.human_caused, "Modeled", "var(--heat)"],
      ["Since 2015, in one study that other scientists dispute", R.since_2015_disputed, "Modeled", "var(--heat-soft)"]
    ], mx = 0.4;
    $("rate-bars").innerHTML = '<div class="bars">' + rows.map(function (r) { return '<span class="lab">' + r[0] + '</span><div><div class="track"><div class="fill" style="width:' + (r[1] / mx * 100).toFixed(2) + "%;background:" + r[3] + '"></div></div><span class="lab">' + r[1].toFixed(r[1] < 0.1 ? 3 : 2) + "°C a decade. " + r[2] + ".</span></div>"; }).join("") + "</div>";
    $("tiles-rate").innerHTML =
      tile("Human-caused warming now, against the fastest stretch at the end of the last ice age", Math.round(R.times_deglaciation_peak) + " times faster", "Against that thaw's average: " + Math.round(R.times_deglaciation_average) + " times. Our arithmetic from IPCC and Indicators figures. Thousand-year records can hide short fast bursts", "Modeled") +
      tile("Measured warming over the last 50 years, against the fastest 50 years in the 1,850 before", Math.round(R.times_fastest_50_before_1850) + " times faster", "Our arithmetic from the two records", "Modeled") +
      tile("Average of the last ten years, measured", F.warmth.last_10_years_measured.toFixed(2) + "°C", "Warmest century in the 12,000-year record, middle estimate: " + F.warmth.holocene_warmest_century_median.toFixed(1) + "°C, around " + Math.abs(F.warmth.holocene_warmest_year).toLocaleString("en-US") + " BCE", "Counted");

    var PR = F.projections, show = ["Broecker 1975", "Hansen 1981 scen 1", "Hansen 1988 scen B", "IPCC FAR", "IPCC SAR", "IPCC TAR", "IPCC AR4"], names = { "Hansen 1981 scen 1": "Hansen 1981", "Hansen 1988 scen B": "Hansen 1988, middle case", "IPCC FAR": "IPCC 1990", "IPCC SAR": "IPCC 1995", "IPCC TAR": "IPCC 2001", "IPCC AR4": "IPCC 2007" }, pm = 0.55;
    $("proj-note").textContent = "For surface temperature, measurements have run inside the range of past projections. Of " + PR.count + " published projections from 1970 to 2007, the measured rate was faster than the projected rate in " + PR.measured_faster_than_projected + " and slower in " + (PR.count - PR.measured_faster_than_projected) + ", over the years each was tested (to 2017 at the latest), and the two ranges overlap in " + PR.ranges_overlap + ". With measurements carried to 2025, the measured rate is faster than the original projection in " + PR.measured_to_2025_faster_than_projected + " of " + PR.count + " (our arithmetic). Seven are drawn here.";
    $("proj-bars").innerHTML = '<div class="bars">' + PR.rows.filter(function (r) { return show.indexOf(r.model) >= 0; }).map(function (r) {
      var pc = function (v) { return (Math.max(0, Math.min(pm, v)) / pm * 100).toFixed(2) + "%"; };
      return '<span class="lab">' + (names[r.model] || r.model) + '</span><div><div class="track" style="background:var(--paper)">' +
        '<div style="position:absolute;top:3px;height:10px;border-radius:2px;background:var(--accent);opacity:.45;left:' + pc(r.projected_low) + ";width:calc(" + pc(r.projected_high) + " - " + pc(r.projected_low) + ' + 2px)"></div>' +
        '<div style="position:absolute;top:0;height:16px;width:3px;background:var(--heat);left:' + pc(r.measured) + '"></div>' +
        '<div style="position:absolute;top:0;height:16px;width:3px;background:var(--ink);left:' + pc(r.measured_to_2025) + '"></div></div>' +
        '<span class="lab">Projected ' + r.projected.toFixed(2) + " (" + r.projected_low.toFixed(2) + " to " + r.projected_high.toFixed(2) + ") °C a decade for " + r.from + " to " + r.to + ". Measured " + r.measured.toFixed(2) + "; measured to 2025, " + r.measured_to_2025.toFixed(2) + ".</span></div>";
    }).join("") + '</div><div class="legend" style="margin-top:8px"><span><i style="background:var(--accent);opacity:.45"></i>Projected range</span><span><i style="background:var(--heat)"></i>Measured over the same years</span><span><i style="background:var(--ink)"></i>Measured from the same start to 2025</span></div>';

    var I = F.imbalance, mt = I.measured_ten_year, md = I.model_ten_year, e1 = P.eei_1976_1995, e2 = P.eei_2006_2025, cm = P.cmip6_eei_match, E = F.everyday;
    $("chart-imb").innerHTML = xy({ w: 760, h: 240, x0: 1980, x1: 2026, min: 0, max: 1.5, step: 0.5, fmt: function (v) { return v.toFixed(1); }, label: "Earth's energy imbalance in watts per square metre, measured and modeled, ten-year averages",
      ticks: [[1985, "1985"], [1995, "1995"], [2005, "2005"], [2015, "2015"], [2025, "2025"]],
      draw: function (path, band) { return '<path d="' + band(md.end_years, md.p5, md.p95) + '" fill="var(--accent)" opacity=".14"/><path d="' + path(md.end_years, md.p50) + '" fill="none" stroke="var(--accent)" stroke-width="2"/><path d="' + path(mt.end_years, mt.values) + '" fill="none" stroke="var(--heat)" stroke-width="2.6"/>'; } });
    $("tiles-imb").innerHTML =
      tile("Heat gain, 1976 to 1995", e1.value.toFixed(2) + " W/m²", "Range: " + e1.low + " to " + e1.high, "Counted") +
      tile("Heat gain, 2006 to 2025", e2.value.toFixed(2) + " W/m²", "Range: " + e2.low + " to " + e2.high + ". " + I.ratio_recent_to_earlier + " times the earlier figure (our arithmetic)", "Counted") +
      tile("Highest single year, 2023", P.eei_2023.value + " W/m²", "From satellite measurements", "Counted") +
      tile("Climate models that match the measured imbalance, 2001 to 2025", cm.value + " of 30", "15 too low, 2 too high (" + cm.who.split(",")[0] + " and colleagues)", "Modeled") +
      tile("This project's model, 2006 to 2025", I.model_2006_2025.p50.toFixed(2) + " W/m²", "5th to 95th percentile: " + I.model_2006_2025.p5.toFixed(2) + " to " + I.model_2006_2025.p95.toFixed(2) + ". " + Math.round(I.model_members_below_measured * 100) + "% of its versions sit below the measured figure. It was tuned to measurements through recent years", "Modeled") +
      tile("The extra heat, against all the energy people use", Math.round(E.times) + " times", E.heat_gain_terawatts + " terawatts gained (" + Math.round(E.low_times) + " to " + Math.round(E.high_times) + " times across the measured range) against " + E.human_energy_use_terawatts + " terawatts used in " + E.energy_year + ". Our arithmetic", "Counted");

    var B = P.buried_sunshine, FM = P.formation;
    $("buried-note").textContent = "Fossil fuels are ancient sunlight, stored by living things and buried. " + FM.text + " Fossil fuels supplied " + Math.round(F.buried.fossil_share_of_energy * 100) + "% of the energy the world used in " + E.energy_year + " (counted, Our World in Data).";
    $("tiles-buried").innerHTML =
      tile("Plant growth it took to make the fossil fuel burned in one year (" + B.year_of_use + ")", "More than " + B.one_year_use_in_years_of_plant_growth + " years", "Of everything that grows on Earth in a year", "Modeled") +
      tile("Plant growth behind all fossil fuel burned from 1751 to the late 1990s", B.since_1751_in_years_of_plant_growth.toLocaleString("en-US") + " years", "Burned in about 250 years", "Modeled") +
      tile("Ancient plant matter behind one gallon of gasoline", B.tons_of_plants_per_gallon_gasoline + " tons", "Most buried plant matter never becomes fuel", "Modeled") +
      tile("When coal began to form", FM.coal_began_mya[0] + " to " + FM.coal_began_mya[1] + " million years ago", "Much of the world's oil: " + FM.oil_mostly_mya[1] + " to " + FM.oil_mostly_mya[0] + " million years ago, mainly from sea plankton", "Counted");

    var LF = F.life, cv = P.climate_velocity, ne = P.niche_evolution, pe = P.petm, rl = P.range_shift_land, ro = P.range_shift_ocean;
    var lr = function (a, b, c, k) { return "<tr><td>" + a + '</td><td class="n">' + b + "</td><td>" + c + '</td><td><span class="tag">' + k + "</span></td></tr>"; };
    $("life-table").innerHTML = "<tr><th>What is moving or changing</th><th class=\"n\">Speed</th><th>Beside it</th><th>Kind</th></tr>" +
      lr("Climate zones on land, this century", LF.climate_velocity_km_per_decade + " km a decade on average", "Slow on mountainsides, up to about " + LF.climate_velocity_max_km_per_decade + " km a decade on flat land. " + cv.habitats_faster_than_plants.charAt(0).toUpperCase() + cv.habitats_faster_than_plants.slice(1) + " of habitats move faster than the most optimistic estimates for plants; " + cv.protected_areas_keeping_climate_100y + " of protected areas keep their present climate for 100 years.", "Modeled") +
      lr("Land species, observed", rl.value + " km a decade toward the poles (middle of 23 studies)", "And " + rl.uphill_m_per_decade + " metres a decade uphill. Species move at very different rates.", "Counted") +
      lr("Ocean species, observed", ro.value + " km a decade toward the poles", ro.share_of_species_responding.charAt(0).toUpperCase() + ro.share_of_species_responding.slice(1) + " of the species studied on land and at sea already show a response.", "Counted") +
      lr("Evolution of the climate a species can live in, " + ne.species + " vertebrate species", "About " + ne.past_rate_deg_per_million_years + "°C per million years in the past", "Keeping up with about " + ne.assumed_warming_by_2100 + "°C of warming by 2100 by evolving alone would take a rate about " + ne.times_faster_needed.toLocaleString("en-US") + " times faster. Species can also move, or adjust without evolving.", "Modeled") +
      lr("Carbon entering the air, now and in the fastest known natural release in " + pe.span_million_years + " million years", "About " + pe.today_gt_co2_per_year + " Gt of CO2 a year now; under " + pe.past_max_gt_co2_per_year + " Gt a year then", "About " + pe.times_faster + " times faster now. That release took at least " + pe.onset_years_at_least.toLocaleString("en-US") + " years. Its authors say today has no past match, which limits what the past can tell us.", "Modeled");

    var lab = { deglaciation: "End of the last ice age", human_rate: "Human-caused warming rate", rate_since_2015_disputed: "Rate since 2015", eei_1976_1995: "Heat gain 1976 to 1995", eei_2006_2025: "Heat gain 2006 to 2025", eei_2023: "Heat gain in 2023", cmip6_eei_match: "Models matching the imbalance",
      buried_sunshine: "Buried sunshine", formation: "When fossil fuels formed", range_shift_land: "Land species", range_shift_ocean: "Ocean species", climate_velocity: "Climate zones", niche_evolution: "Evolution rate", petm: "Carbon release rate",
      temp12k: "12,000-year temperature", pages2k: "2,000-year temperature", igcc_gmst: "Measured temperature", igcc_heat: "Heat inventory", hausfather: "Past projections", owid_energy: "World energy use" };
    var st = "<tr><th>Figure</th><th>Who</th><th>When</th><th>Kind</th><th>Leaves open</th></tr>", srow = function (k, o) {
      if (!o.who) return ""; var via = o.read_via ? " Read through a report on the study, not the study itself." : "", open = o.leaves_open || o.does_not_settle || ""; if (open) open = open.charAt(0).toUpperCase() + open.slice(1) + (/\.$/.test(open) ? "" : ".");
      return "<tr><td>" + (lab[k] || k) + '</td><td><a href="' + o.url + '">' + o.who + "</a></td><td>" + (o.when || (o.retrieved ? "retrieved " + o.retrieved : "")) + "</td><td>" + (o.kind ? o.kind.charAt(0).toUpperCase() + o.kind.slice(1) : "") + (o.model || o.model_and_scenario ? ". " + (o.model || o.model_and_scenario) : "") + "</td><td>" + open + via + "</td></tr>"; };
    Object.keys(P.data_files).forEach(function (k) { st += srow(k, P.data_files[k]); });
    Object.keys(P).forEach(function (k) { if (k !== "data_files" && typeof P[k] === "object") st += srow(k, P[k]); });
    $("fast-sources").innerHTML = st;

    addCard("How fast, compared with what",
      ["The Earth has been warmer and colder than it is today. What is different now is the speed.",
       "At the end of the last ice age the planet warmed by about " + P.deglaciation.total_warming + "°C over about " + P.deglaciation.duration_years.toLocaleString("en-US") + " years. Living things have come through changes that large by moving, adjusting and evolving, over thousands of years."],
      [[Math.round(R.times_deglaciation_peak) + " times", "faster: human-caused warming now (" + R.human_caused + "°C a decade) against the fastest stretch of that thaw. Modeled; our arithmetic."],
       [I.ratio_recent_to_earlier + " times", "the heat: the planet gained " + e2.value + " watts per square metre in 2006 to 2025, against " + e1.value + " in 1976 to 1995. Counted."],
       [ne.times_faster_needed.toLocaleString("en-US") + " times", "faster than their past rate: how quickly " + ne.species + " vertebrate species would have to evolve to keep up by evolution alone. Modeled; they can also move or adjust."]],
      "Life has come through changes this large before, over thousands of years. What is different when the change arrives within a lifetime?",
      "Sources: IPCC Sixth Assessment (2021); Indicators of Global Climate Change 2025; Quintero and Wiens, Ecology Letters 2013, assuming about 4°C of warming by 2100. Leaves open: ice-age records are too coarse to compare decade by decade, and surface temperature itself has stayed inside the range of past projections." + UNCHECKED);
    addCard("Buried sunshine",
      ["Coal, oil and gas are ancient sunlight. Living things stored it, and it was buried and slowly pressed into fuel.",
       FM.text],
      [["More than " + B.one_year_use_in_years_of_plant_growth + " years", "of all the plant growth on Earth: what it took to make the fossil fuel burned in the single year " + B.year_of_use + ". Modeled."],
       [B.since_1751_in_years_of_plant_growth.toLocaleString("en-US") + " years", "of plant growth stand behind the fossil fuel burned from 1751 to the late 1990s, about 250 years. Modeled."],
       [Math.round(F.buried.fossil_share_of_energy * 100) + "%", "of the energy the world used in " + E.energy_year + " came from fossil fuels. Counted."]],
      "What would you want to know about a fuel that took this long to make and this short a time to burn?",
      "Sources: Dukes, Climatic Change 2003, through a university release; National Geographic on when the fuels formed; Our World in Data for energy use. Leaves open: the plant-growth figures depend on how little buried plant matter ends up as fuel, which is uncertain, and use has grown since 1997." + UNCHECKED);
  })();

  $("print").addEventListener("click", function () {
    try { window.print(); } catch (err) { /* fall through */ }
    $("copied").textContent = "If no print window opened, use your browser's own Print command, or copy the sheet as text.";
  });
  $("copy").addEventListener("click", function () {
    navigator.clipboard.writeText(sheetText).then(function () { $("copied").textContent = "Copied."; }, function () { $("copied").textContent = "Copying was blocked. Select the table and copy it by hand."; });
  });
  // A plan can be reopened from its code in the address, such as #p2-333322-15-2100
  (function () {
    var m = /^#p2-(\d+)-(\d+)-(\d{4})$/.exec(location.hash || "");
    if (!m || m[1].length !== D.levers.length) return;
    var ok = true, c = m[1].split("").map(Number);
    c.forEach(function (v, i) { if (v >= D.levers[i].options.length) ok = false; });
    if (!ok) return;
    choice = c; c.forEach(function (v, i) { $("lv-" + D.levers[i].id).value = v; });
    if (tt.querySelector('option[value="' + (+m[2] / 10) + '"]')) { target.temp = +m[2] / 10; tt.value = target.temp; }
    if (ty.querySelector('option[value="' + m[3] + '"]')) { target.year = +m[3]; ty.value = m[3]; }
  })();
  render();
})();
