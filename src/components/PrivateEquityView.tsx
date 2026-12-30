import { useMemo, useState, type FormEvent } from "react";
import { Download, Trash2 } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { FlowKind, ProjectFlow } from "../types.ts";
import { downloadCSV, fmtNum, fmtPct, groupProjects } from "../lib/finance.ts";

interface PrivateEquityViewProps {
  flows: ProjectFlow[];
  isSignedIn: boolean;
  onRequireSignIn: () => void;
  onAddFlow: (input: Omit<ProjectFlow, "id">) => Promise<void>;
  onDeleteFlow: (id: string) => Promise<void>;
}

export function PrivateEquityView({
  flows,
  isSignedIn,
  onRequireSignIn,
  onAddFlow,
  onDeleteFlow,
}: PrivateEquityViewProps) {
  const [project, setProject] = useState("");
  const [day, setDay] = useState(new Date().toISOString().slice(0, 10));
  const [kind, setKind] = useState<FlowKind>("sowing");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projects = useMemo(() => groupProjects(flows), [flows]);

  const summary = useMemo(() => {
    const totalSown = projects.reduce((s, p) => s + p.sown, 0);
    const totalHarvested = projects.reduce((s, p) => s + p.harvested, 0);
    const totalValue = projects.reduce((s, p) => s + p.value, 0);
    const moic = totalSown > 0 ? (totalHarvested + totalValue) / totalSown : null;
    return { totalSown, totalHarvested, totalValue, moic };
  }, [projects]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!isSignedIn) {
      onRequireSignIn();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onAddFlow({
        project,
        day,
        kind,
        amount: Number(amount),
        note,
      });
      setAmount("");
      setNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add cash flow.");
    } finally {
      setSaving(false);
    }
  }

  function handleExportCSV() {
    downloadCSV(
      "hauzral-private-equity.csv",
      ["project", "date", "kind", "amount", "note"],
      flows.map((f) => [f.project, f.day, f.kind, f.amount, f.note ?? ""])
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Private equity projects
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Sowing is capital invested, harvest is cash returned, and value is the latest valuation
            of your remaining stake on that date.
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportCSV}
          disabled={flows.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Export CSV
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 dark:border-slate-800 py-5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Sown</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {fmtNum(summary.totalSown, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Harvested</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {fmtNum(summary.totalHarvested, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Remaining Value Held</div>
          <div className="text-2xl font-semibold num mt-1 text-slate-900 dark:text-slate-100">
            {fmtNum(summary.totalValue, 0)}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Combined Multiple (MOIC)</div>
          <div className="text-2xl font-semibold num mt-1 text-emerald-600 dark:text-[#10B981]">
            {summary.moic !== null ? `${fmtNum(summary.moic, 2)}x` : "n/a"}
          </div>
        </div>
      </div>

      {/* Cash flow entry form */}
      <form
        onSubmit={handleSubmit}
        className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-4"
      >
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Add cash flow or valuation entry
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <input
            type="text"
            required
            maxLength={120}
            value={project}
            onChange={(e) => setProject(e.target.value)}
            placeholder="Project name"
            aria-label="Project name"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <input
            type="date"
            required
            value={day}
            onChange={(e) => setDay(e.target.value)}
            aria-label="Date"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as FlowKind)}
            aria-label="Entry type"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="sowing">sowing (capital in)</option>
            <option value="harvest">harvest (cash out)</option>
            <option value="value">value (NAV held)</option>
          </select>
          <input
            type="number"
            step="any"
            min="0.01"
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            aria-label="Amount"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 num"
          />
          <input
            type="text"
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Note (opt.)"
            aria-label="Note"
            className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          />
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] font-semibold hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {saving ? "Adding…" : "Add entry"}
          </button>
        </div>
        {error && <p className="text-sm text-rose-700 dark:text-rose-400">{error}</p>}
      </form>

      {/* Project list */}
      {projects.length === 0 ? (
        <div className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
          {isSignedIn
            ? "Add your first sowing above to track cash-flow multiples and annual XIRR."
            : "Sign in with Google to track private equity cash flows and annual IRR."}
        </div>
      ) : (
        <div className="space-y-6">
          {projects.map((p) => {
            let running = 0;
            const timeline = p.flows
              .filter((f) => f.kind !== "value")
              .map((f) => {
                running += f.kind === "sowing" ? -f.amount : f.amount;
                return { day: f.day, net: running };
              });

            return (
              <section
                key={p.project}
                className="border border-slate-200 dark:border-slate-800 rounded-lg bg-white dark:bg-[#172033] p-5 space-y-5"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                  <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                    {p.project}
                  </h3>
                  <div className="text-sm text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      Sown <strong className="num text-slate-900 dark:text-slate-100">{fmtNum(p.sown, 1)}</strong>
                    </span>
                    <span>
                      Harvested <strong className="num text-slate-900 dark:text-slate-100">{fmtNum(p.harvested, 1)}</strong>
                    </span>
                    <span>
                      Value <strong className="num text-slate-900 dark:text-slate-100">{fmtNum(p.value, 1)}</strong>
                    </span>
                    <span>
                      Multiple <strong className="num text-slate-900 dark:text-slate-100">{p.multiple !== null ? `${fmtNum(p.multiple, 2)}x` : "n/a"}</strong>
                    </span>
                    <span>
                      IRR{" "}
                      <strong
                        className={`num ${
                          p.irr === null
                            ? "text-slate-500"
                            : p.irr >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {p.irr !== null ? `${fmtPct(p.irr, 1)}/yr` : "n/a"}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
                  <div className="lg:col-span-3 overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                          <th className="py-2 px-2 text-left font-medium">Date</th>
                          <th className="py-2 px-2 text-left font-medium">Type</th>
                          <th className="py-2 px-2 text-right font-medium">Amount</th>
                          <th className="py-2 px-2 text-left font-medium hidden sm:table-cell">Note</th>
                          <th className="py-2 px-2 text-right font-medium w-10" />
                        </tr>
                      </thead>
                      <tbody>
                        {p.flows.map((f) => (
                          <tr
                            key={f.id}
                            className="border-b border-slate-100 dark:border-slate-800/70 last:border-b-0"
                          >
                            <td className="py-2 px-2 num whitespace-nowrap">{f.day}</td>
                            <td className="py-2 px-2 capitalize text-slate-700 dark:text-slate-300">
                              {f.kind}
                            </td>
                            <td className="py-2 px-2 text-right num">{fmtNum(f.amount, 2)}</td>
                            <td className="py-2 px-2 text-xs text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                              {f.note || "—"}
                            </td>
                            <td className="py-2 px-2 text-right">
                              <button
                                type="button"
                                aria-label={`Delete ${f.kind} on ${f.day}`}
                                onClick={() => void onDeleteFlow(f.id)}
                                className="p-1 text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="lg:col-span-2">
                    <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
                      Cumulative Net Cash Flow
                    </div>
                    {timeline.length < 2 ? (
                      <div className="h-36 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-md px-4 text-center">
                        Add at least 2 cash flows to plot the cumulative curve.
                      </div>
                    ) : (
                      <div className="h-40 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={timeline}>
                            <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                            <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                            <YAxis tick={{ fontSize: 10 }} />
                            <Tooltip />
                            <Area
                              type="stepAfter"
                              dataKey="net"
                              stroke="#0f766e"
                              fill="#0f766e"
                              fillOpacity={0.14}
                              strokeWidth={2}
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
