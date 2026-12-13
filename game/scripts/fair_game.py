"""Run FaIR 2.2.5 on game plans, including sunlight reflection as an added forcing.

Same setup as the prototype's scripts/fairrun.py (calibration 1.4.1, baseline
medium-extension, every 4th ensemble member). Sunlight reflection is added to
the Solar forcing after its per-member scaling, as a negative number of W/m2.
"""
import os, numpy as np, pandas as pd
from fair import FAIR
from fair.interface import fill, initialise
from fair.io import read_properties
import plans as pl
fr = pl.fr

CONFIGS = pd.read_csv(fr.PARAMS, index_col=0).index[::4]
PCT = [5, 17, 50, 83, 95]
OUT = np.arange(2000, 2201)


def run(named_plans, tmpdir="/tmp/fairgame"):
    os.makedirs(tmpdir, exist_ok=True)
    rows, vsrows = [], []
    for name, plan in named_plans.items():
        df = fr._emis[fr._emis.scenario == fr.BASE].copy(); df["scenario"] = name
        for var, arr in pl.emissions(plan)[0].items():
            df.loc[df.index[df.variable == var][0], fr.YEARS_COLS] = arr
        rows.append(df)
        d = fr._vs[fr._vs.Scenario == fr.BASE].copy(); d["Scenario"] = name; vsrows.append(d)
    ef, vf = os.path.join(tmpdir, "emis.csv"), os.path.join(tmpdir, "vs.csv")
    pd.concat(rows).to_csv(ef, index=False); pd.concat(vsrows).to_csv(vf, index=False)
    cfg = pd.read_csv(fr.PARAMS, index_col=0).loc[CONFIGS]
    f = FAIR(ch4_method="Thornhill2021")
    f.define_time(fr.START, fr.END, 1); f.define_scenarios(list(named_plans)); f.define_configs(cfg.index)
    species, properties = read_properties(filename=fr.SPECIES)
    f.define_species(species, properties); f.allocate()
    f.fill_from_csv(emissions_file=ef, forcing_file=vf)
    fill(f.forcing, f.forcing.sel(specie="Volcanic") * cfg["forcing_scale[Volcanic]"].values.squeeze(), specie="Volcanic")
    solar = (f.forcing.sel(specie="Solar") * cfg["forcing_scale[Solar]"].values.squeeze()).values  # [tb, scen, cfg]
    tb = np.array(f.timebounds)
    for i, plan in enumerate(named_plans.values()):
        srm = np.zeros(len(tb)); j = np.searchsorted(tb, pl.Y0)
        n = min(pl.N, len(tb) - j); srm[j:j + n] = plan["srm"][:n]
        solar[:, i, :] -= srm[:, None]
    fill(f.forcing, solar, specie="Solar")
    f.fill_species_configs(fr.SPECIES); f.override_defaults(fr.PARAMS)
    initialise(f.concentration, f.species_configs["baseline_concentration"])
    for v in (f.forcing, f.temperature, f.cumulative_emissions, f.airborne_emissions, f.ocean_heat_content_change):
        initialise(v, 0)
    f.run(progress=False)
    return f


def outputs(f):
    tb = np.array(f.timebounds); idx = np.searchsorted(tb, OUT)
    g = fr.gmst(f)[idx]                                           # [year, scen, cfg]
    return {
        "T": np.percentile(g, PCT, axis=2).transpose(2, 0, 1),     # [scen, pct, year]
        "EEI": np.percentile(f.toa_imbalance.values[idx], [5, 50, 95], axis=2).transpose(2, 0, 1),
        "CO2": np.median(f.concentration.sel(specie="CO2").values[idx], axis=2).T,
        "CH4": np.median(f.concentration.sel(specie="CH4").values[idx], axis=2).T,
        "F": np.median(f.forcing_sum.values[idx], axis=2).T,
    }
