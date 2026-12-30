import { useMemo, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import { TRACKED_TICKERS, type FinancialRecord, type Quote, type Sector } from "../types.ts";
import { downloadCSV, fmtCompact, fmtNum, fmtPct } from "../lib/finance.ts";

interface ScreenerViewProps {
  quotes: Quote[];
  financials: FinancialRecord[];
  watchlist: Set<string>;
  onInspectTechnical: (ticker: string) => void;
  onInspectAI: (ticker: string) => void;
}

const SECTORS: Sector[] = [
  "All",
  "Banking",
  "Telecom & Tech",
  "Consumer & Energy",
  "Investment & Insurance",
];

type PresetKey = "all" | "value" | "dividend" | "quality" | "banking";

export function ScreenerView({
  quotes,
  financials,
  watchlist,
  onInspectTechnical,
  onInspectAI,
}: ScreenerViewProps) {
  const [sector, setSector] = useState<Sector>("All");
  const [maxPE, setMaxPE] = useState("");
  const [minYield, setMinYield] = useState("");
  const [minROE, setMinROE] = useState("");
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [preset, setPreset] = useState<PresetKey>("all");

  const quoteMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q])), [quotes]);
  const latestFin = useMemo(() => {
    const map = new Map<string, FinancialRecord>();
    for (const r of financials) {
      const prev = map.get(r.ticker);
      if (!prev || r.year > prev.year) map.set(r.ticker, r);
    }
    return map;
  }, [financials]);

  function applyPreset(next: PresetKey) {
    setPreset(next);
    setWatchlistOnly(false);
    if (next === "all") {
      setSector("All");
      setMaxPE("");
      setMinYield("");
      setMinROE("");
    } else if (next === "value") {
      setSector("All");
      setMaxPE("10");
      setMinYield("");
      setMinROE("");
    } else if (next === "dividend") {
      setSector("All");
      setMaxPE("");
      setMinYield("6");
      setMinROE("");
    } else if (next === "quality") {
      setSector("All");
      setMaxPE("");
      setMinYield("");
      setMinROE("15");
    } else if (next === "banking") {
      setSector("Banking");
      setMaxPE("");
      setMinYield("");
      setMinROE("");
    }
  }

  const rows = useMemo(() => {
    const peLim = maxPE.trim() ? Number(maxPE) : null;
    const yieldLim = minYield.trim() ? Number(minYield) : null;
    const roeLim = minROE.trim() ? Number(minROE) : null;

    return TRACKED_TICKERS.map((meta) => {
      const q = quoteMap.get(meta.ticker);
      const fin = latestFin.get(meta.ticker);
      const price = q?.price ?? null;
      const pe = q?.pe_ratio ?? (price && fin && fin.eps > 0 ? price / fin.eps : null);
      const pb = price && fin && fin.bvps > 0 ? price / fin.bvps : null;
      const roe = fin && fin.bvps > 0 ? (fin.eps / fin.bvps) * 100 : null;
      const divYield = price && fin ? (fin.dps / price) * 100 : null;
      return {
        ticker: meta.ticker,
        name: q?.company || meta.name,
        sector: meta.sector,
        price,
        marketCap: q?.market_cap ?? null,
        pe,
        pb,
        roe,
        divYield,
        reportYear: fin?.year ?? null,
        starred: watchlist.has(meta.ticker),
      };
    }).filter((r) => {
      if (sector !== "All" && r.sector !== sector) return false;
      if (watchlistOnly && !r.starred) return false;
      if (peLim !== null && Number.isFinite(peLim)) {
        if (r.pe === null || r.pe <= 0 || r.pe > peLim) return false;
      }
      if (yieldLim !== null && Number.isFinite(yieldLim)) {
        if (r.divYield === null || r.divYield < yieldLim) return false;
      }
      if (roeLim !== null && Number.isFinite(roeLim)) {
        if (r.roe === null || r.roe < roeLim) return false;
      }
      return true;
    });
  }, [quoteMap, latestFin, watchlist, sector, maxPE, minYield, minROE, watchlistOnly]);

  function handleExport() {
    downloadCSV(
      "nse-screener.csv",
      ["ticker", "company", "sector", "price", "pe", "pb", "roe_pct", "dividend_yield_pct", "market_cap"],
      rows.map((r) => [r.ticker, r.name, r.sector, r.price, r.pe, r.pb, r.roe, r.divYield, r.marketCap])
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Stock screener
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Combine delayed NSE market quotes with your saved annual report figures to surface
            undervalued, high-ROE, and dividend-paying companies.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExport}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      <div className="panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-[#0B1120] rounded-lg">
            {[
              { id: "all", label: "All Stocks" },
              { id: "value", label: "Value (P/E ≤ 10)" },
              { id: "dividend", label: "Dividend (≥ 6%)" },
              { id: "quality", label: "High ROE (≥ 15%)" },
              { id: "banking", label: "Banking" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id as PresetKey)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  preset === p.id
                    ? "bg-white dark:bg-[#172033] text-slate-900 dark:text-[#F8FAFC] shadow-xs"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => applyPreset("all")}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <select
            value={sector}
            onChange={(e) => setSector(e.target.value as Sector)}
            aria-label="Sector filter"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
          >
            {SECTORS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="0"
            step="any"
            value={maxPE}
            onChange={(e) => setMaxPE(e.target.value)}
            placeholder="Max P/E ratio"
            aria-label="Maximum P/E"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
          />
          <input
            type="number"
            min="0"
            step="any"
            value={minYield}
            onChange={(e) => setMinYield(e.target.value)}
            placeholder="Min dividend yield %"
            aria-label="Minimum dividend yield"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
          />
          <input
            type="number"
            min="0"
            step="any"
            value={minROE}
            onChange={(e) => setMinROE(e.target.value)}
            placeholder="Min ROE %"
            aria-label="Minimum ROE"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] num"
          />
          <label className="inline-flex items-center gap-2 px-3 py-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={watchlistOnly}
              onChange={(e) => setWatchlistOnly(e.target.checked)}
              className="rounded border-slate-400 accent-emerald-500"
            />
            Watchlist only
          </label>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <th className="py-2.5 px-4 text-left font-medium">Company</th>
              <th className="py-2.5 px-4 text-left font-medium hidden md:table-cell">Sector</th>
              <th className="py-2.5 px-4 text-right font-medium">Price</th>
              <th className="py-2.5 px-4 text-right font-medium">P/E</th>
              <th className="py-2.5 px-4 text-right font-medium">P/B</th>
              <th className="py-2.5 px-4 text-right font-medium">ROE %</th>
              <th className="py-2.5 px-4 text-right font-medium">Div Yield %</th>
              <th className="py-2.5 px-4 text-right font-medium hidden lg:table-cell">Market Cap</th>
              <th className="py-2.5 px-4 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400">
                  No stocks match those filter criteria. Add annual report figures under Company
                  Research or broaden your thresholds.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr
                  key={r.ticker}
                  className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 hover:bg-slate-50 dark:hover:bg-slate-800/30"
                >
                  <td className="py-2.5 px-4">
                    <div className="font-semibold text-slate-900 dark:text-[#F8FAFC]">{r.ticker}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                      {r.name}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-400 hidden md:table-cell">
                    {r.sector}
                  </td>
                  <td className="py-2.5 px-4 text-right num">{fmtNum(r.price)}</td>
                  <td className="py-2.5 px-4 text-right num">{fmtNum(r.pe)}</td>
                  <td className="py-2.5 px-4 text-right num">{fmtNum(r.pb)}</td>
                  <td className="py-2.5 px-4 text-right num">{fmtPct(r.roe)}</td>
                  <td className="py-2.5 px-4 text-right num">{fmtPct(r.divYield)}</td>
                  <td className="py-2.5 px-4 text-right num hidden lg:table-cell">
                    {fmtCompact(r.marketCap)}
                  </td>
                  <td className="py-2.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-3 text-xs font-medium">
                      <button
                        type="button"
                        onClick={() => onInspectTechnical(r.ticker)}
                        className="text-[#10B981] hover:underline cursor-pointer"
                      >
                        Chart
                      </button>
                      <button
                        type="button"
                        onClick={() => onInspectAI(r.ticker)}
                        className="text-[#B8901E] dark:text-[#D4AF37] hover:underline cursor-pointer"
                      >
                        AI Memo
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
