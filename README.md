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

## The United States view

`web/leadership.html` is a second page for conversations about the United States' part. Two dials set the pace of the United States and of the rest of the world separately; the page does not assume one moves the other. `scripts/leadership.py` splits the baseline's fossil CO2 between the two (counted 2025 US emissions from Our World in Data, then the midpoint of Rhodium Group's Taking Stock 2026 range to 2040, held level afterwards as our assumption) and runs FaIR for all 40 pairings with the full 841-member ensemble. Published figures it uses are in `data/sources/leadership_sources.json`. Run `python leadership.py --rerun` to repeat the FaIR runs (about 8 minutes); without the flag it reuses saved runs and refreshes the counted figures.

Not built yet: recorded votes by party on climate and energy bills, and the split between what markets are expected to do and what incentives or rules add.

## Rebuild

    pip install fair==2.2.5
    cd scripts
    for i in 0 1 2 3; do python grid.py $i 4 & done; wait   # about 90 minutes; safe to stop and rerun, finished batches are kept
    python export.py
    python validate.py

Then open `web/index.html`.

## Adding a lever

Add it to `data/lever_options.json`, teach `scripts/levers.py` how it changes emissions, export its curve in `scripts/export.py`, and combine it in `web/model.js`. Each added setting multiplies the number of FaIR runs, so a larger lever set will need either a longer build or FaIR running live behind the page.

## Known gaps

Energy costs and savings, build-speed limits, tipping points, sea level, food and land, jobs, equity, sunlight reflection and politics are not in the prototype. The split of fossil CO2 across sectors, the fossil share of methane and of co-pollutants are rounded assumptions awaiting sourced values. The IPCC SPM.6 table was transcribed by hand from a figure and needs checking.
