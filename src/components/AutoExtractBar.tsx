import { useRef, useState } from "react";
import { FileUp, Globe, Loader2, Sparkles, X } from "lucide-react";

export interface CitationLink {
  url: string;
  title?: string;
}

export interface ResearchExtractionResult {
  ticker: string;
  year: number;
  eps: number | null;
  bvps: number | null;
  dps: number | null;
  source: string;
  notes: string;
}

export interface DeepExtractionResult {
  company: string;
  year: number;
  currencyUnit: string;
  business: string;
  segments: string;
  recurringPct: number | null;
  retentionPct: number | null;
  revenue: number | null;
  grossProfit: number | null;
  netIncome: number | null;
  operatingCash: number | null;
  capex: number | null;
  assets: number | null;
  liabilities: number | null;
  source: string;
  notes: string;
}

interface AutoExtractBarProps {
  mode: "research" | "deep";
  targetName: string;
  year: string;
  isSignedIn: boolean;
  autoSave: boolean;
  onAutoSaveChange: (next: boolean) => void;
  onExtracted: (
    data: ResearchExtractionResult | DeepExtractionResult,
    citations: CitationLink[]
  ) => Promise<void>;
}

const MAX_FILE_BYTES = 7 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read selected file."));
    reader.readAsDataURL(file);
  });
}

export function AutoExtractBar({
  mode,
  targetName,
  year,
  isSignedIn,
  autoSave,
  onAutoSaveChange,
  onExtracted,
}: AutoExtractBarProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [attachedFile, setAttachedFile] = useState<{
    name: string;
    mimeType: string;
    data: string;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [citations, setCitations] = useState<CitationLink[]>([]);

  async function handleFileChange(file: File | undefined) {
    if (import.meta.env.MODE === "render-preview" || !file) return;
    setError(null);
    if (file.size > MAX_FILE_BYTES) {
      setError("File must be 7 MB or smaller. Upload the key financial summary pages.");
      return;
    }
    const allowed = [
      "application/pdf",
      "image/png",
      "image/jpeg",
      "image/webp",
      "text/plain",
    ];
    if (!allowed.includes(file.type)) {
      setError("Supported formats: PDF, PNG, JPG, WEBP, or TXT.");
      return;
    }
    try {
      const data = await readFileAsBase64(file);
      setAttachedFile({ name: file.name, mimeType: file.type, data });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not attach file.");
    }
  }

  async function runExtraction() {
    if (import.meta.env.MODE === "render-preview") return;
    setError(null);
    setStatusNote(null);
    setCitations([]);

    const trimmedTarget = targetName.trim();
    const trimmedText = rawText.trim();
    if (!trimmedTarget && !trimmedText && !attachedFile) {
      setError(
        mode === "research"
          ? "Select a ticker first or attach an annual report excerpt."
          : "Enter a company ticker/name first or attach an annual report excerpt."
      );
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/ai/extract-financials", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          ticker: trimmedTarget,
          year: year.trim() ? Number(year) : undefined,
          rawText: trimmedText || undefined,
          document: attachedFile
            ? { mimeType: attachedFile.mimeType, data: attachedFile.data }
            : undefined,
        }),
      });
      const json = (await response.json()) as {
        detail?: string;
        data?: ResearchExtractionResult | DeepExtractionResult;
        citations?: CitationLink[];
        grounded?: boolean;
      };
      if (!response.ok || !json.data) {
        throw new Error(json.detail || "Automatic extraction failed.");
      }

      const foundCitations = Array.isArray(json.citations)
        ? json.citations.filter((c) => typeof c.url === "string" && /^https?:\/\//i.test(c.url))
        : [];
      setCitations(foundCitations);

      await onExtracted(json.data, foundCitations);

      const noteText =
        typeof json.data.notes === "string" && json.data.notes.trim()
          ? json.data.notes.trim()
          : json.grounded
            ? "Figures extracted from web search results. Review before finalizing."
            : "Figures extracted from your attached annual report excerpt.";
      setStatusNote(noteText);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not extract figures automatically.");
    } finally {
      setLoading(false);
    }
  }

  if (import.meta.env.MODE === "render-preview") return <div className="panel p-4 text-sm">Automatic extraction is disabled in the read-only sample preview. No document is uploaded.</div>;

  return (
    <div className="panel p-4 sm:p-5 space-y-3 border-emerald-500/25 dark:border-[#10B981]/25">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <div className="text-sm font-semibold text-[#0B1120] dark:text-[#F8FAFC]">
            Automatic entry
          </div>
          <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
            Fetch from official filings or extract from an uploaded report
          </span>
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={autoSave}
            onChange={(e) => onAutoSaveChange(e.target.checked)}
            disabled={!isSignedIn}
            className="accent-[#10B981] rounded cursor-pointer disabled:opacity-50"
          />
          Auto-save complete entries
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void runExtraction()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md bg-[#10B981] text-[#0B1120] hover:bg-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Globe className="w-3.5 h-3.5" />
          )}
          {loading
            ? "Extracting figures…"
            : attachedFile || rawText.trim()
              ? "Extract from report"
              : "Auto-fetch from web"}
        </button>

        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt"
          className="hidden"
          onChange={(e) => {
            void handleFileChange(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0B1120]/60 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <FileUp className="w-3.5 h-3.5" />
          Upload report (PDF / image)
        </button>

        <button
          type="button"
          onClick={() => setShowPaste((v) => !v)}
          className="px-3 py-2 text-xs font-medium rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#0B1120]/60 transition-colors cursor-pointer whitespace-nowrap"
        >
          {showPaste ? "Hide text box" : "Paste excerpt"}
        </button>

        {attachedFile && (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md bg-slate-100 dark:bg-[#0B1120]/70 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 max-w-full">
            <span className="truncate max-w-[200px]">{attachedFile.name}</span>
            <button
              type="button"
              aria-label="Remove attached file"
              onClick={() => setAttachedFile(null)}
              className="text-slate-400 hover:text-rose-500 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </span>
        )}
      </div>

      {showPaste && (
        <textarea
          rows={3}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste income statement, cash flow, balance sheet, or annual report summary text here…"
          aria-label="Annual report excerpt text"
          className="w-full px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] text-[#0B1120] dark:text-[#F8FAFC] placeholder:text-slate-400"
        />
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}

      {statusNote && (
        <div className="space-y-1.5 text-xs text-emerald-700 dark:text-[#10B981]">
          <p>{statusNote}</p>
          {citations.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 dark:text-slate-400">
              <span>Sources:</span>
              {citations.map((c) => {
                let label = c.title?.trim();
                if (!label) {
                  try {
                    label = new URL(c.url).hostname;
                  } catch {
                    label = "Source";
                  }
                }
                return (
                  <a
                    key={c.url}
                    href={c.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-[#10B981] truncate max-w-[220px]"
                  >
                    {label}
                  </a>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
