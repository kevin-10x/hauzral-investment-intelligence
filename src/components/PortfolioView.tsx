import { useMemo, useState, type FormEvent } from "react";
import { Calendar, Download, ExternalLink, Pencil, Trash2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TRACKED_TICKERS, type FinancialRecord, type Holding, type Quote } from "../types.ts";
import { downloadCSV, expectedYear, fmtKES, fmtNum, fmtPct } from "../lib/finance.ts";

interface PortfolioViewProps {
  holdings: Holding[];
  quotes: Quote[];
  financials: FinancialRecord[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onSaveHolding: (input: {
    ticker: string;
    shares: number;
    cost: number;
    targetPrice?: number | null;
    note?: string;
  }) => Promise<void>;
  onDeleteHolding: (ticker: string) => Promise<void>;
  onPrefillResearch: (ticker: string, year: number) => void;
  initialTicker?: string;
}

export function PortfolioView({
  holdings,
  quotes,
  financials,
  isSignedIn,
  onRequireSignIn,
  onSaveHolding,
  onDeleteHolding,
  onPrefillResearch,
  initialTicker = "",
}: PortfolioViewProps) {
  const [ticker, setTicker] = useState(initialTicker);
  const [shares, setShares] = useState("");
  const [cost, setCost] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const priceMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q.price])), [quotes]);

  const enriched = useMemo(() => {
    return holdings.map((h) => {
      const price = priceMap.get(h.ticker) ?? null;
      const costBasis = h.shares * h.cost;
      const value = price !== null ? h.shares * price : null;
      const gain = value !== null ? value - costBasis : null;
      const gainPct = gain !== null && costBasis > 0 ? (gain / costBasis) * 100 : null;
      return { ...h, price, costBasis, value, gain, gainPct };
    });
  }, [holdings, priceMap]);

  const totals = useMemo(() => {
    const costBasis = enriched.reduce((s, h) => s + h.costBasis, 0);
    const hasAllPrices = enriched.length > 0 && enriched.every((h) => h.value !== null);
    const value = enriched.reduce((s, h) => s + (h.value ?? 0), 0);
    const gain = hasAllPrices ? value - costBasis : null;
    const gainPct = gain !== null && costBasis > 0 ? (gain / costBasis) * 100 : null;
    return { costBasis, value: enriched.some((h) => h.value !== null) ? value : null, gain, gainPct };
  }, [enriched]);

  const allocationData = useMemo(() => {
    const source = enriched.map((h) => ({
      ticker: h.ticker,
      amount: h.value ?? h.costBasis,
    }));
    const sum = source.reduce((s, x) => s + x.amount, 0);
    return source
      .map((x) => ({
        ticker: x.ticker,
        value: Number(x.amount.toFixed(2)),
        share: sum > 0 ? Number(((x.amount / sum) * 100).toFixed(1)) : 0,
      }))
      .sort((a, b) => b.value - a.value);
  }, [enriched]);

  const reminders = useMemo(() => {
    const latestYear = new Map<string, number>();
    for (const r of financials) {
      const prev = latestYear.get(r.ticker);
      if (prev === undefined || r.year > prev) latestYear.set(r.ticker, r.year);
    }
    const today = new Date();
    return TRACKED_TICKERS.map((meta) => ({
      ticker: meta.ticker,
      due: expectedYear(meta.ticker, today),
      have: latestYear.get(meta.ticker) ?? null,
    })).filter((item) => (item.have ?? 0) < item.due);
  }, [financials]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSaveHolding({
        ticker,
        shares: Number(shares),
        cost: Number(cost),
        targetPrice: targetPrice.trim() ? Number(targetPrice) : null,
        note,
      });
      setTicker("");
      setShares("");
      setCost("");
      setTargetPrice("");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save holding.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(h: Holding) {
    setTicker(h.ticker);
    setShares(String(h.shares));
    setCost(String(h.cost));
    setTargetPrice(h.targetPrice !== null && h.targetPrice !== undefined ? String(h.targetPrice) : "");
    setNote(h.note ?? "");
    setError(null);
  }

  function handleExportCSV() {
    downloadCSV(
      "hauzral-portfolio.csv",
      ["ticker", "shares", "cost_per_share", "cost_basis", "price", "value", "gain", "gain_pct", "target_price", "note"],
      enriched.map((h) => [
        h.ticker,
        h.shares,
        h.cost,
        h.costBasis,
        h.price,
        h.value,
        h.gain,
        h.gainPct,
        h.targetPrice ?? "",
        h.note ?? "",
      ])
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            My portfolio
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Private holdings saved strictly to your signed-in Google account.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCSV}
          disabled={holdings.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* KPI summary row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Positions</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {holdings.length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Cost Basis</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {fmtKES(totals.costBasis, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Market Value</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {totals.value !== null ? fmtKES(totals.value, 0) : "n/a"}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Unrealized Gain / Loss</div>
          <div
            className={`text-2xl font-semibold num mt-1 ${
              totals.gain === null
                ? "text-slate-500 dark:text-slate-400"
                : totals.gain >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-rose-700 dark:text-rose-400"
            }`}
          >
            {totals.gain !== null
              ? `${totals.gain >= 0 ? "+" : ""}${fmtNum(totals.gain, 0)} (${fmtPct(totals.gainPct)})`
              : "n/a"}
          </div>
        </div>
      </div>

      {/* Add / Edit holding form */}
      <form
        onSubmit={handleSubmit}
        className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Save holding
          </h3>
          {!isSignedIn && (
            <button
              type="button"
              onClick={onRequireSignIn}
              className="text-xs font-medium text-emerald-600 dark:text-[#10B981] hover:underline cursor-pointer"
            >
              Sign in with Google to save
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <select
            value={ticker}
            onChange={(e) => setTicker(e.target.value)}
            required
            aria-label="Ticker"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="">Select ticker</option>
            {TRACKED_TICKERS.map((m) => (
              <option key={m.ticker} value={m.ticker}>
                {m.ticker} — {m.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="any"
            min="0"
            required
            value={shares}
            onChange={(e) => setShares(e.target.value)}
            placeholder="Shares (0 removes)"
            aria-label="Shares"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            required
            value={cost}
            onChange={(e) => setCost(e.target.value)}
            placeholder="Cost / share (KES)"
            aria-label="Cost per share"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            value={targetPrice}
            onChange={(e) => setTargetPrice(e.target.value)}
            placeholder="Target price (opt.)"
            aria-label="Target price"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="text"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Thesis / note (opt.)"
            aria-label="Note"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] font-semibold hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? "Saving…" : "Save holding"}
          </button>
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </form>

      {/* Holdings table + Allocation chart */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033]">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 px-3 text-left font-medium">Ticker</th>
                <th className="py-2.5 px-3 text-right font-medium">Shares</th>
                <th className="py-2.5 px-3 text-right font-medium">Avg Cost</th>
                <th className="py-2.5 px-3 text-right font-medium">Price</th>
                <th className="py-2.5 px-3 text-right font-medium">Value / Basis</th>
                <th className="py-2.5 px-3 text-right font-medium">Gain</th>
                <th className="py-2.5 px-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {enriched.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    {isSignedIn
                      ? "Add your first holding above to track portfolio value and allocation."
                      : "Sign in with Google to view and save your private portfolio holdings."}
                  </td>
                </tr>
              ) : (
                enriched.map((h) => {
                  const gainTone =
                    h.gain === null
                      ? "text-slate-500 dark:text-slate-400"
                      : h.gain >= 0
                      ? "text-emerald-700 dark:text-emerald-400"
                      : "text-rose-700 dark:text-rose-400";
                  return (
                    <tr
                      key={h.ticker}
                      className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {h.ticker}
                        </div>
                        {(h.note || h.targetPrice) && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {h.targetPrice ? `Target ${fmtNum(h.targetPrice)}` : ""}
                            {h.targetPrice && h.note ? " · " : ""}
                            {h.note}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right num">{fmtNum(h.shares)}</td>
                      <td className="py-2.5 px-3 text-right num">{fmtNum(h.cost)}</td>
                      <td className="py-2.5 px-3 text-right num">{fmtNum(h.price)}</td>
                      <td className="py-2.5 px-3 text-right num">
                        {fmtNum(h.value ?? h.costBasis, 0)}
                      </td>
                      <td className={`py-2.5 px-3 text-right num ${gainTone}`}>
                        {h.gain === null ? "n/a" : `${h.gain >= 0 ? "+" : ""}${fmtNum(h.gain, 0)}`}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            aria-label={`Edit ${h.ticker}`}
                            onClick={() => startEdit(h)}
                            className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${h.ticker}`}
                            onClick={() => void onDeleteHolding(h.ticker)}
                            className="p-1.5 text-slate-500 hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Allocation ({totals.value !== null ? "Market value" : "Cost basis"})
          </h3>
          {allocationData.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-6">
              Position weights appear here after adding holdings.
            </p>
          ) : (
            <div className="h-60 w-full mt-4">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={allocationData} layout="vertical" margin={{ left: 8, right: 16 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} horizontal={false} />
                  <XAxis type="number" unit="%" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="ticker" type="category" width={48} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(value) => [`${value}%`, "Weight"]} />
                  <Bar dataKey="share" fill="#0f766e" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Annual report reminders */}
      <section className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Annual reports due ({reminders.length})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Expected within 4 months of each company’s financial year-end.
            </p>
          </div>
          <a
            href="/reminders.ics"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-[#10B981] hover:underline whitespace-nowrap"
          >
            <Calendar className="w-4 h-4" />
            Add yearly reminders (.ics)
          </a>
        </div>
        {reminders.length === 0 ? (
          <p className="text-sm text-emerald-700 dark:text-emerald-400">
            All tracked companies are up to date.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {reminders.map((r) => (
              <div
                key={r.ticker}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div className="text-slate-800 dark:text-slate-200">
                  <span className="font-semibold">{r.ticker}</span>
                  <span className="mx-2 text-slate-400">·</span>
                  <span>FY {r.due} due</span>
                  {r.have !== null && (
                    <span className="text-xs text-slate-500 dark:text-slate-400 ml-2">
                      (latest saved: {r.have})
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-4 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => onPrefillResearch(r.ticker, r.due)}
                    className="text-emerald-600 dark:text-[#10B981] hover:underline cursor-pointer"
                  >
                    Log figures
                  </button>
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href={`https://www.google.com/search?q=${encodeURIComponent(`${r.ticker} Kenya annual report ${r.due}`)}`}
                    className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Find report
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
