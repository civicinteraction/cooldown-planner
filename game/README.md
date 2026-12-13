# The World Table (game sketch)

A slow, cooperative campaign played by teams over many sessions. Four to seven teams share one world, each speaking for a group of countries. A campaign runs from 2026 to 2100 in fifteen five-year rounds, one round per session. Teams spend their region's budget, negotiate gifts, pledges and a vote on sunlight reflection, and then share one thermometer.

Status: early sketch for play-testing. Open `web/index.html` in a browser. One shared screen; empty seats are filled by stand-in teams, so one person can try it.

## What is real and what is a game rule

- **Modeled: the climate.** The current-policies path is FaIR 2.2.5 output (calibration 1.4.1, scenario `medium-extension`, 211 of 841 ensemble members), the same baseline as the Cool-down planner in this repository. Because a game changes the plan every round, plans cannot be precomputed. `web/engine.js` is a small emulator that computes only the difference from the baseline. `scripts/fit.py` fits it to 80 FaIR runs of random game-shaped plans and tests it on 39 others. On the held-out runs, to 2100, the central estimate differs from FaIR by 0.02°C typically and 0.10°C at most, for changes of up to 3.7°C. The top of the range (95th percentile) is less exact: 0.34°C at most to 2100 and 0.49°C to 2200. The page prints these numbers from the fit output.
- **Counted: the regions.** `scripts/regions.py` computes each region's emissions, population and output from Our World in Data's country file. Every country is in one region. Groups other than the United States, the European Union, China and India are formed by output per person using the game's own thresholds.
- **Game rules: money, speed limits, events, scores.** All in `data/game_parameters.json`. They are design choices tuned for play, loosely anchored to published ranges, and are not forecasts. The game holds each region's share of future emissions at today's share, which is a simplification.
- **Yardsticks** for the money (IMF, IEA, Smith and Wagner) are in `data/game_sources.json`. They were read from search results and still need a person to check them against the primary sources.

## Layout

    data/game_parameters.json   game rules
    data/game_sources.json      published yardsticks, with links
    data/regions.json           counted regional data (written by scripts/regions.py)
    scripts/plans.py            what a plan does to emissions (reuses ../scripts/fairrun.py and ../data/parameters.json)
    scripts/fair_game.py        FaIR runs of game plans, with sunlight reflection as an added forcing
    scripts/make_runs.py        120 random game-shaped plans through FaIR
    scripts/fit.py              fits the emulator and measures its error on held-out runs
    scripts/export.py           writes web/data.js
    scripts/validate_js.py      checks engine.js against the Python emulator
    scripts/bundle.py           one-file version of the page
    web/                        the page: index.html, app.js (screens), game.js (rules), engine.js (climate), data.js
    test/play.js                whole campaigns with stand-in teams, in node
    test/browser.js             a whole campaign in a headless browser

## Rebuild

    pip install fair==2.2.5 scipy
    cd game/scripts
    for i in 0 1 2 3; do python make_runs.py $i 4 120 & done; wait     # about 6 minutes on four cores
    python fit.py
    python -I regions.py /path/to/owid-co2-data.csv                    # from https://github.com/owid/co2-data
    python export.py && python validate_js.py
    node ../test/play.js

## Not in the sketch yet

Online play with team accounts, a hosted world leaderboard, paper budget sheets and a guide's kit, research missions, jobs, tipping points, regional growth in emissions, and a fuller politics layer (votes, industries, campaign finance).
