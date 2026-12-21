/* The page for yearly ceilings and the multiyear view. All numbers come from CEILING_DATA through CeilingEngine. */
(function () {
  "use strict";
  var D = window.CEILING_DATA, E = window.CeilingEngine;
  var CASES = [["easy", "Shorter"], ["mid", "Middle"], ["hard", "Longer"]];
  var NS = "http://www.w3.org/2000/svg";
  var state = null;

  function $(id) { return document.getElementById(id); }
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else if (k === "html") e.innerHTML = attrs[k]; else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]); else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]); });
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function s(tag, attrs, kids) {
    var e = document.createElementNS(NS, tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  function fmt(x, d) { return Number(x).toLocaleString("en-US", { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }); }
  function yr(x) { return Math.abs(x - Math.round(x)) < 0.005 ? String(Math.round(x)) : Number(x).toFixed(1); }
  function pill(basis) { return h("span", { class: "pill " + basis, text: basis }); }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function clear(e) { e.textContent = ""; return e; }

  function fresh() {
    var asks = {};
    D.levers.forEach(function (l) { asks[l.id] = D.meta.marked_years.map(function (y) { return { year: y, gw: Math.round(l.baseline_gw * 10) / 10 }; }); });
    var others = {}; D.pools.forEach(function (p) { others[p.id] = 0; });
    return {
      plan: { asks: asks, priority: D.levers.map(function (l) { return l.id; }), actions: [], others: others, assumptions: {} },
      c: "mid", mode: "forward", year: 2031, lever: "solar", rule: "fastest", sched: "latest", solution: null, preview: {}
    };
  }
  function LV(id) { return byId(D.levers, id || state.lever); }
  function askList() { return state.plan.asks[state.lever] || (state.plan.asks[state.lever] = []); }
  state = fresh();
  state.stage = null;

  // ---------------------------------------------------------------- controls
  function seg(el, opts, get, set) {
    clear(el);
    opts.forEach(function (o) {
      var b = h("button", { type: "button", text: o[1], "aria-pressed": String(get() === o[0]) });
      b.addEventListener("click", function () { set(o[0]); render(); });
      el.appendChild(b);
    });
  }

  function cap(year) { return E.ceiling(year, state.plan, D, state.c, state.lever); }
  function lockSvg(open) {
    var svg = s("svg", { viewBox: "0 0 24 24", "aria-hidden": "true" });
    svg.appendChild(s("rect", { x: 5, y: 11, width: 14, height: 9, rx: 2 }));
    svg.appendChild(s("path", { d: open ? "M8 11V8a4 4 0 0 1 7.5-2" : "M8 11V8a4 4 0 0 1 8 0v3" }));
    return svg;
  }
  function baseCeil(year) { return E.bare(year, state.plan, D, state.c, state.lever).value; }
  function snap(v) { return Math.round(v * 10) / 10; }

  // ---------------------------------------------------------------- asks (forward mode)
  function renderAsks() {
    var box = clear($("asks"));
    askList().slice().sort(function (a, b) { return a.year - b.year; }).forEach(function (a) {
      var c = cap(a.year), reach = E.reach(a.year, state.plan, D, state.c, state.lever).value;
      var max = Math.max(reach, c.value, a.gw);
      var over = a.gw > c.value + 0.05;
      var range = h("input", { type: "range", min: "0", max: String(snap(max + 0.05)), step: "0.1", value: String(Math.min(a.gw, max)), "aria-label": "GW built in " + a.year });
      var num = h("input", { type: "number", min: "0", step: "0.1", value: String(snap(a.gw)), "aria-label": "GW in " + a.year });
      function setGw(v) { a.gw = Math.max(0, Math.min(snap(v), snap(c.value))); render(); }
      range.addEventListener("input", function () { setGw(+range.value); });
      num.addEventListener("change", function () { var v = +num.value; if (v > c.value + 1e-6) { state.note = "The ceiling for " + a.year + " is " + fmt(c.value) + " GW. To ask for more, raise it."; } setGw(v); });
      var track = h("div", { class: "track" }, [
        h("div", { class: "reach", style: "width:" + (reach / max * 100) + "%" }), range,
        h("div", { class: "ceil", style: "left:calc(" + (c.value / max * 100) + "% )" })]);
      var meta = h("div", { class: "meta" }, [
        h("span", { text: "Ceiling " + fmt(c.value) + " GW, set by " + c.binding_name.toLowerCase() }),
        h("span", { text: "Could reach " + fmt(reach) + " GW" }),
        over ? h("span", { class: "warn", text: "Asks " + fmt(a.gw - c.value) + " GW above the ceiling" }) : null,
        (function () { var op = c.value > baseCeil(a.year) + 1e-6; var b = h("button", { class: "quiet lockbtn" + (op ? " open" : ""), type: "button", "aria-label": (op ? "Unlocked: " : "Locked: ") + a.year + ". Open the details of the ceiling", title: "Open the details of the ceiling for " + a.year, onclick: function () { state.year = a.year; state.stage = null; document.getElementById("colcard").scrollIntoView({ behavior: "smooth" }); render(); } }); b.appendChild(lockSvg(op)); b.appendChild(document.createTextNode(op ? "Opened" : "Locked")); return b; })(),
        a.year === 2027 || D.meta.marked_years.indexOf(a.year) >= 0 ? null : h("button", { class: "quiet", type: "button", text: "Remove", onclick: function () { state.plan.asks[state.lever] = askList().filter(function (x) { return x !== a; }); render(); } })]);
      box.appendChild(h("div", { class: "ask" + (over ? " over" : "") }, [h("span", { class: "yr", text: String(a.year) }), track, num, meta]));
    });
    if (state.note) { box.appendChild(h("div", { class: "err", text: state.note })); state.note = null; }
  }

  // ---------------------------------------------------------------- backward mode
  function renderSolution() {
    var out = clear($("solution")), sol = state.solution;
    if (!sol) return;
    var T = sol.target;
    var items = [];
    items.push(h("p", { text: "Target: " + fmt(T.gw) + " GW of " + LV(T.lever).name.toLowerCase() + " in " + T.year + ". With the plan as it is, the ceiling in " + T.year + " is " + fmt(sol.before.value) + " GW, set by " + sol.before.binding_name.toLowerCase() + "." }));
    if (sol.res.added.length) {
      var ul = h("ul");
      sol.res.added.forEach(function (a) {
        var act = byId(D.actions, a.action), L = act.lead[state.c];
        ul.appendChild(h("li", { text: (a.raised ? "Raise " : "Start ") + act.name + (a.amount ? " (" + a.amount + " " + act.amount.unit + ")" : "") + " in " + a.start + ". Lead time " + yr(L) + " years, so it lands in " + E.landYear(act, a.start, state.c) + (E.landYear(act, a.start, state.c) === T.year ? ", the target year." : ", " + (T.year - E.landYear(act, a.start, state.c)) + " year(s) before the target year.") }));
      });
      items.push(h("p", { class: "label", text: "What must start" })); items.push(ul);
    }
    if (sol.res.too_late.length) {
      var ul2 = h("ul");
      sol.res.too_late.forEach(function (t) {
        ul2.appendChild(h("li", { text: t.name + ": lead time " + yr(t.lead) + " years, so the latest start for " + T.year + " was " + yr(T.year - t.lead) + ", before the first plan year, " + t.first_year + "." }));
      });
      items.push(h("p", { class: "label", text: "Could not start in time" })); items.push(ul2);
    }
    items.push(h("p", { text: sol.res.met ? "With these actions the ceiling in " + T.year + " is " + fmt(sol.res.ceiling.value) + " GW, which reaches the target." : "With the actions that could start in time, the ceiling in " + T.year + " is " + fmt(sol.res.ceiling.value) + " GW, " + fmt(T.gw - sol.res.ceiling.value) + " GW short of the target. It is set by " + sol.res.ceiling.binding_name.toLowerCase() + ". " + (sol.res.note || "") }));
    items.push(h("div", { class: "row" }, [h("button", { type: "button", text: "Put these actions in the plan", onclick: function () {
      state.plan.actions = sol.res.plan.actions.map(function (e) { return Object.assign({}, e); });
      state.lever = T.lever;
      var ex = askList().filter(function (a) { return a.year === T.year; })[0];
      var allowed = snap(E.ceiling(T.year, state.plan, D, state.c, T.lever).value);
      if (ex) ex.gw = Math.min(T.gw, allowed); else askList().push({ year: T.year, gw: Math.min(T.gw, allowed) });
      state.mode = "forward"; state.year = T.year; state.solution = null; render();
    } })]));
    items.forEach(function (i) { out.appendChild(i); });
  }

  // ---------------------------------------------------------------- plan actions
  function renderActions() {
    var box = clear($("actions"));
    if (!state.plan.actions.length) box.appendChild(h("p", { class: "sub", text: "No easing actions yet. With none, every ceiling is set by its stage as it stands today. Add one from the stage list below, or use backward mode." }));
    state.plan.actions.forEach(function (e) {
      var act = byId(D.actions, e.action), st = byId(D.stages, act.stage);
      var start = h("input", { type: "number", min: String(D.meta.first_year), max: String(D.meta.last_year), value: String(e.start), "aria-label": "Start year" });
      start.addEventListener("change", function () { e.start = Math.max(D.meta.first_year, Math.min(D.meta.last_year, Math.round(+start.value))); render(); });
      var amount = null;
      if (act.amount) {
        amount = h("input", { type: "number", min: String(act.amount.min), max: String(act.amount.max), step: String(act.amount.step), value: String(E.amountOf(act, e)), "aria-label": act.amount.unit });
        amount.addEventListener("change", function () { e.amount = Math.max(act.amount.min, Math.min(act.amount.max, +amount.value)); render(); });
      }
      var ly = E.landYear(act, e.start, state.c);
      box.appendChild(h("div", { class: "action" }, [
        h("div", { class: "top" }, [h("strong", { text: act.name }), h("button", { class: "quiet", type: "button", text: "Remove", onclick: function () { state.plan.actions = state.plan.actions.filter(function (x) { return x !== e; }); render(); } })]),
        h("div", { class: "hint", text: "Eases: " + st.name.toLowerCase().replace(" (shared)", "") + (st.scope === "pool" ? " (shared by every lever)" : "") + ". Lands in " + (ly > D.meta.last_year ? "after " + D.meta.last_year : ly) + " (" + yr(act.lead[state.c]) + " years after the start)." }),
        h("div", { class: "nums", style: "grid-template-columns: repeat(2, minmax(0,1fr))" }, [
          h("label", { class: "field" }, [h("span", { text: "Start year" }), start]),
          amount ? h("label", { class: "field" }, [h("span", { text: "Amount (" + act.amount.unit + ")" }), amount]) : null])]));
    });
    var c = E.costs(state.plan, D);
    $("costnote").textContent = state.plan.actions.length ? "Cost where a figure was found: " + fmt(c.known_musd, 0) + " million USD (" + (c.unknown.length ? "no figure found for " + c.unknown.join("; ").toLowerCase() : "all actions have a figure") + "). Costs are not added to any other number here." : "";
  }

  // ---------------------------------------------------------------- charts
  function niceMax(v) { var p = Math.pow(10, Math.floor(Math.log10(v))); var m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; }

  function stepPath(xs, ys, x0, x1) {
    var d = "";
    ys.forEach(function (y, i) { d += (i ? " V" + y : "M" + xs[i] + "," + y) + " H" + (i + 1 < xs.length ? xs[i + 1] : x1); });
    return d;
  }

  function renderCeil() {
    var yrs = E.years(D), W = 760, H = 330, m = { l: 48, r: 118, t: 14, b: 34 };
    var runs = E.runAll(state.plan, D, state.lever), lv = LV();
    if (runs.errors.length) { clear($("ceilchart")).appendChild(h("div", { class: "err", text: runs.errors.join(" ") })); return; }
    var mid = runs.cases.mid, hard = runs.cases.hard, easy = runs.cases.easy;
    var reachS = yrs.map(function (y) { return E.reach(y, state.plan, D, state.c, state.lever).value; });
    var asks = E.askSeries(state.plan, D, state.lever);
    var top = Math.max.apply(null, reachS.concat(asks ? asks.map(function (a) { return a.gw; }) : [0], [lv.baseline_gw]));
    var ymax = niceMax(top * 1.05);
    var x = function (y) { return m.l + (y - yrs[0]) / (yrs.length) * (W - m.l - m.r); };
    var yy = function (v) { return H - m.b - v / ymax * (H - m.t - m.b); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Yearly ceiling for " + lv.name + ", 2027 to 2040, with the plan's asks" });
    for (var g = 0; g <= 4; g++) {
      var v = ymax * g / 4;
      svg.appendChild(s("line", { x1: m.l, x2: W - m.r, y1: yy(v), y2: yy(v), stroke: "var(--grid)" }));
      svg.appendChild(s("text", { x: m.l - 6, y: yy(v) + 4, "text-anchor": "end", text: fmt(v, v % 1 ? 1 : 0) }));
    }
    svg.appendChild(s("text", { x: m.l, y: 10, text: "GW a year (AC)" }));
    yrs.forEach(function (y, i) { if (i % 2 === 0 || yrs.length < 9) svg.appendChild(s("text", { x: x(y) + (W - m.l - m.r) / yrs.length / 2, y: H - m.b + 16, "text-anchor": "middle", text: String(y) })); });
    var xs = yrs.map(x), x1 = W - m.r;
    // band between the shorter and longer lead-time cases
    var lo = yrs.map(function (y, i) { return Math.min(hard[i].value, easy[i].value, mid[i].value); }), hi = yrs.map(function (y, i) { return Math.max(hard[i].value, easy[i].value, mid[i].value); });
    var pts = "";
    yrs.forEach(function (y, i) { pts += xs[i] + "," + yy(hi[i]) + " " + (i + 1 < yrs.length ? xs[i + 1] : x1) + "," + yy(hi[i]) + " "; });
    for (var i = yrs.length - 1; i >= 0; i--) pts += (i + 1 < yrs.length ? xs[i + 1] : x1) + "," + yy(lo[i]) + " " + xs[i] + "," + yy(lo[i]) + " ";
    svg.appendChild(s("polygon", { points: pts, fill: "var(--accent-soft)" }));
    svg.appendChild(s("path", { d: stepPath(xs, reachS.map(yy), xs[0], x1), fill: "none", stroke: "var(--axis)", "stroke-dasharray": "5 4", "stroke-width": 1.5 }));
    svg.appendChild(s("path", { d: stepPath(xs, mid.map(function (r) { return yy(r.value); }), xs[0], x1), fill: "none", stroke: "var(--s1)", "stroke-width": 2.5 }));
    // the 2025 count as a reference line
    svg.appendChild(s("line", { x1: m.l, x2: x1, y1: yy(lv.baseline_gw), y2: yy(lv.baseline_gw), stroke: "var(--muted)", "stroke-dasharray": "2 3" }));
    svg.appendChild(s("text", { x: m.l + 4, y: yy(lv.baseline_gw) + 14, text: "2025 count " + fmt(lv.baseline_gw) }));
    svg.appendChild(s("text", { x: x1 + 6, y: yy(mid[mid.length - 1].value) - 6, fill: "var(--s1)", style: "fill:var(--s1);font-weight:600", text: "Ceiling " + fmt(mid[mid.length - 1].value) }));
    svg.appendChild(s("text", { x: x1 + 6, y: yy(reachS[reachS.length - 1]) - 4, text: "Could reach " + fmt(reachS[reachS.length - 1]) }));
    // landing marks along the axis
    state.plan.actions.forEach(function (e) {
      var act = byId(D.actions, e.action), ly = E.landYear(act, e.start, state.c);
      if (ly > D.meta.last_year) return;
      svg.appendChild(s("path", { d: "M" + x(ly) + "," + (H - m.b) + " l-5,9 h10 z", fill: "var(--s4)" }, []));
      var t = s("title", { text: act.name + " lands in " + ly }); svg.lastChild.appendChild(t);
    });
    if (asks) {
      var d = ""; asks.forEach(function (a, i) { d += (i ? "L" : "M") + (xs[i] + (W - m.l - m.r) / yrs.length / 2) + "," + yy(a.gw); });
      svg.appendChild(s("path", { d: d, fill: "none", stroke: "var(--s2)", "stroke-width": 2 }));
      askList().forEach(function (a) { svg.appendChild(s("circle", { cx: x(a.year) + (W - m.l - m.r) / yrs.length / 2, cy: yy(a.gw), r: 4.5, fill: "var(--s2)", stroke: "var(--card)", "stroke-width": 1.5 })); });
      svg.appendChild(s("text", { x: x1 + 6, y: yy(asks[asks.length - 1].gw) + 8, style: "fill:var(--s2);font-weight:600", text: "Asked " + fmt(asks[asks.length - 1].gw) }));
    }
    // selected year
    var sx = x(state.year) + (W - m.l - m.r) / yrs.length / 2;
    svg.appendChild(s("line", { x1: sx, x2: sx, y1: m.t, y2: H - m.b, stroke: "var(--ink)", "stroke-opacity": .35, "stroke-width": 1 }));
    yrs.forEach(function (y) {
      var r = s("rect", { x: x(y), y: m.t, width: (W - m.l - m.r) / yrs.length, height: H - m.t - m.b, fill: "transparent", style: "cursor:pointer" });
      r.addEventListener("click", function () { state.year = y; render(); });
      r.appendChild(s("title", { text: y + ": ceiling " + fmt(mid[y - yrs[0]].value) + " GW (middle lead times)" }));
      svg.appendChild(r);
    });
    clear($("ceilchart")).appendChild(svg);
    clear($("ceillegend"));
    [["var(--s1)", "Ceiling, middle lead times", "line"], ["var(--accent-soft)", "Range from shorter to longer lead times", "box"], ["var(--axis)", "Most it could reach if every action started in 2027", "dash"], ["var(--s2)", "What the plan asks", "line"], ["var(--s4)", "An easing action lands", "tri"]].forEach(function (k) {
      var sw = k[2] === "box" ? h("i", { class: "swatch", style: "background:" + k[0] + ";border:1px solid var(--axis)" }) : k[2] === "tri" ? h("i", { class: "swatch", style: "background:" + k[0] + ";clip-path:polygon(50% 0,0 100%,100% 100%)" }) : h("i", { class: k[2] === "dash" ? "key-dash" : "key-line", style: "border-color:" + k[0] });
      $("ceillegend").appendChild(h("span", {}, [sw, k[1]]));
    });
    $("ceilnote").textContent = "Click a year to see its stages. The ceiling is modeled from the stage figures below; the dotted 2025 line is the count (see the sources below). Where the asked line sits above the ceiling line, the plan asks for more than its stages allow.";
  }



  // ---------------------------------------------------------------- careers: the work behind a stage
  var CAREER_FIELDS = [["jobs", "Employed"], ["growth", "Outlook"], ["openings", "Openings"], ["pay", "Pay"], ["time", "Time to qualify"], ["paid_training", "Paid training"], ["gap", "Where people are short"]];
  function careersBlock(st, open) {
    var wrap = h("details", open ? { open: "" } : {}, [h("summary", { text: "Where people are needed: the work behind this stage (" + st.careers.length + ")" })]);
    var body = h("div", { class: "body" });
    body.appendChild(h("p", { class: "small", text: "Every stage is work that people do. These are paths into that work, shown side by side. The page does not say which suits you. Figures are US, labeled as the source labels them; \"no figure yet\" means none was found." }));
    st.careers.forEach(function (c) {
      var kv = h("dl", { class: "kv" });
      CAREER_FIELDS.forEach(function (f) {
        var v = c[f[0]];
        kv.appendChild(h("dt", { text: f[1] }));
        var dd = h("dd", {});
        if (!v) dd.appendChild(h("span", { class: "small", text: "no figure yet" }));
        else {
          dd.appendChild(document.createTextNode(v.text + " "));
          v.ids.forEach(function (id) { var fg = D.figures[id]; dd.appendChild(pill(fg.basis)); dd.appendChild(document.createTextNode(" ")); dd.appendChild(h("a", { class: "small", href: fg.url, text: fg.who.split(",")[0], target: "_blank", rel: "noopener", title: fg.who + ", " + fg.published + ". " + fg.doesnt_settle })); dd.appendChild(document.createTextNode(" ")); });
        }
        kv.appendChild(dd);
      });
      var dur = h("ul", { class: "small", style: "margin:0" });
      c.durability.forEach(function (d) { var li = h("li", {}); li.appendChild(document.createTextNode(d.text + " ")); d.ids.forEach(function (id) { var fg = D.figures[id]; li.appendChild(pill(fg.basis)); li.appendChild(document.createTextNode(" ")); li.appendChild(h("a", { href: fg.url, text: fg.who.split(",")[0], target: "_blank", rel: "noopener", title: fg.who + ", " + fg.published + ". " + fg.doesnt_settle })); li.appendChild(document.createTextNode(" ")); }); dur.appendChild(li); });
      kv.appendChild(h("dt", { text: "How long it stays needed" })); kv.appendChild(h("dd", {}, [dur]));
      body.appendChild(h("div", { class: "acard" }, [h("div", {}, [h("strong", { text: c.role }), h("span", { class: "pill", style: "margin-left:8px", text: c.kind })]), h("div", { class: "small", text: c.work + " (this project's description, not a sourced figure)" }), kv]));
    });
    wrap.appendChild(body);
    return wrap;
  }

  // ---------------------------------------------------------------- columns: year > stages > easing actions
  function renderColumns() {
    var Y = state.year, cur = cap(Y), box = clear($("cols"));
    var rows = cur.stages.slice().sort(function (a, b) { return a.cap - b.cap; });
    var pinch = rows[0].id, next = rows[1] && rows[1].cap > rows[0].cap + 1e-9 ? rows[1].id : (rows[1] ? rows[1].id : null);
    if (!state.stage || !cur.stages.some(function (r) { return r.id === state.stage; })) state.stage = pinch;
    $("colh").textContent = "Open the ceiling: " + LV().name.toLowerCase() + ", " + Y;
    var reach = E.reach(Y, state.plan, D, state.c, state.lever).value, op = cur.value > baseCeil(Y) + 1e-6;
    var ask = E.askSeries(state.plan, D, state.lever);
    var askNow = ask ? ask[Y - D.meta.first_year].gw : null;
    // column 1
    var c1 = h("div", {}, [h("h3", { text: "1 · The lever and year" }), h("div", { class: "small", text: LV().name }), h("div", { style: "font-family:var(--display);font-size:1.6rem;font-weight:600", text: String(Y) }),
      h("div", { class: "kv" }, []), h("div", { text: "Ceiling " + fmt(cur.value) + " GW a year" }), h("div", { class: "small", text: "Most it could reach with every action started in " + D.meta.first_year + ": " + fmt(reach) + " GW" }),
      askNow != null ? h("div", { class: "small", text: "The plan asks " + fmt(askNow) + " GW" }) : null]);
    var lk = h("div", { class: "lockbtn" + (op ? " open" : ""), style: "border:1px solid var(--line);align-self:flex-start" }); lk.appendChild(lockSvg(op)); lk.appendChild(document.createTextNode(op ? "Opened by actions in the plan" : "Locked at today's stages")); c1.appendChild(lk);
    box.appendChild(c1);
    // column 2: all stages on one scale
    var max = niceMax(Math.max.apply(null, rows.map(function (r) { return r.cap; })) * 1.05);
    var c2 = h("div", {}, [h("h3", { text: "2 · The stages, one scale (GW a year)" })]);
    cur.stages.forEach(function (r) {
      var st = byId(D.stages, r.id), isP = r.id === pinch, isN = r.id === next, assumed = st.multiple.basis === "assumed";
      var n = state.plan.actions.filter(function (e) { return byId(D.actions, e.action).stage === r.id; }).length;
      var svg = s("svg", { viewBox: "0 0 100 14", preserveAspectRatio: "none", "aria-hidden": "true" });
      svg.appendChild(s("rect", { x: 0, y: 0, width: 100, height: 14, fill: "var(--grid)" }));
      svg.appendChild(s("rect", { x: 0, y: 1, width: Math.max(.5, r.cap / max * 100), height: 12, fill: isP ? "var(--s2)" : "var(--s1)", "fill-opacity": isP ? 1 : (isN ? .55 : .3) }));
      if (assumed) svg.appendChild(s("rect", { x: 0, y: 1, width: Math.max(.5, r.cap / max * 100), height: 12, fill: "url(#hatch-assumed)" }));
      svg.appendChild(s("line", { x1: cur.value / max * 100, x2: cur.value / max * 100, y1: 0, y2: 14, stroke: "var(--ink)", "stroke-width": .6, "vector-effect": "non-scaling-stroke" }));
      var b = h("button", { type: "button", class: "srow", "aria-pressed": String(r.id === state.stage), onclick: function () { state.stage = r.id; render(); } }, [
        h("div", { class: "top" }, [h("span", { text: r.name.replace(" (shared)", "") + (r.shared ? " · shared" : "") }), h("span", { text: fmt(r.cap) })]),
        svg,
        h("div", { class: "top" }, [h("span", { class: "tag" + (isP ? "" : " next"), text: isP ? "Pinch point" : isN ? "Next pinch, after this is eased" : "" }), h("span", { class: "small", text: (r.shared ? "left for this lever · " : "") + (assumed ? "placeholder" : st.multiple.basis) + (n ? " · " + n + " action" + (n > 1 ? "s" : "") + " in plan" : "") })])]);
      c2.appendChild(b);
    });
    c2.appendChild(h("div", { class: "small", text: "Shared stages show what is left for this lever after the levers ahead of it in the priority order take what they ask. The dark line marks the ceiling. Hatched bars rest on a placeholder." }));
    box.appendChild(c2);
    // column 3: actions for the selected stage
    var st = byId(D.stages, state.stage), acts = D.actions.filter(function (a) { return a.stage === st.id; });
    var c3 = h("div", {}, [h("h3", { text: "3 · What can ease " + st.name.toLowerCase().replace(" (shared)", "") + ", and who does the work" })]);
    if (st.id !== pinch) c3.appendChild(h("div", { class: "mode-note", text: st.name.replace(" (shared)", "") + " is not the pinch point for " + LV().name.toLowerCase() + " in " + Y + ". Easing it changes this ceiling only after " + byId(D.stages, pinch).name.replace(" (shared)", "").toLowerCase() + " is eased." + (st.scope === "pool" ? " It does help the other levers that use it." : "") }));
    if (!acts.length) c3.appendChild(h("p", { class: "sub", text: st.id === "factories" ? "No easing action is offered: world factory capacity is about " + fmt(st.multiple.value, 1) + " times what was shipped in 2025 (counted)." : "No easing action is defined for this stage." }));
    acts.forEach(function (a) {
      var inPlan = state.plan.actions.filter(function (e) { return e.action === a.id; })[0];
      var pv = state.preview[a.id] || (state.preview[a.id] = { start: D.meta.first_year, amount: a.amount ? a.amount.default : null });
      var startY = inPlan ? inPlan.start : pv.start, amt = a.amount ? (inPlan ? E.amountOf(a, inPlan) : pv.amount) : null;
      var fw = E.forward(state.plan, D, state.c, state.lever, a.id, startY, amt), row = fw.rows[Y - D.meta.first_year];
      var land = fw.lands, lands = land > D.meta.last_year ? "after " + D.meta.last_year : String(land);
      var pm = h("button", { type: "button", class: "pm", "aria-label": (inPlan ? "Take out " : "Put in the plan: ") + a.name, title: inPlan ? "Take out of the plan" : "Put in the plan", text: inPlan ? "−" : "+", onclick: function () {
        if (inPlan) state.plan.actions = state.plan.actions.filter(function (e) { return e !== inPlan; }); else state.plan.actions.push({ action: a.id, start: pv.start, amount: a.amount ? pv.amount : null });
        state.stage = null; render(); } });
      var start = h("input", { type: "number", min: String(D.meta.first_year), max: String(D.meta.last_year), value: String(startY), style: "width:80px", "aria-label": "Start year" });
      start.addEventListener("change", function () { var v = Math.max(D.meta.first_year, Math.min(D.meta.last_year, Math.round(+start.value))); if (inPlan) inPlan.start = v; else pv.start = v; render(); });
      var amount = null;
      if (a.amount) { amount = h("input", { type: "number", min: String(a.amount.min), max: String(a.amount.max), step: String(a.amount.step), value: String(amt), style: "width:80px", "aria-label": a.amount.unit }); amount.addEventListener("change", function () { var v = Math.max(a.amount.min, Math.min(a.amount.max, +amount.value)); if (inPlan) inPlan.amount = v; else pv.amount = v; render(); }); }
      var ef = a.effect, efTxt = ef.type === "factor" ? "×" + fmt(ef.value, 2) + " on the stage" : ef.type === "add" ? "+" + fmt(ef.value) + " GW a year" : "+" + fmt(ef.per_unit, 4) + " GW a year per " + ef.unit;
      var result = land > Y ? "Lands in " + lands + ", after " + Y + ": no change to " + Y + "." : (row.after > row.before + 1e-6 ? "Ceiling in " + Y + ": " + fmt(row.before) + " to " + fmt(row.after) + " GW." + (row.binding_after !== row.binding_before ? " The pinch moves to " + byId(D.stages, row.binding_after).name.toLowerCase() + "." : "") : "Lands in " + lands + ". No change to the " + Y + " ceiling: another stage binds.");
      var lk = h("span", { class: "lockbtn" + (land <= Y && row.after > row.before + 1e-6 || (inPlan && land <= Y) ? " open" : "") }); lk.appendChild(lockSvg(land <= Y));
      c3.appendChild(h("div", { class: "acard" + (inPlan ? " on" : "") }, [
        h("div", { class: "hd" }, [h("div", {}, [h("strong", { text: a.name }), h("div", { class: "small", text: a.what })]), pm]),
        h("div", {}, [document.createTextNode("Effect " + efTxt + " "), pill(ef.basis), document.createTextNode(" · lead time " + yr(a.lead[state.c]) + " years "), pill(a.lead.basis)]),
        h("div", { class: "small", text: a.cost ? "Cost: " + (a.cost.musd != null ? fmt(a.cost.musd, 0) + " million USD" : fmt(a.cost.musd_per_unit, 2) + " million USD per " + a.amount.unit) + " (" + a.cost.basis + ")" : "Cost: no figure found" }),
        h("div", { class: "row" }, [h("label", { class: "field", style: "flex-direction:row;gap:6px;align-items:center" }, [h("span", { text: "Start" }), start]), amount ? h("label", { class: "field", style: "flex-direction:row;gap:6px;align-items:center" }, [h("span", { text: a.amount.unit }), amount]) : null]),
        h("div", { class: "fwd" }, [lk, document.createTextNode(" " + result)]),
        a.side ? h("div", { class: "small", text: a.side }) : null]));
    });
    c3.appendChild(careersBlock(st, true));
    box.appendChild(c3);
  }

  function renderStages() {
    var rows = cap(state.year).stages, W = 760, rowH = 34, H = rows.length * rowH + 30, m = { l: 190, r: 70, t: 6 };
    var cv = cap(state.year).value;
    var ymax = niceMax(Math.max.apply(null, rows.map(function (r) { return r.cap; })) * 1.05);
    var x = function (v) { return m.l + v / ymax * (W - m.l - m.r); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Capacity of each stage in " + state.year });
    var defs = s("defs", {}, [s("pattern", { id: "hatch-assumed", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, [s("rect", { width: 6, height: 6, fill: "var(--s1)", "fill-opacity": .25 }), s("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "var(--s1)", "stroke-width": 2 })])]);
    svg.appendChild(defs);
    rows.forEach(function (r, i) {
      var st = byId(D.stages, r.id), y = m.t + i * rowH, bind = r.id === cap(state.year).binding;
      svg.appendChild(s("text", { x: m.l - 8, y: y + 17, "text-anchor": "end", style: bind ? "font-weight:600;fill:var(--ink)" : "", text: r.name }));
      var isAssumed = st.multiple.basis === "assumed" && !(r.id === "connection");
      svg.appendChild(s("rect", { x: m.l, y: y + 4, width: Math.max(1, x(r.cap) - m.l), height: 20, rx: 3, fill: isAssumed ? "url(#hatch-assumed)" : "var(--s1)", "fill-opacity": isAssumed ? 1 : (bind ? 1 : .55), stroke: "var(--s1)" }));
      svg.appendChild(s("text", { x: x(r.cap) + 6, y: y + 18, text: fmt(r.cap) + (r.others_share > 0 ? " (after " + Math.round(r.others_share * 100) + "% to other uses)" : "") + (bind ? "  tightest" : "") }));
    });
    svg.appendChild(s("line", { x1: x(cv), x2: x(cv), y1: m.t, y2: H - 22, stroke: "var(--s2)", "stroke-width": 2, "stroke-dasharray": "4 3" }));
    svg.appendChild(s("text", { x: x(cv), y: H - 8, "text-anchor": "middle", style: "fill:var(--s2);font-weight:600", text: "ceiling " + fmt(cv) + " GW" }));
    $("stagesh").textContent = "The stages in " + state.year;
    clear($("stagechart")).appendChild(svg);
  }

  function renderTimeline() {
    var T = state.mode === "backward" && state.solution ? state.solution.target : { lever: state.lever, year: state.year, gw: null };
    var plan = state.mode === "backward" && state.solution ? state.solution.res.plan : state.plan;
    var rows = E.startBy(T, plan, D, state.c), first = D.meta.first_year;
    var minL = Math.min.apply(null, rows.filter(function (r) { return r.kind === "project" && !r.unknown; }).map(function (r) { return r.start_by; }).concat([first - 1]));
    var x0 = Math.floor(minL) - 0, x1 = T.year + 1, W = 760, rowH = 28, m = { l: 230, r: 16, t: 20 }, H = m.t + rows.length * rowH + 28;
    var x = function (v) { return m.l + (v - x0) / (x1 - x0) * (W - m.l - m.r); };
    var svg = s("svg", { viewBox: "0 0 " + W + " " + H, role: "img", "aria-label": "Start-by timeline for " + T.year });
    svg.appendChild(s("defs", {}, [s("pattern", { id: "hatch-late", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, [s("rect", { width: 6, height: 6, fill: "var(--note-soft)" }), s("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "var(--note)", "stroke-width": 2 })])]));
    for (var y = x0; y <= x1; y++) {
      svg.appendChild(s("line", { x1: x(y), x2: x(y), y1: m.t, y2: H - 22, stroke: "var(--grid)" }));
      if ((y - x0) % (x1 - x0 > 12 ? 2 : 1) === 0) svg.appendChild(s("text", { x: x(y), y: H - 8, "text-anchor": "middle", text: String(y) }));
    }
    svg.appendChild(s("line", { x1: x(first), x2: x(first), y1: m.t - 4, y2: H - 22, stroke: "var(--ink)", "stroke-width": 1.5 }));
    svg.appendChild(s("text", { x: x(first) + 4, y: 12, text: "first plan year " + first }));
    svg.appendChild(s("line", { x1: x(T.year), x2: x(T.year), y1: m.t - 4, y2: H - 22, stroke: "var(--s2)", "stroke-width": 2 }));
    svg.appendChild(s("text", { x: x(T.year) - 4, y: 12, "text-anchor": "end", style: "fill:var(--s2);font-weight:600", text: "target " + T.year }));
    rows.forEach(function (r, i) {
      var yy = m.t + i * rowH;
      var label = (r.kind === "project" ? "New project: " : "Easing: ") + r.name;
      svg.appendChild(s("text", { x: m.l - 8, y: yy + 17, "text-anchor": "end", style: r.critical ? "font-weight:600;fill:var(--ink)" : "", text: label.length > 36 ? label.slice(0, 35) + "…" : label }, [s("title", { text: label })]));
      if (r.unknown) { svg.appendChild(s("text", { x: m.l + 6, y: yy + 17, text: "lead time unknown: no figure found" })); return; }
      if (r.kind === "project") {
        var a = Math.max(r.start_by, x0), mid = Math.max(r.start_by, first);
        if (r.start_by < first) svg.appendChild(s("rect", { x: x(a), y: yy + 5, width: Math.max(1, x(first) - x(a)), height: 16, fill: "url(#hatch-late)", stroke: "var(--note)" }));
        svg.appendChild(s("rect", { x: x(mid), y: yy + 5, width: Math.max(1, x(T.year) - x(mid)), height: 16, fill: "var(--s1)", "fill-opacity": r.critical ? 1 : .5 }));
        svg.appendChild(s("text", { x: x(T.year) - 4, y: yy + 17, "text-anchor": "end", style: "fill:#fff", text: "" }));
        var txt = "start by " + yr(r.start_by) + (r.too_late ? ": " + yr(first - r.start_by) + " years before the first plan year" : "");
        svg.appendChild(s("title", { text: r.name + ": lead " + yr(r.lead) + " years; " + txt }));
        if (r.critical) svg.appendChild(s("text", { x: x(first) + 5, y: yy + 17, style: "fill:#fff;font-weight:600;font-size:10.5px", text: txt }));
      } else {
        svg.appendChild(s("rect", { x: x(r.start), y: yy + 5, width: Math.max(1, x(Math.min(r.lands, x1 + 3)) - x(r.start)), height: 16, fill: r.lands_by_target ? "var(--s4)" : "var(--note-soft)", stroke: r.lands_by_target ? "var(--s4)" : "var(--note)", "stroke-dasharray": r.lands_by_target ? "" : "3 2" }));
        svg.appendChild(s("text", { x: x(r.start) + 4, y: yy + 17, style: "font-size:10.5px", text: "start " + r.start + ", lands " + r.lands + (r.lands_by_target ? "" : ": after the target") }));
      }
    });
    clear($("timeline")).appendChild(svg);
    $("tlh").textContent = "Start-by timeline for " + T.year;
    $("tlnote").textContent = "Each project step is a bar that must begin its lead time before " + T.year + ". Where the bar reaches back before " + first + ", the hatched part is time that has already passed. The heavier bar is the longest chain. Easing actions in the plan show when each starts and lands. These are medians and averages: a project already in motion is not bound by them.";
    var lg = clear($("tllegend"));
    [["var(--s1)", "Time a new project needs"], ["var(--note)", "Before the first plan year"], ["var(--s4)", "Easing action, start to landing"]].forEach(function (k) { lg.appendChild(h("span", {}, [h("i", { class: "swatch", style: "background:" + k[0] }), k[1]])); });
  }

  // ---------------------------------------------------------------- stage cards
  function renderStageCards() {
    var box = clear($("stagecards")), cur = cap(state.year), bind = cur.binding;
    var order = D.stages.slice().sort(function (a, b) { return (a.scope === "pool" ? 0 : 1) - (b.scope === "pool" ? 0 : 1); });
    order.forEach(function (st) {
      var row = cur.stages.filter(function (r) { return r.id === st.id; })[0];
      var card = h("div", { class: "stagecard" + (st.id === bind ? " binding" : "") });
      var scopeTxt = st.scope === "pool" ? "shared by " + D.levers.filter(function (l) { return st.use[l.id] != null; }).map(function (l) { return l.name.toLowerCase(); }).join(", ") : "only " + LV(st.lever).name.toLowerCase();
      card.appendChild(h("h3", {}, [h("span", { text: st.name.replace(" (shared)", "") }), pill(st.multiple.basis), h("span", { class: "label", text: scopeTxt + (row ? " · " + fmt(row.cap) + " GW left for " + LV().name.toLowerCase() + " in " + state.year + (st.id === bind ? ", the tightest" : "") : "") })]));
      var kv = h("dl", { class: "kv" });
      function add(k, v) { kv.appendChild(h("dt", { text: k })); kv.appendChild(h("dd", {}, Array.isArray(v) ? v : [v])); }
      var multTxt = st.multiple.value === 1 && st.multiple.basis === "counted" ? "the 2025 count" : (st.multiple.basis === "assumed" ? fmt(multOf(st), 2) + " times the 2025 count (placeholder)" : fmt(st.multiple.value, 2) + " times the 2025 count");
      add("Starting capacity", fmt(st.floor * multOf(st)) + " " + st.unit + ": " + multTxt + (st.scope === "pool" ? " (the 2025 additions of all levers added up)" : "") + ". " + st.multiple.how);
      if (st.growth.value) add("Yearly growth", fmt(st.growth.value * 100, 2) + "% (" + st.growth.basis + "). " + st.growth.how);
      add("Lead time for a new project", st.project_lead ? [document.createTextNode(["shorter " + yr(st.project_lead.easy), "middle " + yr(st.project_lead.mid), "longer " + yr(st.project_lead.hard)].join(" · ") + " years "), pill(st.project_lead.basis), document.createTextNode(" " + st.project_lead.how)] : "Unknown: no figure found.");
      card.appendChild(kv);
      var ev = h("details", {}, [h("summary", { text: "Evidence (" + st.evidence.length + ")" })]);
      var evb = h("div", { class: "body" });
      st.evidence.forEach(function (e) {
        var f = D.figures[e[1]], val = Array.isArray(f.value) ? f.value.join(" and ") : f.value;
        evb.appendChild(h("div", {}, [h("div", {}, [document.createTextNode(e[0] + ": " + val + " "), pill(f.basis)]), h("div", { class: "how" }, [document.createTextNode(f.who + ", " + f.published + ". " + f.doesnt_settle + " "), h("a", { href: f.url, text: "source", target: "_blank", rel: "noopener" })])]));
      });
      ev.appendChild(evb); card.appendChild(ev);
      var acts = D.actions.filter(function (a) { return a.stage === st.id; });
      if (!acts.length) card.appendChild(h("p", { class: "sub", text: st.id === "solar_factories" ? "No easing action is offered. At about " + fmt(st.multiple.value, 1) + " times the 2025 count this stage is not the tight one; module factories world-wide could make more than twice what was shipped." : "No easing action is defined for this stage. Someone who works in it can open it." }));
      acts.forEach(function (a) { card.appendChild(actionBlock(a)); });
      card.appendChild(careersBlock(st, false));
      box.appendChild(card);
    });
  }
  function multOf(st) { var o = state.plan.assumptions[st.id]; return o != null && st.multiple.basis === "assumed" ? o : st.multiple.value; }

  function actionBlock(a) {
    var inPlan = state.plan.actions.filter(function (e) { return e.action === a.id; })[0];
    var pv = state.preview[a.id] || (state.preview[a.id] = { start: D.meta.first_year, amount: a.amount ? a.amount.default : null });
    var box = h("div", { class: "act" });
    box.appendChild(h("strong", { text: a.name }));
    box.appendChild(h("div", { text: a.what }));
    var kv = h("dl", { class: "kv" });
    function add(k, v) { kv.appendChild(h("dt", { text: k })); kv.appendChild(h("dd", {}, v)); }
    var ef = a.effect, efTxt = ef.type === "factor" ? "Multiplies the stage's capacity by " + fmt(ef.value, 2) : ef.type === "add" ? "Adds " + fmt(ef.value) + " GW a year" : "Adds " + fmt(ef.per_unit, 4) + " GW a year per " + ef.unit.replace(/^thousand /, "thousand ");
    add("Effect", [document.createTextNode(efTxt + " "), pill(ef.basis), document.createTextNode(" " + ef.how)]);
    add("Lead time", [document.createTextNode("shorter " + yr(a.lead.easy) + " · middle " + yr(a.lead.mid) + " · longer " + yr(a.lead.hard) + " years "), pill(a.lead.basis), document.createTextNode(" " + a.lead.how)]);
    var costTxt = a.cost ? (a.cost.musd != null ? fmt(a.cost.musd, 0) + " million USD " : fmt(a.cost.musd_per_unit, 2) + " million USD per " + (a.amount ? a.amount.unit : "unit") + " ") : "";
    add("Cost", a.cost ? [document.createTextNode(costTxt), pill(a.cost.basis), document.createTextNode(" " + a.cost.how)] : [document.createTextNode("No figure found.")]);
    if (a.amount) add("Largest amount", [document.createTextNode(a.amount.cap_how)]);
    if (a.side) add("Also", [document.createTextNode(a.side)]);
    box.appendChild(kv);
    // preview and add
    var start = h("input", { type: "number", min: String(D.meta.first_year), max: String(D.meta.last_year), value: String(inPlan ? inPlan.start : pv.start), style: "width:90px", "aria-label": "Start year for " + a.name });
    var amt = a.amount ? h("input", { type: "number", min: String(a.amount.min), max: String(a.amount.max), step: String(a.amount.step), value: String(pv.amount), style: "width:90px", "aria-label": a.amount.unit }) : null;
    start.addEventListener("change", function () { pv.start = Math.round(+start.value); render(); });
    if (amt) amt.addEventListener("change", function () { pv.amount = +amt.value; render(); });
    var stg = byId(D.stages, a.stage), fl = stg.scope === "lever" ? stg.lever : state.lever;
    var fw = E.forward(state.plan, D, state.c, fl, a.id, inPlan ? inPlan.start : pv.start, a.amount ? (inPlan ? E.amountOf(a, inPlan) : pv.amount) : null);
    var marked = D.meta.marked_years.map(function (y) { var r = fw.rows.filter(function (q) { return q.year === y; })[0]; return y + ": " + fmt(r.before) + " to " + fmt(r.after); });
    box.appendChild(h("div", { class: "fwd", text: (inPlan ? "In the plan. " : "If started in " + (inPlan ? inPlan.start : pv.start) + ": ") + "lands in " + (fw.lands > D.meta.last_year ? "after " + D.meta.last_year : fw.lands) + ". Ceiling for " + LV(fl).name.toLowerCase() + ", " + marked.join("; ") + " GW. A stage that is not the tightest changes nothing until the tighter ones are eased." }));
    box.appendChild(h("div", { class: "row" }, [
      h("label", { class: "field", style: "flex-direction:row;gap:6px;align-items:center" }, [h("span", { text: "Start year" }), start]),
      amt ? h("label", { class: "field", style: "flex-direction:row;gap:6px;align-items:center" }, [h("span", { text: a.amount.unit }), amt]) : null,
      inPlan ? h("button", { class: "quiet", type: "button", text: "Take out of the plan", onclick: function () { state.plan.actions = state.plan.actions.filter(function (e) { return e !== inPlan; }); render(); } })
        : h("button", { type: "button", text: "Put in the plan", onclick: function () { state.plan.actions.push({ action: a.id, start: pv.start, amount: a.amount ? pv.amount : null }); render(); } })]));
    return box;
  }

  // ---------------------------------------------------------------- pools, assumptions, gaps, figures
  function renderPools() {
    var box = clear($("pools"));
    // priority
    var pr = h("div", { class: "stagecard" }, [h("h3", { text: "Order the levers are served" }), h("p", { class: "sub", text: "The lever at the top sees the whole pool, so its ceiling is highest. Each lever then takes what it asks (or its ceiling, if lower) and the next sees what is left. This order is a modeling choice, not a finding. Move a lever up to see the others' ceilings fall." })]);
    state.plan.priority.forEach(function (id, i) {
      pr.appendChild(h("div", { class: "row" }, [h("span", { style: "width:20px", text: String(i + 1) }), h("strong", { style: "min-width:150px", text: LV(id).name }),
        h("button", { class: "quiet", type: "button", text: "Up", disabled: i === 0, "aria-label": "Move " + LV(id).name + " up", onclick: function () { var p = state.plan.priority; p.splice(i - 1, 0, p.splice(i, 1)[0]); render(); } }),
        h("button", { class: "quiet", type: "button", text: "Down", disabled: i === state.plan.priority.length - 1, "aria-label": "Move " + LV(id).name + " down", onclick: function () { var p = state.plan.priority; p.splice(i + 1, 0, p.splice(i, 1)[0]); render(); } })]));
    });
    box.appendChild(pr);
    E.ledger(state.plan, D, state.c).forEach(function (L) {
      var st = byId(D.stages, L.pool.id);
      var inp = h("input", { type: "number", min: "0", max: "95", step: "5", value: String(Math.round((state.plan.others[L.pool.id] || 0) * 100)), style: "width:80px", "aria-label": "Share taken by other uses, percent" });
      inp.addEventListener("change", function () { state.plan.others[L.pool.id] = Math.max(0, Math.min(95, +inp.value || 0)) / 100; render(); });
      var head = [h("th", { text: "Year" }), h("th", { class: "n", text: "Pool" }), h("th", { class: "n", text: "Other uses" })];
      D.levers.forEach(function (l) { head.push(h("th", { class: "n", text: l.name.replace("Utility-scale ", "").replace("Grid ", "").replace("Onshore ", "") + " takes" })); });
      head.push(h("th", { class: "n", text: "Left" }));
      var t = h("table", {}, [h("tr", {}, head)]);
      L.rows.filter(function (r) { return D.meta.marked_years.indexOf(r.year) >= 0 || r.year === state.year; }).forEach(function (r) {
        var cells = [h("td", { text: String(r.year) }), h("td", { class: "n", text: fmt(r.pool) }), h("td", { class: "n", text: fmt(r.others) })];
        D.levers.forEach(function (l) { cells.push(h("td", { class: "n", text: r.draws[l.id] != null ? fmt(r.draws[l.id]) : "n/a" })); });
        cells.push(h("td", { class: "n", text: fmt(r.left) }));
        t.appendChild(h("tr", {}, cells));
      });
      box.appendChild(h("div", { class: "stagecard" }, [h("h3", { text: L.pool.name }), h("p", { class: "sub", text: L.pool.how + " Unit: " + L.pool.unit + "." }),
        h("label", { class: "field", style: "flex-direction:row;gap:8px;align-items:center" }, [h("span", { text: "Share taken by other uses (%), assumed" }), inp]), h("div", { class: "scroll" }, [t])]));
    });
  }
  function renderAssume() {
    var box = clear($("assume"));
    D.stages.filter(function (st) { return st.multiple.basis === "assumed"; }).forEach(function (st) {
      var inp = h("input", { type: "number", min: "1", max: "5", step: "0.05", value: String(multOf(st)), "aria-label": st.name + " multiple" });
      inp.addEventListener("change", function () { state.plan.assumptions[st.id] = Math.max(1, +inp.value || 1); render(); });
      box.appendChild(h("label", { class: "field" }, [h("span", { text: st.name + ": times the 2025 count (placeholder; counted floor is 1.0)" }), inp, h("span", { class: "how", text: st.multiple.how })]));
    });
    $("resetassume").onclick = function () { state.plan.assumptions = {}; render(); };
  }
  function renderStatic() {
    var g = clear($("gaps"));
    D.not_included.forEach(function (t) { g.appendChild(h("li", { text: t })); });
    var t = clear($("figtable"));
    t.appendChild(h("tr", {}, ["Figure", "Value", "Label", "Who, when", "What it leaves open"].map(function (x) { return h("th", { text: x }); })));
    Object.keys(D.figures).forEach(function (id) {
      var f = D.figures[id], v = Array.isArray(f.value) ? f.value.join(", ") : f.value;
      t.appendChild(h("tr", {}, [h("td", {}, [h("a", { href: f.url, text: id, target: "_blank", rel: "noopener" })]), h("td", { text: v + " " + (f.unit || "") }), h("td", {}, [pill(f.basis)]), h("td", { text: f.who + ", " + f.published }), h("td", { text: f.doesnt_settle || "" })]));
    });
  }

  // ---------------------------------------------------------------- plan text
  function planText() { return JSON.stringify({ version: 2, region: "us", asks: state.plan.asks, priority: state.plan.priority, actions: state.plan.actions, others: state.plan.others, assumptions: state.plan.assumptions }, null, 1); }

  function render() {
    seg($("mode"), [["forward", "Set asks by year"], ["backward", "Work backward from a target"]], function () { return state.mode; }, function (v) { state.mode = v; });
    seg($("lever"), D.levers.map(function (l) { return [l.id, l.name]; }), function () { return state.lever; }, function (v) { state.lever = v; state.solution = null; state.stage = null; });
    seg($("case"), CASES, function () { return state.c; }, function (v) { state.c = v; state.solution = null; });
    var sel = $("year"); if (!sel.options.length) E.years(D).forEach(function (y) { sel.appendChild(h("option", { value: String(y), text: String(y) })); });
    sel.value = String(state.year);
    $("forwardbox").hidden = state.mode !== "forward"; $("backwardbox").hidden = state.mode !== "backward";
    seg($("rule"), [["fastest", "Fastest actions"], ["cheapest", "Cheapest actions"]], function () { return state.rule; }, function (v) { state.rule = v; state.solution = null; });
    seg($("sched"), [["latest", "As late as still lands in time"], ["now", "Now"]], function () { return state.sched; }, function (v) { state.sched = v; state.solution = null; });
    renderAsks(); renderSolution(); renderActions(); renderCeil(); renderColumns(); renderTimeline(); renderStageCards(); renderPools(); renderAssume();
    $("plantext").value = planText(); markPaths();
  }


  function renderIntro() {
    var cols = ["var(--s1)", "var(--s3)", "var(--s2)"];
    var box = $("pathcards"); clear(box);
    D.levers.forEach(function (l, i) {
      var own = D.stages.filter(function (st) { return st.scope === "lever" && st.lever === l.id; }).length;
      var shared = D.stages.filter(function (st) { return st.scope === "pool"; }).length;
      var b = h("button", { type: "button", class: "pcard", "data-lever": l.id, "aria-pressed": "false" }, [
        h("span", { class: "glyph", text: l.id.charAt(0).toUpperCase(), style: "background:" + cols[i % 3] }),
        h("strong", { text: l.name }),
        h("span", { class: "tags" }, [
          h("span", { class: "tag", text: "2025 added: " + fmt(l.baseline_gw) + " GW (counted)" }),
          h("span", { class: "tag", text: shared + " shared + " + own + " own stages" }),
          h("span", { class: "tag", text: "stage multiples: placeholder" })
        ])
      ]);
      b.addEventListener("click", function () { state.lever = l.id; state.solution = null; state.stage = null; render(); $("colcard").scrollIntoView({ behavior: "smooth" }); });
      box.appendChild(b);
    });
    var seen = {}, g = $("srcgrid"); clear(g);
    Object.keys(D.figures).forEach(function (id) {
      var f = D.figures[id]; if (!f.url || !f.who || seen[f.who]) return; seen[f.who] = 1;
      g.appendChild(h("a", { href: f.url, target: "_blank", rel: "noopener", text: f.who }));
    });
  }
  function markPaths() { Array.prototype.forEach.call(document.querySelectorAll(".pcard"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-lever") === state.lever)); }); }

  function init() {
    var defs = s("svg", { width: 0, height: 0, style: "position:absolute", "aria-hidden": "true" }, [s("defs", {}, [s("pattern", { id: "hatch-assumed", width: 4, height: 4, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, [s("line", { x1: 0, y1: 0, x2: 0, y2: 4, stroke: "var(--ink)", "stroke-opacity": .35, "stroke-width": 1.5 })])])]);
    document.body.appendChild(defs);
    renderStatic(); renderIntro();
    $("year").addEventListener("change", function () { state.year = +this.value; render(); });
    $("addyear").addEventListener("click", function () {
      var y = Math.round(+$("newyear").value);
      if (!(y >= D.meta.first_year && y <= D.meta.last_year)) { state.note = "Pick a year from " + D.meta.first_year + " to " + D.meta.last_year + "."; return render(); }
      if (!askList().some(function (a) { return a.year === y; })) askList().push({ year: y, gw: snap(Math.min(E.askAt(state.plan, LV(), y), cap(y).value)) });
      state.year = y; render();
    });
    $("solve").addEventListener("click", function () {
      var T = { lever: state.lever, year: Math.round(+$("tyear").value), gw: +$("tgw").value };
      if (!(T.year >= D.meta.first_year && T.year <= D.meta.last_year && T.gw >= 0)) { $("solution").textContent = "Pick a target year from " + D.meta.first_year + " to " + D.meta.last_year + " and an amount of zero or more."; return; }
      var base = state.plan;
      state.solution = { target: T, before: E.ceiling(T.year, base, D, state.c, T.lever), res: E.backward(T, base, D, state.c, { rule: state.rule, schedule: state.sched }) };
      state.year = T.year; render();
    });
    $("copy").addEventListener("click", function () { var ta = $("plantext"); ta.select(); try { document.execCommand("copy"); $("copymsg").textContent = "Copied."; } catch (e) { $("copymsg").textContent = "Select the text and copy it."; } });
    $("load").addEventListener("click", function () {
      try {
        var p = JSON.parse($("plantext").value), plan = { asks: Object.assign(fresh().plan.asks, p.asks || {}), priority: p.priority || D.levers.map(function (l) { return l.id; }), actions: p.actions || [], others: Object.assign(fresh().plan.others, p.others || {}), assumptions: p.assumptions || {} };
        var errs = E.validatePlan(plan, D);
        if (errs.length) { $("copymsg").textContent = errs[0]; return; }
        state.plan = plan; state.solution = null; $("copymsg").textContent = "Loaded."; render();
      } catch (e) { $("copymsg").textContent = "That text is not a plan: " + e.message; }
    });
    render();
  }
  init();
})();
