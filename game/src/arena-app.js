// arena-app.js — BotArena screens, all driven by the real duel engine:
// Arena (live duel, play/pause/step), Replay (seed + log hash, why each order was won),
// Leaderboard (round-robin), Version compare (same opponents, same seeds, changed orders),
// Developer (bot interface, JSON export/import of the duel log).

import { runDuel, START_CAPACITY, TIE_PRIORITY } from "./duel-engine.js";
import { BUILT_IN_BOTS, BOT_INTERFACE_EXAMPLE, botById } from "./bot-interface.js";
import { roundRobinLeaderboard, compareBotVersions } from "./leaderboard-compare.js";
import { exportDuelLogJson, downloadDuelLogJson, importDuelLogJson } from "./duel-log-io.js";

const params = new URLSearchParams(location.search);
const state = {
  screen: params.get("screen") || "arena",
  botA: params.get("a") || "taktik-v2",
  botB: params.get("b") || "marge",
  seed: Number(params.get("seed") || 31337),
  step: Number(params.get("step") || 14),
  playing: false,
  timer: null,
  compareX: params.get("x") || "taktik-v1",
  compareY: params.get("y") || "taktik-v2",
  importedLog: null,
  importMessage: "",
};
let log = runDuel(botById(state.botA), botById(state.botB), state.seed);
const app = document.getElementById("app");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const botOptions = (selected) => BUILT_IN_BOTS.map((bot) =>
  `<option value="${bot.id}" ${bot.id === selected ? "selected" : ""}>${bot.name} — ${bot.tag}</option>`).join("");

function refreshLog() {
  log = state.importedLog || runDuel(botById(state.botA), botById(state.botB), state.seed);
  state.step = Math.max(0, Math.min(60, state.step));
  document.getElementById("seed-chip").innerHTML =
    `seed <b>${log.seed}</b> · log hash <b>${log.hash}</b>`;
}

function totalsAt(step) {
  if (step === 0) return { [log.botA.id]: 0, [log.botB.id]: 0 };
  return log.rows[step - 1].scoreAfter;
}
function capacityAt(step) {
  // Capacity resets to 24 when the second playing starts (row 31).
  if (step === 0 || step === 30) return { [log.botA.id]: START_CAPACITY, [log.botB.id]: START_CAPACITY };
  return log.rows[step - 1].capacityAfter;
}

function botCard(botMeta, seatLabel, score, capacity) {
  const bot = botById(botMeta.id);
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  return `<section class="bot-card" style="--bot:${bot.color}">
    <div class="name"><span class="dot" style="background:${bot.color}"></span>${esc(bot.name)}</div>
    <div class="tag">${seatLabel} · ${esc(bot.tag)} — ${esc(bot.blurb)}</div>
    <div class="score">${score} <small>pts</small></div>
    <div class="capbar"><i style="width:${pct}%"></i></div>
    <div class="caplabel">capacity left <b>${capacity} / ${START_CAPACITY}</b> units</div>
  </section>`;
}

function duelControls() {
  return `<div class="controls">
    <label>Bot A<select id="bot-a">${botOptions(state.botA)}</select></label>
    <label>Bot B<select id="bot-b">${botOptions(state.botB)}</select></label>
    <label>Seed<input id="seed" type="number" value="${state.seed}" style="width:130px"></label>
    <button class="btn primary" id="new-duel">New duel</button>
    <button class="btn" id="random-seed">Random seed</button>
    <span class="muted">Tie priority: <b>${TIE_PRIORITY}</b> · both legs, seats swapped</span>
  </div>`;
}

