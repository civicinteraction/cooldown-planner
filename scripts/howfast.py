"""How fast is the Earth warming, compared with what? Computes every figure in the 'how fast' view from saved files.

Reads data/sources/howfast/ (data tables), data/sources/howfast.json (published figures) and
data/results/eei_ensemble.json (scripts/eei_ensemble.py). Writes data/results/howfast.json.
"""
import json, os, numpy as np, pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.join(HERE, "..")
S = os.path.join(ROOT, "data", "sources", "howfast")
PUB = json.load(open(os.path.join(ROOT, "data", "sources", "howfast.json")))
r3 = lambda a: [round(float(x), 3) for x in a]
slope = lambda x, y: float(np.polyfit(x, y, 1)[0])

# --- measured temperature, 1850-2025, against 1850-1900
obs = pd.read_csv(os.path.join(S, "igcc_gmst_annual.csv")); oy = obs.timebound_lower.values.astype(int); ot = obs.GMST.values
# --- PAGES 2k, years 1-2000, moved onto the 1850-1900 baseline using its own values for those years
p2 = np.loadtxt(os.path.join(S, "pages2k_multimethod_median.txt")); p2 = p2[np.argsort(p2[:, 0])]
py, pt = p2[:, 0].astype(int), p2[:, 1] - p2[(p2[:, 0] >= 1850) & (p2[:, 0] <= 1900), 1].mean()
# --- Temperature 12k: 500 versions from each of two methods; ages in years before 1950, 100-year steps.
#     Each method is centred as its authors did (ages 50 to 150 = 1800 to 1900), then shifted to 1850-1900 using PAGES 2k.
def load12(name, header):
    a = pd.read_csv(os.path.join(S, name), header=0 if header else None).values.astype(float)
    return (np.arange(0, 12001, 100), a) if header else (a[:, 0], a[:, 1:])
ens = []
for name, header in (("temp12k_cps_globalmean_ensemble.csv", True), ("temp12k_dcc_globalmean_ensemble.csv", False)):
    ages, a = load12(name, header)
    assert len(ages) == 121 and a.shape[0] == 121
    ref = (ages >= 50) & (ages <= 150)
    ens.append(a - np.nanmean(np.nanmedian(a[ref], axis=1)))
ens = np.concatenate(ens, axis=1) + (pt[(py >= 1800) & (py <= 1900)].mean())
hy = 1950 - ages; keep = ages >= 100                                     # stop where thermometers take over
h50, h5, h95 = np.nanmedian(ens, axis=1), np.nanpercentile(ens, 5, axis=1), np.nanpercentile(ens, 95, axis=1)

# --- rates, degrees C per decade
def best_window(years, vals, n):
    out = [(slope(years[i:i + n], vals[i:i + n]) * 10, int(years[i]), int(years[i + n - 1])) for i in range(len(years) - n + 1)]
    return max(out)
pre = py < 1850
fast50_pre = best_window(py[pre], pt[pre], 50)
last50 = slope(oy[-50:], ot[-50:]) * 10; last30 = slope(oy[-30:], ot[-30:]) * 10
step = np.diff(h50[::-1]) / 10                                              # per decade, between 100-year steps, oldest first
hol_fast = float(np.max(np.abs(step[: -1])))
dg = PUB["deglaciation"]; dg_avg = dg["total_warming"] / dg["duration_years"] * 10; dg_peak = dg["peak_rate_per_1000_years"] / 100
human = PUB["human_rate"]["value"]
rates = {"deglaciation_average": round(dg_avg, 4), "deglaciation_peak": round(dg_peak, 4),
         "holocene_fastest_century_step": round(hol_fast, 4),
         "fastest_50_years_before_1850": {"rate": round(fast50_pre[0], 3), "from": fast50_pre[1], "to": fast50_pre[2]},
         "measured_last_50_years": {"rate": round(last50, 3), "from": int(oy[-50]), "to": int(oy[-1])},
         "measured_last_30_years": {"rate": round(last30, 3), "from": int(oy[-30]), "to": int(oy[-1])},
         "human_caused": human, "since_2015_disputed": PUB["rate_since_2015_disputed"]["value"],
         "times_deglaciation_peak": round(human / dg_peak, 1), "times_deglaciation_average": round(human / dg_avg, 1),
         "times_fastest_50_before_1850": round(last50 / fast50_pre[0], 1)}
