// This is an intentionally offline, read-only owner preview. Do not run
// server.ts (live providers and Firebase) on Render until reviewed separately.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
const password = process.env.APP_PASSWORD || "";
const configured = password.length >= 16 && password.length <= 1024;
const marker = path.join(dist, "render-preview.marker");
if (!fs.existsSync(marker) || fs.readFileSync(marker, "utf8") !== "offline-read-only-v1") {
  throw new Error("Refusing to serve a build that is not an offline Render preview.");
}
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'",
    "X-Robots-Tag": "noindex, nofollow, noarchive",
  });
  if (req.path === "/health" && (req.method === "GET" || req.method === "HEAD")) {
    // Keep known-good deployment if the new owner password isn't configured.
    return res.status(configured ? 200 : 503).json({ status: configured ? "ok" : "configuration-required", mode: "protected-sample-preview" });
  }
  if (!configured) return res.status(503).type("text/plain").send("Protected preview requires a privately configured APP_PASSWORD.");
  const header = req.headers.authorization || "";
  const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(header);
  let given = "";
  if (match && match[1].length < 4096) {
    const decoded = Buffer.from(match[1], "base64").toString("utf8");
    const sep = decoded.indexOf(":");
    if (sep > 0) given = decoded.slice(sep + 1);
  }
  const digest = value => crypto.createHash("sha256").update(value).digest();
  if (!given || !crypto.timingSafeEqual(digest(given), digest(password))) {
    res.set("WWW-Authenticate", 'Basic realm="Hauzral protected preview", charset="UTF-8"');
    return res.status(401).type("text/plain").send("Owner preview password required.");
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.status(405).json({ detail: "Read-only preview: writes and external providers are disabled." });
  }
  next();
});
const fixtures = ["SCOM","EQTY","KCB","COOP","EABL","ABSA","NCBA","SCBK","KEGN","KPLC","BAT","SBIC","IMH","DTK","JUB","CTUM"].map((ticker, i) => ({
  ticker,
  price: 20 + i * 7,
  change_percent: (i % 5 - 2) / 2,
  volume: (i + 1) * 1000,
  pe_ratio: 6 + i % 8,
  market_cap: (i + 1) * 1000000,
}));
app.get("/api/market", (_req, res) => res.json({ sample_data: true, fetched_at: null, quotes: fixtures }));
app.get("/api/history/:ticker", (_req, res) => res.json([]));
app.get("/api/reminders", (_req, res) => res.json([]));
app.get("/reminders.ics", (_req, res) => res.status(403).type("text/plain").send("Calendar export is disabled in the sample preview."));
app.use("/api", (_req, res) => res.status(403).json({ detail: "Read-only preview: private data and external providers are disabled." }));
app.use("/assets", express.static(path.join(dist, "assets"), { dotfiles: "deny", fallthrough: false, index: false, redirect: false, maxAge: 0, etag: false }));
app.use((req, res) => {
  if (req.path === "/" || req.path === "/deep") return res.sendFile(path.join(dist, "index.html"));
  return res.status(404).send("Not found.");
});
const port = Number(process.env.PORT || "3000");
const host = process.env.PREVIEW_TEST_LOCAL === "1" ? "127.0.0.1" : "0.0.0.0";
app.listen(port, host, () => console.log("Protected sample preview started."));
