#!/usr/bin/env node
/*
 * Run a plan file from the command line and print its scorecard and pinch-point log.
 *   node planbuilder/cli.js planbuilder/plans/recent-pace.json [--case mid] [--log] [--beyond-record]
 * The output reports what the engine computed. It does not grade the plan.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const E = require("./web/engine.js");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "data.json"), "utf8"));

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
if (!file) { console.error("usage: node cli.js <plan.json> [--case hard|mid|easy] [--log] [--beyond-record]"); process.exit(2); }
const only = args.includes("--case") ? args[args.indexOf("--case") + 1] : null;
const plan = JSON.parse(fs.readFileSync(file, "utf8"));
const res = E.runAll(plan, data, { beyondRecord: args.includes("--beyond-record") });
if (res.errors.length) { console.error("This plan cannot run:\n- " + res.errors.join("\n- ")); process.exit(1); }

const CASE = { hard: "harder case", mid: "middle case", easy: "easier case" };
const n = (v, d = 0) => (v == null ? "not computed" : v.toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: d }));
const pct = (v) => (v * 100).toFixed(0) + "%";
const yr = (v) => (v == null ? "not by 2050" : String(v));
const range = (fn) => ["hard", "mid", "easy"].map(fn).join(" / ");

console.log(`Plan: ${plan.name || file}`);
console.log("Modeled by the plan builder engine (phase 1: electricity only). Each line shows harder / middle / easier case.");
console.log("Not person-checked. Several inputs are placeholders; see planbuilder/README.md.\n");
for (const rid of Object.keys(data.regions)) {
  const S = {}; for (const c of data.meta.cases) S[c] = E.summarize(res.cases[c], rid);
  const R = {}; for (const c of data.meta.cases) R[c] = E.summarize(res.reference[c], rid);
  console.log(`== ${data.regions[rid].name} ==`);
  console.log(`  Clean share of electricity, ${data.meta.base_year} (counted): ${pct(S.mid.clean_share_start)}`);
  console.log(`  Clean share in 2035:            ${range((c) => pct(S[c].clean_share_2035))}`);
  console.log(`  Clean share in 2050:            ${range((c) => pct(S[c].clean_share_end))}`);
  console.log(`  Year fossil generation peaks:   ${range((c) => yr(S[c].turn_year))}`);
  console.log(`  Year clean covers all demand:   ${range((c) => yr(S[c].clean_electricity_year))}`);
  console.log(`  CO2 from power, 2026-2050 (Mt): ${range((c) => n(S[c].co2_total_mt))}   with nothing new started: ${range((c) => n(R[c].co2_total_mt))}`);
  console.log(`  Spending, 2026-2050 ($bn):      ${range((c) => n(S[c].spend_total_bn))}`);
  console.log(`  Peak yearly spending ($bn):     ${range((c) => `${n(S[c].spend_peak_bn)} in ${S[c].spend_peak_year}`)}`);
  console.log(`  Fuel bill, 2026-2050 ($bn):     ${range((c) => n(S[c].fuel_total_bn))}   with nothing new started: ${range((c) => n(R[c].fuel_total_bn))}`);
  console.log(`  Peak workers (thousand):        ${range((c) => `${n(S[c].workers_peak_k)} in ${S[c].workers_peak_year}`)}`);
  console.log(`  New land by 2050 (km²):         ${range((c) => n(S[c].land_end_km2))}`);
  console.log(`  Wind and solar wasted (TWh):    ${range((c) => n(S[c].wasted_total_twh))}`);
  console.log(`  Beyond today's fossil fleet (TWh):${range((c) => n(S[c].shortfall_total_twh))}`);
  console.log(`  Share of the plan delivered:    ${range((c) => (S[c].delivered_share == null ? "no actions" : pct(S[c].delivered_share)))}`);
  for (const c of only ? [only] : ["mid"]) {
    const pp = E.pinchPoints(res.cases[c], rid, data);
    console.log(`  Pinch points, ${CASE[c]}:` + (pp.length ? "" : " none"));
    for (const p of pp) {
      const levers = p.levers.map((l) => `${data.cards[l.lever].name.toLowerCase()} (${n(l.unit_years)} ${data.cards[l.lever].unit}-years late)`).join("; ");
      console.log(`    ${p.label}: cut delivery in ${p.year_count} years (${p.first}-${p.last}). ${levers}`);
    }
  }
  console.log("");
}
if (args.includes("--log")) {
  const c = only || "mid";
  console.log(`Asked and delivered, ${CASE[c]} (year, region, lever, asked, delivered, limit):`);
  for (const e of res.cases[c].log) console.log(`  ${e.year} ${e.region} ${e.lever.padEnd(18)} ${n(e.asked, 1).padStart(10)} ${n(e.delivered, 1).padStart(10)}  ${e.binding ? E.LIMITS[e.binding] : ""}`);
}
