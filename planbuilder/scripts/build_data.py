#!/usr/bin/env python3
"""Compute every number the plan builder engine uses from the saved sources.

Reads   planbuilder/sources/figures.json          (published figures, with quotes)
        planbuilder/sources/owid_energy_extract.csv (counted electricity data)
        planbuilder/cards_text.json               (the words on each lever card)
Writes  planbuilder/data/data.json                (what the engine reads)
        planbuilder/web/data.js                   (the same, for the page)

No number is typed here except unit conversions. Every value carries the ids of
the figures it came from and a sentence on how it was computed.

Each value has three cases: "hard" (the end of the range that makes a plan
harder), "mid", and "easy". Where only one figure was found, all three are equal
and the note says so.
"""
import csv
import json
import statistics
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIG = json.loads((ROOT / "sources" / "figures.json").read_text())
F = FIG["figures"]
TEXT = json.loads((ROOT / "cards_text.json").read_text())

BASE_YEAR = 2025
FIRST_YEAR = 2026
LAST_YEAR = 2050

# Unit conversions (definitions, not data)
KM_PER_MILE = 1.609344
KM2_PER_ACRE = 0.00404686
KG_PER_LB = 0.45359237
HOURS = 8760
CRORE = 1e7
LAKH_CRORE = 1e12

used = set()


def f(fid):
    used.add(fid)
    return F[fid]["value"]


def basis_of(ids):
    """The weakest basis among the figures used: assumed < modeled/announced < counted."""
    order = {"assumed": 0, "announced": 1, "modeled": 1, "counted": 2}
    names = [F[i]["basis"] if i in F else FIG["files"][i]["basis"] for i in ids]
    worst = min(names, key=lambda n: order[n])
    return "modeled" if worst == "announced" else worst


def V(hard, mid, easy, ids, how, basis=None, unit=""):
    for i in ids:
        if i in F:
            used.add(i)
    b = basis or basis_of(ids)
    # anything we derive from several figures is at best "modeled" by us unless it is a direct read
    return {
        "hard": round(hard, 6), "mid": round(mid, 6), "easy": round(easy, 6),
        "unit": unit, "basis": b, "from": ids, "how": how,
        "single": hard == mid == easy,
    }


# ---------------------------------------------------------------- counted electricity data
rows = list(csv.DictReader((ROOT / "sources" / "owid_energy_extract.csv").open()))
NAMES = {"us": "United States", "in": "India"}


def series(region, col):
    return {int(r["year"]): float(r[col]) for r in rows if r["country"] == NAMES[region] and r[col] != ""}


def num(region, col, year=BASE_YEAR):
    return series(region, col).get(year, 0.0)


OW = "owid_energy_extract"


def demand_growth(region):
    s = series(region, "electricity_demand")
    g = sorted((s[BASE_YEAR] / s[BASE_YEAR - n]) ** (1 / n) - 1 for n in (3, 5, 10))
    return V(g[2], g[1], g[0], [OW],
             f"Average yearly growth in electricity demand over the 3, 5 and 10 years to {BASE_YEAR}; "
             "the highest is the hard case, the middle one the middle case, the lowest the easy case. "
             "Assumes the past rate continues, with no added demand from electric vehicles, heat pumps or data centers.",
             basis="assumed", unit="share per year")


def growth_record(region, col):
    """Five-year growth rates of the three-year-average yearly increase in generation.
    Returns the lowest, median and highest of the five most recent values, floored at zero."""
    s = series(region, col)
    ys = sorted(s)
    d = {y: s[y] - s[y - 1] for y in ys[1:]}
    m = {y: (d[y] + d[y - 1] + d[y - 2]) / 3 for y in ys[3:]}
    g = {y: (m[y] / m[y - 5]) ** (1 / 5) - 1 for y in m if y - 5 in m and m[y - 5] > 0 and m[y] > 0}
    last5 = [max(0.0, g[y]) for y in sorted(g)[-5:]]
    best3 = max(m.values())
    return min(last5), statistics.median(last5), max(last5), best3


RAMP_HOW = ("How fast yearly additions have grown: the five-year growth rate of the three-year-average yearly "
            "increase in {what} generation, for each of the five most recent years in the record. "
            "Hard case is the lowest of the five, middle the median, easy the highest. Negative values count as zero.")

# ---------------------------------------------------------------- shared derived values
inr_per_usd = f("in_coal_cost_inr_per_kwh") * 1000 / f("in_coal_cost_usd_per_mwh")
FX_IDS = ["in_coal_cost_inr_per_kwh", "in_coal_cost_usd_per_mwh"]
FX_HOW = f"Converted at {inr_per_usd:.1f} rupees per dollar, the rate implied by Ember's paired figures."
usd_per_eur = f("eur_usd_assumed")

dc_per_ac = f("us_utility_solar_cost_2025_usd_per_wac_mean") / f("us_utility_solar_cost_2025_usd_per_wdc_mean")
us_large_solar_2025 = f("us_utility_solar_added_2025_gwac")
us_rooftop_2025 = f("us_solar_added_2025_gwdc_total") - us_large_solar_2025 * dc_per_ac
us_wind_2025 = f("us_wind_added_2025_mw") / 1000
us_batt_2025_gwh = f("us_storage_added_2025_mwh") / 1000
us_batt_hours = f("us_storage_added_2025_mwh") / f("us_storage_added_2025_mw")

in_large_solar_2025 = f("in_utility_solar_added_2025_gw")
in_rooftop_2025 = f("in_rooftop_solar_added_2025_gw")
in_wind_2025 = f("in_wind_added_2025_gw")

