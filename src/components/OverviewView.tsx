import { useMemo } from "react";
import { ArrowRight, BarChart2, Brain, SlidersHorizontal, Star } from "lucide-react";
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
  type FinancialRecord,
  type Holding,
  type ProjectFlow,
  type Quote,
  type ViewKey,
} from "../types.ts";
import { fmtKES, fmtNum, fmtPct, groupProjects } from "../lib/finance.ts";

interface OverviewViewProps {
  quotes: Quote[];
  fetchedAt: number | null;
  marketError: string | null;
  holdings: Holding[];
  watchlist: Set<string>;
  financials: FinancialRecord[];
  flows: ProjectFlow[];
  isSignedIn: boolean;
  onNavigate: (view: ViewKey) => void;
  onInspectTicker: (ticker: string) => void;
  onRequireSignIn: () => void;
}

export function OverviewView({
  quotes,
  fetchedAt,
  marketError,
  holdings,
  watchlist,
  financials,
  flows,
  isSignedIn,
  onNavigate,
  onInspectTicker,
  onRequireSignIn,
}: OverviewViewProps) {
  const quoteMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q])), [quotes]);

  const portfolioStats = useMemo(() => {
    const invested = holdings.reduce((s, h) => s + h.shares * h.cost, 0);
    const hasQuotes = holdings.length > 0 && holdings.every((h) => quoteMap.has(h.ticker));
    const currentValue = holdings.reduce((s, h) => {
      const px = quoteMap.get(h.ticker)?.price;
      return s + h.shares * (px ?? h.cost);
    }, 0);
    const gain = hasQuotes ? currentValue - invested : null;
    const gainPct = gain !== null && invested > 0 ? (gain / invested) * 100 : null;

    // Annualized dividend estimate from user's saved annual report DPS figures
    const latestDps = new Map<string, { year: number; dps: number }>();
    for (const f of financials) {
      const prev = latestDps.get(f.ticker);
      if (!prev || f.year > prev.year) latestDps.set(f.ticker, { year: f.year, dps: f.dps });
    }
    const estDividends = holdings.reduce((s, h) => {
      const dps = latestDps.get(h.ticker)?.dps ?? 0;
      return s + h.shares * dps;
    }, 0);

    // Weighted daily return if quotes exist
    let weightedDaySum = 0;
    let weightedDayBase = 0;
    for (const h of holdings) {
      const q = quoteMap.get(h.ticker);
      if (q && typeof q.change_percent === "number") {
        const val = h.shares * q.price;
        weightedDaySum += val * q.change_percent;
        weightedDayBase += val;
      }
    }
    const dailyReturnPct = weightedDayBase > 0 ? weightedDaySum / weightedDayBase : null;

    return { invested, currentValue, gain, gainPct, estDividends, dailyReturnPct, hasQuotes };
  }, [holdings, quoteMap, financials]);

  const peSummary = useMemo(() => {
    const projects = groupProjects(flows);
    const sown = projects.reduce((s, p) => s + p.sown, 0);
    const value = projects.reduce((s, p) => s + p.value, 0);
    const harvested = projects.reduce((s, p) => s + p.harvested, 0);
    return { count: projects.length, sown, value, harvested };
  }, [flows]);

  const watchlistTickers = useMemo(() => {
    if (watchlist.size > 0) {
      return TRACKED_TICKERS.filter((m) => watchlist.has(m.ticker));
    }
    return TRACKED_TICKERS.slice(0, 6);
  }, [watchlist]);

  const allocationSeries = useMemo(() => {
    if (holdings.length === 0) return [];
    return holdings
      .map((h) => ({
        name: h.ticker,
        value: Number((h.shares * (quoteMap.get(h.ticker)?.price ?? h.cost)).toFixed(0)),
      }))
      .sort((a, b) => b.value - a.value);
  }, [holdings, quoteMap]);

  const movers = useMemo(() => {
    return quotes
      .filter((q) => typeof q.change_percent === "number")
      .sort((a, b) => (b.change_percent ?? 0) - (a.change_percent ?? 0));
  }, [quotes]);

  return (
    <div className="space-y-6">
      {/* Hero Portfolio Panel */}
      <section className="panel p-6 sm:p-7">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="space-y-2">
            <div className="text-xs font-medium tracking-wider uppercase text-[#D4AF37]">
              Portfolio Overview
              {import.meta.env.MODE === "render-preview" ? " · Sample data" : fetchedAt ? " · Live delayed quotes" : holdings.length > 0 ? " · Cost basis view" : " · Ready to track"}
            </div>
            <div className="text-3xl sm:text-4xl font-semibold tracking-tight num text-slate-900 dark:text-[#F8FAFC]">
              {holdings.length > 0
                ? fmtKES(portfolioStats.currentValue, 2)
                : isSignedIn
                ? "KSh 0.00"
                : "KSh 0.00"}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {portfolioStats.gain !== null ? (
                <span
                  className={`num font-medium ${
                    portfolioStats.gain >= 0
                      ? "text-[#10B981]"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {portfolioStats.gain >= 0 ? "+" : ""}
                  {fmtKES(portfolioStats.gain, 0)} ({fmtPct(portfolioStats.gainPct, 2)})
                </span>
              ) : (
                <span className="text-slate-500 dark:text-slate-400">
                  {holdings.length === 0
                    ? "Sign in and add your first NSE holding to track total return."
                    : marketError
                    ? "Connect OANOR_API_KEY in Settings > Secrets for live unrealized gain."
                    : "Awaiting quote prices for all holdings."}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isSignedIn && (
              <button
                type="button"
                onClick={onRequireSignIn}
                className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
              >
                Sign in with Google
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate("portfolio")}
              className="px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              Manage holdings
            </button>
            <button
              type="button"
              onClick={() => onNavigate("ai")}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md border border-[#D4AF37]/50 text-[#B8901E] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Brain className="w-4 h-4" />
              AI Research
            </button>
          </div>
        </div>

        {/* Clean 4-column metric strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-7 pt-6 border-t border-slate-200 dark:border-slate-800">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Invested capital</div>
            <div className="text-lg font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
              {fmtKES(portfolioStats.invested, 0)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Daily return</div>
            <div
              className={`text-lg font-semibold num mt-1 ${
                portfolioStats.dailyReturnPct === null
                  ? "text-slate-500 dark:text-slate-400"
                  : portfolioStats.dailyReturnPct >= 0
                  ? "text-[#10B981]"
                  : "text-rose-600 dark:text-rose-400"
              }`}
            >
              {portfolioStats.dailyReturnPct !== null
                ? `${portfolioStats.dailyReturnPct >= 0 ? "+" : ""}${fmtPct(portfolioStats.dailyReturnPct, 2)}`
                : "n/a"}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Est. annual dividends</div>
            <div className="text-lg font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
              {fmtKES(portfolioStats.estDividends, 0)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Private equity NAV</div>
            <div className="text-lg font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
              {peSummary.count > 0 ? fmtKES(peSummary.value, 0) : "n/a"}
            </div>
          </div>
        </div>
      </section>

      {/* Main 2-column institutional workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Watchlist snapshot */}
        <section className="lg:col-span-3 panel overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {watchlist.size > 0 ? "Your NSE watchlist" : "NSE blue-chip snapshot"}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {import.meta.env.MODE === "render-preview" ? "Illustrative sample figures only" : fetchedAt
                  ? `Delayed ~15 min · updated ${new Date(fetchedAt * 1000).toLocaleTimeString("en-KE")}`
                  : "Live quotes load once OANOR_API_KEY is configured"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("market")}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#10B981] hover:underline cursor-pointer whitespace-nowrap"
            >
              All markets
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {watchlistTickers.map((meta) => {
              const q = quoteMap.get(meta.ticker);
              const chg = q?.change_percent ?? null;
              const isStarred = watchlist.has(meta.ticker);
              return (
                <button
                  key={meta.ticker}
                  type="button"
                  onClick={() => onInspectTicker(meta.ticker)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors text-left cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-md bg-slate-100 dark:bg-[#0B1120] border border-slate-200 dark:border-slate-800 flex items-center justify-center text-xs font-semibold tracking-tight text-slate-800 dark:text-[#F8FAFC] shrink-0">
                      {meta.ticker.slice(0, 4)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-sm text-slate-900 dark:text-[#F8FAFC]">
                          {meta.ticker}
                        </span>
                        {isStarred && <Star className="w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37]" />}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {meta.name}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-sm font-semibold num text-slate-900 dark:text-[#F8FAFC]">
                      {q ? fmtNum(q.price, 2) : "—"}
                    </div>
                    <div
                      className={`text-xs num ${
                        chg === null
                          ? "text-slate-400"
                          : chg >= 0
                          ? "text-[#10B981]"
                          : "text-rose-600 dark:text-rose-400"
                      }`}
                    >
                      {chg === null ? "No quote" : `${chg >= 0 ? "+" : ""}${fmtPct(chg, 2)}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right column: allocation + quick tools */}
        <div className="lg:col-span-2 space-y-6">
          <section className="panel p-5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Portfolio exposure
            </h2>
            {allocationSeries.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-4 leading-relaxed">
                Your position weight chart appears here once you record holdings in Portfolio.
              </p>
            ) : (
              <div className="h-44 w-full mt-3">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={allocationSeries}>
                    <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(val) => [fmtKES(Number(val), 0), "Value"]} />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#10B981"
                      fill="#10B981"
                      fillOpacity={0.18}
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <section className="panel p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Top market movers
            </h2>
            {movers.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Daily gainers and decliners populate when live NSE quotes are active.
              </p>
            ) : (
              <div className="space-y-2 text-sm">
                {movers.slice(0, 3).map((q) => (
                  <div key={q.ticker} className="flex items-center justify-between">
                    <span className="font-medium text-slate-900 dark:text-[#F8FAFC]">{q.ticker}</span>
                    <span
                      className={`num text-xs font-medium ${
                        (q.change_percent ?? 0) >= 0 ? "text-[#10B981]" : "text-rose-500"
                      }`}
                    >
                      {(q.change_percent ?? 0) >= 0 ? "+" : ""}
                      {fmtPct(q.change_percent, 2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel p-5 space-y-2.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Quick workflows
            </h2>
            {[
              { label: "Stock Screener", desc: "Filter by P/E, ROE, dividend yield", icon: SlidersHorizontal, view: "screener" as ViewKey },
              { label: "Technical Analysis", desc: "Candlesticks, SMA, EMA, RSI, Bollinger", icon: BarChart2, view: "technicals" as ViewKey },
              { label: "AI Research Desk", desc: "Company memos & risk synthesis", icon: Brain, view: "ai" as ViewKey },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.view}
                  type="button"
                  onClick={() => onNavigate(item.view)}
                  className="w-full flex items-center justify-between gap-3 py-2 text-left hover:text-[#10B981] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 text-[#D4AF37] shrink-0" />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900 dark:text-[#F8FAFC]">
                        {item.label}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.desc}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
          </section>
        </div>
      </div>
    </div>
  );
}
