// Game rules: budgets, building, negotiation, events and scores. No screen code here, so it can be tested with node.
// Every number comes from window.GAME_DATA: counted regional data, saved sources, and the game rules in
// game/data/game_parameters.json. The climate response comes from engine.js.
(function (root) {
  var SECTORS = ["power", "electrify", "industry"], BUILD = ["power", "electrify", "industry", "methane", "land"];
  var SPEND = ["power", "electrify", "industry", "methane", "land", "removal", "fair"];

  function Game(D, Engine) {
    this.D = D; this.R = D.rules; this.engine = new Engine(D);
    var regs = D.regions.regions, sum = function (k) { return regs.reduce(function (a, r) { return a + r[k]; }, 0); };
    var co2 = sum("co2_mt"), ch4 = sum("methane_mtco2e"), gdp = sum("gdp"), pop = sum("population");
    var landPos = regs.reduce(function (a, r) { return a + Math.max(r.land_co2_mt, 0); }, 0);
    var landW = regs.map(function (r) { return Math.max(r.land_co2_mt, 0) + 0.02 * landPos; }), landSum = landW.reduce(function (a, b) { return a + b; }, 0);
    this.ids = regs.map(function (r) { return r.id; });
    this.info = {};
    regs.forEach(function (r, i) {
      // w: the region's share of each world total. Countries only, so shipping and aviation fuel is spread pro rata.
      this.info[r.id] = { id: r.id, name: r.name, data: r, w: { co2: r.co2_mt / co2, methane: r.methane_mtco2e / ch4, land: landW[i] / landSum, gdp: r.gdp / gdp, pop: r.population / pop },
        rich: r.gdp_per_person > gdp / pop };
    }, this);
    this.worldGdpTn = D.regions.world.gdp / 1e12;
  }

  // ---- campaign state -------------------------------------------------------
  Game.prototype.newCampaign = function (opts) {
    var s = { v: 1, name: opts.name || "Our world", seed: opts.seed >>> 0, rng: opts.seed >>> 0, pot: opts.pot || "standard", events: opts.events !== false,
      round: 0, srm: 0, costMod: {}, regions: {}, history: [], notes: [] };
    this.ids.forEach(function (id) {
      s.regions[id] = { seat: (opts.seats && opts.seats[id]) || "steady", team: (opts.teams && opts.teams[id]) || "", prog: { power: 0, electrify: 0, industry: 0, methane: 0, land: 0 },
        lastStep: { power: 0, electrify: 0, industry: 0 }, removal: 0, support: this.R.support.start, cash: 0, pledge: null, nextLoss: 0, crunch: null,
        wellbeingSum: 0, coopSum: 0 };
    }, this);
    return s;
  };
  function rand(s) { s.rng = (s.rng + 0x6D2B79F5) >>> 0; var t = s.rng; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  function pick(s, arr, weights) {
    var tot = 0, i; for (i = 0; i < arr.length; i++) tot += weights ? weights[i] : 1;
    var x = rand(s) * tot; for (i = 0; i < arr.length; i++) { x -= weights ? weights[i] : 1; if (x <= 0) return arr[i]; }
    return arr[arr.length - 1];
  }
  Game.prototype.yearOf = function (round) { return this.R.first_year + this.R.round_years * round; };
  Game.prototype.finished = function (s) { return s.round >= this.R.rounds; };

  // ---- world totals and the climate ----------------------------------------
  Game.prototype.worldProgress = function (s, line) {
    var t = 0, key = SECTORS.indexOf(line) >= 0 ? "co2" : line;
    this.ids.forEach(function (id) { t += this.info[id].w[key] * s.regions[id].prog[line]; }, this); return t;
  };
  Game.prototype.worldRemoval = function (s) { var t = 0; this.ids.forEach(function (id) { t += s.regions[id].removal; }); return t; };
  Game.prototype.snapshot = function (s) {
    return { power: this.worldProgress(s, "power"), electrify: this.worldProgress(s, "electrify"), industry: this.worldProgress(s, "industry"),
      methane: this.worldProgress(s, "methane") * this.R.lines.methane.max_cut, land: this.worldProgress(s, "land"), removal: this.worldRemoval(s), srm: s.srm };
  };
  // Annual plan for the engine: what was done each round, then everything held as it stands. opts.srmStops: year reflection ends.
  Game.prototype.plan = function (s, opts) {
    var n = this.engine.n, ry = this.R.round_years, keys = ["power", "electrify", "industry", "methane", "land", "removal", "srm"], plan = {}, y0 = this.R.first_year;
    var snaps = [{ power: 0, electrify: 0, industry: 0, methane: 0, land: 0, removal: 0, srm: 0 }].concat(s.history.map(function (h) { return h.world; }));
    keys.forEach(function (k) {
      plan[k] = [];
      for (var i = 0; i < n; i++) {
        var r = Math.floor(i / ry), a = snaps[Math.min(r, snaps.length - 1)], b = snaps[Math.min(r + 1, snaps.length - 1)], v;
        if (k === "srm") v = b.srm; else v = a[k] + (b[k] - a[k]) * ((i % ry) + 1) / ry;   // building ramps across the round
        if (k === "srm" && opts && opts.srmStops && y0 + i >= opts.srmStops) v = 0;
        plan[k].push(v);
      }
    });
    return plan;
  };
  Game.prototype.climate = function (s, opts) { return this.engine.simulate(this.plan(s, opts)); };
  Game.prototype.tempAt = function (sim, year, p) { return sim.T[p || "p50"][year - sim.years[0]]; };

  // ---- money ----------------------------------------------------------------
  Game.prototype.costMult = function (s, line) {
    var L = this.R.lines[line], m = s.costMod[line] || 1;
    return m * Math.max(0.35, Math.pow(1 + this.worldProgress(s, line) / 0.15, -L.learning));   // the more the world has built, the cheaper the next step
  };
  Game.prototype.removalPrice = function (s) {     // dollars per tonne, falling from today's low-end price toward the projected range
    var S = this.D.sources, L = this.R.lines.removal, cum = 0;
    s.history.forEach(function (h) { cum += h.world.removal * 5; });
    return Math.max(S.removal_cost_future.low, S.dac_cost_today.low * Math.pow(1 + cum / L.learning_scale_gt, -L.learning)) * (s.costMod.removal || 1);
  };
  Game.prototype.damageShare = function (id, T) {
    var d = this.R.damage, x = Math.max(0, T - d.start_c); return Math.min(0.6, d.budget_loss_per_c2 * x * x * d.vulnerability[id]);
  };
  Game.prototype.supportFactor = function (sup) { var p = this.R.support; return Math.max(p.min_factor, Math.min(p.max_factor, sup / p.start)); };
  Game.prototype.budget = function (s, id, T) {
    var r = s.regions[id], inf = this.info[id], ry = this.R.round_years;
    var base = this.R.pot_share_of_output[s.pot] * this.worldGdpTn * inf.w.gdp * ry;
    var b = { base: base, support: base * (this.supportFactor(r.support) - 1), saving: 0, cash: r.cash };
    SECTORS.forEach(function (k) { b.saving += this.R.lines[k].saving_tn_per_year * ry * inf.w.co2 * r.prog[k]; }, this);
    b.damage = -(base * this.damageShare(id, T) + base * r.nextLoss);
    b.total = Math.max(0, b.base + b.support + b.saving + b.damage + b.cash);
    return b;
  };
  // What each line can absorb this round: its unit cost and its speed limit.
  Game.prototype.quote = function (s, id) {
    var r = s.regions[id], inf = this.info[id], R = this.R, q = {}, back = r.support < R.support.backlash_below ? 0.5 : 1;
    BUILD.forEach(function (k) {
      var L = R.lines[k], sector = SECTORS.indexOf(k) >= 0;
      var lim = sector ? Math.min(R.speed.max_step, Math.max(L.base_step, R.speed.growth * r.lastStep[k])) : L.base_step;
      lim *= back * (r.crunch === k ? 1 - R.events.crunch_cut : 1);
      lim = Math.max(0, Math.min(lim, 1 - r.prog[k]));
      var unit = L.world_cost_tn * inf.w[sector ? "co2" : k] * this.costMult(s, k);          // $ trillion to take this region from 0 to 1
      q[k] = { unit: unit, limit: lim, maxSpend: unit * lim };
    }, this);
    var Lr = R.lines.removal, capR = Math.max(Lr.first_step_gt, Lr.growth * r.removal), room = Math.max(0, Lr.world_cap_gt - (this.worldRemoval(s) - r.removal));
    capR = Math.min(capR, room);
    var unitR = this.removalPrice(s) * R.round_years / 1000;                                 // $ trillion per GtCO2-a-year, for one round
    q.removal = { unit: unitR, limit: capR, maxSpend: unitR * capR, price: this.removalPrice(s) };
    q.fair = { needPerPoint: R.lines.fair.need_tn_per_world_point * inf.w.co2 };
    return q;
  };
  Game.prototype.closed = function (steps) { var sh = this.D.parameters.ffi_sector_shares; return sh.power * steps.power + sh.electrify * steps.electrify + sh.industry * steps.industry; };
  Game.prototype.emptyDecision = function () { return { spend: { power: 0, electrify: 0, industry: 0, methane: 0, land: 0, removal: 0, fair: 0 }, give: {}, srm: 0, pledge: null, trust: null }; };

  // ---- stand-in teams -------------------------------------------------------
  Game.prototype.standIn = function (s, id, T) {
    var d = this.emptyDecision(), r = s.regions[id];
    if (r.seat === "idle") return d;
    var B = this.budget(s, id, T).total, q = this.quote(s, id), left = B, self = this;
    if (this.info[id].rich) {                                   // richer stand-ins send 8% to the region with the lowest income per person
      var poorest = this.ids.slice().sort(function (a, b) { return self.info[a].data.gdp_per_person - self.info[b].data.gdp_per_person; })[0];
      d.give[poorest] = 0.08 * B; left -= d.give[poorest];
    }
    var steps = { power: 0, electrify: 0, industry: 0 };
    ["methane", "power", "electrify", "land", "industry"].forEach(function (k) {
      var x = Math.min(left * 0.6, q[k].maxSpend); d.spend[k] = x; left -= x; if (steps[k] !== undefined) steps[k] = x / q[k].unit;
    });
    d.spend.fair = Math.min(left, q.fair.needPerPoint * this.closed(steps)); left -= d.spend.fair;
    var top = Math.min(left, q.power.maxSpend - d.spend.power); d.spend.power += top; left -= top;
    if (this.worldProgress(s, "power") > 0.6) d.spend.removal = Math.min(left * 0.5, q.removal.maxSpend);
    var planned = 0; ["power", "electrify", "industry", "methane", "land", "removal"].forEach(function (k) { planned += d.spend[k]; });
    d.pledge = planned > 0.02 * B ? { cut: 0.5 * planned } : null;   // stand-ins promise half of what they are doing now
    return d;
  };

  // ---- one round ------------------------------------------------------------
  Game.prototype.resolve = function (s, decisions) {
    var self = this, R = this.R, ids = this.ids, simNow = this.climate(s), year = this.yearOf(s.round), T0 = this.tempAt(simNow, year);
    var rec = { round: s.round, from: year, to: year + R.round_years - 1, regions: {}, events: [] }, dec = {}, bud = {}, received = {};
    ids.forEach(function (id) {
      dec[id] = s.regions[id].seat === "team" ? (decisions[id] || self.emptyDecision()) : self.standIn(s, id, T0);
      bud[id] = self.budget(s, id, T0); received[id] = 0;
    });
    // 1. Every team's wishes are cut back to fit its budget, then gifts move.
    var given = {}, want = {};
    ids.forEach(function (id) {
      var d = dec[id], tot = 0; SPEND.forEach(function (k) { d.spend[k] = Math.max(0, +d.spend[k] || 0); tot += d.spend[k]; });
      given[id] = 0; ids.forEach(function (o) { if (o !== id && d.give[o] > 0) { tot += d.give[o]; } });
      var f = tot > bud[id].total && tot > 0 ? bud[id].total / tot : 1; want[id] = {};
      SPEND.forEach(function (k) { want[id][k] = d.spend[k] * f; });
      ids.forEach(function (o) { if (o !== id && d.give[o] > 0) { var g = d.give[o] * f; given[id] += g; received[o] += g; } });
    });
    // 2. Building. Gifts received this round arrive as cash for the next one.
    var trustVotes = {}; ids.forEach(function (id) { trustVotes[id] = 0; });
    ids.forEach(function (id) { var t = dec[id].trust; if (!t && s.regions[id].seat !== "team") { t = ids.filter(function (o) { return o !== id; }).sort(function (a, b) { return given[b] / bud[b].base - given[a] / bud[a].base; })[0]; } if (t && t !== id) trustVotes[t]++; });
    ids.forEach(function (id) {
      var r = s.regions[id], q = self.quote(s, id), w = want[id], spent = 0, steps = {}, out = { budget: bud[id], spend: {}, steps: steps };
      BUILD.forEach(function (k) {
        var x = Math.min(w[k], q[k].maxSpend), step = q[k].unit > 0 ? x / q[k].unit : 0;
        steps[k] = step; out.spend[k] = x; spent += x;
      });
      var xr = Math.min(w.removal, q.removal.maxSpend); out.spend.removal = xr; spent += xr; out.removal = q.removal.unit > 0 ? xr / q.removal.unit : 0;
      var closed = self.closed(steps), need = q.fair.needPerPoint * closed, cover = need > 0 ? Math.min(1, w.fair / need) : 1;
      out.spend.fair = w.fair; spent += w.fair; out.fairNeed = need; out.fairCover = cover;
      var P = R.support, extra = Math.max(0, w.fair - need) / Math.max(bud[id].base, 1e-9);
      var dSup = -P.loss_per_point_closed * closed * (1 - cover) + 30 * closed * cover + Math.min(8, 80 * extra) + P.drift * (P.rest - r.support);
      out.supportBefore = r.support; out.given = given[id]; out.received = received[id];
      out.kept = r.pledge ? (spent - w.fair >= r.pledge.cut * 0.999 && given[id] >= (r.pledge.give || 0) * 0.999) : null;
      out.pledged = r.pledge; out.trustVotes = trustVotes[id]; out.srmVote = dec[id].srm || 0;
      rec.regions[id] = out;
      BUILD.forEach(function (k) { r.prog[k] = Math.min(1, r.prog[k] + steps[k]); });
      SECTORS.forEach(function (k) { r.lastStep[k] = steps[k] > 0 ? steps[k] : r.lastStep[k] * R.speed.idle_decay; });
      r.removal = out.removal; r.support = Math.max(0, Math.min(100, r.support + dSup));
      r.cash = (r.seat === 'idle' ? 0 : bud[id].total - spent - given[id]) + received[id]; r.pledge = dec[id].pledge; r.nextLoss = 0; r.crunch = null;
    });
    // 3. Sunlight reflection: the level half the teams or more will back (the median vote), rising at most one step a round.
    var L = R.lines.srm, votes = ids.map(function (id) { return dec[id].srm || 0; }).sort(function (a, b) { return a - b; });
    var level = Math.min(votes[Math.floor((votes.length - 1) / 2)], s.srm + L.max_rise_per_round, L.max_wm2);
    var backers = ids.filter(function (id) { return (dec[id].srm || 0) >= level && level > 0; }), bw = 0;
    backers.forEach(function (id) { bw += self.info[id].w.gdp; });
    backers.forEach(function (id) { var c = level * L.cost_tn_per_wm2_round * self.info[id].w.gdp / bw; s.regions[id].cash -= c; rec.regions[id].srmPaid = c; });
    rec.srmBefore = s.srm; s.srm = level;
    rec.world = this.snapshot(s);
    s.history.push(rec); s.round++;
    // 4. The climate answers.
    var sim = this.climate(s), yEnd = this.yearOf(s.round), T = this.tempAt(sim, yEnd);
    rec.T = { before: T0, mid: T, low: this.tempAt(sim, yEnd, "p5"), high: this.tempAt(sim, yEnd, "p95") }; rec.co2ppm = sim.co2ppm[yEnd - sim.years[0]];
    // 5. Events for the years ahead (game events, drawn from a seeded deck).
    if (s.events && !this.finished(s)) {
      var E = R.events, vul = ids.map(function (id) { return R.damage.vulnerability[id]; });
      if (rand(s) < Math.min(0.9, E.weather_base + E.weather_per_c * Math.max(0, T - R.damage.start_c))) {
        var hit = pick(s, ids, vul), kind = pick(s, ["heatwave", "flood", "drought", "wildfire season", "storm season"]);
        s.regions[hit].nextLoss += E.weather_loss; ids.forEach(function (id) { s.regions[id].support = Math.min(100, s.regions[id].support + 3); });
        rec.events.push({ type: "weather", region: hit, kind: kind });
      }
      var x = rand(s);
      if (x < 0.3) { var er = pick(s, ids), sw = (rand(s) < 0.5 ? -1 : 1) * E.election_swing; s.regions[er].support = Math.max(0, Math.min(100, s.regions[er].support + sw)); rec.events.push({ type: "election", region: er, swing: sw }); }
      else if (x < 0.45) { var bl = pick(s, ["power", "electrify", "industry", "removal"]); s.costMod[bl] = (s.costMod[bl] || 1) * (1 - E.breakthrough_cut); rec.events.push({ type: "breakthrough", line: bl }); }
      else if (x < 0.6) { var cr = pick(s, ids), cl = pick(s, SECTORS); s.regions[cr].crunch = cl; rec.events.push({ type: "crunch", region: cr, line: cl }); }
    }
    // 6. Scores.
    var W = R.score, n = ids.length;
    ids.forEach(function (id) {
      var r = s.regions[id], o = rec.regions[id], mc = self.D.parameters.max_sector_cut;
      var health = self.closed(r.prog), dmg = 1 - Math.min(1, self.damageShare(id, T) / 0.25);
      o.wellbeing = 100 * (W.health * health + W.damage * dmg + W.support * r.support / 100);
      var spentAll = 0; SPEND.forEach(function (k) { spentAll += o.spend[k]; });
      // Sharing is judged against means: richer regions on what they give, the others on putting what they have to work.
      var gen = self.info[id].rich ? Math.min(1, o.given / (0.15 * o.budget.base)) : Math.min(1, (spentAll + o.given) / Math.max(o.budget.total, 1e-9));
      o.coop = ((o.kept === null ? 0.5 : (o.kept ? 1 : 0)) + gen + o.trustVotes / (n - 1) * 2) / 3; o.coop = Math.min(1, o.coop);
      o.supportAfter = r.support; o.airCut = health * mc;
      r.wellbeingSum += o.wellbeing; r.coopSum += o.coop;
    });
    return rec;
  };

  // ---- boards and summaries -------------------------------------------------
  Game.prototype.teamBoard = function (s) {
    var self = this, n = Math.max(1, s.history.length), f = this.R.score.cooperation_floor;
    return this.ids.map(function (id) {
      var r = s.regions[id], w = r.wellbeingSum / n, c = r.coopSum / n;
      return { id: id, name: self.info[id].name, team: r.team, seat: r.seat, wellbeing: w, coop: c, score: s.history.length ? w * (f + (1 - f) * c) : 0 };
    }).sort(function (a, b) { return b.score - a.score; });
  };
  // Clean-air life-years gained so far, world total. Same method and sources as the model prototype.
  Game.prototype.lifeYears = function (s) {
    var S = this.D.sources, sim = this.climate(s), ypd = S.air_pollution_all_yll_2015.value / S.air_pollution_all_deaths_2015.value, d = S.air_pollution_fossil_deaths, sum = 0;
    for (var i = 0; i < s.round * this.R.round_years; i++) sum += sim.cut[i];
    return { mid: d.value * ypd * sum, low: d.low * ypd * sum, high: d.high * ypd * sum };
  };
  Game.prototype.worldResult = function (s) {
    var sim = this.climate(s), stop = this.climate(s, { srmStops: 2101 }), ip = 0, T = sim.T.p50, self = this;
    for (var i = 0; i <= 2100 - sim.years[0]; i++) if (T[i] > T[ip]) ip = i;
    var at = function (m, y) { return { mid: self.tempAt(m, y), low: self.tempAt(m, y, "p5"), high: self.tempAt(m, y, "p95") }; };
    var base = this.D.emulator.baseline, off = sim.years[0] - base.T_years[0];
    return { peak: { year: sim.years[ip], mid: T[ip] }, y2100: at(sim, 2100), y2200: at(sim, 2200), y2200ifReflectionStops: s.srm > 0 ? at(stop, 2200) : null, y2150ifReflectionStops: s.srm > 0 ? at(stop, 2150) : null,
      baseline2100: base.T.p50[2100 - base.T_years[0]], baselineNow: base.T.p50[off], lifeYears: this.lifeYears(s), co2ppm2100: sim.co2ppm[2100 - sim.years[0]], baseCo2ppm2100: base.co2_ppm[2100 - sim.years[0]] };
  };
  root.CooldownGame = Game; Game.SPEND = SPEND; Game.BUILD = BUILD; Game.SECTORS = SECTORS;
  if (typeof module !== "undefined") module.exports = Game;
})(typeof window !== "undefined" ? window : globalThis);
