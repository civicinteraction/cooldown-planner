const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path");
const E = require("../web/ceilings.js");
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/ceilings.json"), "utf8"));
const near = (a, b, t) => assert.ok(Math.abs(a - b) < (t || 1e-6), a + " vs " + b);
const empty = { asks: {}, actions: [] };
const C = (y, p, l) => E.ceiling(y, p || empty, D, "mid", l);
const solar = D.levers[0].baseline_gw, wind = D.levers[1].baseline_gw, bat = D.levers[2].baseline_gw;

test("the pool floors are the sum of the 2025 additions, which were counted", () => {
  near(D.stages.find(s => s.id === "connection").floor, solar + wind + bat, 0.002);
  assert.strictEqual(D.stages.find(s => s.id === "connection").multiple.basis, "counted");
});

test("with no actions each lever meets its own tightest stage or what the levers ahead of it leave", () => {
  const s = C(2027, empty, "solar"), w = C(2027, empty, "wind"), b = C(2027, empty, "batteries");
  assert.strictEqual(s.binding, "solar_consent"); near(s.value, solar * 1.25, 0.01);
  assert.strictEqual(w.binding, "wind_consent"); near(w.value, wind * 1.10, 0.01);
  assert.strictEqual(b.binding, "connection");     // what solar and wind leave of the shared queue: exactly batteries' 2025 count
  near(b.value, bat, 0.003);
});

test("raising one lever's ask squeezes the lever behind it in the priority order", () => {
  const p = { asks: { solar: [{ year: 2027, gw: 35.7 }] }, actions: [] };
  const b = C(2027, p, "batteries");
  assert.ok(b.value < bat - 5);
  near(b.value, D.stages.find(s => s.id === "connection").floor - 35.7 - wind, 0.01);
});

test("reordering the priority gives batteries the whole queue first", () => {
  const p = { asks: {}, actions: [], priority: ["batteries", "wind", "solar"] };
  const b = C(2027, p, "batteries");
  assert.strictEqual(b.binding, "battery_cells");
  const s = C(2027, p, "solar");
  assert.ok(s.value <= solar * 1.25 + 1e-6);
});

test("an action changes nothing until its lead time has run, then helps every lever on the pool", () => {
  const p = { asks: {}, actions: [{ action: "connect_manage", start: 2027 }] };   // mid lead 3: lands 2030
  near(C(2029, p, "batteries").value, C(2029, empty, "batteries").value);
  assert.ok(C(2030, p, "batteries").value > C(2030, empty, "batteries").value + 1);
});

test("an action on one lever's own stage changes only that lever", () => {
  const p = { asks: {}, actions: [{ action: "wind_siting_deadline", start: 2027 }] };
  assert.ok(C(2031, p, "wind").value > C(2031, empty, "wind").value + 1);
  near(C(2031, p, "solar").value, C(2031, empty, "solar").value);
});

test("fractional lead times land in the next whole year", () => {
  const act = D.actions.find(a => a.id === "train");
  assert.strictEqual(E.landYear(act, 2027, "mid"), 2032);
  assert.strictEqual(E.landYear(act, 2027, "easy"), 2031);
});

test("an action can be in the plan once", () => {
  const errs = E.validatePlan({ actions: [{ action: "gets", start: 2027 }, { action: "gets", start: 2028 }] }, D);
  assert.ok(errs.length === 1 && /twice/.test(errs[0]));
});

test("a share taken by other uses lowers the pool for every lever", () => {
  const p = { asks: {}, actions: [], others: { workers: 0.5 } };
  const w = C(2027, p, "solar").stages.find(s => s.id === "workers");
  const w0 = C(2027, empty, "solar").stages.find(s => s.id === "workers");
  near(w.cap, w0.cap * 0.5);
});

test("the ledger's draws plus what is left equal the pool after other uses", () => {
  const p = { asks: { solar: [{ year: 2027, gw: 30 }] }, actions: [], others: { connection: 0.1 } };
  E.ledger(p, D, "mid").forEach(L => L.rows.forEach(r => {
    const drawn = Object.keys(r.draws).reduce((t, k) => t + r.draws[k], 0);
    near(drawn + r.left, r.pool - r.others, 1e-6);
  }));
});

test("reach is at least the current ceiling", () => {
  ["solar", "wind", "batteries"].forEach(l => assert.ok(E.reach(2040, empty, D, "mid", l).value >= C(2040, empty, l).value - 1e-9));
});

test("backward: a target one year out is too late and reports it", () => {
  const r = E.backward({ lever: "solar", year: 2028, gw: 45 }, empty, D, "mid");
  assert.strictEqual(r.met, false);
  assert.ok(r.too_late.length >= 1 && r.added.length === 0);
});

