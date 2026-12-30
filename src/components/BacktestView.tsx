import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TRACKED_TICKERS, type Quote } from "../types.ts";
import {
  buildIllustrativeCandles,
  runBacktest,
  type BacktestStrategy,
} from "../lib/indicators.ts";
import { fmtKES, fmtPct } from "../lib/finance.ts";

interface BacktestViewProps {
  quotes: Quote[];
}

export function BacktestView({ quotes }: BacktestViewProps) {
  const [ticker, setTicker] = useState("SCOM");
  const [strategy, setStrategy] = useState<BacktestStrategy>("sma_cross");
  const [capital, setCapital] = useState("100000");
  const [feePct, setFeePct] = useState("1.76");
  const [fastPeriod, setFastPeriod] = useState("10");
  const [slowPeriod, setSlowPeriod] = useState("30");

  const basePrice = quotes.find((q) => q.ticker === ticker)?.price ?? 30;
  const result = useMemo(() => {
    const candles = buildIllustrativeCandles(ticker, basePrice, 220);
    return runBacktest(
      candles,
      strategy,
      Math.max(1000, Number(capital) || 100000),
      Math.max(0, Number(feePct) || 0),
      Math.max(2, Number(fastPeriod) || 10),
      Math.max(5, Number(slowPeriod) || 30)
    );
  }, [ticker, basePrice, strategy, capital, feePct, fastPeriod, slowPeriod]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
          Strategy backtesting
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Simulate SMA Crossover, RSI Mean Reversion, or Buy &amp; Hold with realistic NSE
          transaction fees against a buy-and-hold benchmark.
        </p>
      </div>

      <div className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
        Simulated historical scenario using deterministic illustrative OHLC data (not a guarantee of
        future live performance).
      </div>

      <div className="panel p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Ticker</span>
          <select
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
          >
            {TRACKED_TICKERS.map((m) => (
              <option key={m.ticker} value={m.ticker}>
                {m.ticker}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Strategy</span>
          <select
            value={strategy}
            onChange={(e) => setStrategy(e.target.value as BacktestStrategy)}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
          >
            <option value="sma_cross">SMA Crossover</option>
            <option value="rsi_reversion">RSI Mean Reversion</option>
            <option value="buy_hold">Buy &amp; Hold</option>
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Starting capital (KES)</span>
          <input
            type="number"
            min="1000"
            value={capital}
            onChange={(e) => setCapital(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Fee per side (%)</span>
          <input
            type="number"
            step="0.05"
            min="0"
            value={feePct}
            onChange={(e) => setFeePct(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Fast SMA</span>
          <input
            type="number"
            min="2"
            max="100"
            value={fastPeriod}
            onChange={(e) => setFastPeriod(e.target.value)}
            disabled={strategy !== "sma_cross"}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num disabled:opacity-40"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">Slow SMA</span>
          <input
            type="number"
            min="5"
            max="200"
            value={slowPeriod}
            onChange={(e) => setSlowPeriod(e.target.value)}
            disabled={strategy !== "sma_cross"}
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num disabled:opacity-40"
          />
        </label>
      </div>

      <div className="panel p-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Ending equity</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {fmtKES(result.finalValue, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Strategy return</div>
          <div
            className={`text-xl font-semibold num mt-1 ${
              result.totalReturnPct >= 0 ? "text-[#10B981]" : "text-rose-500"
            }`}
          >
            {result.totalReturnPct >= 0 ? "+" : ""}
            {fmtPct(result.totalReturnPct, 2)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 num">
            Benchmark: {fmtPct(result.benchmarkReturnPct, 2)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Max drawdown</div>
          <div className="text-xl font-semibold num mt-1 text-rose-600 dark:text-rose-400">
            -{fmtPct(result.maxDrawdownPct, 2)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Win rate / trades</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {result.winRatePct !== null ? fmtPct(result.winRatePct, 0) : "n/a"}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 num">
            {result.trades.length} executions
          </div>
        </div>
      </div>

      <div className="panel p-5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] mb-4">
          Equity curve vs Buy &amp; Hold benchmark (KES)
        </h3>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={result.equityCurve}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} minTickGap={30} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Line
                type="monotone"
                dataKey="strategy"
                name="Strategy"
                stroke="#10B981"
                dot={false}
                strokeWidth={2}
              />
              <Line
                type="monotone"
                dataKey="benchmark"
                name="Buy & Hold"
                stroke="#D4AF37"
                dot={false}
                strokeWidth={1.8}
                strokeDasharray="4 4"
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      {result.trades.length > 0 && (
        <div className="panel overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 px-4 text-left font-medium">Date</th>
                <th className="py-2.5 px-4 text-left font-medium">Side</th>
                <th className="py-2.5 px-4 text-right font-medium">Price</th>
                <th className="py-2.5 px-4 text-right font-medium">Shares</th>
                <th className="py-2.5 px-4 text-right font-medium">Net Value</th>
                <th className="py-2.5 px-4 text-right font-medium">Trade P&amp;L %</th>
              </tr>
            </thead>
            <tbody>
              {result.trades.slice(0, 20).map((t, i) => (
                <tr key={i} className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                  <td className="py-2 px-4 num">{t.date}</td>
                  <td className={`py-2 px-4 font-medium ${t.side === "BUY" ? "text-[#10B981]" : "text-rose-500"}`}>
                    {t.side}
                  </td>
                  <td className="py-2 px-4 text-right num">{t.price.toFixed(2)}</td>
                  <td className="py-2 px-4 text-right num">{t.shares.toLocaleString("en-KE")}</td>
                  <td className="py-2 px-4 text-right num">{fmtKES(t.value, 0)}</td>
                  <td className={`py-2 px-4 text-right num ${t.pnlPct === undefined ? "text-slate-400" : t.pnlPct >= 0 ? "text-[#10B981]" : "text-rose-500"}`}>
                    {t.pnlPct === undefined ? "—" : fmtPct(t.pnlPct, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
