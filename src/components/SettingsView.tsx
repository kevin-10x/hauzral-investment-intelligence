import { Download, LogIn, LogOut, Moon, ShieldCheck, Sun } from "lucide-react";
import type { User } from "firebase/auth";
import type { CompanyStatement, FinancialRecord, Holding, ProjectFlow } from "../types.ts";

interface SettingsViewProps {
  user: User | null;
  dark: boolean;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  holdings: Holding[];
  watchlist: Set<string>;
  financials: FinancialRecord[];
  statements: CompanyStatement[];
  flows: ProjectFlow[];
}

export function SettingsView({
  user,
  dark,
  onToggleTheme,
  onSignIn,
  onSignOut,
  holdings,
  watchlist,
  financials,
  statements,
  flows,
}: SettingsViewProps) {
  function handleExportJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      account: user?.email ?? "local",
      samplePreview: import.meta.env.MODE === "render-preview",
      holdings,
      watchlist: Array.from(watchlist),
      financials,
      statements,
      flows,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = import.meta.env.MODE === "render-preview" ? "hauzral-invest-sample.json" : "hauzral-invest-backup.json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
          Administration &amp; settings
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Manage your Google account session, display preferences, data isolation status, and full
          JSON account backup.
        </p>
      </div>

      {/* Account section */}
      <section className="panel p-6 space-y-4">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
          Account &amp; isolation
        </h3>
        {user ? (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {user.photoURL && (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Account avatar"}
                  referrerPolicy="no-referrer"
                  className="w-11 h-11 rounded-full border border-slate-300 dark:border-slate-700 object-cover"
                />
              )}
              <div>
                <div className="font-medium text-slate-900 dark:text-[#F8FAFC]">
                  {user.displayName || "Google Account"}
                </div>
                <div className="text-sm text-slate-500 dark:text-slate-400">{user.email}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              {import.meta.env.MODE === "render-preview" ? "Google sign-in and private account storage are disabled in the read-only preview." : "Sign in with Google to enable private cloud persistence isolated to your account."}
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              Sign in with Google
            </button>
          </div>
        )}
        <div className="flex items-start gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400">
          <ShieldCheck className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
          <span>
            {import.meta.env.MODE === "render-preview" ? "The preview does not read or write Firestore data. Production rules and individual Google account isolation must be verified before enabling private storage." : "Each verified Google account stores holdings, watchlist tickers, annual reports, company statements, and private equity flows in isolated per-user records enforced by Firestore security rules."}
          </span>
        </div>
      </section>

      {/* Appearance */}
      <section className="panel p-6 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">Appearance</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Switch between Midnight dark terminal mode and crisp light mode.
          </p>
        </div>
        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          {dark ? <Sun className="w-4 h-4 text-[#D4AF37]" /> : <Moon className="w-4 h-4" />}
          {dark ? "Light mode" : "Midnight dark"}
        </button>
      </section>

      {/* Backup */}
      <section className="panel p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Account data backup
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {holdings.length} holdings · {watchlist.size} watchlist · {financials.length} reports ·{" "}
            {statements.length} statements · {flows.length} PE flows
          </p>
        </div>
        <button
          type="button"
          onClick={handleExportJSON}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4" />
          Export JSON backup
        </button>
      </section>
    </div>
  );
}
