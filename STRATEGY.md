# STRATEGY.md — Donchian Breakout Bot

## Idea

A classic Donchian channel breakout bot, one channel per asset (ETH, SOL,
RAY, each quoted in BTC). The bot only buys an asset when it has just
printed a genuine new high against BTC, rides the move while the channel
holds, and exits the moment the channel breaks down or a trailing stop
is hit. It stays flat through chop — no trades, no fees, no drawdown.

## Rules

Per asset, the bot keeps the history of candle highs, lows and closes.

**Entry (flat only).** If the candle closes **above the highest high of
the previous 20 candles** (5 hours), buy **50% of total holdings**.

- The current candle is excluded from the channel, so the signal can
  never peek at its own high.
- 50% sizing caps any single asset at half the book; at most two assets
  can be entered in the same step from a flat book (a third 50% buy is
  rejected by the engine for insufficient BTC), so one false breakout
  can never sink the equity curve.

**Exit (holding).** Sell **100%** of the position when either fires:

1. **Channel breakdown:** the candle closes **below the lowest low of
   the previous 10 candles**.
2. **Trailing stop:** the close falls **1.5% below the highest close
   since entry**.

No re-entry cooldown: a fresh breakout may be taken immediately after
an exit.

## Why this fits the scoring

Score = final BTC × (1 − worst drawdown). The 20-step channel only lets
the bot in on a confirmed new high, so it captures real momentum instead
of noise; the 10-step breakdown exit plus the 1.5% trailing stop cut
losers before a drawdown can deepen; 50% sizing limits the damage of
any single false breakout. Few, high-conviction trades also keep the
0.3% fee drag small.

## Mechanics

- Orders fill at the next candle's open, so the bot tracks its own
  pending order per asset and only marks itself "holding" once the next
  candle for that asset arrives. If an asset has no candle at the next
  step, the order is rejected and the bot stays flat.
- All prices are decimal integer strings in pBTC and exceed the
  safe-integer range, so every comparison uses `BigInt`.
- Fully deterministic: integer math only, no randomness, no time, no
  network. Two runs give identical decisions on every line.

## Practice-window result (local scorer, kit dataset)

- Full window (288 steps): score **935,390,811,421** — final
  970,531,003,335 pBTC, worst drawdown 3.62%, 22 filled trades.
- Half 1 (steps 1–144): 965,783,092,439. Half 2 (steps 145–288):
  946,270,256,881.

Honest caveat: on the practice window all three assets fell against
BTC (ETH −2.8%, SOL −5.0%, RAY −2.5%) while ranging ±7% intraday, so a
pure breakout system that waits for new highs and pays 0.3% per trade
underperforms buy-and-hold there. The design is deliberately
trend-following: on a final window with a sustained directional move it
is built to ride it; on a range-bound window it trades little and stays
near flat. It is one genuinely different mechanism among the entries,
not a tuned copy of the dip-buy probe.
