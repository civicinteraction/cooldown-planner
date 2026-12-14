"""Run FaIR live (full 841-member ensemble) for the fastest-path study.

Usage: python run_pathway.py [nproc]
Each scenario is saved to build/pathway/<name>.npz; finished ones are skipped,
so the run can be stopped and restarted.
"""
import os, sys, json, numpy as np, pandas as pd
from multiprocessing import Pool
import fairrun as fr, pathway as pw

OUT = os.path.join(pw.HERE, "..", "build", "pathway")
os.makedirs(OUT, exist_ok=True)
R = pw.P["reflection"]
S = pw.scenario

# name -> (settings, end year, reflection spec or None)
JOBS = {"baseline": (None, 2300, None)}
for t in ("ambitious", "mobilization"):
    JOBS[f"{t}"] = (S(t), 2300, None)
    JOBS[f"{t}_no_unmasking"] = (S(t, no_unmasking=True), 2300, None)
    JOBS[f"{t}_reflect"] = (S(t), 2300, {"target": R["target"]})
    for l in pw.LEVERS:
        JOBS[f"{t}_without_{l}"] = (S(t, off=[l]), 2300, None)
for l in pw.LEVERS:
    JOBS[f"only_{l}"] = (S("mobilization", only=[l]), 2300, None)
JOBS["ambitious_reflect_stopped"] = (S("ambitious"), 2300, {"target": R["target"], "stop": R["termination_year"]})
JOBS["baseline_reflect"] = (None, 2300, {"target": R["target"]})
STRETCH = dict(removal_cap=pw.P["removal_stretch_cap"])
JOBS["stretch"] = (S("mobilization", **STRETCH), 2500, None)
JOBS["mobilization_long"] = (S("mobilization"), 2500, None)
JOBS["mobilization_reflect_zero"] = (S("mobilization"), 2300, {"target": 0.0, "ramp": 30})


# Removal cases from the "Scout carbon removal at scale" thread (data/pathway.json, removal_cases)
for cname, c in pw.P["removal_cases"].items():
    if cname.startswith("_"):
        continue
    JOBS[f"removal_{cname}"] = (S("mobilization", removal_cap=c["cap"], removal_growth=c["growth"]), 2500, None)
    JOBS[f"removal_{cname}_reflect"] = (S("mobilization", removal_cap=c["cap"], removal_growth=c["growth"]), 2500, {"target": R["target"]})


def _fair(name, mods, end, extra=None):
    return fr.run({name: mods}, tmpdir=f"/tmp/fairrun_{name}", end=end, stochastic=False,
                  extra_forcing=None if extra is None else {name: extra})


def _invert(dT, cfg):
    """Forcing change that produces surface temperature change dT [time, config]
    in a three-layer energy balance model (a first guess; FaIR itself is rerun)."""
    C = [cfg[f"ocean_heat_capacity[{i}]"].values for i in range(3)]
    K = [cfg[f"ocean_heat_transfer[{i}]"].values for i in range(3)]
    eps = cfg["deep_ocean_efficacy"].values
    n = dT.shape[0]; dF = np.zeros_like(dT); t2 = np.zeros(dT.shape[1]); t3 = np.zeros(dT.shape[1])
    for i in range(1, n):
        t1 = dT[i]
        dF[i] = C[0] * (dT[i] - dT[i - 1]) + K[0] * t1 + K[1] * (t1 - t2)
        # backward Euler for the two deeper layers (stable for every ensemble member)
        a = K[2] / (C[2] + K[2]); b = C[2] / (C[2] + K[2])
        t2 = (C[1] * t2 + K[1] * t1 + eps * K[2] * b * t3) / (C[1] + K[1] + eps * K[2] * (1 - a))
        t3 = a * t2 + b * t3
    return dF


def run_job(name):
    path = os.path.join(OUT, name + ".npz")
    if os.path.exists(path):
        return name
    s, end, refl = JOBS[name]
    if name == "ambitious_reflect_stopped":   # reuse the converged reflection, then switch it off
        z = np.load(os.path.join(OUT, "ambitious_reflect.npz"))
        F = z["F_reflect"].copy(); tb = np.arange(fr.START, end + 1)
        k = tb >= refl["stop"]
        F[k] = F[tb == refl["stop"]] * np.exp(-(tb[k] - refl["stop"])[:, None] / R["aerosol_efold_years"])
        refl = None; fixedF = F
    else:
        fixedF = None
    mods, info = pw.emissions(s)
    f = _fair(name, mods, end, fixedF)
    T = fr.gmst(f)[:, 0, :]; tb = f.timebounds
    F = fixedF
    if refl:
        cfg = pd.read_csv(fr.PARAMS, index_col=0)
        T_free = T.copy()
        s0 = R["start_year"]; ramp = refl.get("ramp", R["ramp_years"]); i0 = int(s0 - fr.START)
        frac = np.clip((tb - s0) / ramp, 0, 1)[:, None]
        target = np.maximum(refl["target"], T_free[i0][None] - (T_free[i0][None] - refl["target"]) * frac)
        F = np.zeros_like(T)
        for it in range(8):
            err = np.where(tb[:, None] >= s0, T - target, 0.0)
            F = np.clip(F + _invert(-err, cfg), -20.0, 0.0)
            F[tb < s0] = 0
            f = _fair(name, mods, end, F)
            T = fr.gmst(f)[:, 0, :]
        err = np.where(tb[:, None] >= s0 + ramp, T - target, 0.0)
        print(name, "reflection controller: worst overshoot above target after ramp %.3f °C" % err.max(), flush=True)
    else:
        T_free = None
    np.savez_compressed(path, years=tb, T=T.astype("f4"),
                        co2=f.concentration.sel(specie="CO2").values[:, 0, :].astype("f4"),
                        aerosol=(f.forcing.sel(specie="Aerosol-radiation interactions").values[:, 0, :] + f.forcing.sel(specie="Aerosol-cloud interactions").values[:, 0, :]).astype("f4"),
                        ch4_forcing=f.forcing.sel(specie="CH4").values[:, 0, :].astype("f4"),
                        total_forcing=f.forcing_sum.values[:, 0, :].astype("f4"),
                        fossil_remaining=info["fossil_remaining"], removal=info["removal"], land_extra=info["land_extra"],
                        ffi=mods.get("CO2 FFI", fr.base_series("CO2 FFI")), afolu=mods.get("CO2 AFOLU", fr.base_series("CO2 AFOLU")),
                        **({"F_reflect": F.astype("f4")} if F is not None else {}),
                        **({"T_free": T_free.astype("f4")} if T_free is not None else {}))
    print("done", name, flush=True)
    return name


if __name__ == "__main__":
    nproc = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    first = [n for n in JOBS if n != "ambitious_reflect_stopped"]
    with Pool(nproc) as p:
        list(p.imap_unordered(run_job, first))
    run_job("ambitious_reflect_stopped")