test("backward: each lever's target is met with actions that land by the target year", () => {
  [["solar", 2040, 45], ["wind", 2036, 12], ["batteries", 2036, 17.5]].forEach(([lever, year, gw]) => {
    const r = E.backward({ lever, year, gw }, empty, D, "mid");
    assert.strictEqual(r.met, true, lever + " " + JSON.stringify(r.note) + " " + r.ceiling.value);
    r.plan.actions.forEach(e => { assert.ok(E.landYear(D.actions.find(a => a.id === e.action), e.start, "mid") <= year); assert.ok(e.start >= D.meta.first_year); });
    assert.ok(E.ceiling(year, r.plan, D, "mid", lever).value >= gw - 1e-6);
  });
});

test("backward: a binding stage with no easing action is reported, not guessed", () => {
  const r = E.backward({ lever: "batteries", year: 2040, gw: 60 }, { asks: {}, actions: [] }, D, "mid");
  assert.strictEqual(r.met, false);
  assert.ok(r.note);
});

test("backward: the plan is not changed in place, and 'now' starts everything in the first year", () => {
  const p = { asks: {}, actions: [{ action: "gets", start: 2027 }] };
  const r = E.backward({ lever: "solar", year: 2040, gw: 45 }, p, D, "mid", { schedule: "now" });
  assert.strictEqual(p.actions.length, 1);
  r.plan.actions.forEach(e => assert.strictEqual(e.start, D.meta.first_year));
});

test("the start-by timeline covers a lever's own stages and the pools it uses, and marks starts before the first plan year", () => {
  const rows = E.startBy({ lever: "wind", year: 2031, gw: 10 }, empty, D, "mid");
  const ids = rows.map(r => r.id);
  assert.ok(ids.includes("wind_consent") && ids.includes("connection") && !ids.includes("solar_consent"));
  const wc = rows.find(r => r.id === "wind_consent");
  near(wc.start_by, 2031 - 10);
  assert.ok(wc.too_late);
});

test("forward: an action shows what it adds in each year", () => {
  const f = E.forward(empty, D, "mid", "solar", "siting_deadline", 2027);
  assert.strictEqual(f.lands, 2030);
  assert.ok(f.rows.find(r => r.year === 2030).after > f.rows.find(r => r.year === 2030).before);
});

test("costs: actions with no cost found are listed, not counted as zero", () => {
  const c = E.costs({ actions: [{ action: "gets", start: 2027 }, { action: "connect_manage", start: 2027 }] }, D);
  near(c.known_musd, 100);
  assert.deepStrictEqual(c.unknown, ["Faster connection process (connect-and-manage)"]);
});

test("ask series is a straight line between asks", () => {
  const a = E.askSeries({ asks: { solar: [{ year: 2027, gw: 30 }, { year: 2031, gw: 50 }] } }, D, "solar");
  near(a.find(r => r.year === 2029).gw, 40);
  assert.strictEqual(E.askSeries(empty, D, "wind"), null);
});

test("every figure id the data names resolves, and every number carries a basis", () => {
  const ids = new Set();
  D.stages.forEach(s => { [s.multiple, s.growth, s.project_lead].forEach(x => x && (x.ids || []).forEach(i => ids.add(i))); s.evidence.forEach(e => ids.add(e[1])); });
  D.actions.forEach(a => [a.effect, a.lead, a.cost].forEach(x => x && (x.ids || []).forEach(i => ids.add(i))));
  D.stages.forEach(s => s.careers.forEach(c => ["jobs","growth","openings","pay","time","paid_training","gap"].forEach(f => c[f] && c[f].ids.forEach(i => ids.add(i)))));
  ids.forEach(i => assert.ok(D.figures[i], "missing figure " + i));
  D.stages.forEach(s => assert.ok(["counted", "modeled", "assumed"].includes(s.multiple.basis)));
  D.actions.forEach(a => assert.ok(a.effect.basis && a.lead.basis));
});

test("every stage has a careers card, and a field with no figure is null, never a made-up value", () => {
  D.stages.forEach(s => { assert.ok(s.careers.length >= 1); s.careers.forEach(c => ["jobs","growth","openings","pay","time","paid_training","gap"].forEach(f => assert.ok(c[f] === null || (c[f].text && c[f].ids.length >= 1)))); });
});

test("every career card has a durability line that says nothing is projected past 2035, and every figure it uses resolves", () => {
  D.stages.forEach(s => s.careers.forEach(c => {
    assert.ok(c.durability.length >= 2);
    assert.match(c.durability[0].text, /past 2035/);
    c.durability.forEach(d => d.ids.forEach(i => assert.ok(D.figures[i], "missing " + i)));
  }));
  const solar = D.stages.find(s => s.id === "workers").careers.find(c => c.role === "Solar installers");
  assert.ok(solar.durability.some(d => /60%, 50% or 43%/.test(d.text)));
});