# capacity factors
in_solar_cf = num("in", "solar_electricity") / ((f("in_solar_capacity_2025_gw") * 2 - f("in_solar_added_2025_gw_total")) / 2) / HOURS * 1000
in_wind_end25 = f("in_wind_capacity_2025_gw")
in_wind_end24 = in_wind_end25 - in_wind_2025
in_wind_cf_25 = num("in", "wind_electricity") / ((in_wind_end25 + in_wind_end24) / 2) / HOURS * 1000

us_twh_per_gw_mix = ((us_large_solar_2025 * f("us_utility_solar_cf_new") + us_wind_2025 * f("us_wind_cf_new"))
                     / (us_large_solar_2025 + us_wind_2025)) * HOURS / 1000

# US long-distance line need per GW, two ways
jtiq_km_per_gw = f("us_jtiq_miles") * KM_PER_MILE / f("us_jtiq_gw_enabled")
us20_wind = num("us", "wind_electricity", 2020)
us20_solar = num("us", "solar_electricity", 2020)
ntp_added_twh = us20_wind * (f("us_ntp_wind_multiple_2050") - 1) + us20_solar * (f("us_ntp_solar_multiple_2050") - 1)


def ntp_km_per_gw(multiple):
    added_gw_miles = f("us_ntp_2020_tw_miles") * (multiple - 1) * 1000
    gw_miles_per_gw = added_gw_miles / ntp_added_twh * us_twh_per_gw_mix
    return gw_miles_per_gw / f("us_line_rating_gw_assumed") * KM_PER_MILE


us_line_cost_easy = f("us_jtiq_usd_bn") * 1000 / (f("us_jtiq_miles") * KM_PER_MILE)
us_line_cost_hard = f("us_miso_lrtp21_usd_bn") * 1000 / (f("us_miso_lrtp21_miles") * KM_PER_MILE)
in_line_cost = f("in_tx_plan_cost_lakh_crore") * LAKH_CRORE / inr_per_usd / 1e6 / f("in_tx_plan_ckm")
in_km_per_gw = f("in_tx_plan_ckm") / (f("in_tx_plan_re_gw_2030") - f("in_tx_plan_nonfossil_gw_2022"))
in_line_pace = f("in_tx_added_ckm_per_year") * f("in_ists_share_network")

jobs_batt_per_gwh = f("jobs_battery_per_mw") / us_batt_hours  # thousand job-years per GWh == job-years per MWh
JOBS_NOTE = " Australian survey factors used as a stand-in for both countries."

us_gr_solar = growth_record("us", "solar_electricity")
us_gr_wind = growth_record("us", "wind_electricity")
in_gr_solar = growth_record("in", "solar_electricity")
in_gr_wind = growth_record("in", "wind_electricity")

us_wind_record = us_gr_wind[3] / (f("us_wind_cf_new") * HOURS / 1000)
in_wind_record = max(in_wind_2025, in_gr_wind[3] / (in_wind_cf_25 * HOURS / 1000))

us_lead_large = f("us_queue_years_to_operation")
us_conn_stage = f("us_queue_years_to_agreement")
us_conn_saving_easy = f("us_miso_phase1_years_before_reform") - f("us_miso_phase1_days_after_reform") / 365
us_permit_saving_easy = f("us_line_eis_years_avg") - f("us_line_eis_years_min")
in_build_easy, in_build_hard = f("in_re_build_months_low") / 12, f("in_re_build_months_high") / 12
in_line_easy = (f("in_re_build_months_low") + f("in_tx_lag_months_low")) / 12
in_line_hard = (f("in_re_build_months_high") + f("in_tx_lag_months_high")) / 12
train_easy = f("training_lead_short_assumed")
train_hard = f("us_electrician_apprenticeship_years_high")
train_mid = (train_easy + f("us_electrician_apprenticeship_years_low")) / 2
coal_buy_easy = f("germany_coal_auction_eur_per_mw_first") * usd_per_eur / 1000
coal_buy_hard = f("germany_coal_auction_eur_per_mw_cap") * usd_per_eur / 1000
RULE_LEAD = V(f("rule_lead_years_assumed"), f("rule_lead_years_assumed"), f("rule_lead_years_assumed"),
              ["rule_lead_years_assumed"], "Years from the decision to the first year it applies to newly started projects.", unit="years")
ZERO = lambda how: V(0, 0, 0, [], how, basis="assumed")


def ramp(gr, what, ids=None):
    return V(gr[0], gr[1], gr[2], ids or [OW], RAMP_HOW.format(what=what), basis="modeled", unit="share per year")


def one(val, ids, how, unit="", basis=None):
    return V(val, val, val, ids, how + " One figure found, so the three cases are equal.", unit=unit, basis=basis)


cards = {}


def card(cid, regions):
    t = TEXT[cid]
    cards[cid] = {"id": cid, **t, "regions": regions}


