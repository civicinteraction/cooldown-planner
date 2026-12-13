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


def sector_remaining(year_clean):
    """Fraction of the sector's baseline fossil CO2 still emitted, by year.
    year_clean=None means current policies (the baseline)."""
    if year_clean is None:
        return np.ones_like(Y)
    return 1 - P["max_sector_cut"] * smoothstep(Y, T0, year_clean)


def emissions(s):
    """s: dict of lever settings (see parameters.json 'levers'). Returns dict var->array."""
    sh = P["ffi_sector_shares"]
    r = (sh["power"] * sector_remaining(s["power"]) +
         sh["electrify"] * sector_remaining(s["electrify"]) +
         sh["industry"] * sector_remaining(s["industry"]))
    ffi_b = fr.base_series("CO2 FFI")
    removal = s["removal"] * smoothstep(Y, P["removal_start"], P["removal_full"])
    ffi = ffi_b * r - removal
    # Forests and land: net land-use CO2 moves toward a target by 2050, never above baseline
    afolu_b = fr.base_series("CO2 AFOLU")
    if s["land"] is None:
        afolu = afolu_b
    else:
        a0 = afolu_b[int(T0 - 1750)]
        path = a0 + (s["land"] - a0) * smoothstep(Y, T0, P["land_full"])
        afolu = np.where(Y < T0, afolu_b, np.minimum(afolu_b, path))
    # Methane: fossil-linked share falls with fossil use; the lever cuts the rest
    ch4_b = fr.base_series("CH4")
    fs = P["ch4_fossil_share"]
    m = s["methane"] * smoothstep(Y, T0, P["methane_full"])
    ch4 = ch4_b * (fs * r + (1 - fs)) * (1 - m)
    out = {"CO2 FFI": ffi, "CO2 AFOLU": afolu, "CH4": ch4}
    # Clean-air side effect: co-pollutants from fossil combustion fall with fossil use
    for var, phi in P["copollutant_fossil_share"].items():
        out[var] = fr.base_series(var) * (phi * r + (1 - phi))
    return out, r
