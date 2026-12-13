"""US leadership view: what the United States' own pace, and the rest of the world's, do to temperature.

Splits the baseline's fossil CO2 into the United States and everyone else, then runs
FaIR 2.2.5 (all 841 members, internal variability off) for every pairing of paces,
with and without the planner's other levers. Writes data/results/leadership/results.json
and web/leadership_data.js. Nothing here predicts how other countries respond to the
United States: that pairing is the reader's choice.

Usage: python leadership.py [--rerun]   (without --rerun, saved FaIR runs are reused and only the counted figures and sources are refreshed)
"""
import json, os, sys, numpy as np, pandas as pd
import fairrun as fr, levers as lv

HERE = lv.HERE
SRC = json.load(open(os.path.join(HERE, "..", "data", "sources", "leadership_sources.json")))
P = lv.P
Y = lv.Y
T0 = P["start_year"]
i = lambda y: int(y - 1750)

US_OPTIONS = [("Current trajectory", None), ("Clean by 2070", 2070), ("Clean by 2050", 2050), ("Clean by 2040", 2040)]
ROW_OPTIONS = [("Current policies", None), ("Clean by 2080", 2080), ("Clean by 2070", 2070), ("Clean by 2060", 2060), ("Clean by 2050", 2050)]
# "Rest of the plan": the planner's other levers, off or at a fixed middle-to-high setting
REST = [("Fossil CO2 only", {"methane": 0, "land": None, "removal": 0}),
        ("Plus methane cut 30%, land net zero by 2050, removal 10 Gt a year", {"methane": 0.3, "land": 0, "removal": 10})]
OUT_YEARS = np.arange(2000, 2201, 5)
PCT = [5, 17, 50, 83, 95]

# ---------- counted: where the United States stands (Our World in Data file) ----------
def counted():
    d = pd.read_csv(os.path.join(HERE, "..", SRC["owid"]["file"]))
    def last(country, col):
        s = d[d.country == country].set_index("year")[col].dropna()
        return int(s.index[-1]), float(s.iloc[-1])
    out = {}
    for name in ["United States", "China", "European Union (27)", "India", "World"]:
        y, co2 = last(name, "co2"); _, pc = last(name, "co2_per_capita"); _, pop = last(name, "population")
        _, cum = last(name, "cumulative_co2"); yg, ghg = last(name, "total_ghg")
        _, sh = last(name, "share_global_co2"); _, shc = last(name, "share_global_cumulative_co2")
        yt, sht = last(name, "share_of_temperature_change_from_ghg")
        out[name] = {"year": y, "co2_mt": co2, "share_co2": sh, "share_cumulative_co2": shc, "cumulative_co2_mt": cum,
                     "per_person_t": pc, "population": pop, "ghg_year": yg, "ghg_mt": ghg, "share_warming": sht, "warming_year": yt}
    w = out["World"]
    for v in out.values():
        v["share_population"] = 100 * v["population"] / w["population"]
        v["share_ghg"] = 100 * v["ghg_mt"] / w["ghg_mt"]
    us = d[d.country == "United States"].set_index("year").co2
    out["us_series"] = {"years": list(range(1990, int(us.dropna().index[-1]) + 1)),
                        "co2_mt": [float(us[y]) for y in range(1990, int(us.dropna().index[-1]) + 1)]}
    out["us_peak"] = {"year": int(us.idxmax()), "co2_mt": float(us.max())}
    cb = SRC["carbonbrief_cumulative"]
    out["carbonbrief_share_cumulative_incl_land"] = 100 * cb["us_gt"] / cb["world_gt"]
    return out

# ---------- emissions ----------
def split_baseline(C):
    """US and rest-of-world fossil CO2 under current policies, Gt CO2 a year."""
    G = fr.base_series("CO2 FFI")
    y0 = C["United States"]["year"]; u0 = C["United States"]["co2_mt"] / 1000
    cut = (SRC["us_trajectory"]["low_cut_2040_vs_2025"] + SRC["us_trajectory"]["high_cut_2040_vs_2025"]) / 2
    U = np.zeros_like(G)
    ramp = np.clip((Y - y0) / (2040 - y0), 0, 1)
    U = u0 * (1 - cut * ramp)                       # straight line to the 2040 midpoint, then level
    late = Y > 2100                                  # after 2100 the baseline itself winds down; the US follows it
    U[late] = U[i(2100)] * G[late] / G[i(2100)]
    U[Y < y0] = np.nan                               # not used before the split year
    return G, U, cut

def scenario(us_year, row_year, rest, G, U):
    past = Y < T0
    cutf = lambda yr: 0 if yr is None else P["max_sector_cut"] * lv.smoothstep(Y, T0, yr)
    us = np.where(past, 0, np.nan_to_num(U) * (1 - cutf(us_year)))
    row = np.where(past, G, (G - np.nan_to_num(U)) * (1 - cutf(row_year)))
    r = (us + row) / G
    removal = rest["removal"] * lv.smoothstep(Y, P["removal_start"], P["removal_full"])
    out = {"CO2 FFI": us + row - removal}
    afolu_b = fr.base_series("CO2 AFOLU")
    if rest["land"] is not None:
        a0 = afolu_b[i(T0)]
        path = a0 + (rest["land"] - a0) * lv.smoothstep(Y, T0, P["land_full"])
        out["CO2 AFOLU"] = np.where(past, afolu_b, np.minimum(afolu_b, path))
    fs = P["ch4_fossil_share"]
    out["CH4"] = fr.base_series("CH4") * (fs * r + 1 - fs) * (1 - rest["methane"] * lv.smoothstep(Y, T0, P["methane_full"]))
    for var, phi in P["copollutant_fossil_share"].items():
        out[var] = fr.base_series(var) * (phi * r + 1 - phi)
    return out, us, row

