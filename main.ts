// Tranche Harvest Basket — BTC Ledger bot (btc-ledger/v1)
//
// Mechanism (per asset, fully independent):
//   * Core: on the asset's first candle, buy 25% of total holdings E.
//     The core is then held for the whole run (never sold).
//   * Sleeve: while no sleeve is open, watch the last 32 closes. When
//     the close is at least 200 bps below the highest of those 32
//     closes, buy a swing sleeve of 20% of E. The sleeve's fill price
//     is the open of the next candle for that asset.
//   * Harvest: when the close reaches +250 bps over the sleeve fill,
//     sell 20% of E (the sleeve), then cool down for 2 candles of that
//     asset before a new sleeve may be opened. The sleeve cycle can
//     repeat indefinitely; the core is never touched.
//
// The bot mirrors the engine ledger exactly (BigInt only, floor
// division, 0.3% fee): pending orders fill at the open of the next
// candle for their own asset, buys are sized as floor(E * pct / 100)
// against unreserved BTC, sells are capped at the held quantity.
// No imports, no network, no randomness, no clock: deterministic.

const SCALE = 1000000000000n; // 10^12, position unit scale
const FEE_NUM = 9970n; // 1 - 0.3% fee
const FEE_DEN = 10000n;
const START_BTC = 1000000000000n; // 1e12 pBTC

const CORE_PCT = 25;
const ADD_PCT = 20;
const DIP_BPS = 200n;
const TP_BPS = 250n;
const LOOKBACK = 32;
const COOLDOWN = 2;

type PendingOrder =
  | { asset: string; side: "buy"; spend: bigint }
  | { asset: string; side: "sell"; qty: bigint };

interface StratState {
  coreIn: boolean;
  coreEntry: bigint | null;
  sleeve: bigint | null; // sleeve fill price (open of the fill candle)
  sleevePeak: bigint;
  sleevePending: boolean;
  cd: number;
}

// ---- ledger state (exact mirror of the engine) ----
let btc: bigint = START_BTC;
const pos = new Map<string, bigint>();
const latest = new Map<string, bigint | null>();
const closesHist = new Map<string, bigint[]>();
let pending: PendingOrder[] = [];

function posOf(asset: string): bigint {
  const q = pos.get(asset);
  return q === undefined ? 0n : q;
}

function equity(): bigint {
  let e = btc;
  for (const [asset, px] of latest) {
    if (px !== null && px !== undefined) {
      e += (posOf(asset) * px) / SCALE;
    }
  }
  return e;
}

// Step 1 of the ledger: fill every pending order for `asset` at this
// candle's open, in queue order; orders for other assets stay pending.
function fillPending(asset: string, open: bigint): void {
  const rest: PendingOrder[] = [];
  for (const o of pending) {
    if (o.asset !== asset) {
      rest.push(o);
      continue;
    }
    if (o.side === "buy") {
      const qty = ((o.spend * FEE_NUM) / FEE_DEN) * SCALE / open;
      if (qty > 0n) {
        btc -= o.spend;
        pos.set(asset, posOf(asset) + qty);
      }
      // qty == 0: the order vanishes, BTC is not taken.
    } else {
      const proceeds = ((o.qty * open) / SCALE) * FEE_NUM / FEE_DEN;
      btc += proceeds;
      pos.set(asset, posOf(asset) - o.qty);
    }
  }
  pending = rest;
}

// Step 4 (buy): size the spend against equity and unreserved BTC.
// Returns true when the order was queued.
function queueBuy(asset: string, pct: number): boolean {
  const e = equity();
  const spend = (e * BigInt(pct)) / 100n;
  let reserved = 0n;
  for (const o of pending) {
    if (o.side === "buy") reserved += o.spend;
  }
  if (spend <= 0n || spend > btc - reserved) return false;
  pending.push({ asset: asset, side: "buy", spend: spend });
  return true;
}

// Step 4 (sell): size the quantity against equity at the latest close,
// capped at the held quantity. Returns true when the order was queued.
function queueSell(asset: string, pct: number): boolean {
  const held = posOf(asset);
  if (held === 0n) return false;
  const px = latest.get(asset);
  if (px === null || px === undefined) return false;
  const e = equity();
  let amt = ((e * BigInt(pct)) / 100n) * SCALE / px;
  if (amt >= held) amt = held;
  if (amt === 0n) return false;
  pending.push({ asset: asset, side: "sell", qty: amt });
  return true;
}

// ---- strategy state (per asset) ----
const strat = new Map<string, StratState>();

