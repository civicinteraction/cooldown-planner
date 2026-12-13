// Plays whole campaigns with stand-in teams. Usage: node test/play.js
globalThis.window = globalThis;
const D = require("../web/data.js"), Engine = require("../web/engine.js"), Game = require("../web/game.js");
const g = new Game(D, Engine);
function play(seat, pot, seed, events) {
  const seats = {}; g.ids.forEach(id => seats[id] = seat);
  const s = g.newCampaign({ seed, pot, seats, events });
  while (!g.finished(s)) g.resolve(s, {});
  return s;
}
for (const [seat, pot, ev] of [["idle", "standard", false], ["steady", "hard", true], ["steady", "standard", true], ["steady", "generous", true]]) {
  const s = play(seat, pot, 7, ev), w = g.worldResult(s);
  console.log(`\n${seat} / ${pot}: peak ${w.peak.mid.toFixed(2)} in ${w.peak.year}, 2100 ${w.y2100.mid.toFixed(2)} (${w.y2100.low.toFixed(2)}-${w.y2100.high.toFixed(2)}), 2200 ${w.y2200.mid.toFixed(2)}, baseline 2100 ${w.baseline2100.toFixed(2)}, life-years ${(w.lifeYears.mid / 1e9).toFixed(2)} bn`);
  console.log(s.history.map(h => `${h.to}:${h.T.mid.toFixed(2)} p${h.world.power.toFixed(2)} e${h.world.electrify.toFixed(2)} i${h.world.industry.toFixed(2)} m${h.world.methane.toFixed(2)} l${h.world.land.toFixed(2)} R${h.world.removal.toFixed(1)} ${h.events.map(e => e.type[0]).join("")}`).join("\n"));
  console.log(g.teamBoard(s).map(t => `${t.id} ${t.score.toFixed(0)} (w${t.wellbeing.toFixed(0)} c${t.coop.toFixed(2)}) sup ${s.regions[t.id].support.toFixed(0)} cash ${s.regions[t.id].cash.toFixed(1)}`).join(" | "));
}