function orderPanel(step) {
  if (step === 0) {
    return `<section class="order-panel"><div class="why">Press <b>Play</b> or <b>Step →</b>: both bots hand in a hidden bid on each order; the lowest valid bid wins it.</div></section>`;
  }
  const row = log.rows[step - 1];
  const bidCard = (side, seat) => {
    const won = row.winner === side.bot;
    const amount = side.bid === null ? "PASS" : side.bid;
    const note = won
      ? `★ wins the order · earns ${side.bid} − ${row.cost} cost = +${row.profit} pts · spends ${row.size} capacity`
      : side.valid && row.seat1.valid && row.seat2.valid && row.seat1.bid === row.seat2.bid
        ? `equal bid — ${TIE_PRIORITY} priority takes it`
        : side.valid ? `valid bid, but not the lowest` : `no valid bid (${esc(side.reason)})`;
    return `<div class="bid ${won ? "won" : ""}">
      <div class="who">Seat ${seat} · ${esc(side.name)} — hidden bid revealed</div>
      <div class="amount">${amount}${side.bid === null ? "" : ' <small style="font-size:17px;color:var(--muted)">pts</small>'}</div>
      <div class="note">${note}</div></div>`;
  };
  return `<section class="order-panel">
    <div class="order-head">
      <div><div class="k">Leg ${row.leg} of 2 ${row.leg === 2 ? "(seats swapped)" : ""} · Order</div><div class="v">${row.order} / 30</div></div>
      <div><div class="k">Delivery size</div><div class="v">${row.size} units</div></div>
      <div><div class="k">Price ceiling</div><div class="v">${row.ceiling} pts</div></div>
      <div><div class="k">Cost (3/unit)</div><div class="v">${row.cost} pts</div></div>
      <div><div class="k">Winner</div><div class="v" style="color:var(--green)">${row.winnerName ? esc(row.winnerName) : "Nobody"}</div></div>
    </div>
    <div class="bid-row">${bidCard(row.seat1, 1)}${bidCard(row.seat2, 2)}</div>
    <p class="why"><b>Why:</b> ${esc(row.why)}.</p>
  </section>`;
}

function transport(step) {
  const legLabel = step === 0 ? "before order 1" : step <= 30 ? `leg 1 · order ${step} of 30` : `leg 2 (seats swapped) · order ${step - 30} of 30`;
  const final = step === 60
    ? ` · <b style="color:var(--gold)">${log.winner ? `${esc(log.winnerName)} wins the duel` : "Draw"} ${log.totals[log.botA.id]}–${log.totals[log.botB.id]}</b>` : "";
  return `<div class="progress"><i style="width:${(step / 60) * 100}%"></i></div>
  <div class="controls" style="margin:6px 0 0">
    <button class="btn" id="to-start">⏮ Start</button>
    <button class="btn" id="step-back">← Step back</button>
    <button class="btn primary" id="play-pause">${state.playing ? "⏸ Pause" : "▶ Play"}</button>
    <button class="btn" id="step-fwd">Step →</button>
    <button class="btn" id="to-end">Finish ⏭</button>
    <input type="range" id="scrub" min="0" max="60" value="${step}" aria-label="Order scrubber">
    <span class="muted">${legLabel} · ${step}/60 orders played${final}</span>
  </div>`;
}

function recentRows(step, count = 6) {
  const rows = log.rows.slice(Math.max(0, step - count), step).reverse();
  if (!rows.length) return "";
  return `<h3>Orders so far</h3><table><thead><tr>
    <th>Leg·Order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">Cost</th>
    <th>Seat 1 bid</th><th>Seat 2 bid</th><th>Winner</th><th class="num">Profit</th>
    <th class="num">Score ${esc(log.botA.name)}–${esc(log.botB.name)}</th></tr></thead><tbody>
    ${rows.map((row, i) => `<tr class="${i === 0 ? "current" : ""}">
      <td>${row.leg}·${row.order}</td><td class="num">${row.size}</td><td class="num">${row.ceiling}</td><td class="num">${row.cost}</td>
      <td>${esc(row.seat1.name)}: <b>${row.seat1.bid ?? "pass"}</b>${row.seat1.valid ? "" : " ✗"}</td>
      <td>${esc(row.seat2.name)}: <b>${row.seat2.bid ?? "pass"}</b>${row.seat2.valid ? "" : " ✗"}</td>
      <td>${row.winnerName ? `★ ${esc(row.winnerName)}` : "nobody"}</td>
      <td class="num">${row.winner ? `+${row.profit}` : "0"}</td>
      <td class="num">${row.scoreAfter[log.botA.id]}–${row.scoreAfter[log.botB.id]}</td></tr>`).join("")}
    </tbody></table>`;
}

