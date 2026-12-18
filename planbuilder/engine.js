/*
 * Plan builder engine (phase 1: electricity only, two regions).
 *
 * A plan is a dated list of actions. The engine steps one year at a time. Each
 * year it delivers what the plan asked for, up to the tightest limit, and logs
 * what was asked, what was delivered and which limit cut the difference.
 *
 * The same plan and data always give the same result: no hidden state, no
 * random draws. Runs in Node (require) and in the browser (window.PlanEngine).
 *
 * Every number comes from data.json, which scripts/build_data.py computes from
 * the saved sources. This file holds no data.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PlanEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var BUILD_LEVERS = ["large_solar", "rooftop_solar", "onshore_wind", "batteries", "lines"];
  var LIMITS = {
    calendar: "Lead time",
    build_rate: "Build-rate record",
    workers: "Trained workers",
    money: "Yearly budget",
    land: "Land budget",
    grid: "Grid room",
    coal_left: "No coal plants left to close"
  };
  var EPS = 1e-9;

  function pick(v, c) { return v == null ? null : v[c]; }

  /** Check a plan against the data. Returns a list of problems (empty when valid). */
  function validatePlan(plan, data) {
    var errs = [];
    if (!plan || !Array.isArray(plan.actions)) return ["A plan needs an \"actions\" list."];
    var first = data.meta.first_year, last = data.meta.last_year;
    plan.actions.forEach(function (a, i) {
      var where = "Action " + (i + 1) + ": ";
      var card = data.cards[a.lever];
      if (!card) { errs.push(where + "unknown lever \"" + a.lever + "\"."); return; }
      if (!data.regions[a.region]) { errs.push(where + "unknown region \"" + a.region + "\"."); return; }
      if (!card.regions[a.region]) errs.push(where + card.name + " has no card for " + data.regions[a.region].name + ".");
      if (!(a.start >= first && a.start <= last) || a.start !== Math.floor(a.start)) errs.push(where + "start year must be a whole year from " + first + " to " + last + ".");
      if (card.kind !== "rule") {
        if (!(a.per_year > 0)) errs.push(where + "amount per year must be above zero.");
        if (a.end != null && (a.end < a.start || a.end > last)) errs.push(where + "end year must be from the start year to " + last + ".");
      }
    });
    return errs;
  }

  /**
   * Run one plan for one case ("hard", "mid" or "easy").
   * options.beyondRecord: when true, the build-rate record does not limit delivery.
   */
  function runCase(plan, data, caseName, options) {
    options = options || {};
    var c = caseName || "mid";
    var first = data.meta.first_year, last = data.meta.last_year, baseYear = data.meta.base_year;
    var years = [];
    for (var y = first; y <= last; y++) years.push(y);
    var settings = plan.settings || {};
    var out = { case: c, years: years, regions: {}, log: [] };

    Object.keys(data.regions).forEach(function (rid) {
      var R = data.regions[rid], P = R.params, B = R.base;
      var set = settings[rid] || {};
      var budget = set.budget_bn_per_year > 0 ? set.budget_bn_per_year * 1000 : Infinity; // million USD
      var landBudget = set.land_budget_km2 > 0 ? set.land_budget_km2 : Infinity;
      var actions = plan.actions.map(function (a, i) { return Object.assign({ index: i }, a); })
        .filter(function (a) { return a.region === rid && data.cards[a.lever] && data.cards[a.lever].regions[rid]; });

      // ---- rules: the year each starts to apply, and the years it takes off a lead time
      var rules = {};
      actions.forEach(function (a) {
        var card = data.cards[a.lever];
        if (card.kind !== "rule") return;
        var cr = card.regions[rid];
        var eff = a.start + Math.round(pick(cr.lead_years, c));
        if (!rules[a.lever] || eff < rules[a.lever].from) rules[a.lever] = { from: eff, saves: pick(cr.saves_years, c), decided: a.start };
      });
      function leadFor(lever, startYear) {
        var cr = data.cards[lever].regions[rid];
        var lead = pick(cr.lead_years, c);
        var r;
        if ((r = rules.connection_reform) && startYear >= r.from && cr.connection_stage_years)
          lead -= Math.min(r.saves, pick(cr.connection_stage_years, c));
        if ((r = rules.permitting_reform) && startYear >= r.from && cr.permitting_stage_years)
          lead -= Math.min(r.saves, pick(cr.permitting_stage_years, c));
        return Math.max(1, lead);
      }

      // ---- arrivals: what the plan's starts turn into, year by year, after lead time
      // queue[actionIndex] = { arrivals: {year: amount}, backlog: amount }
      var queues = actions.filter(function (a) { return data.cards[a.lever].kind !== "rule"; }).map(function (a) {
        var arr = {};
        var end = a.end == null ? a.start : a.end;
        for (var s = a.start; s <= end; s++) {
          var lead = leadFor(a.lever, s), whole = Math.floor(lead), frac = lead - whole;
          arr[s + whole] = (arr[s + whole] || 0) + a.per_year * (1 - frac);
          if (frac > EPS) arr[s + whole + 1] = (arr[s + whole + 1] || 0) + a.per_year * frac;
        }
        return { a: a, arrivals: arr, backlog: 0 };
      });

      // ---- state
      var cum = {}; BUILD_LEVERS.forEach(function (l) { cum[l] = 0; });
      var best = {}; BUILD_LEVERS.forEach(function (l) {
        var cr = data.cards[l].regions[rid];
        best[l] = cr ? pick(cr.record_per_year, c) : 0;
      });
      var pool = pick(P.workforce_base_k, c);
      var room = 0, landUsed = 0, coalGw = B.coal_gw, storage = B.storage_gwh;
      var newTwh = { large_solar: 0, rooftop_solar: 0, onshore_wind: 0 }; // full-year output of everything delivered so far
      var prevDeliveredTwh = 0;
      var series = [];
      var demand = B.demand_twh;

      years.forEach(function (year) {
        demand *= 1 + pick(P.demand_growth, c);
        pool *= 1 + pick(P.workforce_growth, c);
        room += pick(P.grid_background_gw, c);
        var moneyLeft = budget, workersLeft = pool, landLeft = landBudget - landUsed;
        var spend = {}, workers = {}, landYear = {}, delivered = {}, underWay = {};
        var roomStart = room;
        var rateLeft = {};
        BUILD_LEVERS.forEach(function (l) {
          rateLeft[l] = options.beyondRecord ? Infinity : best[l] * (1 + pick(data.cards[l].regions[rid].ramp_growth, c));
        });
        var addedTwh = 0;

        function apply(lever, amount, isUnderWay) {
          var cr = data.cards[lever].regions[rid];
          var cost = amount * (pick(cr.capex_musd, c) || 0);
          var jobs = amount * (pick(cr.jobs_k, c) || 0);
          var land = amount * (pick(cr.land_km2, c) || 0);
          spend[lever] = (spend[lever] || 0) + cost; moneyLeft -= cost;
          workers[lever] = (workers[lever] || 0) + jobs; workersLeft -= jobs;
          landYear[lever] = (landYear[lever] || 0) + land; landLeft -= land; landUsed += land;
          delivered[lever] = (delivered[lever] || 0) + amount;
          if (isUnderWay) underWay[lever] = (underWay[lever] || 0) + amount;
          if (BUILD_LEVERS.indexOf(lever) >= 0) { cum[lever] += amount; rateLeft[lever] -= amount; }
          if (lever === "batteries") storage += amount;
          else if (lever === "lines") room += amount * pick(cr.room_gw_per_km, c);
          else if (cr.cf) {
            var twh = amount * pick(cr.cf, c) * 8.76;
            newTwh[lever] += twh; addedTwh += twh;
            // Projects already under way hold connection agreements, so they are never cut, but they
            // do use up the room the grid makes each year.
            if (cr.uses_grid_room) room = isUnderWay ? Math.max(0, room - amount) : room - amount;
          }
        }

        // 1. Projects already under way before the plan starts. Taken as secured: they are
        //    not cut by any limit, but they do use workers, money and land.
        BUILD_LEVERS.forEach(function (l) {
          var cr = data.cards[l].regions[rid];
          if (cr && cr.base_per_year > 0 && year <= cr.under_way_through) apply(l, cr.base_per_year, true);
        });

        // 2. The plan's actions, in the plan's own order.
        queues.forEach(function (q) {
          var a = q.a, lever = a.lever, cr = data.cards[lever].regions[rid];
          var asked = (q.arrivals[year] || 0) + q.backlog;
          if (asked <= EPS) return;
          var caps = [];
          if (lever === "coal_retirement") caps.push(["coal_left", coalGw]);
          if (BUILD_LEVERS.indexOf(lever) >= 0) caps.push(["build_rate", Math.max(0, rateLeft[lever])]);
          var unitCost = pick(cr.capex_musd, c) || 0, unitJobs = pick(cr.jobs_k, c) || 0, unitLand = pick(cr.land_km2, c) || 0;
          if (unitJobs > 0) caps.push(["workers", Math.max(0, workersLeft) / unitJobs]);
          if (unitCost > 0 && budget < Infinity) caps.push(["money", Math.max(0, moneyLeft) / unitCost]);
          if (unitLand > 0 && landBudget < Infinity) caps.push(["land", Math.max(0, landLeft) / unitLand]);
          if (cr.uses_grid_room) caps.push(["grid", Math.max(0, room)]);
          var give = asked, binding = null;
          caps.forEach(function (cap) { if (cap[1] < give - EPS) { give = cap[1]; binding = cap[0]; } });
          give = Math.max(0, give);
          if (give > EPS) {
            if (lever === "coal_retirement") { coalGw -= give; spend[lever] = (spend[lever] || 0) + give * unitCost; moneyLeft -= give * unitCost; delivered[lever] = (delivered[lever] || 0) + give; }
            else if (lever === "training") { pool += give; spend[lever] = (spend[lever] || 0) + give * unitCost; moneyLeft -= give * unitCost; delivered[lever] = (delivered[lever] || 0) + give; }
            else apply(lever, give, false);
          }
          // Closing more coal than exists is not carried forward; everything else waits in line.
          q.backlog = lever === "coal_retirement" && binding === "coal_left" ? 0 : asked - give;
          out.log.push({ year: year, region: rid, action: a.index, lever: lever, asked: asked, delivered: give, lost: asked - give, binding: binding });
        });

        BUILD_LEVERS.forEach(function (l) { if ((delivered[l] || 0) > best[l]) best[l] = delivered[l]; });

        // 3. Balance the year's energy. New plants count for half of their first year.
        var solarWind = B.solar_twh + B.wind_twh + newTwh.large_solar + newTwh.rooftop_solar + newTwh.onshore_wind - addedTwh / 2;
        var firm = B.firm_clean_twh;
        var absorb = pick(P.direct_use_share, c) * demand + storage * pick(P.battery_twh_per_gwh, c);
        var usable = Math.min(solarWind, absorb, Math.max(0, demand - firm));
        var wasted = solarWind - usable;
        var clean = Math.min(demand, firm + usable);
        var need = demand - clean;
        var coalCap = coalGw * pick(P.coal_max_cf, c) * 8.76, gasCap = B.gas_gw * pick(P.gas_max_cf, c) * 8.76;
        var coalShare = B.coal_twh / (B.coal_twh + B.gas_twh);
        var coal = Math.min(coalCap, need * coalShare);
        var gas = Math.min(gasCap, need - coal);
        coal = Math.min(coalCap, need - gas);
        var shortfall = Math.max(0, need - coal - gas);
        // Demand that neither clean supply nor today's fossil plants can cover would in practice be met
        // by new fossil plants, imports, or not at all. It is reported on its own line and counted
        // here as fossil generation at the base-year mix of coal and gas.
        var gasShare = 1 - coalShare;
        var co2 = (coal + shortfall * coalShare) * pick(P.ef_coal, c) + (gas + shortfall * gasShare) * pick(P.ef_gas, c);
        var fuel = P.fuel_coal_usd_mwh ? (coal + shortfall * coalShare) * pick(P.fuel_coal_usd_mwh, c) + (gas + shortfall * gasShare) * pick(P.fuel_gas_usd_mwh, c) : null; // million USD
        var spendTotal = 0; Object.keys(spend).forEach(function (k) { spendTotal += spend[k]; });
        var workersTotal = 0; Object.keys(workers).forEach(function (k) { workersTotal += workers[k]; });

        series.push({
          year: year, demand: demand, firm_clean: firm, solar_wind: solarWind, usable_solar_wind: usable, wasted: wasted,
          clean: clean, coal: coal, gas: gas, shortfall: shortfall, clean_share: clean / demand, co2_mt: co2, fuel_musd: fuel,
          spend_musd: spendTotal, spend_by_lever: spend, budget_musd: budget < Infinity ? budget : null,
          workers_k: workersTotal, workers_by_lever: workers, pool_k: pool,
          land_km2: landUsed, land_by_lever_year: landYear, land_budget_km2: landBudget < Infinity ? landBudget : null,
          grid_room_gw: room, grid_room_start_gw: roomStart, storage_gwh: storage, coal_gw: coalGw,
          delivered: delivered, under_way: underWay, cumulative: Object.assign({}, cum)
        });
      });

      var actionTotals = {};
      queues.forEach(function (q) {
        var arrived = 0;
        Object.keys(q.arrivals).forEach(function (yy) { if (+yy <= last) arrived += q.arrivals[yy]; });
        actionTotals[q.a.index] = { arrived: arrived, waiting: q.backlog, delivered: arrived - q.backlog };
      });
      out.regions[rid] = { series: series, rules: rules, base: B, actions: actionTotals };
    });
    return out;
  }

  /** Headline results for one region of one run. Reports; does not judge. */
  function summarize(run, rid) {
    var s = run.regions[rid].series, base = run.regions[rid].base;
    var lastRow = s[s.length - 1];
    var fossil0 = base.coal_twh + base.gas_twh;
    // The turn: the year fossil generation peaks, if it is lower by the end.
    var peakYear = base.year, peak = fossil0;
    s.forEach(function (r) { var f = r.coal + r.gas + r.shortfall; if (f >= peak - 1e-6) { peak = f; peakYear = r.year; } });
    var lastFossil = lastRow.coal + lastRow.gas + lastRow.shortfall;
    var turn = lastFossil < peak - 1e-6 ? peakYear : null;
    var cleanYear = null;
    s.forEach(function (r) { if (cleanYear == null && r.clean_share >= 0.995) cleanYear = r.year; });
    var sum = function (k) { return s.reduce(function (t, r) { return t + (r[k] || 0); }, 0); };
    var maxOf = function (k) { return s.reduce(function (m, r) { return r[k] > m.v ? { v: r[k], y: r.year } : m; }, { v: -Infinity, y: null }); };
    var log = run.log.filter(function (e) { return e.region === rid; });
    var asked = {}, got = {};
    // asked counts each unit once (first arrival), so compare delivered with what arrived in total
    var lostByLimit = {}, yearsBinding = {};
    log.forEach(function (e) {
      if (e.binding) {
        lostByLimit[e.binding] = (lostByLimit[e.binding] || 0) + 1;
        (yearsBinding[e.binding] = yearsBinding[e.binding] || {})[e.year] = true;
      }
      got[e.action] = (got[e.action] || 0) + e.delivered;
    });
    return {
      region: rid, case: run.case,
      turn_year: turn, clean_electricity_year: cleanYear,
      clean_share_start: (base.demand_twh - fossil0) / base.demand_twh,
      clean_share_2035: (s.filter(function (r) { return r.year === 2035; })[0] || lastRow).clean_share,
      clean_share_end: lastRow.clean_share,
      co2_start_mt: null, co2_end_mt: lastRow.co2_mt, co2_total_mt: sum("co2_mt"),
      spend_total_bn: sum("spend_musd") / 1000, spend_peak_bn: maxOf("spend_musd").v / 1000, spend_peak_year: maxOf("spend_musd").y,
      fuel_total_bn: s[0].fuel_musd == null ? null : sum("fuel_musd") / 1000,
      workers_peak_k: maxOf("workers_k").v, workers_peak_year: maxOf("workers_k").y,
      land_end_km2: lastRow.land_km2,
      wasted_total_twh: sum("wasted"), shortfall_total_twh: sum("shortfall"),
      shortfall_years: s.filter(function (r) { return r.shortfall > 0.5; }).map(function (r) { return r.year; }),
      delivered_by_action: got,
      asked_units: Object.keys(run.regions[rid].actions).length,
      delivered_share: (function () {
        // Share of each action's arrivals that was delivered by the last year, averaged over actions.
        var a = run.regions[rid].actions, ks = Object.keys(a).filter(function (k) { return a[k].arrived > 0; });
        if (!ks.length) return null;
        return ks.reduce(function (t, k) { return t + Math.max(0, a[k].delivered) / a[k].arrived; }, 0) / ks.length;
      })(),
      binding_years: Object.keys(yearsBinding).reduce(function (o, k) { o[k] = Object.keys(yearsBinding[k]).length; return o; }, {})
    };
  }

  /**
   * Pinch points: for each action, what the plan had asked for by the last year and what
   * arrived, and for each limit, how much delivery it held back (in unit-years of delay).
   */
  function pinchPoints(run, rid, data) {
    var log = run.log.filter(function (e) { return e.region === rid && e.binding; });
    var byLimit = {};
    log.forEach(function (e) {
      var k = e.binding;
      var p = byLimit[k] || (byLimit[k] = { limit: k, label: LIMITS[k], years: {}, levers: {}, first: e.year, last: e.year, count: 0 });
      p.years[e.year] = Math.max(p.years[e.year] || 0, e.asked > 0 ? e.lost / e.asked : 0);
      var lv = p.levers[e.lever] || (p.levers[e.lever] = { lever: e.lever, unit_years: 0 });
      lv.unit_years += e.lost;
      p.first = Math.min(p.first, e.year); p.last = Math.max(p.last, e.year); p.count++;
    });
    return Object.keys(byLimit).map(function (k) {
      var p = byLimit[k];
      p.year_count = Object.keys(p.years).length;
      p.levers = Object.keys(p.levers).map(function (l) { return p.levers[l]; });
      return p;
    }).sort(function (a, b) { return b.year_count - a.year_count; });
  }

  /** Run a plan under all three cases, plus the same settings with no actions for comparison. */
  function runAll(plan, data, options) {
    var res = { plan: plan, errors: validatePlan(plan, data), cases: {}, reference: {} };
    if (res.errors.length) return res;
    var empty = { settings: plan.settings, actions: [] };
    data.meta.cases.forEach(function (c) {
      res.cases[c] = runCase(plan, data, c, options);
      res.reference[c] = runCase(empty, data, c, options);
    });
    return res;
  }

  return { runCase: runCase, runAll: runAll, summarize: summarize, pinchPoints: pinchPoints, validatePlan: validatePlan, LIMITS: LIMITS, BUILD_LEVERS: BUILD_LEVERS };
});
