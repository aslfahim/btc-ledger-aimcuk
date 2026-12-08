# Donchian Breakout Bot

[![make.fun bounty](https://img.shields.io/badge/make.fun-bounty-blue)](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A trading bot for the [BTC Ledger: Trade 14 Assets, Keep the Most BTC](https://make.fun/c/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) bounty on make.fun.

The bot starts with 1 BTC of paper money and trades ETH, SOL and RAY
against BTC on 15-minute candles. It enters on a **20-step Donchian
channel breakout** (close above the highest high of the previous 20
candles) with **50% of total holdings**, and exits on a **10-step
channel breakdown** or a **1.5% trailing stop**. See
[STRATEGY.md](STRATEGY.md) for the full rules.

## Run

```sh
node main.ts
```

Reads one JSON candle line per line on stdin, answers one JSON decision
(`hold`, `buy`, `sell`) per line on stdout. Node 22, no dependencies,
no network, fully deterministic (BigInt math only).

## Practice-window result (local scorer)

- Full window: score **935,390,811,421** (final 970,531,003,335 pBTC,
  worst drawdown 3.62%, 22 filled trades)
- Half 1: 965,783,092,439 · Half 2: 946,270,256,881
