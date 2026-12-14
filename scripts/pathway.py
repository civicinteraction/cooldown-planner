"""Scenarios for the 'fastest credible path to 1°C' study.

A scenario is a dict of settings; `emissions(s)` turns it into global emissions
series for FaIR. Assumptions live in data/pathway.json.
"""
import json, os, numpy as np
import fairrun as fr

HERE = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(HERE, "..", "data", "pathway.json")))
Y = fr.YEARS - 0.5
T0 = P["start_year"]
HFCS = [v for v in fr.BASE_EMIS.index if v.startswith("HFC-")]
LEVERS = ["fossil", "methane", "other_gases", "land", "removal"]


def smoothstep(t, a, b):
    x = np.clip((t - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def sector_remaining(sec):
    """Share of a sector's baseline fossil CO2 still emitted, from stock turnover."""
    floor = 1 - P["max_sector_cut"]
    rem = np.ones_like(Y)
    for i in range(1, len(Y)):
        if Y[i] <= T0:
            continue
        clean_sales = smoothstep(Y[i - 1], T0, T0 + sec["ramp"])
        rate = (1.0 / sec["lifetime"] + sec["early_retirement"]) * clean_sales
        rem[i] = max(floor, rem[i - 1] - rate)
    return rem


def fossil_remaining(tier):
    sh = P["ffi_sector_shares"]
    return sum(sh[k] * sector_remaining(tier["sectors"][k]) for k in sh)


def removal_curve(cap, growth):
    """Engineered removal, GtCO2 a year: S-curve from today's counted amount."""
    if not cap:
        return np.zeros_like(Y)
    r0 = P["removal_start_gt"]
    t = np.clip(Y - T0, 0, None)
    curve = cap / (1 + (cap - r0) / r0 * np.exp(-growth * t))
    return np.where(Y < T0, 0.0, curve)


def scenario(tier_name, off=(), only=None, removal_cap=None, no_unmasking=False, removal_growth=None):
    """Settings for a scenario. `off`: levers left at the baseline.
    `only`: if given, every lever except these is left at the baseline."""
    return {"tier": tier_name, "off": tuple(off) if only is None else tuple(l for l in LEVERS if l not in only),
            "removal_cap": removal_cap, "no_unmasking": no_unmasking, "removal_growth": removal_growth}


def emissions(s):
    """Returns (dict var -> series, info dict of intermediate curves)."""
    out = {}
    if s is None:  # baseline
        one = np.ones_like(Y)
        return out, {"fossil_remaining": one, "removal": 0 * one, "land_extra": 0 * one}
    tier = P["tiers"][s["tier"]]
    on = lambda lever: lever not in s["off"]
    r = fossil_remaining(tier) if on("fossil") else np.ones_like(Y)
    cap = s["removal_cap"] if s["removal_cap"] is not None else tier["removal_cap"]
    removal = removal_curve(cap, s.get("removal_growth") or tier["removal_growth"]) if on("removal") else np.zeros_like(Y)
    out["CO2 FFI"] = fr.base_series("CO2 FFI") * r - removal
    afolu_b = fr.base_series("CO2 AFOLU")
    if on("land"):
        a0 = afolu_b[int(T0 - 1750)]
        path = a0 * (1 - smoothstep(Y, T0, tier["land_zero_year"])) + tier["land_sink"] * smoothstep(Y, tier["land_zero_year"], tier["land_sink_year"])
        path = path * (1 - np.clip((Y - P["land_taper"][0]) / (P["land_taper"][1] - P["land_taper"][0]), 0, 1))
        afolu = np.where(Y < T0, afolu_b, np.minimum(afolu_b, path))
        out["CO2 AFOLU"] = afolu
    else:
        afolu = afolu_b
    fs = P["ch4_fossil_share"]
    m = tier["methane_nonfossil_cut"] * smoothstep(Y, T0, tier["methane_full"]) if on("methane") else 0
    out["CH4"] = fr.base_series("CH4") * (fs * r + (1 - fs) * (1 - m))
    if on("other_gases"):
        out["N2O"] = fr.base_series("N2O") * (1 - tier["n2o_cut"] * smoothstep(Y, T0, tier["n2o_full"]))
        h = 1 - tier["hfc_cut"] * smoothstep(Y, T0, tier["hfc_full"])
        for v in HFCS:
            out[v] = fr.base_series(v) * h
    if not s["no_unmasking"]:
        for var, phi in P["copollutant_fossil_share"].items():
            out[var] = fr.base_series(var) * (phi * r + (1 - phi))
    return out, {"fossil_remaining": r, "removal": removal, "land_extra": afolu_b - afolu}