function stratOf(asset: string): StratState {
  let s = strat.get(asset);
  if (s === undefined) {
    s = {
      coreIn: false,
      coreEntry: null,
      sleeve: null,
      sleevePeak: 0n,
      sleevePending: false,
      cd: 0,
    };
    strat.set(asset, s);
  }
  return s;
}

type Decision = { action: "hold" } | { action: "buy" | "sell"; pct: number };

// Tranche Harvest decision for one asset line. The ledger steps for
// this line (fills, latest, history) have already been applied.
// State mutations made here persist even when the ledger guard below
// rejects the resulting order (exactly as in the reference lab).
function decide(asset: string, open: bigint, price: bigint): Decision {
  const st = stratOf(asset);

  if (!st.coreIn) {
    st.coreIn = true;
    return { action: "buy", pct: CORE_PCT };
  }
  if (posOf(asset) > 0n && st.coreEntry === null) {
    st.coreEntry = open;
  }
  // A sleeve ordered on the previous candle of this asset fills at
  // this candle's open.
  if (st.sleevePending) {
    st.sleeve = open;
    st.sleevePeak = open > price ? open : price;
    st.sleevePending = false;
  }
  if (st.sleeve !== null) {
    if (price > st.sleevePeak) st.sleevePeak = price;
    // Harvest the sleeve at +250 bps over its fill price.
    if (price * 10000n >= st.sleeve * (10000n + TP_BPS)) {
      st.sleeve = null;
      st.cd = COOLDOWN;
      return { action: "sell", pct: ADD_PCT };
    }
    return { action: "hold" };
  }
  if (st.cd > 0) {
    st.cd -= 1;
    return { action: "hold" };
  }
  const closes = closesHist.get(asset);
  if (closes !== undefined && closes.length >= LOOKBACK) {
    let hi = closes[closes.length - 1];
    for (let i = closes.length - LOOKBACK; i < closes.length; i++) {
      if (closes[i] > hi) hi = closes[i];
    }
    // Dip-buy a new sleeve: close at least 200 bps under the 32-high.
    if (price * 10000n <= hi * (10000n - DIP_BPS)) {
      st.sleevePending = true;
      return { action: "buy", pct: ADD_PCT };
    }
  }
  return { action: "hold" };
}

// One input line -> exactly one output line.
function handleLine(line: string): string {
  let parsed: { asset?: unknown; open?: unknown; close?: unknown };
  try {
    parsed = JSON.parse(line);
  } catch {
    return '{"action":"hold"}';
  }
  if (
    typeof parsed.asset !== "string" ||
    typeof parsed.open !== "string" ||
    typeof parsed.close !== "string"
  ) {
    return '{"action":"hold"}';
  }
  const asset = parsed.asset;
  let open: bigint;
  let close: bigint;
  try {
    open = BigInt(parsed.open);
    close = BigInt(parsed.close);
  } catch {
    return '{"action":"hold"}';
  }

  // Ledger step 1: fill this asset's pending orders at this open.
  fillPending(asset, open);
  // Ledger step 2: record the latest close and extend the history.
  latest.set(asset, close);
  let closes = closesHist.get(asset);
  if (closes === undefined) {
    closes = [];
    closesHist.set(asset, closes);
  }
  closes.push(close);
  // Ledger step 3: strategy decision.
  const d = decide(asset, open, close);
  // Ledger step 4: queue the order if the ledger guard accepts it.
  if (d.action === "buy") {
    if (queueBuy(asset, d.pct)) return `{"action":"buy","pct":${d.pct}}`;
    return '{"action":"hold"}';
  }
  if (d.action === "sell") {
    if (queueSell(asset, d.pct)) return `{"action":"sell","pct":${d.pct}}`;
    return '{"action":"hold"}';
  }
  return '{"action":"hold"}';
}

// ---- I/O: answer every line before reading the next chunk ----
// process.stdin is consumed as an async iterable of Buffers; lines are
// split on "\n" (UTF-8) and each line is answered in order, waiting for
// stdout drain whenever a write reports a full buffer.
async function main(): Promise<void> {
  let buf = "";
  for await (const chunk of process.stdin) {
    buf += (chunk as Buffer).toString("utf8");
    let idx = buf.indexOf("\n");
    while (idx >= 0) {
      const line = buf.slice(0, idx);
      buf = buf.slice(idx + 1);
      if (line.length > 0) {
        const out = handleLine(line) + "\n";
        if (!process.stdout.write(out)) {
          await new Promise<void>((resolve) => {
            process.stdout.once("drain", () => resolve());
          });
        }
      }
      idx = buf.indexOf("\n");
    }
  }
  if (buf.length > 0) {
    process.stdout.write(handleLine(buf) + "\n");
  }
}

main();
