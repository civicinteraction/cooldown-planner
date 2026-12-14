"""Every cost we can put a sourced number on, for the Mobilization path.

Builds a ledger by year: what is spent (gross), the cash it saves (fossil
investment and fuel no longer bought), and the net. Health and avoided climate
damage are shown beside the ledger, not netted into it. Unit costs and sector
totals are published figures from data/sources; where a published total is for
a net-zero-by-2050 path, the same total is spread over this path's shorter
build. Writes data/results/costs/results.json and ledger.csv.
"""
import os, json, csv, numpy as np
import pathway as pw, fairrun as fr

D = os.path.join(pw.HERE, "..", "data")
L = lambda *p: json.load(open(os.path.join(D, *p)))
S, PS, PUB = L("sources", "buildout_sources.json"), L("sources", "pathway_sources.json"), L("sources", "published_figures.json")
B, CP, INA, PW = L("results", "buildout", "results.json"), L("results", "carbon_price", "results.json"), L("results", "inaction", "results.json"), L("results", "pathway", "results.json")
P = pw.P; tier = P["tiers"]["mobilization"]; Y = pw.Y; ix = lambda y: int(y - fr.START)
etc = S["etc_finance_2023"]; e = etc["usd_bn_per_year"]; N = etc["years"]
sec = {k: pw.sector_remaining(tier["sectors"][k]) for k in tier["sectors"]}
mods, info = pw.emissions(pw.scenario("mobilization", removal_cap=0.0))
base = fr.base_series("CO2 FFI"); rem = info["fossil_remaining"]
done = B["fuller_estimate"]["basis"]["fossil_use_down_95pct_by"]
YEARS = list(range(2026, 2051))
cut = 1 - (1 - P["max_sector_cut"])
prog = {k: np.array([(sec[k][ix(y) - 1] - sec[k][ix(y)]) / cut for y in YEARS]) for k in sec}     # share of each sector's job done in year y; sums to 1
prog["all"] = sum(P["ffi_sector_shares"][k] * prog[k] for k in sec)
flat = lambda a, b: np.array([1.0 / (b - a + 1) if a <= y <= b else 0.0 for y in YEARS])
dem = B["fuller_estimate"]["cases"]; scale = {k: dem[k]["electricity_demand_when_done_twh"] / dem["middle"]["electricity_demand_when_done_twh"] for k in dem}
tn = lambda bn_per_year: bn_per_year * N / 1000.0                                                   # 30-year total, $ trillion

def line(label, low, mid, high, shape, kind, basis):
    return {"label": label, "total_usd_tn": [round(low, 1), round(mid, 1), round(high, 1)], "by_year_mid": (mid * shape), "kind": kind, "basis": basis}

