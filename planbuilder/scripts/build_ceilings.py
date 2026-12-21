#!/usr/bin/env python3
"""Compute every number the yearly-ceiling prototype (US utility solar) uses.

Reads   planbuilder/sources/figures.json         (phase 1 figures)
        planbuilder/sources/stage_figures.json   (figures saved by the scouts)
        planbuilder/data/data.json               (phase 1 line and solar cards, for the long-lines action)
Writes  planbuilder/data/ceilings.json           (what the engine reads)
        planbuilder/web/ceilings-data.js         (the same, for the page)

No number is typed here except unit conversions, the planning years, and the
values marked "assumed", each of which carries its basis and says so on the page.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
F1 = json.loads((ROOT / "sources" / "figures.json").read_text())["figures"]
F2 = json.loads((ROOT / "sources" / "stage_figures.json").read_text())["figures"]
F2.update(json.loads((ROOT / "sources" / "durability_figures.json").read_text())["figures"])
P1 = json.loads((ROOT / "data" / "data.json").read_text())

FIRST_YEAR, LAST_YEAR = 2027, 2040
MARKED_YEARS = [2027, 2029, 2031, 2036]  # next year, 3, 5 and 10 years out
WEEKS_PER_YEAR = 52.18
used = set()


def fig(i):
    used.add(i)
    return (F2[i] if i in F2 else F1[i])["value"]


def trio(hard, mid, easy):
    return {"hard": hard, "mid": mid, "easy": easy}


def r(x, n=3):
    return round(x, n)


base_gw = fig("us_utility_solar_added_2025_gwac")
lines = P1["cards"]["lines"]["regions"]["us"]
for _v in lines.values():
    if isinstance(_v, dict) and "from" in _v:
        _v["from"] = [i for i in _v["from"] if i in F1]  # drop data-file names; keep figure ids

# ---------- stage base capacities: counted lower bound times an assumed headroom multiple
ASSUMED_MULTIPLE = {"consent": 1.25, "equipment": 1.30, "workers": 1.50}
mfg_multiple = fig("module_capacity_gw") / fig("module_shipments_gw")
worker_growth = (1 + fig("electricians_growth_pct") / 100) ** (1 / 10) - 1

stages = [
    {
        "id": "connection", "name": "Grid connection (shared)", "unit_note": "projects reaching operation through the queue",
        "multiple": {"value": 1.0, "basis": "counted", "ids": ["us_utility_solar_added_2025_gwac"],
                     "how": "The 2025 additions are the most that got through every stage that year, so no stage can have had less capacity than that. The scouts found connection the tightest stage, so it is carried at exactly that amount. The other stages are at least this much, by how much is unknown."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change in the connection process is counted before the actions in the plan land. The December 2026 permitting law directs a federal rule, whose effect is not counted."},
        "project_lead": {**trio(fig("queue_wait_us_years"), fig("queue_wait_us_years"), fig("queue_wait_ercot_years")), "basis": "counted",
                         "ids": ["queue_wait_us_years", "queue_wait_ercot_years"], "how": "Median years from a request to commercial operation: the national figure for the harder and middle cases, the Texas average for the easier case."},
        "evidence": [
            ["Solar capacity waiting in US connection queues", "queue_solar_gw"],
            ["Share of capacity requested 2000-2020 that was online by the end of 2025", "queue_completion_share"],
            ["Median years from request to operation", "queue_wait_us_years"],
            ["Texas average years to connect", "queue_wait_ercot_years"]],
        "pool": None,
    },
    {
        "id": "solar_consent", "name": "Solar: local consent and permits", "unit_note": "projects cleared to build",
        "multiple": {"value": ASSUMED_MULTIPLE["consent"], "basis": "assumed", "ids": ["us_utility_solar_added_2025_gwac"],
                     "how": "Placeholder. Counted lower bound is 1.0 times the 2025 additions; the amount above that was not found."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted before the plan's actions land."},
        "project_lead": {**trio(fig("etc_solar_years")[0], fig("etc_solar_years")[0], fig("au_solar_approval_years")), "basis": "modeled",
                         "ids": ["etc_solar_years", "au_solar_approval_years"], "how": "Planning and permitting span: the Energy Transitions Commission's typical figure for the harder and middle cases (an estimate), Australia's counted approval time for the easier case. The two cover different spans."},
        "evidence": [
            ["Typical utility solar planning and permitting years, and the expedited case", "etc_solar_years"],
            ["Australian solar approval time", "au_solar_approval_years"],
            ["Contested US renewable projects that were canceled", "sabin_cancel_share"],
            ["Federal permitting law", "baaja_signed"]],
        "pool": None,
    },
    {
        "id": "equipment", "name": "Transformers and grid equipment (shared)", "unit_note": "projects with equipment delivered",
        "multiple": {"value": ASSUMED_MULTIPLE["equipment"], "basis": "assumed", "ids": ["us_utility_solar_added_2025_gwac"],
                     "how": "Placeholder. Counted lower bound is 1.0 times the 2025 additions; the amount above that was not found."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted before the plan's actions land."},
        "project_lead": {**trio(fig("transformer_years_up_to"), r(fig("transformer_weeks_us") / WEEKS_PER_YEAR), r(fig("transformer_weeks_us") / WEEKS_PER_YEAR)), "basis": "modeled",
                         "ids": ["transformer_years_up_to", "transformer_weeks_us"], "how": "The 128-week average converted to years for the middle and easier cases; the International Energy Agency's 'up to four years' for the harder case."},
        "evidence": [
            ["Average lead time, US large power transformers (weeks)", "transformer_weeks_us"],
            ["Longest lead time reported (years)", "transformer_years_up_to"],
            ["Demand for transformers, Europe and North America (GVA)", "transformer_demand_gva"],
            ["Supply of transformers, Europe and North America (GVA)", "transformer_supply_gva"]],
        "pool": "transformers",
    },
    {
        "id": "workers", "name": "Trained electricians, installers and technicians (shared)", "unit_note": "projects with a crew available",
        "multiple": {"value": ASSUMED_MULTIPLE["workers"], "basis": "assumed", "ids": ["us_utility_solar_added_2025_gwac"],
                     "how": "Placeholder. Counted lower bound is 1.0 times the 2025 additions; the amount above that was not found."},
        "growth": {"value": r(worker_growth, 5), "basis": "modeled", "ids": ["electricians_growth_pct"],
                   "how": "The Bureau of Labor Statistics projection of 9% growth in electrician jobs over ten years, as a yearly rate."},
        "project_lead": {**trio(fig("apprenticeship_years")[1], r((fig("apprenticeship_years")[0] + fig("apprenticeship_years")[1]) / 2), fig("apprenticeship_years")[0]), "basis": "counted",
                         "ids": ["apprenticeship_years"], "how": "Length of an electrician apprenticeship. Applies only to workers not yet in training."},
        "evidence": [
            ["US electricians employed, 2025", "electricians_jobs_2025"],
            ["Projected growth in electrician jobs, 2025-2035 (%)", "electricians_growth_pct"],
            ["Electrician openings per year, including replacements", "electricians_openings"],
            ["Utility employers reporting hiring difficulty (%)", "line_hiring_difficulty_pct"]],
        "pool": "electricians",
    },
    {
        "id": "solar_factories", "name": "Solar: module factories", "unit_note": "modules available",
        "multiple": {"value": r(mfg_multiple), "basis": "counted", "ids": ["module_capacity_gw", "module_shipments_gw"],
                     "how": "World factory capacity divided by world shipments in 2025. Applied to the US as a stand-in: how much of that capacity serves the US was not read."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted."},
        "project_lead": None,
        "evidence": [
            ["World module factory capacity, 2025 (GW)", "module_capacity_gw"],
            ["World module shipments, 2025 (GW)", "module_shipments_gw"]],
        "pool": None,
    },
]

levers = [
    {"id": "solar", "name": "Utility-scale solar", "baseline_gw": base_gw, "baseline_ids": ["us_utility_solar_added_2025_gwac"], "jobs": fig("jobs_utility_solar_per_mw"), "jobs_id": "jobs_utility_solar_per_mw"},
    {"id": "wind", "name": "Onshore wind", "baseline_gw": r(fig("us_wind_added_2025_mw") / 1000, 3), "baseline_ids": ["us_wind_added_2025_mw"], "jobs": fig("jobs_wind_per_mw"), "jobs_id": "jobs_wind_per_mw"},
    {"id": "batteries", "name": "Grid batteries", "baseline_gw": r(fig("us_storage_added_2025_mw") / 1000, 3), "baseline_ids": ["us_storage_added_2025_mw"], "jobs": fig("jobs_battery_per_mw"), "jobs_id": "jobs_battery_per_mw"},
]
LV = {l["id"]: l for l in levers}

# stages of one lever only (their own consent and supply), added to the shared ones above
stages += [
    {
        "id": "wind_consent", "name": "Wind: local consent and permits", "unit_note": "projects cleared to build",
        "multiple": {"value": 1.10, "basis": "assumed", "ids": ["us_wind_added_2025_mw"], "how": "Placeholder, set lower than solar's because the evidence below points to wind meeting more siting restrictions. Counted lower bound is 1.0 times the 2025 additions."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted before the plan's actions land."},
        "project_lead": {**trio(fig("etc_onshore_wind_years")[0], fig("etc_onshore_wind_years")[0], r(fig("de_wind_approval_months") / 12, 2)), "basis": "modeled", "ids": ["etc_onshore_wind_years", "de_wind_approval_months"],
                         "how": "Planning and permitting span: the Energy Transitions Commission's typical figure (an estimate) for the harder and middle cases, Germany's counted 2025 approval time for the easier case. The two cover different spans."},
        "evidence": [["Typical onshore wind planning and permitting years, and the expedited case", "etc_onshore_wind_years"],
                     ["US siting restrictions that cover wind (of 888)", "sabin_wind_restrictions"],
                     ["Contested US projects that are wind (of 567)", "sabin_wind_contested"],
                     ["US military review of wind projects", "us_dod_wind_queue"],
                     ["German onshore wind approval time (months)", "de_wind_approval_months"]],
    },
    {
        "id": "battery_consent", "name": "Batteries: local consent and permits", "unit_note": "projects cleared to build",
        "multiple": {"value": 1.25, "basis": "assumed", "ids": ["us_storage_added_2025_mw"], "how": "Placeholder. Counted lower bound is 1.0 times the 2025 additions; the amount above that was not found."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted before the plan's actions land."},
        "project_lead": {**trio(fig("au_battery_approval_years"), fig("au_battery_approval_years"), r(fig("eu_storage_approval_months") / 12, 2)), "basis": "modeled", "ids": ["au_battery_approval_years", "eu_storage_approval_months"],
                         "how": "Approval time: Australia's counted figure for the harder and middle cases, the provisional European Union deadline (not adopted) for the easier case. Neither is a US figure."},
        "evidence": [["US local battery storage moratoriums", "storage_moratoriums"],
                     ["Australian battery approval time", "au_battery_approval_years"],
                     ["Provisional EU deadline for standalone storage (months)", "eu_storage_approval_months"]],
    },
    {
        "id": "battery_cells", "name": "Batteries: cell supply", "unit_note": "cells available",
        "multiple": {"value": r(fig("feoc_cell_supply_gwh") / fig("us_bess_demand_gwh_2028")), "basis": "modeled", "ids": ["feoc_cell_supply_gwh", "us_bess_demand_gwh_2028"],
                     "how": "Announced non-Chinese cell supply by the end of 2027 divided by modeled US grid battery demand in 2028 (100 divided by 90). It is a ratio of supply to demand, applied to the 2025 additions as a stand-in. Announced supply is not built supply."},
        "growth": {"value": 0.0, "basis": "assumed", "ids": [], "how": "No change counted."},
        "project_lead": None,
        "evidence": [["Announced non-Chinese cell supply for the US by end 2027 (GWh)", "feoc_cell_supply_gwh"], ["Modeled US grid battery demand in 2028 (GWh)", "us_bess_demand_gwh_2028"]],
    },
]

POOL_IDS = {"connection": {l["id"]: 1.0 for l in levers}, "equipment": {l["id"]: 1.0 for l in levers}, "workers": {l["id"]: l["jobs"] for l in levers}}
OWN = {"solar_consent": "solar", "solar_factories": "solar", "wind_consent": "wind", "battery_consent": "batteries", "battery_cells": "batteries"}
POOL_UNIT = {"connection": "GW of projects a year", "equipment": "GW of projects a year", "workers": "thousand job-years a year"}
for s in stages:
    if s["id"] in POOL_IDS:
        s["scope"], s["use"], s["unit"] = "pool", POOL_IDS[s["id"]], POOL_UNIT[s["id"]]
        s["floor"] = r(sum(LV[k]["baseline_gw"] * u for k, u in s["use"].items()), 3)
    else:
        s["scope"], s["lever"], s["unit"] = "lever", OWN[s["id"]], "GW a year"
        s["floor"] = LV[s["lever"]]["baseline_gw"]
    s["base"] = r(s["floor"] * s["multiple"]["value"], 2)
    s.pop("pool", None)
    s.pop("base_gw", None)

# ---------- easing actions
actions = [
    {
        "id": "connect_manage", "stage": "connection", "name": "Faster connection process (connect-and-manage)",
        "what": "Change the study and approval process so projects finish connection in the time the Texas grid operator reports, rather than the national median.",
        "effect": {"type": "factor", "value": r(fig("queue_wait_us_years") / fig("queue_wait_ercot_years")), "basis": "modeled",
                   "ids": ["queue_wait_us_years", "queue_wait_ercot_years"],
                   "how": "Same number of requests in the pipeline, shorter wait, so more finish each year: 5.1 years divided by 4 years. Capped at the best documented case, Texas."},
        "lead": {**trio(4, 3, 2), "basis": "assumed", "ids": [], "how": "Years for a rule to be made, adopted and in force. Placeholder: no figure found. The December 2026 permitting law directs a federal rule on connection."},
        "cost": None, "amount": None,
        "side": "The Texas source reports about 6% of output curtailed under this approach.",
    },
    {
        "id": "gets", "stage": "connection", "name": "Grid-enhancing technologies on congested lines",
        "what": "Add sensors and controls to existing lines so they carry more.",
        "effect": {"type": "add", "value": fig("gets_pjm_gw"), "basis": "modeled", "ids": ["gets_pjm_gw"],
                   "how": "Added transfer headroom RMI and Quanta modeled for one grid region. It covers all resource types, so counting all of it for solar is an upper bound. Only one region is documented, so the action can be added once."},
        "lead": {**trio(4, fig("gets_pjm_lead_years"), 2), "basis": "assumed", "ids": ["gets_pjm_lead_years"], "how": "Middle case read from 'by 2027' in a 2024 article; the harder and easier cases are placeholders."},
        "cost": {"musd": fig("gets_pjm_cost_musd"), "basis": "modeled", "ids": ["gets_pjm_cost_musd"], "how": "The same study's estimate for the same 6.6 GW."},
        "amount": None, "side": "",
    },
    {
        "id": "lines", "stage": "connection", "name": "New long-distance lines",
        "what": "Build high-voltage lines that open room for new solar to connect.",
        "effect": {"type": "add_per_unit", "unit": "km of line", "per_unit": lines["room_gw_per_km"]["mid"], "basis": "assumed",
                   "ids": lines["room_gw_per_km"]["from"], "how": "Room per kilometer from the phase 1 builder's line card (an assumed value built from the National Transmission Planning Study and one portfolio's counts)."},
        "lead": {**trio(lines["lead_years"]["hard"], lines["lead_years"]["mid"], lines["lead_years"]["easy"]), "basis": "assumed",
                 "ids": lines["lead_years"]["from"], "how": "Federal review time for long lines plus an assumed 5 years for the other steps (phase 1 card)."},
        "cost": {"musd_per_unit": lines["capex_musd"]["mid"], "basis": "modeled", "ids": lines["capex_musd"]["from"], "how": "Approved budget per kilometer for two Midwestern line portfolios (phase 1 card)."},
        "amount": {"unit": "km of line", "min": 100, "max": round(lines["record_per_year"]["mid"]), "step": 100, "default": 1000,
                   "cap_how": "Capped at the most line finished in the United States in one year (counted, 2013), per the phase 1 card."},
        "side": "",
    },
    {
        "id": "siting_deadline", "stage": "solar_consent", "name": "Decision deadlines for state and local siting",
        "what": "Set a fixed time for state and local decisions on solar sites, and a single place to apply.",
        "effect": {"type": "factor", "value": r(fig("etc_solar_years")[0] / fig("au_solar_approval_years")), "basis": "modeled",
                   "ids": ["etc_solar_years", "au_solar_approval_years"],
                   "how": "Typical planning and permitting span divided by Australia's counted approval time: 4 years divided by 2 years. The two cover different spans, so this is a rough upper bound. Capped at the documented case."},
        "lead": {**trio(4, 3, 2), "basis": "assumed", "ids": [], "how": "Years to pass and apply the rules. Placeholder: no figure found."},
        "cost": None, "amount": None,
        "side": "About 40% of contested US renewable projects were canceled (counted); a deadline does not by itself change that.",
    },
    {
        "id": "transformer_gap", "stage": "equipment", "name": "Close the transformer supply gap",
        "what": "Expand transformer factories and keep stock for solar-sized projects.",
        "effect": {"type": "factor", "value": r(fig("transformer_demand_gva") / fig("transformer_supply_gva")), "basis": "modeled",
                   "ids": ["transformer_demand_gva", "transformer_supply_gva"],
                   "how": "Demand divided by supply, Europe and North America, 2025: 914 divided by 566. This covers all uses, and it is the gap to close, not a measure of solar's share."},
        "lead": {**trio(5, 4, 3), "basis": "assumed", "ids": [], "how": "Years to build and ramp a factory. Placeholder: no figure found."},
        "cost": None, "amount": None,
        "side": "One firm announced about 6 billion USD of expansion by 2027 (company statement); that is context, not the cost of closing the gap.",
    },
    {
        "id": "train", "stage": "workers", "name": "Train electricians, installers and technicians",
        "what": "Fund apprenticeships and short installer programs.",
        "effect": {"type": "add_per_unit", "unit": "thousand trainees", "per_unit": 1.0, "basis": "modeled",
                   "ids": ["jobs_utility_solar_per_mw", "jobs_wind_per_mw", "jobs_battery_per_mw"],
                   "how": "A thousand trained workers add a thousand job-years a year to the shared pool. How many gigawatts that is depends on the lever: 2.3, 2.8 and 4.7 job-years per MW for solar, wind and batteries (Australian factors)."},
        "lead": {**trio(fig("apprenticeship_years")[1], r((fig("apprenticeship_years")[0] + fig("apprenticeship_years")[1]) / 2), fig("apprenticeship_years")[0]), "basis": "counted", "ids": ["apprenticeship_years"], "how": "Length of an electrician apprenticeship."},
        "cost": {"musd_per_unit": r(fig("us_training_cost_usd_assumed") * 1000 / 1e6, 3), "basis": "assumed", "ids": ["us_training_cost_usd_assumed"], "how": "20,000 USD per trainee, a phase 1 placeholder with no source."},
        "amount": {"unit": "thousand trainees", "min": 1, "max": 20, "step": 1, "default": 10,
                   "cap_how": "Assumed cap of 20 thousand, about 27% of the Bureau of Labor Statistics' yearly electrician openings (72,700). A placeholder."},
        "side": "These workers join the shared pool; every lever draws on it.",
    },
    {
        "id": "wind_siting_deadline", "stage": "wind_consent", "name": "Decision deadlines for wind siting",
        "what": "Set a fixed time for state and local decisions on wind sites, with a single place to apply.",
        "effect": {"type": "factor", "value": r(fig("etc_onshore_wind_years")[0] / fig("etc_onshore_wind_years")[1]), "basis": "modeled",
                   "ids": ["etc_onshore_wind_years"],
                   "how": "Typical planning and permitting span divided by the expedited case in the same Energy Transitions Commission estimate: 10 years divided by 4.5. An upper bound from an estimate, not a count."},
        "lead": {**trio(4, 3, 2), "basis": "assumed", "ids": [], "how": "Years to pass and apply the rules. Placeholder: no figure found."},
        "cost": None, "amount": None,
        "side": "Over half of US siting restrictions cover wind (counted); a deadline does not remove them.",
    },
    {
        "id": "battery_siting", "stage": "battery_consent", "name": "Fixed approval time for storage projects",
        "what": "Set a fixed decision time for standalone storage and a model local rule.",
        "effect": {"type": "factor", "value": r(fig("au_battery_approval_years") / (fig("eu_storage_approval_months") / 12)), "basis": "modeled",
                   "ids": ["au_battery_approval_years", "eu_storage_approval_months"],
                   "how": "Australia's counted approval time divided by the European Union's provisional six-month deadline: 2 years divided by 0.5. The deadline is not adopted law, so this is the most a rule could aim at, not what one would do in the US."},
        "lead": {**trio(4, 3, 2), "basis": "assumed", "ids": [], "how": "Years to pass and apply the rules. Placeholder: no figure found."},
        "cost": None, "amount": None, "side": "About 200 US local moratoriums exist (counted); a state rule would have to reach them.",
    },
]


# ---------- careers: the work behind each stage. Plain descriptions are this project's words, not figures.
# A field is {"text", "ids"} or None; the page shows None as "no figure yet".
def C(text, *ids):
    return {"text": text, "ids": list(ids)}


def fmtn(x):
    return f"{x:,.0f}"


careers = {
    "connection": [
        {"role": "Line workers", "kind": "trade", "work": "Build, connect and repair the power lines that carry new plants' output.",
         "jobs": C(f"{fmtn(fig('line_jobs_2025'))} employed in 2025", "line_jobs_2025"),
         "growth": C(f"{fig('line_growth_pct')}% projected growth, 2025 to 2035", "line_growth_pct"),
         "openings": C(f"{fmtn(fig('line_openings'))} openings a year", "line_openings"),
         "pay": C(f"{fmtn(fig('line_pay_usd'))} USD median pay", "line_pay_usd"),
         "time": C(f"{fig('line_years_to_journey')[0]} to {fig('line_years_to_journey')[1]} years to journey level", "line_years_to_journey"),
         "paid_training": None,
         "gap": C(f"{fig('utility_hiring_difficulty_pct')}% of utility employers report difficulty hiring line workers (survey)", "utility_hiring_difficulty_pct")},
        {"role": "Power engineers and grid planners", "kind": "profession", "work": "Study how much new generation a grid can take, design the upgrades, and run the connection studies.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None,
         "gap": C(f"{fmtn(fig('power_engineers_needed')[0])} to {fmtn(fig('power_engineers_needed')[1])} power engineers needed by 2030 (one study's range; scope not read)", "power_engineers_needed")},
    ],
    "consent": [
        {"role": "Permit staff, planners and land-use lawyers", "kind": "profession", "work": "Review applications, run public hearings and write or contest siting decisions for state and local governments and developers.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None, "gap": None},
    ],
    "equipment": [
        {"role": "Transformer factory workers and technicians", "kind": "trade", "work": "Wind coils, assemble, test and ship the large transformers every new plant needs.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None,
         "gap": C(f"{fig('power_transformer_deficit_pct')}% US power-transformer supply deficit in 2025 (estimate); two new US plants announced at {fig('transformer_plants_musd')[0]} and {fig('transformer_plants_musd')[1]} million USD", "power_transformer_deficit_pct", "transformer_plants_musd")},
    ],
    "workers": [
        {"role": "Electricians", "kind": "trade", "work": "Wire and connect solar plants, substations and buildings.",
         "jobs": C(f"{fmtn(fig('electricians_jobs_2025'))} employed in 2025", "electricians_jobs_2025"),
         "growth": C(f"{fig('electricians_growth_pct')}% projected growth, 2025 to 2035", "electricians_growth_pct"),
         "openings": C(f"{fmtn(fig('electricians_openings'))} openings a year", "electricians_openings"),
         "pay": C(f"{fmtn(fig('electricians_pay_usd'))} USD median pay", "electricians_pay_usd"),
         "time": C(f"{fig('apprenticeship_years')[0]} to {fig('apprenticeship_years')[1]} years of apprenticeship", "apprenticeship_years"),
         "paid_training": C(f"{fmtn(fig('energy_apprentices_fy2025'))} energy apprentices in fiscal 2025 (all energy trades); pay during apprenticeship not read", "energy_apprentices_fy2025"),
         "gap": None},
        {"role": "Wind turbine technicians", "kind": "trade", "work": "Install, inspect and repair wind turbines, often at height.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None,
         "gap": C(f"World workforce {fmtn(fig('gwo_technicians')[0])} now, {fmtn(fig('gwo_technicians')[1])} projected for 2030; {fig('gwo_attrition_pct')}% leave the role each year (world figures)", "gwo_technicians", "gwo_attrition_pct")},
        {"role": "Solar installers", "kind": "trade", "work": "Mount panels, run the wiring and commission the system.",
         "jobs": C(f"{fmtn(fig('solar_installer_jobs_2025'))} employed in 2025", "solar_installer_jobs_2025"),
         "growth": C(f"{fig('solar_installer_growth_pct')}% projected growth, 2025 to 2035", "solar_installer_growth_pct"),
         "openings": C(f"{fmtn(fig('solar_installer_openings'))} openings a year", "solar_installer_openings"),
         "pay": C(f"{fmtn(fig('solar_installer_pay_usd'))} USD median pay", "solar_installer_pay_usd"),
         "time": C(f"{fig('solar_installer_training')} of on-the-job training", "solar_installer_training"),
         "paid_training": None, "gap": None},
    ],
    "battery_cells": [
        {"role": "Battery cell factory workers and engineers", "kind": "trade", "work": "Make cells and packs and keep the lines running.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None,
         "gap": C(f"{fig('feoc_cell_supply_gwh')} GWh of non-Chinese cell supply announced for the US by end 2027, against {fig('us_bess_demand_gwh_2028')} GWh of modeled 2028 grid battery demand", "feoc_cell_supply_gwh", "us_bess_demand_gwh_2028")},
    ],
    "factories": [
        {"role": "Module factory workers and engineers", "kind": "trade", "work": "Make cells and modules and keep the lines running.",
         "jobs": None, "growth": None, "openings": None, "pay": None, "time": None, "paid_training": None, "gap": None},
    ],
}
CAREER_KEY = {"solar_consent": "consent", "wind_consent": "consent", "battery_consent": "consent", "solar_factories": "factories", "battery_cells": "battery_cells"}
for _s in stages:
    _s["careers"] = careers[CAREER_KEY.get(_s["id"], _s["id"])]

# ---------- how long the work stays needed. Arithmetic from the saved figures; exposure is not job loss.
def D_(text, *ids):
    for i in ids:
        used.add(i)
    return {"text": text, "ids": list(ids)}


def bls_line(key, label):
    d = F2[key]["data"]
    t = f"{label}: {d['growth_pct']}% projected growth in jobs, 2025 to 2035 (to about {fmtn(d['jobs_2025'] + d['net_change'])})"
    if d.get("openings_per_year"):
        share = d["net_change"] / (d["openings_per_year"] * 10) * 100
        t += f"; about {share:.0f}% of the ten years of openings are growth, the rest replace people who leave"
    return D_(t + ". Ends at 2035.", key)


NO_PROJ = D_("No projection exists past 2035 for these roles. How long any of them stays needed after that is not known.")
ai_trades = F2["microsoft_ai_scores"]["data"]
boom_ratio = F2["rutovitz_boom"]["data"]["construction"] / F2["rutovitz_boom"]["data"]["om"]
life = F2["plant_life_assumed"]["data"]["years"]
BUILD_YEARS = 15  # an arithmetic setting: a buildout of this length at a steady pace, then it stops
boom = D_(f"Solar plants: {F2['rutovitz_boom']['data']['construction']} construction job-years per MW once against {F2['rutovitz_boom']['data']['om']} ongoing maintenance jobs per MW, about {boom_ratio:.0f} to 1 (Australian factors). If a buildout ran {BUILD_YEARS} years at a steady pace and then stopped, and plants were rebuilt after {life[0]}, {life[1]} or {life[2]} years (assumed), yearly installing work would fall to {BUILD_YEARS / life[0] * 100:.0f}%, {BUILD_YEARS / life[1] * 100:.0f}% or {BUILD_YEARS / life[2] * 100:.0f}% of the peak pace. Arithmetic, not a forecast.", "rutovitz_boom", "plant_life_assumed")
ai = lambda txt: D_(txt + " Exposure to AI is not job loss.", "microsoft_ai_scores")
ilo = D_("Most jobs exposed to generative AI are likely to be transformed rather than made redundant (International Labour Organization, modeled).", "ilo_ai")
iea = D_("The International Energy Agency says construction, operations and maintenance work is poorly suited to AI.", "iea_ai")

durability = {
    "Line workers": [bls_line("bls2035_line_workers", "Line workers"), ai(f"AI applicability score for the nearest group, construction trades workers: {ai_trades['construction_trades_workers']} (engineers: {ai_trades['engineers_broad']})."), iea],
    "Power engineers and grid planners": [bls_line("bls2035_electrical_engineers", "Electrical and electronics engineers (stand-in for power engineers)"), ai(f"AI applicability score for engineers, broad group: {ai_trades['engineers_broad']}, about {ai_trades['engineers_broad'] / ai_trades['construction_trades_workers']:.1f} times the construction trades ({ai_trades['construction_trades_workers']})."), ilo],
    "Permit staff, planners and land-use lawyers": [bls_line("bls2035_construction_and_building_inspectors", "Building inspectors (stand-in for permit staff)"), bls_line("bls2035_urban_and_regional_planners", "Urban and regional planners"), bls_line("bls2035_lawyers", "All lawyers (stand-in for land-use lawyers)"), ai(f"AI applicability scores for the nearest groups: lawyers and judges {ai_trades['lawyers_judges_related']}, legal support {ai_trades['legal_support_workers']}, architects and surveyors {ai_trades['architects_surveyors_cartographers']}. Planners and inspectors are not listed separately."), ilo],
    "Transformer factory workers and technicians": [bls_line("bls2035_electrical_assemblers", "Electrical assemblers (stand-in for transformer factory workers)"), D_("The Bureau of Labor Statistics page says automation and robotics are expected to reduce job growth in most manufacturing, and that new US plants will likely use more automation.", "bls2035_electrical_assemblers"), ai(f"AI applicability score for assemblers and fabricators: {ai_trades['assemblers_fabricators']}.")],
    "Electricians": [bls_line("bls2035_electricians", "Electricians"), D_("Part of electricians' work is building solar plants, which falls off after a buildout (see the solar installers card); the rest, wiring and repair, is not tied to one buildout. No split was found.", "rutovitz_boom"), ai(f"AI applicability score for the nearest group, construction trades workers: {ai_trades['construction_trades_workers']} (electrical equipment mechanics: {ai_trades['electrical_electronic_equipment_mechanics']})."), iea],
    "Solar installers": [bls_line("bls2035_solar_installers", "Solar installers"), boom, ai(f"AI applicability score for the nearest group, construction trades workers: {ai_trades['construction_trades_workers']}."), D_("One company's robot installed 100 MW at one California site, placing more than a module a minute against 24 an hour for a person. That covers placing modules only, not wiring or site work, and the report does not say jobs were replaced.", "robot_solar")],
    "Wind turbine technicians": [D_("The world workforce is projected to grow from 571,000 to 682,000 by 2030, while 13% of technicians leave the role each year, so most hiring replaces people who leave (world figures, Global Wind Organisation).", "gwo_technicians", "gwo_attrition_pct")],
    "Battery cell factory workers and engineers": [bls_line("bls2035_electrical_assemblers", "Electrical assemblers (stand-in for battery factory workers)"), D_("The Bureau of Labor Statistics page says automation and robotics are expected to reduce job growth in most manufacturing.", "bls2035_electrical_assemblers"), ai(f"AI applicability score for assemblers and fabricators: {ai_trades['assemblers_fabricators']}.")],
    "Module factory workers and engineers": [bls_line("bls2035_electrical_assemblers", "Electrical assemblers (stand-in for module factory workers)"), D_("The Bureau of Labor Statistics page says automation and robotics are expected to reduce job growth in most manufacturing.", "bls2035_electrical_assemblers"), ai(f"AI applicability score for assemblers and fabricators: {ai_trades['assemblers_fabricators']}.")],
}
for _s in stages:
    for _c in _s["careers"]:
        _c["durability"] = [NO_PROJ] + durability[_c["role"]]

POOL_HOW = {
    "connection": "Every new plant of every kind connects through the same grid and the same queue. Other uses (new data centers, gas, load) are not modeled yet, so you set their share.",
    "equipment": "Transformers serve every build lever, data centers and ordinary grid replacement. Other uses are not modeled yet, so you set their share.",
    "workers": "Electricians and technicians serve solar, wind, batteries, heat pumps and grid work. Other uses are not modeled yet, so you set their share.",
}
pools = [{"id": st["id"], "name": st["name"].replace(" (shared)", ""), "stage": st["id"], "unit": st["unit"], "how": POOL_HOW[st["id"]]} for st in stages if st["scope"] == "pool"]

not_included = [
    "Buyers and money: the 2026 forecast of lower world solar installs (BloombergNEF, modeled) and the cost of capital (a 2-point rise in rates raises renewables' cost by up to 20%, Wood Mackenzie, modeled) are real limits, but no one has published a figure for them in gigawatts a year, so no ceiling is computed for them.",
    "The value of midday power and curtailment, the end of US tax credits, and tariffs.",
    "Rooftop solar, offshore wind, heat pumps, electric vehicles, the other regions and every other lever. The shared pools therefore show only the share you set for other uses.",
    "Wind turbine supply (no US capacity figure was found; most turbines sold in 2025 came from Chinese makers), the federal review of wind projects (a backlog is reported, with no capacity figure), and the value of power to batteries (revenue).",
    "How the pools are split. Each lever is served in the order you set; the first lever sees the whole pool, so its ceiling is higher than it would be if the others asked for more. That order is a modeling choice, not a finding.",
    "Individual projects: the page treats each stage as a yearly rate. It does not follow a project from request to operation, and it counts projects already in the queue only through the 2025 pace.",
    "Breakthroughs. None is switched on, and none is needed for any number here.",
]

# every figure id named anywhere in the data must resolve
def collect(o, acc):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "ids":
                acc.update(v)
            else:
                collect(v, acc)
    elif isinstance(o, list):
        for v in o:
            if isinstance(v, list) and len(v) == 2 and isinstance(v[1], str):
                acc.add(v[1])
            else:
                collect(v, acc)


named = set()
collect({"stages": stages, "actions": actions, "levers": levers}, named)
named.discard("owid_energy_extract")  # a data file, not a figure
for i in named:
    if i in F2 or i in F1:
        used.add(i)
unresolved = sorted(i for i in named if i not in F2 and i not in F1)
if unresolved:
    raise SystemExit("figure ids that do not resolve: " + ", ".join(unresolved))

out = {
    "meta": {"first_year": FIRST_YEAR, "last_year": LAST_YEAR, "marked_years": MARKED_YEARS, "region": "us", "unit": "GW a year", "base_year": 2025, "cases": ["hard", "mid", "easy"], "generated_by": "planbuilder/scripts/build_ceilings.py",
             "check_status": "script-checked: computed by script from saved sources. Not person-checked."},
    "levers": levers,
    "stages": stages, "actions": actions, "pools": pools, "not_included": not_included,
    "figures": {i: (F2[i] if i in F2 else F1[i]) for i in sorted(used)},
}
(ROOT / "data").mkdir(exist_ok=True)
(ROOT / "data" / "ceilings.json").write_text(json.dumps(out, indent=1, ensure_ascii=False))
(ROOT / "web" / "ceilings-data.js").write_text("window.CEILING_DATA = " + json.dumps(out, ensure_ascii=False) + ";\n")
print("figures used:", len(used), "stages:", len(stages), "actions:", len(actions))
for s in stages:
    print(f'{s["id"]:16s} base {s["base"]:7.2f} {s["unit"]} ({s["multiple"]["basis"]})')
