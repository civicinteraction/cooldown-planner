# Energy plan builder (prototype, phase 1)

Write a year-by-year plan to build clean electricity, and see what was asked for, what got built, and which limit held the rest back.

Status: first prototype of phase 1 of the [design](https://claude.ai/artifact/LoV85f31gb4X3RKHnyfMDn). Electricity only, two countries (United States and India), nine lever cards. No figure has been checked by a person against its primary source, and many inputs are placeholders.

## What it does

A plan is a small text file: a dated list of actions (lever, country, first year, last year, amount per year), in priority order. The engine steps one year at a time from 2026 to 2050. Each year it:

1. finishes projects that were already under way before the plan (taken as the 2025 pace, continued for one lead time);
2. delivers what the plan's earlier starts have turned into after their lead time, in the plan's own order, up to the tightest limit;
3. logs what was asked, what was delivered, and which limit cut the difference (the pinch point);
4. balances the year's electricity and counts money, workers, land, grid room and CO2.

Limits: lead time, room on the grid, trained workers, the record of how fast yearly building has grown, and a money or land budget if the user sets one. Rule levers (connection reform, permitting reform) build nothing; they shorten a lead time on other cards.

Every plan runs three times, at the harder, middle and easier end of each input range. The same plan always gives the same result.

## Rules it follows

- Every number the engine reads is computed by `scripts/build_data.py` from `sources/figures.json` and `sources/owid_energy_extract.csv`. None is typed into a card.
- Every value is labeled counted, modeled or assumed, names its sources, and says how it was computed. Every saved figure says who counted or modeled it, when, and what it does not settle. `validate.js` enforces this.
- The scorecard has many lines and no total. Nothing prints a verdict on a plan.
- Assumed values are placeholders, marked as such on the page. Tuning has to come from better sources, not from adjusting numbers until plans look right.

## Layout

    sources/figures.json            published figures, each with source, date, quote and what it leaves open
    sources/owid_energy_extract.csv electricity by source for the two countries (Ember via Our World in Data)
    cards_text.json                 the words on each lever card
    scripts/build_data.py           computes every engine value from the sources
    data/data.json                  what the engine reads (generated)
    plans/*.json                    three starter plans
    web/engine.js                   the engine (Node and browser)
    web/index.html, web/app.js      the page; web/data.js is generated
    cli.js                          run a plan from the command line
    validate.js                     card validator
    test/engine.test.js             engine tests

## Run it

    python3 planbuilder/scripts/build_data.py        # rebuild data.json and web/data.js from the sources
    node planbuilder/validate.js                     # check every value names its basis and source
    node --test planbuilder/test/engine.test.js      # engine tests
    node planbuilder/cli.js planbuilder/plans/lines-first.json --log

Then open `planbuilder/web/index.html`. No install step; Python 3 and Node 18 or later.

## The engine's simplifications

- **Energy.** No hour-by-hour or seasonal model. Wind and solar count as used up to an assumed share of demand (30%, 40%, 50%) plus what batteries shift; the rest counts as wasted. Other clean supply stays at its 2025 level.
- **Demand** grows at its past rate. Electric vehicles, heat pumps, industry and data centers are not added.
- **Fossil plants.** Coal and gas fill what clean supply does not, up to today's fleets. Demand beyond that is reported on its own line and counted as fossil generation at the 2025 mix. No new fossil plants, no retirements from age.
- **Grid room.** The existing grid is assumed to connect 50%, 75% or 100% of the 2025 amount of large wind and solar each year; finished long-distance lines add more. This assumption decides when lines start to matter and is the least certain number in the engine.
- **Workers.** One pool per country, starting at what the 2025 additions took according to the cards' job factors (Australian survey factors, used as a stand-in). Line workers and factory jobs are not counted.
- **Money.** Cost per unit held flat to 2050, counted in the year a project is finished. One pot per country. No running costs, interest, or split between public and private money.
- **Land.** Solar counts the fenced site; wind counts roads and pads. Line rights-of-way are missing, and land is not sorted by kind.
- **Build-rate record.** Yearly additions of a lever cannot exceed the most it has ever built in a year times a growth rate taken from the record, unless the "beyond the record" switch is on. This stands in for factory and supply-chain limits.

## Known gaps

Placeholders with no source: training cost per person, the grid's background room, the share of demand wind and solar can serve without storage, battery cycling, gas fleet ceiling, India's starting battery pace, two exchange rates, US plant heat rates (recalled). India's fuel bill is not computed. Materials, factories, revenue, debt, the people layer, climate and health results, and the remaining 40 levers and five regions of the design are not built. Sources were read by an automated reader on December 18, 2026; some links on the cards were not opened, and no organization linked has had a funder check.

## Yearly ceilings and the multiyear view (US solar, onshore wind, grid batteries)

A second page, `web/ceilings.html`, built from the design sections "The yearly ceiling on each lever" and "Planning backward from a target year".

- Three levers share pools (grid connection, transformers, workers); each also has its own stages (consent, cell or module supply). Levers draw from the shared pools in a priority order the user can change, so easing one lever's pinch can move another's. The order is a modeling choice, not a finding. Stage multiples above the counted 2025 floor are labeled placeholders, editable on the page.
- Each stage (grid connection, local consent, transformers, workers, module factories) has a capacity in GW a year. The ceiling for a year is the smallest. A stage rises only when an easing action in the plan has landed (start year plus lead time).
- Counted lower bound: the 2025 additions (28.6 GW AC, Berkeley Lab) are the most that got through every stage, so connection is carried at exactly that and the other stages at least that. How far above is a marked placeholder (consent 1.25, transformers 1.30, workers 1.50 times; editable on the page). Module factories use the counted world capacity-to-shipments ratio, applied to the US as a stand-in.
- Effect sizes are computed from sourced ratios where a source exists (5.1 vs 4 years wait, 4 vs 2 years approval, 914 vs 566 GVA transformers, jobs per GW). Several lead times and one cap are placeholders, marked assumed. Costs are shown only where a figure was found.
- Forward mode: sliders at marked years (2027, 2029, 2031, 2036, plus any year) stop at the ceiling. Backward mode: a target year and amount give the easing actions that must start, and those that would have had to start before 2027 (too late, arithmetic only).

    python3 planbuilder/scripts/build_ceilings.py     # data/ceilings.json and web/ceilings-data.js
    node --test planbuilder/test/ceilings.test.js
    python3 -m http.server -d planbuilder/web         # then open /ceilings.html

Not in it: buyers and money, midday-power value, tariffs, individual projects, other regions and levers, other users of the shared pools (you set their share). Stage figures were read by an automated reader on December 19, 2026; none is person-checked.
