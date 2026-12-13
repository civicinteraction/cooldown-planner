"""Counted regional data for the game's seven teams.

Usage: python -I regions.py /path/to/owid-co2-data.csv
Source file: https://raw.githubusercontent.com/owid/co2-data/master/owid-co2-data.csv
(Our World in Data; CO2 from the Global Carbon Project, methane from Jones et al.,
GDP from the Maddison Project, population from UN and others).

Every country is placed in exactly one region. The United States, the European
Union, China and India are named. All other countries are grouped by income per
person in the latest year with GDP data. The thresholds are a game choice, not an
official classification.
"""
import sys, os, json, hashlib, datetime
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1]
EU27 = ["Austria", "Belgium", "Bulgaria", "Croatia", "Cyprus", "Czechia", "Denmark", "Estonia", "Finland", "France", "Germany",
        "Greece", "Hungary", "Ireland", "Italy", "Latvia", "Lithuania", "Luxembourg", "Malta", "Netherlands", "Poland", "Portugal",
        "Romania", "Slovakia", "Slovenia", "Spain", "Sweden"]
HIGH, LOW = 25000, 8000      # GDP per person, international-$ at 2011 prices (Maddison)

d = pd.read_csv(SRC)
c = d[d.iso_code.notna() & (d.iso_code.str.len() == 3)]          # countries only
gy = int(c.dropna(subset=["gdp"]).year.max())                     # latest GDP year
ey = int(c.dropna(subset=["co2"]).year.max())                     # latest CO2 year
my = int(c.dropna(subset=["methane"]).year.max())
g = c[c.year == gy].set_index("country")
gpc = (g.gdp / g.population).dropna()

def region(name):
    if name == "United States": return "us"
    if name in EU27: return "eu"
    if name == "China": return "china"
    if name == "India": return "india"
    if name not in gpc.index: return "lower" if name not in ("Taiwan",) else "high"   # no GDP figure: see no_gdp list
    v = gpc[name]
    return "high" if v >= HIGH else ("middle" if v >= LOW else "lower")

NAMES = {"us": "United States", "eu": "European Union", "china": "China", "india": "India",
         "high": "Other higher-income countries", "middle": "Other middle-income countries", "lower": "Lower-income countries"}
countries = sorted(c[c.year == ey].country.unique())
reg = {n: region(n) for n in countries}
no_gdp = [n for n in countries if n not in gpc.index and reg[n] in ("lower", "high") and n not in EU27]

def total(col, year):
    x = c[c.year == year].dropna(subset=[col])
    return x.groupby(x.country.map(reg))[col].sum()

co2, pop, gdp, ch4 = total("co2", ey), total("population", ey), total("gdp", gy), total("methane", my)
luc, cum = total("land_use_change_co2", ey), total("cumulative_co2", ey)
world = d[d.country == "World"].set_index("year")
out = {"_note": "Written by game/scripts/regions.py. Do not edit by hand.",
       "source": {"who": "Our World in Data CO2 and Greenhouse Gas Emissions dataset (CO2: Global Carbon Project; methane: Jones and colleagues; GDP: Maddison Project; population: UN and others)",
                  "url": "https://github.com/owid/co2-data", "file": "owid-co2-data.csv",
                  "sha256": hashlib.sha256(open(SRC, "rb").read()).hexdigest(), "retrieved": datetime.date.today().isoformat(), "kind": "counted",
                  "does_not_settle": "Emissions are counted where fuel is burned, not where goods are used. The latest year is a preliminary estimate. International shipping and aviation belong to no region. Income groups use this game's own thresholds.",
                  "years": {"co2": ey, "population": ey, "gdp": gy, "methane": my}},
       "thresholds": {"high_gdp_per_person": HIGH, "low_gdp_per_person": LOW, "unit": "international-$ at 2011 prices"},
       "world": {"co2_mt": float(world.co2[ey]), "population": float(world.population[ey]), "gdp": float(world.gdp[gy])},
       "no_gdp_figure_placed_in_lower": no_gdp, "regions": []}
for k in ["us", "eu", "china", "india", "high", "middle", "lower"]:
    members = [n for n in countries if reg[n] == k]
    out["regions"].append({"id": k, "name": NAMES[k], "countries": len(members),
        "largest": list(c[(c.year == ey) & c.country.isin(members)].nlargest(6, "co2").country) if len(members) > 1 else members,
        "co2_mt": round(float(co2[k]), 1), "co2_share": round(float(co2[k] / co2.sum()), 4),
        "land_co2_mt": round(float(luc.get(k, 0)), 1),
        "methane_mtco2e": round(float(ch4[k]), 1), "methane_share": round(float(ch4[k] / ch4.sum()), 4),
        "cumulative_co2_share": round(float(cum[k] / cum.sum()), 4),
        "population": round(float(pop[k])), "population_share": round(float(pop[k] / pop.sum()), 4),
        "gdp": round(float(gdp[k])), "gdp_share": round(float(gdp[k] / gdp.sum()), 4),
        "gdp_per_person": round(float(gdp[k] / total("population", gy)[k])),
        "co2_per_person_t": round(float(co2[k] / pop[k] * 1e6), 2)})
out["unassigned_co2_mt"] = round(float(world.co2[ey] - co2.sum()), 1)
json.dump(out, open(os.path.join(HERE, "..", "data", "regions.json"), "w"), indent=1)
for r in out["regions"]:
    print(f'{r["name"]:34s} n={r["countries"]:3d} co2 {r["co2_share"]:.3f} ch4 {r["methane_share"]:.3f} cum {r["cumulative_co2_share"]:.3f} pop {r["population_share"]:.3f} gdp {r["gdp_share"]:.3f} gdp/p {r["gdp_per_person"]:6d} t/p {r["co2_per_person_t"]}  {r["largest"][:5]}')
print("unassigned", out["unassigned_co2_mt"], "no gdp:", no_gdp)
