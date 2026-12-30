import { useMemo, useState, type FormEvent } from "react";
import { Pencil, Trash2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TRACKED_TICKERS, type CompanyStatement } from "../types.ts";
import { computeAnalysis, fmtNum, fmtPct } from "../lib/finance.ts";
import { AutoExtractBar, type DeepExtractionResult } from "./AutoExtractBar.tsx";

interface DeepDiveViewProps {
  statements: CompanyStatement[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onSaveStatement: (input: Omit<CompanyStatement, "id">) => Promise<void>;
  onDeleteStatement: (id: string) => Promise<void>;
}

export function DeepDiveView({
  statements,
  isSignedIn,
  onRequireSignIn,
  onSaveStatement,
  onDeleteStatement,
}: DeepDiveViewProps) {
  const [company, setCompany] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear() - 1));
  const [business, setBusiness] = useState("");
  const [segments, setSegments] = useState("");
  const [recurringPct, setRecurringPct] = useState("");
  const [retentionPct, setRetentionPct] = useState("");
  const [revenue, setRevenue] = useState("");
  const [grossProfit, setGrossProfit] = useState("");
  const [netIncome, setNetIncome] = useState("");
  const [operatingCash, setOperatingCash] = useState("");
  const [capex, setCapex] = useState("");
  const [assets, setAssets] = useState("");
  const [liabilities, setLiabilities] = useState("");
  const [selectedCompany, setSelectedCompany] = useState("");
  const [saving, setSaving] = useState(false);
  const [autoSave, setAutoSave] = useState(true);
  const [unitLabel, setUnitLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  const savedCompanies = useMemo(
    () => Array.from(new Set(statements.map((s) => s.company))).sort(),
    [statements]
  );

  const activeCompany = selectedCompany || savedCompanies[0] || "";
  const analysis = useMemo(
    () => (activeCompany ? computeAnalysis(activeCompany, statements) : null),
    [activeCompany, statements]
  );

  const companyRows = useMemo(
    () =>
      statements
        .filter((s) => s.company === activeCompany)
        .sort((a, b) => a.year - b.year),
    [statements, activeCompany]
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const normalized = company.trim().toUpperCase();
      await onSaveStatement({
        company: normalized,
        year: Number(year),
        business,
        segments,
        recurringPct: recurringPct.trim() ? Number(recurringPct) : null,
        retentionPct: retentionPct.trim() ? Number(retentionPct) : null,
        revenue: Number(revenue),
        grossProfit: grossProfit.trim() ? Number(grossProfit) : null,
        netIncome: Number(netIncome),
        operatingCash: Number(operatingCash),
        capex: Number(capex),
        assets: Number(assets),
        liabilities: Number(liabilities),
      });
      setSelectedCompany(normalized);
      setYear(String(Number(year) + 1));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save financial statement.");
    } finally {
      setSaving(false);
    }
  }

  function startEdit(s: CompanyStatement) {
    setCompany(s.company);
    setYear(String(s.year));
    setBusiness(s.business);
    setSegments(s.segments);
    setRecurringPct(s.recurringPct !== null ? String(s.recurringPct) : "");
    setRetentionPct(s.retentionPct !== null ? String(s.retentionPct) : "");
    setRevenue(String(s.revenue));
    setGrossProfit(s.grossProfit !== null ? String(s.grossProfit) : "");
    setNetIncome(String(s.netIncome));
    setOperatingCash(String(s.operatingCash));
    setCapex(String(s.capex));
    setAssets(String(s.assets));
    setLiabilities(String(s.liabilities));
    setError(null);
  }

  const cashChartData = useMemo(
    () =>
      (analysis?.years ?? []).map((y) => ({
        year: String(y.year),
        Revenue: y.revenue,
        "Net Income": y.netIncome,
        "Free Cash": y.freeCash,
      })),
    [analysis]
  );

  const marginChartData = useMemo(
    () =>
      (analysis?.years ?? []).map((y) => ({
        year: String(y.year),
        "Gross Margin %": y.grossMargin === null ? null : Number(y.grossMargin.toFixed(1)),
        "Net Margin %": Number(y.netMargin.toFixed(1)),
        "FCF Margin %": Number(y.fcfMargin.toFixed(1)),
      })),
    [analysis]
  );

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Company deep dive
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Auto-fetch audited statements or upload a report PDF to automatically populate moat
          signals, margins, cash conversion, and balance-sheet leverage.
        </p>
      </div>

      <AutoExtractBar
        mode="deep"
        targetName={company}
        year={year}
        isSignedIn={isSignedIn}
        autoSave={autoSave}
        onAutoSaveChange={setAutoSave}
        onExtracted={async (raw) => {
          const data = raw as DeepExtractionResult;
          const nextCompany = (data.company || company).trim().toUpperCase();
          const nextYear = String(data.year || year);

          setCompany(nextCompany);
          setYear(nextYear);
          setUnitLabel(data.currencyUnit || "");
          if (data.business) setBusiness(data.business);
          if (data.segments) setSegments(data.segments);
          setRecurringPct(data.recurringPct !== null ? String(data.recurringPct) : "");
          setRetentionPct(data.retentionPct !== null ? String(data.retentionPct) : "");
          setRevenue(data.revenue !== null ? String(data.revenue) : "");
          setGrossProfit(data.grossProfit !== null ? String(data.grossProfit) : "");
          setNetIncome(data.netIncome !== null ? String(data.netIncome) : "");
          setOperatingCash(data.operatingCash !== null ? String(data.operatingCash) : "");
          setCapex(data.capex !== null ? String(data.capex) : "");
          setAssets(data.assets !== null ? String(data.assets) : "");
          setLiabilities(data.liabilities !== null ? String(data.liabilities) : "");
          setError(null);

          if (
            autoSave &&
            isSignedIn &&
            nextCompany &&
            data.revenue !== null &&
            data.netIncome !== null &&
            data.operatingCash !== null &&
            data.capex !== null &&
            data.assets !== null &&
            data.liabilities !== null
          ) {
            await onSaveStatement({
              company: nextCompany,
              year: Number(nextYear),
              business: data.business || "",
              segments: data.segments || "",
              recurringPct: data.recurringPct,
              retentionPct: data.retentionPct,
              revenue: data.revenue,
              grossProfit: data.grossProfit,
              netIncome: data.netIncome,
              operatingCash: data.operatingCash,
              capex: Math.abs(data.capex),
              assets: data.assets,
              liabilities: data.liabilities,
            });
            setSelectedCompany(nextCompany);
          }
        }}
      />

      {unitLabel && (
        <p className="text-xs text-[#D4AF37]">
          Extracted statement unit: {unitLabel}. Keep all saved years for this company in the same unit.
        </p>
      )}

      {/* Statement entry form */}
      <form
        onSubmit={handleSubmit}
        className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Add or update annual statement
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="text"
            list="nse-companies-datalist"
            required
            maxLength={64}
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company (e.g. SCOM)"
            aria-label="Company"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <datalist id="nse-companies-datalist">
            {TRACKED_TICKERS.map((m) => (
              <option key={m.ticker} value={m.ticker}>
                {m.name}
              </option>
            ))}
          </datalist>
          <input
            type="number"
            min="2000"
            max="2100"
            required
            value={year}
            onChange={(e) => setYear(e.target.value)}
            placeholder="Fiscal year"
            aria-label="Fiscal year"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            max="100"
            value={recurringPct}
            onChange={(e) => setRecurringPct(e.target.value)}
            placeholder="Recurring revenue % (opt.)"
            aria-label="Recurring revenue percent"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            value={retentionPct}
            onChange={(e) => setRetentionPct(e.target.value)}
            placeholder="Net retention % (opt.)"
            aria-label="Net revenue retention percent"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
        </div>
        <textarea
          rows={2}
          maxLength={2000}
          value={business}
          onChange={(e) => setBusiness(e.target.value)}
          placeholder="Business description: what they sell, to whom, and key competitive advantages"
          aria-label="Business description"
          className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        />
        <input
          type="text"
          maxLength={1000}
          value={segments}
          onChange={(e) => setSegments(e.target.value)}
          placeholder="Revenue by product segment (e.g. M-Pesa=140; Connectivity=120; Voice=80)"
          aria-label="Revenue segments"
          className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <input
            type="number"
            step="any"
            required
            value={revenue}
            onChange={(e) => setRevenue(e.target.value)}
            placeholder="Revenue"
            aria-label="Revenue"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            value={grossProfit}
            onChange={(e) => setGrossProfit(e.target.value)}
            placeholder="Gross profit (opt.)"
            aria-label="Gross profit"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            required
            value={netIncome}
            onChange={(e) => setNetIncome(e.target.value)}
            placeholder="Net income"
            aria-label="Net income"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            required
            value={operatingCash}
            onChange={(e) => setOperatingCash(e.target.value)}
            placeholder="Operating cash flow"
            aria-label="Operating cash flow"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            required
            value={capex}
            onChange={(e) => setCapex(e.target.value)}
            placeholder="Capital spending"
            aria-label="Capital spending"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            required
            value={assets}
            onChange={(e) => setAssets(e.target.value)}
            placeholder="Total assets"
            aria-label="Total assets"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="number"
            step="any"
            min="0"
            required
            value={liabilities}
            onChange={(e) => setLiabilities(e.target.value)}
            placeholder="Total liabilities"
            aria-label="Total liabilities"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] font-semibold hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? "Saving…" : "Save year"}
          </button>
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </form>

      {/* Saved companies switcher */}
      {savedCompanies.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {isSignedIn
            ? "No company statements saved yet. Add a year above to generate moat analysis, margins, and charts."
            : "Sign in with Google to save and analyze multi-year company financial statements."}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800/80 rounded-lg w-fit">
            {savedCompanies.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setSelectedCompany(c)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  activeCompany === c
                    ? "bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs"
                    : "text-slate-600 dark:text-slate-400"
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {analysis && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {analysis.company} · Business & Moat Assessment
                  </h3>
                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {analysis.business || "No business description entered yet."}
                  </p>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-700 dark:text-slate-300">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      Moat signal:
                    </span>{" "}
                    {analysis.moat}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    Recurring revenue: <span className="num">{fmtPct(analysis.recurringPct)}</span>
                    <span className="mx-2">·</span>
                    Net revenue retention:{" "}
                    <span className="num">{fmtPct(analysis.retentionPct)}</span> (above 100% means
                    existing customers spend more year-over-year)
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">
                    Revenue by segment (latest year)
                  </h3>
                  {analysis.segments.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      Enter segments using <code className="num">Name=100; Other=50</code> format.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {analysis.segments.map((seg) => (
                        <div key={seg.name}>
                          <div className="flex justify-between text-sm">
                            <span className="text-slate-800 dark:text-slate-200">{seg.name}</span>
                            <span className="num text-slate-600 dark:text-slate-400">
                              {fmtNum(seg.amount, 1)} ({fmtPct(seg.share)})
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full mt-1 overflow-hidden">
                            <div
                              className="h-full bg-[#10B981] dark:bg-[#10B981] rounded-full"
                              style={{ width: `${Math.min(100, Math.max(0, seg.share))}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Charts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                    Revenue, Net Income & Free Cash Flow
                  </h3>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={cashChartData}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Bar dataKey="Revenue" fill="#64748b" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Net Income" fill="#0f766e" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Free Cash" fill="#0284c7" radius={[3, 3, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
                    Margin trends (%)
                  </h3>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={marginChartData}>
                        <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                        <XAxis dataKey="year" tick={{ fontSize: 12 }} />
                        <YAxis unit="%" tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Legend />
                        <Line
                          type="monotone"
                          dataKey="Gross Margin %"
                          stroke="#64748b"
                          strokeWidth={2}
                          connectNulls
                        />
                        <Line
                          type="monotone"
                          dataKey="Net Margin %"
                          stroke="#0f766e"
                          strokeWidth={2}
                        />
                        <Line
                          type="monotone"
                          dataKey="FCF Margin %"
                          stroke="#0284c7"
                          strokeWidth={2}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Three statements table */}
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033]">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                      <th className="py-2.5 px-3 text-left font-medium">Metric</th>
                      {analysis.years.map((y) => (
                        <th key={y.year} className="py-2.5 px-3 text-right font-medium num">
                          {y.year}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      { label: "Revenue", key: "revenue", pct: false },
                      { label: "Revenue growth %", key: "revenueGrowth", pct: true },
                      { label: "Gross margin %", key: "grossMargin", pct: true },
                      { label: "Net income", key: "netIncome", pct: false },
                      { label: "Net income growth %", key: "netIncomeGrowth", pct: true },
                      { label: "Profit margin %", key: "netMargin", pct: true },
                      { label: "Operating cash flow", key: "operatingCash", pct: false },
                      { label: "Cash flow growth %", key: "operatingCashGrowth", pct: true },
                      { label: "Free cash flow", key: "freeCash", pct: false },
                      { label: "FCF margin %", key: "fcfMargin", pct: true },
                      { label: "Equity (Assets − Liabilities)", key: "equity", pct: false },
                      { label: "Liabilities / equity", key: "leverage", pct: false },
                    ].map((row) => (
                      <tr
                        key={row.label}
                        className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                      >
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                          {row.label}
                        </td>
                        {analysis.years.map((y) => {
                          const val = y[row.key as keyof typeof y] as number | null;
                          return (
                            <td key={y.year} className="py-2 px-3 text-right num">
                              {row.pct ? fmtPct(val) : fmtNum(val, 2)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Raw saved years list for quick edit/delete */}
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
                <span>Saved statement records:</span>
                {companyRows.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 py-1 bg-white dark:bg-[#172033]">
                    <span className="num font-medium text-slate-900 dark:text-slate-100">
                      {s.year}
                    </span>
                    <button
                      type="button"
                      aria-label={`Edit ${s.company} ${s.year}`}
                      onClick={() => startEdit(s)}
                      className="text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${s.company} ${s.year}`}
                      onClick={() => void onDeleteStatement(s.id)}
                      className="text-slate-500 hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
