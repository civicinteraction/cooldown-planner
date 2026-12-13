"""Random game-shaped plans, run through FaIR. Usage: python make_runs.py <chunk> <nchunks> <nplans>
Plan 0 is always the baseline (nothing funded). Writes game/build/runs_<chunk>.npz"""
import sys, os, numpy as np
import plans as pl, fair_game as fg

def knots_to_annual(k):                      # k at 2026, 2031, ... every 5 years
    ky = pl.Y0 + 5 * np.arange(len(k)); return np.interp(pl.YEARS, ky, k)

def random_plan(rng):
    p = pl.zero_plan(); nk = 16              # knots 2026..2101, held afterwards
    for key, top in [("power", 1), ("electrify", 1), ("industry", 1), ("methane", 0.5), ("land", 1), ("removal", 20)]:
        if rng.random() < 0.2: continue
        steps = rng.exponential(0.12, nk) * (rng.random(nk) < 0.7) * (np.arange(nk) >= rng.integers(0, 8))
        v = np.minimum(np.cumsum(steps) * rng.uniform(0.3, 2.5), 1) * top
        if key == "removal" and rng.random() < 0.3: v[rng.integers(6, nk):] *= rng.uniform(0, 0.5)   # removal cut back
        p[key] = knots_to_annual(v)
    if rng.random() < 0.6:                    # sunlight reflection: ramps, plateaus, sudden stops
        s = np.zeros(nk); a = rng.integers(0, 10); lvl = rng.uniform(0.2, 2.0)
        s[a:] = lvl * np.minimum(1, (np.arange(nk - a) + 1) / rng.integers(1, 4))
        s[a:] *= rng.uniform(0.6, 1.2, nk - a)
        ann = knots_to_annual(s)
        if rng.random() < 0.5:
            stop = rng.integers(2040, 2130); ann[pl.YEARS >= stop] *= np.exp(-(pl.YEARS[pl.YEARS >= stop] - stop) / 1.0) if rng.random() < 0.7 else 0.5
        p["srm"] = ann
    return p

if __name__ == "__main__":
    ci, n, total = map(int, sys.argv[1:4])
    rng = np.random.default_rng(20261213)
    allp = [pl.zero_plan()] + [random_plan(rng) for _ in range(total - 1)]
    mine = [k for k in range(total) if k % n == ci]
    res = {}
    for b in range(0, len(mine), 4):
        ks = mine[b:b + 4]
        o = fg.outputs(fg.run({f"s{k}": allp[k] for k in ks}, tmpdir=f"/tmp/fairgame{ci}"))
        for j, k in enumerate(ks):
            res[k] = {kk: v[j] for kk, v in o.items()}
        print(ci, b + len(ks), "/", len(mine), flush=True)
    ks = sorted(res)
    np.savez(os.path.join(pl.HERE, "..", "build", f"runs_{ci}.npz"), k=np.array(ks),
             plans=np.array([[allp[k][key] for key in pl.KEYS] for k in ks]),
             **{kk: np.array([res[k][kk] for k in ks]) for kk in ["T", "EEI", "CO2", "CH4", "F"]})
