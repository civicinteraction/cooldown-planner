"""The full price of emitting a kilogram of CO2.

Adds up, from published figures, what a kilogram of fossil CO2 costs beyond
the price of the fuel: health harm from the air pollution that comes with it,
climate damage, and what taking it back out of the air would cost. Every input
is read from data/sources; nothing is typed here. Writes
data/results/carbon_price/results.json.

The parts overlap and are flagged where they do: climate damage and removal are
alternatives for the same kilogram (leave it up, or take it back), not a sum.
"""
import os, json
import fairrun as fr

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, "..", "data")
S = json.load(open(os.path.join(D, "sources", "carbon_price_sources.json")))
PUB = json.load(open(os.path.join(D, "sources", "published_figures.json")))
INA = json.load(open(os.path.join(D, "sources", "inaction_sources.json")))
PATH = json.load(open(os.path.join(D, "pathway.json")))
PW = json.load(open(os.path.join(D, "results", "pathway", "results.json")))
LITRES_PER_GALLON, KG_PER_LB, KM_PER_MILE = 3.785411784, 0.45359237, 1.609344   # unit definitions
r2 = lambda x: round(float(x), 2)
r0 = lambda x: int(round(float(x)))

# --- 1. what the buyer pays today, per tonne of CO2 the fuel releases ---------------
imf, epa = S["imf_2023"], S["epa_equivalencies"]
kg_per_gallon = epa["g_co2_per_gallon_gasoline"] / 1000
kg_per_litre = kg_per_gallon / LITRES_PER_GALLON
imf_carbon_2022 = imf["carbon_value_usd_per_tonne_2020"] + 2 * imf["carbon_value_rise_per_year"]
coal_t_per_gj = imf["coal_climate_damage_usd_per_gj"] / imf_carbon_2022       # implied by the IMF's own two figures
paid = {
    "gasoline_us_retail": {"usd_per_tonne": r0(S["eia_gasoline_price"]["usd_per_gallon_regular"] / kg_per_gallon * 1000),
                           "kind": "counted", "basis": "EIA US average retail price, taxes included, divided by EPA's CO2 per gallon"},
    "coal_supply_cost": {"usd_per_tonne": [r0(v / coal_t_per_gj) for v in imf["coal_supply_cost_usd_per_gj"]],
                         "kind": "modeled", "basis": "IMF coal supply cost per gigajoule, 2021-22, divided by the CO2 per gigajoule implied by the IMF's own climate damage figure (%.3f t/GJ)" % coal_t_per_gj},
}

# --- 2. health: fossil air pollution deaths per tonne of fossil CO2 ------------------
ap = PUB["air_pollution_fossil_deaths"]
fossil_2019 = float(fr.base_series("CO2 FFI")[2019 - fr.START])                # Gt CO2, FaIR input (CMIP7 history)
deaths_per_t = {k: ap[k] / (fossil_2019 * 1e9) for k in ("low", "value", "high")}
yll_per_death = PUB["air_pollution_all_yll_2015"]["value"] / PUB["air_pollution_all_deaths_2015"]["value"]
v = imf["value_of_a_death_avoided_usd_m"]
health = {
    "fossil_co2_2019_gt": r2(fossil_2019),
    "tonnes_per_death": {k: r0(1 / x) for k, x in deaths_per_t.items()},
    "life_minutes_lost_per_kg": {k: round(x / 1000 * yll_per_death * 525960, 1) for k, x in deaths_per_t.items()},
    "usd_per_tonne": {"low": r0(deaths_per_t["low"] * v["India"] * 1e6), "middle": r0(deaths_per_t["value"] * v["China"] * 1e6),
                      "high": r0(deaths_per_t["high"] * v["United States"] * 1e6)},
    "kind": "modeled, and the scaling is this study's own",
    "basis": "Lelieveld 2023 deaths a year from fossil fuel air pollution (2019) divided by that year's fossil CO2, times the IMF's value of a death avoided: low = lowest death count at the India value, middle = central count at the China value, high = highest count at the US value. Choosing those three is our choice.",
    "does_not_settle": "This is a world average over all fossil fuels. Coal burned without filters near people does far more harm per kilogram than gas or a modern car; the figure is not the health cost of any particular litre. Putting money on a death is contested, which is why deaths and hours are shown first.",
}
# --- 3. climate damage: published social cost of carbon ------------------------------
damage = {k: {"usd_per_tonne": S[k]["usd_per_tonne"], "who": S[k]["who"]} for k in ("scc_dice_2023", "scc_rff_2022", "scc_epa_2023", "scc_bilal_kanzig")}
dmg = {"low": S["scc_dice_2023"]["usd_per_tonne"], "middle": S["scc_epa_2023"]["usd_per_tonne"], "high": S["scc_bilal_kanzig"]["usd_per_tonne"]}

