// duel-log-io.js — JSON export and import of a full duel log for developers.
// Export serialises the exact log object the engine produced (seed, orders, every bid,
// winner, capacity and score after each order, totals, hash). Import validates the shape,
// recomputes the hash, and hands the log back so the replay screen can step through it.

import { hashDuelLog } from "./duel-engine.js";

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function downloadDuelLogJson(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `botarena-duel-seed-${log.seed}-${log.hash.slice(0, 8)}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

export function importDuelLogJson(text) {
  let log;
  try {
    log = JSON.parse(text);
  } catch {
    return { ok: false, error: "That is not valid JSON." };
  }
  if (!log || log.app !== "BotArena" || !Array.isArray(log.rows) || !Array.isArray(log.orders)) {
    return { ok: false, error: "Not a BotArena duel log (missing app, orders or rows)." };
  }
  if (log.orders.length !== 30 || log.rows.length !== 60) {
    return { ok: false, error: `Expected 30 orders and 60 played rows, got ${log.orders.length} and ${log.rows.length}.` };
  }
  const recomputed = hashDuelLog({ ...log, hash: undefined });
  if (log.hash && recomputed !== log.hash) {
    return { ok: false, error: `Hash mismatch: log says ${log.hash}, recomputed ${recomputed}. The log was edited.` };
  }
  return { ok: true, log };
}
