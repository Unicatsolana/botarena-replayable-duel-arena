// duel-engine.js — the real sealed-bid engine every BotArena screen is driven by.
// Rules: 30 orders, size 1-5 units, ceiling 8-28 pts, cost 3 pts/unit, capacity 24 each.
// A bid is valid only above cost, not above the ceiling, with capacity left. Lowest valid
// bid wins; equal bids go to Seat 1 (fixed priority, shown in the UI). The winner spends
// the capacity and earns bid - cost. The same 30 orders are played twice, seats swapped,
// capacity reset to 24 for the second playing. Higher total wins; equal totals draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY = "Seat 1";

export function seededRandom(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createOrderSequence(seed) {
  const rand = seededRandom(seed * 2654435761);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i + 1,
      size: 1 + Math.floor(rand() * 5),
      ceiling: 8 + Math.floor(rand() * 21),
    });
  }
  return orders;
}

export function hashDuelLog(log) {
  const text = JSON.stringify(log);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

function judgeBid(rawBid, order, capacityLeft) {
  const cost = COST_PER_UNIT * order.size;
  if (rawBid === null || rawBid === undefined || rawBid === "pass") {
    return { bid: null, valid: false, reason: "passed" };
  }
  const bid = Math.round(rawBid);
  if (!Number.isFinite(bid)) return { bid: null, valid: false, reason: "not a number" };
  if (capacityLeft < order.size) return { bid, valid: false, reason: "not enough capacity" };
  if (bid <= cost) return { bid, valid: false, reason: `at or below cost ${cost}` };
  if (bid > order.ceiling) return { bid, valid: false, reason: `above ceiling ${order.ceiling}` };
  return { bid, valid: true, reason: "valid" };
}

function playLeg(orders, seat1Bot, seat2Bot, seed, leg) {
  const capacity = { [seat1Bot.id]: START_CAPACITY, [seat2Bot.id]: START_CAPACITY };
  const score = { [seat1Bot.id]: 0, [seat2Bot.id]: 0 };
  const rows = [];
  for (const order of orders) {
    const cost = COST_PER_UNIT * order.size;
    const visibleState = (bot, seat) => ({
      seed, leg, seat,
      orderIndex: order.index,
      ordersLeft: ORDERS_PER_DUEL - order.index,
      size: order.size,
      ceiling: order.ceiling,
      costPerUnit: COST_PER_UNIT,
      cost,
      capacityLeft: capacity[bot.id],
      ownScore: score[bot.id],
      startCapacity: START_CAPACITY,
    });
    const first = judgeBid(seat1Bot.decideBid(visibleState(seat1Bot, 1)), order, capacity[seat1Bot.id]);
    const second = judgeBid(seat2Bot.decideBid(visibleState(seat2Bot, 2)), order, capacity[seat2Bot.id]);
    let winner = null;
    let why;
    if (first.valid && second.valid) {
      if (first.bid < second.bid) { winner = seat1Bot; why = `${seat1Bot.name} bid lower (${first.bid} < ${second.bid})`; }
      else if (second.bid < first.bid) { winner = seat2Bot; why = `${seat2Bot.name} bid lower (${second.bid} < ${first.bid})`; }
      else { winner = seat1Bot; why = `equal bids ${first.bid} — ${TIE_PRIORITY} priority decides`; }
    } else if (first.valid) {
      winner = seat1Bot;
      why = `${seat2Bot.name} ${second.bid === null ? "passed" : `bid ${second.bid} invalid (${second.reason})`}; only valid bid wins`;
    } else if (second.valid) {
      winner = seat2Bot;
      why = `${seat1Bot.name} ${first.bid === null ? "passed" : `bid ${first.bid} invalid (${first.reason})`}; only valid bid wins`;
    } else {
      why = `no valid bid — order goes to nobody (${seat1Bot.name}: ${first.reason}, ${seat2Bot.name}: ${second.reason})`;
    }
    let profit = 0;
    if (winner) {
      const winningBid = winner === seat1Bot ? first.bid : second.bid;
      profit = winningBid - cost;
      capacity[winner.id] -= order.size;
      score[winner.id] += profit;
    }
    rows.push({
      leg, order: order.index, size: order.size, ceiling: order.ceiling, cost,
      seat1: { bot: seat1Bot.id, name: seat1Bot.name, bid: first.bid, valid: first.valid, reason: first.reason },
      seat2: { bot: seat2Bot.id, name: seat2Bot.name, bid: second.bid, valid: second.valid, reason: second.reason },
      winner: winner ? winner.id : null,
      winnerName: winner ? winner.name : null,
      profit, why,
      capacityAfter: { ...capacity },
      scoreAfter: { ...score },
    });
  }
  return { rows, score, capacity };
}

export function runDuel(botA, botB, seed) {
  const orders = createOrderSequence(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1);
  const leg2 = playLeg(orders, botB, botA, seed, 2);
  // Running score in leg 2 continues from leg 1 (capacity resets, score does not).
  for (const row of leg2.rows) {
    row.scoreAfter = {
      [botA.id]: leg1.score[botA.id] + row.scoreAfter[botA.id],
      [botB.id]: leg1.score[botB.id] + row.scoreAfter[botB.id],
    };
  }
  const totalA = leg1.score[botA.id] + leg2.score[botA.id];
  const totalB = leg1.score[botB.id] + leg2.score[botB.id];
  const log = {
    app: "BotArena", version: 1, seed,
    rules: { orders: ORDERS_PER_DUEL, startCapacity: START_CAPACITY, costPerUnit: COST_PER_UNIT, tiePriority: TIE_PRIORITY, legs: "same orders twice, seats swapped" },
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    orders,
    rows: [...leg1.rows, ...leg2.rows],
    legScores: [
      { leg: 1, seat1: botA.id, seat2: botB.id, score: leg1.score },
      { leg: 2, seat1: botB.id, seat2: botA.id, score: leg2.score },
    ],
    totals: { [botA.id]: totalA, [botB.id]: totalB },
    winner: totalA === totalB ? null : totalA > totalB ? botA.id : botB.id,
    winnerName: totalA === totalB ? "Draw" : totalA > totalB ? botA.name : botB.name,
  };
  log.hash = hashDuelLog({ ...log, hash: undefined });
  return log;
}
