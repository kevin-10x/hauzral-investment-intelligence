export interface CandlePoint {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface SeriesPoint {
  time: string;
  value: number;
}

// Deterministic illustrative OHLC series for exploring technical indicators & backtesting
// when fewer than 10 live daily price snapshots have been accumulated.
export function buildIllustrativeCandles(ticker: string, basePrice = 30, days = 160): CandlePoint[] {
  let seed = 0;
  for (let i = 0; i < ticker.length; i += 1) {
    seed = (seed * 31 + ticker.charCodeAt(i)) >>> 0;
  }
  const rand = () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  const out: CandlePoint[] = [];
  let price = Math.max(2, basePrice * 0.88);
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - Math.floor(days * 1.45));

  const cursor = new Date(start);
  let count = 0;
  while (count < days) {
    const dow = cursor.getUTCDay();
    if (dow !== 0 && dow !== 6) {
      const drift = 0.0011 + Math.sin(count / 14) * 0.004;
      const shock = (rand() - 0.48) * 0.032;
      const open = price;
      const close = Math.max(1, open * (1 + drift + shock));
      const range = Math.max(open, close) * (0.006 + rand() * 0.02);
      const high = Math.max(open, close) + range * 0.6;
      const low = Math.max(0.5, Math.min(open, close) - range * 0.6);
      const volume = Math.round(120_000 + rand() * 980_000);
      out.push({
        time: cursor.toISOString().slice(0, 10),
        open: Number(open.toFixed(2)),
        high: Number(high.toFixed(2)),
        low: Number(low.toFixed(2)),
        close: Number(close.toFixed(2)),
        volume,
      });
      price = close;
      count += 1;
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

export function calcSMA(candles: CandlePoint[], period: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i += 1) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) {
      out.push({ time: candles[i].time, value: Number((sum / period).toFixed(2)) });
    }
  }
  return out;
}

export function calcEMA(candles: CandlePoint[], period: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  if (candles.length < period) return out;
  const k = 2 / (period + 1);
  let ema = candles.slice(0, period).reduce((s, c) => s + c.close, 0) / period;
  out.push({ time: candles[period - 1].time, value: Number(ema.toFixed(2)) });
  for (let i = period; i < candles.length; i += 1) {
    ema = candles[i].close * k + ema * (1 - k);
    out.push({ time: candles[i].time, value: Number(ema.toFixed(2)) });
  }
  return out;
}

export function calcBollinger(
  candles: CandlePoint[],
  period = 20,
  mult = 2
): { upper: SeriesPoint[]; lower: SeriesPoint[]; middle: SeriesPoint[] } {
  const upper: SeriesPoint[] = [];
  const lower: SeriesPoint[] = [];
  const middle: SeriesPoint[] = [];
  for (let i = period - 1; i < candles.length; i += 1) {
    const slice = candles.slice(i - period + 1, i + 1);
    const mean = slice.reduce((s, c) => s + c.close, 0) / period;
    const variance = slice.reduce((s, c) => s + Math.pow(c.close - mean, 2), 0) / period;
    const sd = Math.sqrt(variance);
    const time = candles[i].time;
    middle.push({ time, value: Number(mean.toFixed(2)) });
    upper.push({ time, value: Number((mean + mult * sd).toFixed(2)) });
    lower.push({ time, value: Number(Math.max(0, mean - mult * sd).toFixed(2)) });
  }
  return { upper, lower, middle };
}

export function calcRSI(candles: CandlePoint[], period = 14): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  if (candles.length <= period) return out;
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i += 1) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses -= diff;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  out.push({ time: candles[period].time, value: Number((100 - 100 / (1 + rs0)).toFixed(1)) });

  for (let i = period + 1; i < candles.length; i += 1) {
    const diff = candles[i].close - candles[i - 1].close;
    avgGain = (avgGain * (period - 1) + (diff > 0 ? diff : 0)) / period;
    avgLoss = (avgLoss * (period - 1) + (diff < 0 ? -diff : 0)) / period;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    out.push({ time: candles[i].time, value: Number((100 - 100 / (1 + rs)).toFixed(1)) });
  }
  return out;
}

export type BacktestStrategy = "sma_cross" | "rsi_reversion" | "buy_hold";

export interface BacktestTrade {
  date: string;
  side: "BUY" | "SELL";
  price: number;
  shares: number;
  value: number;
  pnlPct?: number;
}

export interface BacktestResult {
  equityCurve: Array<{ day: string; strategy: number; benchmark: number }>;
  trades: BacktestTrade[];
  finalValue: number;
  totalReturnPct: number;
  benchmarkReturnPct: number;
  maxDrawdownPct: number;
  winRatePct: number | null;
}

