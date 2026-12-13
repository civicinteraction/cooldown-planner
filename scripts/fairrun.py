"""Run FaIR 2.2.5 with the calibrated, constrained v1.4.1 ensemble on custom scenarios.

Scenarios are built from the 'medium-extension' CMIP7 ScenarioMIP extension
(the baseline) with emissions modified by callbacks.
"""
import os, io, numpy as np, pandas as pd
from fair import FAIR
from fair.interface import fill, initialise
from fair.io import read_properties

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "..", "data", "fair")
PARAMS = os.path.join(D, "calibrated_constrained_parameters_calibration1.4.1.csv")
SPECIES = os.path.join(D, "species_configs_properties_calibration1.4.1.csv")
EMIS = os.path.join(D, "extensions_1750-2500.csv")
VS = os.path.join(D, "volcanic_solar.csv")
BASE = "medium-extension"
START, END = 1750, 2200

_emis = pd.read_csv(EMIS)
_vs = pd.read_csv(VS)
BASE_EMIS = _emis[_emis.scenario == BASE].set_index("variable")
YEARS_COLS = [c for c in BASE_EMIS.columns if c not in ("scenario", "region", "unit")]
YEARS = np.array([float(c) for c in YEARS_COLS])  # mid-years 1750.5 ...


def base_series(var):
    return BASE_EMIS.loc[var, YEARS_COLS].astype(float).values.copy()


def run(scenarios, configs=None, tmpdir="/tmp/fairrun", end=None, extra_forcing=None, stochastic=True):
    """scenarios: dict name -> dict var -> full emissions array (same length as YEARS).
    Unlisted variables come from the baseline. Returns FAIR object.
    end: last year of the run (default END).
    extra_forcing: dict name -> array [timebounds, configs] in W/m2, added as an
    external forcing with efficacy 1 (used for sunlight reflection)."""
    end = END if end is None else end
    os.makedirs(tmpdir, exist_ok=True)
    rows = []
    for name, mods in scenarios.items():
        df = _emis[_emis.scenario == BASE].copy()
        df["scenario"] = name
        for var, arr in mods.items():
            idx = df.index[df.variable == var][0]
            df.loc[idx, YEARS_COLS] = arr
        rows.append(df)
    emis_file = os.path.join(tmpdir, "emis.csv")
    pd.concat(rows).to_csv(emis_file, index=False)
    vsrows = []
    for name in scenarios:
        d = _vs[_vs.Scenario == BASE].copy(); d["Scenario"] = name; vsrows.append(d)
    vs_file = os.path.join(tmpdir, "vs.csv")
    pd.concat(vsrows).to_csv(vs_file, index=False)

    df_configs = pd.read_csv(PARAMS, index_col=0)
    if configs is not None:
        df_configs = df_configs.loc[configs]
    f = FAIR(ch4_method="Thornhill2021")
    f.define_time(START, end, 1)
    f.define_scenarios(list(scenarios))
    f.define_configs(df_configs.index)
    species, properties = read_properties(filename=SPECIES)
    f.define_species(species, properties)
    f.allocate()
    f.fill_from_csv(emissions_file=emis_file, forcing_file=vs_file)
    fill(f.forcing, f.forcing.sel(specie="Volcanic") * df_configs["forcing_scale[Volcanic]"].values.squeeze(), specie="Volcanic")
    fill(f.forcing, f.forcing.sel(specie="Solar") * df_configs["forcing_scale[Solar]"].values.squeeze(), specie="Solar")
    for name, arr in (extra_forcing or {}).items():
        cur = f.forcing.sel(specie="Solar", scenario=name).values
        fill(f.forcing, cur + arr, specie="Solar", scenario=name)
    f.fill_species_configs(SPECIES)
    f.override_defaults(PARAMS)
    if not stochastic:
        fill(f.climate_configs["stochastic_run"], False)
    initialise(f.concentration, f.species_configs["baseline_concentration"])
    initialise(f.forcing, 0)
    initialise(f.temperature, 0)
    initialise(f.cumulative_emissions, 0)
    initialise(f.airborne_emissions, 0)
    initialise(f.ocean_heat_content_change, 0)
    f.run(progress=False)
    return f


def gmst(f):
    """Surface temperature relative to 1850-1900, array [timebounds, scenario, config]."""
    T = f.temperature.sel(layer=0).values
    tb = f.timebounds
    w = np.ones(52); w[0] = w[-1] = 0.5
    i0 = np.where(tb == 1850)[0][0]
    ref = np.average(T[i0:i0 + 52], weights=w, axis=0)
    return T - ref[None]