# --- 4. taking it back out ---------------------------------------------------------
cases = {k: c for k, c in PATH["removal_cases"].items() if not k.startswith("_")}
lo = min(c["usd_per_tonne"][0] for c in cases.values()); hi = max(c["usd_per_tonne"][1] for c in cases.values())
central = cases["central"]["usd_per_tonne"]
dac = PUB["dac_cost_today"]
removal = {"future_by_case_usd_per_tonne": {k: c["usd_per_tonne"] for k, c in cases.items()},
           "future": {"low": lo, "middle": r0(sum(central) / 2), "high": hi},
           "air_capture_today": {"low": dac["low"], "median_price_paid": dac["median_price_paid"], "high": dac["high"], "kind": "counted"},
           "kind": "modeled", "basis": "Removal scout's three cases in data/pathway.json; middle is the midpoint of the central case."}

# --- totals: two ways to settle the same tonne ------------------------------------
hidden_leave = {k: health["usd_per_tonne"][k] + dmg[k] for k in ("low", "middle", "high")}
hidden_remove = {k: health["usd_per_tonne"][k] + removal["future"][k] for k in ("low", "middle", "high")}
gas = paid["gasoline_us_retail"]["usd_per_tonne"]

def per_kg(d): return {k: r2(x / 1000) for k, x in d.items()}

# --- everyday amounts -------------------------------------------------------------
lb = S["eia_power"]["lb_co2_per_kwh"]
things = {
    "a litre of petrol burned": kg_per_litre,
    "a US gallon of petrol burned": kg_per_gallon,
    "a mile in an average US car": epa["t_co2e_per_mile_passenger_vehicle"] * 1000,
    "a kilowatt-hour of coal power": lb["coal"] * KG_PER_LB,
    "a kilowatt-hour of gas power": lb["natural gas"] * KG_PER_LB,
    "a kilowatt-hour of average US power": lb["US average, all sources"] * KG_PER_LB,
    "1,000 km as an airline passenger": S["icct_aviation_2023"]["g_co2e_per_passenger_km"],
    "an average US home's energy for a year": epa["t_co2_per_us_home_per_year"] * 1000,
}
everyday = {name: {"kg_co2": r2(kg),
                   "unpaid_if_left_in_the_air_usd": [r2(kg * hidden_leave[k] / 1000) for k in ("low", "middle", "high")],
                   "unpaid_if_removed_later_usd": [r2(kg * hidden_remove[k] / 1000) for k in ("low", "middle", "high")]}
            for name, kg in things.items()}
everyday["a litre of petrol burned"]["paid_at_the_pump_usd"] = r2(S["eia_gasoline_price"]["usd_per_gallon_regular"] / LITRES_PER_GALLON)
everyday["a US gallon of petrol burned"]["paid_at_the_pump_usd"] = S["eia_gasoline_price"]["usd_per_gallon_regular"]

# --- why cutting comes first: scale of removal against emissions ---------------------
now = float(fr.base_series("CO2 FFI")[2025 - fr.START])
rc = PW["removal_cases"]
scale = {"fossil_co2_2025_gt": r2(now), "engineered_removal_today_gt": PATH["removal_start_gt"],
         "cases": {k: {"ceiling_gt_a_year": rc[k]["cap_gt"], "ceiling_as_pct_of_2025_emissions": r0(rc[k]["cap_gt"] / now * 100),
                       "removal_gt_a_year_2050": rc[k]["removal_rate_gt"]["2050"], "peak_warming": rc[k]["peak"], "peak_year": rc[k]["peak_year"],
                       "year_back_at_1C": rc[k]["reach_1.0"]["median_path_year"]} for k, c in cases.items()},
         "bill_to_remove_one_year_of_2025_emissions_usd_tn": [r2(now * lo / 1e3), r2(now * hi / 1e3)],
         "kind": "modeled", "model": "FaIR 2.2.5, Mobilization settings with each removal ceiling"}

res = {"_note": "Generated by scripts/carbon_price.py from data/sources. US dollars; the published figures use different dollar years (2019 to 2026) and are not adjusted to a common year, which matters less than the ranges shown. Per tonne unless marked per kg.",
       "paid_today": paid, "health": health,
       "climate_damage": {"published": damage, "range": dmg, "kind": "modeled",
                          "does_not_settle": "Estimates differ almost twentyfold. The EPA and RFF figures count deaths from heat, farming, building energy and sea level rise, and leave out ocean acidification, species loss and most tipping points. The high figure is one recent study whose authors give it as a floor."},
       "removal": removal,
       "unpaid_per_tonne": {"left_in_the_air": hidden_leave, "removed_later": hidden_remove},
       "per_kg": {"paid_for_petrol": r2(gas / 1000), "health": per_kg(health["usd_per_tonne"]), "climate_damage": per_kg(dmg),
                  "removal_later": per_kg(removal["future"]), "air_capture_today": per_kg({k: dac[k] for k in ("low", "median_price_paid", "high")}),
                  "unpaid_left_in_the_air": per_kg(hidden_leave), "unpaid_removed_later": per_kg(hidden_remove),
                  "full_price_petrol_left_in_the_air": per_kg({k: gas + x for k, x in hidden_leave.items()}),
                  "full_price_petrol_removed_later": per_kg({k: gas + x for k, x in hidden_remove.items()})},
       "everyday": everyday, "removal_against_emissions": scale}
out = os.path.join(D, "results", "carbon_price"); os.makedirs(out, exist_ok=True)
json.dump(res, open(os.path.join(out, "results.json"), "w"), indent=1, ensure_ascii=False)
print(json.dumps(res, indent=1, ensure_ascii=False))