warm = {"last_10_years_measured": round(float(ot[-10:].mean()), 2), "holocene_warmest_century_median": round(float(np.nanmax(h50[keep])), 2),
        "holocene_warmest_year": int(hy[keep][np.nanargmax(h50[keep])]), "share_of_versions_warmer_any_century": round(float((np.nanmax(ens[keep], axis=0) > ot[-10:].mean()).mean()), 3)}

# --- past projections against measurements (Hausfather et al. 2019), degrees C per decade
hf = pd.read_csv(os.path.join(S, "hausfather2019_model_obs_trends.csv")); proj = []
for m in hf.model.unique():
    a = hf[(hf.model == m) & (hf.variable == "model_time")].iloc[0]; b = hf[(hf.model == m) & (hf.variable == "obs_time")].iloc[0]
    y0 = int(a.timeframe[:4]); y1 = int(a.timeframe[5:])
    now = slope(oy[oy >= y0], ot[oy >= y0]) * 10
    proj.append({"model": m, "from": y0, "to": y1, "projected": round(a.coef * 10, 3), "projected_low": round(a.coef_low * 10, 3), "projected_high": round(a.coef_high * 10, 3),
                 "measured": round(b.coef * 10, 3), "measured_low": round(b.coef_low * 10, 3), "measured_high": round(b.coef_high * 10, 3), "measured_to_2025": round(now, 3)})
above = sum(p["measured"] > p["projected"] for p in proj); above_now = sum(p["measured_to_2025"] > p["projected"] for p in proj)
overlap = sum(p["projected_low"] <= p["measured_high"] and p["projected_high"] >= p["measured_low"] for p in proj)

# --- energy imbalance from the heat inventory, W/m2
A = PUB["earth_surface_m2"]["value"]; SEC = 365.25 * 86400
hi = pd.read_csv(os.path.join(S, "igcc_earth_heat_inventory.csv"))
hi.loc[hi.timebound_lower.isna(), "timebound_lower"] = hi.timebound_lower.max() + 1
yy = hi.timebound_lower.values.astype(int); oc = hi["ocean_full-depth"].values; tot = hi["total"].values.copy()
ok = ~np.isnan(tot); i0 = int(np.where(yy == 2006)[0][0]); i1 = int(np.where(ok)[0][-1])
ratio = (tot[i1] - tot[i0]) / (oc[i1] - oc[i0])                             # total heat gained per unit of ocean heat gained, 2006 to the last full year
for i in range(i1 + 1, len(tot)): tot[i] = tot[i1] + (oc[i] - oc[i1]) * ratio
eei = lambda a, b: float((tot[yy == b][0] - tot[yy == a][0]) * 1e21 / ((b - a) * SEC * A))
roll = [(int(yy[i]), round(eei(int(yy[i - 10]), int(yy[i])), 3)) for i in range(10, len(yy))]
EN = json.load(open(os.path.join(ROOT, "data", "results", "eei_ensemble.json")))
e_obs = PUB["eei_2006_2025"]; mem = np.array(EN["window_2006_2025"]["members"])
# model's ten-year means on the same footing as the measured ten-year means
ey = np.array(EN["years"]); cum = lambda k: np.concatenate([[0], np.cumsum(EN[k])])
mroll = {k: [round(float((cum(k)[i + 10] - cum(k)[i]) / 10), 3) for i in range(len(ey) - 10) if ey[i + 10] in [r[0] for r in roll]] for k in ("p5", "p50", "p95")}
imbalance = {"measured_ten_year": {"end_years": [r[0] for r in roll], "values": [r[1] for r in roll], "extended_from_ocean_after": int(yy[i1]), "total_per_ocean": round(float(ratio), 3)},
             "our_calc_1976_1995": round(eei(1976, 1996), 2), "our_calc_2006_2025": round(eei(2006, int(yy[-1])), 2),
             "model_ten_year": dict(mroll, end_years=[int(y) for y in ey[10:] if y in [r[0] for r in roll]]),
             "model_2006_2025": {k: EN["window_2006_2025"][k] for k in ("p5", "p50", "p95")}, "model_1976_1995": {k: EN["window_1976_1995"][k] for k in ("p5", "p50", "p95")},
             "model_members_below_measured": round(float((mem < e_obs["value"]).mean()), 3),
             "ratio_recent_to_earlier": round(e_obs["value"] / PUB["eei_1976_1995"]["value"], 1)}

