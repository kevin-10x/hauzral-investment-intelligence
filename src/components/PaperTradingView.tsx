import { useEffect, useMemo, useState, type FormEvent } from "react";
import { RotateCcw } from "lucide-react";
import { TRACKED_TICKERS, type Quote } from "../types.ts";
import { fmtKES, fmtNum, fmtPct } from "../lib/finance.ts";

interface PaperPosition {
  ticker: string;
  shares: number;
  avgCost: number;
}

interface PaperOrder {
  id: string;
  time: string;
  ticker: string;
  side: "BUY" | "SELL";
  shares: number;
  price: number;
  fee: number;
  total: number;
}

interface PaperState {
  cash: number;
  positions: PaperPosition[];
  orders: PaperOrder[];
}

const PREVIEW = import.meta.env.MODE === "render-preview";
const STORAGE_KEY = "hauzral-paper-trading-v1";
const STARTING_CASH = 1_000_000;
const DEFAULT_REF_PRICES: Record<string, number> = {
  SCOM: 24.5,
  EQTY: 52.75,
  KCB: 46.2,
  COOP: 17.5,
  EABL: 185,
  ABSA: 18.2,
  NCBA: 48.0,
  SCBK: 270,
  KEGN: 4.5,
  KPLC: 6.1,
  BAT: 375,
  SBIC: 145,
  IMH: 34,
  DTK: 72,
  JUB: 195,
  CTUM: 12.8,
};

function loadInitialState(): PaperState {
  if (PREVIEW) return { cash: STARTING_CASH, positions: [], orders: [] };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as PaperState;
      if (typeof parsed.cash === "number" && Array.isArray(parsed.positions)) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { cash: STARTING_CASH, positions: [], orders: [] };
}

