/* Plan builder page. Draws what the engine returns; computes nothing itself. */
(function () {
  "use strict";
  var D = window.PLANBUILDER_DATA, PLANS = window.PLANBUILDER_PLANS, E = window.PlanEngine;
  var FIRST = D.meta.first_year, LAST = D.meta.last_year, BASE = D.meta.base_year;
  var CASES = { hard: "Harder", mid: "Middle", easy: "Easier" };
  var LEVER_COLOR = { large_solar: "--s1", rooftop_solar: "--s2", onshore_wind: "--s3", batteries: "--s4", lines: "--s5", training: "--s6", coal_retirement: "--s7" };
  var LOOSEN = {
    grid: { levers: ["lines", "permitting_reform", "rooftop_solar"], note: "Lines add room; rooftop solar does not need it." },
    workers: { levers: ["training"], note: "Training takes one to five years to pay off, so it has to start early." },
    build_rate: { levers: [], note: "Yearly building can only grow so fast from its record. Starting earlier and growing steadily gets further than a late jump. The switch at the top lets you go beyond the record, which no country has yet done." },
    money: { levers: [], note: "Raise the yearly budget, move costly actions lower in the list, or spread them over more years." },
    land: { levers: ["rooftop_solar", "onshore_wind"], note: "Rooftops use no new land and wind farms take less of it per unit of energy, or raise the land budget." },
    coal_left: { levers: [], note: "Every coal plant in the engine has already closed." }
  };

  // ---------------------------------------------------------------- state
  var state = { plan: clone(PLANS["recent-pace"]), starter: "recent-pace", region: "us", case: "mid", beyond: false };
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function save() { try { localStorage.setItem("planbuilder-state-v1", JSON.stringify(state)); } catch (e) { /* storage may be unavailable */ } }
  function restore(saved) {
    if (saved && saved.plan && Array.isArray(saved.plan.actions)) { state = Object.assign(state, saved); return true; }
    try { var s = JSON.parse(localStorage.getItem("planbuilder-state-v1")); if (s && s.plan && Array.isArray(s.plan.actions)) { state = Object.assign(state, s); return true; } } catch (e) { /* ignore */ }
    return false;
  }

  // ---------------------------------------------------------------- small helpers
  var $ = function (id) { return document.getElementById(id); };
  function h(tag, attrs, kids) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") el.textContent = attrs[k];
      else if (k === "on") Object.keys(attrs.on).forEach(function (ev) { el.addEventListener(ev, attrs.on[ev]); });
      else if (attrs[k] != null && attrs[k] !== false) el.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c != null) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return el;
  }
  var NS = "http://www.w3.org/2000/svg";
  function s(tag, attrs, text) {
    var el = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    if (text != null) el.textContent = text;
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function css(v) { return "var(" + v + ")"; }
  function fmt(v, d) {
    if (v == null || !isFinite(v)) return "not computed";
    var a = Math.abs(v);
    if (d == null) d = a >= 100 ? 0 : a >= 10 ? 1 : a >= 1 ? 1 : 2;
    return v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });
  }
  function pct(v) { return v == null ? "none" : Math.round(v * 100) + "%"; }
  function yr(v) { return v == null ? "not by " + LAST : String(v); }
  function unitOf(lever, rid) { var u = D.cards[lever].unit; return lever === "lines" ? D.regions[rid].line_unit : u; }
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function compact(v) { return v >= 10000 ? fmt(v / 1000, v % 1000 ? 1 : 0) + "K" : fmt(v, v < 10 && v % 1 ? 1 : 0); }

  // ---------------------------------------------------------------- tooltip
  var tip = $("tip");
  function showTip(ev, title, rows) {
    clear(tip);
    tip.appendChild(h("div", { text: title, style: "font-weight:600;margin-bottom:2px" }));
    rows.forEach(function (r) {
      var line = h("div", null, [h("b", { text: r[1] }), " " + r[0]]);
      tip.appendChild(line);
    });
    tip.style.display = "block";
    var x = Math.min(window.innerWidth - tip.offsetWidth - 8, ev.clientX + 14), y = ev.clientY + 14;
    if (y + tip.offsetHeight > window.innerHeight - 8) y = ev.clientY - tip.offsetHeight - 10;
    tip.style.left = Math.max(8, x) + "px"; tip.style.top = Math.max(8, y) + "px";
  }
  function hideTip() { tip.style.display = "none"; }

  // ---------------------------------------------------------------- charts
  // One chart form for everything: years on x, one y scale, optional stacked columns,
  // lines, and a dashed reference line. Hovering a year lists every series.
  function chart(opts) {
    var W = 520, H = opts.height || 210, m = { l: 44, r: 12, t: 10, b: opts.band ? 34 : 24 };
    var years = opts.years, n = years.length, pw = W - m.l - m.r, ph = H - m.t - m.b;
    var max = 0;
    (opts.stacks || []).length && years.forEach(function (_, i) { var t = 0; opts.stacks.forEach(function (st) { t += st.values[i] || 0; }); max = Math.max(max, t); });
    (opts.lines || []).forEach(function (l) { l.values.forEach(function (v) { if (v != null) max = Math.max(max, v); }); });
    max = niceMax(max * 1.02);
    var x = function (i) { return m.l + (i + 0.5) * pw / n; }, y = function (v) { return m.t + ph - (v / max) * ph; };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": opts.label });
    for (var g = 0; g <= 4; g++) {
      var gv = max * g / 4, gy = y(gv);
      svg.appendChild(s("line", { x1: m.l, x2: W - m.r, y1: gy, y2: gy, stroke: g ? css("--grid") : css("--axis"), "stroke-width": 1 }));
      svg.appendChild(s("text", { x: m.l - 6, y: gy + 4, "text-anchor": "end" }, compact(gv)));
    }
    years.forEach(function (yv, i) { if (yv % 5 === 0) svg.appendChild(s("text", { x: x(i), y: m.t + ph + 15, "text-anchor": "middle" }, String(yv))); });
    if (opts.band) {
      var i0 = Math.max(0, opts.band[0] - years[0]), i1 = Math.min(n - 1, opts.band[1] - years[0]);
      svg.appendChild(s("rect", { x: x(i0) - pw / n / 2 + 1, width: Math.max(2, (i1 - i0 + 1) * pw / n - 2), y: H - 9, height: 5, rx: 2.5, fill: css("--muted"), opacity: .55 }));
    }
    var bw = Math.min(24, pw / n - 2);
    (opts.stacks || []).length && years.forEach(function (_, i) {
      var base = 0, live = opts.stacks.filter(function (st) { return (st.values[i] || 0) > max * 0.002; });
      live.forEach(function (st, k) {
        var v = st.values[i], y1 = y(base + v), hh = y(base) - y1, top = k === live.length - 1;
        var gap = k ? 2 : 0; // a 2px surface gap separates stacked segments
        if (hh - gap > 0.5) svg.appendChild(s("path", { d: barPath(x(i) - bw / 2, y1, bw, hh - gap, top ? Math.min(4, bw / 2, hh - gap) : 0), fill: css(st.color) }));
        base += v;
      });
    });
    (opts.lines || []).forEach(function (l) {
      var d = "", pen = false;
      l.values.forEach(function (v, i) { if (v == null) { pen = false; return; } d += (pen ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); pen = true; });
      svg.appendChild(s("path", { d: d, fill: "none", stroke: css(l.dash ? "--muted" : l.color), "stroke-width": l.dash ? 1.5 : 2, "stroke-dasharray": l.dash ? "6 4" : "none", "stroke-linejoin": "round", "stroke-linecap": "round" }));
    });
    var hair = s("line", { y1: m.t, y2: m.t + ph, stroke: css("--axis"), "stroke-width": 1, visibility: "hidden" });
    svg.appendChild(hair);
    var hit = s("rect", { x: m.l, y: m.t, width: pw, height: ph + m.b, fill: "transparent", tabindex: 0 });
    function at(ev, i) {
      hair.setAttribute("x1", x(i)); hair.setAttribute("x2", x(i)); hair.setAttribute("visibility", "visible");
      var rows = [];
      (opts.lines || []).forEach(function (l) { if (l.values[i] != null) rows.push([l.name, fmt(l.values[i]) + (opts.unit ? " " + opts.unit : "")]); });
      (opts.stacks || []).slice().reverse().forEach(function (st) { rows.push([st.name, fmt(st.values[i]) + (opts.unit ? " " + opts.unit : "")]); });
      (opts.extra ? opts.extra(i) : []).forEach(function (r) { rows.push(r); });
      showTip(ev, String(years[i]), rows);
    }
    var kb = 0;
    hit.addEventListener("pointermove", function (ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      at(ev, Math.max(0, Math.min(n - 1, Math.floor((px - m.l) / (pw / n)))));
    });
    hit.addEventListener("pointerleave", function () { hideTip(); hair.setAttribute("visibility", "hidden"); });
    hit.addEventListener("keydown", function (ev) {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      kb = Math.max(0, Math.min(n - 1, kb + (ev.key === "ArrowRight" ? 1 : -1)));
      var r = svg.getBoundingClientRect();
      at({ clientX: r.left + x(kb) / W * r.width, clientY: r.top + 20 }, kb); ev.preventDefault();
    });
    hit.addEventListener("blur", function () { hideTip(); hair.setAttribute("visibility", "hidden"); });
    svg.appendChild(hit);
    return svg;
  }
  function barPath(x, y, w, hh, r) {
    return "M" + x + " " + (y + hh) + "V" + (y + r) + "Q" + x + " " + y + " " + (x + r) + " " + y + "H" + (x + w - r) + "Q" + (x + w) + " " + y + " " + (x + w) + " " + (y + r) + "V" + (y + hh) + "Z";
  }
  function chartBlock(title, svg, caption, legend) {
    var kids = [h("h3", { text: title })];
    if (legend) kids.push(h("div", { class: "legend" }, legend.map(function (l) {
      return h("span", null, [l.dash ? h("i", { class: "key-dash" }) : l.line ? h("i", { class: "key-line", style: "border-color:" + css(l.color) }) : h("i", { class: "swatch", style: "background:" + css(l.color) }), l.name]);
    })));
    kids.push(svg);
    if (caption) kids.push(typeof caption === "string" ? h("p", { class: "cap", text: caption }) : caption);
    return h("div", { class: "chart" }, kids);
  }

  // ---------------------------------------------------------------- controls
  function seg(el, options, current, onPick) {
    clear(el);
    Object.keys(options).forEach(function (k) {
      el.appendChild(h("button", { type: "button", "aria-pressed": String(k === current), text: options[k], on: { click: function () { onPick(k); } } }));
    });
  }
  function renderControls() {
    var sel = clear($("starter"));
    Object.keys(PLANS).forEach(function (k) { sel.appendChild(h("option", { value: k, text: PLANS[k].name })); });
    sel.appendChild(h("option", { value: "custom", text: "A plan you changed or loaded" }));
    sel.value = state.starter;
    seg($("region"), { us: "United States", in: "India" }, state.region, function (k) { state.region = k; render(); });
    seg($("case"), CASES, state.case, function (k) { state.case = k; render(); });
    $("beyond").checked = state.beyond;
    $("planabout").textContent = state.starter === "custom" ? "A plan you changed or loaded." : (state.plan.about || "");
  }
  function touched() { state.starter = "custom"; render(); }

  function renderEditor() {
    var rid = state.region, box = clear($("actions"));
    var mine = [];
    state.plan.actions.forEach(function (a, i) { if (a.region === rid) mine.push(i); });
    if (!mine.length) box.appendChild(h("p", { class: "sub", text: "No actions for " + D.regions[rid].name + " yet. Only the projects already under way will be finished." }));
    mine.forEach(function (i, pos) {
      var a = state.plan.actions[i], card = D.cards[a.lever], isRule = card.kind === "rule";
      var leverSel = h("select", { id: "a" + i + "-lever", "aria-label": "Lever", on: { change: function (ev) {
        a.lever = ev.target.value;
        if (D.cards[a.lever].kind === "rule") { delete a.end; delete a.per_year; } else { if (a.end == null) a.end = Math.min(LAST, a.start + 9); if (!(a.per_year > 0)) a.per_year = 1; }
        touched();
      } } }, Object.keys(D.cards).filter(function (k) { return D.cards[k].regions[rid]; }).map(function (k) { return h("option", { value: k, text: D.cards[k].name }); }));
      leverSel.value = a.lever;
      var swap = function (j) { return function () { var t = state.plan.actions[i]; state.plan.actions[i] = state.plan.actions[j]; state.plan.actions[j] = t; touched(); }; };
      var num = function (key, label, min, max, step) {
        return h("label", { class: "field" }, [h("span", { text: label }), h("input", { type: "number", id: "a" + i + "-" + key, min: min, max: max, step: step, value: a[key], on: { change: function (ev) {
          var v = parseFloat(ev.target.value); if (isFinite(v)) { a[key] = key === "per_year" ? v : Math.round(v); touched(); }
        } } })]);
      };
      var cr = card.regions[rid], lead = cr.lead_years[state.case];
      var hint = isRule
        ? "Decided in " + a.start + ". Applies to projects started from " + (a.start + Math.round(lead)) + "."
        : "Lead time " + fmt(lead, 1) + (lead === 1 ? " year" : " years") + ", so the first of these finish in " + (a.start + Math.floor(lead)) + (lead % 1 ? " to " + (a.start + Math.floor(lead) + 1) : "") + ".";
      box.appendChild(h("div", { class: "action" }, [
        h("div", { class: "top" }, [
          LEVER_COLOR[a.lever] ? h("i", { class: "swatch", style: "background:" + css(LEVER_COLOR[a.lever]) }) : h("span", { class: "pill", text: "rule" }),
          leverSel,
          h("button", { class: "quiet", type: "button", title: "Serve this action earlier when a limit runs short", "aria-label": "Move up", disabled: pos === 0, text: "↑", on: { click: pos ? swap(mine[pos - 1]) : null || function () {} } }),
          h("button", { class: "quiet", type: "button", title: "Serve this action later when a limit runs short", "aria-label": "Move down", disabled: pos === mine.length - 1, text: "↓", on: { click: pos < mine.length - 1 ? swap(mine[pos + 1]) : function () {} } }),
          h("button", { class: "quiet", type: "button", "aria-label": "Remove this action", text: "Remove", on: { click: function () { state.plan.actions.splice(i, 1); touched(); } } })
        ]),
        isRule ? h("div", { class: "nums" }, [num("start", "Year decided", FIRST, LAST, 1)])
          : h("div", { class: "nums" }, [num("start", "First year", FIRST, LAST, 1), num("end", "Last year", FIRST, LAST, 1), num("per_year", unitOf(a.lever, rid) + " a year", 0, null, "any")]),
        h("div", { class: "hint", text: hint })
      ]));
    });
    var set = (state.plan.settings = state.plan.settings || {}), mineSet = set[rid] || {};
    $("budget").value = mineSet.budget_bn_per_year > 0 ? mineSet.budget_bn_per_year : "";
    $("landbudget").value = mineSet.land_budget_km2 > 0 ? mineSet.land_budget_km2 : "";
    $("plantext").value = JSON.stringify(state.plan, null, 1);
  }

  // ---------------------------------------------------------------- results
  function render() {
    save();
    renderControls();
    renderEditor();
    var res = E.runAll(state.plan, D, { beyondRecord: state.beyond });
    var errBox = clear($("errors"));
    if (res.errors.length) {
      errBox.appendChild(h("div", { class: "err" }, [h("b", { text: "This plan cannot run yet. " }), h("ul", null, res.errors.map(function (e) { return h("li", { text: e }); }))]));
      return;
    }
    var rid = state.region, c = state.case, run = res.cases[c], ref = res.reference[c];
    renderScore(res, rid);
    renderActions(run, rid);
    renderPinch(run, rid);
    renderMeters(run, ref, rid);
    renderMix(run, rid);
    renderCards(rid);
  }

  function renderScore(res, rid) {
    var S = {}, R = E.summarize(res.reference.mid, rid);
    Object.keys(CASES).forEach(function (c) { S[c] = E.summarize(res.cases[c], rid); });
    $("scorenote").textContent = "Modeled by the plan builder engine for " + D.regions[rid].name + ", this plan, " + FIRST + " to " + LAST + ". Each line shows the harder, middle and easier end of the input ranges, beside the same engine with nothing new started. Tons are metric tons.";
    var rows = [
      ["Clean share of electricity in 2035", function (x) { return pct(x.clean_share_2035); }],
      ["Clean share of electricity in " + LAST, function (x) { return pct(x.clean_share_end); }],
      ["Year fossil generation peaks", function (x) { return yr(x.turn_year); }],
      ["Year clean supply covers all demand", function (x) { return yr(x.clean_electricity_year); }],
      ["CO2 from power, " + FIRST + " to " + LAST + " (million tons)", function (x) { return fmt(x.co2_total_mt, 0); }],
      ["Spending on the levers, " + FIRST + " to " + LAST + " (billion dollars)", function (x) { return fmt(x.spend_total_bn, 0); }],
      ["Highest spending in one year (billion dollars)", function (x) { return fmt(x.spend_peak_bn, 0) + " in " + x.spend_peak_year; }],
      ["Fuel bill for power plants, " + FIRST + " to " + LAST + " (billion dollars)", function (x) { return x.fuel_total_bn == null ? "not sourced yet" : fmt(x.fuel_total_bn, 0); }],
      ["Most workers needed in one year (thousand)", function (x) { return fmt(x.workers_peak_k, 0) + " in " + x.workers_peak_year; }],
      ["New land used by " + LAST + " (km²)", function (x) { return fmt(x.land_end_km2, 0); }],
      ["Wind and solar power with nowhere to go (TWh)", function (x) { return fmt(x.wasted_total_twh, 0); }],
      ["Demand beyond today's fossil plants and clean supply (TWh)", function (x) { return fmt(x.shortfall_total_twh, 0); }],
      ["Share of what the plan asked for that was delivered", function (x) { return x.delivered_share == null ? "no actions" : pct(x.delivered_share); }]
    ];
    var t = clear($("score"));
    t.appendChild(h("tr", null, [h("th", { text: "" }), h("th", { class: "n", text: "Harder" }), h("th", { class: "n", text: "Middle" }), h("th", { class: "n", text: "Easier" }), h("th", { class: "n", text: "Nothing new started (middle)" })]));
    var b = D.regions[rid].base;
    t.appendChild(h("tr", null, [h("td", null, ["Clean share of electricity in " + BASE + " ", h("span", { class: "pill counted", text: "counted, Ember via Our World in Data" })]), h("td", { class: "n", colspan: 4, text: pct(S.mid.clean_share_start) })]));
    rows.forEach(function (r) {
      t.appendChild(h("tr", null, [h("td", { text: r[0] }), h("td", { class: "n", text: r[1](S.hard) }), h("td", { class: "n", text: r[1](S.mid) }), h("td", { class: "n", text: r[1](S.easy) }), h("td", { class: "n", text: r[1](R) })]));
    });
  }

  function years() { var a = []; for (var y = FIRST; y <= LAST; y++) a.push(y); return a; }

  function renderActions(run, rid) {
    var box = clear($("actioncharts")), rulesBox = clear($("rules")), ys = years();
    var rules = [];
    state.plan.actions.forEach(function (a, i) {
      if (a.region !== rid) return;
      var card = D.cards[a.lever], unit = unitOf(a.lever, rid);
      if (card.kind === "rule") {
        var cr = card.regions[rid], saves = cr.saves_years[state.case], from = a.start + Math.round(cr.lead_years[state.case]);
        rules.push(card.name + ": decided in " + a.start + ", applies to projects started from " + from + ". In the " + CASES[state.case].toLowerCase() + " case it takes " + fmt(saves, 1) + " years off " + (a.lever === "connection_reform" ? "the connection stage of large solar, wind and batteries" : "the lead time of power lines") + (saves === 0 ? ", which is to say the engine assumes it changes nothing" : "") + ".");
        return;
      }
      var log = run.log.filter(function (e) { return e.region === rid && e.action === i; });
      var asked = [], got = [], cumGot = 0, waiting = 0, byYear = {};
      log.forEach(function (e) { byYear[e.year] = e; });
      var binds = {};
      ys.forEach(function (y) {
        var e = byYear[y];
        if (e) { cumGot += e.delivered; waiting = e.lost; if (e.binding) (binds[e.binding] = binds[e.binding] || []).push(y); }
        got.push(cumGot); asked.push(cumGot + waiting);
      });
      var tot = run.regions[rid].actions[i] || { arrived: 0, delivered: 0 };
      var held = Object.keys(binds).map(function (k) { var v = binds[k]; return E.LIMITS[k].toLowerCase() + " (" + (v.length === 1 ? v[0] : v[0] + " to " + v[v.length - 1]) + ")"; });
      var planned = a.per_year * ((a.end == null ? a.start : a.end) - a.start + 1);
      var cap = "Plan: " + fmt(a.per_year) + " " + unit + " a year, started " + a.start + (a.end > a.start ? " to " + a.end : "") + " (" + fmt(planned) + " in all). By " + LAST + ": " + fmt(tot.arrived) + " due, " + fmt(Math.max(0, tot.delivered)) + " delivered." +
        (planned - tot.arrived > 0.5 ? " The rest was still inside its lead time." : "") + (held.length ? " Held back by " + held.join("; ") + "." : " No limit held it back.");
      var svg = chart({ years: ys, unit: unit, band: [a.start, a.end == null ? a.start : a.end], label: card.name + ": asked for and delivered, cumulative " + unit,
        lines: [{ name: "asked for by this year", values: asked, dash: true }, { name: "delivered by this year", values: got, color: "--s1" }],
        extra: function (k) { var e = byYear[ys[k]]; return e && e.binding ? [["cut delivery this year", E.LIMITS[e.binding]]] : []; } });
      box.appendChild(chartBlock(card.name + " (" + unit + ", running total)", svg, cap));
    });
    if (!box.firstChild) box.appendChild(h("p", { class: "sub", text: "No build actions for " + D.regions[rid].name + " in this plan." }));
    if (rules.length) rulesBox.appendChild(h("ul", { class: "sub" }, rules.map(function (r) { return h("li", { text: r }); })));
  }

  function renderPinch(run, rid) {
    var pp = E.pinchPoints(run, rid, D), ys = years(), strip = clear($("strip")), list = clear($("pinchlist"));
    var limits = ["grid", "workers", "build_rate", "money", "land"];
    strip.style.gridTemplateColumns = "minmax(120px, 150px) repeat(" + ys.length + ", minmax(14px, 1fr))";
    strip.style.minWidth = "560px";
    var by = {}; pp.forEach(function (p) { by[p.limit] = p; });
    var shade = function (v) { return v <= 0 ? "--grid" : v < 0.25 ? "--seq1" : v < 0.5 ? "--seq2" : v < 0.75 ? "--seq3" : v < 0.999 ? "--seq4" : "--seq5"; };
    limits.forEach(function (k) {
      strip.appendChild(h("div", { text: E.LIMITS[k] }));
      ys.forEach(function (y) {
        var v = by[k] && by[k].years[y] || 0;
        var cell = h("div", { class: "cell", style: "background:" + css(shade(v)), tabindex: v > 0 ? 0 : null, "aria-label": v > 0 ? E.LIMITS[k] + " " + y + ": " + pct(v) + " of what was asked was not delivered" : null });
        if (v > 0) {
          var show = function (ev) { var r = cell.getBoundingClientRect(); showTip(ev.clientX ? ev : { clientX: r.left, clientY: r.bottom }, E.LIMITS[k] + ", " + y, [["of what the hardest-hit action asked for was not delivered", pct(v)]]); };
          cell.addEventListener("pointermove", show); cell.addEventListener("focus", show);
          cell.addEventListener("pointerleave", hideTip); cell.addEventListener("blur", hideTip);
        }
        strip.appendChild(cell);
      });
    });
    strip.appendChild(h("div"));
    ys.forEach(function (y) { strip.appendChild(h("div", { class: "yr", text: y % 5 === 0 ? String(y) : "" })); });
    var lg = clear($("striplegend"));
    [["--grid", "nothing held back"], ["--seq1", "under 25%"], ["--seq2", "25 to 50%"], ["--seq3", "50 to 75%"], ["--seq4", "over 75%"], ["--seq5", "all of it"]].forEach(function (l) {
      lg.appendChild(h("span", null, [h("i", { class: "swatch", style: "background:" + css(l[0]) }), l[1]]));
    });
    if (!pp.length) { list.appendChild(h("p", { class: "sub", text: "In the " + CASES[state.case].toLowerCase() + " case, no limit cut what this plan asked for in " + D.regions[rid].name + ". Lead times still delay everything; they show in the charts above." })); return; }
    pp.forEach(function (p) {
      var lv = p.levers.map(function (l) { return D.cards[l.lever].name.toLowerCase() + " (" + fmt(l.unit_years) + " " + unitOf(l.lever, rid) + "-years of waiting)"; }).join("; ");
      var lo = LOOSEN[p.limit] || { levers: [], note: "" };
      var kids = [h("h3", { text: p.label + ": cut delivery in " + p.year_count + (p.year_count === 1 ? " year" : " years") + ", " + (p.first === p.last ? p.first : p.first + " to " + p.last) }),
        h("p", { class: "sub", text: "Held back: " + lv + "." })];
      var loose = h("p", { class: "sub" }, [h("b", { text: "What loosens it: " })]);
      lo.levers.filter(function (l) { return D.cards[l].regions[rid]; }).forEach(function (l, k) { loose.appendChild(document.createTextNode((k ? ", " : "") + D.cards[l].name.toLowerCase())); });
      loose.appendChild(document.createTextNode((lo.levers.length ? ". " : "") + lo.note));
      kids.push(loose);
      list.appendChild(h("div", { class: "pinch" }, kids));
    });
  }

  function renderMeters(run, ref, rid) {
    var box = clear($("meters")), S = run.regions[rid].series, ys = years();
    var col = function (k) { return S.map(function (r) { return r[k]; }); };
    // Money
    var levers = Object.keys(LEVER_COLOR).filter(function (l) { return S.some(function (r) { return r.spend_by_lever[l] > 0; }); });
    var stacks = levers.map(function (l) { return { name: D.cards[l].name, color: LEVER_COLOR[l], values: S.map(function (r) { return (r.spend_by_lever[l] || 0) / 1000; }) }; });
    var hasBudget = S[0].budget_musd != null;
    box.appendChild(chartBlock("Money: spending each year (billion dollars)",
      chart({ years: ys, unit: "billion dollars", label: "Spending by lever each year", stacks: stacks, lines: hasBudget ? [{ name: "your yearly budget", values: S.map(function (r) { return r.budget_musd / 1000; }), dash: true }] : [] }),
      "Modeled from each card's cost per unit, held flat to " + LAST + ". Counted in the year a project is finished. Public and private money are not yet separated, and running costs and interest are not included.",
      stacks.map(function (st) { return { name: st.name, color: st.color }; }).concat(hasBudget ? [{ name: "Your yearly budget", dash: true }] : [])));
    // Fuel
    if (S[0].fuel_musd != null) {
      var R = ref.regions[rid].series;
      box.appendChild(chartBlock("Money: fuel bill for power plants (billion dollars)",
        chart({ years: ys, unit: "billion dollars", label: "Fuel bill with this plan and with nothing new started",
          lines: [{ name: "with nothing new started", values: R.map(function (r) { return r.fuel_musd / 1000; }), dash: true }, { name: "with this plan", values: S.map(function (r) { return r.fuel_musd / 1000; }), color: "--s1" }] }),
        "Modeled: coal and gas burned times 2025 fuel prices (counted, EIA) and recalled plant efficiencies (placeholder). The gap between the lines is fuel not bought. Who keeps that saving is not modeled.",
        [{ name: "With nothing new started", dash: true }, { name: "With this plan", color: "--s1", line: true }]));
    } else {
      box.appendChild(h("div", { class: "chart" }, [h("h3", { text: "Money: fuel bill for power plants" }), h("p", { class: "cap", text: "Not computed for India. A sourced figure for what Indian plants pay for coal per unit of electricity was not found, so fuel savings are missing from India's results." })]));
    }
    // Workers
    var wl = Object.keys(LEVER_COLOR).filter(function (l) { return S.some(function (r) { return r.workers_by_lever[l] > 0; }); });
    box.appendChild(chartBlock("Workforce: workers needed each year (thousand)",
      chart({ years: ys, unit: "thousand", label: "Workers needed by lever against trained workers available",
        stacks: wl.map(function (l) { return { name: D.cards[l].name, color: LEVER_COLOR[l], values: S.map(function (r) { return r.workers_by_lever[l] || 0; }) }; }),
        lines: [{ name: "trained workers available", values: col("pool_k"), dash: true }] }),
      "Modeled from job-years per unit built (Australian survey factors, used as a stand-in). One pool of workers per country; line workers and factory jobs are not counted. The pool starts at what the 2025 additions took.",
      wl.map(function (l) { return { name: D.cards[l].name, color: LEVER_COLOR[l] }; }).concat([{ name: "Trained workers available", dash: true }])));
    // Land
    var ll = ["large_solar", "onshore_wind"], cum = {};
    var landStacks = ll.map(function (l) { cum[l] = 0; return { name: D.cards[l].name, color: LEVER_COLOR[l], values: S.map(function (r) { cum[l] += r.land_by_lever_year[l] || 0; return cum[l]; }) }; });
    var hasLand = S[0].land_budget_km2 != null;
    box.appendChild(chartBlock("Land: new land used so far (km²)",
      chart({ years: ys, unit: "km²", label: "Cumulative new land used by lever", stacks: landStacks, lines: hasLand ? [{ name: "your land budget", values: S.map(function (r) { return r.land_budget_km2; }), dash: true }] : [] }),
      "Modeled from counted land per unit. Solar counts the fenced site; wind counts roads and pads only, not the far larger area turbines are spread across. Power line rights-of-way are missing. Nothing here says what kind of land it was or what lived on it.",
      landStacks.map(function (st) { return { name: st.name, color: st.color }; }).concat(hasLand ? [{ name: "Your land budget", dash: true }] : [])));
    // Grid
    var gl = ["large_solar", "onshore_wind"];
    box.appendChild(chartBlock("Grid: large wind and solar connected each year (GW)",
      chart({ years: ys, unit: "GW", label: "Large wind and solar connected each year against room on the grid",
        stacks: gl.map(function (l) { return { name: D.cards[l].name, color: LEVER_COLOR[l], values: S.map(function (r) { return r.delivered[l] || 0; }) }; }),
        lines: [{ name: "room on the grid at the start of the year", values: col("grid_room_start_gw"), dash: true }] }),
      "Room is an assumed yearly amount the existing grid can connect, plus what finished power lines add. Unused room carries over. The yearly amount is the least certain number in the engine.",
      gl.map(function (l) { return { name: D.cards[l].name, color: LEVER_COLOR[l] }; }).concat([{ name: "Room on the grid", dash: true }])));
  }

  var MIX = [["usable_solar_wind", "Wind and solar, used", "--s1"], ["firm_clean", "Other clean (hydro, nuclear, bioenergy)", "--s2"], ["gas", "Gas and oil", "--s3"], ["coal", "Coal", "--s4"], ["shortfall", "Beyond today's fossil plants", "--s5"]];
  function renderMix(run, rid) {
    var S = run.regions[rid].series, ys = years();
    $("mixnote").textContent = "Modeled, plan builder engine, this plan, " + CASES[state.case].toLowerCase() + " case, " + D.regions[rid].name + ". Terawatt-hours a year; the columns add up to demand. There is no hour-by-hour model: wind and solar count as used up to an assumed share of demand plus what batteries shift. Demand that neither clean supply nor today's coal and gas plants can cover is shown on its own; in practice it would be met by new fossil plants, imports, or not at all.";
    var stacks = MIX.map(function (m) { return { name: m[1], color: m[2], values: S.map(function (r) { return m[0] === "firm_clean" ? Math.min(r.firm_clean, r.demand) : r[m[0]]; }) }; });
    // when clean supply exceeds demand, other clean is trimmed so the stack still equals demand
    S.forEach(function (r, i) { stacks[1].values[i] = r.clean - r.usable_solar_wind; });
    var lg = clear($("mixlegend"));
    MIX.forEach(function (m) { lg.appendChild(h("span", null, [h("i", { class: "swatch", style: "background:" + css(m[2]) }), m[1]])); });
    var box = clear($("mix"));
    box.appendChild(chart({ years: ys, unit: "TWh", height: 250, label: "Electricity by source each year", stacks: stacks,
      extra: function (i) { return [["wind and solar with nowhere to go", fmt(S[i].wasted) + " TWh"], ["clean share", pct(S[i].clean_share)]]; } }));
    var t = clear($("yeartable"));
    var heads = ["Year", "Demand (TWh)", "Wind and solar used", "Wind and solar wasted", "Other clean", "Gas and oil", "Coal", "Beyond today's fossil plants", "Clean share", "CO2 (million tons)", "Spending ($bn)", "Workers needed (thousand)", "Workers available (thousand)", "New land so far (km²)", "Batteries (GWh)"];
    t.appendChild(h("tr", null, heads.map(function (x, i) { return h("th", { class: i ? "n" : "", text: x }); })));
    S.forEach(function (r) {
      var v = [r.year, fmt(r.demand, 0), fmt(r.usable_solar_wind, 0), fmt(r.wasted, 0), fmt(r.clean - r.usable_solar_wind, 0), fmt(r.gas, 0), fmt(r.coal, 0), fmt(r.shortfall, 0), pct(r.clean_share), fmt(r.co2_mt, 0), fmt(r.spend_musd / 1000, 1), fmt(r.workers_k, 0), fmt(r.pool_k, 0), fmt(r.land_km2, 0), fmt(r.storage_gwh, 0)];
      t.appendChild(h("tr", null, v.map(function (x, i) { return h("td", { class: i ? "n" : "", text: String(x) }); })));
    });
  }

  // ---------------------------------------------------------------- cards
  var FIELD = { capex_musd: "Cost", jobs_k: "Workers", land_km2: "Land", cf: "Share of the year at full output", lead_years: "Lead time", connection_stage_years: "Of which: reaching a connection agreement",
    permitting_stage_years: "Of which: permitting", ramp_growth: "Fastest growth in yearly building", record_per_year: "Most built in a year so far", room_gw_per_km: "Grid room added", saves_years: "Time it takes off" };
  var PARAM = { demand_growth: "Growth in electricity demand", direct_use_share: "Wind and solar usable without storage", battery_twh_per_gwh: "Energy a battery shifts in a year", coal_max_cf: "Most a coal fleet can run", gas_max_cf: "Most the gas fleet can run",
    ef_coal: "CO2 from coal power", ef_gas: "CO2 from gas power", fuel_coal_usd_mwh: "Coal fuel cost", fuel_gas_usd_mwh: "Gas fuel cost", workforce_base_k: "Trained workers at the start", workforce_growth: "Growth in trained workers without a program", grid_background_gw: "Room the existing grid makes each year" };
  function valueRow(label, v) {
    var srcs = h("span", null, []);
    (v.from || []).forEach(function (id, k) {
      var f = D.figures[id] || D.files[id];
      if (!f) return;
      var name = (f.who || id).split(",")[0] + (f.published ? " (" + String(f.published).slice(0, 4) + ")" : "");
      if (k) srcs.appendChild(document.createTextNode("; "));
      srcs.appendChild(f.url ? h("a", { href: f.url, text: name, title: (f.quote ? "“" + f.quote + "” " : "") + "What it does not settle: " + (f.doesnt_settle || "") }) : document.createTextNode(name));
    });
    var show = function (x) { return v.unit && v.unit.indexOf("share") === 0 ? fmt(x * 100, 1) + "%" : fmt(x, Math.abs(x) < 1 && x !== 0 ? 3 : null); };
    return h("tr", null, [
      h("td", null, [label, " ", h("span", { class: "pill " + v.basis, text: v.basis })]),
      h("td", { class: "n", text: v.single ? show(v.mid) : show(v.hard) + " / " + show(v.mid) + " / " + show(v.easy) }),
      h("td", { text: v.unit && v.unit.indexOf("share") === 0 ? v.unit.replace("share", "").trim() : v.unit || "" }),
      h("td", null, [h("div", { class: "how", text: v.how }), v.from && v.from.length ? h("div", { class: "how" }, ["Sources: ", srcs]) : null])
    ]);
  }
  function valueTable(pairs) {
    var t = h("table", null, [h("tr", null, [h("th", { text: "What" }), h("th", { class: "n", text: "Harder / middle / easier" }), h("th", { text: "Unit" }), h("th", { text: "How it was computed, and from what" })])]);
    pairs.forEach(function (p) { t.appendChild(valueRow(p[0], p[1])); });
    return h("div", { class: "scroll" }, [t]);
  }
  function renderCards(rid) {
    var box = clear($("cards"));
    Object.keys(D.cards).forEach(function (cid) {
      var card = D.cards[cid], cr = card.regions[rid];
      if (!cr) return;
      var pairs = Object.keys(FIELD).filter(function (k) { return cr[k] && !(cr[k].basis === "assumed" && cr[k].mid === 0 && k.indexOf("stage") > 0); }).map(function (k) { return [FIELD[k], cr[k]]; });
      var assumed = pairs.filter(function (p) { return p[1].basis === "assumed"; }).length;
      var way = h("ul", null, card.in_the_way.map(function (o) {
        var names = o.loosened_by.filter(function (l) { return D.cards[l].regions[rid]; }).map(function (l) { return D.cards[l].name.toLowerCase(); });
        return h("li", { text: o.obstacle + (names.length ? " Loosened by: " + names.join(", ") + "." : "") });
      }));
      var scale = (card.scale || []).map(function (id) { return D.figures[id]; }).filter(Boolean);
      box.appendChild(h("details", null, [
        h("summary", null, [card.name + " ", h("span", { class: "pill", text: card.kind }), " ", h("span", { class: "label", text: "you set: " + (card.unit_long || card.unit) })]),
        h("div", { class: "body" }, [
          h("div", { class: "two" }, [
            h("div", { class: "col", style: "gap:8px" }, [h("p", null, [h("b", { text: "What it is. " }), card.what_it_is]), h("p", null, [h("b", { text: "What it gives. " }), card.what_it_gives]), h("p", null, [h("b", { text: "How the energy gets used. " }), card.how_used])]),
            h("div", { class: "col", style: "gap:8px" }, [h("p", null, [h("b", { text: "Who decides. " }), card.who_decides]), h("div", null, [h("b", { text: "What is in the way, and what would clear it" }), way])])
          ]),
          valueTable(pairs),
          scale.length ? h("div", null, [h("b", { text: "For scale (not used by the engine)" }), h("ul", null, scale.map(function (f) {
            return h("li", null, [fmt(f.value) + " " + f.unit + " ", h("span", { class: "pill " + (f.basis === "announced" ? "modeled" : f.basis), text: f.basis }), " ", h("a", { href: f.url, text: f.who.split(",")[0] + (f.published ? ", " + String(f.published).slice(0, 4) : "") }), ". ", f.quote ? "“" + f.quote + "” " : "", "Does not settle: " + f.doesnt_settle]);
          }))]) : null,
          h("p", { class: "sub" }, [h("b", { text: "Learn more (linked, not endorsed): " })].concat(card.learn_more.reduce(function (a, l, k) { if (k) a.push(" · "); a.push(h("a", { href: l.url, text: l.label })); return a; }, []))),
          h("p", { class: "sub", text: "Check status: computed by script from saved sources on December 18, 2026; not yet checked by a person against the primary sources. " + assumed + " of " + pairs.length + " numbers on this card are assumed placeholders." })
        ])
      ]));
    });
    var P = D.regions[rid].params, b = D.regions[rid].base;
    box.appendChild(h("details", null, [
      h("summary", null, ["The country's starting point and shared assumptions ", h("span", { class: "label", text: D.regions[rid].name })]),
      h("div", { class: "body" }, [
        h("p", { class: "sub", text: "In " + b.year + " (counted, Ember via Our World in Data): " + fmt(b.demand_twh, 0) + " TWh generated, of which solar " + fmt(b.solar_twh, 0) + ", wind " + fmt(b.wind_twh, 0) + ", other clean " + fmt(b.firm_clean_twh, 0) + ", coal " + fmt(b.coal_twh, 0) + ", gas and oil " + fmt(b.gas_twh, 0) + ". Coal plants " + fmt(b.coal_gw, 0) + " GW, gas plants " + fmt(b.gas_gw, 0) + " GW, grid batteries " + fmt(b.storage_gwh, 0) + " GWh. " + b.notes.generation.how + " " + b.notes.storage.how }),
        valueTable(Object.keys(PARAM).filter(function (k) { return P[k]; }).map(function (k) { return [PARAM[k], P[k]]; }))
      ])
    ]));
  }

  function renderStatic() {
    var gaps = [
      "Electricity only. Vehicles, heating and industry, and the extra electricity they would need, are not in the engine, so demand grows at its past rate.",
      "No hour-by-hour or season-by-season balance. An assumed share of demand stands in for it.",
      "The room the existing grid makes each year is assumed. It decides when power lines start to matter.",
      "Costs are held flat to 2050. Solar, wind and battery costs have fallen for decades; the engine does not assume they keep falling.",
      "No new coal or gas plants, no retirements from age, and no change in hydro or nuclear.",
      "Money is one pot per country. Who pays, borrowing, interest, running costs and who keeps fuel savings are not modeled.",
      "India's fuel bill is missing; no sourced fuel cost was found.",
      "Training cost per person is a placeholder with no source.",
      "Job factors come from Australian surveys and are applied to both countries. Line workers and factory jobs are not counted.",
      "Land for power lines is not counted, and no land is sorted by kind (rooftop, degraded, cropland, habitat).",
      "Materials and factory capacity are not limits yet. The record of how fast building has grown stands in for them.",
      "Rule changes cost nothing in the engine and their effects are assumed ranges.",
      "Climate and health results are not connected yet. CO2 from power is reported; temperature and clean-air gains are not.",
      "Solar capacity mixes AC and DC ratings across sources.",
      "No figure has been checked by a person against its primary source, and the organizations linked have not had a funder check."
    ];
    gaps.forEach(function (g, i) { $(i < Math.ceil(gaps.length / 2) ? "gaps1" : "gaps2").appendChild(h("li", { text: g })); });
    [["Cool-down planner (this project): set six levers and see temperature through peak and cool-down", "https://claude.ai/artifact/XBqA3wNWyvdwDs6yqa2tZP"],
      ["En-ROADS, Climate Interactive and MIT Sloan: a global climate and energy simulator", "https://www.climateinteractive.org/en-roads/"],
      ["Energy Policy Simulator, Energy Innovation: policy packages by country and US state", "https://energypolicy.solutions/"],
      ["Net-Zero America, Princeton: five detailed US pathways with jobs, land and lines", "https://netzeroamerica.princeton.edu/"],
      ["National Transmission Planning Study, US Department of Energy", "https://www.energy.gov/gdo/national-transmission-planning-study"],
      ["Ember: open electricity data for every country", "https://ember-energy.org/data/"],
      ["Queued Up, Berkeley Lab: what is waiting to connect to the US grid", "https://emp.lbl.gov/queues"],
      ["Central Electricity Authority of India: capacity and transmission reports", "https://cea.nic.in/"]
    ].forEach(function (l) { $("related").appendChild(h("li", null, [h("a", { href: l[1], text: l[0] })])); });
  }

  // ---------------------------------------------------------------- wiring
  function start(saved) {
    restore(saved);
    renderStatic();
    $("starter").addEventListener("change", function (ev) { if (PLANS[ev.target.value]) { state.plan = clone(PLANS[ev.target.value]); state.starter = ev.target.value; render(); } });
    $("beyond").addEventListener("change", function (ev) { state.beyond = ev.target.checked; render(); });
    $("add").addEventListener("click", function () { state.plan.actions.push({ lever: "large_solar", region: state.region, start: FIRST, end: FIRST + 9, per_year: 10 }); touched(); });
    var setBudget = function (key) { return function (ev) {
      var v = parseFloat(ev.target.value), set = (state.plan.settings = state.plan.settings || {}), r = (set[state.region] = set[state.region] || {});
      if (v > 0) r[key] = v; else delete r[key];
      touched();
    }; };
    $("budget").addEventListener("change", setBudget("budget_bn_per_year"));
    $("landbudget").addEventListener("change", setBudget("land_budget_km2"));
    $("copy").addEventListener("click", function () {
      var done = function (ok) { $("copymsg").textContent = ok ? "Copied." : "Select the text and copy it by hand."; };
      try { navigator.clipboard.writeText($("plantext").value).then(function () { done(true); }, function () { done(false); }); } catch (e) { done(false); }
    });
    $("load").addEventListener("click", function () {
      try {
        var p = JSON.parse($("plantext").value), errs = E.validatePlan(p, D);
        if (errs.length) { $("copymsg").textContent = "Not loaded. " + errs[0]; return; }
        state.plan = p; state.starter = "custom"; $("copymsg").textContent = "Loaded."; render();
      } catch (e) { $("copymsg").textContent = "Not loaded. The text is not a valid plan file."; }
    });
    if (window.claude && window.claude.hot && window.claude.hot.snapshot) window.claude.hot.snapshot(function () { return state; });
    render();
  }
  if (window.claude && window.claude.hot && window.claude.hot.ready) window.claude.hot.ready(start);
  else start((window.claude && window.claude.hot && window.claude.hot.data) || null);
})();
