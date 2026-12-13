"""Check that game/web/engine.js reproduces the Python emulator on the held-out plans."""
import os, json, subprocess, numpy as np
import plans as pl
B = os.path.join(pl.HERE, "..", "build"); z = np.load(os.path.join(B, "holdout.npz"))
json.dump([dict(zip(pl.KEYS, p.tolist())) for p in z["plans"]], open(os.path.join(B, "holdout_plans.json"), "w"))
js = "globalThis.window=globalThis;require('../web/data.js');const E=require('../web/engine.js');const e=new E(window.GAME_DATA);" \
     "const P=require('../build/holdout_plans.json');console.log(JSON.stringify(P.map(p=>{const s=e.simulate(p);return ['p5','p17','p50','p83','p95'].map(k=>s.dT[k])})))"
out = np.array(json.loads(subprocess.check_output(["node", "-e", js], cwd=pl.HERE)))
print("largest difference between JavaScript and Python, degrees C:", float(np.abs(out - z["dT"]).max()))
assert np.abs(out - z["dT"]).max() < 1e-3
