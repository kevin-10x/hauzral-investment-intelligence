import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Download, RefreshCw, Search, Star, X } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  TRACKED_TICKERS,
  TICKER_META_MAP,
  type Quote,
  type Sector,
} from "../types.ts";
import { downloadCSV, fmtCompact, fmtNum, fmtPct } from "../lib/finance.ts";

interface MarketViewProps {
  quotes: Quote[];
  fetchedAt: number | null;
  marketLoading: boolean;
  marketError: string | null;
  onRefreshMarket: () => void;
  watchlist: Set<string>;
  onToggleWatchlist: (ticker: string) => Promise<void>;
  onQuickAddHolding: (ticker: string) => void;
  isSignedIn: boolean;
  onRequireSignIn: () => void;
}

type SortKey = "ticker" | "price" | "change_percent" | "volume" | "pe_ratio" | "market_cap";

const SECTORS: Sector[] = [
  "All",
  "Banking",
  "Telecom & Tech",
  "Consumer & Energy",
  "Investment & Insurance",
];

export function MarketView({
  quotes,
  fetchedAt,
  marketLoading,
  marketError,
  onRefreshMarket,
  watchlist,
  onToggleWatchlist,
  onQuickAddHolding,
  isSignedIn,
  onRequireSignIn,
}: MarketViewProps) {
  const [search, setSearch] = useState("");
  const [maxPE, setMaxPE] = useState("");
  const [sector, setSector] = useState<Sector>("All");
  const [watchlistOnly, setWatchlistOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("market_cap");
  const [sortDir, setSortDir] = useState<-1 | 1>(-1);
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [history, setHistory] = useState<Array<{ day: string; price: number }>>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const quoteMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q])), [quotes]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const peLimit = maxPE.trim() ? Number(maxPE) : null;

    const base = TRACKED_TICKERS.map((meta) => {
      const live = quoteMap.get(meta.ticker);
      return {
        ticker: meta.ticker,
        company: live?.company || meta.name,
        sector: meta.sector,
        price: live?.price ?? null,
        change_percent: live?.change_percent ?? null,
        volume: live?.volume ?? null,
        pe_ratio: live?.pe_ratio ?? null,
        market_cap: live?.market_cap ?? null,
        starred: watchlist.has(meta.ticker),
      };
    });

    return base
      .filter((row) => {
        if (sector !== "All" && row.sector !== sector) return false;
        if (watchlistOnly && !row.starred) return false;
        if (q && !`${row.ticker} ${row.company}`.toLowerCase().includes(q)) return false;
        if (peLimit !== null && Number.isFinite(peLimit) && peLimit > 0) {
          if (row.pe_ratio === null || row.pe_ratio <= 0 || row.pe_ratio > peLimit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortKey === "ticker") {
          return a.ticker.localeCompare(b.ticker) * sortDir;
        }
        const av = a[sortKey] ?? -Infinity;
        const bv = b[sortKey] ?? -Infinity;
        return (av > bv ? 1 : av < bv ? -1 : 0) * sortDir;
      });
  }, [quoteMap, search, maxPE, sector, watchlistOnly, watchlist, sortKey, sortDir]);

  function handleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 1 ? -1 : 1));
    else {
      setSortKey(key);
      setSortDir(key === "ticker" ? 1 : -1);
    }
  }

  async function openHistory(ticker: string) {
    setSelectedTicker(ticker);
    setHistoryLoading(true);
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(ticker)}`);
      if (res.ok) {
        const data = (await res.json()) as Array<{ day: string; price: number }>;
        setHistory(data);
      } else {
        setHistory([]);
      }
    } catch {
      setHistory([]);
    } finally {
      setHistoryLoading(false);
    }
  }

  function handleExportCSV() {
    downloadCSV(
      import.meta.env.MODE === "render-preview" ? "nse-market-illustrative-sample.csv" : "nse-market.csv",
      ["ticker", "company", "sector", "price", "change_percent", "volume", "pe_ratio", "market_cap"],
      rows.map((r) => [
        r.ticker,
        r.company,
        r.sector,
        r.price,
        r.change_percent,
        r.volume,
        r.pe_ratio,
        r.market_cap,
      ])
    );
  }

  const SortIndicator = ({ k }: { k: SortKey }) =>
    sortKey === k ? (
      sortDir === 1 ? (
        <ArrowUp className="w-3.5 h-3.5 inline ml-1 opacity-80" />
      ) : (
        <ArrowDown className="w-3.5 h-3.5 inline ml-1 opacity-80" />
      )
    ) : null;

  const selectedMeta = selectedTicker ? TICKER_META_MAP.get(selectedTicker) : null;
  const selectedQuote = selectedTicker ? quoteMap.get(selectedTicker) : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Nairobi Securities Exchange
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {import.meta.env.MODE === "render-preview" ? "Illustrative sample figures only — not live NSE data." : fetchedAt
              ? `Last fetched ${new Date(fetchedAt * 1000).toLocaleString("en-KE")}. Exchange prices are delayed about 15 minutes.`
              : "16 tracked blue-chip equities across banking, telecom, consumer, energy, and investment."}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefreshMarket}
            disabled={marketLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${marketLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            Export CSV
          </button>
        </div>
      </div>

      {marketError && (
        <div
          role="status"
          className="rounded-md border border-amber-300/80 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          <span className="font-medium">Live quotes unavailable:</span> {marketError} You can still
          manage your watchlist, portfolio cost basis, annual reports, company deep dives, and
          private equity projects.
        </div>
      )}

      {/* Filter toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg">
          {SECTORS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSector(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                sector === s
                  ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs"
                  : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 sm:flex-none">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search ticker or company"
              aria-label="Search ticker or company"
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
          <input
            type="number"
            min="0"
            step="any"
            value={maxPE}
            onChange={(e) => setMaxPE(e.target.value)}
            placeholder="Max P/E"
            aria-label="Maximum P/E ratio"
            className="w-28 px-3 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 num"
          />
          <button
            type="button"
            onClick={() => {
              if (!isSignedIn) {
                onRequireSignIn();
                return;
              }
              setWatchlistOnly((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              watchlistOnly
                ? "border-[#10B981] bg-[#10B981] text-[#0B1120] font-semibold dark:border-[#10B981] dark:bg-[#10B981]"
                : "border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${watchlistOnly ? "fill-current" : ""}`} />
            Watchlist ({watchlist.size})
          </button>
        </div>
      </div>

      {/* Market data table */}
      <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033]">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
              <th className="py-2.5 px-3 text-left font-medium w-10" aria-label="Watchlist" />
              <th
                onClick={() => handleSort("ticker")}
                className="py-2.5 px-3 text-left font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100"
              >
                Ticker
                <SortIndicator k="ticker" />
              </th>
              <th className="py-2.5 px-3 text-left font-medium hidden md:table-cell">Sector</th>
              <th
                onClick={() => handleSort("price")}
                className="py-2.5 px-3 text-right font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100"
              >
                Price (KES)
                <SortIndicator k="price" />
              </th>
              <th
                onClick={() => handleSort("change_percent")}
                className="py-2.5 px-3 text-right font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100"
              >
                Change %
                <SortIndicator k="change_percent" />
              </th>
              <th
                onClick={() => handleSort("volume")}
                className="py-2.5 px-3 text-right font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100 hidden sm:table-cell"
              >
                Volume
                <SortIndicator k="volume" />
              </th>
              <th
                onClick={() => handleSort("pe_ratio")}
                className="py-2.5 px-3 text-right font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100"
              >
                P/E
                <SortIndicator k="pe_ratio" />
              </th>
              <th
                onClick={() => handleSort("market_cap")}
                className="py-2.5 px-3 text-right font-medium cursor-pointer select-none whitespace-nowrap hover:text-slate-900 dark:hover:text-slate-100 hidden lg:table-cell"
              >
                Market Cap
                <SortIndicator k="market_cap" />
              </th>
              <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Action</th>
            </tr>
          </thead>
          <tbody>
            {marketLoading && quotes.length === 0 ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i} className="border-b border-slate-100 dark:border-slate-800/70">
                  <td colSpan={9} className="py-3 px-3">
                    <div className="h-4 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse w-full" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td
                  colSpan={9}
                  className="py-10 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                >
                  {watchlistOnly
                    ? "No starred companies yet. Click the star next to any ticker to add it to your watchlist."
                    : "No companies match the active filters."}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const changeTone =
                  row.change_percent === null
                    ? "text-slate-500 dark:text-slate-400"
                    : row.change_percent > 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : row.change_percent < 0
                    ? "text-rose-700 dark:text-rose-400"
                    : "text-slate-600 dark:text-slate-300";

                return (
                  <tr
                    key={row.ticker}
                    className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        aria-label={row.starred ? `Remove ${row.ticker} from watchlist` : `Add ${row.ticker} to watchlist`}
                        onClick={() => {
                          if (!isSignedIn) {
                            onRequireSignIn();
                            return;
                          }
                          void onToggleWatchlist(row.ticker);
                        }}
                        className="p-1 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            row.starred ? "fill-amber-500 text-amber-500" : ""
                          }`}
                        />
                      </button>
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={() => void openHistory(row.ticker)}
                        className="text-left group cursor-pointer"
                      >
                        <div className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-emerald-600 dark:group-hover:text-[#10B981] transition-colors">
                          {row.ticker}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[200px]">
                          {row.company}
                        </div>
                      </button>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-slate-600 dark:text-slate-400 hidden md:table-cell whitespace-nowrap">
                      {row.sector}
                    </td>
                    <td className="py-2.5 px-3 text-right num text-slate-900 dark:text-slate-100">
                      {fmtNum(row.price)}
                    </td>
                    <td className={`py-2.5 px-3 text-right num ${changeTone}`}>
                      {row.change_percent === null
                        ? "n/a"
                        : `${row.change_percent > 0 ? "+" : ""}${fmtPct(row.change_percent, 2)}`}
                    </td>
                    <td className="py-2.5 px-3 text-right num text-slate-700 dark:text-slate-300 hidden sm:table-cell">
                      {fmtNum(row.volume, 0)}
                    </td>
                    <td className="py-2.5 px-3 text-right num text-slate-700 dark:text-slate-300">
                      {fmtNum(row.pe_ratio, 2)}
                    </td>
                    <td className="py-2.5 px-3 text-right num text-slate-700 dark:text-slate-300 hidden lg:table-cell">
                      {fmtCompact(row.market_cap)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onQuickAddHolding(row.ticker)}
                        className="text-xs font-medium text-emerald-600 dark:text-[#10B981] hover:underline cursor-pointer"
                      >
                        Add holding
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Price history drawer */}
      {selectedTicker && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 flex justify-end"
          onClick={() => setSelectedTicker(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#172033] border-l border-slate-200 dark:border-slate-800 h-full p-6 overflow-y-auto flex flex-col gap-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {selectedTicker} · {selectedMeta?.name}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedMeta?.sector} · Fiscal year-end month {selectedMeta?.yearEndMonth}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close price history"
                onClick={() => setSelectedTicker(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Latest Price</div>
                <div className="text-lg font-semibold num mt-0.5 text-slate-900 dark:text-slate-100">
                  {selectedQuote ? `KES ${fmtNum(selectedQuote.price)}` : "n/a"}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">P/E Ratio</div>
                <div className="text-lg font-semibold num mt-0.5 text-slate-900 dark:text-slate-100">
                  {fmtNum(selectedQuote?.pe_ratio)}
                </div>
              </div>
            </div>

            <div className="border border-slate-200 dark:border-slate-800 rounded-lg p-4">
              <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-3">
                Recorded Price History
              </div>
              {historyLoading ? (
                <div className="h-52 flex items-center justify-center text-sm text-slate-500">
                  Loading price history…
                </div>
              ) : history.length < 2 ? (
                <div className="h-52 flex items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400 px-4">
                  {history.length === 1
                    ? `1 snapshot recorded (${history[0].day}: KES ${fmtNum(history[0].price)}). More daily points accumulate as quotes are fetched.`
                    : "No price history recorded yet. Configure OANOR_API_KEY and refresh quotes to build daily history."}
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={history}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                      <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                      <YAxis domain={["auto", "auto"]} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Area
                        type="monotone"
                        dataKey="price"
                        stroke="#0f766e"
                        fill="#0f766e"
                        fillOpacity={0.15}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 mt-auto pt-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onQuickAddHolding(selectedTicker);
                  setSelectedTicker(null);
                }}
                className="flex-1 px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] font-semibold hover:bg-emerald-400 transition-colors cursor-pointer"
              >
                Add to portfolio
              </button>
              <a
                href={`https://www.google.com/search?q=${encodeURIComponent(`${selectedTicker} Kenya annual report`)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Find annual report
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
