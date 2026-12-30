import { useMemo, useState } from "react";
import { Calendar as CalendarIcon, Download } from "lucide-react";
import { TRACKED_TICKERS } from "../types.ts";
import { dueMonth } from "../lib/finance.ts";

type Category = "All" | "Earnings" | "Interest Rates" | "Inflation";

interface CalendarEvent {
  id: string;
  month: number;
  title: string;
  category: Exclude<Category, "All">;
  detail: string;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const MACRO_EVENTS: CalendarEvent[] = [
  { id: "mpc-feb", month: 2, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Central Bank Rate decision & inflation outlook" },
  { id: "mpc-apr", month: 4, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Benchmark lending rate review" },
  { id: "mpc-jun", month: 6, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Mid-year monetary policy assessment" },
  { id: "mpc-aug", month: 8, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Policy rate & KES liquidity briefing" },
  { id: "mpc-oct", month: 10, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Q4 credit & rate stance" },
  { id: "mpc-dec", month: 12, title: "CBK Monetary Policy Committee (MPC)", category: "Interest Rates", detail: "Year-end rate decision" },
  { id: "cpi-all", month: 1, title: "KNBS Monthly CPI Inflation Release", category: "Inflation", detail: "Published on the final business day of each month" },
  { id: "cpi-q2", month: 4, title: "KNBS Quarterly GDP & CPI Review", category: "Inflation", detail: "Sector growth & headline consumer inflation" },
  { id: "cpi-q3", month: 7, title: "KNBS Mid-Year Inflation Bulletin", category: "Inflation", detail: "Food, fuel, and core inflation breakdown" },
  { id: "cpi-q4", month: 10, title: "KNBS Q3 Economic Survey Update", category: "Inflation", detail: "Macroeconomic outlook ahead of year-end" },
];

export function CalendarView() {
  const [category, setCategory] = useState<Category>("All");

  const events = useMemo(() => {
    const earnings: CalendarEvent[] = TRACKED_TICKERS.map((m) => ({
      id: `earn-${m.ticker}`,
      month: dueMonth(m.ticker),
      title: `${m.ticker} — ${m.name} annual report due`,
      category: "Earnings",
      detail: `Expected within 4 months of FY-end (month ${m.yearEndMonth})`,
    }));

    return [...MACRO_EVENTS, ...earnings]
      .filter((e) => category === "All" || e.category === category)
      .sort((a, b) => a.month - b.month || a.title.localeCompare(b.title));
  }, [category]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Economic &amp; earnings calendar
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Typical Kenyan macroeconomic schedule (CBK MPC, KNBS inflation) alongside annual report
            windows for all 16 tracked NSE companies.
          </p>
        </div>
        <a
          href="/reminders.ics"
          className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Download annual .ics
        </a>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-[#172033] rounded-lg w-fit">
        {(["All", "Earnings", "Interest Rates", "Inflation"] as Category[]).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCategory(c)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors ${
              category === c
                ? "bg-white dark:bg-[#0B1120] text-slate-900 dark:text-[#F8FAFC] shadow-xs"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      <div className="panel divide-y divide-slate-100 dark:divide-slate-800/80">
        {events.map((ev) => (
          <div key={ev.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-3">
              <CalendarIcon className="w-4 h-4 text-[#D4AF37] shrink-0 mt-1" />
              <div>
                <div className="text-sm font-medium text-slate-900 dark:text-[#F8FAFC]">
                  {ev.title}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">{ev.detail}</div>
              </div>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 shrink-0 flex items-center gap-2 pl-7 sm:pl-0">
              <span>{MONTH_NAMES[ev.month - 1]}</span>
              <span className="text-slate-400">·</span>
              <span className="text-slate-500 dark:text-slate-400">{ev.category}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