export function PaperTradingView({ quotes }: { quotes: Quote[] }) {
  const [state, setState] = useState<PaperState>(loadInitialState);
  const [ticker, setTicker] = useState("SCOM");
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [shares, setShares] = useState("100");
  const [feePct, setFeePct] = useState("1.76");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (PREVIEW) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage errors
    }
  }, [state]);

  const quoteMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q.price])), [quotes]);
  const getPrice = (t: string) => quoteMap.get(t) ?? DEFAULT_REF_PRICES[t] ?? 25;
  const usingReference = quotes.length === 0;

  const summary = useMemo(() => {
    const equityVal = state.positions.reduce((s, p) => s + p.shares * getPrice(p.ticker), 0);
    const total = state.cash + equityVal;
    const pnl = total - STARTING_CASH;
    return { equityVal, total, pnl, pnlPct: (pnl / STARTING_CASH) * 100 };
  }, [state, quoteMap]);

  function handleTrade(e: FormEvent) {
    e.preventDefault();
    if (PREVIEW) { setError("Trading is disabled in the read-only sample preview."); return; }
    setError(null);
    const qty = Math.floor(Number(shares));
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Enter a positive whole number of shares.");
      return;
    }
    const price = getPrice(ticker);
    const feeRate = Math.max(0, Number(feePct) || 0) / 100;
    const gross = qty * price;
    const fee = gross * feeRate;

    if (side === "BUY") {
      const totalCost = gross + fee;
      if (totalCost > state.cash) {
        setError(`Insufficient virtual cash. Need ${fmtKES(totalCost, 2)}.`);
        return;
      }
      setState((prev) => {
        const existing = prev.positions.find((p) => p.ticker === ticker);
        const positions = existing
          ? prev.positions.map((p) =>
              p.ticker === ticker
                ? {
                    ticker,
                    shares: p.shares + qty,
                    avgCost: (p.shares * p.avgCost + totalCost) / (p.shares + qty),
                  }
                : p
            )
          : [...prev.positions, { ticker, shares: qty, avgCost: totalCost / qty }];
        return {
          cash: prev.cash - totalCost,
          positions,
          orders: [
            {
              id: `${Date.now()}`,
              time: new Date().toLocaleString("en-KE"),
              ticker,
              side,
              shares: qty,
              price,
              fee,
              total: totalCost,
            },
            ...prev.orders,
          ],
        };
      });
    } else {
      const existing = state.positions.find((p) => p.ticker === ticker);
      if (!existing || existing.shares < qty) {
        setError(`You only hold ${existing?.shares ?? 0} virtual shares of ${ticker}.`);
        return;
      }
      const proceeds = gross - fee;
      setState((prev) => ({
        cash: prev.cash + proceeds,
        positions: prev.positions
          .map((p) => (p.ticker === ticker ? { ...p, shares: p.shares - qty } : p))
          .filter((p) => p.shares > 0),
        orders: [
          {
            id: `${Date.now()}`,
            time: new Date().toLocaleString("en-KE"),
            ticker,
            side,
            shares: qty,
            price,
            fee,
            total: proceeds,
          },
          ...prev.orders,
        ],
      }));
    }
  }

  function handleReset() {
    if (PREVIEW) { setError("Trading is disabled in the read-only sample preview."); return; }
    setState({ cash: STARTING_CASH, positions: [], orders: [] });
    setError(null);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Paper trading simulator
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Practice NSE trade execution with KES 1,000,000 virtual capital and estimated Kenyan
            brokerage fees (saved locally in this browser).
          </p>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={PREVIEW}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset simulator
        </button>
      </div>

      {usingReference && (
        <div className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2.5 text-xs text-slate-800 dark:text-[#F8FAFC]">
          Using illustrative reference NSE prices because OANOR_API_KEY is not currently configured.
        </div>
      )}

      <div className="panel p-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total virtual equity</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {fmtKES(summary.total, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Virtual cash</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {fmtKES(state.cash, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Invested equities</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {fmtKES(summary.equityVal, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total virtual P&amp;L</div>
          <div
            className={`text-xl font-semibold num mt-1 ${
              summary.pnl >= 0 ? "text-[#10B981]" : "text-rose-500"
            }`}
          >
            {summary.pnl >= 0 ? "+" : ""}
            {fmtKES(summary.pnl, 0)} ({fmtPct(summary.pnlPct, 2)})
          </div>
        </div>
      </div>

      <form onSubmit={handleTrade} className="panel p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          <label className="block space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Stock</span>
            <select
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
            >
              {TRACKED_TICKERS.map((m) => (
                <option key={m.ticker} value={m.ticker}>
                  {m.ticker} ({fmtNum(getPrice(m.ticker))})
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-1 p-1 bg-slate-100 dark:bg-[#0B1120] rounded-md">
            {(["BUY", "SELL"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSide(s)}
                className={`flex-1 py-1.5 text-xs font-semibold rounded cursor-pointer transition-colors ${
                  side === s
                    ? s === "BUY"
                      ? "bg-[#10B981] text-[#0B1120]"
                      : "bg-rose-500 text-white"
                    : "text-slate-500"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <label className="block space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Shares</span>
            <input
              type="number"
              min="1"
              step="1"
              value={shares}
              onChange={(e) => setShares(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-slate-500 dark:text-slate-400">Est. fee (%)</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={feePct}
              onChange={(e) => setFeePct(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
            />
          </label>
          <div className="text-xs text-slate-500 dark:text-slate-400 pb-2">
            Est. {side === "BUY" ? "cost" : "proceeds"}:{" "}
            <strong className="num text-slate-900 dark:text-[#F8FAFC]">
              {fmtKES(
                (Number(shares) || 0) *
                  getPrice(ticker) *
                  (side === "BUY"
                    ? 1 + (Number(feePct) || 0) / 100
                    : 1 - (Number(feePct) || 0) / 100),
                0
              )}
            </strong>
          </div>
          <button
            type="submit"
            disabled={PREVIEW}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Place virtual {side}
          </button>
        </div>
        {error && <p className="text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="panel overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            Virtual positions
          </div>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 px-4 text-left font-medium">Ticker</th>
                <th className="py-2 px-4 text-right font-medium">Shares</th>
                <th className="py-2 px-4 text-right font-medium">Avg Cost</th>
                <th className="py-2 px-4 text-right font-medium">Market</th>
                <th className="py-2 px-4 text-right font-medium">P&amp;L</th>
              </tr>
            </thead>
            <tbody>
              {state.positions.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-4 text-center text-xs text-slate-500">
                    No virtual positions yet.
                  </td>
                </tr>
              ) : (
                state.positions.map((p) => {
                  const px = getPrice(p.ticker);
                  const pnl = (px - p.avgCost) * p.shares;
                  return (
                    <tr key={p.ticker} className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                      <td className="py-2 px-4 font-semibold">{p.ticker}</td>
                      <td className="py-2 px-4 text-right num">{p.shares.toLocaleString("en-KE")}</td>
                      <td className="py-2 px-4 text-right num">{fmtNum(p.avgCost)}</td>
                      <td className="py-2 px-4 text-right num">{fmtNum(px)}</td>
                      <td className={`py-2 px-4 text-right num ${pnl >= 0 ? "text-[#10B981]" : "text-rose-500"}`}>
                        {pnl >= 0 ? "+" : ""}
                        {fmtNum(pnl, 0)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="panel overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
            Order history
          </div>
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 px-4 text-left font-medium">Side</th>
                <th className="py-2 px-4 text-left font-medium">Ticker</th>
                <th className="py-2 px-4 text-right font-medium">Qty</th>
                <th className="py-2 px-4 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {state.orders.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 px-4 text-center text-xs text-slate-500">
                    Executed virtual orders appear here.
                  </td>
                </tr>
              ) : (
                state.orders.slice(0, 15).map((o) => (
                  <tr key={o.id} className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0">
                    <td className={`py-2 px-4 font-medium ${o.side === "BUY" ? "text-[#10B981]" : "text-rose-500"}`}>
                      {o.side}
                    </td>
                    <td className="py-2 px-4 font-semibold">{o.ticker}</td>
                    <td className="py-2 px-4 text-right num">{o.shares.toLocaleString("en-KE")}</td>
                    <td className="py-2 px-4 text-right num">{fmtKES(o.total, 0)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
