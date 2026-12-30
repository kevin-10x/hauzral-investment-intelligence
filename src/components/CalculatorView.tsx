import { useMemo, useState } from "react";
import { Sparkles } from "lucide-react";
import {
  TRACKED_TICKERS,
  type FinancialRecord,
  type Quote,
} from "../types.ts";
import { fmtKES, fmtPct } from "../lib/finance.ts";

interface CalculatorViewProps {
  quotes?: Quote[];
  financials?: FinancialRecord[];
}

export function CalculatorView({ quotes = [], financials = [] }: CalculatorViewProps) {
  const [selectedTicker, setSelectedTicker] = useState("");
  const [currentPrice, setCurrentPrice] = useState("25");
  const [eps, setEps] = useState("3.2");
  const [bvps, setBvps] = useState("15");
  const [fcfPerShare, setFcfPerShare] = useState("3.5");
  const [growthRate, setGrowthRate] = useState("8");
  const [discountRate, setDiscountRate] = useState("14");
  const [terminalMultiple, setTerminalMultiple] = useState("10");
  const [marginOfSafety, setMarginOfSafety] = useState("25");
  const [autoNote, setAutoNote] = useState<string | null>(null);

  function loadFromTicker(ticker: string) {
    setSelectedTicker(ticker);
    if (!ticker) {
      setAutoNote(null);
      return;
    }

    const quote = quotes.find((q) => q.ticker === ticker);
    const matchingFin = financials
      .filter((f) => f.ticker === ticker)
      .sort((a, b) => b.year - a.year)[0];

    const populated: string[] = [];
    if (quote && Number.isFinite(quote.price)) {
      setCurrentPrice(String(quote.price));
      populated.push("live price");
    }
    if (matchingFin) {
      setEps(String(matchingFin.eps));
      setBvps(String(matchingFin.bvps));
      if (matchingFin.eps > 0) {
        setFcfPerShare(String(Number((matchingFin.eps * 0.9).toFixed(2))));
      }
      populated.push(`FY${matchingFin.year} EPS/BVPS`);
    }

    if (populated.length > 0) {
      setAutoNote(`Loaded ${ticker}: ${populated.join(" and ")}.`);
    } else {
      setAutoNote(
        `No saved annual report or live quote for ${ticker} yet. Run Auto-fetch in Annual Reports to populate automatically.`
      );
    }
  }

  const results = useMemo(() => {
    const px = Number(currentPrice) || 0;
    const e = Number(eps) || 0;
    const b = Number(bvps) || 0;
    const fcf = Number(fcfPerShare) || 0;
    const g = (Number(growthRate) || 0) / 100;
    const r = (Number(discountRate) || 0) / 100;
    const termMult = Number(terminalMultiple) || 0;
    const mos = Math.min(80, Math.max(0, Number(marginOfSafety) || 0)) / 100;

    const graham = e > 0 && b > 0 ? Math.sqrt(22.5 * e * b) : null;

    let dcf: number | null = null;
    if (fcf > 0 && r > 0) {
      let pv = 0;
      let cash = fcf;
      for (let yr = 1; yr <= 5; yr += 1) {
        cash *= 1 + g;
        pv += cash / Math.pow(1 + r, yr);
      }
      const terminalValue = (cash * termMult) / Math.pow(1 + r, 5);
      dcf = pv + terminalValue;
    }

    const blended =
      graham !== null && dcf !== null ? (graham + dcf) / 2 : dcf ?? graham;

    const buyPrice = blended !== null ? blended * (1 - mos) : null;
    const upsidePct = blended !== null && px > 0 ? ((blended - px) / px) * 100 : null;

    return { graham, dcf, blended, buyPrice, upsidePct };
  }, [currentPrice, eps, bvps, fcfPerShare, growthRate, discountRate, terminalMultiple, marginOfSafety]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Valuation estimator
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Load a tracked ticker to auto-populate price and earnings figures, then compare against
            its Graham Number and 5-year discounted cash flow estimate.
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
          <span className="whitespace-nowrap">Auto-fill ticker</span>
          <select
            value={selectedTicker}
            onChange={(e) => loadFromTicker(e.target.value)}
            aria-label="Auto-fill valuation from ticker"
            className="px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-[#0B1120] dark:text-[#F8FAFC]"
          >
            <option value="">Choose ticker…</option>
            {TRACKED_TICKERS.map((m) => (
              <option key={m.ticker} value={m.ticker}>
                {m.ticker} — {m.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {autoNote && (
        <p className="text-xs text-emerald-700 dark:text-[#10B981]">{autoNote}</p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <div className="lg:col-span-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { label: "Current share price (KES)", value: currentPrice, set: setCurrentPrice },
            { label: "Earnings per share (KES)", value: eps, set: setEps },
            { label: "Book value per share (KES)", value: bvps, set: setBvps },
            { label: "Free cash flow / share (KES)", value: fcfPerShare, set: setFcfPerShare },
            { label: "5-year growth rate (%)", value: growthRate, set: setGrowthRate },
            { label: "Discount rate / required return (%)", value: discountRate, set: setDiscountRate },
            { label: "Exit FCF multiple (x)", value: terminalMultiple, set: setTerminalMultiple },
            { label: "Margin of safety (%)", value: marginOfSafety, set: setMarginOfSafety },
          ].map((field) => (
            <label key={field.label} className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {field.label}
              </span>
              <input
                type="number"
                step="any"
                value={field.value}
                onChange={(e) => field.set(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
              />
            </label>
          ))}
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-5">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Graham Number</div>
            <div className="text-xl font-semibold num mt-0.5 text-slate-900 dark:text-slate-100">
              {fmtKES(results.graham)}
            </div>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">5-Year DCF Fair Value</div>
            <div className="text-xl font-semibold num mt-0.5 text-slate-900 dark:text-slate-100">
              {fmtKES(results.dcf)}
            </div>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">Blended Intrinsic Value</div>
            <div className="text-2xl font-semibold num mt-0.5 text-slate-900 dark:text-slate-100">
              {fmtKES(results.blended)}
            </div>
            {results.upsidePct !== null && (
              <div
                className={`text-sm num mt-1 ${
                  results.upsidePct >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                }`}
              >
                {results.upsidePct >= 0 ? "+" : ""}
                {fmtPct(results.upsidePct)} vs current price
              </div>
            )}
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Target Entry ({marginOfSafety}% margin of safety)
            </div>
            <div className="text-2xl font-semibold num mt-0.5 text-emerald-600 dark:text-[#10B981]">
              {fmtKES(results.buyPrice)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
