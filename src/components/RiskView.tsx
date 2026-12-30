import { useMemo, useState } from "react";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  TICKER_META_MAP,
  type CompanyStatement,
  type FinancialRecord,
  type Holding,
  type Quote,
} from "../types.ts";
import { fmtKES, fmtNum, fmtPct } from "../lib/finance.ts";

interface RiskViewProps {
  holdings: Holding[];
  quotes: Quote[];
  financials: FinancialRecord[];
  statements: CompanyStatement[];
}

export function RiskView({ holdings, quotes, financials, statements }: RiskViewProps) {
  const [maxPositionPct, setMaxPositionPct] = useState(25);

  const priceMap = useMemo(() => new Map(quotes.map((q) => [q.ticker, q.price])), [quotes]);

  const analysis = useMemo(() => {
    const positions = holdings.map((h) => {
      const value = h.shares * (priceMap.get(h.ticker) ?? h.cost);
      const sector = TICKER_META_MAP.get(h.ticker)?.sector ?? "Other";
      return { ticker: h.ticker, sector, value };
    });
    const total = positions.reduce((s, p) => s + p.value, 0);
    const weighted = positions
      .map((p) => ({
        ...p,
        weight: total > 0 ? (p.value / total) * 100 : 0,
      }))
      .sort((a, b) => b.weight - a.weight);

    const sectorMap = new Map<string, number>();
    for (const p of weighted) {
      sectorMap.set(p.sector, (sectorMap.get(p.sector) ?? 0) + p.weight);
    }
    const sectors = Array.from(sectorMap.entries())
      .map(([sector, weight]) => ({ sector, weight: Number(weight.toFixed(1)) }))
      .sort((a, b) => b.weight - a.weight);

    // HHI (0 - 10,000): lower is more diversified
    const hhi = Math.round(weighted.reduce((s, p) => s + p.weight * p.weight, 0));
    const concentrationAlerts = weighted.filter((p) => p.weight > maxPositionPct);

    const latestFin = new Map<string, FinancialRecord>();
    for (const r of financials) {
      const prev = latestFin.get(r.ticker);
      if (!prev || r.year > prev.year) latestFin.set(r.ticker, r);
    }

    const latestStmt = new Map<string, CompanyStatement>();
    for (const s of statements) {
      const prev = latestStmt.get(s.company);
      if (!prev || s.year > prev.year) latestStmt.set(s.company, s);
    }

    const warnings: Array<{ ticker: string; issue: string }> = [];
    for (const p of weighted) {
      const fin = latestFin.get(p.ticker);
      if (fin) {
        if (fin.eps <= 0) warnings.push({ ticker: p.ticker, issue: `Loss-making (FY ${fin.year})` });
        if (fin.bvps <= 0) warnings.push({ ticker: p.ticker, issue: `Negative equity (FY ${fin.year})` });
        if (fin.dps > fin.eps) {
          warnings.push({ ticker: p.ticker, issue: `Dividend exceeds EPS (FY ${fin.year})` });
        }
      }
      const stmt = latestStmt.get(p.ticker);
      if (stmt) {
        const equity = stmt.assets - stmt.liabilities;
        if (equity > 0 && stmt.liabilities / equity > 3) {
          warnings.push({
            ticker: p.ticker,
            issue: `High leverage (${fmtNum(stmt.liabilities / equity, 1)}x liabilities/equity)`,
          });
        }
      }
    }

    return { total, weighted, sectors, hhi, concentrationAlerts, warnings };
  }, [holdings, priceMap, maxPositionPct, financials, statements]);

  const diversificationLabel =
    holdings.length === 0
      ? "No data"
      : analysis.hhi > 4000
      ? "Highly concentrated"
      : analysis.hhi > 2500
      ? "Moderately concentrated"
      : "Well diversified";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Risk management
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Monitor single-stock exposure, sector concentration, HHI diversification, and
            fundamental warning flags across your portfolio.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          Max position alert (%)
          <input
            type="number"
            min={5}
            max={100}
            value={maxPositionPct}
            onChange={(e) => setMaxPositionPct(Number(e.target.value) || 25)}
            className="w-20 px-2.5 py-1.5 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-900 dark:text-[#F8FAFC] num"
          />
        </label>
      </div>

      <div className="panel p-5 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Tracked portfolio</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {fmtKES(analysis.total, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Largest position</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {analysis.weighted[0]
              ? `${analysis.weighted[0].ticker} (${fmtPct(analysis.weighted[0].weight)})`
              : "n/a"}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Concentration (HHI)</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {holdings.length > 0 ? analysis.hhi : "n/a"}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">{diversificationLabel}</div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Active alerts</div>
          <div className="text-xl font-semibold num mt-1 text-slate-900 dark:text-[#F8FAFC]">
            {analysis.concentrationAlerts.length + analysis.warnings.length}
          </div>
        </div>
      </div>

      {holdings.length === 0 ? (
        <div className="panel p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          Add holdings in Portfolio to compute sector exposure, concentration warnings, and risk
          analytics.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] mb-4">
              Sector exposure (%)
            </h3>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analysis.sectors} layout="vertical" margin={{ left: 16, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} horizontal={false} />
                  <XAxis type="number" unit="%" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="sector" type="category" width={130} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(val) => [`${val}%`, "Weight"]} />
                  <Bar dataKey="weight" fill="#10B981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="panel p-5 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              Risk & concentration review
            </h3>
            {analysis.concentrationAlerts.length === 0 && analysis.warnings.length === 0 ? (
              <div className="flex items-start gap-2.5 text-sm text-[#10B981]">
                <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5" />
                <span>
                  All positions are within your {maxPositionPct}% concentration limit with no
                  fundamental red flags recorded.
                </span>
              </div>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {analysis.concentrationAlerts.map((a) => (
                  <li key={`c-${a.ticker}`} className="flex items-start gap-2.5 text-amber-700 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>{a.ticker}</strong> represents{" "}
                      <span className="num">{fmtPct(a.weight)}</span> of portfolio (above{" "}
                      {maxPositionPct}% limit).
                    </span>
                  </li>
                ))}
                {analysis.warnings.map((w, i) => (
                  <li key={`w-${i}`} className="flex items-start gap-2.5 text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>
                      <strong>{w.ticker}</strong>: {w.issue}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
