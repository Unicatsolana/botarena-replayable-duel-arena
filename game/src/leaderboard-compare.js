// leaderboard-compare.js — round-robin leaderboard and bot version comparison.
// Leaderboard: every pair of built-in bots, both seat orders, same seed set for all pairs;
// league points 3 per win, 1 per draw, plus average score. Version comparison: version X
// and version Y face the same three opponents on the same seeds; the orders whose winner
// or profit changed between the two runs are listed one by one.

import { runDuel } from "./duel-engine.js";

export const LEADERBOARD_SEEDS = [11, 23, 37, 41, 53, 67, 71, 83, 97, 103, 113, 127];
export const COMPARE_SEEDS = [7, 13, 19, 29, 31, 43, 47, 59, 61, 73, 79, 89, 101, 107, 109, 131, 137, 139, 149, 151];

export function roundRobinLeaderboard(bots, seeds = LEADERBOARD_SEEDS) {
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, profitOrders: 0,
  }]));
  const matrix = {};
  for (const a of bots) {
    matrix[a.id] = {};
    for (const b of bots) if (a.id !== b.id) matrix[a.id][b.id] = { wins: 0, draws: 0, losses: 0 };
  }
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      const a = bots[i]; const b = bots[j];
      for (const seed of seeds) {
        for (const [first, second] of [[a, b], [b, a]]) {
          const log = runDuel(first, second, seed);
          const rowA = table.get(a.id); const rowB = table.get(b.id);
          rowA.played++; rowB.played++;
          rowA.scoreSum += log.totals[a.id];
          rowB.scoreSum += log.totals[b.id];
          if (log.winner === a.id) {
            rowA.wins++; rowB.losses++; rowA.points += 3;
            matrix[a.id][b.id].wins++; matrix[b.id][a.id].losses++;
          } else if (log.winner === b.id) {
            rowB.wins++; rowA.losses++; rowB.points += 3;
            matrix[b.id][a.id].wins++; matrix[a.id][b.id].losses++;
          } else {
            rowA.draws++; rowB.draws++; rowA.points += 1; rowB.points += 1;
            matrix[a.id][b.id].draws++; matrix[b.id][a.id].draws++;
          }
        }
      }
    }
  }
  const rows = [...table.values()]
    .map((row) => ({ ...row, avgScore: row.scoreSum / row.played }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || y.wins - x.wins);
  return { rows, matrix, seeds, duelsPerPair: seeds.length * 2 };
}

export function compareBotVersions(versionX, versionY, opponents, seeds = COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0; let totalY = 0; let winsX = 0; let winsY = 0; let drawsX = 0; let drawsY = 0;
  for (const opponent of opponents) {
    let scoreX = 0; let scoreY = 0; let oppX = 0; let oppY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      scoreX += logX.totals[versionX.id]; oppX += logX.totals[opponent.id];
      scoreY += logY.totals[versionY.id]; oppY += logY.totals[opponent.id];
      if (logX.winner === versionX.id) winsX++; else if (!logX.winner) drawsX++;
      if (logY.winner === versionY.id) winsY++; else if (!logY.winner) drawsY++;
      for (let k = 0; k < logX.rows.length; k++) {
        const before = logX.rows[k]; const after = logY.rows[k];
        const beforeSide = before.winner === versionX.id ? "X" : before.winner === opponent.id ? "opp" : "none";
        const afterSide = after.winner === versionY.id ? "Y" : after.winner === opponent.id ? "opp" : "none";
        const profitBefore = beforeSide === "X" ? before.profit : 0;
        const profitAfter = afterSide === "Y" ? after.profit : 0;
        if (beforeSide.replace("X", "me") !== afterSide.replace("Y", "me") || profitBefore !== profitAfter) {
          changedOrders.push({
            opponent: opponent.name, seed, leg: before.leg, order: before.order,
            size: before.size, ceiling: before.ceiling,
            before: beforeSide === "X" ? `${versionX.name} +${before.profit}` : beforeSide === "opp" ? `${opponent.name} +${before.profit}` : "nobody",
            after: afterSide === "Y" ? `${versionY.name} +${after.profit}` : afterSide === "opp" ? `${opponent.name} +${after.profit}` : "nobody",
            delta: profitAfter - profitBefore,
          });
        }
      }
    }
    totalX += scoreX; totalY += scoreY;
    perOpponent.push({ opponent, scoreX, scoreY, oppX, oppY, diff: scoreY - scoreX });
  }
  changedOrders.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return {
    versionX, versionY, opponents, seeds, perOpponent, changedOrders,
    totalX, totalY, diff: totalY - totalX, winsX, winsY, drawsX, drawsY,
    duelsEach: opponents.length * seeds.length,
  };
}
