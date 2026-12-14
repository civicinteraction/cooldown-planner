"""Supply-side sketch: what limits on fossil fuel production would do, run through FaIR.

Not part of the planner's grid. It answers one design question: how large is a
supply-side lever next to the existing build-side levers? Every input comes from
data/sources/supply_side.json; scenario choices are marked there as assumptions.
Writes data/results/supply_side.json. About three minutes.
"""
import json, os, csv, numpy as np
import fairrun as fr, levers as lv, grid

SRC = os.path.join(lv.HERE, "..", "data", "sources")
S = json.load(open(os.path.join(SRC, "supply_side.json")))
P, Y, T0 = lv.P, lv.Y, lv.T0

row = [r for r in csv.DictReader(open(os.path.join(SRC, S["fuel_split"]["file"]))) if int(r["year"]) == S["fuel_split"]["year"]][0]
tot = float(row["co2"])
SH = {"coal": float(row["coal_co2"]) / tot, "oil": (float(row["oil_co2"]) + float(row["flaring_co2"])) / tot, "gas": float(row["gas_co2"]) / tot}
SH["other"] = 1 - sum(SH.values())
BASE = fr.base_series("CO2 FFI")
D = S["decline"]


def cap(rate):
    """Share of the 2026 level still produced, falling by a fixed share each year."""
    return np.where(Y < T0, 1.0, (1 - rate) ** np.clip(Y - T0, 0, None))


def fuels(oil=None, gas=None, coal_year=None, coverage=1.0, passthrough=1.0, subsidy=False):
    """Fossil CO2 by fuel. A fuel under a production limit emits the lower of the baseline and the limit.
    coverage: share of world production under the limit; passthrough: barrels of use cut per barrel not produced."""
    out = {}
    for k, rate in (("oil", oil), ("gas", gas)):
        b = SH[k] * BASE
        if rate is None:
            out[k] = b
        else:
            limited = np.minimum(b, SH[k] * BASE[int(T0 - 1750)] * cap(rate))
            out[k] = b - coverage * passthrough * (b - limited)
    b = SH["coal"] * BASE
    out["coal"] = b if coal_year is None else b * (1 - P["max_sector_cut"] * lv.smoothstep(Y, T0, coal_year))
    out["other"] = SH["other"] * BASE
    if subsidy:
        f = 1 - S["subsidy"]["co2_cut_by_2035_explicit"] * lv.smoothstep(Y, T0, 2035)
        out = {k: v * f for k, v in out.items()}
    return out


def emissions(fu):
    """Same bookkeeping as levers.emissions: fossil methane and co-pollutants move with fossil use."""
    ffi = sum(fu.values())
    r = np.divide(ffi, BASE, out=np.ones_like(BASE), where=BASE > 1)
    fs = P["ch4_fossil_share"]
    em = {"CO2 FFI": ffi, "CH4": fr.base_series("CH4") * (1 - fs + fs * r)}
    for var, phi in P["copollutant_fossil_share"].items():
        em[var] = fr.base_series(var) * (1 - phi + phi * r)
    return em


lo, mid, hi = S["leakage"]["consumption_cut_per_barrel_not_produced"]
cov = S["coalition"]["share_of_world_fossil_production"]
obs = dict(oil=D["oil_observed_post_peak"], gas=D["gas_observed_post_peak"])
CY = S["coal_phaseout_year"]["value"]
SCEN = {
    "current": ("Current policies (the planner's baseline)", fuels()),
    "subsidy": ("Explicit subsidies removed everywhere", fuels(subsidy=True)),
    "coalition": ("No new oil and gas fields, producers with %d%% of output" % round(cov * 100), fuels(**obs, coverage=cov, passthrough=mid)),
    "coalition_lo": ("same, lower pass-through", fuels(**obs, coverage=cov, passthrough=lo)),
    "coalition_hi": ("same, higher pass-through", fuels(**obs, coverage=cov, passthrough=hi)),
    "nonew": ("No new oil and gas fields, every producer", fuels(**obs)),
    "nonew_natural": ("No new fields and no further investment in old ones, every producer", fuels(oil=D["oil_natural"], gas=D["gas_natural"])),
    "nonew_coal": ("No new oil and gas fields, every producer, and coal phased out by %d" % CY, fuels(**obs, coal_year=CY)),
    "all": ("All three: no new fields, coal out by %d, subsidies removed" % CY, fuels(**obs, coal_year=CY, subsidy=True)),
}
# The planner's build side, for scale: the three energy levers at their slowest and fastest settings, other levers at current policies
def build(i):
    st = {l["id"]: l["options"][1 if l["id"] != "removal" else 0]["value"] for l in grid.OPT["levers"]}
    for l in grid.OPT["levers"]:
        if l["id"] in ("power", "electrify", "industry"):
            st[l["id"]] = l["options"][i]["value"]
    return lv.emissions(st)[0]

