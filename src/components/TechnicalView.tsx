import { authorizedFetch } from "../firebase.ts";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  createChart,
  HistogramSeries,
  LineSeries,
  type Time,
} from "lightweight-charts";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TRACKED_TICKERS, type Quote } from "../types.ts";
import {
  buildIllustrativeCandles,
  calcBollinger,
  calcEMA,
  calcRSI,
  calcSMA,
  type CandlePoint,
} from "../lib/indicators.ts";
import { fmtNum, fmtPct } from "../lib/finance.ts";

interface TechnicalViewProps {
  quotes: Quote[];
  dark: boolean;
  initialTicker?: string;
}

const REFERENCE_PRICES: Record<string, number> = {
  SCOM: 24.5,
  EQTY: 52.75,
  KCB: 46.2,
  COOP: 17.5,
  EABL: 185,
  ABSA: 18.2,
  NCBA: 48.0,
  SCBK: 270,
  KEGN: 4.5,
  KPLC: 6.1,
  BAT: 375,
  SBIC: 145,
  IMH: 34,
  DTK: 72,
  JUB: 195,
  CTUM: 12.8,
};

export function TechnicalView({ quotes, dark, initialTicker = "SCOM" }: TechnicalViewProps) {
  const [ticker, setTicker] = useState(initialTicker);
  const [showSMA20, setShowSMA20] = useState(true);
  const [showSMA50, setShowSMA50] = useState(true);
  const [showEMA12, setShowEMA12] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [livePoints, setLivePoints] = useState<Array<{ day: string; price: number; volume: number | null }>>([]);
  const [useDemo, setUseDemo] = useState(true);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const liveQuote = useMemo(() => quotes.find((q) => q.ticker === ticker), [quotes, ticker]);

  useEffect(() => {
    let cancelled = false;
    authorizedFetch(`/api/history/${encodeURIComponent(ticker)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (cancelled) return;
        const arr = Array.isArray(rows) ? rows : [];
        setLivePoints(arr);
        if (arr.length >= 10) setUseDemo(false);
      })
      .catch(() => {
        if (!cancelled) setLivePoints([]);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker]);

  const candles: CandlePoint[] = useMemo(() => {
    if (!useDemo && livePoints.length >= 2) {
      return livePoints.map((pt, i) => {
        const prevClose = i > 0 ? livePoints[i - 1].price : pt.price;
        return {
          time: pt.day,
          open: prevClose,
          high: Math.max(prevClose, pt.price),
          low: Math.min(prevClose, pt.price),
          close: pt.price,
          volume: pt.volume ?? 0,
        };
      });
    }
    const base = liveQuote?.price ?? REFERENCE_PRICES[ticker] ?? 30;
    return buildIllustrativeCandles(ticker, base, 160);
  }, [useDemo, livePoints, liveQuote, ticker]);

  const rsiData = useMemo(() => calcRSI(candles, 14), [candles]);
  const latestRSI = rsiData[rsiData.length - 1]?.value ?? null;
  const lastCandle = candles[candles.length - 1];
  const prevCandle = candles[candles.length - 2];
  const dayChg =
    lastCandle && prevCandle ? ((lastCandle.close - prevCandle.close) / prevCandle.close) * 100 : 0;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || candles.length === 0) return;

    const chart = createChart(el, {
      width: el.clientWidth,
      height: 380,
      layout: {
        background: { type: ColorType.Solid, color: dark ? "#172033" : "#ffffff" },
        textColor: dark ? "#cbd5e1" : "#334155",
        fontFamily: "IBM Plex Mono, monospace",
      },
      grid: {
        vertLines: { color: dark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)" },
        horzLines: { color: dark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)" },
      },
      rightPriceScale: {
        borderColor: dark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.12)",
      },
      timeScale: {
        borderColor: dark ? "rgba(148,163,184,0.18)" : "rgba(15,23,42,0.12)",
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#10B981",
      downColor: "#ef4444",
      borderUpColor: "#10B981",
      borderDownColor: "#ef4444",
      wickUpColor: "#10B981",
      wickDownColor: "#ef4444",
    });
    candleSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
      }))
    );

    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
    });
    volSeries.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    volSeries.setData(
      candles.map((c) => ({
        time: c.time as Time,
        value: c.volume,
        color: c.close >= c.open ? "rgba(16,185,129,0.28)" : "rgba(239,68,68,0.28)",
      }))
    );

    if (showSMA20) {
      const s = chart.addSeries(LineSeries, { color: "#D4AF37", lineWidth: 2, title: "SMA 20" });
      s.setData(calcSMA(candles, 20).map((p) => ({ time: p.time as Time, value: p.value })));
    }
    if (showSMA50) {
      const s = chart.addSeries(LineSeries, { color: "#38bdf8", lineWidth: 2, title: "SMA 50" });
      s.setData(calcSMA(candles, 50).map((p) => ({ time: p.time as Time, value: p.value })));
    }
    if (showEMA12) {
      const s = chart.addSeries(LineSeries, { color: "#a855f7", lineWidth: 1, title: "EMA 12" });
      s.setData(calcEMA(candles, 12).map((p) => ({ time: p.time as Time, value: p.value })));
    }
    if (showBollinger) {
      const bb = calcBollinger(candles, 20, 2);
      const u = chart.addSeries(LineSeries, {
        color: "rgba(148,163,184,0.65)",
        lineWidth: 1,
        lineStyle: 2,
      });
      const l = chart.addSeries(LineSeries, {
        color: "rgba(148,163,184,0.65)",
        lineWidth: 1,
        lineStyle: 2,
      });
      u.setData(bb.upper.map((p) => ({ time: p.time as Time, value: p.value })));
      l.setData(bb.lower.map((p) => ({ time: p.time as Time, value: p.value })));
    }

    chart.timeScale().fitContent();

    const onResize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      chart.remove();
    };
  }, [candles, dark, showSMA20, showSMA50, showEMA12, showBollinger]);

  const signal =
    latestRSI === null
      ? "Neutral"
      : latestRSI >= 70
      ? "Overbought"
      : latestRSI <= 30
      ? "Oversold"
      : "Neutral";

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            Technical analysis
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Interactive candlestick charts, volume histogram, moving averages, Bollinger Bands, and
            RSI-14 powered by TradingView Lightweight Charts.
          </p>
        </div>

        <select
          value={ticker}
          onChange={(e) => setTicker(e.target.value)}
          aria-label="Select NSE ticker"
          className="px-3 py-2 text-sm rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#172033] text-slate-900 dark:text-[#F8FAFC]"
        >
          {TRACKED_TICKERS.map((m) => (
            <option key={m.ticker} value={m.ticker}>
              {m.ticker} — {m.name}
            </option>
          ))}
        </select>
      </div>

      {useDemo && (
        <div className="rounded-md border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-4 py-2.5 text-xs text-slate-800 dark:text-[#F8FAFC] flex flex-wrap items-center justify-between gap-2">
          <span>
            Showing illustrative historical candles ({livePoints.length} live daily snapshots recorded
            so far for {ticker}).
          </span>
          {livePoints.length >= 2 && (
            <button
              type="button"
              onClick={() => setUseDemo(false)}
              className="underline font-medium cursor-pointer"
            >
              Switch to live snapshots
            </button>
          )}
        </div>
      )}

      {/* Readouts & indicator toggles */}
      <div className="panel p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Close</div>
            <div className="text-lg font-semibold num text-slate-900 dark:text-[#F8FAFC]">
              KES {fmtNum(lastCandle?.close)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Session Δ</div>
            <div
              className={`text-lg font-semibold num ${
                dayChg >= 0 ? "text-[#10B981]" : "text-rose-500"
              }`}
            >
              {dayChg >= 0 ? "+" : ""}
              {fmtPct(dayChg, 2)}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500 dark:text-slate-400">RSI (14)</div>
            <div className="text-lg font-semibold num text-slate-900 dark:text-[#F8FAFC]">
              {fmtNum(latestRSI, 1)}{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                {signal}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { label: "SMA 20", active: showSMA20, toggle: () => setShowSMA20((v) => !v) },
            { label: "SMA 50", active: showSMA50, toggle: () => setShowSMA50((v) => !v) },
            { label: "EMA 12", active: showEMA12, toggle: () => setShowEMA12((v) => !v) },
            { label: "Bollinger", active: showBollinger, toggle: () => setShowBollinger((v) => !v) },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={btn.toggle}
              className={`px-3 py-1.5 rounded-md border font-medium transition-colors cursor-pointer whitespace-nowrap ${
                btn.active
                  ? "border-[#10B981] bg-[#10B981]/15 text-[#059669] dark:text-[#10B981]"
                  : "border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400"
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Candlestick chart */}
      <div className="panel p-2 sm:p-3 overflow-hidden">
        <div ref={containerRef} className="w-full h-[380px]" />
      </div>

      {/* RSI-14 oscillator */}
      <div className="panel p-5">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
            Relative Strength Index (RSI 14)
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Overbought ≥ 70 · Oversold ≤ 30
          </span>
        </div>
        <div className="h-44 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={rsiData}>
              <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.15} />
              <XAxis dataKey="time" tick={{ fontSize: 10 }} minTickGap={30} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
              <Tooltip />
              <ReferenceLine y={70} stroke="#ef4444" strokeDasharray="3 3" />
              <ReferenceLine y={30} stroke="#10B981" strokeDasharray="3 3" />
              <Line type="monotone" dataKey="value" stroke="#D4AF37" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
