# Cool-down planner (prototype)

A small web page where anyone can set six levers and see what an open climate model returns: how high global temperature goes, when it turns, and how far it comes back down by 2200.

Status: first prototype. The figures have not yet been checked by a second person against their primary sources.

## What is real and what is simplified

- **Temperatures and energy imbalance are real FaIR output.** Every one of the 3,840 lever combinations was run through [FaIR 2.2.5](https://github.com/OMS-NetZero/FAIR) with calibration 1.4.1. The page looks results up; it does not interpolate. To keep the build near 90 minutes on four cores, the prototype uses every fourth member of the 841-member calibrated ensemble (211 members). In spot checks this moved percentiles by up to about 0.05°C.
- **The levers are our simplification.** Each lever lowers emissions along a smooth curve starting in 2026. The shapes and shares live in `data/parameters.json` and `data/lever_options.json`. The baseline ("current policies") is the CMIP7 ScenarioMIP `medium-extension` pathway shipped with FaIR's examples.
- **Health gains are scaled from published studies**, not from an air-quality model. See the "About" notes in the page for what that leaves open.
- **Energy transition costs are not computed yet.** Only the carbon removal bill is.

## Rules the page follows

Borrowed from Civic Interaction: every figure is labeled counted or modeled, with who, when, and what it does not settle; modeled figures name the model and scenario; figures are computed by script from a saved source; no printed conclusion or pass/fail; ranges are kept; the page ends with a sheet to print and take to someone.

## Layout

    data/fair/                    FaIR calibration, species and baseline emissions (from the FaIR repository, Apache 2.0)
    data/parameters.json          lever assumptions
    data/lever_options.json       the levers and their settings (add a lever here)
    data/sources/                 published figures the page uses, with links
    scripts/fairrun.py            runs FaIR on custom emissions
    scripts/levers.py             lever settings -> emissions
    scripts/grid.py               runs FaIR for every lever combination
    scripts/export.py             writes web/data.js
    scripts/validate.py           checks the browser arithmetic against the Python
    web/                          the page (index.html, app.js, model.js, data.js)

## Rebuild

    pip install fair==2.2.5
    cd scripts
    for i in 0 1 2 3; do python grid.py $i 4 & done; wait   # about 90 minutes; safe to stop and rerun, finished batches are kept
    python export.py
    python validate.py

Then open `web/index.html`.

## Fastest path to 1°C (study)

A second piece of work in this repository asks what the fastest path back to 1°C looks like if every lever is pushed to the edge of published limits, with and without sunlight reflection. Unlike the page above, it runs FaIR live with all 841 ensemble members.

    data/pathway.json                    the two effort levels (Ambitious, Mobilization) and what each setting leans on
    data/sources/pathway_sources.json    published figures used, with links and retrieval dates
    scripts/pathway.py                   settings -> emissions (stock turnover for fossil CO2, S-curve for removal)
    scripts/run_pathway.py               29 FaIR runs, including a controller that sizes sunlight reflection to hold a target
    scripts/report_pathway.py            every figure in the write-up
    data/results/pathway/results.json    the figures; temperature.csv holds the chart rows

    cd scripts
    python run_pathway.py 4      # about 15 minutes on four cores, about 2 GB per process; safe to stop and rerun
    python report_pathway.py

What to know before using the numbers: the effort levels are this study's choices, not forecasts; random year-to-year variability is switched off so dates reflect the forced trend; sunlight reflection is a global dimming with no regional effects; FaIR has no tipping points; and no source has yet been checked by a second person. The write-up lists the rest.

## The cost of doing nothing (model)

`scripts/inaction.py` evaluates published damage, health, mental health, food and weather relationships along the same FaIR temperature paths, so the cost of staying on current policies sits beside the cost of acting. Run it after `run_pathway.py`. Sources are in `data/sources/inaction_sources.json` and results in `data/results/inaction/results.json`. It adds no damage estimates of its own; two rows (the highest economic estimate and temperature-related deaths) use this project's scaling of a published result and say so.

## Adding a lever

Add it to `data/lever_options.json`, teach `scripts/levers.py` how it changes emissions, export its curve in `scripts/export.py`, and combine it in `web/model.js`. Each added setting multiplies the number of FaIR runs, so a larger lever set will need either a longer build or FaIR running live behind the page.

## Known gaps

Energy costs and savings, build-speed limits, tipping points, sea level, food and land, jobs, equity, sunlight reflection and politics are not in the prototype. The split of fossil CO2 across sectors, the fossil share of methane and of co-pollutants are rounded assumptions awaiting sourced values. The IPCC SPM.6 table was transcribed by hand from a figure and needs checking.

## The full price of a kilogram of CO2

`scripts/carbon_price.py` adds up, from the published figures in `data/sources/carbon_price_sources.json`, what a kilogram of fossil CO2 costs beyond the price of the fuel: health harm from fossil air pollution, climate damage (published social cost of carbon estimates), and the cost of removing it later. Results are in `data/results/carbon_price/results.json`, per tonne, per kilogram and for everyday amounts (a litre of petrol, a kilowatt-hour of coal power, 1,000 km of flying). Climate damage and removal are shown as alternatives, not added. The health-per-tonne scaling is this study's own and is labeled as such.

## Year-by-year schedule and technology comparisons

`scripts/buildout.py` turns the Mobilization settings into a year-by-year schedule (clean share of new sales, fossil CO2, clean electricity to add, removal under the 3, 6 and 10 Gt ceilings, FaIR warming) and works out comparisons for nuclear, geothermal and surface reflection from the published figures in `data/sources/buildout_sources.json`. Results: `data/results/buildout/`. Needs the FaIR runs from `run_pathway.py` in `build/pathway`. It also estimates electricity demand from electrification (Energy Transitions Commission range), gigawatts from counted capacity factors, generation and battery investment from counted costs (IRENA), and jobs. Grids and demand-side equipment are not costed.

## Cost ledger

`scripts/costs.py` builds a 2026-2050 ledger for the Mobilization path: spending by line (generation, grids, storage, buildings, transport, industry, hydrogen, early plant closure, land, methane, removal), cash savings (fuel and fossil investment), and the net, by year (`data/results/costs/ledger.csv`). Health and avoided climate damage are reported beside the ledger, not netted. Run after `buildout.py`, `carbon_price.py` and `inaction.py`.
