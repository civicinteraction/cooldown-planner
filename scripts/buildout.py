"""Year by year: what the Mobilization path asks for.

Reads the same settings the FaIR runs used (data/pathway.json) and turns them
into a schedule: how much fossil equipment is replaced each year, the clean
electricity that takes, removal under the three ceilings, and the temperature
FaIR returns. Also works out a few comparisons for nuclear, geothermal and
surface reflection from published figures. Writes
data/results/buildout/results.json and schedule.csv. Nothing is typed here.
"""
import os, json, csv, numpy as np
import pathway as pw, fairrun as fr

D = os.path.join(pw.HERE, "..", "data")
S = json.load(open(os.path.join(D, "sources", "buildout_sources.json")))
PS = json.load(open(os.path.join(D, "sources", "pathway_sources.json")))
PW = json.load(open(os.path.join(D, "results", "pathway", "results.json")))
OUT = os.path.join(pw.HERE, "..", "build", "pathway")
P = pw.P; tier = P["tiers"]["mobilization"]; Y = pw.Y
yr = lambda y: int(y - fr.START)
YEARS = list(range(2026, 2037)) + list(range(2040, 2061, 5)) + [2070, 2080, 2100]
r1 = lambda x: round(float(x), 1); r2 = lambda x: round(float(x), 2); r0 = lambda x: int(round(float(x)))

sec = {k: pw.sector_remaining(tier["sectors"][k]) for k in tier["sectors"]}
base = fr.base_series("CO2 FFI"); sh = P["ffi_sector_shares"]
mods, info = pw.emissions(pw.scenario("mobilization", removal_cap=0.0))
cases = {k: c for k, c in P["removal_cases"].items() if not k.startswith("_")}
removal = {k: pw.removal_curve(c["cap"], c["growth"]) for k, c in cases.items()}
Tz = {k: np.load(os.path.join(OUT, "removal_%s.npz" % k))["T"] for k in cases}
Tb = np.load(os.path.join(OUT, "baseline.npz"))["T"]
b = PW["build"]; fossil_twh, sw_growth = b["coal_and_gas_electricity_twh_2025"], b["solar_plus_wind_growth_twh_2025"]
em = PS["ember_2025"]; demand_growth = em["demand_growth_twh"]
gw_2025 = em["solar_added_gw_dc"] + em["wind_added_gw"]
jobs_sw = PS["jobs_2024"]["solar_pv_jobs"] + PS["jobs_2024"]["wind_jobs"]
ch4_b = fr.base_series("CH4")

rows = []
for y in YEARS:
    i = yr(y); j = i - 1
    retired_share = sec["power"][j] - sec["power"][i]                  # share of 2025 fossil power replaced this year
    clean_twh = retired_share * fossil_twh + demand_growth
    mult = clean_twh / sw_growth
    row = {"year": y,
           "clean_share_of_new_sales_pct": {k: r0(100 * pw.smoothstep(Y[j], pw.T0, pw.T0 + tier["sectors"][k]["ramp"])) for k in sec},
           "fossil_use_left_pct": {k: r0(100 * sec[k][i]) for k in sec},
           "fossil_equipment_replaced_this_year_pct_of_2025": {k: r1(100 * (sec[k][j] - sec[k][i])) for k in sec},
           "fossil_co2_gt": r1(base[i] * info["fossil_remaining"][i]),
           "fossil_co2_current_policies_gt": r1(base[i]),
           "clean_electricity_added_twh": r0(clean_twh),
           "that_as_multiple_of_2025_solar_wind_growth": r1(mult),
           "rough_gw_if_same_mix_as_2025": r0(mult * gw_2025),
           "rough_solar_wind_jobs_m_if_jobs_follow_build": r1(mult * jobs_sw / 1e6),
           "methane_vs_current_policies_pct": r0(100 * (mods["CH4"][i] / ch4_b[i] - 1)),
           "land_co2_gt": r1(mods["CO2 AFOLU"][i]) if "CO2 AFOLU" in mods else None,
           "removal_gt": {k: (r2(removal[k][i]) if removal[k][i] < 1 else r1(removal[k][i])) for k in cases},
           "removal_bill_usd_bn": {k: [r0(removal[k][i] * c["usd_per_tonne"][0]), r0(removal[k][i] * c["usd_per_tonne"][1])] for k, c in cases.items()},
           "warming_c_central_removal": [r2(v) for v in np.percentile(Tz["central"][int(y - fr.START)], [5, 50, 95])],
           "warming_c_current_policies": r2(np.median(Tb[int(y - fr.START)]))}
    rows.append(row)

