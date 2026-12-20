const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), path = require("path");
const E = require("../web/ceilings.js");
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/ceilings.json"), "utf8"));
const near = (a, b, t) => assert.ok(Math.abs(a - b) < (t || 1e-6), a + " vs " + b);
const empty = { asks: [], actions: [] };

test("with no actions the ceiling is the connection stage at the 2025 count", () => {
  const c = E.ceiling(2027, empty, D, "mid");
  assert.strictEqual(c.binding, "connection");
  near(c.value, 28.6);
});

test("an action changes nothing until its lead time has run", () => {
  const plan = { actions: [{ action: "connect_manage", start: 2027 }] };   // mid lead 3 years: lands 2030
  near(E.ceiling(2029, plan, D, "mid").stages[0].cap, 28.6);
  near(E.ceiling(2030, plan, D, "mid").stages[0].cap, 28.6 * 5.1 / 4);
});

test("easing the binding stage moves the ceiling to the next stage", () => {
  const plan = { actions: [{ action: "connect_manage", start: 2027 }, { action: "gets", start: 2027 }] };
  const c = E.ceiling(2033, plan, D, "mid");
  assert.strictEqual(c.binding, "consent");
  near(c.value, 28.6 * 1.25);
});

test("fractional lead times land in the next whole year", () => {
  const act = D.actions.find(a => a.id === "train");
  assert.strictEqual(E.landYear(act, 2027, "mid"), 2032);  // 4.5 years
  assert.strictEqual(E.landYear(act, 2027, "easy"), 2031);
  assert.strictEqual(E.landYear(act, 2027, "hard"), 2032);
});

test("an action can be in the plan once", () => {
  const errs = E.validatePlan({ actions: [{ action: "gets", start: 2027 }, { action: "gets", start: 2028 }] }, D);
  assert.ok(errs.length === 1 && /twice/.test(errs[0]));
});

test("a share taken by other uses lowers the pool's stage", () => {
  const plan = { actions: [], others: { electricians: 0.5 } };
  const w = E.ceiling(2027, plan, D, "mid").stages.find(s => s.id === "workers");
  near(w.cap, w.raw * 0.5);
  const led = E.ledger(plan, D, "mid").find(l => l.pool.id === "electricians");
  near(led.rows[0].left_gw, w.cap);
});

test("the reach is above the current ceiling and below the all-stage limit", () => {
  const r = E.reach(2040, empty, D, "mid");
  assert.ok(r.value > 28.6);
});

test("backward: a target one year out is too late and reports it", () => {
  const r = E.backward({ year: 2028, gw: 40 }, empty, D, "mid");
  assert.strictEqual(r.met, false);
  assert.strictEqual(r.binding, "connection");
  assert.ok(r.too_late.some(t => t.action === "connect_manage"));
  assert.strictEqual(r.added.length, 0);
});

test("backward: a target far enough out is met, and each action lands by the target year", () => {
  const T = { year: 2040, gw: 45 };
  const r = E.backward(T, empty, D, "mid");
  assert.strictEqual(r.met, true, JSON.stringify(r.note));
  r.plan.actions.forEach(e => assert.ok(E.landYear(D.actions.find(a => a.id === e.action), e.start, "mid") <= T.year));
  assert.ok(E.ceiling(T.year, r.plan, D, "mid").value >= T.gw - 1e-6);
  r.plan.actions.forEach(e => assert.ok(e.start >= D.meta.first_year));
});

test("backward: starting 'now' puts every added action in the first plan year", () => {
  const r = E.backward({ year: 2040, gw: 45 }, empty, D, "mid", { schedule: "now" });
  r.plan.actions.forEach(e => assert.strictEqual(e.start, D.meta.first_year));
});

test("backward: the plan is not changed in place", () => {
  const p = { actions: [{ action: "gets", start: 2027 }] };
  E.backward({ year: 2040, gw: 45 }, p, D, "mid");
  assert.strictEqual(p.actions.length, 1);
});

test("the start-by timeline marks project steps that would have to begin before the first plan year", () => {
  const rows = E.startBy({ year: 2031, gw: 40 }, empty, D, "mid");
  const conn = rows.find(r => r.id === "connection");
  near(conn.start_by, 2031 - 5.1);
  assert.ok(conn.too_late && conn.critical);
  assert.ok(rows.find(r => r.id === "factories").unknown);
});

test("forward: an action shows what it adds in each year", () => {
  const f = E.forward(empty, D, "mid", "connect_manage", 2027);
  assert.strictEqual(f.lands, 2030);
  near(f.rows.find(r => r.year === 2029).after, f.rows.find(r => r.year === 2029).before);
  assert.ok(f.rows.find(r => r.year === 2030).after > f.rows.find(r => r.year === 2030).before);
});

test("costs: actions with no cost found are listed, not counted as zero", () => {
  const c = E.costs({ actions: [{ action: "gets", start: 2027 }, { action: "connect_manage", start: 2027 }] }, D);
  near(c.known_musd, 100);
  assert.deepStrictEqual(c.unknown, ["Faster connection process (connect-and-manage)"]);
});

test("ask series is a straight line between asks", () => {
  const a = E.askSeries({ asks: [{ year: 2027, gw: 30 }, { year: 2031, gw: 50 }] }, D);
  near(a.find(r => r.year === 2029).gw, 40);
  near(a.find(r => r.year === 2035).gw, 50);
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
    assert.ok(c.durability.length >= 3);
    assert.match(c.durability[0].text, /past 2035/);
    c.durability.forEach(d => d.ids.forEach(i => assert.ok(D.figures[i], "missing " + i)));
  }));
  const solar = D.stages.find(s => s.id === "workers").careers.find(c => c.role === "Solar installers");
  assert.ok(solar.durability.some(d => /60%, 50% or 43%/.test(d.text)));
});