export function runBacktest(
  candles: CandlePoint[],
  strategy: BacktestStrategy,
  initialCapital: number,
  feePct: number,
  fastPeriod = 10,
  slowPeriod = 30
): BacktestResult {
  const feeRate = Math.max(0, feePct) / 100;
  let cash = initialCapital;
  let shares = 0;
  let entryPrice = 0;
  const trades: BacktestTrade[] = [];
  const winFlags: boolean[] = [];

  const fastMap = new Map(calcSMA(candles, fastPeriod).map((p) => [p.time, p.value]));
  const slowMap = new Map(calcSMA(candles, slowPeriod).map((p) => [p.time, p.value]));
  const rsiMap = new Map(calcRSI(candles, 14).map((p) => [p.time, p.value]));

  const basePrice = candles[0]?.close || 1;
  const equityCurve: Array<{ day: string; strategy: number; benchmark: number }> = [];
  let peak = initialCapital;
  let maxDrawdown = 0;

  for (let i = 0; i < candles.length; i += 1) {
    const c = candles[i];
    const prev = i > 0 ? candles[i - 1] : null;

    if (strategy === "buy_hold" && i === 0) {
      const qty = Math.floor(cash / (c.close * (1 + feeRate)));
      if (qty > 0) {
        const value = qty * c.close * (1 + feeRate);
        cash -= value;
        shares = qty;
        entryPrice = c.close;
        trades.push({ date: c.time, side: "BUY", price: c.close, shares: qty, value });
      }
    } else if (strategy === "sma_cross" && prev) {
      const f = fastMap.get(c.time);
      const s = slowMap.get(c.time);
      const pf = fastMap.get(prev.time);
      const ps = slowMap.get(prev.time);
      if (f !== undefined && s !== undefined && pf !== undefined && ps !== undefined) {
        if (pf <= ps && f > s && shares === 0) {
          const qty = Math.floor(cash / (c.close * (1 + feeRate)));
          if (qty > 0) {
            const value = qty * c.close * (1 + feeRate);
            cash -= value;
            shares = qty;
            entryPrice = c.close;
            trades.push({ date: c.time, side: "BUY", price: c.close, shares: qty, value });
          }
        } else if (pf >= ps && f < s && shares > 0) {
          const gross = shares * c.close;
          const proceeds = gross * (1 - feeRate);
          const pnlPct = ((c.close - entryPrice) / entryPrice) * 100;
          winFlags.push(pnlPct > 0);
          trades.push({ date: c.time, side: "SELL", price: c.close, shares, value: proceeds, pnlPct });
          cash += proceeds;
          shares = 0;
        }
      }
    } else if (strategy === "rsi_reversion") {
      const rsi = rsiMap.get(c.time);
      if (rsi !== undefined) {
        if (rsi < 35 && shares === 0) {
          const qty = Math.floor(cash / (c.close * (1 + feeRate)));
          if (qty > 0) {
            const value = qty * c.close * (1 + feeRate);
            cash -= value;
            shares = qty;
            entryPrice = c.close;
            trades.push({ date: c.time, side: "BUY", price: c.close, shares: qty, value });
          }
        } else if (rsi > 65 && shares > 0) {
          const gross = shares * c.close;
          const proceeds = gross * (1 - feeRate);
          const pnlPct = ((c.close - entryPrice) / entryPrice) * 100;
          winFlags.push(pnlPct > 0);
          trades.push({ date: c.time, side: "SELL", price: c.close, shares, value: proceeds, pnlPct });
          cash += proceeds;
          shares = 0;
        }
      }
    }

    const eq = cash + shares * c.close;
    const bench = initialCapital * (c.close / basePrice);
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;
    equityCurve.push({
      day: c.time,
      strategy: Number(eq.toFixed(0)),
      benchmark: Number(bench.toFixed(0)),
    });
  }

  const finalValue = equityCurve[equityCurve.length - 1]?.strategy ?? initialCapital;
  const benchFinal = equityCurve[equityCurve.length - 1]?.benchmark ?? initialCapital;

  return {
    equityCurve,
    trades,
    finalValue,
    totalReturnPct: ((finalValue - initialCapital) / initialCapital) * 100,
    benchmarkReturnPct: ((benchFinal - initialCapital) / initialCapital) * 100,
    maxDrawdownPct: maxDrawdown,
    winRatePct: winFlags.length > 0 ? (winFlags.filter(Boolean).length / winFlags.length) * 100 : null,
  };
}