def learning(C):
    """Wright's law arithmetic: how much extra US solar building moves the world price."""
    s = SRC["iea_2025"]; lr = SRC["solar_learning_rate"]["value"]; b = -np.log2(1 - lr)
    base2035 = s["solar_cumulative_gw"] + 10 * s["solar_additions_gw"]      # world keeps 2025's pace for ten years
    rows = []
    for mult in [2, 4]:
        extra = (mult - 1) * s["us_renewable_additions_gw"] * 10
        rows.append({"us_pace_multiple": mult, "extra_gw_by_2035": extra,
                     "price_change_pct": 100 * ((1 + extra / base2035) ** (-b) - 1)})
    return {"us_share_of_2025_additions_pct_upper": 100 * s["us_renewable_additions_gw"] / s["solar_additions_gw"],
            "china_share_of_2025_additions_pct": 100 * s["china_solar_additions_gw"] / s["solar_additions_gw"],
            "world_cumulative_2035_gw": base2035, "rows": rows}

def main():
    C = counted()
    G, U, cut = split_baseline(C)
    combos = [(a, b, c) for c in range(len(REST)) for a in range(len(US_OPTIONS)) for b in range(len(ROW_OPTIONS))]
    idx = [i(y) for y in OUT_YEARS]
    res = {}; members = {}
    cache = os.path.join(HERE, "..", "data", "results", "leadership", "results.json")
    reuse = os.path.exists(cache) and "--rerun" not in sys.argv   # FaIR takes about 8 minutes; reuse saved runs unless asked
    if reuse:
        res = json.load(open(cache))["runs"]
    for b0 in ([] if reuse else range(0, len(combos), 4)):
        batch = combos[b0:b0 + 4]
        scen = {}; meta = {}
        for (a, b, c) in batch:
            e, us, row = scenario(US_OPTIONS[a][1], ROW_OPTIONS[b][1], REST[c][1], G, U)
            scen[f"s{a}_{b}_{c}"] = e; meta[(a, b, c)] = (us, row, e)
        f = fr.run(scen, stochastic=False)
        g = fr.gmst(f)                                # [timebound, scen, config]
        tb = list(f.timebounds); ti = [tb.index(y) for y in OUT_YEARS]
        for k, (a, b, c) in enumerate(batch):
            gm = g[:, k, :]
            members[(a, b, c)] = gm[ti]
            med = np.median(gm, axis=1); pk = int(np.argmax(med[tb.index(2000):])) + tb.index(2000)
            us, row, e = meta[(a, b, c)]
            res[f"{a}_{b}_{c}"] = {
                "T": np.round(np.percentile(gm[ti], PCT, axis=1), 3).tolist(),
                "peak": {"year": int(tb[pk]), "p50": round(float(med[pk]), 3),
                         "p5": round(float(np.percentile(gm[pk], 5)), 3), "p95": round(float(np.percentile(gm[pk], 95)), 3)},
                "us_co2": np.round(us[idx], 3).tolist(), "row_co2": np.round(row[idx], 3).tolist(),
                "net_co2": np.round((e["CO2 FFI"] + e.get("CO2 AFOLU", fr.base_series("CO2 AFOLU")))[idx], 3).tolist(),
                "us_cumulative_2026_2100": round(float(us[i(2026):i(2101)].sum()), 1),
                "row_cumulative_2026_2100": round(float(row[i(2026):i(2101)].sum()), 1)}
        print(b0 + len(batch), "/", len(combos), flush=True)
    # The United States' own share of the result: same rest of world, US on its current trajectory
    for (a, b, c), gm in members.items():
        d = members[(0, b, c)] - gm                    # cooler by, per ensemble member
        res[f"{a}_{b}_{c}"]["us_own_effect"] = np.round(np.percentile(d, [5, 50, 95], axis=1), 3).tolist()
        d2 = members[(a, 0, c)] - gm
        res[f"{a}_{b}_{c}"]["row_effect"] = np.round(np.percentile(d2, [5, 50, 95], axis=1), 3).tolist()
    out = {"engine": "FaIR 2.2.5, calibration 1.4.1, all 841 members, internal variability off",
           "baseline": "CMIP7 ScenarioMIP medium-extension pathway",
           "years": OUT_YEARS.tolist(), "pct": PCT,
           "us_options": [{"label": l, "value": v} for l, v in US_OPTIONS],
           "row_options": [{"label": l, "value": v} for l, v in ROW_OPTIONS],
           "rest_options": [{"label": l, "value": v} for l, v in REST],
           "us_baseline_cut_2040_vs_2025": cut,
           "us_baseline_co2": np.round(np.nan_to_num(U)[idx], 3).tolist(),
           "world_baseline_co2": np.round(G[idx], 3).tolist(),
           "counted": C, "learning": learning(C), "sources": SRC, "runs": res}
    os.makedirs(os.path.join(HERE, "..", "data", "results", "leadership"), exist_ok=True)
    json.dump(out, open(os.path.join(HERE, "..", "data", "results", "leadership", "results.json"), "w"), indent=1)
    with open(os.path.join(HERE, "..", "web", "leadership_data.js"), "w") as fh:
        fh.write("// Written by scripts/leadership.py. Do not edit by hand.\nwindow.LEAD_DATA = " + json.dumps(out, separators=(",", ":")) + ";\n")

if __name__ == "__main__":
    main()