# milestones implied by the settings
ms = []
for k, lab in (("power", "power plants"), ("electrify", "vehicles and heating"), ("industry", "industrial plant")):
    s = tier["sectors"][k]
    ms.append({"year": pw.T0 + s["ramp"] + 1, "what": "All new %s sold or built are clean" % lab})
    ms.append({"year": int(Y[np.where(sec[k] <= 0.0501)[0][0]]), "what": "Fossil use in %s down 95%%" % lab,
               "note": "%.1f%% of working fossil equipment retired early each year, on top of normal wear-out" % (100 * s["early_retirement"])})
ms += [{"year": tier["land_zero_year"], "what": "Net deforestation emissions reach zero"},
       {"year": tier["methane_full"], "what": "Non-fossil methane cut by %d%%" % (100 * tier["methane_nonfossil_cut"])},
       {"year": tier["hfc_full"], "what": "HFC emissions cut by %d%%" % (100 * tier["hfc_cut"])},
       {"year": tier["land_sink_year"], "what": "Land absorbing %g Gt CO2 a year" % -tier["land_sink"]},
       {"year": tier["n2o_full"], "what": "Nitrous oxide cut by %d%%" % (100 * tier["n2o_cut"])}]
for k in cases:
    for lvl in (0.1, 1.0):
        ms.append({"year": int(Y[np.where(removal[k] >= lvl)[0][0]]), "what": "Engineered removal passes %g Gt a year (%s case)" % (lvl, cases[k]["label"])})
ms.sort(key=lambda m: m["year"])

# --- technology comparisons -------------------------------------------------------
n, g = S["nuclear_wna_2025"], S["geothermal_iea_2024"]
world_twh = b["world_electricity_twh_2025"]
triple_gw = 3 * n["operating_gw"]; span = S["nuclear_iea_2025"]["tripling_pledge_year"] - 2026
twh_per_gw = 8.76 * n["capacity_factor_2025"]
peak_need = max(r["clean_electricity_added_twh"] for r in rows)
tech = {"nuclear": {"share_of_world_electricity_2025_pct": r1(100 * n["generation_twh_2025"] / world_twh),
                    "tripled_capacity_gw": triple_gw, "tripled_generation_twh": r0(triple_gw * twh_per_gw),
                    "tripled_generation_as_pct_of_2025_coal_and_gas_power": r0(100 * triple_gw * twh_per_gw / fossil_twh),
                    "net_gw_a_year_to_triple_by_2050": r0((triple_gw - n["operating_gw"]) / span),
                    "twh_a_year_added_at_that_rate": r0((triple_gw - n["operating_gw"]) / span * twh_per_gw),
                    "that_as_pct_of_the_paths_peak_yearly_need": r0(100 * (triple_gw - n["operating_gw"]) / span * twh_per_gw / peak_need),
                    "under_construction_gw": n["under_construction_gw"], "under_construction_twh_when_running": r0(n["under_construction_gw"] * twh_per_gw)},
        "geothermal": {"iea_potential_twh_2050": g["potential_twh"], "as_pct_of_2025_coal_and_gas_power": r0(100 * g["potential_twh"] / fossil_twh)},
        "steel": {"planned_green_as_pct_of_world_steel": r1(100 * (S["green_steel_leadit_2026"]["planned_green_steel_mt"] + S["green_steel_leadit_2026"]["planned_green_iron_mt"]) / S["green_steel_leadit_2026"]["world_steel_mt"])},
        "paths_peak_yearly_clean_electricity_need_twh": peak_need}

# --- surface reflection: area per 0.1 C, scaled linearly from Irvine 2011 --------------
a = S["albedo_irvine_2011"]; earth = S["earth_surface_km2"]["value"]
d = a["desert"]; share_per_tenth = d["share_of_earth_surface"] / d["cooling_c"] * 0.1
refl_peak = PW["reflection"] if isinstance(PW.get("reflection"), dict) else {}
mirrors = {"desert_area_modeled_km2": r0(d["share_of_earth_surface"] * earth), "cooling_c": d["cooling_c"],
           "km2_per_0.1C_if_linear": r0(share_per_tenth * earth), "share_of_earth_surface_per_0.1C_pct": round(100 * share_per_tenth, 2),
           "urban_all_cities_cooling_c": a["urban"]["cooling_c"], "crops_cooling_c": a["crops"]["cooling_c"],
           "kind": "modeled; the per-0.1°C figure is this study's linear scaling of one climate model's desert experiment (albedo raised to 0.8), not a MEER figure"}

res = {"_note": "Generated by scripts/buildout.py. The schedule is what the Mobilization settings in data/pathway.json imply; the model tracks emissions, not machines, so gigawatts and jobs are rough conversions from 2025's counted solar and wind build and are labeled rough. Electricity demand growth is held at 2025's counted growth, which understates the extra demand from electrifying vehicles, heat and industry.",
       "schedule": rows, "milestones": ms, "technology": tech, "surface_reflection": mirrors,
       "basis": {"coal_and_gas_electricity_twh_2025": fossil_twh, "solar_plus_wind_growth_twh_2025": sw_growth, "demand_growth_twh_2025": demand_growth,
                 "solar_plus_wind_gw_added_2025": gw_2025, "solar_plus_wind_jobs_2024": jobs_sw}}
