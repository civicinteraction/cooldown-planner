"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../web/engine.js");
const data = require("../data/data.json");
const plans = { recent: require("../plans/recent-pace.json"), lines: require("../plans/lines-first.json"), none: require("../plans/under-way-only.json") };
const run = (plan, c = "mid", o) => E.runCase(plan, data, c, o);
const us = (r) => r.regions.us.series;
const one = (extra, settings) => ({ settings: settings || {}, actions: extra });

test("the same plan always gives the same result", () => {
  assert.deepEqual(run(plans.lines), run(plans.lines));
});

test("each year's supply adds up to demand", () => {
  for (const c of data.meta.cases) for (const rid of ["us", "in"]) for (const r of run(plans.lines, c).regions[rid].series) {
    assert.ok(Math.abs(r.clean + r.coal + r.gas + r.shortfall - r.demand) < 1e-6, `${rid} ${r.year}`);
    assert.ok(r.wasted >= -1e-9 && r.shortfall >= -1e-9 && r.coal >= -1e-9 && r.gas >= -1e-9);
    assert.ok(Math.abs(r.usable_solar_wind + r.wasted - r.solar_wind) < 1e-6);
  }
});

test("a plan with no actions logs nothing and only finishes what is under way", () => {
  const r = run(plans.none);
  assert.equal(r.log.length, 0);
  const last = us(r).at(-1);
  assert.equal(last.delivered.large_solar, undefined);
  assert.ok(Math.abs(last.cumulative.large_solar - 28.6 * 5) < 1e-6);
});

test("nothing is delivered before its lead time", () => {
  const r = run(one([{ lever: "large_solar", region: "us", start: 2026, end: 2026, per_year: 10 }]));
  const first = r.log.find((e) => e.delivered > 0);
  assert.equal(first.year, 2026 + data.cards.large_solar.regions.us.lead_years.mid);
});

test("delivery never exceeds what was asked, and what arrived is either delivered or waiting", () => {
  for (const c of data.meta.cases) {
    const r = run(plans.lines, c);
    for (const e of r.log) assert.ok(e.delivered <= e.asked + 1e-9 && e.delivered >= 0);
    for (const rid of ["us", "in"]) for (const [i, a] of Object.entries(r.regions[rid].actions)) {
      const got = r.log.filter((e) => e.region === rid && e.action === +i).reduce((t, e) => t + e.delivered, 0);
      // coal retirement drops requests once no plants are left, so it is checked as an upper bound
      if (plans.lines.actions[i].lever === "coal_retirement") assert.ok(got <= a.arrived + 1e-6);
      else assert.ok(Math.abs(got + a.waiting - a.arrived) < 1e-6, `${rid} action ${i}`);
    }
  }
});

test("a small budget cuts delivery and is named as the limit", () => {
  const r = run(one([{ lever: "rooftop_solar", region: "us", start: 2028, end: 2035, per_year: 20 }], { us: { budget_bn_per_year: 20 } }));
  assert.ok(r.log.some((e) => e.binding === "money"));
  for (const row of us(r)) if (row.year > 2031) assert.ok(row.spend_musd <= 20000 + 1e-6);
});

test("a land budget cuts delivery and is named as the limit", () => {
  const r = run(one([{ lever: "large_solar", region: "in", start: 2026, end: 2040, per_year: 20 }], { in: { land_budget_km2: 1500 } }));
  assert.ok(r.log.some((e) => e.binding === "land"));
  assert.ok(r.regions.in.series.at(-1).land_km2 <= 1500 + 1e-6);
});

test("building lines makes room for more large solar", () => {
  const solar = { lever: "large_solar", region: "in", start: 2026, end: 2045, per_year: 60 };
  const without = run(one([solar]), "mid", { beyondRecord: true });
  const withLines = run(one([{ lever: "lines", region: "in", start: 2026, end: 2045, per_year: 6000 }, solar]), "mid", { beyondRecord: true });
  assert.ok(without.log.some((e) => e.binding === "grid"));
  assert.ok(withLines.regions.in.series.at(-1).cumulative.large_solar > without.regions.in.series.at(-1).cumulative.large_solar + 50);
});

test("a rule change shortens the lead time of projects started after it applies", () => {
  const line = { lever: "lines", region: "us", start: 2030, end: 2030, per_year: 1000 };
  const firstYear = (r) => r.log.find((e) => e.lever === "lines" && e.delivered > 0).year;
  const base = run(one([line]), "easy"), reformed = run(one([{ lever: "permitting_reform", region: "us", start: 2026 }, line]), "easy");
  assert.ok(firstYear(reformed) < firstYear(base));
  // in the hard case the reform is taken to change nothing
  assert.equal(firstYear(run(one([{ lever: "permitting_reform", region: "us", start: 2026 }, line]), "hard")), firstYear(run(one([line]), "hard")));
});

test("training enlarges the workforce after its lead time", () => {
  const r0 = run(plans.none), r1 = run(one([{ lever: "training", region: "us", start: 2026, end: 2030, per_year: 50 }]));
  assert.ok(us(r1).at(-1).pool_k > us(r0).at(-1).pool_k + 200);
  assert.equal(us(r1)[0].pool_k, us(r0)[0].pool_k);
});

test("closing coal lowers coal generation and cannot close more than exists", () => {
  const r = run(one([{ lever: "coal_retirement", region: "us", start: 2026, end: 2040, per_year: 30 }]));
  assert.ok(us(r).at(-1).coal_gw >= 0 && us(r).at(-1).coal_gw < 1e-6);
  assert.equal(us(r).at(-1).coal, 0);
  assert.ok(r.log.some((e) => e.binding === "coal_left"));
});

test("the build-rate record limits growth unless switched off", () => {
  const big = one([{ lever: "rooftop_solar", region: "us", start: 2026, end: 2030, per_year: 200 }]);
  assert.ok(run(big).log.some((e) => e.binding === "build_rate"));
  assert.ok(!run(big, "mid", { beyondRecord: true }).log.some((e) => e.binding === "build_rate"));
});

test("plans with mistakes are refused with a reason", () => {
  assert.ok(E.validatePlan({ actions: [{ lever: "fusion", region: "us", start: 2030, per_year: 1 }] }, data)[0].includes("unknown lever"));
  assert.ok(E.validatePlan({ actions: [{ lever: "large_solar", region: "us", start: 2020, per_year: 1 }] }, data).length);
  assert.ok(E.validatePlan({ actions: [{ lever: "connection_reform", region: "in", start: 2030 }] }, data)[0].includes("no card"));
  assert.ok(E.validatePlan({ actions: [{ lever: "large_solar", region: "us", start: 2030, per_year: -5 }] }, data).length);
  assert.equal(E.runAll({ actions: [{ lever: "fusion", region: "us", start: 2030 }] }, data).errors.length, 1);
});

test("the easier case never delivers a lower clean share than the harder case for the starter plans", () => {
  for (const p of Object.values(plans)) for (const rid of ["us", "in"]) {
    const s = Object.fromEntries(data.meta.cases.map((c) => [c, E.summarize(run(p, c), rid)]));
    assert.ok(s.easy.clean_share_end >= s.mid.clean_share_end - 1e-9 && s.mid.clean_share_end >= s.hard.clean_share_end - 1e-9);
  }
});

test("pinch points list each binding limit with the years and levers it held back", () => {
  const pp = E.pinchPoints(run(plans.lines), "us", data);
  assert.ok(pp.length > 0);
  for (const p of pp) { assert.ok(E.LIMITS[p.limit]); assert.ok(p.year_count > 0 && p.levers.length > 0); }
});
