"""Fit the game's climate emulator to FaIR runs and measure its error on runs it never saw.

Reads game/build/runs_*.npz (from make_runs.py). Writes game/build/emulator.json.
The emulator computes only the DIFFERENCE from the current-policies baseline;
the baseline itself is FaIR output. Runs with index % 3 == 0 are held out for testing.
"""
import os, glob, json, numpy as np
from scipy.optimize import least_squares
import plans as pl
fr = pl.fr

B = os.path.join(pl.HERE, "..", "build")
Z = [np.load(f) for f in sorted(glob.glob(os.path.join(B, "runs_*.npz")))]
cat = lambda k: np.concatenate([z[k] for z in Z])
order = np.argsort(cat("k")); K = cat("k")[order]
PL, T, CO2, CH4, F, EEI = [cat(k)[order] for k in ["plans", "T", "CO2", "CH4", "F", "EEI"]]
assert K[0] == 0
i26 = 2026 - 2000; n = pl.N                                     # outputs 2000..2200 -> 2026..2200
base = {"T": T[0], "CO2": CO2[0], "CH4": CH4[0], "F": F[0], "EEI": EEI[0]}
Sb = fr.base_series("Sulfur")[pl.I0:pl.I0 + n]

def drivers(plan_arr):
    plan = dict(zip(pl.KEYS, plan_arr)); e, r = pl.emissions(plan)
    b, _ = pl.emissions(pl.zero_plan()); sl = slice(pl.I0, pl.I0 + n)
    return {"dco2": (e["CO2 FFI"] + e["CO2 AFOLU"] - b["CO2 FFI"] - b["CO2 AFOLU"])[sl], "dch4": (e["CH4"] - b["CH4"])[sl],
            "S": e["Sulfur"][sl], "cut": 1 - r[sl], "srm": plan["srm"]}
DR = [drivers(p) for p in PL]

# Emulator. State at the start of year y+1 follows from emissions during year y.
def co2_ppm(d, p):
    a = np.array([p[0], p[1], p[2], 1 - p[0] - p[1] - p[2]]); dec = np.exp(-1 / np.array([1e9, p[3], p[4], p[5]]))
    pools = np.zeros(4); out = np.zeros(n); cum = 0.0
    for i in range(n - 1):
        cum += d["dco2"][i]
        pools = pools * dec + a * d["dco2"][i] / 7.81 * (1 + p[6] * cum / 1000)   # sinks respond to how much was emitted
        out[i + 1] = pools.sum()
    return out
def ch4_ppb(d, p):
    out = np.zeros(n); dec = np.exp(-1 / p[0])
    for i in range(n - 1): out[i + 1] = out[i] * dec + d["dch4"][i] / p[1]
    return out
def forcing(d, dC, dM, p):
    Cb, Mb = base["CO2"][i26:], base["CH4"][i26:]
    f = p[0] * np.log(1 + dC / Cb) + p[1] * (np.sqrt(np.maximum(Mb + dM, 1)) - np.sqrt(Mb))
    S = np.concatenate([[Sb[0]], d["S"][:-1]]); S0 = np.concatenate([[Sb[0]], Sb[:-1]])
    f += -p[2] * (S - S0) - p[3] * np.log((1 + S / p[4]) / (1 + S0 / p[4]))
    return f - d["srm"]
def temp(dF, p):
    q, dd = p[:3], np.exp(-1 / np.array(p[3:6])); box = np.zeros(3); out = np.zeros(n)
    for i in range(n - 1):
        box = box * dd + q * dF[i + 1] * (1 - dd); out[i + 1] = box.sum()   # forcing over the year ending at i+1
    return out

train = [k for k in range(1, len(K)) if k % 3 != 0]; test = [k for k in range(1, len(K)) if k % 3 == 0]
def fit(fun, x0, lo, hi): return least_squares(fun, x0, bounds=(lo, hi)).x

pc = fit(lambda p: np.concatenate([co2_ppm(DR[k], p) - (CO2[k] - base["CO2"])[i26:] for k in train]),
         [0.2, 0.25, 0.3, 300, 30, 4, 0.0], [0, 0, 0, 80, 8, 1, -0.5], [0.6, 0.6, 0.6, 2000, 80, 8, 0.5])
pm = fit(lambda p: np.concatenate([ch4_ppb(DR[k], p) - (CH4[k] - base["CH4"])[i26:] for k in train]), [10, 2.8], [5, 1], [20, 6])
DC = [co2_ppm(d, pc) for d in DR]; DM = [ch4_ppb(d, pm) for d in DR]
pf = fit(lambda p: np.concatenate([forcing(DR[k], DC[k], DM[k], p) - (F[k] - base["F"])[i26:] for k in train]),
         [5.6, 0.05, 0.003, 0.5, 100], [3, 0, 0, 0, 10], [9, 0.2, 0.05, 5, 1000])
DF = [forcing(DR[k], DC[k], DM[k], pf) for k in range(len(K))]
PT, names = {}, ["p5", "p17", "p50", "p83", "p95"]
for j, nm in enumerate(names):
    PT[nm] = fit(lambda p: np.concatenate([temp(DF[k], p) - (T[k, j] - base["T"][j])[i26:] for k in train]),
                 [0.2, 0.3, 0.4, 1, 10, 200], [0, 0, 0, 0.3, 3, 50], [2, 2, 3, 3, 40, 2000])

def err(ks, j, nm, upto=2200):
    m = upto - 2026 + 1
    e = np.array([(temp(DF[k], PT[nm]) - (T[k, j] - base["T"][j])[i26:])[:m] for k in ks])
    return {"rms": round(float(np.sqrt((e ** 2).mean())), 3), "p95_abs": round(float(np.percentile(np.abs(e), 95)), 3), "max_abs": round(float(np.abs(e).max()), 3)}
val = {nm: {"held_out_to_2100": err(test, j, nm, 2100), "held_out_to_2200": err(test, j, nm), "fitted_to_2200": err(train, j, nm)} for j, nm in enumerate(names)}
ec = np.array([DC[k] - (CO2[k] - base["CO2"])[i26:] for k in test])
val["co2_ppm"] = {"rms": round(float(np.sqrt((ec ** 2).mean())), 2), "max_abs": round(float(np.abs(ec).max()), 2)}
big = np.array([np.abs(T[k, 2] - base["T"][2])[i26:].max() for k in test])
val["runs"] = {"fitted": len(train), "held_out": len(test), "largest_change_tested_C": round(float(big.max()), 2), "ensemble_members": 211}
out = {"co2": pc.tolist(), "ch4": pm.tolist(), "forcing": pf.tolist(), "temp": {k: v.tolist() for k, v in PT.items()}, "validation": val,
       "years": pl.YEARS.tolist(),
       "baseline": {"T": {nm: np.round(base["T"][j], 3).tolist() for j, nm in enumerate(names)}, "T_years": list(range(2000, 2201)),
                    "co2_ppm": np.round(base["CO2"][i26:], 2).tolist(), "ch4_ppb": np.round(base["CH4"][i26:], 1).tolist()}}
json.dump(out, open(os.path.join(B, "emulator.json"), "w"))
np.savez(os.path.join(B, "holdout.npz"), k=np.array(test), plans=PL[test], dT=np.array([[temp(DF[k], PT[nm]) for nm in names] for k in test]), dC=np.array([DC[k] for k in test]))
print(json.dumps(val, indent=1)); print("co2", pc.round(3), "ch4", pm.round(3), "forcing", pf.round(4)); print({k: v.round(3).tolist() for k, v in PT.items()})