out = os.path.join(D, "results", "buildout"); os.makedirs(out, exist_ok=True)
json.dump(res, open(os.path.join(out, "results.json"), "w"), indent=1, ensure_ascii=False)
with open(os.path.join(out, "schedule.csv"), "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["year", "power_new_clean_pct", "power_fossil_left_pct", "transport_heat_fossil_left_pct", "industry_fossil_left_pct", "fossil_co2_gt", "clean_twh_added", "x_2025_solar_wind_growth", "rough_gw",
                "removal_gt_3", "removal_gt_6", "removal_gt_10", "warming_p50"])
    for r in rows:
        w.writerow([r["year"], r["clean_share_of_new_sales_pct"]["power"], r["fossil_use_left_pct"]["power"], r["fossil_use_left_pct"]["electrify"], r["fossil_use_left_pct"]["industry"], r["fossil_co2_gt"],
                    r["clean_electricity_added_twh"], r["that_as_multiple_of_2025_solar_wind_growth"], r["rough_gw_if_same_mix_as_2025"],
                    r["removal_gt"]["dac_fails"], r["removal_gt"]["central"], r["removal_gt"]["high"], r["warming_c_central_removal"][1]])
print(open(os.path.join(out, "schedule.csv")).read())
print(json.dumps(ms)); print(json.dumps(tech)); print(json.dumps(mirrors))
for r in rows: print(r["year"], r["clean_share_of_new_sales_pct"], r["fossil_equipment_replaced_this_year_pct_of_2025"], r["methane_vs_current_policies_pct"], r["land_co2_gt"], r["removal_bill_usd_bn"]["central"], r["rough_solar_wind_jobs_m_if_jobs_follow_build"], r["warming_c_central_removal"], r["warming_c_current_policies"], r["fossil_co2_current_policies_gt"])

# === Fuller estimate: electrification demand, gigawatts from capacity factors, investment, jobs ===
ir, etc, grid, emp = S["irena_costs_2024"], S["etc_power_2021"], S["iea_grids_2023"], S["iea_employment_2025"]
sol_gw, wind_gw, batt_gwh = em["solar_added_gw_dc"], em["wind_added_gw"], em["battery_added_gwh"]
mix = sol_gw + wind_gw
twh_per_gw = 8.76 * (sol_gw * ir["solar"]["capacity_factor"] + wind_gw * ir["onshore_wind"]["capacity_factor"]) / mix
usd_per_kw = (sol_gw * ir["solar"]["usd_per_kw"] + wind_gw * ir["onshore_wind"]["usd_per_kw"]) / mix
batt_per_gw = batt_gwh / mix                                   # GWh of batteries per GW, as built in 2025
jobs_per_gw = jobs_sw / ir["renewables_added_gw_2024"]         # 2024 solar and wind jobs per GW of renewables added that year
w_e, w_i = sh["electrify"] / (sh["electrify"] + sh["industry"]), sh["industry"] / (sh["electrify"] + sh["industry"])
done = int(Y[np.where(info["fossil_remaining"] <= 0.0501)[0][0]])
full = {"basis": {"twh_per_gw_of_2025_mix": r2(twh_per_gw), "usd_per_kw_of_2025_mix": r0(usd_per_kw), "battery_gwh_per_gw": r2(batt_per_gw), "jobs_per_gw_built": r0(jobs_per_gw),
                  "fossil_use_down_95pct_by": done,
                  "method": "Clean electricity needed each year = fossil power replaced that year + the electricity that newly electrified vehicles, heat and industry need. The second part spreads the gap between 2025 world electricity and the ETC's modeled demand for a fully electrified economy (low, middle, high) over the years in proportion to how much fossil equipment the path replaces. Gigawatts use IRENA's counted 2024 capacity factors and 2025's solar-to-wind mix. Generation and battery cost use IRENA's counted 2024 costs held flat. Jobs use 2024 solar and wind jobs per gigawatt added."},
        "cases": {}}