scen = {k: emissions(v[1]) for k, v in SCEN.items()}
BUILD = {"build_slow": ("Build side only, slowest settings (clean by 2070, 2080, 2090)", 2), "build_fast": ("Build side only, fastest settings (clean by 2040, 2045, 2050)", 4)}
supply_total = sum(SCEN["nonew_coal"][1].values())
for k, (label, i) in BUILD.items():
    scen[k] = build(i)
    # Both sides at once: fossil CO2 is the lower of the two paths each year (a simplification: applied to the total, not fuel by fuel)
    both = dict(scen[k]); both_ffi = np.minimum(scen[k]["CO2 FFI"], supply_total)
    scen[k + "_supply"] = emissions({"all": both_ffi})
    SCEN[k] = (label, None); SCEN[k + "_supply"] = (label.replace("only", "plus no new fields and coal out by %d" % CY), None)
names = list(scen)
T = None
for i in range(0, len(names), 4):
    f = fr.run({n: scen[n] for n in names[i:i + 4]}, configs=grid.CONFIGS, tmpdir="/tmp/fairrun_supply")
    g = fr.gmst(f); tb = np.array(f.timebounds)
    T = g if T is None else np.concatenate([T, g], axis=1)

sl = slice(2026 - 1750, 2101 - 1750)
base_cum = float(BASE[sl].sum())
def at(j, y):
    i = int(np.where(tb == y)[0][0])
    return [round(float(np.percentile(T[i, j], p)), 2) for p in (50, 5, 95)]
rows = {}
for j, n in enumerate(names):
    cum = float(scen[n]["CO2 FFI"][sl].sum())
    rows[n] = {"label": SCEN[n][0],
               "t2050": at(j, 2050), "t2100": at(j, 2100), "t2200": at(j, 2200),
               "fossil_co2_2026_2100_gt": round(cum), "avoided_gt": round(base_cum - cum),
               "fossil_co2_2050_gt": round(float(scen[n]["CO2 FFI"][2050 - 1750]), 1)}
    if SCEN[n][1] is not None:
        rows[n]["avoided_by_fuel_gt"] = {k: round(float((SH[k] * BASE - SCEN[n][1][k])[sl].sum())) for k in ("coal", "oil", "gas")}

C = S["compensation"]; a = C["arbitrage"]; y = C["yasuni"]
coal_avoided = rows["nonew_coal"]["avoided_by_fuel_gt"]["coal"]
tons = a["benefit_usd_tn"] / a["social_cost_of_carbon"]             # trillion tons of CO2 behind the paper's benefit figure
comp = {
    "coal_avoided_2026_2100_gt": coal_avoided,
    "coal_bill_usd_tn": [round(coal_avoided * p / 1000, 1) for p in C["transition_credits_usd_per_ton"]],
    "same_tons_removed_usd_tn": [round(coal_avoided * p / 1000) for p in C["removal_usd_per_ton"]],
    "arbitrage_implied_gt": round(tons * 1000), "arbitrage_implied_usd_per_ton": round(a["cost_usd_tn"] / tons, 1),
    "yasuni_asked_usd_per_ton": round(y["asked_usd_bn"] * 1000 / y["co2_mt"], 1),
    "yasuni_received_share_of_asked_pct": round(100 * y["received_usd_mn"] / (y["asked_usd_bn"] * 1000), 2),
    "explicit_share_of_all_subsidies_pct": round(100 * S["subsidy"]["explicit_usd_bn_2024"] / (S["subsidy"]["explicit_usd_bn_2024"] + S["subsidy"]["implicit_usd_bn_2024"]), 1),
}
yrs = {str(yy): {k: round(float(100 * cap(D[r])[yy - 1750]), 0) for k, r in (("oil_observed", "oil_observed_post_peak"), ("gas_observed", "gas_observed_post_peak"), ("oil_natural", "oil_natural"), ("gas_natural", "gas_natural"))} for yy in (2035, 2050)}
out = {"_note": "Generated by scripts/supply_side.py. Modeled: FaIR 2.2.5, calibration 1.4.1, %d ensemble members; baseline CMIP7 medium-extension. Temperatures are middle estimate, 5th and 95th percentile, above 1850-1900. A design sketch, not planner output." % len(grid.CONFIGS),
       "fuel_shares_2025_pct": {k: round(100 * v, 1) for k, v in SH.items()}, "share_of_2026_output_left_pct": yrs, "scenarios": rows, "compensation": comp}
json.dump(out, open(os.path.join(lv.HERE, "..", "data", "results", "supply_side.json"), "w"), indent=1)
print(json.dumps(out, indent=1))
