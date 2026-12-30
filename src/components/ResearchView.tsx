import { useMemo, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TRACKED_TICKERS, type FinancialRecord, type Quote } from "../types.ts";
import { fmtNum, fmtPct } from "../lib/finance.ts";
import {
  AutoExtractBar,
  type ResearchExtractionResult,
} from "./AutoExtractBar.tsx";

interface ResearchViewProps {
  financials: FinancialRecord[];
  quotes: Quote[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onSaveFinancial: (input: Omit<FinancialRecord, "id">) => Promise<void>;
  onDeleteFinancial: (id: string) => Promise<void>;
  prefillTicker?: string;
  prefillYear?: string;
}

export function ResearchView({
  financials,
  quotes,
  isSignedIn,
  onRequireSignIn,
  onSaveFinancial,
  onDeleteFinancial,
  prefillTicker = "",
  prefillYear = "",
}: ResearchViewProps) {
  const [ticker, setTicker] = useState(prefillTicker);
  const [year, setYear] = useState(prefillYear || String(new Date().getFullYear() - 1));
  const [eps, setEps] = useState("");
  const [bvps, setBvps] = useState("");
  const [dps, setDps] = useState("");
  const [source, setSource] = useState("");
  const [showAllYears, setShowAllYears] = useState(false);
  const [chartTicker, setChartTicker] = useState("");
  const [saving, setSaving] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const priceMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q.price])), [quotes]);

  const displayed = useMemo(() => {
    const sorted = [...financials].sort(
      (a, b) => a.ticker.localeCompare(b.ticker) || b.year - a.year
    );
    const chosen = showAllYears
      ? sorted
      : Array.from(
          sorted.reduce((map, rec) => {
            const existing = map.get(rec.ticker);
            if (!existing || rec.year > existing.year) map.set(rec.ticker, rec);
            return map;
          }, new Map<string, FinancialRecord>()).values()
        );

    return chosen.map((r) => {
      const px = priceMap.get(r.ticker) ?? null;
      const flags: string[] = [];
      if (r.eps <= 0) flags.push("Loss-making");
      if (r.bvps <= 0) flags.push("Negative equity");
      if (r.dps > r.eps) flags.push("Dividend exceeds earnings");
      return {
        ...r,
        pe: px !== null && r.eps > 0 ? px / r.eps : null,
        pb: px !== null && r.bvps > 0 ? px / r.bvps : null,
        roe: r.bvps > 0 ? (r.eps / r.bvps) * 100 : null,
        yieldPct: px !== null && px > 0 ? (r.dps / px) * 100 : null,
        payoutPct: r.eps > 0 ? (r.dps / r.eps) * 100 : null,
        flags,
      };
    });
  }, [financials, priceMap, showAllYears]);

  const availableTickers = useMemo(
    () => Array.from(new Set(financials.map((f) => f.ticker))).sort(),
    [financials]
  );

  const activeChartTicker = chartTicker || availableTickers[0] || "";
  const chartData = useMemo(() => {
    if (!activeChartTicker) return [];
    return financials
      .filter((f) => f.ticker === activeChartTicker)
      .sort((a, b) => a.year - b.year)
      .map((f) => ({
        year: String(f.year),
        EPS: f.eps,
        DPS: f.dps,
        BVPS: f.bvps,
      }));
  }, [financials, activeChartTicker]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSaveFinancial({
        ticker,
        year: Number(year),
        eps: Number(eps),
        bvps: Number(bvps),
        dps: Number(dps),
        source,
      });
      setChartTicker(ticker.trim().toUpperCase());
      setEps("");
      setBvps("");
      setDps("");
      setSource("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save figures.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(r: FinancialRecord) {
    setTicker(r.ticker);
    setYear(String(r.year));
    setEps(String(r.eps));
    setBvps(String(r.bvps));
    setDps(String(r.dps));
    setSource(r.source);
    setError(null);
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Company research
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Select a ticker and fiscal year to automatically fetch or extract per-share figures in
          KES, or edit them directly below.
        </p>
      </div>

      <AutoExtractBar
        mode="research"
        targetName={ticker}
        year={year}
        isSignedIn={isSignedIn}
        autoSave={autoSave}
        onAutoSaveChange={setAutoSave}
        onExtracted={async (raw) => {
          const data = raw as ResearchExtractionResult;
          const nextTicker = data.ticker || ticker;
          const nextYear = String(data.year || year);
          const nextEps = data.eps !== null ? String(data.eps) : "";
          const nextBvps = data.bvps !== null ? String(data.bvps) : "";
          const nextDps = data.dps !== null ? String(data.dps) : "";
          const nextSource = data.source || "";

          setTicker(nextTicker);
          setYear(nextYear);
          setEps(nextEps);
          setBvps(nextBvps);
          setDps(nextDps);
          setSource(nextSource);
          setError(null);

          if (
            autoSave &&
            isSignedIn &&
            nextTicker &&
            data.eps !== null &&
            data.bvps !== null &&
            data.dps !== null &&
            nextSource.length >= 3
          ) {
            await onSaveFinancial({
              ticker: nextTicker,
              year: Number(nextYear),
              eps: data.eps,
              bvps: data.bvps,
              dps: data.dps,
              source: nextSource,
            });
            setChartTicker(nextTicker.trim().toUpperCase());
          }
        }}
      />

      <form
        onSubmit={handleSubmit}
        className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          <select
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            required
            aria-label="Ticker"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">Ticker</option>
            {TRACKED_TICKERS.map((m) => (
              <option key={m.ticker} value={m.ticker}>
                {m.ticker}
              </option>
            ))}
          </select>
          <input
            type="number"
            min="2000"
            max="2100"
            required
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="Year"
            aria-label="Year"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            required
            value={eps}
            onChange={(e) => setEps(e.target.value)}
            placeholder="EPS (KES)"
            aria-label="Earnings per share"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            required
            value={bvps}
            onChange={(e) => setBvps(e.target.value)}
            placeholder="BVPS (KES)"
            aria-label="Book value per share"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            required
            value={dps}
            onChange={(e) => setDps(e.target.value)}
            placeholder="DPS (KES)"
            aria-label="Dividend per share"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="text"
            minLength={3}
            maxLength={200}
            required
            value={source}
            onChange={(e) => setSource(e.target.value)}
            placeholder="Source (report, page)"
            aria-label="Source"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] font-semibold hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? "Saving…" : "Save figures"}
          </button>
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </form>

      <div className="flex items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
          <button
            type="button"
            onClick={() => setShowAllYears(false)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              !showAllYears
                ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            Latest year
          </button>
          <button
            type="button"
            onClick={() => setShowAllYears(true)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              showAllYears
                ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            All years ({financials.length})
          </button>
        </div>
      </div>

      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033]">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
              <th className="py-2.5 px-3 text-left font-medium">Ticker</th>
              <th className="py-2.5 px-3 text-right font-medium">Year</th>
              <th className="py-2.5 px-3 text-right font-medium">P/E</th>
              <th className="py-2.5 px-3 text-right font-medium">P/B</th>
              <th className="py-2.5 px-3 text-right font-medium">ROE %</th>
              <th className="py-2.5 px-3 text-right font-medium">Yield %</th>
              <th className="py-2.5 px-3 text-right font-medium">Payout %</th>
              <th className="py-2.5 px-3 text-left font-medium">Warnings</th>
              <th className="py-2.5 px-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {displayed.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  {isSignedIn
                    ? "Save your first annual report entry above to compute valuation multiples."
                    : "Sign in with Google to save and review your company research."}
                </td>
              </tr>
            ) : (
              displayed.map((r) => (
                <tr
                  key={r.id}
                  className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                >
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {r.ticker}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                      {r.source}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right num">{r.year}</td>
                  <td className="py-2.5 px-3 text-right num">{fmtNum(r.pe)}</td>
                  <td className="py-2.5 px-3 text-right num">{fmtNum(r.pb)}</td>
                  <td className="py-2.5 px-3 text-right num">{fmtPct(r.roe)}</td>
                  <td className="py-2.5 px-3 text-right num">{fmtPct(r.yieldPct)}</td>
                  <td className="py-2.5 px-3 text-right num">{fmtPct(r.payoutPct)}</td>
                  <td className="py-2.5 px-3 text-xs text-rose-700 dark:text-rose-400">
                    {r.flags.length > 0 ? r.flags.join(" · ") : "None"}
                  </td>
                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Edit ${r.ticker} ${r.year}`}
                        onClick={() => startEdit(r)}
                        className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${r.ticker} ${r.year}`}
                        onClick={() => void onDeleteFinancial(r.id)}
                        className="p-1.5 text-slate-500 hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {chartData.length > 0 && (
        <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Multi-year per-share trends (KES)
            </h3>
            <select
              value={activeChartTicker}
              onChange={(e) => setChartTicker(e.target.value)}
              aria-label="Select company for chart"
              className="px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              {availableTickers.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="EPS" fill="#0f766e" radius={[3, 3, 0, 0]} />
                <Bar dataKey="DPS" fill="#0284c7" radius={[3, 3, 0, 0]} />
                <Bar dataKey="BVPS" fill="#64748b" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
