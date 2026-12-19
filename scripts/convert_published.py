"""Convert the published CMIP7 ScenarioMIP Medium (M) and High (H) emissions to the units and
layout this project uses. Source: github.com/chrisroadmap/cmip7-scenariomip,
data/fair-inputs/emissions_1750-2500.csv (commit ab9b226). Usage: convert_published.py <source.csv> <template.csv> <out.csv>
The template is any FaIR example emissions file with the target units (CO2 in Gt, N2O in Mt)."""
import sys
import pandas as pd
old=pd.read_csv(sys.argv[2])
new=pd.read_csv(sys.argv[1])
yc=[c for c in old.columns if c[0] in '12']
out=[]
for o,n,name in [('medium-extension','M','medium'),('high-extension','H','high')]:
    t=old[old.scenario==o].copy().set_index('variable')
    s=new[new.scenario==n].set_index('variable')
    for v in t.index:
        f=1e-3 if v in('CO2 FFI','CO2 AFOLU','N2O') else 1.0
        t.loc[v,yc]=s.loc[v,yc].astype(float).values*f
    t=t.reset_index(); t['scenario']=name
    out.append(t[old.columns])
pd.concat(out).to_csv(sys.argv[3],index=False)
