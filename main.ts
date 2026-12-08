// Donchian Breakout Bot — BTC Ledger (btc-ledger/v1)
//
// Strategy: classic Donchian channel breakout, one channel per asset.
//   * Entry (flat): the candle closes ABOVE the highest high of the
//     previous 20 candles -> buy 50% of total holdings.
//   * Exit (holding): the candle closes BELOW the lowest low of the
//     previous 10 candles (channel breakdown) -> sell 100%; or the
//     close falls 1.5% below the highest close since entry (trailing
//     stop) -> sell 100%.
//   * No re-entry cooldown: a fresh breakout may be taken at once.
//   * The bot is fully deterministic: BigInt integer math only, no
//     randomness, no time, no network. Two runs give identical answers.
//
// Why Donchian here: the score rewards keeping BTC while keeping the
// worst drawdown shallow. A 20-step (5-hour) channel only lets the bot
// in when an asset has just printed a genuine new high against BTC, so
// it rides real momentum and stays flat through chop; the 10-step
// breakdown exit plus the 1.5% trailing stop cut losers before a
// drawdown can deepen. 50% sizing caps any single asset at half the
// book, so one false breakout can never sink the equity curve.
//
// Mechanics notes (from the competition rules):
//   * Orders fill at the NEXT candle's open, so the bot tracks its own
//     pending order per asset and only marks itself "holding" once the
//     next candle for that asset arrives (the fill step).
//   * A buy of N% spends floor(E * N / 100) where E is total holdings.
//     Two 50% buys in the same step are affordable from a flat book;
//     a third would be rejected, which is fine: the basket is at most
//     two assets at a time.
//   * Prices are decimal integer strings in pBTC; they exceed the
//     safe-integer range, so every comparison uses BigInt.

import * as readline from "node:readline";

const CHANNEL_N = 20; // entry channel length (candles)
const EXIT_M = 10; // breakdown channel length (candles)
const TRAIL_BPS = 150; // trailing stop: 1.5% below post-entry peak close
const BUY_PCT = 50; // percent of total holdings per entry
const STEP_MS = 15 * 60 * 1000;

type Side = "buy" | "sell";

interface AssetState {
  highs: bigint[];
  lows: bigint[];
  held: boolean;
  peak: bigint; // highest close since entry (0 when flat)
  pending: { side: Side; t: number } | null;
}

const state = new Map<string, AssetState>();

function assetState(asset: string): AssetState {
  let s = state.get(asset);
  if (s === undefined) {
    s = { highs: [], lows: [], held: false, peak: 0n, pending: null };
    state.set(asset, s);
  }
  return s;
}

function maxOf(values: bigint[]): bigint | null {
  if (values.length === 0) return null;
  let m = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] > m) m = values[i];
  }
  return m;
}

function minOf(values: bigint[]): bigint | null {
  if (values.length === 0) return null;
  let m = values[0];
  for (let i = 1; i < values.length; i++) {
    if (values[i] < m) m = values[i];
  }
  return m;
}

function decide(line: string): string {
  let parsed: { asset?: unknown; t?: unknown; high?: unknown; low?: unknown; close?: unknown };
  try {
    parsed = JSON.parse(line);
  } catch {
    return '{"action":"hold"}';
  }
  if (
    typeof parsed.asset !== "string" ||
    typeof parsed.t !== "number" ||
    typeof parsed.high !== "string" ||
    typeof parsed.low !== "string" ||
    typeof parsed.close !== "string"
  ) {
    return '{"action":"hold"}';
  }

  const st = assetState(parsed.asset);
  const t = parsed.t;
  let close: bigint;
  let high: bigint;
  let low: bigint;
  try {
    close = BigInt(parsed.close);
    high = BigInt(parsed.high);
    low = BigInt(parsed.low);
  } catch {
    return '{"action":"hold"}';
  }

  // The pending order from the previous line for this asset fills at
  // this candle's open (exactly one step later). If this asset had no
  // candle at the next step, the order was rejected outright (rules:
  // "an order whose asset has no candle at the next step" does not
  // fill), so a later t means no fill either way — clear it.
  if (st.pending !== null) {
    if (t === st.pending.t + STEP_MS) {
      st.held = st.pending.side === "buy";
      st.peak = st.held ? close : 0n;
    }
    st.pending = null;
  }

  // Channel levels from PREVIOUS candles only (current candle excluded,
  // so the signal can never peek at its own high/low).
  const entryHigh =
    st.highs.length >= CHANNEL_N ? maxOf(st.highs.slice(-CHANNEL_N)) : null;
  const exitLow =
    st.lows.length >= EXIT_M ? minOf(st.lows.slice(-EXIT_M)) : null;

  st.highs.push(high);
  st.lows.push(low);

  if (st.held) {
    if (close > st.peak) st.peak = close;
    // Trailing stop: 1.5% below the post-entry peak close.
    if (close * 10000n <= (st.peak * BigInt(10000 - TRAIL_BPS))) {
      st.pending = { side: "sell", t };
      return '{"action":"sell","pct":100}';
    }
    // Channel breakdown exit.
    if (exitLow !== null && close < exitLow) {
      st.pending = { side: "sell", t };
      return '{"action":"sell","pct":100}';
    }
    return '{"action":"hold"}';
  }

  // Flat: enter on a 20-step Donchian breakout.
  if (entryHigh !== null && close > entryHigh) {
    st.pending = { side: "buy", t };
    return `{"action":"buy","pct":${BUY_PCT}}`;
  }
  return '{"action":"hold"}';
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line: string) => {
  process.stdout.write(decide(line) + "\n");
});