function renderArena() {
  refreshLog();
  const totals = totalsAt(state.step);
  const capacity = capacityAt(state.step);
  app.innerHTML = `${duelControls()}
    <div class="scoreboard">
      ${botCard(log.botA, state.step > 30 ? "Seat 2 in leg 2" : "Seat 1 in leg 1", totals[log.botA.id], capacity[log.botA.id])}
      <div class="vs"><div class="big">VS</div><div>seed ${log.seed}<br>hash ${log.hash.slice(0, 8)}…</div></div>
      ${botCard(log.botB, state.step > 30 ? "Seat 1 in leg 2" : "Seat 2 in leg 1", totals[log.botB.id], capacity[log.botB.id])}
    </div>
    ${orderPanel(state.step)}
    ${transport(state.step)}
    ${recentRows(state.step)}`;
  wireDuel();
}

function renderReplay() {
  refreshLog();
  if (state.step === 0) state.step = 23;
  const totals = totalsAt(state.step);
  const capacity = capacityAt(state.step);
  app.innerHTML = `
    <div class="big-seed">
      <div><div class="k">Replay seed</div><div class="v">${log.seed}</div></div>
      <div><div class="k">Duel-log hash</div><div class="v hash">${log.hash}</div></div>
      <div class="muted" style="max-width:340px">Same seed + same two bots always rebuilds this exact log.
      Final: <b>${esc(log.winnerName)}</b> ${log.totals[log.botA.id]}–${log.totals[log.botB.id]}.</div>
    </div>
    ${duelControls()}
    <div class="scoreboard">
      ${botCard(log.botA, "Bot A", totals[log.botA.id], capacity[log.botA.id])}
      <div class="vs"><div class="big">VS</div><div>stepped replay</div></div>
      ${botCard(log.botB, "Bot B", totals[log.botB.id], capacity[log.botB.id])}
    </div>
    ${orderPanel(state.step)}
    ${transport(state.step)}
    ${recentRows(state.step, 8)}`;
  wireDuel();
}

function renderLeaderboard() {
  const { rows, matrix, seeds, duelsPerPair } = roundRobinLeaderboard(BUILT_IN_BOTS);
  const head = BUILT_IN_BOTS.map((bot) => `<th class="num">${esc(bot.name)}</th>`).join("");
  app.innerHTML = `
    <h2>Leaderboard — round-robin of the built-in bots</h2>
    <p class="muted">Every pair plays both seat orders on the same ${seeds.length} seeds (${duelsPerPair} duels per pair,
    ${rows[0].played} duels per bot). League points: <b>3 per win, 1 per draw</b>. Average score is points per duel (both legs).</p>
    <table><thead><tr><th>#</th><th>Bot</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th>
      <th class="num">L</th><th class="num">League pts</th><th class="num">Avg score</th></tr></thead><tbody>
    ${rows.map((row, i) => `<tr><td class="rank">${i + 1}</td>
      <td><span class="dot" style="background:${row.bot.color}"></span><b>${esc(row.bot.name)}</b>
      <span class="muted">— ${esc(row.bot.blurb)}</span></td>
      <td class="num">${row.played}</td><td class="num">${row.wins}</td><td class="num">${row.draws}</td>
      <td class="num">${row.losses}</td><td class="num"><b>${row.points}</b></td>
      <td class="num">${row.avgScore.toFixed(1)}</td></tr>`).join("")}
    </tbody></table>
    <h3>Head-to-head (wins–draws–losses, row vs column)</h3>
    <table><thead><tr><th></th>${head}</tr></thead><tbody>
    ${BUILT_IN_BOTS.map((a) => `<tr><td><span class="dot" style="background:${a.color}"></span><b>${esc(a.name)}</b></td>
      ${BUILT_IN_BOTS.map((b) => a.id === b.id ? `<td class="num muted">—</td>`
        : `<td class="num">${matrix[a.id][b.id].wins}–${matrix[a.id][b.id].draws}–${matrix[a.id][b.id].losses}</td>`).join("")}
      </tr>`).join("")}
    </tbody></table>`;
}

