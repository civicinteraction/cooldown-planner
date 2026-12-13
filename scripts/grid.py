"""Precompute real FaIR results for every combination of lever settings.

Usage: python grid.py <chunk_index> <n_chunks>   -> writes build/grid_<i>.npz
Every temperature shown in the web page is read from these FaIR runs
(calibrated, constrained ensemble v1.4.1, subsampled; see ENSEMBLE_STRIDE); nothing is interpolated.
"""
import sys, os, json, itertools, numpy as np
import fairrun as fr, levers as lv

OPT = json.load(open(os.path.join(lv.HERE, "..", "data", "lever_options.json")))
ORDER = [l["id"] for l in OPT["levers"]]
COMBOS = list(itertools.product(*[range(len(l["options"])) for l in OPT["levers"]]))
OUT_YEARS = np.arange(2000, 2201, 5)
PCT = [5, 17, 50, 83, 95]
BATCH = 4
ENSEMBLE_STRIDE = 4  # prototype: every 4th of the 841 members (211) to keep the build under ~1.5 hours

import pandas as pd
CONFIGS = pd.read_csv(fr.PARAMS, index_col=0).index[::ENSEMBLE_STRIDE]

def settings(combo):
    return {l["id"]: l["options"][i]["value"] for l, i in zip(OPT["levers"], combo)}

def main(ci, n):
    """Resumable: each batch is saved to build/parts/ as soon as it finishes, and any
    combination already saved there is skipped. Stop all workers before restarting."""
    import glob
    parts = os.path.join(lv.HERE, "..", "build", "parts")
    os.makedirs(parts, exist_ok=True)
    done = set()
    for p in glob.glob(os.path.join(parts, "*.npz")):
        done.update(np.load(p)["k"].tolist())
    todo = [k for k in range(len(COMBOS)) if k not in done]
    mine = todo[ci::n]
    for b in range(0, len(mine), BATCH):
        ks = mine[b:b + BATCH]
        out = os.path.join(parts, f"grid_k{ks[0]:05d}.npz")
        scen = {f"s{k}": lv.emissions(settings(COMBOS[k]))[0] for k in ks}
        f = fr.run(scen, configs=CONFIGS, tmpdir=f"/tmp/fairrun{ci}")
        idx = [list(f.timebounds).index(y) for y in OUT_YEARS]
        g = fr.gmst(f)[idx]                       # [year, scen, config]
        T = np.percentile(g, PCT, axis=2).transpose(2, 0, 1)
        EEI = np.percentile(f.toa_imbalance.values[idx], [5, 50, 95], axis=2).transpose(2, 0, 1)
        CO2 = np.median(f.concentration.sel(specie="CO2").values[idx], axis=2).T
        np.savez(out + ".tmp.npz", k=np.array(ks), T=T, EEI=EEI, CO2=CO2)
        os.replace(out + ".tmp.npz", out)
        print(ci, b + len(ks), "/", len(mine), flush=True)

if __name__ == "__main__":
    main(int(sys.argv[1]), int(sys.argv[2]))
