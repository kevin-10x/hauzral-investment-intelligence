import { initializeApp, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { Request, Response, NextFunction } from "express";

export const PROJECT = "gen-lang-client-0971623404";
export type Claims = { uid: string; sub: string; aud: string; iss: string; exp: number; email?: string; email_verified?: boolean; firebase?: {sign_in_provider?: string} };
export function allowedEmails() {
  return new Set((process.env.ALLOWED_EMAILS || "").split(",").map(e => e.trim().toLowerCase()).filter(e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)));
}
export async function verifyFirebase(token: string): Promise<Claims> {
  // Never accept unsigned emulator tokens on a deployable server.
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error("Emulator disabled");
  const app = getApps()[0] || initializeApp({projectId: PROJECT});
  return getAuth(app).verifyIdToken(token);
}
export function authMiddleware(verify = verifyFirebase, allowed = allowedEmails()) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const raw = req.get("authorization") || "";
    if (!allowed.size) { res.status(503).json({detail:"Owner authorization is not configured."}); return; }
    if (!/^Bearer [A-Za-z0-9_.-]{1,8192}$/.test(raw)) { res.status(401).json({detail:"Google sign-in required."}); return; }
    let c: Claims;
    try { c = await verify(raw.slice(7)); } catch { res.status(401).json({detail:"Invalid or expired sign-in."}); return; }
    if (!c.uid || c.uid !== c.sub || c.aud !== PROJECT || c.iss !== "https://securetoken.google.com/"+PROJECT || !Number.isFinite(c.exp) || c.exp <= Date.now()/1000 || c.email_verified !== true || c.firebase?.sign_in_provider !== "google.com" || !c.email || !allowed.has(c.email.toLowerCase())) {
      res.status(403).json({detail:"Account not authorized."}); return;
    }
    res.locals.uid = c.uid;
    next();
  };
}
// Fixed global caps per running instance. Restart resets counters, so opt-in stays off by default.
export function providerGate(flag: string, max: number, now = () => Date.now()) {
  let day = -1, count = 0, last = -Infinity;
  return (_req: Request, res: Response, next: NextFunction) => {
    if (process.env[flag] !== "1") { res.status(503).json({detail:"Live provider access is disabled."}); return; }
    const t = now(), d = Math.floor(t/86400000);
    if (d !== day) { day = d; count = 0; }
    if (count >= max || t-last < 60000) { res.status(429).json({detail:"Provider request limit reached."}); return; }
    count++; last = t; next();
  };
}
