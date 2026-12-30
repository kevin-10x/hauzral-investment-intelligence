import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const BASE_URL = "https://api.oanor.com/nairobi-stock-api/v1/quote";
const TICKERS = [
  "SCOM",
  "EQTY",
  "KCB",
  "COOP",
  "EABL",
  "ABSA",
  "NCBA",
  "SCBK",
  "KEGN",
  "KPLC",
  "BAT",
  "SBIC",
  "IMH",
  "DTK",
  "JUB",
  "CTUM",
] as const;

const YEAR_END: Record<string, number> = {
  SCOM: 3,
  CTUM: 3,
  EABL: 6,
  KEGN: 6,
  KPLC: 6,
};
const PUBLISH_MONTHS = 4;

const CACHE_SECONDS = Number.parseInt(process.env.CACHE_SECONDS || "900", 10) || 900;
const PORT = Number.parseInt(process.env.PORT || "3000", 10) || 3000;
const HOST = "0.0.0.0";

interface Quote {
  ticker: string;
  company?: string;
  price: number;
  change_percent?: number | null;
  volume?: number | null;
  pe_ratio?: number | null;
  market_cap?: number | null;
  [key: string]: unknown;
}

interface PricePoint {
  day: string;
  price: number;
  volume: number | null;
}

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const priceHistory = new Map<string, Map<string, PricePoint>>();
const cache: { at: number; quotes: Quote[] } = {
  at: 0,
  quotes: [],
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new HttpError(
      503,
      "GEMINI_API_KEY is not configured. Check your key in Settings > Secrets."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function decodeBasicAuth(header: string | undefined): { user: string; pass: string } | null {
  if (!header) return null;
  const idx = header.indexOf(" ");
  if (idx === -1) return null;
  const scheme = header.slice(0, idx);
  const token = header.slice(idx + 1).trim();
  if (scheme.toLowerCase() !== "basic" || !token) return null;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(token) || token.length % 4 !== 0) return null;
  const decoded = Buffer.from(token, "base64").toString("utf8");
  const colonIdx = decoded.indexOf(":");
  if (colonIdx === -1) return null;
  return { user: decoded.slice(0, colonIdx), pass: decoded.slice(colonIdx + 1) };
}

function recordPrices(quotes: Quote[]): void {
  const day = new Date().toISOString().slice(0, 10);
  for (const q of quotes) {
    if (typeof q.ticker !== "string" || typeof q.price !== "number") continue;
    let map = priceHistory.get(q.ticker);
    if (!map) {
      map = new Map();
      priceHistory.set(q.ticker, map);
    }
    map.set(day, {
      day,
      price: q.price,
      volume: typeof q.volume === "number" ? q.volume : null,
    });
  }
}

async function fetchQuotes(): Promise<Quote[]> {
  const nowSec = Date.now() / 1000;
  if (cache.quotes.length > 0 && nowSec - cache.at < CACHE_SECONDS) {
    return cache.quotes;
  }
  const apiKey = process.env.OANOR_API_KEY;
  if (!apiKey) {
    throw new HttpError(503, "Set OANOR_API_KEY in Settings > Secrets to load live NSE quotes.");
  }
  const url = `${BASE_URL}?codes=${encodeURIComponent(TICKERS.join(","))}`;
  let payload: unknown;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const response = await fetch(url, {
        headers: { "x-oanor-key": apiKey },
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      payload = await response.json();
    } finally {
      clearTimeout(timer);
    }
  } catch {
    throw new HttpError(502, "Market data provider unavailable.");
  }

  const list = (payload as { data?: { quotes?: unknown } })?.data?.quotes;
  if (!Array.isArray(list)) {
    throw new HttpError(502, "Market data provider unavailable.");
  }
  const quotes = list as Quote[];
  cache.at = Date.now() / 1000;
  cache.quotes = quotes;
  recordPrices(quotes);
  return quotes;
}

function dueMonth(ticker: string): number {
  return ((YEAR_END[ticker] ?? 12) + PUBLISH_MONTHS - 1) % 12 + 1;
}

function expectedYear(ticker: string, today: Date): number {
  const m = (YEAR_END[ticker] ?? 12) + PUBLISH_MONTHS;
  const currentYear = today.getUTCFullYear();
  const currentMonth = today.getUTCMonth() + 1;
  let y = currentYear;
  while (y * 12 + m >= currentYear * 12 + currentMonth) {
    y -= 1;
  }
  return y;
}

function formatIcsDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: "12mb" }));

  // Optional shared password gate only when APP_PASSWORD is explicitly configured.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const password = process.env.APP_PASSWORD;
    if (password && req.path !== "/health") {
      const creds = decodeBasicAuth(req.headers.authorization);
      const given = creds ? creds.pass : "";
      if (!safeEqualText(given, password)) {
        res.setHeader("WWW-Authenticate", "Basic");
        res.status(401).type("text/plain").send("Password required");
        return;
      }
    }
    next();
  });

  app.get("/health", (_req: Request, res: Response) => {
    res.json({ status: "ok" });
  });

  app.get("/api/market", async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const quotes = await fetchQuotes();
      res.json({ fetched_at: cache.at, quotes });
    } catch (err) {
      next(err);
    }
  });

  app.get("/api/history/:ticker", (req: Request, res: Response) => {
    const ticker = String(req.params.ticker || "").toUpperCase();
    const map = priceHistory.get(ticker);
    const rows = map ? Array.from(map.values()).sort((a, b) => a.day.localeCompare(b.day)) : [];
    res.json(rows.map((p) => ({ day: p.day, price: p.price, volume: p.volume })));
  });

  app.get("/api/reminders", (_req: Request, res: Response) => {
    const today = new Date();
    const reminders = TICKERS.map((ticker) => ({
      ticker,
      due: expectedYear(ticker, today),
      dueMonth: dueMonth(ticker),
    }));
    res.json(reminders);
  });

  app.get("/reminders.ics", (_req: Request, res: Response) => {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const stamp = formatIcsDate(today);
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hauzral//Invest//EN"];

    for (const ticker of TICKERS) {
      const month = dueMonth(ticker);
      const candidate = new Date(Date.UTC(today.getUTCFullYear(), month - 1, 1));
      const startYear = candidate < today ? today.getUTCFullYear() + 1 : today.getUTCFullYear();
      const start = new Date(Date.UTC(startYear, month - 1, 1));
      lines.push(
        "BEGIN:VEVENT",
        `UID:report-${ticker}@hauzral`,
        `DTSTAMP:${stamp}T000000Z`,
        `DTSTART;VALUE=DATE:${formatIcsDate(start)}`,
        "RRULE:FREQ=YEARLY",
        `SUMMARY:Download ${ticker} annual report`,
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:Download ${ticker} annual report`,
        "TRIGGER:PT9H",
        "END:VALARM",
        "END:VEVENT"
      );
    }
    lines.push("END:VCALENDAR");
    res.setHeader("Content-Disposition", "attachment; filename=hauzral-reports.ics");
    res.type("text/calendar").send(`${lines.join("\r\n")}\r\n`);
  });

  // Server-side Gemini AI Research endpoint using the Interactions API
  app.post("/api/ai/research", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const ticker = typeof body.ticker === "string" ? body.ticker.trim().toUpperCase().slice(0, 12) : "";
      const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 3000) : "";
      const context = typeof body.context === "string" ? body.context.trim().slice(0, 8000) : "";

      if (!prompt) {
        throw new HttpError(400, "Enter a research question to analyze.");
      }

      const ai = getGeminiClient();
      const systemInstruction =
        "You are an institutional equity research analyst covering the Nairobi Securities Exchange (NSE) and Kenyan macroeconomics for Hauzral Investment Intelligence. " +
        "Write concise, structured, objective investment research in clear plain prose with short headings and bullet points. " +
        "Always note when figures come from user-provided statements versus general background knowledge, avoid inventing exact live share prices or unverified earnings numbers, " +
        "and include a brief reminder that your memo is educational research rather than licensed financial advice.";

      const fullInput = [
        ticker ? `Company / Ticker focus: ${ticker}` : "Focus: Nairobi Securities Exchange / Kenya equities",
        context ? `\nUser-provided data & portfolio context:\n${context}` : "",
        `\nResearch question:\n${prompt}`,
      ]
        .filter(Boolean)
        .join("\n");

      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: fullInput,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: "low",
        },
        store: false,
      });

      const analysis = interaction.output_text?.trim();
      if (!analysis) {
        throw new HttpError(502, "No research response was returned. Please try again.");
      }

      res.json({
        analysis,
        model: "gemini-helium",
        generatedAt: new Date().toISOString(),
      });
    } catch (err) {
      if (err instanceof HttpError) {
        next(err);
        return;
      }
      const message = err instanceof Error ? err.message : "AI research service unavailable.";
      if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED")) {
        next(
          new HttpError(
            502,
            "Please check your Gemini API key in Settings > Secrets and try again."
          )
        );
        return;
      }
      if (message.includes("RESOURCE_EXHAUSTED")) {
        next(
          new HttpError(
            429,
            "Gemini API quota reached. Please try again shortly or upgrade your key in Settings > Secrets."
          )
        );
        return;
      }
      next(new HttpError(502, message));
    }
  });

  // Server-side automatic extraction for Annual Reports & Deep Dive statements
  app.post("/api/ai/extract-financials", async (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const mode = body.mode === "deep" ? "deep" : "research";
      const ticker =
        typeof body.ticker === "string"
          ? body.ticker.trim().toUpperCase().replace(/[^A-Z0-9 .&-]/g, "").slice(0, 64)
          : "";
      const yearNum =
        typeof body.year === "number"
          ? Math.trunc(body.year)
          : typeof body.year === "string" && /^\d{4}$/.test(body.year.trim())
            ? Number.parseInt(body.year.trim(), 10)
            : null;
      const rawText = typeof body.rawText === "string" ? body.rawText.trim().slice(0, 40000) : "";

      const docInput = body.document as { mimeType?: unknown; data?: unknown } | undefined;
      const ALLOWED_MIME = new Set([
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/webp",
        "text/plain",
      ]);
      const hasDoc =
        docInput &&
        typeof docInput.mimeType === "string" &&
        ALLOWED_MIME.has(docInput.mimeType) &&
        typeof docInput.data === "string" &&
        docInput.data.length > 0 &&
        docInput.data.length <= 10_000_000;

      if (!ticker && !rawText && !hasDoc) {
        throw new HttpError(
          400,
          "Provide a ticker/company or attach an annual report excerpt to extract."
        );
      }

      const ai = getGeminiClient();

      const researchSchema = {
        type: "object",
        properties: {
          ticker: { type: "string", description: "NSE ticker symbol in uppercase" },
          year: { type: "integer", description: "Fiscal year of the audited figures" },
          eps: { type: ["number", "null"], description: "Basic Earnings Per Share in KES" },
          bvps: { type: ["number", "null"], description: "Book Value (Net Asset Value) Per Share in KES" },
          dps: { type: ["number", "null"], description: "Total Dividend Per Share declared for the year in KES" },
          source: { type: "string", description: "Concise source citation (report title, year, page or URL host)" },
          notes: { type: "string", description: "Brief note on any missing figures or unit assumptions" },
        },
        required: ["ticker", "year", "eps", "bvps", "dps", "source"],
      };

      const deepSchema = {
        type: "object",
        properties: {
          company: { type: "string", description: "Ticker or short company name" },
          year: { type: "integer", description: "Fiscal year" },
          currencyUnit: { type: "string", description: "e.g. KES millions or KES billions" },
          business: { type: "string", description: "Concise 2-sentence business model & moat summary" },
          segments: {
            type: "string",
            description: "Semicolon-separated revenue segments in Name=Amount format using the same unit",
          },
          recurringPct: { type: ["number", "null"], description: "Estimated recurring revenue % (0-100) if disclosed" },
          retentionPct: { type: ["number", "null"], description: "Net revenue retention % if disclosed" },
          revenue: { type: ["number", "null"], description: "Total revenue / operating income" },
          grossProfit: { type: ["number", "null"], description: "Gross profit (null if not reported, e.g. banks)" },
          netIncome: { type: ["number", "null"], description: "Profit after tax / net income" },
          operatingCash: { type: ["number", "null"], description: "Net cash generated from operating activities" },
          capex: { type: ["number", "null"], description: "Capital expenditure (positive number)" },
          assets: { type: ["number", "null"], description: "Total assets" },
          liabilities: { type: ["number", "null"], description: "Total liabilities" },
          source: { type: "string", description: "Concise source citation" },
          notes: { type: "string", description: "Brief note on missing figures or unit normalization" },
        },
        required: [
          "company",
          "year",
          "revenue",
          "netIncome",
          "operatingCash",
          "capex",
          "assets",
          "liabilities",
          "source",
        ],
      };

      const useSearch = !rawText && !hasDoc;
      const targetYearText = yearNum ? `fiscal year ${yearNum}` : "the most recent audited fiscal year";
      const systemInstruction =
        "You are an institutional financial data extraction engine for the Nairobi Securities Exchange (NSE). " +
        "Return ONLY verified audited figures found in the provided document/text or web search results. " +
        "Never guess or invent numbers—if a metric cannot be verified, set it to null. " +
        "Keep every monetary figure in consistent units (prefer KES millions for statement totals, and exact KES for per-share EPS/BVPS/DPS). " +
        "Return strictly a single valid JSON object with no surrounding commentary.";

      const promptText =
        mode === "research"
          ? `Extract audited per-share annual report figures in KES for ${ticker || "the company in the attachment"} (${targetYearText}). ` +
            `Return a JSON object matching keys: ticker, year (integer), eps (KES), bvps (KES), dps (KES total annual dividend), source (short report/source reference), notes (short verification note). Use null for any unverified number.`
          : `Extract audited annual financial statement figures for ${ticker || "the company in the attachment"} (${targetYearText}). ` +
            `Use one consistent unit (e.g. KES millions) for revenue, grossProfit, netIncome, operatingCash, capex (positive number), assets, liabilities, and segments (Name=Amount; Name2=Amount2). ` +
            `For banks where gross profit is not separately disclosed, set grossProfit to null and use total operating income as revenue. ` +
            `Return a JSON object matching keys: company, year (integer), currencyUnit, business, segments, recurringPct, retentionPct, revenue, grossProfit, netIncome, operatingCash, capex, assets, liabilities, source, notes. Use null for any unverified number.`;

      type ContentBlock =
        | { type: "text"; text: string }
        | { type: "document"; mime_type: string; data: string }
        | { type: "image"; mime_type: string; data: string };

      let inputPayload: string | ContentBlock[];
      if (hasDoc && docInput) {
        const mime = docInput.mimeType as string;
        const data = docInput.data as string;
        const blocks: ContentBlock[] = [];
        if (mime.startsWith("image/")) {
          blocks.push({ type: "image", mime_type: mime, data });
        } else if (mime === "text/plain") {
          const decoded = Buffer.from(data, "base64").toString("utf8").slice(0, 40000);
          blocks.push({ type: "text", text: `Uploaded report text:\n${decoded}` });
        } else {
          blocks.push({ type: "document", mime_type: mime, data });
        }
        if (rawText) {
          blocks.push({ type: "text", text: `Additional excerpt:\n${rawText}` });
        }
        blocks.push({ type: "text", text: promptText });
        inputPayload = blocks;
      } else if (rawText) {
        inputPayload = `${promptText}\n\nAnnual report text excerpt:\n${rawText}`;
      } else {
        inputPayload = `${promptText} Search official annual reports, NSE filings, and investor relations releases.`;
      }

      const interaction = await ai.interactions.create(
        useSearch
          ? {
              model: "gemini-helium",
              input: inputPayload,
              system_instruction: systemInstruction,
              tools: [{ type: "google_search" }],
              generation_config: { thinking_level: "low" },
              store: false,
            }
          : {
              model: "gemini-helium",
              input: inputPayload,
              system_instruction: systemInstruction,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: mode === "research" ? researchSchema : deepSchema,
              },
              generation_config: { thinking_level: "low" },
              store: false,
            }
      );

      // Extract grounded web citation URLs when google_search was used
      const citationsMap = new Map<string, { url: string; title?: string }>();
      for (const step of interaction.steps ?? []) {
        if (step.type === "model_output") {
          for (const block of step.content ?? []) {
            if (block.type === "text") {
              for (const ann of block.annotations ?? []) {
                if (
                  ann.type === "url_citation" &&
                  typeof ann.url === "string" &&
                  /^https?:\/\//i.test(ann.url) &&
                  !citationsMap.has(ann.url)
                ) {
                  citationsMap.set(ann.url, {
                    url: ann.url,
                    title: typeof ann.title === "string" ? ann.title : undefined,
                  });
                }
              }
            }
          }
        }
      }

      const rawOutput = interaction.output_text?.trim() ?? "";
      if (!rawOutput) {
        throw new HttpError(502, "No financial figures were returned. Try another year or attach a report excerpt.");
      }

      const cleaned = rawOutput
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(cleaned) as Record<string, unknown>;
      } catch {
        const start = cleaned.indexOf("{");
        const end = cleaned.lastIndexOf("}");
        if (start === -1 || end <= start) {
          throw new HttpError(502, "Could not parse extracted figures. Please try attaching a clearer excerpt.");
        }
        parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
      }

      const toNum = (v: unknown): number | null => {
        if (typeof v === "number" && Number.isFinite(v)) return v;
        if (typeof v === "string") {
          const n = Number(v.replace(/,/g, "").trim());
          if (v.trim() !== "" && Number.isFinite(n)) return n;
        }
        return null;
      };
      const toStr = (v: unknown, maxLen: number): string =>
        typeof v === "string" ? v.trim().slice(0, maxLen) : "";

      const citations = Array.from(citationsMap.values()).slice(0, 6);
      const fallbackSource =
        citations[0]?.title ||
        (citations[0]?.url ? new URL(citations[0].url).hostname : "") ||
        (hasDoc ? "Uploaded annual report" : rawText ? "Pasted report excerpt" : "Web search");

      if (mode === "research") {
        const extractedYear = toNum(parsed.year) ?? yearNum ?? new Date().getFullYear() - 1;
        res.json({
          mode: "research",
          data: {
            ticker: (toStr(parsed.ticker, 12) || ticker).toUpperCase(),
            year: Math.min(2100, Math.max(2000, Math.trunc(extractedYear))),
            eps: toNum(parsed.eps),
            bvps: toNum(parsed.bvps),
            dps: toNum(parsed.dps),
            source: toStr(parsed.source, 200) || fallbackSource,
            notes: toStr(parsed.notes, 400),
          },
          citations,
          grounded: useSearch,
        });
      } else {
        const extractedYear = toNum(parsed.year) ?? yearNum ?? new Date().getFullYear() - 1;
        res.json({
          mode: "deep",
          data: {
            company: (toStr(parsed.company, 64) || ticker).toUpperCase(),
            year: Math.min(2100, Math.max(2000, Math.trunc(extractedYear))),
            currencyUnit: toStr(parsed.currencyUnit, 48) || "KES millions",
            business: toStr(parsed.business, 2000),
            segments: toStr(parsed.segments, 1000),
            recurringPct: toNum(parsed.recurringPct),
            retentionPct: toNum(parsed.retentionPct),
            revenue: toNum(parsed.revenue),
            grossProfit: toNum(parsed.grossProfit),
            netIncome: toNum(parsed.netIncome),
            operatingCash: toNum(parsed.operatingCash),
            capex: toNum(parsed.capex),
            assets: toNum(parsed.assets),
            liabilities: toNum(parsed.liabilities),
            source: toStr(parsed.source, 200) || fallbackSource,
            notes: toStr(parsed.notes, 400),
          },
          citations,
          grounded: useSearch,
        });
      }
    } catch (err) {
      if (err instanceof HttpError) {
        next(err);
        return;
      }
      const message = err instanceof Error ? err.message : "Automatic extraction unavailable.";
      if (message.includes("API_KEY_INVALID") || message.includes("PERMISSION_DENIED")) {
        next(
          new HttpError(
            502,
            "Please check your Gemini API key in Settings > Secrets and try again."
          )
        );
        return;
      }
      if (message.includes("RESOURCE_EXHAUSTED")) {
        next(
          new HttpError(
            429,
            "Gemini API quota reached. Please try again shortly or upgrade your key in Settings > Secrets."
          )
        );
        return;
      }
      next(new HttpError(502, message));
    }
  });

  app.use("/api", (_req: Request, res: Response) => {
    res.status(404).json({ detail: "API endpoint not found." });
  });

  const distDir = path.join(__dirname, "dist");
  const isProd = process.env.NODE_ENV === "production" && fs.existsSync(path.join(distDir, "index.html"));

  if (isProd) {
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method === "GET") {
        res.sendFile(path.join(distDir, "index.html"));
        return;
      }
      next();
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ detail: err.message });
      return;
    }
    if (err instanceof SyntaxError && "body" in err) {
      res.status(400).json({ detail: "Invalid JSON payload." });
      return;
    }
    console.error(err);
    res.status(500).json({ detail: "Internal server error" });
  });

  app.listen(PORT, HOST, () => {
    console.log(`Hauzral Invest listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