# --- the heat in everyday terms
en = pd.read_csv(os.path.join(S, "owid_world_primary_energy.csv")).iloc[-1]
use_tw = en.primary_energy_consumption * 1e12 / (365.25 * 24) / 1e12       # TWh a year -> terawatts
heat_tw = e_obs["value"] * A / 1e12
everyday = {"heat_gain_terawatts": round(heat_tw), "human_energy_use_terawatts": round(float(use_tw), 1), "energy_year": int(en.year), "times": round(float(heat_tw / use_tw), 1),
            "low_times": round(float(e_obs["low"] * A / 1e12 / use_tw), 1), "high_times": round(float(e_obs["high"] * A / 1e12 / use_tw), 1)}

# --- buried sunshine
bs = PUB["buried_sunshine"]; fm = PUB["formation"]
buried = {"days_of_plant_growth_burned_per_day": bs["one_year_use_in_years_of_plant_growth"],
          "fossil_share_of_energy": round(float(en.fossil_fuel_consumption / en.primary_energy_consumption), 3)}

# --- speed of life against speed of change
cv = PUB["climate_velocity"]; ne = PUB["niche_evolution"]; pe = PUB["petm"]
life = {"climate_velocity_km_per_decade": round(cv["value"] * 10, 1), "climate_velocity_max_km_per_decade": cv["max"] * 10,
        "land_species_km_per_decade": PUB["range_shift_land"]["value"], "ocean_species_km_per_decade": PUB["range_shift_ocean"]["value"],
        "needed_evolution_rate_deg_per_million_years": ne["past_rate_deg_per_million_years"] * ne["times_faster_needed"],
        "carbon_release_times_faster_than_petm": round(pe["today_gt_co2_per_year"] / pe["past_max_gt_co2_per_year"], 1)}

every = lambda y, v, n: ([int(a) for a in y[::n]], r3(v[::n]))
out = {"_note": "Generated by scripts/howfast.py from data/sources/howfast/ and data/sources/howfast.json. Temperatures are against 1850 to 1900.",
       "long": {"holocene": {"years": [int(a) for a in hy[keep]], "p50": r3(h50[keep]), "p5": r3(h5[keep]), "p95": r3(h95[keep])},
                "two_thousand": dict(zip(("years", "values"), (py[pre].tolist(), r3(pt[pre])))),
                "measured": {"years": oy.tolist(), "values": r3(ot)}},
       "rates": rates, "warmth": warm,
       "projections": {"rows": proj, "count": len(proj), "measured_faster_than_projected": above, "measured_to_2025_faster_than_projected": above_now, "ranges_overlap": overlap},
       "imbalance": imbalance, "everyday": everyday, "buried": buried, "life": life}
json.dump(out, open(os.path.join(ROOT, "data", "results", "howfast.json"), "w"), default=lambda o: o.item())
for k in ("rates", "warmth", "everyday", "buried", "life"): print(k, json.dumps(out[k]))
print("projections", {k: v for k, v in out["projections"].items() if k != "rows"}); [print("  ", p) for p in proj if "IPCC" in p["model"] or "Hansen 1988" in p["model"]]
print("imbalance", {k: v for k, v in imbalance.items() if not k.endswith("ten_year")}, imbalance["measured_ten_year"]["values"][-5:], mroll["p50"][-5:])
