import { TICKER_META_MAP, type CompanyAnalysis, type CompanyStatement, type ComputedYearMetric, type ProjectFlow, type ProjectSummary, type SegmentSlice } from "../types.ts";

const PUBLISH_MONTHS = 4;

export function fmtNum(value: number | null | undefined, maxDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "n/a";
  }
  return value.toLocaleString("en-KE", { maximumFractionDigits: maxDigits });
}

export function fmtKES(value: number | null | undefined, maxDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "n/a";
  }
  return `KES ${fmtNum(value, maxDigits)}`;
}

export function fmtPct(value: number | null | undefined, maxDigits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "n/a";
  }
  return `${fmtNum(value, maxDigits)}%`;
}

export function fmtCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "n/a";
  }
  return new Intl.NumberFormat("en-KE", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
}

export function sanitizeRecordId(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
}

export function dueMonth(ticker: string): number {
  const yearEnd = TICKER_META_MAP.get(ticker)?.yearEndMonth ?? 12;
  return ((yearEnd + PUBLISH_MONTHS - 1) % 12) + 1;
}

export function expectedYear(ticker: string, today = new Date()): number {
  const yearEnd = TICKER_META_MAP.get(ticker)?.yearEndMonth ?? 12;
  const m = yearEnd + PUBLISH_MONTHS;
  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth() + 1;
  let y = currentYear;
  while (y * 12 + m >= currentYear * 12 + currentMonth) {
    y -= 1;
  }
  return y;
}

export function xirr(cf: Array<[number, number]>): number | null {
  if (cf.length === 0) return null;
  if (!cf.some(([, a]) => a < 0) || !cf.some(([, a]) => a > 0)) return null;
  const start = Math.min(...cf.map(([d]) => d));
  const end = Math.max(...cf.map(([d]) => d));
  if (end === start) return null;

  const msPerDay = 86_400_000;
  const npv = (rate: number): number =>
    cf.reduce((sum, [d, a]) => sum + a / Math.pow(1 + rate, (d - start) / msPerDay / 365), 0);

  let lo = -0.99;
  let hi = 10.0;
  if (npv(lo) * npv(hi) > 0) return null;

  let mid = 0;
  for (let i = 0; i < 100; i += 1) {
    mid = (lo + hi) / 2;
    if (npv(lo) * npv(mid) > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return mid * 100;
}

export function computeAnalysis(company: string, statements: CompanyStatement[]): CompanyAnalysis | null {
  const rows = [...statements]
    .filter((s) => s.company.trim().toUpperCase() === company.trim().toUpperCase())
    .sort((a, b) => a.year - b.year);

  if (rows.length === 0) return null;

  const years: ComputedYearMetric[] = [];
  let prev: CompanyStatement | null = null;

  for (const s of rows) {
    const equity = s.assets - s.liabilities;
    const freeCash = s.operatingCash - s.capex;
    const metric: ComputedYearMetric = {
      year: s.year,
      revenue: s.revenue,
      grossProfit: s.grossProfit,
      netIncome: s.netIncome,
      operatingCash: s.operatingCash,
      capex: s.capex,
      freeCash,
      equity,
      assets: s.assets,
      liabilities: s.liabilities,
      netMargin: (s.netIncome / s.revenue) * 100,
      grossMargin: s.grossProfit === null ? null : (s.grossProfit / s.revenue) * 100,
      fcfMargin: (freeCash / s.revenue) * 100,
      leverage: equity > 0 ? s.liabilities / equity : null,
      revenueGrowth:
        prev && prev.year === s.year - 1 && prev.revenue
          ? ((s.revenue - prev.revenue) / Math.abs(prev.revenue)) * 100
          : null,
      netIncomeGrowth:
        prev && prev.year === s.year - 1 && prev.netIncome
          ? ((s.netIncome - prev.netIncome) / Math.abs(prev.netIncome)) * 100
          : null,
      operatingCashGrowth:
        prev && prev.year === s.year - 1 && prev.operatingCash
          ? ((s.operatingCash - prev.operatingCash) / Math.abs(prev.operatingCash)) * 100
          : null,
    };
    years.push(metric);
    prev = s;
  }

  const lastThree = years.slice(-3);
  const gm = lastThree.map((m) => m.grossMargin).filter((v): v is number => v !== null);

  let moat: string;
  if (gm.length < 3 || years[years.length - 1].year - years[years.length - 3].year !== 2) {
    moat = "Need gross margin for 3 consecutive years (banks usually do not report it).";
  } else if (gm[gm.length - 1] - gm[0] > 1) {
    moat = "Gross margin is trending up: possible pricing power. Confirm costs did not simply decline.";
  } else if (gm[0] - gm[gm.length - 1] > 1) {
    moat = "Gross margin is trending down: check for competition, price cuts, or rising input costs.";
  } else {
    moat = "Gross margin is broadly stable (within 1 percentage point).";
  }

  const last = rows[rows.length - 1];
  const segments: SegmentSlice[] = [];
  for (const item of last.segments.split(";")) {
    const eqIdx = item.indexOf("=");
    if (eqIdx === -1) continue;
    const name = item.slice(0, eqIdx).trim();
    const rawVal = item.slice(eqIdx + 1).replaceAll(",", "").trim();
    if (!name || !rawVal) continue;
    const amount = Number(rawVal);
    if (Number.isFinite(amount)) {
      segments.push({ name, amount, share: (amount / last.revenue) * 100 });
    }
  }

  return {
    company: last.company,
    years,
    moat,
    segments,
    business: last.business,
    recurringPct: last.recurringPct,
    retentionPct: last.retentionPct,
  };
}

export function groupProjects(flows: ProjectFlow[]): ProjectSummary[] {
  const sorted = [...flows].sort((a, b) => a.day.localeCompare(b.day) || a.id.localeCompare(b.id));
  const groups = new Map<string, ProjectFlow[]>();
  for (const flow of sorted) {
    const list = groups.get(flow.project);
    if (list) list.push(flow);
    else groups.set(flow.project, [flow]);
  }

  return Array.from(groups.entries()).map(([project, items]) => {
    const sown = items.filter((x) => x.kind === "sowing").reduce((s, x) => s + x.amount, 0);
    const harvested = items.filter((x) => x.kind === "harvest").reduce((s, x) => s + x.amount, 0);
    const values = items.filter((x) => x.kind === "value");
    const nav = values.length > 0 ? values[values.length - 1] : null;
    const value = nav ? nav.amount : 0;

    const cf: Array<[number, number]> = items
      .filter((x) => x.kind !== "value")
      .map((x) => [Date.parse(`${x.day}T00:00:00Z`), x.kind === "sowing" ? -x.amount : x.amount]);
    if (nav) {
      cf.push([Date.parse(`${nav.day}T00:00:00Z`), nav.amount]);
    }

    return {
      project,
      sown,
      harvested,
      value,
      multiple: sown > 0 ? (harvested + value) / sown : null,
      irr: xirr(cf),
      flows: items,
    };
  });
}

export function downloadCSV(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const content = [headers, ...rows]
    .map((row) =>
      row
        .map((cell) => `"${String(cell ?? "").replace(/"/g, '""')}"`)
        .join(",")
    )
    .join("\n");
  const blob = new Blob([content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
