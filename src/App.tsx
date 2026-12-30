import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { onIdTokenChanged, type User } from "firebase/auth";
import {
  Activity,
  BarChart2,
  Brain,
  Briefcase,
  Calendar,
  FileText,
  FlaskConical,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { sessionGuard } from "./lib/sessionGuard.ts";
import { auth, logOut, signInWithGoogle, authorizedFetch } from "./firebase.ts";
import {
  addProjectFlow,
  deleteCompanyStatement,
  deleteFinancialRecord,
  deleteHolding,
  deleteProjectFlow,
  loadAccountData,
  saveCompanyStatement,
  saveFinancialRecord,
  saveHolding,
  syncUserProfile,
  toggleWatchlist,
  verifyEntitlement,
} from "./lib/store.ts";
import type {
  CompanyStatement,
  FinancialRecord,
  Holding,
  ProjectFlow,
  Quote,
  ViewKey,
} from "./types.ts";
import { OverviewView } from "./components/OverviewView.tsx";
import { MarketView } from "./components/MarketView.tsx";
import { ScreenerView } from "./components/ScreenerView.tsx";
import { ResearchView } from "./components/ResearchView.tsx";
import { DeepDiveView } from "./components/DeepDiveView.tsx";
import { CalculatorView } from "./components/CalculatorView.tsx";
import { TechnicalView } from "./components/TechnicalView.tsx";
import { AIResearchView } from "./components/AIResearchView.tsx";
import { PortfolioView } from "./components/PortfolioView.tsx";
import { PrivateEquityView } from "./components/PrivateEquityView.tsx";
import { RiskView } from "./components/RiskView.tsx";
import { BacktestView } from "./components/BacktestView.tsx";
import { PaperTradingView } from "./components/PaperTradingView.tsx";
import { CalendarView } from "./components/CalendarView.tsx";
import { SettingsView } from "./components/SettingsView.tsx";

type ResearchTab = "reports" | "deep" | "valuation";
type PortfolioTab = "holdings" | "pe";

interface NavItem {
  id: ViewKey;
  label: string;
  icon: typeof TrendingUp;
  group: string;
}

const NAV_ITEMS: NavItem[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard, group: "Markets" },
  { id: "market", label: "NSE Markets", icon: TrendingUp, group: "Markets" },
  { id: "screener", label: "Stock Screener", icon: SlidersHorizontal, group: "Markets" },
  { id: "research", label: "Company Research", icon: FileText, group: "Research" },
  { id: "technicals", label: "Technical Analysis", icon: BarChart2, group: "Research" },
  { id: "ai", label: "AI Research", icon: Brain, group: "Research" },
  { id: "portfolio", label: "Portfolio", icon: Briefcase, group: "Portfolio & Risk" },
  { id: "risk", label: "Risk Management", icon: ShieldAlert, group: "Portfolio & Risk" },
  { id: "backtest", label: "Backtesting", icon: FlaskConical, group: "Simulation" },
  { id: "paper", label: "Paper Trading", icon: Activity, group: "Simulation" },
  { id: "calendar", label: "Economic Calendar", icon: Calendar, group: "System" },
  { id: "settings", label: "Administration", icon: Settings, group: "System" },
];

const NAV_GROUPS = ["Markets", "Research", "Portfolio & Risk", "Simulation", "System"];

const MOBILE_BOTTOM_NAV: Array<{ id: ViewKey; label: string; icon: typeof TrendingUp }> = [
  { id: "overview", label: "Home", icon: LayoutDashboard },
  { id: "market", label: "Markets", icon: TrendingUp },
  { id: "portfolio", label: "Portfolio", icon: Wallet },
  { id: "ai", label: "AI", icon: Brain },
  { id: "settings", label: "Settings", icon: Settings },
];

interface MarketResponse {
  fetched_at: number | null;
  quotes: Quote[];
}

function initialRoute(): { view: ViewKey; researchTab: ResearchTab } {
  if (typeof window !== "undefined" && window.location.pathname === "/deep") {
    return { view: "research", researchTab: "deep" };
  }
  return { view: "overview", researchTab: "reports" };
}

