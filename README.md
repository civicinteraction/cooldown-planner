# Cool-down planner (prototype)

A small web page where anyone can set six levers and see what an open climate model returns: how high global temperature goes, when it turns, and how far it comes back down by 2200.

Status: first prototype. The figures have not yet been checked by a second person against their primary sources.

## What is real and what is simplified

- **Temperatures and energy imbalance are real FaIR output.** Every one of the 10,000 lever combinations was run through [FaIR 2.2.5](https://github.com/OMS-NetZero/FAIR) with calibration 1.5.0. The page looks results up; it does not interpolate. To keep the build to a few hours on four cores, the prototype uses every fourth member of the 841-member calibrated ensemble (211 members). In spot checks this moved percentiles by up to about 0.05°C.
- **The levers move both ways from current policies.** Each lever lowers emissions along a smooth curve starting in 2026, or, set to "Rolled back", raises them over ten years onto the CMIP7 ScenarioMIP High pathway (described by its authors as emissions as high as plausible with policy rollback; see `data/sources/scenarios.json`). The page shows each plan at 2035, 2050, 2100 and 2200 beside current policies. The shapes and shares live in `data/parameters.json` and `data/lever_options.json`. The baseline ("current policies") is the published CMIP7 ScenarioMIP Medium pathway (van Vuuren and colleagues, 2026). Both pathways are read from the paper authors' data at [chrisroadmap/cmip7-scenariomip](https://github.com/chrisroadmap/cmip7-scenariomip) and converted by `scripts/convert_published.py`. Versions before 19 December 2026 used a July 2024 draft of these pathways that carried 12 to 20% more CO2 to 2100.
- **Warming is split into gases and haze.** `scripts/haze.py` runs each setting of the three fossil fuel levers twice, with and without the effect of pollution particles on sunlight and clouds, and the page draws warming from the gases, cooling from the haze and the two together ("the blanket and the sunshade"), with the clean-air life years beside it. A half-sheet conversation card on the page uses the same figures.
- **"How fast, compared with what" is computed from saved records.** `scripts/howfast.py` reads the files in `data/sources/howfast/` (12,000-year and 2,000-year temperature reconstructions, measured temperature and heat uptake, past model projections, world energy use) and the published figures in `data/sources/howfast.json`, and writes every rate and ratio the section shows. `scripts/eei_ensemble.py` adds the model's own energy imbalance for comparison with measurements.
- **Health gains are scaled from published studies**, not from an air-quality model. See the "About" notes in the page for what that leaves open.
- **Engineered carbon removal is capped at three evidence-based cases** (ceilings of 3, 6 and 10 Gt a year; the 3 Gt case assumes direct air capture fails). Each starts from the 2 million tonnes a year delivered today and compounds at 25 to 35% a year. The cases and their prices are planning assumptions in `data/sources/removal.json`. The page shows what removal changes in the user's plan, the tonnes cut versus removed, and two worked examples of starting one to three decades late (`scripts/delay.py`).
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
    scripts/delay.py              worked examples of starting late -> data/results/delay.json
    scripts/export.py             writes web/data.js
    scripts/validate.py           checks the browser arithmetic against the Python
    data/sources/effects.json     published effect figures for the wall view (sea level, fire, crops, coral, ice, species, tipping points)
    scripts/magic.py              magic mode: what-ifs that skip real-world limits, run in FaIR (about 2 minutes)
    scripts/export_magic.py       writes web/magic-data.js
    web/magic.html                magic mode page
    web/                          the page (index.html, app.js, model.js, data.js) and the wall view (wall.html, wall.js)

## Rebuild

    pip install fair==2.2.5
    cd scripts
    for i in 0 1 2 3; do python grid.py $i 4 & done; wait   # about three and a half hours; safe to stop and rerun, finished batches are kept
    python delay.py
    python export.py
    python validate.py

Then open `web/index.html`.

## Adding a lever

Add it to `data/lever_options.json`, teach `scripts/levers.py` how it changes emissions, export its curve in `scripts/export.py`, and combine it in `web/model.js`. Each added setting multiplies the number of FaIR runs, so a larger lever set will need either a longer build or FaIR running live behind the page.

## Known gaps

Energy costs and savings, build-speed limits, tipping points, sea level, food and land, jobs, equity, sunlight reflection and politics are not in the prototype. The split of fossil CO2 across sectors, the fossil share of methane and of co-pollutants are rounded assumptions awaiting sourced values. The IPCC SPM.6 table was transcribed by hand from a figure and needs checking.

## Wall view

`web/wall.html` shows the same levers and a year slider on a grid of screens meant for several monitors. Temperatures come from the FaIR grid. Each effect is read in a straight line between published points from `data/sources/effects.json`, never beyond the published range, and each screen says which warming it reads (the year shown, the highest so far, or the 2080 to 2100 average). Tipping points latch on the highest warming so far, so they do not clear when the temperature falls. FaIR has no tipping points, so none of this changes the temperatures. Fire projections are tied to dates, not to the levers. Illustrations are stylized, and none of the figures has been checked by a second person.
