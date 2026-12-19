"""Run FaIR 2.2.5 with the calibrated, constrained v1.5.0 ensemble on custom scenarios.

Scenarios are built from the published CMIP7 ScenarioMIP Medium pathway
(the baseline; van Vuuren et al., GMD 2026, data from
github.com/chrisroadmap/cmip7-scenariomip, see scripts/convert_published.py)
with emissions modified by callbacks.
"""
import os, io, numpy as np, pandas as pd
from fair import FAIR
from fair.interface import fill, initialise
from fair.io import read_properties

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "..", "data", "fair")
PARAMS = os.path.join(D, "calibrated_constrained_parameters_calibration1.5.0.csv")
SPECIES = os.path.join(D, "species_configs_properties_calibration1.4.1.csv")
EMIS = os.path.join(D, "cmip7_published_medium_high_1750-2500.csv")
VS = os.path.join(D, "volcanic_solar.csv")
BASE = "medium"
VS_BASE = "medium-extension"  # key in volcanic_solar.csv (same forcing in every scenario)
START, END = 1750, 2200

_emis = pd.read_csv(EMIS)
_vs = pd.read_csv(VS)
BASE_EMIS = _emis[_emis.scenario == BASE].set_index("variable")
YEARS_COLS = [c for c in BASE_EMIS.columns if c not in ("scenario", "region", "unit")]
YEARS = np.array([float(c) for c in YEARS_COLS])  # mid-years 1750.5 ...


def base_series(var):
    return BASE_EMIS.loc[var, YEARS_COLS].astype(float).values.copy()


HIGH = "high"
HIGH_EMIS = _emis[_emis.scenario == HIGH].set_index("variable")


def high_series(var):
    """The CMIP7 High pathway, used for the levers' 'Rolled back' setting."""
    return HIGH_EMIS.loc[var, YEARS_COLS].astype(float).values.copy()


HAZE_SPECIES = ["Sulfur", "BC", "OC", "NH3", "NOx", "VOC"]  # particles and the gases that form them


def run(scenarios, configs=None, tmpdir="/tmp/fairrun", haze_off=False):
    """scenarios: dict name -> dict var -> full emissions array (same length as YEARS).
    Unlisted variables come from the baseline. Returns FAIR object.
    haze_off: switch off what airborne particles do to sunlight (their direct effect and their effect on clouds)
    for the whole run, leaving every emission unchanged. Used by scripts/haze.py to split warming into gases and haze."""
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
        d = _vs[_vs.Scenario == VS_BASE].copy(); d["Scenario"] = name; vsrows.append(d)
    vs_file = os.path.join(tmpdir, "vs.csv")
    pd.concat(vsrows).to_csv(vs_file, index=False)

    df_configs = pd.read_csv(PARAMS, index_col=0)
    if configs is not None:
        df_configs = df_configs.loc[configs]
    f = FAIR(ch4_method="Thornhill2021")
    f.define_time(START, END, 1)
    f.define_scenarios(list(scenarios))
    f.define_configs(df_configs.index)
    species, properties = read_properties(filename=SPECIES)
    f.define_species(species, properties)
    f.allocate()
    f.fill_from_csv(emissions_file=emis_file, forcing_file=vs_file)
    fill(f.forcing, f.forcing.sel(specie="Volcanic") * df_configs["forcing_scale[Volcanic]"].values.squeeze(), specie="Volcanic")
    fill(f.forcing, f.forcing.sel(specie="Solar") * df_configs["forcing_scale[Solar]"].values.squeeze(), specie="Solar")
    f.fill_species_configs(SPECIES)
    f.override_defaults(PARAMS)
    if haze_off:
        for sp in HAZE_SPECIES:
            fill(f.species_configs["erfari_radiative_efficiency"], 0, specie=sp)
        fill(f.species_configs["aci_scale"], 0)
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
