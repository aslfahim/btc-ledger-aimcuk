# Tranche Harvest Basket

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-aimcuk/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/aslfahim/btc-ledger-aimcuk/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the BTC Ledger bounty on make.fun: start with
1 BTC of paper money and trade ETH, SOL and RAY against BTC on
15-minute candles, keeping as much BTC as possible.

**Mechanism.** Per asset, the bot holds a **core** of 25% of total
holdings, bought on the first candle and never sold. On top of the
core it runs a repeating **sleeve**: when the close dips at least
200 bps below the highest of the last 32 closes, it buys a 20% swing
tranche, and it sells that tranche once the close reaches +250 bps
over the sleeve's fill price, then cools down for 2 candles before
the next dip-buy. See [STRATEGY.md](STRATEGY.md) for the full rules
and parameters.

## Run

```sh
node main.ts
```

Reads one JSON candle line per line on stdin, answers exactly one JSON
decision (`{"action":"hold"}`, `{"action":"buy","pct":N}` or
`{"action":"sell","pct":N}`) per line on stdout. Node 24 runs the
TypeScript directly; no dependencies, no network, fully deterministic
(BigInt math only).

## Practice-window result (local scorer)

- Full window: score **1,040,497,336,885** (final 1,070,067,862,907
  pBTC, worst drawdown 2.763%, 12 filled trades)
- Half 1: 988,884,341,563 · Half 2: 1,035,543,619,590

## License

MIT