function getInitialDark(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem("hauzral-theme");
  if (saved === "light") return false;
  return true;
}

async function fetchMarketQuotes(): Promise<MarketResponse> {
  const res = await authorizedFetch("/api/market");
  const json = (await res.json()) as {
    fetched_at?: number;
    quotes?: Quote[];
    detail?: string;
  };
  if (!res.ok) {
    throw new Error(json.detail || "Unable to fetch market quotes.");
  }
  return {
    fetched_at: typeof json.fetched_at === "number" ? json.fetched_at : null,
    quotes: Array.isArray(json.quotes) ? json.quotes : [],
  };
}

export function App() {
  const [session, setSession] = useState<{user: User; generation: number} | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  useEffect(() => {
    const guard = sessionGuard();
    const unsubscribe = onIdTokenChanged(auth, async (u) => {
      const g = guard.begin();
      setSession(null);
      setBusy(Boolean(u));
      setError("");
      if (!u) return;
      try {
        const res = await authorizedFetch("/api/session");
        const body = await res.json();
        if (!res.ok || body.uid !== u.uid) throw new Error("This Google account is not authorized.");
        // The app-specific entitlement is mandatory before any private access.
        await verifyEntitlement(u);
        if (guard.current(g) && auth.currentUser === u) setSession({user:u,generation:g});
      } catch {
        if (guard.current(g)) setError("Sign-in not authorized, or access is not configured.");
      } finally {
        if (guard.current(g)) setBusy(false);
      }
    });
    return () => { guard.close(); unsubscribe(); };
  }, []);
  if (session) return <Dashboard key={session.generation + ":" + session.user.uid} user={session.user} />;
  return <main className="min-h-screen bg-[#0B1120] text-white flex items-center justify-center p-6"><section className="max-w-md bg-[#172033] rounded-xl p-8 space-y-4">
    <h1 className="text-2xl font-bold">Hauzral Investment Intelligence</h1>
    <p>Your private investment research workspace. Google sign-in is required.</p>
    {error && <p role="alert">{error}</p>}
    {busy ? <p>Checking sign-in…</p> : <button className="bg-emerald-600 px-4 py-2 rounded" onClick={async () => { try { await signInWithGoogle(); } catch { setError("Google sign-in cancelled or unavailable."); } }}>Sign in with Google</button>}
    {auth.currentUser && <button className="block underline" onClick={() => void logOut()}>Sign out</button>}
  </section></main>;
}

