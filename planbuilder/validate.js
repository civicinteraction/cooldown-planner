#!/usr/bin/env node
/*
 * Card validator. Checks that every number the engine reads says where it came from.
 *   node planbuilder/validate.js
 * Exits with an error if a value lacks a basis, a source that exists, or an explanation,
 * if a sourced figure lacks a link and a quote, or if a card lacks one of its parts.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const data = JSON.parse(fs.readFileSync(path.join(__dirname, "data", "data.json"), "utf8"));
const E = require("./web/engine.js");
const problems = [];
const BASES = ["counted", "modeled", "assumed"];
let values = 0, byBasis = { counted: 0, modeled: 0, assumed: 0 };

function checkValue(where, v) {
  values++;
  for (const c of data.meta.cases) if (typeof v[c] !== "number" || !isFinite(v[c])) problems.push(`${where}: no number for the ${c} case`);
  if (!BASES.includes(v.basis)) problems.push(`${where}: basis must be one of ${BASES.join(", ")}`); else byBasis[v.basis]++;
  if (!v.how || v.how.length < 10) problems.push(`${where}: no explanation of how it was computed`);
  if (!Array.isArray(v.from)) problems.push(`${where}: no source list`);
  else for (const id of v.from) if (!data.figures[id] && !data.files[id]) problems.push(`${where}: source "${id}" is not in the saved sources`);
  if (v.basis !== "assumed" && (!v.from || !v.from.length)) problems.push(`${where}: a ${v.basis} value needs at least one source`);
}
const isValue = (v) => v && typeof v === "object" && "mid" in v;

for (const [fid, fig] of Object.entries(data.figures)) {
  if (!["counted", "modeled", "announced", "assumed"].includes(fig.basis)) problems.push(`figure ${fid}: unknown basis`);
  if (!fig.doesnt_settle) problems.push(`figure ${fid}: does not say what it leaves open`);
  if (fig.basis !== "assumed") {
    if (!fig.url) problems.push(`figure ${fid}: no link`);
    if (!fig.quote) problems.push(`figure ${fid}: no quote from the source`);
    if (!fig.who) problems.push(`figure ${fid}: does not say who counted or modeled it`);
  }
}
const PARTS = ["name", "kind", "unit", "what_it_is", "what_it_gives", "how_used", "in_the_way", "who_decides", "learn_more"];
for (const [cid, card] of Object.entries(data.cards)) {
  for (const part of PARTS) if (card[part] == null || card[part].length === 0) problems.push(`card ${cid}: missing "${part}"`);
  for (const o of card.in_the_way || []) for (const l of o.loosened_by) if (!data.cards[l]) problems.push(`card ${cid}: obstacle points to unknown lever "${l}"`);
  for (const [rid, cr] of Object.entries(card.regions)) {
    if (!data.regions[rid]) problems.push(`card ${cid}: unknown region ${rid}`);
    if (!cr.lead_years) problems.push(`card ${cid} (${rid}): no lead time`);
    for (const [k, v] of Object.entries(cr)) if (isValue(v)) checkValue(`card ${cid} (${rid}) ${k}`, v);
  }
}
for (const [rid, R] of Object.entries(data.regions)) {
  for (const [k, v] of Object.entries(R.params)) if (isValue(v)) checkValue(`region ${rid} ${k}`, v);
  const b = R.base;
  const sum = b.solar_twh + b.wind_twh + b.firm_clean_twh + b.coal_twh + b.gas_twh;
  if (Math.abs(sum - b.demand_twh) > 0.5) problems.push(`region ${rid}: base-year supply (${sum.toFixed(1)}) does not equal demand (${b.demand_twh})`);
}
for (const f of fs.readdirSync(path.join(__dirname, "plans"))) {
  const plan = JSON.parse(fs.readFileSync(path.join(__dirname, "plans", f), "utf8"));
  for (const e of E.validatePlan(plan, data)) problems.push(`plan ${f}: ${e}`);
}
console.log(`${Object.keys(data.cards).length} cards, ${values} engine values: ${byBasis.counted} counted, ${byBasis.modeled} modeled, ${byBasis.assumed} assumed. ${Object.keys(data.figures).length} saved figures.`);
if (problems.length) { console.error(`${problems.length} problems:\n- ` + problems.join("\n- ")); process.exit(1); }
console.log("All values name a basis, a saved source and how they were computed. Nothing here is person-checked.");
