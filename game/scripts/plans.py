"""Game plans -> emissions and sunlight-reflection forcing.

A plan is a dict of annual arrays for 2026..2200 (see KEYS). This is the single
definition of what the game's spending lines do to the world; game/engine.js is a
JavaScript port and validate_js.py checks the two agree.

It reuses the model prototype's parameters (sector shares, methane and
co-pollutant shares) from data/parameters.json so the game and the model
describe the same world.
"""
import os, sys, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "scripts"))
import fairrun as fr  # the prototype's FaIR runner

P = json.load(open(os.path.join(HERE, "..", "..", "data", "parameters.json")))
G = json.load(open(os.path.join(HERE, "..", "data", "game_parameters.json")))
Y0, Y1 = P["start_year"], 2200
YEARS = np.arange(Y0, Y1 + 1)            # plan years
EY = fr.YEARS - 0.5                       # emission years 1750..
I0 = int(Y0 - 1750)
N = len(YEARS)
KEYS = ["power", "electrify", "industry", "methane", "land", "removal", "srm"]
# power/electrify/industry/land: progress 0..1; methane: cut fraction; removal: GtCO2/yr; srm: W/m2 reflected


def full(arr):
    out = np.zeros_like(EY); n = min(N, len(EY) - I0); out[I0:I0 + n] = arr[:n]; return out


def emissions(plan):
    sh, mc = P["ffi_sector_shares"], P["max_sector_cut"]
    r = 1 - mc * (sh["power"] * full(plan["power"]) + sh["electrify"] * full(plan["electrify"]) + sh["industry"] * full(plan["industry"]))
    ffi = fr.base_series("CO2 FFI") * r - full(plan["removal"])
    ab = fr.base_series("CO2 AFOLU"); a0 = ab[I0]
    path = a0 + (G["land_floor_gt"] - a0) * full(plan["land"])
    afolu = np.where(EY < Y0, ab, np.minimum(ab, path))
    fs = P["ch4_fossil_share"]
    ch4 = fr.base_series("CH4") * (fs * r + 1 - fs) * (1 - full(plan["methane"]))
    out = {"CO2 FFI": ffi, "CO2 AFOLU": afolu, "CH4": ch4}
    for var, phi in P["copollutant_fossil_share"].items():
        out[var] = fr.base_series(var) * (phi * r + 1 - phi)
    return out, r


def zero_plan():
    return {k: np.zeros(N) for k in KEYS}