function renderCompare() {
  const opponents = ["sprint", "marge", "zufall-fix"].map(botById)
    .filter((bot) => bot.id !== state.compareX && bot.id !== state.compareY);
  while (opponents.length < 3) {
    const extra = BUILT_IN_BOTS.find((bot) => bot.id !== state.compareX && bot.id !== state.compareY && !opponents.includes(bot));
    opponents.push(extra);
  }
  const result = compareBotVersions(botById(state.compareX), botById(state.compareY), opponents);
  const sign = (n) => (n > 0 ? `+${n}` : `${n}`);
  app.innerHTML = `
    <h2>Version comparison — same opponents, same seeds</h2>
    <div class="controls">
      <label>Version X<select id="compare-x">${botOptions(state.compareX)}</select></label>
      <label>Version Y<select id="compare-y">${botOptions(state.compareY)}</select></label>
      <span class="muted">Both face <b>${opponents.map((o) => esc(o.name)).join(", ")}</b> on the same
      ${result.seeds.length} seeds (${result.duelsEach} duels each). Only the bot version changes.</span>
    </div>
    <div class="kpis">
      <div class="kpi"><div class="k">${esc(result.versionX.name)} total</div><div class="v">${result.totalX}</div>
        <div class="muted">${result.winsX} wins · ${result.drawsX} draws</div></div>
      <div class="kpi"><div class="k">${esc(result.versionY.name)} total</div><div class="v">${result.totalY}</div>
        <div class="muted">${result.winsY} wins · ${result.drawsY} draws</div></div>
      <div class="kpi"><div class="k">Difference Y − X</div>
        <div class="v ${result.diff >= 0 ? "delta-pos" : "delta-neg"}">${sign(result.diff)}</div>
        <div class="muted">points over ${result.duelsEach} duels</div></div>
      <div class="kpi"><div class="k">Orders changed</div><div class="v">${result.changedOrders.length}</div>
        <div class="muted">of ${result.duelsEach * 60} orders played</div></div>
    </div>
    <table><thead><tr><th>Opponent</th><th class="num">${esc(result.versionX.name)} pts</th>
      <th class="num">${esc(result.versionY.name)} pts</th><th class="num">Difference</th></tr></thead><tbody>
      ${result.perOpponent.map((row) => `<tr><td><span class="dot" style="background:${row.opponent.color}"></span><b>${esc(row.opponent.name)}</b></td>
        <td class="num">${row.scoreX}</td><td class="num">${row.scoreY}</td>
        <td class="num ${row.diff >= 0 ? "delta-pos" : "delta-neg"}">${sign(row.diff)}</td></tr>`).join("")}
    </tbody></table>
    <div class="dev-strip"><b>Developer:</b><code>decideBid(state) → bid | null</code>
      <span class="muted">state = size, ceiling, cost, capacityLeft, ordersLeft, seat, seed</span>
      <span><b>Export / import duel-log JSON</b> · hash validated on import</span></div>
    <h3>Orders where the result changed (biggest swings first)</h3>
    <table><thead><tr><th>Opponent</th><th class="num">Seed</th><th>Leg·Order</th><th class="num">Size</th>
      <th class="num">Ceiling</th><th>With ${esc(result.versionX.name)}</th><th>With ${esc(result.versionY.name)}</th>
      <th class="num">Δ profit</th></tr></thead><tbody>
      ${result.changedOrders.slice(0, 6).map((row) => `<tr><td>${esc(row.opponent)}</td><td class="num">${row.seed}</td>
        <td>${row.leg}·${row.order}</td><td class="num">${row.size}</td><td class="num">${row.ceiling}</td>
        <td>${esc(row.before)}</td><td>${esc(row.after)}</td>
        <td class="num ${row.delta >= 0 ? "delta-pos" : "delta-neg"}">${sign(row.delta)}</td></tr>`).join("")}
    </tbody></table>
`;
  document.getElementById("compare-x").addEventListener("change", (e) => { state.compareX = e.target.value; render(); });
  document.getElementById("compare-y").addEventListener("change", (e) => { state.compareY = e.target.value; render(); });
}

