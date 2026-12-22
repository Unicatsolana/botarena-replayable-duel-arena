// bot-interface.js — the developer bot interface and the built-in deterministic bots.
// A bot is a plain object { id, name, blurb, decideBid(state) } where decideBid receives
// only the visible state (order size, ceiling, own capacity left, orders left, seat, seed)
// and returns one hidden whole-number bid, or null to pass. No bot sees the rival's bid.

function clampBid(state, bid) {
  const lowestValid = state.cost + 1;
  if (state.capacityLeft < state.size) return null;
  if (state.ceiling < lowestValid) return null;
  return Math.max(lowestValid, Math.min(state.ceiling, Math.round(bid)));
}

function seededUnit(seed, orderIndex, seat, salt) {
  let h = (seed ^ Math.imul(orderIndex + 1, 0x9e3779b1) ^ Math.imul(seat, 0x85ebca6b) ^ salt) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

export const BOT_INTERFACE_EXAMPLE = `// A BotArena bot: receive the visible state, return a bid or pass.
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  decideBid(state) {
    // state: { size, ceiling, cost, capacityLeft,
    //          ordersLeft, orderIndex, seat, seed, ownScore }
    if (state.capacityLeft < state.size) return null; // pass
    const margin = Math.max(1, Math.round(state.size * 1.2));
    const bid = state.cost + margin;      // must beat cost…
    return bid <= state.ceiling ? bid : null; // …and fit the ceiling
  },
};`;

export const BUILT_IN_BOTS = [
  {
    id: "sprint", name: "Sprint", color: "#22d3ee", tag: "volume",
    blurb: "Bids a hair above cost to win almost every order it can carry.",
    decideBid(state) {
      return clampBid(state, state.cost + 1 + (state.size >= 4 ? 1 : 0));
    },
  },
  {
    id: "marge", name: "Marge", color: "#f59e0b", tag: "margin",
    blurb: "Prices for margin: asks about 62% of the ceiling, never below cost + 3.",
    decideBid(state) {
      return clampBid(state, Math.max(state.cost + 3, state.ceiling * 0.62));
    },
  },
  {
    id: "taktik-v2", name: "Taktik v2", color: "#34d399", tag: "adaptive · current",
    blurb: "Values capacity: passes thin orders while capacity is scarce, spends it late.",
    decideBid(state) {
      const headroom = state.ceiling - state.cost;
      if (headroom <= 0) return null;
      const scarcity = state.capacityLeft / Math.max(1, state.ordersLeft + 1);
      const density = headroom / state.size;
      if (state.ordersLeft > 6 && scarcity < 0.9 && density < 1.6) return null;
      const urgency = state.ordersLeft <= 5 ? 0.08 : 0;
      const share = Math.max(0.1, Math.min(0.75, 0.52 - scarcity * 0.22 - urgency));
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * share)));
    },
  },
  {
    id: "taktik-v1", name: "Taktik v1", color: "#a78bfa", tag: "adaptive · previous",
    blurb: "Earlier Taktik: fixed 45% of headroom, no scarcity pass, wastes capacity early.",
    decideBid(state) {
      const headroom = state.ceiling - state.cost;
      if (headroom <= 0) return null;
      return clampBid(state, state.cost + Math.max(1, Math.round(headroom * 0.45)));
    },
  },
  {
    id: "zufall-fix", name: "Zufall-fix", color: "#f472b6", tag: "seeded random",
    blurb: "Seeded pseudo-random valid bid (or pass) — same seed, same bids, every time.",
    decideBid(state) {
      const roll = seededUnit(state.seed, state.orderIndex, state.seat, 0x51ab);
      if (roll < 0.15) return null;
      const span = state.ceiling - state.cost;
      if (span <= 0) return null;
      return clampBid(state, state.cost + 1 + Math.floor(roll * span));
    },
  },
  {
    id: "vault", name: "Vault", color: "#facc15", tag: "conservative",
    blurb: "Only bids when the ceiling leaves fat margin; otherwise keeps its capacity.",
    decideBid(state) {
      if (state.ceiling - state.cost < state.size * 2) return null;
      return clampBid(state, state.cost + Math.ceil((state.ceiling - state.cost) * 0.7));
    },
  },
];

export function botById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id) ?? BUILT_IN_BOTS[0];
}
