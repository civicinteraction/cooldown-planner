"""Lever definitions: how each lever setting changes global emissions.

This file is the single source of lever logic. The browser runs a JavaScript
port of `emissions()` (web/model.js); scripts/validate.py checks they agree.
"""
import json, os, numpy as np
import fairrun as fr

HERE = os.path.dirname(os.path.abspath(__file__))
P = json.load(open(os.path.join(HERE, "..", "data", "parameters.json")))
Y = fr.YEARS - 0.5  # integer years 1750..
T0 = P["start_year"]  # first year a lever can act


def smoothstep(t, a, b):
    x = np.clip((t - a) / (b - a), 0, 1)
    return x * x * (3 - 2 * x)


def sector_remaining(year_clean, delay=0):
    """Fraction of the sector's baseline fossil CO2 still emitted, by year.
    year_clean=None means current policies (the baseline)."""
    if year_clean is None:
        return np.ones_like(Y)
    return 1 - P["max_sector_cut"] * smoothstep(Y - delay, T0, year_clean)


def toward_high(var):
    """A variable's path under 'Rolled back': the current-policies pathway blending into the CMIP7 High pathway."""
    b, h = fr.base_series(var), fr.high_series(var)
    return b + (h - b) * smoothstep(Y, T0, T0 + P["rollback_blend_years"])


def fossil_linked(var, s, delay=0):
    """The part of a variable tied to fossil fuel burning, summed over the three energy levers, in the variable's own units
    per unit of fossil share. Each lever either scales the current-policies path or, rolled back, follows the High path."""
    sh, b, total = P["ffi_sector_shares"], fr.base_series(var), 0
    for k in ("power", "electrify", "industry"):
        total = total + sh[k] * (toward_high(var) if s[k] == "rollback" else b * sector_remaining(s[k], delay))
    return total


def removal_curve(case, delay=0):
    """Engineered removal, GtCO2 a year: S-curve from today's counted amount to the case's ceiling."""
    if not case:
        return np.zeros_like(Y)
    r0, cap = P["removal_start_gt"], case["cap"]
    t = np.clip(Y - delay - P["removal_start_year"], 0, None)
    curve = cap / (1 + (cap - r0) / r0 * (1 + case["growth"]) ** (-t))
    return np.where(Y - delay < T0, 0.0, curve)


def parts(s, delay=0):
    """The pieces the page adds up: gross fossil CO2, engineered removal, land CO2, fossil-linked and other methane."""
    fs = P["ch4_fossil_share"]
    ch4_b = fr.base_series("CH4")
    if s["methane"] == "rollback":
        keep, ch4_other = 1.0, (1 - fs) * toward_high("CH4")
    else:   # the lever's cut applies to all remaining methane, including leaks from the fossil fuel still in use
        keep = 1 - s["methane"] * smoothstep(Y - delay, T0, P["methane_full"])
        ch4_other = (1 - fs) * ch4_b * keep
    afolu_b = fr.base_series("CO2 AFOLU")
    if s["land"] is None:
        afolu = afolu_b
    elif s["land"] == "rollback":
        afolu = toward_high("CO2 AFOLU")
    else:   # net land-use CO2 moves toward a target, never above baseline
        a0 = afolu_b[int(T0 + delay - 1750)]
        path = a0 + (s["land"] - a0) * smoothstep(Y - delay, T0, P["land_full"])
        afolu = np.where(Y - delay < T0, afolu_b, np.minimum(afolu_b, path))
    return {"fossil": fossil_linked("CO2 FFI", s, delay), "removal": removal_curve(s["removal"], delay), "land": afolu,
            "ch4_fossil": fs * fossil_linked("CH4", s, delay) * keep, "ch4_other": ch4_other}


def emissions(s, delay=0):
    """s: dict of lever settings (see data/lever_options.json). Returns (dict var->array, fossil CO2 as a share of current policies).
    delay: years the whole plan starts late; current policies continue until then (not used with 'rollback')."""
    p = parts(s, delay)
    out = {"CO2 FFI": p["fossil"] - p["removal"], "CO2 AFOLU": p["land"], "CH4": p["ch4_fossil"] + p["ch4_other"]}
    # Clean-air side effect: co-pollutants from fossil combustion move with fossil use
    for var, phi in P["copollutant_fossil_share"].items():
        out[var] = (1 - phi) * fr.base_series(var) + phi * fossil_linked(var, s, delay)
    ffi_b = fr.base_series("CO2 FFI")
    r = np.divide(p["fossil"], ffi_b, out=np.ones_like(ffi_b), where=ffi_b > 1)
    return out, r
