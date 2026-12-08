# STRATEGY.md — Tranche Harvest Basket

## Idea

A two-layer basket per asset (ETH, SOL, RAY, each quoted in BTC):

1. **Core (held):** a permanent 25%-of-equity position per asset,
   bought on the asset's first candle and never sold. The core keeps
   the basket exposed to any sustained rise against BTC without paying
   repeated entry fees.
2. **Sleeve (swing tranche):** an independent 20%-of-equity tranche
   that dip-buys weakness and is harvested on the bounce. The sleeve
   cycles repeatedly; the core underneath it is never touched.

The score rewards ending with the most BTC while penalising the worst
drawdown, so the design keeps most of the book in a steady core and
lets only a bounded sleeve churn — dip entries and quick +250 bps
harvests harvest the range-bound volatility instead of chasing it.

## Rules

Per asset, the bot keeps the history of closes and one sleeve slot.

**Core entry.** On the asset's first candle, buy **25% of total
holdings E**. There is no core exit.

**Sleeve entry (no sleeve open, cooldown over).** If at least 32
closes are known and the close is **at least 200 bps below the highest
of the last 32 closes** (including the current one), buy **20% of E**.
The sleeve's fill price is the **open of the next candle** for that
asset (orders fill one candle later).

**Sleeve harvest.** While a sleeve is open, track its peak close. When
the close reaches **+250 bps over the sleeve fill price**, sell **20%
of E** (the sleeve) and start a **cooldown of 2 candles** of that asset
before a new sleeve may be opened. There is no trailing stop on the
sleeve (`trail = 0`) and no catastrophic stop: a sleeve that never
bounces simply rides alongside the core.

## Parameters

| Parameter | Value | Meaning |
|---|---|---|
| `core` | 25 | core size, % of total holdings E |
| `add` | 20 | sleeve size, % of E (buy and harvest sell) |
| `dip` | 200 bps | dip below the 32-close high that arms a sleeve buy |
| `tp` | 250 bps | take-profit over the sleeve fill price |
| `trail` | 0 | trailing stop on the sleeve (disabled) |
| `L` | 32 | lookback window (closes) for the dip reference high |
| `cooldown` | 2 | candles after a harvest before a new sleeve |

## Mechanics

- Orders fill at the next candle's open for that asset, with a 0.3%
  fee. A buy of N% spends `floor(E * N / 100)` where E is total
  holdings (BTC + all positions marked at their latest closes); the
  order is dropped if the spend exceeds unreserved BTC. A sell of N%
  converts `floor(E * N / 100)` of value at the latest close, capped
  at the held quantity.
- The bot mirrors this ledger internally with exact `BigInt`
  arithmetic (floor division, non-negative values only), so its view
  of cash, positions and pending orders matches the engine's.
- Prices are decimal integer strings in pBTC and exceed the
  safe-integer range, so every comparison uses `BigInt`.
- Fully deterministic: no imports beyond the runtime globals, no
  network, no randomness, no clock. Two runs give identical decisions
  on every line (verified: byte-identical answer streams).

## Practice-window result (local scorer, BTC-quoted feed)

- Full window (288 steps): score **1,040,497,336,885** — final
  1,070,067,862,907 pBTC, worst drawdown 2.763%, 12 filled trades.
- Half 1 (steps 1–144): score **988,884,341,563**, drawdown 1.547%,
  8 filled trades.
- Half 2 (steps 145–288): score **1,035,543,619,590**, drawdown
  2.287%, 8 filled trades.

Only 12 filled trades over the whole window (3 core buys plus a
handful of sleeve cycles), so fee drag stays minimal while the sleeve
still converts the deepest dips into harvested BTC.
