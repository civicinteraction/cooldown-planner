"""Checks that the page's arithmetic matches the Python that fed FaIR.

1. For 40 random lever combinations, the emissions computed in the browser code
   (web/model.js, run under Node) must equal those from scripts/levers.py.
2. The current-policies combination must leave the baseline untouched.
Run after scripts/export.py.
"""
import json, os, random, subprocess, numpy as np
import fairrun as fr, levers as lv, grid

ROOT = os.path.join(lv.HERE, "..")
random.seed(1)
DEFAULT = tuple(l.get('default', 0) for l in grid.OPT['levers'])
combos = [grid.COMBOS[0], DEFAULT, grid.COMBOS[-1]] + random.sample(grid.COMBOS, 40)
js = """
global.window={};global.atob=s=>Buffer.from(s,'base64').toString('binary');
require(process.argv[1]+'/web/data.js');const M=require(process.argv[1]+'/web/model.js');
const m=new M(window.MODEL_DATA);const cs=JSON.parse(process.argv[2]);
console.log(JSON.stringify(cs.map(c=>{const e=m.emissions(c);return {ffi:e.fossilCO2.map((v,i)=>v-e.removal[i]),land:e.landCO2,ch4:e.methane,r:e.fossilRemaining}})));
"""
out = json.loads(subprocess.check_output(["node", "-e", js, os.path.abspath(ROOT), json.dumps(combos)]))
sl = slice(250, 451); worst = 0
for c, o in zip(combos, out):
    em, r = lv.emissions(grid.settings(c))
    for key, var in (("ffi", "CO2 FFI"), ("land", "CO2 AFOLU"), ("ch4", "CH4")):
        d = np.abs(np.array(o[key]) - em[var][sl]).max(); worst = max(worst, d)
        assert d < 0.08, (c, key, d)
    assert np.abs(np.array(o["r"]) - r[sl]).max() < 1e-3
em0, _ = lv.emissions(grid.settings(DEFAULT))
for var, arr in em0.items():
    assert np.allclose(arr, fr.base_series(var)), var
print(f"OK: {len(combos)} combinations agree between browser code and Python (largest difference {worst:.4f}); current policies leaves the baseline unchanged")
