/*
 * Yearly ceilings for several levers that share pools, and backward planning.
 *
 * Each stage on the way to a finished plant has a capacity in a year. Some
 * stages belong to one lever (its own local consent, its own supply). Others
 * are shared pools (the grid connection queue, transformers, trained workers)
 * that every lever draws on. The ceiling for a lever in a year is the smallest
 * of its own stages and what is left of each shared pool after the levers
 * ahead of it in the plan's priority order have taken what they asked for.
 * A stage rises only when an easing action in the plan has landed (start year
 * plus lead time).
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
  function landYear(action, start, c) { return Math.ceil(start + action.lead[c] - EPS); }
  function amountOf(action, entry) {
    if (!action.amount) return null;
    var a = entry.amount == null ? action.amount.default : entry.amount;
    return Math.min(action.amount.max, Math.max(action.amount.min, a));
  }
  function multipleOf(stage, plan) {
    var o = plan.assumptions && plan.assumptions[stage.id];
    return o != null && stage.multiple.basis === "assumed" ? o : stage.multiple.value;
  }
  function years(data) { var o = []; for (var y = data.meta.first_year; y <= data.meta.last_year; y++) o.push(y); return o; }
  function order(plan, data) { return plan.priority && plan.priority.length === data.levers.length ? plan.priority : data.levers.map(function (l) { return l.id; }); }

  /** Check a plan. Returns a list of problems (empty when valid). */
  function validatePlan(plan, data) {
    var errs = [], seen = {};
    if (!plan || typeof plan !== "object") return ["A plan is an object with \"asks\" and \"actions\"."];
    Object.keys(plan.asks || {}).forEach(function (lid) {
      if (!byId(data.levers, lid)) { errs.push("Unknown lever \"" + lid + "\" in asks."); return; }
      plan.asks[lid].forEach(function (a, i) {
        if (!(a.year >= data.meta.first_year && a.year <= data.meta.last_year) || a.year !== Math.floor(a.year)) errs.push(lid + " ask " + (i + 1) + ": year must be a whole year from " + data.meta.first_year + " to " + data.meta.last_year + ".");
        if (!(a.gw >= 0)) errs.push(lid + " ask " + (i + 1) + ": amount must be zero or more.");
      });
    });
    if (plan.priority) {
      var ids = data.levers.map(function (l) { return l.id; });
      if (plan.priority.length !== ids.length || ids.some(function (i) { return plan.priority.indexOf(i) < 0; })) errs.push("Priority must list each lever once.");
    }
    (plan.actions || []).forEach(function (e, i) {
      var act = byId(data.actions, e.action), w = "Action " + (i + 1) + ": ";
      if (!act) { errs.push(w + "unknown action \"" + e.action + "\"."); return; }
      if (!(e.start >= data.meta.first_year && e.start <= data.meta.last_year) || e.start !== Math.floor(e.start)) errs.push(w + "start must be a whole year from " + data.meta.first_year + " to " + data.meta.last_year + ".");
      if (seen[e.action]) errs.push(w + act.name + " is in the plan twice. Each easing action can be added once; change its amount instead.");
      seen[e.action] = true;
    });
    return errs;
  }

  /** A stage's capacity in one year, in its own unit, before any share taken by other uses. */
  function stageRaw(stage, year, plan, data, c) {
    var cap = stage.floor * multipleOf(stage, plan) * Math.pow(1 + stage.growth.value, year - data.meta.first_year);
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
    if (stage.scope !== "pool") return 0;
    return Math.min(0.95, Math.max(0, (plan.others && plan.others[stage.id]) || 0));
  }

  /** What a lever asks in a year: straight lines between its asks, held flat after the last. With no asks, the 2025 pace. */
  function askAt(plan, lever, year) {
    var asks = ((plan.asks && plan.asks[lever.id]) || []).slice().sort(function (a, b) { return a.year - b.year; });
    if (!asks.length) return lever.baseline_gw;
    if (year <= asks[0].year) return asks[0].gw;
    for (var i = 1; i < asks.length; i++) {
      if (year <= asks[i].year) { var a = asks[i - 1], b = asks[i]; return a.gw + (b.gw - a.gw) * (year - a.year) / (b.year - a.year); }
    }
    return asks[asks.length - 1].gw;
  }

  /**
   * One year, all levers. Serves the levers in priority order. For each lever: its own stages, and
   * what is left of each shared pool it uses. The lever then takes the smaller of its ask and its
   * ceiling from each pool.
   */
  function allocate(year, plan, data, c) {
    var raw = {}, pools = {};
    data.stages.forEach(function (st) {
      raw[st.id] = stageRaw(st, year, plan, data, c);
      if (st.scope === "pool") pools[st.id] = { id: st.id, name: st.name, cap: raw[st.id] * (1 - shareFor(st, plan)), raw: raw[st.id], others_share: shareFor(st, plan), remaining: raw[st.id] * (1 - shareFor(st, plan)), draws: {} };
    });
    var out = { year: year, levers: {}, pools: pools };
    order(plan, data).forEach(function (lid) {
      var lever = byId(data.levers, lid), rows = [];
      data.stages.forEach(function (st) {
        if (st.scope === "lever" && st.lever === lid) rows.push({ id: st.id, name: st.name, cap: raw[st.id], shared: false, raw: raw[st.id], others_share: 0 });
        else if (st.scope === "pool" && st.use[lid] != null) {
          var use = st.use[lid], pl = pools[st.id];
          rows.push({ id: st.id, name: st.name, cap: pl.remaining / use, shared: true, raw: raw[st.id] / use, pool_cap: pl.cap, others_share: pl.others_share, use: use });
        }
      });
      var best = rows[0];
      rows.forEach(function (r) { if (r.cap < best.cap - EPS) best = r; });
      var ask = askAt(plan, lever, year), draw = Math.max(0, Math.min(ask, best.cap));
      data.stages.forEach(function (st) {
        if (st.scope === "pool" && st.use[lid] != null) { pools[st.id].remaining -= draw * st.use[lid]; pools[st.id].draws[lid] = draw * st.use[lid]; }
      });
      out.levers[lid] = { lever: lid, year: year, value: best.cap, binding: best.id, binding_name: best.name, stages: rows, ask: ask, draw: draw };
    });
    return out;
  }

  /** The ceiling for one lever in one year. */
  function ceiling(year, plan, data, c, lever) { return allocate(year, plan, data, c).levers[lever]; }
  function series(plan, data, c, lever) { return years(data).map(function (y) { return ceiling(y, plan, data, c, lever); }); }
  function askSeries(plan, data, lever) {
    var lv = byId(data.levers, lever);
    if (!((plan.asks && plan.asks[lever]) || []).length) return null;
    return years(data).map(function (y) { return { year: y, gw: askAt(plan, lv, y) }; });
  }

  /** The most this lever's ceiling could reach if every easing action started in the first year at its largest amount. Other levers keep their asks. */
  function reach(year, plan, data, c, lever) {
    var all = { assumptions: plan.assumptions, others: plan.others, priority: plan.priority, asks: plan.asks, actions: data.actions.map(function (a) {
      return { action: a.id, start: data.meta.first_year, amount: a.amount ? a.amount.max : null };
    }) };
    return ceiling(year, all, data, c, lever);
  }

  /** The ceiling with no easing actions in the plan (for the lock icons). */
  function bare(year, plan, data, c, lever) {
    return ceiling(year, { assumptions: plan.assumptions, others: plan.others, priority: plan.priority, asks: plan.asks, actions: [] }, data, c, lever);
  }

  /** What an action would add to each year's ceiling for one lever if put in the plan at a given start. */
  function forward(plan, data, c, lever, actionId, start, amount) {
    var act = byId(data.actions, actionId);
    var base = (plan.actions || []).filter(function (e) { return e.action !== actionId; });
    var A = Object.assign({}, plan, { actions: base }), B = Object.assign({}, plan, { actions: base.concat([{ action: actionId, start: start, amount: amount }]) });
    return {
      action: act, start: start, lands: landYear(act, start, c),
      rows: years(data).map(function (y) {
        var a = ceiling(y, A, data, c, lever), b = ceiling(y, B, data, c, lever);
        return { year: y, before: a.value, after: b.value, binding_before: a.binding, binding_after: b.binding };
      })
    };
  }

  /** Cost of the easing actions in a plan: the part that has a figure, and the actions that have none. */
  function costs(plan, data) {
    var known = 0, unknown = [];
    (plan.actions || []).forEach(function (e) {
      var act = byId(data.actions, e.action);
      if (!act) return;
      if (!act.cost) { unknown.push(act.name); return; }
      known += act.cost.musd != null ? act.cost.musd : act.cost.musd_per_unit * amountOf(act, e);
    });
    return { known_musd: known, unknown: unknown };
  }

  /** Stages that matter to a lever: its own and the shared pools it uses. */
  function stagesOf(data, lever) {
    return data.stages.filter(function (st) { return st.scope === "pool" ? st.use[lever] != null : st.lever === lever; });
  }

  /**
   * Work backward from a target for one lever. Repeatedly finds the stage that binds in the target
   * year and adds the easing action on it that can still land in time, by the chosen rule. An action
   * whose latest start is before the first plan year is too late. Ends when the target is met or the
   * binding stage has no action left that can land. Other levers keep their asks.
   * options.rule: "fastest" or "cheapest". options.schedule: "latest" or "now".
   */
  function backward(target, plan, data, c, options) {
    options = options || {};
    var rule = options.rule || "fastest", schedule = options.schedule || "latest", L = target.lever;
    var p = Object.assign({}, plan, { actions: (plan.actions || []).map(function (e) { return Object.assign({}, e); }) });
    var added = [], tooLate = [];
    for (var guard = 0; guard < 40; guard++) {
      var cur = ceiling(target.year, p, data, c, L);
      if (cur.value >= target.gw - 1e-6) return { met: true, plan: p, added: added, too_late: tooLate, ceiling: cur, binding: null, note: null };
      var st = byId(data.stages, cur.binding);
      var cands = data.actions.filter(function (a) {
        if (a.stage !== st.id) return false;
        var e = (p.actions || []).filter(function (x) { return x.action === a.id; })[0];
        return !e || (!!a.amount && amountOf(a, e) < a.amount.max);
      });
      var feasible = [];
      cands.forEach(function (a) {
        var latest = Math.floor(target.year - a.lead[c] + EPS);
        if (latest < data.meta.first_year) {
          if (!tooLate.some(function (t) { return t.action === a.id; })) tooLate.push({ action: a.id, name: a.name, stage: st.id, lead: a.lead[c], latest_start: latest, first_year: data.meta.first_year });
        } else feasible.push({ a: a, latest: latest });
      });
      if (!feasible.length) return { met: false, plan: p, added: added, too_late: tooLate, ceiling: cur, binding: st.id, note: cands.length ? "Every easing action on this stage would have to start before " + data.meta.first_year + "." : "No easing action is defined for this stage." };
      feasible.sort(function (x, y) {
        if (rule === "cheapest") {
          var cx = x.a.cost ? (x.a.cost.musd != null ? x.a.cost.musd : x.a.cost.musd_per_unit) : Infinity, cy = y.a.cost ? (y.a.cost.musd != null ? y.a.cost.musd : y.a.cost.musd_per_unit) : Infinity;
          if (cx !== cy) return cx < cy ? -1 : 1;
        }
        return x.a.lead[c] - y.a.lead[c];
      });
      var act = feasible[0].a, start = schedule === "now" ? data.meta.first_year : feasible[0].latest;
      var existing = (p.actions || []).filter(function (x) { return x.action === act.id; })[0], amt = null;
      if (act.amount) {
        var row = cur.stages.filter(function (r) { return r.id === st.id; })[0];
        var gap = target.gw - row.cap;
        var per = act.effect.per_unit * (1 - (st.scope === "pool" ? shareFor(st, p) : 0)) / (st.scope === "pool" ? st.use[L] : 1);
        var need = Math.ceil(gap / per / act.amount.step - EPS) * act.amount.step;
        amt = Math.min(act.amount.max, Math.max(act.amount.min, (existing ? amountOf(act, existing) : 0) + need));
      }
      if (existing) { existing.amount = amt; added.push({ action: act.id, start: existing.start, amount: amt, raised: true }); }
      else { p.actions.push({ action: act.id, start: start, amount: amt }); added.push({ action: act.id, start: start, amount: amt }); }
    }
    return { met: false, plan: p, added: added, too_late: tooLate, ceiling: ceiling(target.year, p, data, c, L), binding: null, note: "Stopped after 40 steps." };
  }

  /** Rows for the start-by timeline of a lever's target year: project steps (arithmetic only), then each easing action in the plan. */
  function startBy(target, plan, data, c) {
    var T = target.year, rows = [];
    stagesOf(data, target.lever).forEach(function (st) {
      if (!st.project_lead) { rows.push({ kind: "project", id: st.id, name: st.name, lead: null, start_by: null, too_late: false, unknown: true }); return; }
      var Ld = st.project_lead[c], sb = T - Ld;
      rows.push({ kind: "project", id: st.id, name: st.name, lead: Ld, start_by: sb, too_late: sb < data.meta.first_year });
    });
    var crit = rows.filter(function (r) { return !r.unknown; }).sort(function (a, b) { return a.start_by - b.start_by; })[0];
    if (crit) crit.critical = true;
    var mine = stagesOf(data, target.lever).map(function (s) { return s.id; });
    (plan.actions || []).forEach(function (e) {
      var act = byId(data.actions, e.action);
      if (!act || mine.indexOf(act.stage) < 0) return;
      var Ld = act.lead[c], ly = landYear(act, e.start, c);
      rows.push({ kind: "action", id: act.id, stage: act.stage, name: act.name, lead: Ld, start: e.start, lands: ly, lands_by_target: ly <= T, start_by: T - Ld, too_late: T - Ld < data.meta.first_year, amount: amountOf(act, e) });
    });
    return rows;
  }

  /** Pool ledger: for each shared pool and year, its capacity, the share set for other uses, what each lever draws, and what is left. */
  function ledger(plan, data, c) {
    var all = years(data).map(function (y) { return allocate(y, plan, data, c); });
    return data.pools.map(function (pl) {
      return { pool: pl, rows: all.map(function (a) {
        var p = a.pools[pl.id], draws = {}, total = 0;
        Object.keys(p.draws).forEach(function (k) { draws[k] = p.draws[k]; total += p.draws[k]; });
        return { year: a.year, pool: p.raw, others: p.raw - p.cap, draws: draws, left: p.cap - total };
      }) };
    });
  }

  function runAll(plan, data, lever) {
    var out = { errors: validatePlan(plan, data), cases: {} };
    if (out.errors.length) return out;
    data.meta.cases.forEach(function (c) { out.cases[c] = series(plan, data, c, lever); });
    return out;
  }

  return { validatePlan: validatePlan, allocate: allocate, ceiling: ceiling, series: series, askSeries: askSeries, askAt: askAt, reach: reach, bare: bare, forward: forward,
           backward: backward, startBy: startBy, ledger: ledger, costs: costs, runAll: runAll, landYear: landYear, amountOf: amountOf, years: years, stagesOf: stagesOf };
});