function renderDeveloper() {
  refreshLog();
  app.innerHTML = `
    <h2>Developer page — bot interface &amp; duel-log JSON</h2>
    <div class="grid2">
      <section class="panel">
        <h3 style="margin-top:0">The bot interface</h3>
        <p class="muted">A bot receives only the visible state — order size, ceiling, cost, its own
        capacity left, orders left, seat and seed — and returns one hidden whole-number bid, or
        <code>null</code> to pass. It never sees the rival's bid. Add the object to
        <code>BUILT_IN_BOTS</code> in <code>src/bot-interface.js</code> and it joins every screen.</p>
        <pre class="code">${esc(BOT_INTERFACE_EXAMPLE)}</pre>
      </section>
      <section class="panel">
        <h3 style="margin-top:0">Export / import a duel log</h3>
        <p class="muted">Current duel: <b>${esc(log.botA.name)} vs ${esc(log.botB.name)}</b>,
        seed <b>${log.seed}</b>, hash <b>${log.hash}</b>.</p>
        <div class="controls">
          <button class="btn primary" id="export-download">⬇ Export JSON</button>
          <button class="btn" id="export-fill">Show JSON below</button>
          <button class="btn" id="import-run">Import JSON below</button>
        </div>
        <textarea id="log-json" placeholder="Paste a BotArena duel-log JSON here, then Import — it opens in Replay after its hash checks out."></textarea>
        <p id="import-message" class="muted">${esc(state.importMessage)}</p>
      </section>
    </div>`;
  document.getElementById("export-download").addEventListener("click", () => downloadDuelLogJson(log));
  document.getElementById("export-fill").addEventListener("click", () => {
    document.getElementById("log-json").value = exportDuelLogJson(log);
  });
  document.getElementById("import-run").addEventListener("click", () => {
    const result = importDuelLogJson(document.getElementById("log-json").value);
    if (!result.ok) {
      state.importMessage = `Import refused: ${result.error}`;
      render();
      return;
    }
    state.importedLog = result.log;
    state.botA = result.log.botA.id; state.botB = result.log.botB.id; state.seed = result.log.seed;
    state.step = 23; state.screen = "replay";
    state.importMessage = "";
    render();
  });
}

function stopPlaying() {
  state.playing = false;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
}

function wireDuel() {
  const rerun = () => { stopPlaying(); state.importedLog = null; state.step = Math.min(state.step, 60); render(); };
  document.getElementById("bot-a").addEventListener("change", (e) => { state.botA = e.target.value; rerun(); });
  document.getElementById("bot-b").addEventListener("change", (e) => { state.botB = e.target.value; rerun(); });
  document.getElementById("new-duel").addEventListener("click", () => {
    state.seed = Number(document.getElementById("seed").value || 0);
    state.step = 0; rerun();
  });
  document.getElementById("random-seed").addEventListener("click", () => {
    state.seed = Math.floor(Math.random() * 100000);
    state.step = 0; rerun();
  });
  document.getElementById("to-start").addEventListener("click", () => { stopPlaying(); state.step = 0; render(); });
  document.getElementById("step-back").addEventListener("click", () => { stopPlaying(); state.step = Math.max(0, state.step - 1); render(); });
  document.getElementById("step-fwd").addEventListener("click", () => { stopPlaying(); state.step = Math.min(60, state.step + 1); render(); });
  document.getElementById("to-end").addEventListener("click", () => { stopPlaying(); state.step = 60; render(); });
  document.getElementById("scrub").addEventListener("input", (e) => { stopPlaying(); state.step = Number(e.target.value); render(); });
  document.getElementById("play-pause").addEventListener("click", () => {
    if (state.playing) { stopPlaying(); render(); return; }
    if (state.step >= 60) state.step = 0;
    state.playing = true;
    state.timer = setInterval(() => {
      state.step += 1;
      if (state.step >= 60) stopPlaying();
      render();
    }, 650);
    render();
  });
}

function render() {
  document.querySelectorAll("#tabs button").forEach((button) =>
    button.classList.toggle("active", button.dataset.screen === state.screen));
  refreshLog();
  if (state.screen === "replay") renderReplay();
  else if (state.screen === "leaderboard") renderLeaderboard();
  else if (state.screen === "compare") renderCompare();
  else if (state.screen === "developer") renderDeveloper();
  else renderArena();
}

document.getElementById("tabs").addEventListener("click", (event) => {
  const button = event.target.closest("button[data-screen]");
  if (!button) return;
  stopPlaying();
  state.screen = button.dataset.screen;
  render();
});

render();