# ---------------------------------------------------------------- lever cards
card("large_solar", {
    "us": {
        "capex_musd": V(f("us_utility_solar_cost_2025_usd_per_wac_median") * 1000, f("us_utility_solar_cost_2025_usd_per_wac_median") * 1000,
                        f("us_utility_solar_cost_2025_usd_per_wac_mean") * 1000,
                        ["us_utility_solar_cost_2025_usd_per_wac_median", "us_utility_solar_cost_2025_usd_per_wac_mean"],
                        "Installed cost of plants finished in 2025: the median for the hard and middle cases, the capacity-weighted mean for the easy case. Held flat to 2050, with no further cost decline.", unit="million USD per GW (AC)"),
        "jobs_k": one(f("jobs_utility_solar_per_mw"), ["jobs_utility_solar_per_mw"], "Construction and installation job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": V(f("us_solar_acres_per_mwdc_tracking") * dc_per_ac * KM2_PER_ACRE * 1000, f("us_solar_acres_per_mwdc_tracking") * dc_per_ac * KM2_PER_ACRE * 1000,
                      f("us_solar_acres_per_mwdc_fixed") * dc_per_ac * KM2_PER_ACRE * 1000,
                      ["us_solar_acres_per_mwdc_tracking", "us_solar_acres_per_mwdc_fixed", "us_utility_solar_cost_2025_usd_per_wac_mean", "us_utility_solar_cost_2025_usd_per_wdc_mean"],
                      f"Median acres per megawatt (DC) for tracking plants (hard and middle) and fixed-tilt plants (easy), times {dc_per_ac:.2f} DC watts per AC watt (the ratio of the two 2025 mean costs).", unit="km² per GW (AC)"),
        "cf": V(f("us_utility_solar_cf_fleet"), f("us_utility_solar_cf_new"), f("us_utility_solar_cf_new"), ["us_utility_solar_cf_fleet", "us_utility_solar_cf_new"],
                "Share of the year a plant runs at full output: the whole fleet's average (hard) and the first-year average of plants finished in 2024 (middle and easy).", unit="share"),
        "lead_years": one(us_lead_large, ["us_queue_years_to_operation"], "Years from asking for a grid connection to operating. The source says more than 5.", unit="years"),
        "connection_stage_years": one(us_conn_stage, ["us_queue_years_to_agreement"], "The part of the lead time spent reaching a connection agreement. The source says well over 3.", unit="years"),
        "ramp_growth": ramp(us_gr_solar, "US solar"),
        "record_per_year": one(us_large_solar_2025, ["us_utility_solar_added_2025_gwac"], "The 2025 additions, taken as the record so far.", unit="GW per year"),
        "base_per_year": us_large_solar_2025, "under_way_through": BASE_YEAR + round(us_lead_large),
        "uses_grid_room": True,
    },
    "in": {
        "capex_musd": one(f("in_solar_cost_crore_per_mw") * CRORE / inr_per_usd / 1000, ["in_solar_cost_crore_per_mw"] + FX_IDS, "Benchmark project cost per megawatt. " + FX_HOW + " Held flat to 2050.", unit="million USD per GW"),
        "jobs_k": one(f("jobs_utility_solar_per_mw"), ["jobs_utility_solar_per_mw"], "Construction and installation job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": one(f("in_solar_acres_per_mw") * KM2_PER_ACRE * 1000, ["in_solar_acres_per_mw"], "Benchmark acres per megawatt.", unit="km² per GW"),
        "cf": V(f("global_solar_cf_2024"), in_solar_cf, in_solar_cf, ["global_solar_cf_2024", "in_solar_capacity_2025_gw", "in_solar_added_2025_gw_total", OW],
                "Middle and easy: India's 2025 solar generation divided by the average of its capacity at the start and end of 2025 (rooftop included). Hard: the world average for new plants.", basis="modeled", unit="share"),
        "lead_years": V(in_build_hard, (in_build_easy + in_build_hard) / 2, in_build_easy, ["in_re_build_months_low", "in_re_build_months_high"],
                        "Months from award to operation, as a range; the middle case is the midpoint. Waiting for a power sale agreement is not included.", unit="years"),
        "connection_stage_years": ZERO("No separate connection stage is modeled for India; delays there come through the grid room limit."),
        "ramp_growth": ramp(in_gr_solar, "Indian solar"),
        "record_per_year": one(in_large_solar_2025, ["in_utility_solar_added_2025_gw"], "The 2025 additions, taken as the record so far.", unit="GW per year"),
        "base_per_year": in_large_solar_2025, "under_way_through": BASE_YEAR + 2,
        "uses_grid_room": True,
    },
})

card("rooftop_solar", {
    "us": {
        "capex_musd": V(f("us_rooftop_cost_high_usd_per_w") * 1000, (f("us_rooftop_cost_high_usd_per_w") + f("us_rooftop_cost_low_usd_per_w")) / 2 * 1000, f("us_rooftop_cost_low_usd_per_w") * 1000,
                        ["us_rooftop_cost_high_usd_per_w", "us_rooftop_cost_low_usd_per_w"],
                        "The highest and lowest median price among the 100 largest home installers in 2025; the middle case is the midpoint, which is not the market median.", unit="million USD per GW (DC)"),
        "jobs_k": one(f("jobs_rooftop_solar_per_mw"), ["jobs_rooftop_solar_per_mw"], "Installation job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": ZERO("Rooftops and parking lots use no new land."),
        "cf": one(f("global_solar_cf_2024"), ["global_solar_cf_2024"], "World average for new solar plants, used as a stand-in for rooftops.", unit="share", basis="assumed"),
        "lead_years": one(f("rooftop_lead_years_assumed"), ["rooftop_lead_years_assumed"], "Small systems are installed within a year.", unit="years"),
        "connection_stage_years": ZERO("None modeled."),
        "ramp_growth": ramp(us_gr_solar, "US solar"),
        "record_per_year": one(us_rooftop_2025, ["us_solar_added_2025_gwdc_total", "us_utility_solar_added_2025_gwac", "us_utility_solar_cost_2025_usd_per_wac_mean", "us_utility_solar_cost_2025_usd_per_wdc_mean"],
                               f"All US solar added in 2025 (DC) minus large plants converted from AC to DC at {dc_per_ac:.2f}. A remainder, so it carries the error of both counts.", unit="GW per year", basis="modeled"),
        "base_per_year": us_rooftop_2025, "under_way_through": BASE_YEAR + 1,
        "uses_grid_room": False,
    },
    "in": {
        "capex_musd": V(f("in_rooftop_cost_inr_3kw") / 3 / inr_per_usd, f("in_rooftop_cost_inr_3kw") / 3 / inr_per_usd, f("in_rooftop_benchmark_inr_3kw") / 3 / inr_per_usd,
                        ["in_rooftop_cost_inr_3kw", "in_rooftop_benchmark_inr_3kw"] + FX_IDS,
                        "Cost of a 3 kilowatt home system divided by 3: the reported overall cost (hard and middle) and the government benchmark (easy). " + FX_HOW, unit="million USD per GW"),
        "jobs_k": one(f("jobs_rooftop_solar_per_mw"), ["jobs_rooftop_solar_per_mw"], "Installation job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": ZERO("Rooftops and parking lots use no new land."),
        "cf": one(f("global_solar_cf_2024"), ["global_solar_cf_2024"], "World average for new solar plants, used as a stand-in for rooftops.", unit="share", basis="assumed"),
        "lead_years": one(f("rooftop_lead_years_assumed"), ["rooftop_lead_years_assumed"], "Small systems are installed within a year.", unit="years"),
        "connection_stage_years": ZERO("None modeled."),
        "ramp_growth": ramp(in_gr_solar, "Indian solar"),
        "record_per_year": one(in_rooftop_2025, ["in_rooftop_solar_added_2025_gw"], "The 2025 additions, taken as the record so far.", unit="GW per year"),
        "base_per_year": in_rooftop_2025, "under_way_through": BASE_YEAR + 1,
        "uses_grid_room": False,
    },
})

card("onshore_wind", {
    "us": {
        "capex_musd": V(f("us_wind_cost_usd_per_kw"), f("us_wind_cost_usd_per_kw"), f("us_wind_cost_low_usd_per_kw"), ["us_wind_cost_usd_per_kw", "us_wind_cost_low_usd_per_kw"],
                        "Capacity-weighted average project cost since 2018 (hard and middle) and the lowest-cost region (easy). Held flat to 2050.", unit="million USD per GW"),
        "jobs_k": one(f("jobs_wind_per_mw"), ["jobs_wind_per_mw"], "Construction job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": V(f("us_wind_ha_per_mw_direct_total") * 10, f("us_wind_ha_per_mw_permanent") * 10, f("us_wind_ha_per_mw_permanent") * 10, ["us_wind_ha_per_mw_direct_total", "us_wind_ha_per_mw_permanent"],
                      "Land taken by roads, pads and substations: permanent only (middle and easy) or permanent plus temporary (hard). The far larger area a wind farm is spread across is on the card but not in the meter.", unit="km² per GW"),
        "cf": V(f("us_wind_cf_fleet"), f("us_wind_cf_new"), f("us_wind_cf_new"), ["us_wind_cf_fleet", "us_wind_cf_new"], "The fleet average in 2023 (hard) and plants built in 2022 (middle and easy).", unit="share"),
        "lead_years": one(us_lead_large, ["us_queue_years_to_operation"], "Years from asking for a grid connection to operating. The source says more than 5.", unit="years"),
        "connection_stage_years": one(us_conn_stage, ["us_queue_years_to_agreement"], "The part of the lead time spent reaching a connection agreement.", unit="years"),
        "ramp_growth": ramp(us_gr_wind, "US wind"),
        "record_per_year": one(us_wind_record, [OW, "us_wind_cf_new"], "The best three-year average yearly increase in US wind generation, converted to gigawatts at the capacity factor of new plants.", unit="GW per year", basis="modeled"),
        "base_per_year": us_wind_2025, "under_way_through": BASE_YEAR + round(us_lead_large),
        "uses_grid_room": True,
    },
    "in": {
        "capex_musd": one(f("in_wind_cost_crore_per_mw") * CRORE / inr_per_usd / 1000, ["in_wind_cost_crore_per_mw"] + FX_IDS, "Benchmark project cost per megawatt. " + FX_HOW + " Held flat to 2050.", unit="million USD per GW"),
        "jobs_k": one(f("jobs_wind_per_mw"), ["jobs_wind_per_mw"], "Construction job-years per megawatt." + JOBS_NOTE, unit="thousand job-years per GW"),
        "land_km2": one(f("in_wind_acres_per_mw") * KM2_PER_ACRE * 1000, ["in_wind_acres_per_mw"], "Benchmark acres per megawatt (footprint only).", unit="km² per GW"),
        "cf": one(in_wind_cf_25, ["in_wind_capacity_2025_gw", "in_wind_added_2025_gw", OW], "India's 2025 wind generation divided by the average of its capacity at the start and end of 2025. One year of weather.", basis="modeled", unit="share"),
        "lead_years": V(in_build_hard, (in_build_easy + in_build_hard) / 2, in_build_easy, ["in_re_build_months_low", "in_re_build_months_high"], "Months from award to operation, as a range; the middle case is the midpoint.", unit="years"),
        "connection_stage_years": ZERO("No separate connection stage is modeled for India."),
        "ramp_growth": ramp(in_gr_wind, "Indian wind"),
        "record_per_year": one(in_wind_record, [OW, "in_wind_added_2025_gw", "in_wind_capacity_2025_gw"], "The larger of the 2025 additions and the best three-year average yearly increase in wind generation converted to gigawatts.", unit="GW per year", basis="modeled"),
        "base_per_year": in_wind_2025, "under_way_through": BASE_YEAR + 2,
        "uses_grid_room": True,
    },
})

card("batteries", {
    "us": {
        "capex_musd": one(f("global_battery_cost_usd_per_kwh_2024"), ["global_battery_cost_usd_per_kwh_2024"], "World average installed cost in 2024. US costs are usually higher. Held flat to 2050.", unit="million USD per GWh"),
        "jobs_k": one(jobs_batt_per_gwh, ["jobs_battery_per_mw", "us_storage_added_2025_mwh", "us_storage_added_2025_mw"], f"Job-years per megawatt divided by {us_batt_hours:.1f} hours of storage per megawatt (the 2025 US average)." + JOBS_NOTE, unit="thousand job-years per GWh", basis="modeled"),
        "land_km2": ZERO("Not counted; battery sites are small."),
        "lead_years": one(us_lead_large, ["us_queue_years_to_operation"], "Same connection queue as large solar and wind. Many batteries connect faster; no separate figure was read.", unit="years"),
        "connection_stage_years": one(us_conn_stage, ["us_queue_years_to_agreement"], "The part of the lead time spent reaching a connection agreement.", unit="years"),
        "ramp_growth": ramp(us_gr_solar, "US solar", [OW]),
        "record_per_year": one(us_batt_2025_gwh, ["us_storage_added_2025_mwh"], "The 2025 additions, taken as the record so far.", unit="GWh per year"),
        "base_per_year": us_batt_2025_gwh, "under_way_through": BASE_YEAR + round(us_lead_large),
        "uses_grid_room": False,
    },
    "in": {
        "capex_musd": one(f("in_bess_cost_crore_per_mwh") * CRORE / inr_per_usd / 1000, ["in_bess_cost_crore_per_mwh"] + FX_IDS, "Benchmark project cost per megawatt-hour. " + FX_HOW, unit="million USD per GWh"),
        "jobs_k": one(jobs_batt_per_gwh, ["jobs_battery_per_mw", "us_storage_added_2025_mwh", "us_storage_added_2025_mw"], "Same factor as the United States." + JOBS_NOTE, unit="thousand job-years per GWh", basis="modeled"),
        "land_km2": ZERO("Not counted; battery sites are small."),
        "lead_years": V(in_build_hard, (in_build_easy + in_build_hard) / 2, in_build_easy, ["in_re_build_months_low", "in_re_build_months_high"], "Taken to be the same as other renewable projects in India; no battery-specific figure was read.", unit="years", basis="assumed"),
        "connection_stage_years": ZERO("None modeled."),
        "ramp_growth": ramp(in_gr_solar, "Indian solar", [OW]),
        "record_per_year": one(f("in_battery_start_gwh_assumed"), ["in_battery_start_gwh_assumed"], "India's yearly battery additions were not found, so the starting pace is a placeholder.", unit="GWh per year"),
        "base_per_year": 0, "under_way_through": BASE_YEAR,
        "uses_grid_room": False,
    },
})

card("lines", {
    "us": {
        "capex_musd": V(us_line_cost_hard, (us_line_cost_hard + us_line_cost_easy) / 2, us_line_cost_easy, ["us_miso_lrtp21_usd_bn", "us_miso_lrtp21_miles", "us_jtiq_usd_bn", "us_jtiq_miles"],
                        "Approved budget divided by length for two Midwestern portfolios: a 765 kilovolt backbone (hard) and five lines at a regional seam (easy). The middle case is the midpoint.", unit="million USD per km"),
        "jobs_k": ZERO("Line workers are not counted in this prototype; no job factor was found."),
        "land_km2": ZERO("Rights-of-way are not counted in this prototype; no figure was read. This understates land use."),
        "room_gw_per_km": V(1 / ntp_km_per_gw(f("us_ntp_multiple_high")), 1 / ntp_km_per_gw(f("us_ntp_multiple_low")), 1 / jtiq_km_per_gw,
                            ["us_ntp_2020_tw_miles", "us_ntp_multiple_high", "us_ntp_multiple_low", "us_ntp_wind_multiple_2050", "us_ntp_solar_multiple_2050", "us_line_rating_gw_assumed", "us_jtiq_miles", "us_jtiq_gw_enabled", "us_utility_solar_cf_new", "us_wind_cf_new", OW],
                            f"Gigawatts of new large wind and solar that one kilometer of line makes room for. Easy: one planning study's five lines and the generation its planners say they enable ({jtiq_km_per_gw:.0f} km per GW). "
                            f"Middle and hard: the national study's added transmission (2.4 and 3.5 times the 2020 system) divided by its added wind and solar energy, converted to line length with an assumed 3 GW per line "
                            f"({ntp_km_per_gw(f('us_ntp_multiple_low')):.0f} and {ntp_km_per_gw(f('us_ntp_multiple_high')):.0f} km per GW).", basis="assumed", unit="GW per km"),
        "lead_years": V(f("us_line_eis_years_avg") + f("us_line_other_stages_years_assumed"), f("us_line_eis_years_avg") + f("us_line_other_stages_years_assumed"), f("us_line_eis_years_median") + f("us_line_other_stages_years_assumed"),
                        ["us_line_eis_years_avg", "us_line_eis_years_median", "us_line_other_stages_years_assumed"],
                        "Federal environmental review for long lines (average for hard and middle, median for easy) plus an assumed 5 years for planning, state approval, land rights and construction.", unit="years"),
        "permitting_stage_years": V(f("us_line_eis_years_avg"), f("us_line_eis_years_avg"), f("us_line_eis_years_median"), ["us_line_eis_years_avg", "us_line_eis_years_median"], "The federal review part of the lead time.", unit="years"),
        "connection_stage_years": ZERO("Not applicable."),
        "ramp_growth": ramp(us_gr_solar, "US solar", [OW]),
        "record_per_year": one(f("us_hv_miles_record_2013") * KM_PER_MILE, ["us_hv_miles_record_2013"], "The most high-voltage line finished in one year (2013).", unit="km per year"),
        "base_per_year": 0, "under_way_through": BASE_YEAR, "recent_pace": f("us_hv_miles_5yr_avg") * KM_PER_MILE,
        "uses_grid_room": False,
    },
    "in": {
        "capex_musd": one(in_line_cost, ["in_tx_plan_cost_lakh_crore", "in_tx_plan_ckm"] + FX_IDS, "The 2022 plan's cost divided by its circuit kilometers; includes substations. " + FX_HOW, unit="million USD per circuit km"),
        "jobs_k": ZERO("Line workers are not counted in this prototype; no job factor was found."),
        "land_km2": ZERO("Rights-of-way are not counted in this prototype; no figure was read. This understates land use."),
        "room_gw_per_km": one(1 / in_km_per_gw, ["in_tx_plan_ckm", "in_tx_plan_re_gw_2030", "in_tx_plan_nonfossil_gw_2022"],
                              f"The 2022 plan's circuit kilometers divided by the renewable capacity it was sized to add ({in_km_per_gw:.0f} circuit km per GW), inverted.", unit="GW per circuit km"),
        "lead_years": V(in_line_hard, (in_line_hard + in_line_easy) / 2, in_line_easy, ["in_re_build_months_low", "in_re_build_months_high", "in_tx_lag_months_low", "in_tx_lag_months_high"],
                        "Renewable build time plus the reported lag of transmission behind it; the middle case is the midpoint.", unit="years"),
        "permitting_stage_years": one(f("in_permitting_delay_years_assumed"), ["in_permitting_delay_years_assumed", "in_tx_delayed_share"], "The part of the lead time taken to be delay from land rights and clearances.", unit="years"),
        "connection_stage_years": ZERO("Not applicable."),
        "ramp_growth": ramp(in_gr_solar, "Indian solar", [OW]),
        "record_per_year": one(in_line_pace, ["in_tx_added_ckm_per_year", "in_ists_share_network"], "Recent yearly additions of all high-voltage line times the interstate share of the existing network. Assumes new lines split the same way.", unit="circuit km per year", basis="modeled"),
        "base_per_year": 0, "under_way_through": BASE_YEAR, "recent_pace": in_line_pace,
        "uses_grid_room": False,
    },
})

card("training", {
    "us": {
        "capex_musd": one(f("us_training_cost_usd_assumed") / 1000, ["us_training_cost_usd_assumed"], "Cost per person trained. A placeholder: no source was found.", unit="million USD per thousand people"),
        "lead_years": V(train_hard, train_mid, train_easy, ["us_electrician_apprenticeship_years_high", "us_electrician_apprenticeship_years_low", "training_lead_short_assumed"],
                        "Hard: a 5-year electrician apprenticeship. Easy: an assumed 1 year for installers and laborers. Middle: the midpoint of 1 and 4 years.", unit="years", basis="assumed"),
    },
    "in": {
        "capex_musd": one(f("in_training_cost_usd_assumed") / 1000, ["in_training_cost_usd_assumed"], "Cost per person trained. A placeholder: no source was found.", unit="million USD per thousand people"),
        "lead_years": V(train_hard, train_mid, train_easy, ["us_electrician_apprenticeship_years_high", "us_electrician_apprenticeship_years_low", "training_lead_short_assumed"],
                        "US training times used as a stand-in.", unit="years", basis="assumed"),
    },
})

card("connection_reform", {
    "us": {
        "lead_years": RULE_LEAD,
        "saves_years": V(0, us_conn_saving_easy / 2, us_conn_saving_easy, ["us_miso_phase1_years_before_reform", "us_miso_phase1_days_after_reform"],
                         "Years taken off the connection stage of large solar, wind and battery projects started after the rule applies. Easy: one region's first study phase fell from over two years to about 90 days. "
                         "Hard: no change, since the same report finds no strong evidence yet that connections have sped up. Middle: half the easy case.", basis="assumed", unit="years"),
    },
})

card("permitting_reform", {
    "us": {
        "lead_years": RULE_LEAD,
        "saves_years": V(0, us_permit_saving_easy / 2, us_permit_saving_easy, ["us_line_eis_years_avg", "us_line_eis_years_min"],
                         "Years taken off the federal review of long lines started after the rule applies. Easy: every review takes as long as the fastest on record (1 year against an average of 4.3). Hard: no change. Middle: half the easy case.", basis="assumed", unit="years"),
    },
    "in": {
        "lead_years": RULE_LEAD,
        "saves_years": V(0, f("in_permitting_delay_years_assumed") / 2, f("in_permitting_delay_years_assumed"), ["in_permitting_delay_years_assumed", "in_tx_delayed_share"],
                         "Years taken off the lead time of lines started after the rule applies. Easy: removes an assumed year of delay. Hard: no change. Middle: half.", basis="assumed", unit="years"),
    },
})

COAL_COST = V(coal_buy_hard, (coal_buy_hard + coal_buy_easy) / 2, coal_buy_easy, ["germany_coal_auction_eur_per_mw_cap", "germany_coal_auction_eur_per_mw_first", "eur_usd_assumed"],
              "Payment per gigawatt closed: the ceiling (hard) and the first-round result (easy) of Germany's hard-coal closure auctions, converted at an assumed 1.10 dollars per euro. The middle case is the midpoint. A stand-in for both countries.", unit="million USD per GW", basis="assumed")
COAL_LEAD = one(f("coal_retire_lead_years_assumed"), ["coal_retire_lead_years_assumed"], "Notice before closure.", unit="years")
card("coal_retirement", {"us": {"capex_musd": COAL_COST, "lead_years": COAL_LEAD}, "in": {"capex_musd": COAL_COST, "lead_years": COAL_LEAD}})

# ---------------------------------------------------------------- regions
ef_ratio = f("us_co2_lb_per_kwh_gas") / f("us_co2_lb_per_kwh_coal")


def region(rid):
    g = lambda c: num(rid, c)
    solar, wind = g("solar_electricity"), g("wind_electricity")
    firm = g("hydro_electricity") + g("nuclear_electricity") + g("biofuel_electricity") + g("other_renewable_exc_biofuel_electricity")
    coal = g("coal_electricity")
    gas = g("gas_electricity") + g("oil_electricity")
    # demand is taken as what the listed sources generated, so the base year balances exactly
    demand = solar + wind + firm + coal + gas
    c = cards
    if rid == "us":
        coal_gw = f("us_total_capacity_2025_mw") * f("us_coal_share_capacity_2025") / 1000
        gas_gw = f("us_total_capacity_2025_mw") * f("us_gas_share_capacity_2025") / 1000
        cap_ids = ["us_total_capacity_2025_mw", "us_coal_share_capacity_2025", "us_gas_share_capacity_2025"]
        ef_coal = one(f("us_co2_lb_per_kwh_coal") * KG_PER_LB, ["us_co2_lb_per_kwh_coal"], "Pounds of CO2 per kilowatt-hour converted to million metric tons per terawatt-hour. Smokestack only.", unit="million tons CO2 per TWh")
        ef_gas = one(f("us_co2_lb_per_kwh_gas") * KG_PER_LB, ["us_co2_lb_per_kwh_gas"], "Pounds of CO2 per kilowatt-hour converted to million metric tons per terawatt-hour. Smokestack only; methane leaks are not included.", unit="million tons CO2 per TWh")
        fuel_coal = one(f("us_coal_cost_usd_per_mmbtu_2025") * f("us_heat_rate_coal_mmbtu_per_mwh"), ["us_coal_cost_usd_per_mmbtu_2025", "us_heat_rate_coal_mmbtu_per_mwh"], "2025 delivered fuel price times a recalled heat rate. Held flat to 2050.", unit="USD per MWh")
        fuel_gas = one(f("us_gas_cost_usd_per_mmbtu_2025") * f("us_heat_rate_gas_mmbtu_per_mwh"), ["us_gas_cost_usd_per_mmbtu_2025", "us_heat_rate_gas_mmbtu_per_mwh"], "2025 delivered fuel price times a recalled heat rate. Held flat to 2050.", unit="USD per MWh")
        storage = f("us_storage_capacity_2025_mwh") / 1000
        storage_note = {"from": ["us_storage_capacity_2025_mwh"], "how": "Utility-scale batteries operating at the end of 2025. Pumped hydro is not counted.", "basis": "counted"}
        large25 = us_large_solar_2025 + us_wind_2025
    else:
        coal_gw = f("in_coal_capacity_2025_gw") + f("in_lignite_capacity_2025_gw")
        gas_gw = f("in_gas_capacity_2025_gw")
        cap_ids = ["in_coal_capacity_2025_gw", "in_lignite_capacity_2025_gw", "in_gas_capacity_2025_gw"]
        total_mt = g("carbon_intensity_elec") * g("electricity_generation") / 1000
        efc = total_mt / (coal + ef_ratio * gas)
        how = ("India's 2025 power-sector emissions (carbon intensity times generation, Ember via Our World in Data) split between coal and gas "
               "using the US ratio of gas to coal emissions per kilowatt-hour. Ember's intensity includes some life-cycle emissions, so this is not the same definition as the US figure.")
        ef_coal = one(efc, [OW, "us_co2_lb_per_kwh_coal", "us_co2_lb_per_kwh_gas"], how, unit="million tons CO2 per TWh", basis="modeled")
        ef_gas = one(efc * ef_ratio, [OW, "us_co2_lb_per_kwh_coal", "us_co2_lb_per_kwh_gas"], how, unit="million tons CO2 per TWh", basis="modeled")
        fuel_coal = fuel_gas = None
        storage = 0.0
        storage_note = {"from": [], "how": "India's operating battery and pumped storage were not found, so the engine starts at zero. This understates what India can absorb.", "basis": "assumed"}
        large25 = in_large_solar_2025 + in_wind_2025
    work_parts = [(cid, c[cid]["regions"][rid]["base_per_year"] * c[cid]["regions"][rid]["jobs_k"]["mid"]) for cid in ("large_solar", "rooftop_solar", "onshore_wind", "batteries")]
    work_base = sum(v for _, v in work_parts)
    return {
        "id": rid, "name": NAMES[rid],
        "line_unit": "km" if rid == "us" else "circuit km",
        "base": {
            "year": BASE_YEAR, "demand_twh": round(demand, 2), "solar_twh": solar, "wind_twh": wind, "firm_clean_twh": round(firm, 2),
            "coal_twh": coal, "gas_twh": round(gas, 2), "coal_gw": round(coal_gw, 2), "gas_gw": round(gas_gw, 2), "storage_gwh": round(storage, 2),
            "notes": {
                "generation": {"from": [OW], "basis": "counted", "how": f"{BASE_YEAR} generation by source (Ember via Our World in Data). Gas includes oil. Other clean is hydro, nuclear and bioenergy, held at this level to 2050. Demand is taken as the sum of these, so imports and exports are left out."},
                "fossil_capacity": {"from": cap_ids, "basis": "counted", "how": "Coal and gas plant capacity at the end of 2025. Demand beyond what these plants and clean supply can cover is reported separately and counted as fossil generation at the 2025 mix."},
                "storage": storage_note,
            },
        },
        "params": {
            "demand_growth": demand_growth(rid),
            "direct_use_share": V(f("direct_use_share_hard_assumed"), f("direct_use_share_mid_assumed"), f("direct_use_share_easy_assumed"),
                                  ["direct_use_share_hard_assumed", "direct_use_share_mid_assumed", "direct_use_share_easy_assumed"],
                                  "Share of a year's demand that wind and solar can serve as they produce, without storage. A placeholder standing in for an hour-by-hour model.", unit="share of demand"),
            "battery_twh_per_gwh": one(f("battery_cycles_per_year_assumed") * f("battery_round_trip_assumed") / 1000, ["battery_cycles_per_year_assumed", "battery_round_trip_assumed"],
                                        "Wind and solar energy that one gigawatt-hour of battery moves to another time of day in a year: assumed cycles per year times assumed efficiency.", unit="TWh per GWh"),
            "coal_max_cf": one(f("in_coal_plf_normative"), ["in_coal_plf_normative"], "The most a coal fleet is taken to run: India's regulatory norm, used for both countries.", unit="share"),
            "gas_max_cf": one(f("gas_max_cf_assumed"), ["gas_max_cf_assumed"], "The most the existing gas fleet is taken to run over a year.", unit="share"),
            "ef_coal": ef_coal, "ef_gas": ef_gas, "fuel_coal_usd_mwh": fuel_coal, "fuel_gas_usd_mwh": fuel_gas,
            "workforce_base_k": one(work_base, ["jobs_utility_solar_per_mw", "jobs_rooftop_solar_per_mw", "jobs_wind_per_mw", "jobs_battery_per_mw"],
                                    "The job-years the cards say the 2025 additions took: " + ", ".join(f"{TEXT[cid]['name'].lower()} {v:.0f} thousand" for cid, v in work_parts) + ".", unit="thousand workers", basis="modeled"),
            "workforce_growth": V(f("world_renewable_jobs_growth_2024"), f("us_solar_jobs_growth_2023"), f("workforce_growth_easy_assumed"),
                                  ["world_renewable_jobs_growth_2024", "us_solar_jobs_growth_2023", "workforce_growth_easy_assumed"],
                                  "How fast the building workforce grows each year without a training program. Hard: world renewable jobs growth in 2024. Middle: US solar jobs growth in 2023. Easy: a placeholder.", basis="assumed", unit="share per year"),
            "grid_background_gw": V(f("grid_background_share_hard_assumed") * large25, f("grid_background_share_mid_assumed") * large25, f("grid_background_share_easy_assumed") * large25,
                                    ["grid_background_share_hard_assumed", "grid_background_share_mid_assumed", "grid_background_share_easy_assumed"] + (["us_utility_solar_added_2025_gwac", "us_wind_added_2025_mw"] if rid == "us" else ["in_utility_solar_added_2025_gw", "in_wind_added_2025_gw"]),
                                    f"New large wind and solar the grid can connect each year without new long-distance lines: an assumed share (50%, 75%, 100%) of the {large25:.1f} GW connected in 2025. The most important unsourced number in the engine.", unit="GW per year"),
        },
    }


regions = {r: region(r) for r in ("us", "in")}

# ---------------------------------------------------------------- output
figs_out = {i: dict(F[i], used_by_engine=(i in used)) for i in sorted(F)}
for v in figs_out.values():
    v.setdefault("read", FIG["_read_default"])
out = {
    "meta": {"base_year": BASE_YEAR, "first_year": FIRST_YEAR, "last_year": LAST_YEAR,
             "generated_by": "planbuilder/scripts/build_data.py", "cases": ["hard", "mid", "easy"],
             "check_status": "script-checked: computed by script from saved sources. Not person-checked."},
    "regions": regions, "cards": cards, "figures": figs_out, "files": FIG["files"],
}
unused = sorted(set(F) - used)
(ROOT / "data").mkdir(exist_ok=True)
(ROOT / "data" / "data.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
plans = {p.stem: json.loads(p.read_text()) for p in sorted((ROOT / "plans").glob("*.json"))}
(ROOT / "web" / "data.js").write_text(
    "// Generated by planbuilder/scripts/build_data.py. Do not edit by hand.\n"
    "window.PLANBUILDER_DATA = " + json.dumps(out, ensure_ascii=False) + ";\n"
    "window.PLANBUILDER_PLANS = " + json.dumps(plans, ensure_ascii=False) + ";\n")
print(f"wrote data.json: {len(cards)} cards, {len(regions)} regions, {len(figs_out)} figures used; {len(unused)} saved figures shown for scale only: {', '.join(unused)}")
