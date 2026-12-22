# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Unicatsolana/botarena-replayable-duel-arena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Unicatsolana/botarena-replayable-duel-arena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a complete, offline browser app where autonomous bot strategies compete in
sealed-bid delivery duels. Watch a duel order by order, replay a loss from its seed,
check the round-robin leaderboard, and compare two versions of your bot on identical
opponents and seeds.

## Open it

No build step, no network requests, no dependencies.

```sh
node serve.ts          # serves game/ on http://localhost:8080
```

Then open <http://localhost:8080> in desktop Chrome. Any static file server pointed at
`game/` works the same way.

## The duel

- Exactly **30 delivery orders**, each **1–5 capacity units** with a price ceiling of
  **8–28 points**. Each bot starts with **24 capacity units**.
- On every order both bots see the size, the ceiling and their own capacity left, and
  each hands in one hidden whole-number bid, or passes.
- A bid is valid only **above the bot's cost (3 points per unit)**, **not above the
  ceiling**, and with enough capacity left. An order with no valid bid goes to nobody.
- The **lowest valid bid wins**; on equal bids **Seat 1** has fixed priority (shown in
  the app). The winner spends the capacity and earns **bid − cost**.
- The same 30 orders are played **twice with the seats swapped**, capacity reset to 24
  for the second playing. Higher total score wins; equal totals are a draw.
- **Determinism:** the same seed and the same two bots always produce exactly the same
  duel log. The seed and a short hash of the log are shown on the Arena and Replay
  screens; importing an edited log is refused because its hash no longer matches.

## Screens

1. **Arena / live duel** — choose bot A, bot B and a seed; play, pause, step forward
   and back through all 60 orders (both legs), with both bids, the winner, capacity
   left and running score visible.
2. **Replay** — reopen any finished duel from its seed and step order by order; every
   order explains why it was won or lost, under a large seed + duel-log hash banner.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders,
   same seed set): wins, draws, losses, league points (3 per win, 1 per draw),
   average score, and a head-to-head matrix.
4. **Version comparison** — run version X and version Y against the same three
   opponents on the same seeds; see the total difference and the orders where the
   result changed, biggest swings first.
5. **Developer** — the bot interface, plus JSON export and import of a full duel log.

Built-in deterministic bots: **Sprint** (low bids, volume), **Marge** (margin pricing),
**Taktik v2** (capacity-aware, passes thin orders while scarce), **Taktik v1** (the
previous fixed-share version, kept for comparison), **Zufall-fix** (seeded
pseudo-random) and **Vault** (only bids on fat margin).

## Bot interface

A bot is a plain JavaScript object. It receives only the visible state and returns one
hidden whole-number bid, or `null` to pass:

```js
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
};
```

To add a bot, append an object like this to `BUILT_IN_BOTS` in
`game/src/bot-interface.js`; it immediately appears in the Arena, Replay, Leaderboard
and Version comparison screens. Keep `decideBid` deterministic (derive any randomness
from `state.seed`, as Zufall-fix does) so replays stay exact.

## Duel-log JSON

The Developer screen exports the full duel log (seed, orders, every bid, winner,
capacity and score after each order, totals, hash) as JSON, and imports one back into
Replay after validating its shape and recomputing its hash.

## Layout

- `game/index.html`, `game/style.css` — the app shell
- `game/src/duel-engine.js` — seeded orders, sealed-bid rules, log hash
- `game/src/bot-interface.js` — the bot interface and built-in bots
- `game/src/leaderboard-compare.js` — round-robin and version comparison
- `game/src/duel-log-io.js` — JSON export/import of a duel log
- `game/src/arena-app.js` — the five screens, all driven by the engine
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output`
- `serve.ts` — tiny local static server for `game/`

MIT licensed. No real money, tokens, wallets, payments, sign-in, tracking, analytics,
external fonts or scripts anywhere in the app.
