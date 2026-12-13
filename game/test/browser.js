// Drives the page in a real browser: one team (United States) plus six stand-ins, all fifteen rounds.
const { chromium } = require("playwright"); const path = require("path");
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 900 } }), errs = [];
  p.on("pageerror", e => errs.push(e.message)); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto("file://" + path.resolve(__dirname, "../web/index.html"));
  await p.screenshot({ path: "/tmp/shot_setup.png", fullPage: true });
  await p.fill("#seed", "4242"); await p.click("#start");
  for (let r = 0; r < 15; r++) {
    await p.click('[data-tab="us"]');
    for (const k of ["power", "electrify", "industry", "methane", "land"]) await p.$eval("#s_" + k, (e, f) => { e.value = e.max * f; e.dispatchEvent(new Event("input", { bubbles: true })); }, r < 2 ? 0.5 : 0.9);
    await p.$eval("#s_fair", e => { e.value = e.max * 0.15; e.dispatchEvent(new Event("input", { bubbles: true })); });
    if (r >= 4) await p.selectOption("#srm", { index: 2 });
    await p.fill("[data-give='lower']", "0.2"); await p.fill("#pl_cut", "0.5"); await p.selectOption("#trust", "eu");
    if (r === 2) await p.screenshot({ path: "/tmp/shot_team.png", fullPage: true });
    await p.click('[data-tab="world"]'); await p.fill("#note", "Round " + (r + 1) + " note."); await p.click("#close");
    if (r === 2) await p.screenshot({ path: "/tmp/shot_news.png", fullPage: true });
  }
  await p.screenshot({ path: "/tmp/shot_end.png", fullPage: true });
  await p.click('[data-tab="scores"]'); await p.screenshot({ path: "/tmp/shot_scores.png", fullPage: true });
  await p.click('[data-tab="about"]'); await p.screenshot({ path: "/tmp/shot_about.png", fullPage: true });
  await p.click('[data-tab="world"]'); await p.click("#copy"); console.log(await p.$eval("#sheet", e => e.value));
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
