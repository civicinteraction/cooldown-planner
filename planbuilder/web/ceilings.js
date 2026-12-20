/*
 * Yearly ceilings and backward planning (US utility-scale solar).
 *
 * Each stage on the way to a finished solar plant has a capacity in gigawatts a
 * year. The ceiling for a year is the smallest of them. A stage's capacity
 * rises only when an easing action in the plan has landed (start year + lead
 * time). The engine can run the other way: given a target year and amount, it
 * works out which easing actions must start when, and says plainly when a
 * start would have to be in the past.
 *
 * No hidden state, no random draws. Every number comes from ceilings.json,
 * which scripts/build_ceilings.py computes from the saved sources.
 * Runs in Node (require) and in the browser (window.CeilingEngine).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.CeilingEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var EPS = 1e-9;

  function byId(list, id) { for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; return null; }
  function lead(obj, c) { return obj[c]; }
  /** First year an action's effect applies: the year its lead time has run out. */
  function landYear(action, start, c) { return Math.ceil(start + lead(action.lead, c) - EPS); }

  function amountOf(action, entry) {
    if (!action.amount) return null;
    var a = entry.amount == null ? action.amount.default : entry.amount;
    return Math.min(action.amount.max, Math.max(action.amount.min, a));
  }

  function multipleOf(stage, plan) {
    var o = plan.assumptions && plan.assumptions[stage.id];
    return o != null && stage.multiple.basis === "assumed" ? o : stage.multiple.value;
  }

  /** Check a plan. Returns a list of problems (empty when valid). */
  function validatePlan(plan, data) {
    var errs = [], seen = {};
    if (!plan || typeof plan !== "object") return ["A plan is an object with \"asks\" and \"actions\" lists."];
    (plan.asks || []).forEach(function (a, i) {
      if (!(a.year >= data.meta.first_year && a.year <= data.meta.last_year) || a.year !== Math.floor(a.year)) errs.push("Ask " + (i + 1) + ": year must be a whole year from " + data.meta.first_year + " to " + data.meta.last_year + ".");
      if (!(a.gw >= 0)) errs.push("Ask " + (i + 1) + ": amount must be zero or more.");
    });
    (plan.actions || []).forEach(function (e, i) {
      var act = byId(data.actions, e.action), w = "Action " + (i + 1) + ": ";
      if (!act) { errs.push(w + "unknown action \"" + e.action + "\"."); return; }
      if (!(e.start >= data.meta.first_year && e.start <= data.meta.last_year) || e.start !== Math.floor(e.start)) errs.push(w + "start must be a whole year from " + data.meta.first_year + " to " + data.meta.last_year + ".");
      if (seen[e.action]) errs.push(w + act.name + " is in the plan twice. Each easing action can be added once; change its amount instead.");
      seen[e.action] = true;
    });
    return errs;
  }

  /** Capacity of one stage in one year, in GW a year, before any share taken by other uses. */
  function stageRaw(stage, year, plan, data, c) {
    var cap = data.baseline_gw * multipleOf(stage, plan) * Math.pow(1 + stage.growth.value, year - data.meta.first_year);
    var add = 0;
    (plan.actions || []).forEach(function (e) {
      var act = byId(data.actions, e.action);
      if (!act || act.stage !== stage.id || landYear(act, e.start, c) > year) return;
      var ef = act.effect;
      if (ef.type === "factor") cap *= ef.value;
      else if (ef.type === "add") add += ef.value;
      else if (ef.type === "add_per_unit") add += ef.per_unit * amountOf(act, e);
    });
    return cap + add;
  }

  function shareFor(stage, plan) {
    if (!stage.pool) return 0;
    var s = plan.others && plan.others[stage.pool];
    return Math.min(0.95, Math.max(0, s || 0));
  }

  /** The ceiling for one year: every stage's capacity, the smallest, and which stage that is. */
  function ceiling(year, plan, data, c) {
    var rows = data.stages.map(function (st) {
      var raw = stageRaw(st, year, plan, data, c), share = shareFor(st, plan);
      return { id: st.id, name: st.name, raw: raw, others_share: share, cap: raw * (1 - share) };
    });
    var best = rows[0];
    rows.forEach(function (r) { if (r.cap < best.cap - EPS) best = r; });
    return { year: year, value: best.cap, binding: best.id, binding_name: best.name, stages: rows };
  }

  function years(data) { var o = []; for (var y = data.meta.first_year; y <= data.meta.last_year; y++) o.push(y); return o; }

  /** The ceiling for every year, for one case. */
  function series(plan, data, c) { return years(data).map(function (y) { return ceiling(y, plan, data, c); }); }

  /** The ask for each year: straight lines between the plan's asks, held flat after the last. */
  function askSeries(plan, data) {
    var asks = (plan.asks || []).slice().sort(function (a, b) { return a.year - b.year; });
    if (!asks.length) return null;
    return years(data).map(function (y) {
      if (y <= asks[0].year) return { year: y, gw: asks[0].gw };
      for (var i = 1; i < asks.length; i++) {
        if (y <= asks[i].year) {
          var a = asks[i - 1], b = asks[i];
          return { year: y, gw: a.gw + (b.gw - a.gw) * (y - a.year) / (b.year - a.year) };
        }
      }
      return { year: y, gw: asks[asks.length - 1].gw };
    });
  }

  /** The most a year's ceiling could reach if every easing action started in the first year, at its largest amount. */
  function reach(year, plan, data, c) {
    var all = { assumptions: plan.assumptions, others: plan.others, asks: [], actions: data.actions.map(function (a) {
      return { action: a.id, start: data.meta.first_year, amount: a.amount ? a.amount.max : null };
    }) };
    return ceiling(year, all, data, c);
  }

  /** What an action would add to each year's ceiling if it were put in the plan at a given start. */
  function forward(plan, data, c, actionId, start, amount) {
    var act = byId(data.actions, actionId);
    var without = { assumptions: plan.assumptions, others: plan.others, asks: plan.asks, actions: (plan.actions || []).filter(function (e) { return e.action !== actionId; }) };
    var withIt = { assumptions: plan.assumptions, others: plan.others, asks: plan.asks, actions: without.actions.concat([{ action: actionId, start: start, amount: amount }]) };
    var a = series(without, data, c), b = series(withIt, data, c);
    return {
      action: act, start: start, lands: landYear(act, start, c),
      rows: a.map(function (r, i) { return { year: r.year, before: r.value, after: b[i].value, binding_before: r.binding, binding_after: b[i].binding }; })
    };
  }

  /** Cost of the easing actions in a plan: the part that has a figure, and the actions that have none. */
  function costs(plan, data) {
    var known = 0, unknown = [];
    (plan.actions || []).forEach(function (e) {
      var act = byId(data.actions, e.action);
      if (!act) return;
      if (!act.cost) { unknown.push(act.name); return; }
      if (act.cost.musd != null) known += act.cost.musd;
      else known += act.cost.musd_per_unit * amountOf(act, e);
    });
    return { known_musd: known, unknown: unknown };
  }

  /**
   * Work backward from a target. Repeatedly finds the stage that binds in the target year and adds the easing
   * action on it that can still land in time, by the chosen rule ("fastest" or "cheapest"). An action whose latest
   * start is before the first plan year is too late. The loop ends when the target is met or the binding stage
   * has no action left that can land.
   * options.schedule: "latest" (start as late as still lands in time) or "now" (start in the first plan year).
   */
  function backward(target, plan, data, c, options) {
    options = options || {};
    var rule = options.rule || "fastest", schedule = options.schedule || "latest";
    var p = { assumptions: plan.assumptions, others: plan.others, asks: plan.asks, actions: (plan.actions || []).map(function (e) { return Object.assign({}, e); }) };
    var added = [], tooLate = [], note = null;
    for (var guard = 0; guard < 30; guard++) {
      var cur = ceiling(target.year, p, data, c);
      if (cur.value >= target.gw - 1e-6) return { met: true, plan: p, added: added, too_late: tooLate, ceiling: cur, binding: null, note: note };
      var st = byId(data.stages, cur.binding);
      var cands = data.actions.filter(function (a) {
        if (a.stage !== st.id) return false;
        var e = (p.actions || []).filter(function (x) { return x.action === a.id; })[0];
        if (!e) return true;
        return !!a.amount && amountOf(a, e) < a.amount.max; // an amount can still be raised
      });
      var feasible = [];
      cands.forEach(function (a) {
        var latest = Math.floor(target.year - lead(a.lead, c) + EPS);
        if (latest < data.meta.first_year) {
          if (!tooLate.some(function (t) { return t.action === a.id; })) tooLate.push({ action: a.id, name: a.name, stage: st.id, lead: lead(a.lead, c), latest_start: latest, first_year: data.meta.first_year });
        } else feasible.push({ a: a, latest: latest });
      });
      if (!feasible.length) return { met: false, plan: p, added: added, too_late: tooLate, ceiling: cur, binding: st.id, note: cands.length ? "Every easing action on this stage would have to start before " + data.meta.first_year + "." : "No easing action is defined for this stage." };
      feasible.sort(function (x, y) {
        if (rule === "cheapest") {
          var cx = x.a.cost ? (x.a.cost.musd != null ? x.a.cost.musd : x.a.cost.musd_per_unit) : Infinity, cy = y.a.cost ? (y.a.cost.musd != null ? y.a.cost.musd : y.a.cost.musd_per_unit) : Infinity;
          if (cx !== cy) return cx < cy ? -1 : 1;
        }
        var lx = lead(x.a.lead, c), ly = lead(y.a.lead, c);
        return lx - ly;
      });
      var pick = feasible[0], act = pick.a;
      var start = schedule === "now" ? data.meta.first_year : pick.latest;
      var existing = (p.actions || []).filter(function (x) { return x.action === act.id; })[0];
      var amt = null;
      if (act.amount) {
        var gap = target.gw - cur.stages.filter(function (r) { return r.id === st.id; })[0].cap;
        var per = act.effect.per_unit * (1 - shareFor(st, p));
        var need = Math.ceil(gap / per / act.amount.step - EPS) * act.amount.step;
        amt = Math.min(act.amount.max, Math.max(act.amount.min, (existing ? amountOf(act, existing) : 0) + need));
      }
      if (existing) { existing.amount = amt; added.push({ action: act.id, start: existing.start, amount: amt, raised: true }); }
      else { var ne = { action: act.id, start: start, amount: amt }; p.actions.push(ne); added.push({ action: act.id, start: start, amount: amt }); }
    }
    return { met: false, plan: p, added: added, too_late: tooLate, ceiling: ceiling(target.year, p, data, c), binding: null, note: "Stopped after 30 steps." };
  }

  /**
   * Rows for the start-by timeline of a target year: what a project not yet started would need (arithmetic only),
   * then each easing action in the plan, with its start, its landing year and whether it lands by the target.
   */
  function startBy(target, plan, data, c) {
    var T = target.year, rows = [];
    data.stages.forEach(function (st) {
      if (!st.project_lead) { rows.push({ kind: "project", id: st.id, name: st.name, lead: null, start_by: null, too_late: false, unknown: true }); return; }
      var L = lead(st.project_lead, c), sb = T - L;
      rows.push({ kind: "project", id: st.id, name: st.name, lead: L, start_by: sb, too_late: sb < data.meta.first_year });
    });
    var crit = rows.filter(function (r) { return r.kind === "project" && !r.unknown; }).sort(function (a, b) { return a.start_by - b.start_by; })[0];
    if (crit) crit.critical = true;
    (plan.actions || []).forEach(function (e) {
      var act = byId(data.actions, e.action);
      if (!act) return;
      var L = lead(act.lead, c), ly = landYear(act, e.start, c);
      rows.push({ kind: "action", id: act.id, stage: act.stage, name: act.name, lead: L, start: e.start, lands: ly, lands_by_target: ly <= T, start_by: T - L, too_late: T - L < data.meta.first_year, amount: amountOf(act, e) });
    });
    return rows;
  }

  /** Pool ledger: for each shared pool and year, the pool's capacity in solar GW, the share set for other uses and what is left for solar. */
  function ledger(plan, data, c) {
    return data.pools.map(function (pl) {
      var st = byId(data.stages, pl.stage);
      return { pool: pl, rows: years(data).map(function (y) {
        var raw = stageRaw(st, y, plan, data, c), share = shareFor(st, plan);
        return { year: y, pool_gw: raw, others_gw: raw * share, left_gw: raw * (1 - share) };
      }) };
    });
  }

  /** Run all three cases for the page. */
  function runAll(plan, data) {
    var out = { errors: validatePlan(plan, data), cases: {} };
    if (out.errors.length) return out;
    data.meta.cases.forEach(function (c) { out.cases[c] = series(plan, data, c); });
    return out;
  }

  return { validatePlan: validatePlan, ceiling: ceiling, series: series, askSeries: askSeries, reach: reach, forward: forward, backward: backward,
           startBy: startBy, ledger: ledger, costs: costs, runAll: runAll, landYear: landYear, amountOf: amountOf, years: years };
});
