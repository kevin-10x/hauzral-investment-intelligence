export type ViewKey =
  | "overview"
  | "market"
  | "screener"
  | "research"
  | "technicals"
  | "ai"
  | "portfolio"
  | "risk"
  | "backtest"
  | "paper"
  | "calendar"
  | "settings";

export type Sector = "All" | "Banking" | "Telecom & Tech" | "Consumer & Energy" | "Investment & Insurance";

export interface TickerMeta {
  ticker: string;
  name: string;
  sector: Exclude<Sector, "All">;
  yearEndMonth: number;
}

export const TRACKED_TICKERS: TickerMeta[] = [
  { ticker: "SCOM", name: "Safaricom PLC", sector: "Telecom & Tech", yearEndMonth: 3 },
  { ticker: "EQTY", name: "Equity Group Holdings", sector: "Banking", yearEndMonth: 12 },
  { ticker: "KCB", name: "KCB Group PLC", sector: "Banking", yearEndMonth: 12 },
  { ticker: "COOP", name: "Co-operative Bank of Kenya", sector: "Banking", yearEndMonth: 12 },
  { ticker: "EABL", name: "East African Breweries", sector: "Consumer & Energy", yearEndMonth: 6 },
  { ticker: "ABSA", name: "ABSA Bank Kenya", sector: "Banking", yearEndMonth: 12 },
  { ticker: "NCBA", name: "NCBA Group PLC", sector: "Banking", yearEndMonth: 12 },
  { ticker: "SCBK", name: "Standard Chartered Kenya", sector: "Banking", yearEndMonth: 12 },
  { ticker: "KEGN", name: "KenGen PLC", sector: "Consumer & Energy", yearEndMonth: 6 },
  { ticker: "KPLC", name: "Kenya Power & Lighting", sector: "Consumer & Energy", yearEndMonth: 6 },
  { ticker: "BAT", name: "BAT Kenya PLC", sector: "Consumer & Energy", yearEndMonth: 12 },
  { ticker: "SBIC", name: "Stanbic Holdings", sector: "Banking", yearEndMonth: 12 },
  { ticker: "IMH", name: "I&M Group PLC", sector: "Banking", yearEndMonth: 12 },
  { ticker: "DTK", name: "Diamond Trust Bank", sector: "Banking", yearEndMonth: 12 },
  { ticker: "JUB", name: "Jubilee Holdings", sector: "Investment & Insurance", yearEndMonth: 12 },
  { ticker: "CTUM", name: "Centum Investment", sector: "Investment & Insurance", yearEndMonth: 3 },
];

export const TICKER_META_MAP = new Map<string, TickerMeta>(
  TRACKED_TICKERS.map((m) => [m.ticker, m])
);

export const TICKER_REGEX = /^[A-Z]{2,10}$/;
export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export interface Quote {
  ticker: string;
  company?: string;
  price: number;
  change_percent?: number | null;
  volume?: number | null;
  pe_ratio?: number | null;
  market_cap?: number | null;
}

export interface Holding {
  ticker: string;
  shares: number;
  cost: number;
  targetPrice?: number | null;
  note?: string;
}

export interface FinancialRecord {
  id: string;
  ticker: string;
  year: number;
  eps: number;
  bvps: number;
  dps: number;
  source: string;
}

export interface CompanyStatement {
  id: string;
  company: string;
  year: number;
  business: string;
  segments: string;
  recurringPct: number | null;
  retentionPct: number | null;
  revenue: number;
  grossProfit: number | null;
  netIncome: number;
  operatingCash: number;
  capex: number;
  assets: number;
  liabilities: number;
}

export type FlowKind = "sowing" | "harvest" | "value";

export interface ProjectFlow {
  id: string;
  project: string;
  day: string;
  kind: FlowKind;
  amount: number;
  note?: string;
}

export interface ComputedYearMetric {
  year: number;
  revenue: number;
  grossProfit: number | null;
  netIncome: number;
  operatingCash: number;
  capex: number;
  freeCash: number;
  equity: number;
  assets: number;
  liabilities: number;
  netMargin: number;
  grossMargin: number | null;
  fcfMargin: number;
  leverage: number | null;
  revenueGrowth: number | null;
  netIncomeGrowth: number | null;
  operatingCashGrowth: number | null;
}

export interface SegmentSlice {
  name: string;
  amount: number;
  share: number;
}

export interface CompanyAnalysis {
  company: string;
  years: ComputedYearMetric[];
  moat: string;
  segments: SegmentSlice[];
  business: string;
  recurringPct: number | null;
  retentionPct: number | null;
}

export interface ProjectSummary {
  project: string;
  sown: number;
  harvested: number;
  value: number;
  multiple: number | null;
  irr: number | null;
  flows: ProjectFlow[];
}