gen = {k: np.array([next((r["generation_and_battery_usd_tn"] for r in dem[k]["schedule"] if r["year"] == y), 0.0) for y in YEARS]) for k in dem}
ld = S["ldes_council_2021"]["investment_usd_tn_by_2040"]; mk = S["mckinsey_2022"]
lines = [
 {"label": "Solar, wind and batteries", "total_usd_tn": [round(gen[k].sum(), 1) for k in ("low", "middle", "high")], "by_year_mid": gen["middle"], "kind": "computed here from counted unit costs",
  "basis": "scripts/buildout.py: gigawatts needed times IRENA 2024 installed costs; range is the ETC electricity demand range. ETC's own 30-year figure for generation is $%.0f trillion." % tn(e["power_generation"])},
 line("Grids and networks", tn(e["power_networks"]) * scale["low"], tn(e["power_networks"]), tn(e["power_networks"]) * scale["high"], prog["power"] * 0.5 + prog["all"] * 0.5, "modeled (ETC), respread",
      "ETC 30-year network total, scaled with the electricity demand range, spread over this path's build. BNEF's net-zero grid figure is $%d billion a year by 2030." % S["bnef_grids_2024"]["net_zero_grid_usd_bn_per_year_2030"]),
 line("Long-duration storage", ld[0], sum(ld) / 2, ld[1], prog["power"], "modeled (LDES Council), respread", "LDES Council cumulative investment by 2040 for 85 to 140 TWh. Batteries are in the first line."),
 line("Buildings: heat pumps, clean heating, retrofits", tn(e["heat_pumps"] + e["renewable_heating"]), tn(e["heat_pumps"] + e["renewable_heating"] + e["building_retrofits"]), tn(e["heat_pumps"] + e["renewable_heating"] + e["building_retrofits"]), prog["electrify"], "modeled (ETC), respread",
      "ETC 30-year totals. Low leaves out deep retrofits. IEA puts the extra upfront cost of heat pumps alone at $%d billion a year by 2030." % S["heat_pumps_iea_2022"]["extra_upfront_usd_bn_per_year_2030"]),
 line("Transport: charging, clean aviation and shipping", tn(e["charging_and_refuelling"]), tn(e["charging_and_refuelling"] + e["sustainable_aviation"] + e["shipping"]), tn(e["charging_and_refuelling"] + e["sustainable_aviation"] + e["shipping"]), prog["electrify"], "modeled (ETC), respread",
      "ETC 30-year totals; low is charging only. The vehicles themselves are not added: see vehicles note."),
 line("Industry: steel, cement, chemicals", tn(e["industry"]), tn(e["industry"]), tn(e["industry"]), prog["industry"], "modeled (ETC), respread", "ETC 30-year total; the extra capital beyond ordinary plant renewal."),
 line("Hydrogen production and pipes", tn(e["hydrogen"]), tn(e["hydrogen"]), tn(e["hydrogen"]), prog["industry"], "modeled (ETC), respread", "ETC 30-year total."),
 line("Fossil power plants closed early", mk["stranded_power_assets_usd_tn"], mk["stranded_power_assets_usd_tn"], S["imf_coal_2022"]["cost_usd_tn_present_value"], prog["power"], "modeled (McKinsey; IMF as the high)",
      "Low and middle: McKinsey's stranded power assets for net zero by 2050, a floor for this faster path. High: the IMF's whole cost of ending coal, which also contains replacement renewables and so overlaps the first line. Compensation is a choice, not a physical cost."),
 line("Forests and land", (etc["ending_deforestation_usd_bn_per_year"]) * 25 / 1000.0, (etc["ending_deforestation_usd_bn_per_year"] + etc["natural_removals_usd_bn_per_year"]) * 25 / 1000.0, (etc["ending_deforestation_usd_bn_per_year"] + etc["natural_removals_usd_bn_per_year"]) * 25 / 1000.0, flat(2026, 2050), "modeled (ETC)",
      "ETC payments to end deforestation and for natural removals, per year, over 2026 to 2050."),
 line("Methane from energy", 0.075, 0.075, 0.075, flat(2026, 2030), "modeled (IEA)", "IEA: cumulative spending to cut energy-sector methane 75% by 2030. Farm and waste methane are not costed."),
]
# engineered removal, by ceiling case, 2026-2050 in the ledger; 2026-2100 beside it
cases = {k: c for k, c in P["removal_cases"].items() if not k.startswith("_")}
rc = {k: pw.removal_curve(c["cap"], c["growth"]) for k, c in cases.items()}
r50 = {k: np.array([rc[k][ix(y)] for y in YEARS]) for k in cases}
c6 = cases["central"]["usd_per_tonne"]
lines.append({"label": "Engineered removal (6 Gt ceiling), to 2050", "total_usd_tn": [round(r50["central"].sum() * c6[0] / 1e3, 1), round(r50["central"].sum() * sum(c6) / 2 / 1e3, 1), round(r50["central"].sum() * c6[1] / 1e3, 1)],
              "by_year_mid": r50["central"] * sum(c6) / 2 / 1e3, "kind": "computed here from the removal scout's prices", "basis": "Tonnes removed each year times $%d to $%d a tonne." % tuple(c6)})
gross_mid = sum(l["by_year_mid"] for l in lines)
gross_tot = [round(sum(l["total_usd_tn"][i] for l in lines), 1) for i in range(3)]

# --- cash offsets --------------------------------------------------------------
gone = np.array([1 - rem[ix(y)] for y in YEARS]) / cut
fs = etc["fuel_savings_usd_tn_per_year_by_2050"]
fuel = {k: gone * v for k, v in zip(("low", "middle", "high"), (fs[0], sum(fs) / 2, fs[1]))}
finv = gone * etc["fossil_investment_avoided_usd_tn_per_year"] * 2      # ETC's 30-year average is 0.5; fully avoided once fossil use is gone, taken as twice the average
offs_mid = fuel["middle"] + finv
net_mid = gross_mid - offs_mid
cum = np.cumsum(net_mid)
breakeven = next((y for y, g, o in zip(YEARS, gross_mid, offs_mid) if o > g and y > 2030), None)

# --- benefits shown beside the ledger, not netted ------------------------------------
avoided_t = np.array([base[ix(y)] * (1 - rem[ix(y)]) for y in YEARS])              # Gt fossil CO2 not emitted
h = CP["health"]["usd_per_tonne"]
health = {k: round(float(avoided_t.sum() * h[k] / 1e3), 0) for k in ("low", "middle", "high")}
dmg = {k: v["mobilization"]["avoided_usd_tn_2026_2100_at_todays_economy"] for k, v in INA["money"].items() if isinstance(v, dict) and "mobilization" in v and "avoided_usd_tn_2026_2100_at_todays_economy" in v["mobilization"]}
gdp = INA["world_gdp_usd_2025"] / 1e12
refl = PS["sai_cost"]["usd_per_year_per_degC"] * PW["reflection"]["mobilization_reflect"]["peak_cooling_degC"]["50"] / 1e9