function Dashboard({user}: {user: User}) {
  const [routeInit] = useState(initialRoute);
  const [view, setView] = useState<ViewKey>(routeInit.view);
  const [researchTab, setResearchTab] = useState<ResearchTab>(routeInit.researchTab);
  const [portfolioTab, setPortfolioTab] = useState<PortfolioTab>("holdings");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [dark, setDark] = useState<boolean>(getInitialDark);

  const authReady = true;
  const [authError, setAuthError] = useState<string | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [watchlist, setWatchlist] = useState<Set<string>>(new Set());
  const [financials, setFinancials] = useState<FinancialRecord[]>([]);
  const [statements, setStatements] = useState<CompanyStatement[]>([]);
  const [flows, setFlows] = useState<ProjectFlow[]>([]);

  const [prefillHoldingTicker, setPrefillHoldingTicker] = useState("");
  const [prefillResearch, setPrefillResearch] = useState<{ ticker: string; year: string }>({
    ticker: "",
    year: "",
  });
  const [selectedTechTicker, setSelectedTechTicker] = useState("SCOM");
  const [selectedAITicker, setSelectedAITicker] = useState("SCOM");

  const marketQuery = useQuery({
    queryKey: ["nse-market", user.uid],
    queryFn: fetchMarketQuotes,
    staleTime: 15 * 60 * 1000,
    retry: false,
  });

  const quotes = marketQuery.data?.quotes ?? [];
  const fetchedAt = marketQuery.data?.fetched_at ?? null;
  const marketLoading = marketQuery.isPending || marketQuery.isFetching;
  const marketError = marketQuery.error instanceof Error ? marketQuery.error.message : null;

  useEffect(() => {
    const root = document.documentElement;
    if (dark) {
      root.classList.add("dark");
      window.localStorage.setItem("hauzral-theme", "dark");
    } else {
      root.classList.remove("dark");
      window.localStorage.setItem("hauzral-theme", "light");
    }
  }, [dark]);

  useEffect(() => {
    const onPop = () => {
      const next = initialRoute();
      setView(next.view);
      setResearchTab(next.researchTab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const reloadUserData = useCallback(async (uid: string) => {
    if (auth.currentUser?.uid !== uid) return;
    setDataLoading(true);
    try {
      const data = await loadAccountData(uid);
      if (auth.currentUser?.uid !== uid) return;
      setHoldings(data.holdings);
      setWatchlist(data.watchlist);
      setFinancials(data.financials);
      setStatements(data.statements);
      setFlows(data.flows);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not load account data.");
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        await syncUserProfile(user);
        if (active && auth.currentUser === user) await reloadUserData(user.uid);
      } catch { if (active) setAuthError("Could not load private account data."); }
    })();
    return () => { active = false; };
  }, [reloadUserData, user]);

  async function handleSignIn() {
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sign-in cancelled or failed.";
      if (!msg.includes("popup-closed-by-user")) {
        setAuthError(msg);
      }
    }
  }

  async function handleSignOut() {
    setAuthError(null);
    await logOut();
  }

  function navigate(next: ViewKey, options?: { researchTab?: ResearchTab; portfolioTab?: PortfolioTab }) {
    setView(next);
    if (options?.researchTab) setResearchTab(options.researchTab);
    if (options?.portfolioTab) setPortfolioTab(options.portfolioTab);
    setMobileMenuOpen(false);
    const targetPath =
      next === "research" && (options?.researchTab ?? researchTab) === "deep" ? "/deep" : "/";
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === view) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0B1120] dark:text-[#F8FAFC]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#172033]">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-slate-200 dark:border-slate-800/90">
          <div className="w-7 h-7 rounded-md bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <span className="text-xs font-bold tracking-tight text-emerald-600 dark:text-[#10B981]">
              HI
            </span>
          </div>
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate("overview");
            }}
            className="min-w-0 leading-tight"
          >
            <span className="block text-sm font-bold tracking-tight text-[#0B1120] dark:text-[#F8FAFC] whitespace-nowrap">
              HAUZRAL INVEST
            </span>
            <span className="block text-[10px] uppercase tracking-[0.12em] text-[#D4AF37] whitespace-nowrap">
              Investment Intelligence
            </span>
          </a>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                {group}
              </div>
              {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                const Icon = item.icon;
                const active = view === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      active
                        ? "bg-emerald-500/12 text-emerald-700 dark:bg-[#10B981]/15 dark:text-[#10B981]"
                        : "text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-[#0B1120]/50 hover:text-[#0B1120] dark:hover:text-[#F8FAFC]"
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-slate-800/90 text-xs text-slate-500 dark:text-slate-400">
          {user ? (
            <div className="space-y-1">
              <div className="font-medium text-[#0B1120] dark:text-[#F8FAFC] truncate">
                {user.displayName || "Signed in"}
              </div>
              <div className="truncate">{user.email}</div>
              <div className="text-emerald-600 dark:text-[#10B981]">Cloud sync active</div>
            </div>
          ) : (
            <div>Sign in with Google to save private holdings and research across devices.</div>
          )}
        </div>
      </aside>

      {/* Mobile navigation drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#0B1120]/70 flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-68 max-w-[85vw] bg-white dark:bg-[#172033] h-full border-r border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3 overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-sm font-bold text-[#0B1120] dark:text-[#F8FAFC]">
                  HAUZRAL INVEST
                </div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#D4AF37]">
                  Investment Intelligence
                </div>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="space-y-4">
              {NAV_GROUPS.map((group) => (
                <div key={group} className="space-y-1">
                  <div className="px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">
                    {group}
                  </div>
                  {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
                    const Icon = item.icon;
                    const active = view === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className={`w-full flex items-center gap-3 px-3 py-2 text-sm font-medium rounded-md cursor-pointer ${
                          active
                            ? "bg-emerald-500/12 text-emerald-700 dark:bg-[#10B981]/15 dark:text-[#10B981]"
                            : "text-slate-600 dark:text-slate-400"
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </nav>
          </div>
        </div>
      )}

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#172033] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">Hauzral Invest / </span>
              <span className="font-semibold text-[#0B1120] dark:text-[#F8FAFC]">
                {activeNav.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
              onClick={() => setDark((d) => !d)}
              className="p-2 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#0B1120]/60 transition-colors cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {!authReady ? (
              <div className="h-9 w-28 rounded-md bg-slate-200 dark:bg-slate-800 animate-pulse" />
            ) : user ? (
              <div className="flex items-center gap-2">
                {user.photoURL && (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || "Account avatar"}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 object-cover hidden sm:block"
                  />
                )}
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0B1120]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignIn()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8 max-w-7xl w-full mx-auto space-y-6">
          {authError && (
            <div
              role="alert"
              className="rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="text-xs font-medium underline cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {dataLoading && (
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Syncing your private account records…
            </div>
          )}

          {view === "overview" && (
            <OverviewView
              quotes={quotes}
              fetchedAt={fetchedAt}
              marketError={marketError}
              holdings={holdings}
              watchlist={watchlist}
              financials={financials}
              flows={flows}
              isSignedIn={Boolean(user)}
              onNavigate={(next) => navigate(next)}
              onInspectTicker={(ticker) => {
                setSelectedTechTicker(ticker);
                navigate("technicals");
              }}
              onRequireSignIn={() => void handleSignIn()}
            />
          )}

          {view === "market" && (
            <MarketView
              quotes={quotes}
              fetchedAt={fetchedAt}
              marketLoading={marketLoading}
              marketError={marketError}
              onRefreshMarket={() => {
                void marketQuery.refetch();
              }}
              watchlist={watchlist}
              isSignedIn={Boolean(user)}
              onRequireSignIn={() => void handleSignIn()}
              onToggleWatchlist={async (ticker) => {
                if (!user) return;
                const starred = watchlist.has(ticker);
                await toggleWatchlist(user.uid, ticker, starred);
                setWatchlist((prev) => {
                  const next = new Set(prev);
                  if (starred) next.delete(ticker);
                  else next.add(ticker);
                  return next;
                });
              }}
              onQuickAddHolding={(ticker) => {
                setPrefillHoldingTicker(ticker);
                navigate("portfolio", { portfolioTab: "holdings" });
              }}
            />
          )}

          {view === "screener" && (
            <ScreenerView
              quotes={quotes}
              financials={financials}
              watchlist={watchlist}
              onInspectTechnical={(ticker) => {
                setSelectedTechTicker(ticker);
                navigate("technicals");
              }}
              onInspectAI={(ticker) => {
                setSelectedAITicker(ticker);
                navigate("ai");
              }}
            />
          )}

          {view === "research" && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto">
                {(
                  [
                    { id: "reports", label: "Annual Reports" },
                    { id: "deep", label: "Deep Dive" },
                    { id: "valuation", label: "Valuation Estimator" },
                  ] as Array<{ id: ResearchTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => navigate("research", { researchTab: tab.id })}
                    className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      researchTab === tab.id
                        ? "bg-[#10B981]/15 text-emerald-700 dark:text-[#10B981]"
                        : "text-slate-600 dark:text-slate-400 hover:text-[#0B1120] dark:hover:text-[#F8FAFC]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {researchTab === "reports" && (
                <ResearchView
                  key={`${prefillResearch.ticker}-${prefillResearch.year}`}
                  financials={financials}
                  quotes={quotes}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={() => void handleSignIn()}
                  prefillTicker={prefillResearch.ticker}
                  prefillYear={prefillResearch.year}
                  onSaveFinancial={async (input) => {
                    if (!user) return;
                    await saveFinancialRecord(user.uid, input);
                    await reloadUserData(user.uid);
                  }}
                  onDeleteFinancial={async (id) => {
                    if (!user) return;
                    await deleteFinancialRecord(user.uid, id);
                    await reloadUserData(user.uid);
                  }}
                />
              )}

              {researchTab === "deep" && (
                <DeepDiveView
                  statements={statements}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={() => void handleSignIn()}
                  onSaveStatement={async (input) => {
                    if (!user) return;
                    await saveCompanyStatement(user.uid, input);
                    await reloadUserData(user.uid);
                  }}
                  onDeleteStatement={async (id) => {
                    if (!user) return;
                    await deleteCompanyStatement(user.uid, id);
                    await reloadUserData(user.uid);
                  }}
                />
              )}

              {researchTab === "valuation" && (
                <CalculatorView quotes={quotes} financials={financials} />
              )}
            </div>
          )}

          {view === "technicals" && (
            <TechnicalView
              key={selectedTechTicker}
              quotes={quotes}
              dark={dark}
              initialTicker={selectedTechTicker}
            />
          )}

          {view === "ai" && (
            <AIResearchView
              key={selectedAITicker}
              quotes={quotes}
              holdings={holdings}
              financials={financials}
              statements={statements}
              initialTicker={selectedAITicker}
            />
          )}

          {view === "portfolio" && (
            <div className="space-y-6">
              <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 overflow-x-auto">
                {(
                  [
                    { id: "holdings", label: "Holdings & Reminders" },
                    { id: "pe", label: "Private Equity" },
                  ] as Array<{ id: PortfolioTab; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => navigate("portfolio", { portfolioTab: tab.id })}
                    className={`px-3.5 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      portfolioTab === tab.id
                        ? "bg-[#10B981]/15 text-emerald-700 dark:text-[#10B981]"
                        : "text-slate-600 dark:text-slate-400 hover:text-[#0B1120] dark:hover:text-[#F8FAFC]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {portfolioTab === "holdings" && (
                <PortfolioView
                  key={prefillHoldingTicker}
                  holdings={holdings}
                  quotes={quotes}
                  financials={financials}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={() => void handleSignIn()}
                  initialTicker={prefillHoldingTicker}
                  onSaveHolding={async (input) => {
                    if (!user) return;
                    await saveHolding(user.uid, input);
                    await reloadUserData(user.uid);
                  }}
                  onDeleteHolding={async (ticker) => {
                    if (!user) return;
                    await deleteHolding(user.uid, ticker);
                    await reloadUserData(user.uid);
                  }}
                  onPrefillResearch={(ticker, yr) => {
                    setPrefillResearch({ ticker, year: String(yr) });
                    navigate("research", { researchTab: "reports" });
                  }}
                />
              )}

              {portfolioTab === "pe" && (
                <PrivateEquityView
                  flows={flows}
                  isSignedIn={Boolean(user)}
                  onRequireSignIn={() => void handleSignIn()}
                  onAddFlow={async (input) => {
                    if (!user) return;
                    await addProjectFlow(user.uid, input);
                    await reloadUserData(user.uid);
                  }}
                  onDeleteFlow={async (id) => {
                    if (!user) return;
                    await deleteProjectFlow(user.uid, id);
                    await reloadUserData(user.uid);
                  }}
                />
              )}
            </div>
          )}

          {view === "risk" && (
            <RiskView
              holdings={holdings}
              quotes={quotes}
              financials={financials}
              statements={statements}
            />
          )}

          {view === "backtest" && <BacktestView quotes={quotes} />}

          {view === "paper" && <PaperTradingView quotes={quotes} />}

          {view === "calendar" && <CalendarView />}

          {view === "settings" && (
            <SettingsView
              user={user}
              dark={dark}
              onToggleTheme={() => setDark((d) => !d)}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              holdings={holdings}
              watchlist={watchlist}
              financials={financials}
              statements={statements}
              flows={flows}
            />
          )}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-white/95 dark:bg-[#172033]/95 backdrop-blur border-t border-slate-200 dark:border-slate-800 grid grid-cols-5"
      >
        {MOBILE_BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = view === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                active
                  ? "text-emerald-600 dark:text-[#10B981]"
                  : "text-slate-500 dark:text-slate-400"
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
export default App;