for name, target in zip(("low", "middle", "high"), etc["demand_2050_twh"]):
    gap = target - world_twh; sched = []; cum_gw = 0; cum_usd = 0
    for y in range(2026, done + 1):
        i = yr(y); j = i - 1
        prog = w_e * (sec["electrify"][j] - sec["electrify"][i]) + w_i * (sec["industry"][j] - sec["industry"][i])
        twh = max(demand_growth, (sec["power"][j] - sec["power"][i]) * fossil_twh + gap * prog / (1 - (1 - P["max_sector_cut"])))   # never below 2025's counted demand growth
        gw = twh / twh_per_gw; usd = gw * usd_per_kw * 1e6 + gw * batt_per_gw * 1e6 * ir["battery_usd_per_kwh"]
        cum_gw += gw; cum_usd += usd
        sched.append({"year": y, "clean_twh_added": r0(twh), "multiple_of_2025_record": r1(twh / sw_growth), "gw": r0(gw), "multiple_of_2025_gw": r1(gw / mix),
                      "generation_and_battery_usd_tn": r2(usd / 1e12), "solar_wind_jobs_m": r1(gw * jobs_per_gw / 1e6)})
    pk = max(sched, key=lambda r: r["gw"])
    full["cases"][name] = {"electricity_demand_when_done_twh": target, "that_vs_2025": r1(target / world_twh), "schedule": sched, "peak": pk,
                           "total_gw_2026_to_done": r0(cum_gw), "generation_and_battery_usd_tn_total": r1(cum_usd / 1e12),
                           "etc_power_system_total_spread_over_build_years_usd_tn_a_year": r1(etc["power_system_investment_usd_tn_30_years"] * target / etc["demand_2050_twh"][1] / (done - 2027))}
base_pk = max(rows, key=lambda r: r["clean_electricity_added_twh"])
full["no_extra_demand"] = {"peak_twh": base_pk["clean_electricity_added_twh"], "peak_gw": r0(base_pk["clean_electricity_added_twh"] / twh_per_gw),
                           "peak_jobs_m": r1(base_pk["clean_electricity_added_twh"] / twh_per_gw * jobs_per_gw / 1e6)}
full["published_for_comparison"] = {"etc_wind_plus_solar_gw_a_year_2040s": [etc["wind_gw_per_year_2040s"][0] + etc["solar_gw_per_year_2040s"][0], etc["wind_gw_per_year_2040s"][1] + etc["solar_gw_per_year_2040s"][1]],
                                    "etc_power_system_usd_tn_a_year": etc["power_system_investment_usd_tn_per_year"], "iea_grid_usd_bn_today_and_2030": [grid["investment_today_usd_bn"], grid["investment_needed_2030_usd_bn"]],
                                    "iea_energy_jobs_2024_m": emp["energy_jobs_2024_m"], "iea_net_zero_extra_jobs_2035_m": emp["net_zero_extra_jobs_by_2035_m"], "clean_investment_2026_usd_tn": PS["iea_wei_2026"]["clean_investment_2026_usd"] / 1e12,
                                    "iea_net_zero_need_usd_tn": PS["iea_nze_2023"]["clean_investment_needed_usd_per_year"] / 1e12, "gw_added_2025": mix}
res["fuller_estimate"] = full
tech["nuclear"]["tripling_rate_as_pct_of_peak_need_with_electrification_middle"] = r0(100 * tech["nuclear"]["twh_a_year_added_at_that_rate"] / full["cases"]["middle"]["peak"]["clean_twh_added"])
full["cases_peak_summary"] = {k: c["peak"] for k, c in full["cases"].items()}
for r in rows:
    r["gw_by_capacity_factor_no_extra_demand"] = r0(r["clean_electricity_added_twh"] / twh_per_gw)
    m = [x for x in full["cases"]["middle"]["schedule"] if x["year"] == r["year"]]
    r["with_electrification_middle"] = m[0] if m else None
json.dump(res, open(os.path.join(out, "results.json"), "w"), indent=1, ensure_ascii=False)
print("=====FULL"); print(json.dumps(full["basis"])); print(json.dumps(full["no_extra_demand"])); print(json.dumps(full["published_for_comparison"]))
for k, c in full["cases"].items(): print(k, {x: c[x] for x in c if x != "schedule"})
print("| Year | New sales clean | Fossil CO2 | TWh | x | GW | invest | jobs | removal | warming |")
for r in rows:
    m = r["with_electrification_middle"]; cs = r["clean_share_of_new_sales_pct"]; rg = r["removal_gt"]
    if m: print("| %d | %d / %d / %d %% | %.1f | %s | %.1f | %s | $%.1f tn | %d | %s / %s / %s | %.2f |" % (r["year"], cs["power"], cs["electrify"], cs["industry"], r["fossil_co2_gt"], format(m["clean_twh_added"], ","), m["multiple_of_2025_record"], format(m["gw"], ","), m["generation_and_battery_usd_tn"], round(m["solar_wind_jobs_m"]), rg["dac_fails"], rg["central"], rg["high"], r["warming_c_central_removal"][1]))
    else: print("| %d | all 100 %% | %.1f | n/a | | | | | %s / %s / %s | %.2f |" % (r["year"], r["fossil_co2_gt"], rg["dac_fails"], rg["central"], rg["high"], r["warming_c_central_removal"][1]))