rows = [{"year": y, "gross_usd_tn": round(float(g), 2), "fuel_and_fossil_investment_saved_usd_tn": round(float(o), 2), "net_usd_tn": round(float(n), 2), "net_pct_of_2025_world_output": round(float(n) / gdp * 100, 1),
         "cumulative_net_usd_tn": round(float(c), 1), **{l["label"]: round(float(l["by_year_mid"][i]), 2) for l in lines}}
        for i, (y, g, o, n, c) in enumerate(zip(YEARS, gross_mid, offs_mid, net_mid, cum))]
res = {"_note": "Generated by scripts/costs.py. US dollars, mixed dollar years (2021 to 2026), not discounted, cost of finance not included. Published totals for net-zero-by-2050 paths are spread over this path's faster build without a premium for speed, so they are more likely too low than too high. By-year figures are the middle case.",
       "lines": [{k: v for k, v in l.items() if k != "by_year_mid"} for l in lines],
       "gross_total_2026_2050_usd_tn": gross_tot,
       "peak_year": max(rows, key=lambda r: r["gross_usd_tn"]),
       "offsets_2026_2050_usd_tn": {"fuel_not_bought": [round(float(fuel[k].sum()), 1) for k in ("low", "middle", "high")], "fossil_investment_not_made": round(float(finv.sum()), 1),
                                   "basis": "ETC: fuel savings of $2 to $3 trillion a year once the system is built, scaled by the share of fossil use ended each year; fossil supply investment avoided, $0.5 trillion a year as ETC's 30-year average, taken as $1 trillion a year once fossil use has ended (our assumption)."},
       "net_total_2026_2050_usd_tn": {"middle": round(float(net_mid.sum()), 1), "low_cost_high_savings": round(gross_tot[0] - float(fuel["high"].sum() + finv.sum()), 1), "high_cost_low_savings": round(gross_tot[2] - float(fuel["low"].sum() + finv.sum()), 1)},
       "first_year_savings_exceed_spending": breakeven,
       "yearly_saving_after_build_usd_tn": [fs[0] + 1, fs[1] + 1],
       "beside_the_ledger": {
           "health_harm_avoided_2026_2050_usd_tn": health, "fossil_co2_not_emitted_2026_2050_gt": round(float(avoided_t.sum())),
           "climate_damage_avoided_2026_2100_usd_tn_by_damage_estimate_p5_p50_p95": dmg,
           "engineered_removal_2026_2100_usd_tn": {cases[k]["label"]: [round(float(rc[k][ix(2026):ix(2101)].sum() * c["usd_per_tonne"][0] / 1e3)), round(float(rc[k][ix(2026):ix(2101)].sum() * c["usd_per_tonne"][1] / 1e3))] for k, c in cases.items()},
           "sunlight_reflection_usd_bn_a_year_if_used": round(refl, 0)},
       "cross_checks": {"etc_gross_30_years_usd_tn": etc["gross_usd_tn_per_year"] * N, "mckinsey_extra_spending_30_years_usd_tn": mk["increase_per_year_usd_tn"] * N, "mckinsey_all_spending_usd_tn": mk["total_usd_tn_2021_2050"],
                        "bnef_net_zero_usd_tn_a_year_2031_2035_incl_vehicles": S["bnef_neo_2026"]["net_zero_2031_2035_usd_tn_per_year"], "clean_investment_2026_usd_tn": PS["iea_wei_2026"]["clean_investment_2026_usd"] / 1e12,
                        "world_output_2025_usd_tn": round(gdp, 1), "peak_gross_as_pct_of_2025_world_output": round(max(r["gross_usd_tn"] for r in rows) / gdp * 100, 1)},
       "not_costed": ["Vehicles themselves (price gap is closing: see ev_iea_2026)", "Workforce training (no global figure found)", "Farm and waste methane, nitrous oxide, HFCs", "Compensation to workers and communities", "Cost of finance and any premium for building faster", "Adaptation"],
       "by_year": rows}
out = os.path.join(D, "results", "costs"); os.makedirs(out, exist_ok=True)
json.dump(res, open(os.path.join(out, "results.json"), "w"), indent=1, ensure_ascii=False)
with open(os.path.join(out, "ledger.csv"), "w", newline="") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
for l in res["lines"]: print("| %s | %s | %s | %s | %s |" % (l["label"], *["$%.1f" % v for v in l["total_usd_tn"]], l["kind"]))
for k in ("gross_total_2026_2050_usd_tn", "peak_year", "offsets_2026_2050_usd_tn", "net_total_2026_2050_usd_tn", "first_year_savings_exceed_spending", "beside_the_ledger", "cross_checks"): print(k, json.dumps(res[k], ensure_ascii=False)[:900])
for r in rows:
    if r["year"] in (2026, 2028, 2029, 2030, 2031, 2032, 2033, 2034, 2035, 2036, 2038, 2040, 2042, 2044, 2045, 2050): print("| %d | %.1f | %.1f | %.1f | %.1f%% | %.0f |" % (r["year"], r["gross_usd_tn"], r["fuel_and_fossil_investment_saved_usd_tn"], r["net_usd_tn"], r["net_pct_of_2025_world_output"], r["cumulative_net_usd_tn"]))
