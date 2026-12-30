import { useMemo, useState, type FormEvent } from "react";
import { Brain, Loader2, Send } from "lucide-react";
import {
  TRACKED_TICKERS,
  type CompanyStatement,
  type FinancialRecord,
  type Holding,
  type Quote,
} from "../types.ts";

interface AIResearchViewProps {
  quotes: Quote[];
  holdings: Holding[];
  financials: FinancialRecord[];
  statements: CompanyStatement[];
  initialTicker?: string;
}

interface MemoEntry {
  id: string;
  ticker: string;
  prompt: string;
  analysis: string;
  generatedAt: string;
}

const PRESETS = [
  {
    label: "Investment thesis",
    prompt: "Provide a balanced bull and bear investment thesis for this NSE company, key valuation drivers, and what metrics to monitor in the next annual report.",
  },
  {
    label: "Moat & risks",
    prompt: "Evaluate competitive moat durability, regulatory/macro risks in Kenya (interest rates, KES FX, taxation), and balance-sheet resilience.",
  },
  {
    label: "Dividend sustainability",
    prompt: "Analyze dividend sustainability, payout ratio expectations, cash-flow coverage, and capital allocation priorities for a Kenyan long-term investor.",
  },
  {
    label: "Portfolio check",
    prompt: "Review how this company fits alongside a Kenyan equity portfolio focused on total return, income, and diversification across NSE sectors.",
  },
];

// Safe structured text renderer (zero dangerouslySetInnerHTML)
function FormattedMemo({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith("### ")) {
          return (
            <h4 key={idx} className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] pt-2">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith("## ") || line.startsWith("# ")) {
          return (
            <h3 key={idx} className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC] pt-2">
              {line.replace(/^#+\s+/, "")}
            </h3>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex gap-2.5 pl-1">
              <span className="text-[#D4AF37] shrink-0">•</span>
              <span>{line.slice(2).replace(/\*\*/g, "")}</span>
            </div>
          );
        }
        return <p key={idx}>{line.replace(/\*\*/g, "")}</p>;
      })}
    </div>
  );
}

export function AIResearchView({
  quotes,
  holdings,
  financials,
  statements,
  initialTicker = "SCOM",
}: AIResearchViewProps) {
  const [ticker, setTicker] = useState(initialTicker);
  const [prompt, setPrompt] = useState(PRESETS[0].prompt);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [memos, setMemos] = useState<MemoEntry[]>([]);

  const contextSummary = useMemo(() => {
    const lines: string[] = [];
    const quote = quotes.find((q) => q.ticker === ticker);
    if (quote) {
      lines.push(
        `Quote: ${ticker} price KES ${quote.price}, change ${quote.change_percent ?? "n/a"}%, P/E ${quote.pe_ratio ?? "n/a"}, market cap ${quote.market_cap ?? "n/a"}`
      );
    }
    const holding = holdings.find((h) => h.ticker === ticker);
    if (holding) {
      lines.push(
        `User holding: ${holding.shares} shares @ avg cost KES ${holding.cost}${holding.targetPrice ? `, target KES ${holding.targetPrice}` : ""}`
      );
    }
    const fins = financials
      .filter((f) => f.ticker === ticker)
      .sort((a, b) => a.year - b.year);
    if (fins.length > 0) {
      lines.push("Saved annual report per-share figures:");
      for (const f of fins) {
        lines.push(`- FY ${f.year}: EPS ${f.eps}, BVPS ${f.bvps}, DPS ${f.dps} (${f.source})`);
      }
    }
    const stmts = statements
      .filter((s) => s.company === ticker)
      .sort((a, b) => a.year - b.year);
    if (stmts.length > 0) {
      lines.push("Saved multi-year statements:");
      for (const s of stmts) {
        lines.push(
          `- FY ${s.year}: Revenue ${s.revenue}, Gross Profit ${s.grossProfit ?? "n/a"}, Net Income ${s.netIncome}, Operating CF ${s.operatingCash}, Capex ${s.capex}, Assets ${s.assets}, Liabilities ${s.liabilities}`
        );
      }
    }
    return lines.join("\n");
  }, [ticker, quotes, holdings, financials, statements]);

  async function handleAnalyze(e?: FormEvent) {
    if (e) e.preventDefault();
    if (import.meta.env.MODE === "render-preview") { setError("AI research is disabled in the read-only sample preview."); return; }
    if (!prompt.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticker,
          prompt,
          context: contextSummary,
        }),
      });
      const json = (await res.json()) as {
        analysis?: string;
        generatedAt?: string;
        detail?: string;
      };
      if (!res.ok || !json.analysis) {
        throw new Error(json.detail || "Unable to generate AI research memo.");
      }
      setMemos((prev) => [
        {
          id: `${Date.now()}`,
          ticker,
          prompt,
          analysis: json.analysis!,
          generatedAt: json.generatedAt || new Date().toISOString(),
        },
        ...prev,
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI research request failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
          AI research desk
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          {import.meta.env.MODE === "render-preview" ? "AI research is disabled in the read-only preview; no prompt or document is sent." : "Generate structured NSE research memos informed by your saved holdings, annual report figures, and company statements."}
        </p>
      </div>

      <form onSubmit={(e) => void handleAnalyze(e)} className="panel p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Company</span>
            <select
              value={ticker}
              onChange={(e) => setTicker(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
            >
              {TRACKED_TICKERS.map((m) => (
                <option key={m.ticker} value={m.ticker}>
                  {m.ticker} — {m.name}
                </option>
              ))}
            </select>
          </label>
          <div className="md:col-span-3 space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Quick research prompts
            </span>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPrompt(p.prompt)}
                  className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-[#D4AF37] hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Research question
          </span>
          <textarea
            rows={3}
            maxLength={3000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Ask about valuation, moat durability, dividend safety, or Kenya macro sensitivity..."
            className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {contextSummary
              ? `Attaching saved context for ${ticker} (${contextSummary.split("\n").length} lines)`
              : `No saved financials for ${ticker} yet — analysis will use general NSE knowledge.`}
          </div>
          <button
            type="submit"
            disabled={loading || import.meta.env.MODE === "render-preview"}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {loading ? "Analyzing…" : "Run AI research"}
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200"
          >
            {error}
          </div>
        )}
      </form>

      {memos.length === 0 ? (
        <div className="panel p-8 text-center space-y-2">
          <Brain className="w-6 h-6 text-[#D4AF37] mx-auto" />
          <div className="text-sm font-medium text-slate-900 dark:text-[#F8FAFC]">
            No memos generated yet
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Select an NSE stock above and run a prompt to generate an institutional research brief.
            Educational research only, not licensed financial advice.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {memos.map((m) => (
            <article key={m.id} className="panel p-6 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#D4AF37]">{m.ticker}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-sm text-slate-600 dark:text-slate-400 line-clamp-1">
                    {m.prompt}
                  </span>
                </div>
                <time className="text-xs text-slate-500 dark:text-slate-400 num">
                  {new Date(m.generatedAt).toLocaleString("en-KE")}
                </time>
              </div>
              <FormattedMemo text={m.analysis} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
