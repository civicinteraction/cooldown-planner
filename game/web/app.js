// Screen code for The World Table. All numbers come from game.js / engine.js / data.js.
(function () {
  var D = window.GAME_DATA, G = new window.CooldownGame(D, window.ClimateEngine), app = document.getElementById("app");
  var KEY = "world-table-v1", S = null, draft = {}, tab = "world", mem = null;
  var LINES = D.rules.lines, V = D.emulator.validation;

  // ---- small helpers --------------------------------------------------------
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function tn(x) { var a = Math.abs(x) < 0.005 ? 0 : Math.abs(x); return (x < -0.005 ? "-$" : "$") + (a >= 10 ? a.toFixed(1) : a.toFixed(2)) + " tn"; }
  function deg(x) { return x.toFixed(2) + "°C"; }
  function pct(x) { return Math.round(x * 100) + "%"; }
  function tag(kind, title) { return '<span class="tag" title="' + esc(title || "") + '">' + kind + "</span>"; }
  var MODELED = "Modeled. FaIR " + D.fair.version + " (calibration " + D.fair.calibration + ", baseline scenario " + D.fair.baseline + ") plus this game's emulator of it. See About the numbers.";
  var RULE = "Game rule: a design choice that shapes play, not a measurement or a forecast.";
  function store(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEY)); localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { if (v === undefined) return mem; mem = v; } }
  function save() { store({ state: S, draft: draft }); }
  function label(id) { var r = S.regions[id]; return esc(G.info[id].name) + (r.team ? " (" + esc(r.team) + ")" : ""); }
  function teams() { return G.ids.filter(function (id) { return S.regions[id].seat === "team"; }); }

  var QUESTIONS = [
    "Before any money moves: what would a good year 2100 look like to you? Write down the temperature your team hopes for, and why.",
    "Which line did your team argue about most, and what was the disagreement really about?",
    "Who at this table has the most to lose from a slow start? Who has the most to lose from a fast one?",
    "A region with little money asked for help, or did not. What made giving easy or hard this round?",
    "Some early cuts cleaned the air before they cooled the planet. How do you explain to your people a policy whose first effect looks like the wrong one?",
    "What did you promise last round? Did you keep it? What does a broken promise cost at this table?",
    "Sunlight reflection is cheap and fast, and it has to be kept up for as long as the gases remain. Who should get to decide whether the world uses it?",
    "Look at the scores. Is the leading team winning because of something it did, or because of where it started?",
    "A weather event hit one region. Did the table treat it as that region's problem or everyone's?",
    "Halfway. If you could send one sentence back to your team in round one, what would it say?",
    "Carbon removal is now on the table. Is paying to take carbon out later a fair trade for emitting it now? For whom?",
    "Which real country or community do you find yourself thinking about most while playing your region?",
    "What has this table done that you did not expect people could agree on?",
    "What is still unfinished? What would the people of 2100 ask you to do in your last round?",
    "The campaign is over and the thermometer keeps moving. What in your real life looks different after fifteen rounds?"
  ];

  // ---- chart ----------------------------------------------------------------
  function chart(sim, yearNow) {
    var b = D.emulator.baseline, W = 960, H = 380, m = { l: 46, r: 150, t: 16, b: 34 }, x0 = 2000, x1 = 2200, y0 = 0, y1 = 4;
    var X = function (y) { return m.l + (y - x0) / (x1 - x0) * (W - m.l - m.r); }, Y = function (t) { return H - m.b - (Math.min(y1, Math.max(y0, t)) - y0) / (y1 - y0) * (H - m.t - m.b); };
    var hist = function (p) { return b.T_years.map(function (y, i) { return [y, b.T[p][i]]; }).filter(function (d) { return d[0] <= sim.years[0]; }); };
    var world = function (p) { return hist(p).concat(sim.years.slice(1).map(function (y, i) { return [y, sim.T[p][i + 1]]; })); };
    var path = function (pts) { return pts.map(function (d, i) { return (i ? "L" : "M") + X(d[0]).toFixed(1) + " " + Y(d[1]).toFixed(1); }).join(""); };
    var mid = world("p50"), lo = world("p5"), hi = world("p95"), base = b.T_years.map(function (y, i) { return [y, b.T.p50[i]]; });
    var band = path(hi) + path(lo.slice().reverse()).replace("M", "L") + "Z";
    var s = '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Global temperature above the 1850 to 1900 average, 2000 to 2200: this world compared with current policies">';
    for (var t = 0; t <= 4; t++) s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(t) + '" y2="' + Y(t) + '" stroke="#e6e4dd"/><text x="' + (m.l - 8) + '" y="' + (Y(t) + 4) + '" text-anchor="end" font-size="12" fill="#5c5c5c">' + t + "°C</text>";
    for (var y = 2000; y <= 2200; y += 50) s += '<text x="' + X(y) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="12" fill="#5c5c5c">' + y + "</text>";
    s += '<line x1="' + X(2100) + '" x2="' + X(2100) + '" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#c9c7bf" stroke-dasharray="2 4"/><text x="' + (X(2100) + 5) + '" y="' + (m.t + 11) + '" font-size="11" fill="#5c5c5c">campaign ends</text>';
    s += '<path d="' + band + '" fill="#d6e6fa" opacity=".7"/>';
    s += '<path d="' + path(base) + '" fill="none" stroke="#8a8a8a" stroke-width="2"/>';
    s += '<path d="' + path(mid.filter(function (d) { return d[0] <= yearNow; })) + '" fill="none" stroke="#257de0" stroke-width="2.5"/>';
    s += '<path d="' + path(mid.filter(function (d) { return d[0] >= yearNow; })) + '" fill="none" stroke="#257de0" stroke-width="2.5" stroke-dasharray="6 5"/>';
    s += '<circle cx="' + X(yearNow) + '" cy="' + Y(mid[yearNow - x0][1]) + '" r="5" fill="#257de0" stroke="#fff" stroke-width="2"/>';
    var eb = base[base.length - 1][1], ew = mid[mid.length - 1][1], yb = Y(eb), yw = Y(ew); if (Math.abs(yb - yw) < 30) { if (yb < yw) { yb -= 15; yw += 15; } else { yb += 15; yw -= 15; } }
    s += '<text x="' + (W - m.r + 8) + '" y="' + (yb + 4) + '" font-size="13" fill="#191919">Current policies</text>';
    s += '<text x="' + (W - m.r + 8) + '" y="' + (yw - 3) + '" font-size="13" fill="#191919" font-weight="600">This world</text><text x="' + (W - m.r + 8) + '" y="' + (yw + 13) + '" font-size="11" fill="#5c5c5c">dashed: if all holds</text>';
    s += '<line id="xh" y1="' + m.t + '" y2="' + (H - m.b) + '" stroke="#191919" stroke-width="1" opacity="0"/><rect id="hit" x="' + m.l + '" y="' + m.t + '" width="' + (W - m.l - m.r) + '" height="' + (H - m.t - m.b) + '" fill="transparent"/></svg><div id="tip"></div>';
    return { html: s, bind: function (el) {
      var svg = el.querySelector("svg"), tip = el.querySelector("#tip"), xh = el.querySelector("#xh");
      el.querySelector("#hit").addEventListener("pointermove", function (ev) {
        var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W, yr = Math.round(x0 + (px - m.l) / (W - m.l - m.r) * (x1 - x0)); yr = Math.max(x0, Math.min(x1, yr));
        var i = yr - x0; xh.setAttribute("x1", X(yr)); xh.setAttribute("x2", X(yr)); xh.setAttribute("opacity", ".35");
        tip.innerHTML = "<b>" + yr + "</b><br>This world: " + deg(mid[i][1]) + "<br><span class='note'>range " + lo[i][1].toFixed(2) + " to " + hi[i][1].toFixed(2) + "</span><br>Current policies: " + deg(base[i][1]);
        tip.style.display = "block"; tip.style.left = Math.min(r.width - 190, (X(yr) / W) * r.width + 12) + "px"; tip.style.top = "20px";
      });
      el.querySelector("#hit").addEventListener("pointerleave", function () { tip.style.display = "none"; xh.setAttribute("opacity", "0"); });
    } };
  }

  // ---- setup screen ---------------------------------------------------------
  function setup() {
    var saved = store(), src = D.regions.source, h = "";
    h += '<div class="card"><h2>Set the table</h2><p>Give each group of countries to a team, or leave it to a stand-in. One team is enough to try the game. A full room uses all seven. A round is one session of 45 to 60 minutes.</p>';
    h += "<table><tr><th>Region</th><th class='n'>Share of world CO2" + tag("counted", "From fossil fuels and industry, " + src.years.co2 + ". " + src.who + ".") + "</th><th class='n'>Share of people</th><th class='n'>Share of output</th><th class='n'>CO2 per person</th><th>Seat</th><th>Team name</th></tr>";
    G.ids.forEach(function (id, i) {
      var r = G.info[id].data;
      h += "<tr><td><b>" + esc(r.name) + "</b>" + (r.countries > 1 ? "<div class='note'>" + r.countries + " countries, largest emitters: " + esc(r.largest.slice(0, 4).join(", ")) + "</div>" : "") + "</td><td class='n'>" + pct(r.co2_share) + "</td><td class='n'>" + pct(r.population_share) + "</td><td class='n'>" + pct(r.gdp_share) + "</td><td class='n'>" + r.co2_per_person_t.toFixed(1) + " t</td>";
      h += "<td><select data-seat='" + id + "' aria-label='Seat for " + esc(r.name) + "'><option value='team'" + (i === 0 ? " selected" : "") + ">A team plays</option><option value='steady'" + (i ? " selected" : "") + ">Stand-in: steady effort</option><option value='idle'>Stand-in: does nothing new</option></select></td><td><input type='text' data-team='" + id + "' placeholder='optional' aria-label='Team name for " + esc(r.name) + "'></td></tr>";
    });
    h += "</table><p class='note'>" + esc(src.who) + ". Emissions and population " + src.years.co2 + ", output " + src.years.gdp + ". What it does not settle: " + esc(src.does_not_settle) + "</p>";
    h += "<div class='row' style='margin-top:12px'><label>World name<br><input type='text' id='wname' value='Our world'></label><label>Money each round" + tag("game rule", RULE) + "<br><select id='pot'><option value='hard'>1% of output (harder)</option><option value='standard' selected>2% of output</option><option value='generous'>3% of output (easier)</option></select></label><label>Events<br><select id='ev'><option value='1'>On: weather, elections, technology</option><option value='0'>Off: calm world</option></select></label><label>Deck number<br><input type='number' id='seed' value='" + (Math.floor(Math.random() * 9000) + 1000) + "'></label></div>";
    h += "<p style='margin-top:14px'><button class='primary' id='start'>Start the campaign</button> " + (saved && saved.state ? "<button id='resume'>Resume “" + esc(saved.state.name) + "”, round " + Math.min(saved.state.round + 1, D.rules.rounds) + "</button> " : "") + "<label class='note'>or load a saved campaign file <input type='file' id='load' accept='.json'></label></p><details><summary class='note'>Or paste a saved campaign</summary><textarea id='paste' placeholder='Paste the campaign text here'></textarea><p><button id='pasteGo'>Load pasted campaign</button></p></details></div>";
    app.innerHTML = h;
    document.getElementById("start").onclick = function () {
      var seats = {}, names = {};
      app.querySelectorAll("[data-seat]").forEach(function (e) { seats[e.dataset.seat] = e.value; }); app.querySelectorAll("[data-team]").forEach(function (e) { names[e.dataset.team] = e.value.trim(); });
      S = G.newCampaign({ name: document.getElementById("wname").value.trim() || "Our world", seed: +document.getElementById("seed").value || 1, pot: document.getElementById("pot").value, events: document.getElementById("ev").value === "1", seats: seats, teams: names });
      draft = {}; tab = "world"; save(); render();
    };
    if (saved && saved.state) document.getElementById("resume").onclick = function () { S = saved.state; draft = saved.draft || {}; render(); };
    document.getElementById("load").onchange = function (ev) { var f = new FileReader(); f.onload = function () { loadText(f.result); }; f.readAsText(ev.target.files[0]); };
    document.getElementById("pasteGo").onclick = function () { loadText(document.getElementById("paste").value); };
  }
  function loadText(t) { try { var o = JSON.parse(t); if (o.state && o.state.v === 1) { S = o.state; draft = o.draft || {}; save(); render(); return; } } catch (e) {} alertBox("That is not a saved campaign."); }
  var FRAMED = false; try { FRAMED = window.self !== window.top; } catch (e) { FRAMED = true; }
  function copyText(txt, btn, ta) { ta.style.display = "block"; ta.value = txt; ta.select(); var ok = function () { btn.textContent = "Copied"; }, fb = function () { try { document.execCommand("copy"); ok(); } catch (e) {} }; try { navigator.clipboard.writeText(txt).then(ok, fb); } catch (e) { fb(); } }
  function alertBox(t) { var d = document.createElement("p"); d.className = "warn"; d.textContent = t; app.prepend(d); }

  // ---- play screen ----------------------------------------------------------
  function render() {
    if (!S) return setup();
    var done = G.finished(S), sim = G.climate(S), yNow = Math.min(2100, G.yearOf(S.round)), Tn = G.tempAt(sim, yNow), w = G.worldResult(S), h = "";
    h += '<div class="card"><div class="row">';
    h += '<div class="stat"><span>' + esc(S.name) + "</span><b>" + (done ? "Campaign complete" : "Round " + (S.round + 1) + " of " + D.rules.rounds) + "</b><span>" + (done ? "2026 to 2100 played" : "deciding " + yNow + " to " + (yNow + 4)) + "</span></div>";
    h += '<div class="stat"><span>Warming in ' + yNow + tag("modeled", MODELED) + "</span><b>" + deg(Tn) + "</b><span>range " + G.tempAt(sim, yNow, "p5").toFixed(2) + " to " + G.tempAt(sim, yNow, "p95").toFixed(2) + ", above 1850 to 1900</span></div>";
    h += '<div class="stat"><span>' + (done ? "Warming in 2100" : "2100 if everything holds from here") + tag("modeled", MODELED) + "</span><b>" + deg(w.y2100.mid) + "</b><span>range " + w.y2100.low.toFixed(2) + " to " + w.y2100.high.toFixed(2) + "; current policies " + deg(w.baseline2100) + "</span></div>";
    h += "</div><div id='chart'></div><p class='note'>Shaded: the 5th to 95th percentile of the model's range. Typical difference between the game's engine and FaIR on plans it was not fitted to: " + V.p50.held_out_to_2100.rms + "°C; largest seen: " + V.p50.held_out_to_2100.max_abs + "°C (central line, to 2100, " + V.runs.held_out + " test plans).</p></div>";
    h += '<div class="tabs" role="tablist">' + [["world", done ? "The ending" : "World news"]].concat(done ? [] : teams().map(function (id) { return [id, label(id)]; })).concat([["scores", "Scores"], ["log", "Logbook"], ["about", "About the numbers"]]).map(function (t) { return '<button role="tab" aria-selected="' + (tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + "</button>"; }).join("") + "</div>";
    h += '<div id="pane"></div>';
    app.innerHTML = h;
    var c = chart(sim, yNow), el = document.getElementById("chart"); el.innerHTML = c.html; c.bind(el);
    app.querySelectorAll("[data-tab]").forEach(function (b) { b.onclick = function () { tab = b.dataset.tab; render(); }; });
    var pane = document.getElementById("pane");
    if (tab === "world") worldPane(pane, w, Tn); else if (tab === "scores") scoresPane(pane, w); else if (tab === "log") logPane(pane); else if (tab === "about") aboutPane(pane); else teamPane(pane, tab, Tn);
  }

  function progressRows() {
    var s = G.snapshot(S), rows = [["Clean electricity", s.power], ["Electric transport and buildings", s.electrify], ["Clean industry", s.industry], ["Methane cut (of a possible " + pct(LINES.methane.max_cut) + ")", s.methane / LINES.methane.max_cut], ["Forests and land", s.land], ["Carbon removal (of " + LINES.removal.world_cap_gt + " Gt a year)", s.removal / LINES.removal.world_cap_gt], ["Sunlight reflection (of " + LINES.srm.max_wm2 + " W/m²)", s.srm / LINES.srm.max_wm2]];
    return "<table>" + rows.map(function (r) { return "<tr><td style='width:45%'>" + r[0] + "</td><td><div class='bar'><i style='width:" + (r[1] * 100).toFixed(1) + "%'></i></div></td><td class='n' style='width:60px'>" + pct(r[1]) + "</td></tr>"; }).join("") + "</table>";
  }
  function eventText(e) {
    if (e.type === "weather") return "A severe " + e.kind + " strikes " + G.info[e.region].name + ". It loses " + pct(D.rules.events.weather_loss) + " of its base budget next round, and public support for action rises a little everywhere.";
    if (e.type === "election") return "An election in " + G.info[e.region].name + " moves public support for climate spending " + (e.swing > 0 ? "up" : "down") + " by " + Math.abs(e.swing) + " points.";
    if (e.type === "breakthrough") return "A technology break: " + LINES[e.line].name.toLowerCase() + " now costs " + pct(D.rules.events.breakthrough_cut) + " less for everyone.";
    return "A supply crunch: " + G.info[e.region].name + " can build " + LINES[e.line].name.toLowerCase() + " only " + pct(1 - D.rules.events.crunch_cut) + " as fast next round.";
  }
  function worldPane(pane, w, Tn) {
    var h = "", last = S.history[S.history.length - 1], done = G.finished(S);
    if (done) h += endingHtml(w);
    if (last) {
      h += "<div class='card'><h2>" + last.from + " to " + last.to + ": what happened</h2><p>The world warmed from " + deg(last.T.before) + " to " + deg(last.T.mid) + tag("modeled", MODELED) + ". CO2 in the air: " + Math.round(last.co2ppm) + " parts per million.</p>";
      if (last.world.srm > 0 || last.srmBefore > 0) h += "<p>Sunlight reflection is at " + last.world.srm.toFixed(2) + " W/m²" + (last.world.srm < last.srmBefore ? ", down from " + last.srmBefore.toFixed(2) + ". The heat it was holding back returns within a few years." : ".") + " It does not lower CO2, so the ocean keeps acidifying.</p>";
      if (last.events.length) h += "<h3>Events" + tag("game event", "Drawn from a seeded deck. Weather events get likelier as the world warms. Not a forecast.") + "</h3><ul>" + last.events.map(function (e) { return "<li>" + eventText(e) + "</li>"; }).join("") + "</ul>";
      h += "<h3>What each region did</h3><table><tr><th>Region</th><th class='n'>Spent on cutting and removing</th><th class='n'>Fair-transition</th><th class='n'>Gave</th><th class='n'>Received</th><th>Pledge</th><th class='n'>Support</th></tr>";
      G.ids.forEach(function (id) { var o = last.regions[id], cut = 0; ["power", "electrify", "industry", "methane", "land", "removal"].forEach(function (k) { cut += o.spend[k]; });
        h += "<tr><td>" + label(id) + "</td><td class='n'>" + tn(cut) + "</td><td class='n'>" + tn(o.spend.fair) + (o.fairNeed > 0 ? " <span class='note'>(" + pct(o.fairCover) + " of need)</span>" : "") + "</td><td class='n'>" + tn(o.given) + "</td><td class='n'>" + tn(o.received) + "</td><td>" + (o.kept === null ? "none made" : o.kept ? "kept" : "not kept") + "</td><td class='n'>" + Math.round(o.supportBefore) + " → " + Math.round(o.supportAfter) + "</td></tr>"; });
      h += "</table></div>";
    } else h += "<div class='card'><h2>2026: where the world stands</h2><p>The world has warmed " + deg(Tn) + " since 1850 to 1900. On current policies the model's central estimate for 2100 is " + deg(w.baseline2100) + tag("modeled", MODELED) + ". Each team now decides how to spend its first five-year budget. Open a team's tab to begin.</p></div>";
    h += "<div class='card'><h2>How far the world has built</h2>" + progressRows() + "</div>";
    if (S.round > 0 || !done) {
      var qi = Math.min(S.round, QUESTIONS.length - 1);
      h += "<div class='card'><h2>Reflection</h2><p class='note'>Ten quiet minutes. There is no right answer and nothing here is scored.</p><div class='q'>" + esc(QUESTIONS[qi]) + "</div><textarea id='note' placeholder='The logbook: what the table said'>" + esc(S.notes[qi] || "") + "</textarea></div>";
    }
    if (!done) h += "<div class='card'><h2>Close the round</h2><p>" + (teams().length ? "When every team has set its budget, gifts, vote and pledge, close the round. Stand-in teams decide for themselves." : "No team is seated, so the stand-ins play alone.") + "</p><p><button class='primary' id='close'>Close " + G.yearOf(S.round) + " to " + (G.yearOf(S.round) + 4) + " and reveal</button></p></div>";
    pane.innerHTML = h;
    var note = document.getElementById("note"); if (note) note.oninput = function () { S.notes[Math.min(S.round, QUESTIONS.length - 1)] = note.value; save(); };
    var cl = document.getElementById("close"); if (cl) cl.onclick = function () { G.resolve(S, draft); draft = {}; tab = "world"; save(); render(); window.scrollTo(0, 0); };
    bindEnding();
  }

  function teamPane(pane, id, Tn) {
    var r = S.regions[id], b = G.budget(S, id, Tn), q = G.quote(S, id), d = draft[id] || (draft[id] = G.emptyDecision()), h = "";
    h += "<div class='card'><h2>" + label(id) + ": budget for " + G.yearOf(S.round) + " to " + (G.yearOf(S.round) + 4) + "</h2><table>";
    h += "<tr><td>Base budget: " + pct(D.rules.pot_share_of_output[S.pot]) + " of the region's output for five years" + tag("game rule", RULE) + "</td><td class='n'>" + tn(b.base) + "</td></tr>";
    h += "<tr><td>Public support (" + Math.round(r.support) + " of 100) " + (b.support >= 0 ? "adds" : "takes away") + "</td><td class='n'>" + tn(b.support) + "</td></tr>";
    h += "<tr><td>Fuel no longer bought in the sectors already cleaned up</td><td class='n'>" + tn(b.saving) + "</td></tr>";
    h += "<tr><td>Weather damage at " + deg(Tn) + (r.nextLoss ? ", including last round's event" : "") + "</td><td class='n'>" + tn(b.damage) + "</td></tr>";
    h += "<tr><td>Carried over and received</td><td class='n'>" + tn(b.cash) + "</td></tr><tr><td><b>To spend this round</b></td><td class='n'><b>" + tn(b.total) + "</b></td></tr></table>";
    if (r.support < D.rules.support.backlash_below) h += "<p class='warn'>Backlash: public support is below " + D.rules.support.backlash_below + ", so everything builds at half speed this round.</p>";
    if (r.pledge) h += "<p>Your pledge from last round: at least " + tn(r.pledge.cut) + " on cutting emissions or removing carbon" + (r.pledge.give ? " and " + tn(r.pledge.give) + " in gifts" : "") + ".</p>";
    h += "</div><div class='card'><h2>Spend</h2><p class='note'>Each slider stops at this round's speed limit: factories, workers and permits can only grow so fast. Funding a line now raises its limit next round, and every step the world builds makes the next one cheaper.</p>";
    window.CooldownGame.BUILD.forEach(function (k) {
      h += "<div class='line'><label for='s_" + k + "'><b>" + LINES[k].name + "</b></label><input type='range' id='s_" + k + "' data-k='" + k + "' min='0' max='" + Math.min(q[k].maxSpend, b.total).toFixed(3) + "' step='0.001' value='" + Math.min(d.spend[k], q[k].maxSpend) + "'><div class='money' id='m_" + k + "'></div><small id='e_" + k + "'></small></div>";
    });
    h += "<div class='line'><label for='s_removal'><b>Carbon removal</b></label><input type='range' id='s_removal' data-k='removal' min='0' max='" + Math.min(q.removal.maxSpend, b.total).toFixed(3) + "' step='0.001' value='" + Math.min(d.spend.removal, q.removal.maxSpend) + "'><div class='money' id='m_removal'></div><small id='e_removal'></small></div>";
    h += "<div class='line'><label for='s_fair'><b>Fair-transition payments</b></label><input type='range' id='s_fair' data-k='fair' min='0' max='" + (b.total * 0.5).toFixed(3) + "' step='0.001' value='" + d.spend.fair + "'><div class='money' id='m_fair'></div><small id='e_fair'></small></div>";
    h += "<p id='left' style='margin-top:12px'></p></div>";
    h += "<div class='card'><h2>On the floor</h2><h3>Gifts to other regions</h3><p class='note'>Money given this round reaches the other team at the start of the next one.</p><div class='row'>";
    G.ids.forEach(function (o) { if (o !== id) h += "<label style='flex:0 1 230px'>" + esc(G.info[o].name) + "<br>$ <input type='number' min='0' step='0.05' data-give='" + o + "' value='" + (d.give[o] || 0) + "'> tn</label>"; });
    h += "</div><h3>Sunlight reflection vote</h3><p class='note'>The world uses the level that at least half the teams will back, rising by at most " + LINES.srm.max_rise_per_round + " W/m² a round. Teams that back it share the bill by size of economy. It cools within a year or two, must be renewed every round, and does nothing about CO2 or ocean acidification. Now: " + S.srm.toFixed(2) + " W/m².</p><select id='srm'>";
    for (var v = 0; v <= LINES.srm.max_wm2 + 1e-9; v += LINES.srm.step_wm2) h += "<option value='" + v + "'" + (Math.abs((d.srm || 0) - v) < 1e-9 ? " selected" : "") + ">" + (v === 0 ? "None" : "Up to " + v.toFixed(2) + " W/m² (whole world: " + tn(v * LINES.srm.cost_tn_per_wm2_round) + " a round)") + "</option>";
    h += "</select><h3>Pledge for next round</h3><p class='note'>A public promise. Keeping it, or not, counts toward your cooperation rating.</p><label>Spend at least $ <input type='number' min='0' step='0.05' id='pl_cut' value='" + (d.pledge ? d.pledge.cut : 0) + "'> tn on cutting emissions or removing carbon</label> <label>and give at least $ <input type='number' min='0' step='0.05' id='pl_give' value='" + (d.pledge ? d.pledge.give || 0 : 0) + "'> tn</label>";
    h += "<h3>Trust vote</h3><label>The team we could most rely on this round: <select id='trust'><option value=''>no vote</option>" + G.ids.filter(function (o) { return o !== id; }).map(function (o) { return "<option value='" + o + "'" + (d.trust === o ? " selected" : "") + ">" + esc(G.info[o].name) + "</option>"; }).join("") + "</select></label></div>";
    pane.innerHTML = h;
    function refresh() {
      var tot = 0, steps = {};
      pane.querySelectorAll("input[type=range]").forEach(function (e) { var k = e.dataset.k, x = +e.value; d.spend[k] = x; tot += x; document.getElementById("m_" + k).textContent = tn(x);
        var t = "";
        if (q[k] && k !== "removal" && k !== "fair") { var st = x / q[k].unit; steps[k] = st; t = "Adds " + (st * 100).toFixed(1) + " points to " + (r.prog[k] * 100).toFixed(0) + "% done. Limit this round: " + (q[k].limit * 100).toFixed(1) + " points (" + tn(q[k].maxSpend) + ")." + (r.crunch === k ? " Supply crunch." : ""); }
        if (k === "removal") t = "Removes " + (x / q.removal.unit).toFixed(2) + " Gt of CO2 a year for this round at $" + Math.round(q.removal.price) + " a tonne. Limit: " + q.removal.limit.toFixed(2) + " Gt a year. Stop paying and removal stops.";
        document.getElementById("e_" + k).textContent = t; });
      var need = q.fair.needPerPoint * G.closed({ power: steps.power || 0, electrify: steps.electrify || 0, industry: steps.industry || 0 });
      document.getElementById("e_fair").textContent = "For workers, regions and owners asked to leave fossil fuels in the ground. The closures you are funding call for " + tn(need) + ". You cover " + (need > 0 ? pct(Math.min(1, d.spend.fair / need)) : "all of it") + ". Unpaid closures cost public support, and support sets next round's budget.";
      var gv = 0; pane.querySelectorAll("[data-give]").forEach(function (e) { var x = Math.max(0, +e.value || 0); d.give[e.dataset.give] = x; gv += x; });
      d.srm = +document.getElementById("srm").value; d.trust = document.getElementById("trust").value || null;
      var pc = +document.getElementById("pl_cut").value || 0, pg = +document.getElementById("pl_give").value || 0; d.pledge = pc > 0 || pg > 0 ? { cut: pc, give: pg } : null;
      var left = b.total - tot - gv;
      document.getElementById("left").innerHTML = left >= -1e-6 ? "Left over, carried to next round: <b>" + tn(Math.max(0, left)) + "</b>" : "<span class='warn'>Over budget by " + tn(-left) + ". Everything will be scaled back to fit.</span>";
      save();
    }
    pane.querySelectorAll("input, select").forEach(function (e) { e.addEventListener("input", refresh); });
    refresh();
  }

  function scoresPane(pane, w) {
    var W = D.rules.score, h = "<div class='card'><h2>Team board</h2><p class='note'>" + tag("game rule", RULE) + " Ranks how teams played this game. It says nothing about which real-world policy is right.</p><table><tr><th>#</th><th>Region</th><th class='n'>Wellbeing</th><th class='n'>Cooperation</th><th class='n'>Score</th></tr>";
    G.teamBoard(S).forEach(function (t, i) { h += "<tr><td>" + (i + 1) + "</td><td>" + label(t.id) + (t.seat !== "team" ? " <span class='note'>stand-in</span>" : "") + "</td><td class='n'>" + t.wellbeing.toFixed(0) + "</td><td class='n'>" + pct(t.coop) + "</td><td class='n'><b>" + t.score.toFixed(0) + "</b></td></tr>"; });
    h += "</table><p class='note'>Score = average wellbeing × (" + W.cooperation_floor + " + " + (1 - W.cooperation_floor) + " × cooperation). Wellbeing (0 to 100) = " + pct(W.health) + " cleaner air from the region's own fossil phase-out, " + pct(W.damage) + " weather damage avoided, which depends on the shared thermometer, and " + pct(W.support) + " public support. Cooperation = pledges kept, trust votes from the other teams, and sharing judged against means: richer regions on what they give, the others on putting what they have to work.</p></div>";
    h += "<div class='card'><h2>World board entry</h2><p>Worlds are ranked against other worlds on the shared result" + (G.finished(S) ? "" : " (so far, if everything holds from here)") + ".</p><table><tr><td>Warming in 2100" + tag("modeled", MODELED) + "</td><td class='n'><b>" + deg(w.y2100.mid) + "</b> (" + w.y2100.low.toFixed(2) + " to " + w.y2100.high.toFixed(2) + ")</td></tr><tr><td>Peak warming before 2100</td><td class='n'>" + deg(w.peak.mid) + " in " + w.peak.year + "</td></tr><tr><td>Years of life gained from cleaner air so far" + tag("modeled", lifeNote()) + "</td><td class='n'>" + bn(w.lifeYears.mid) + " (" + bn(w.lifeYears.low) + " to " + bn(w.lifeYears.high) + ")</td></tr></table>";
    if (G.finished(S)) h += "<p style='margin-top:10px'>World code, to enter on a shared board: <code>" + esc(worldCode(w)) + "</code></p>";
    pane.innerHTML = h + "</div>";
  }
  function bn(x) { return x >= 1e9 ? (x / 1e9).toFixed(1) + " billion" : Math.round(x / 1e6) + " million"; }
  function lifeNote() { var s = D.sources.air_pollution_fossil_deaths; return "Modeled. Scaled from " + s.who + " (" + s.model + ") by the share of fossil burning ended each year. Not an air-quality model run."; }
  function worldCode(w) { return [S.name.replace(/[^A-Za-z0-9 ]/g, "").slice(0, 24), S.pot, S.seed, w.y2100.mid.toFixed(2), w.peak.mid.toFixed(2), teams().length + "T"].join("|"); }

  function sheetText(w) {
    var L = ["THE WORLD TABLE: " + S.name, "Campaign 2026 to 2100, " + teams().length + " team(s), money " + pct(D.rules.pot_share_of_output[S.pot]) + " of output, deck " + S.seed, "",
      "Warming in 2100 (modeled, FaIR " + D.fair.version + " + game emulator): " + deg(w.y2100.mid) + ", range " + w.y2100.low.toFixed(2) + " to " + w.y2100.high.toFixed(2), "On current policies the same model gives: " + deg(w.baseline2100),
      "Peak before 2100: " + deg(w.peak.mid) + " in " + w.peak.year, "In 2200, if everything held: " + deg(w.y2200.mid) + ", range " + w.y2200.low.toFixed(2) + " to " + w.y2200.high.toFixed(2)];
    if (w.y2150ifReflectionStops) L.push("If sunlight reflection stopped in 2100: " + deg(w.y2150ifReflectionStops.mid) + " by 2150");
    L.push("Years of life gained from cleaner air (modeled, scaled from Lelieveld and colleagues): " + bn(w.lifeYears.mid) + ", range " + bn(w.lifeYears.low) + " to " + bn(w.lifeYears.high), "", "Team board (game rule):");
    G.teamBoard(S).forEach(function (t, i) { L.push((i + 1) + ". " + t.name + (t.team ? " (" + t.team + ")" : "") + ": " + t.score.toFixed(0)); });
    L.push("", "From our logbook:"); S.notes.forEach(function (n, i) { if (n) L.push("Round " + (i + 1) + ". " + QUESTIONS[i], "   " + n); });
    L.push("", "Costs, speed limits, events and scores in this game are game rules, not forecasts.", "A question to take to someone: what would you have done differently?");
    return L.join("\n");
  }
  function endingHtml(w) {
    var h = "<div class='card'><h2>2100: the world you are handing on</h2><table>";
    h += "<tr><td>Warming in 2100" + tag("modeled", MODELED) + "</td><td class='n'><b>" + deg(w.y2100.mid) + "</b> (" + w.y2100.low.toFixed(2) + " to " + w.y2100.high.toFixed(2) + ")</td></tr>";
    h += "<tr><td>The same model on current policies</td><td class='n'>" + deg(w.baseline2100) + "</td></tr><tr><td>Peak before 2100</td><td class='n'>" + deg(w.peak.mid) + " in " + w.peak.year + "</td></tr>";
    h += "<tr><td>2200, if everything you built keeps running</td><td class='n'>" + deg(w.y2200.mid) + " (" + w.y2200.low.toFixed(2) + " to " + w.y2200.high.toFixed(2) + ")</td></tr>";
    if (w.y2150ifReflectionStops) h += "<tr><td>2150, if sunlight reflection stops in 2100</td><td class='n'>" + deg(w.y2150ifReflectionStops.mid) + " <span class='note'>against " + deg(G.tempAt(G.climate(S), 2150)) + " if it continues</span></td></tr>";
    h += "<tr><td>CO2 in the air in 2100</td><td class='n'>" + Math.round(w.co2ppm2100) + " ppm <span class='note'>current policies " + Math.round(w.baseCo2ppm2100) + "</span></td></tr>";
    h += "<tr><td>Years of life gained from cleaner air" + tag("modeled", lifeNote()) + "</td><td class='n'>" + bn(w.lifeYears.mid) + " (" + bn(w.lifeYears.low) + " to " + bn(w.lifeYears.high) + ")</td></tr></table>";
    h += "<p class='note' style='margin-top:8px'>The engine was tested for changes of up to " + V.runs.largest_change_tested_C + "°C from current policies. Beyond 2100 its largest error against FaIR was " + V.p50.held_out_to_2200.max_abs + "°C on the central line and " + V.p95.held_out_to_2200.max_abs + "°C at the top of the range.</p>";
    h += "<h3>Print it, take it to someone</h3><p><button id='copy'>Copy the campaign sheet as text</button> " + (FRAMED ? "" : "<button id='print'>Print</button> <button id='file'>Save campaign file</button> ") + "<button id='again'>Set a new table</button></p><textarea id='sheet' readonly style='display:none'></textarea></div>";
    return h;
  }
  function bindEnding() {
    var c = document.getElementById("copy"); if (!c) return; var txt = sheetText(G.worldResult(S)), ta = document.getElementById("sheet");
    c.onclick = function () { copyText(txt, c, ta); };
    if (!FRAMED) { document.getElementById("print").onclick = function () { ta.style.display = "block"; ta.value = txt; try { window.print(); } catch (e) {} }; document.getElementById("file").onclick = download; }
    document.getElementById("again").onclick = function () { S = null; setup(); };
  }
  function download() { var a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify({ state: S, draft: draft })], { type: "application/json" })); a.download = S.name.replace(/[^A-Za-z0-9]+/g, "-") + "-round-" + S.round + ".json"; a.click(); }

  function logPane(pane) {
    var h = "<div class='card'><h2>Logbook</h2><p>The campaign saves itself in this browser after every change. To move it to another computer or keep a copy between sessions, save the campaign" + (FRAMED ? " as text and paste it back in when you set the table next time" : " file") + ".</p><p>" + (FRAMED ? "" : "<button id='file'>Save campaign file</button> ") + "<button id='ctext'>Copy campaign as text</button> <button id='quit'>Leave this table</button></p><textarea id='cta' readonly style='display:none'></textarea>";
    S.notes.forEach(function (n, i) { if (n) h += "<h3>Round " + (i + 1) + "</h3><p class='note'>" + esc(QUESTIONS[i]) + "</p><p>" + esc(n).replace(/\n/g, "<br>") + "</p>"; });
    if (!S.notes.some(Boolean)) h += "<p class='note'>Nothing written yet. The reflection question is on the World news tab.</p>";
    pane.innerHTML = h + "</div>";
    if (!FRAMED) document.getElementById("file").onclick = download; document.getElementById("ctext").onclick = function () { copyText(JSON.stringify({ state: S, draft: draft }), this, document.getElementById("cta")); }; document.getElementById("quit").onclick = function () { S = null; setup(); };
  }

  function aboutPane(pane) {
    var s = D.sources, R = D.rules, h = "<div class='card'><h2>About the numbers</h2><p>Every figure in this game is one of three kinds.</p>";
    h += "<h3>Modeled: the climate</h3><p>The current-policies path is output from <a href='https://github.com/OMS-NetZero/FAIR' target='_blank' rel='noopener'>FaIR " + D.fair.version + "</a>, an open climate emulator used in the IPCC's Sixth Assessment, with calibration " + D.fair.calibration + ", scenario “" + D.fair.baseline + "”, and " + V.runs.ensemble_members + " of its 841 ensemble members. A game changes the plan every round, so the page cannot look every plan up. A small emulator computes the difference the table's choices make. It was fitted to " + V.runs.fitted + " FaIR runs of game-shaped plans and tested on " + V.runs.held_out + " others, including sunlight reflection starting and stopping.</p>";
    h += "<table><tr><th>Line</th><th class='n'>Typical difference from FaIR to 2100</th><th class='n'>Largest to 2100</th><th class='n'>Largest to 2200</th></tr>" + [["Central estimate", "p50"], ["Bottom of range (5th percentile)", "p5"], ["Top of range (95th percentile)", "p95"]].map(function (r) { var v = V[r[1]]; return "<tr><td>" + r[0] + "</td><td class='n'>" + v.held_out_to_2100.rms + "°C</td><td class='n'>" + v.held_out_to_2100.max_abs + "°C</td><td class='n'>" + v.held_out_to_2200.max_abs + "°C</td></tr>"; }).join("") + "</table>";
    h += "<p class='note'>What it does not settle: FaIR is itself a simplified model of the climate. It has no ice-sheet collapse, forest dieback or other tipping points, and no regional weather. Sunlight reflection is treated as a clean dimming of the sun, which leaves out its effects on rainfall and the ozone layer.</p>";
    h += "<h3>Counted: the regions</h3><p>" + esc(D.regions.source.who) + ". Every country is in exactly one region. Countries outside the four named regions are grouped by output per person (" + D.regions.source.years.gdp + "): above $" + D.regions.thresholds.high_gdp_per_person.toLocaleString() + ", between, or below $" + D.regions.thresholds.low_gdp_per_person.toLocaleString() + ". These thresholds are the game's own.</p><p class='note'>What it does not settle: " + esc(D.regions.source.does_not_settle) + " The FaIR baseline is global, so the game holds each region's share of future emissions at today's share. That is a simplification: on current trends the shares will shift.</p>";
    h += "<h3>Game rules: money, speed, events, scores</h3><p>What things cost, how fast they can be built, what events do and how teams are scored are design choices, tuned so the game is hard but fair. They are loosely anchored to published figures and are not forecasts. All of them are in one file, <code>game/data/game_parameters.json</code>.</p><h3>Yardsticks for the money</h3><table><tr><th>Figure</th><th class='n'>A year</th><th>Kind</th><th>Who, when, and what it does not settle</th></tr>";
    var pot = R.pot_share_of_output[S.pot] * G.worldGdpTn;
    h += "<tr><td>This game's world budget</td><td class='n'>" + tn(pot) + "</td><td>game rule</td><td>" + pct(R.pot_share_of_output[S.pot]) + " of world output as counted by the Maddison Project (" + D.regions.source.years.gdp + ", in 2011 prices adjusted for purchasing power, which is not the same as market dollars).</td></tr>";
    [["Fossil fuel subsidies, direct", s.imf_fossil_subsidies_explicit, s.imf_fossil_subsidies_explicit.value], ["Fossil fuel subsidies including uncharged harm", s.imf_fossil_subsidies_total, s.imf_fossil_subsidies_total.value], ["Clean energy investment", s.iea_energy_investment_2025, s.iea_energy_investment_2025.clean], ["All energy investment", s.iea_energy_investment_2025, s.iea_energy_investment_2025.value], ["Clean energy investment needed by 2030 in a net-zero scenario", s.iea_net_zero_investment_2030, s.iea_net_zero_investment_2030.value], ["Sunlight reflection, first 15 years", s.sai_cost_first_15_years, s.sai_cost_first_15_years.value]].forEach(function (r) {
      h += "<tr><td>" + r[0] + "</td><td class='n'>" + (r[2] >= 1e11 ? tn(r[2] / 1e12) : "$" + (r[2] / 1e9).toFixed(2) + " bn") + "</td><td>" + r[1].kind + "</td><td><a href='" + r[1].url + "' target='_blank' rel='noopener'>" + esc(r[1].who) + "</a>, " + esc(r[1].when) + ". " + (r[1].model ? esc(r[1].model) + ". " : "") + esc(r[1].does_not_settle) + "</td></tr>"; });
    h += "</table><p class='note'>Carbon removal starts at $" + s.dac_cost_today.low + " a tonne (" + esc(s.dac_cost_today.who) + ") and can fall to $" + s.removal_cost_future.low + " (" + esc(s.removal_cost_future.who) + "). Each saved figure still needs a person to check it against its primary source.</p>";
    h += "<h3>Related models and games <span class='note'>linked, not endorsed</span></h3><ul><li><a href='https://github.com/civicinteraction/cooldown-planner' target='_blank' rel='noopener'>The Cool-down planner</a>, this project's model, built on the same FaIR baseline</li><li><a href='https://www.climateinteractive.org/en-roads/' target='_blank' rel='noopener'>En-ROADS</a> and the <a href='https://www.climateinteractive.org/world-climate-simulation/' target='_blank' rel='noopener'>World Climate Simulation</a> from Climate Interactive and MIT Sloan</li><li><a href='https://www.daybreakgame.org/' target='_blank' rel='noopener'>Daybreak</a>, a cooperative board game about the climate transition</li><li><a href='https://ourworldindata.org/co2-and-greenhouse-gas-emissions' target='_blank' rel='noopener'>Our World in Data</a> on emissions by country</li></ul></div>";
    pane.innerHTML = h;
  }

  setup();
})();
