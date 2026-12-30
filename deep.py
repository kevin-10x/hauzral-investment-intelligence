import json
from datetime import date
from typing import Optional
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

def router(db):
    r = APIRouter()
    def con():
        c = db()
        c.execute("CREATE TABLE IF NOT EXISTS statements(company TEXT, year INTEGER, data TEXT, PRIMARY KEY(company, year))")
        c.execute("CREATE TABLE IF NOT EXISTS flows(id INTEGER PRIMARY KEY, project TEXT, day TEXT, kind TEXT, amount REAL)")
        return c

    class Statement(BaseModel):
        company: str = Field(min_length=1)
        year: int = Field(ge=2000, le=2100)
        business: str = ""
        segments: str = ""  # "M-Pesa=100; Data=50"
        recurring_pct: Optional[float] = Field(None, ge=0, le=100)
        retention_pct: Optional[float] = Field(None, ge=0)
        revenue: float = Field(gt=0)
        gross_profit: Optional[float] = None
        net_income: float
        operating_cash: float
        capex: float = Field(ge=0)
        assets: float = Field(gt=0)
        liabilities: float = Field(ge=0)

    @r.put("/api/statements")
    def save(s: Statement):
        with con() as c:
            c.execute("INSERT OR REPLACE INTO statements VALUES(?,?,?)", (s.company.strip().upper(), s.year, s.model_dump_json()))
        return {"ok": True}

    @r.get("/api/analysis/{company}")
    def analyse(company: str):
        with con() as c:
            rows = [json.loads(d) for (d,) in c.execute("SELECT data FROM statements WHERE company=? ORDER BY year", (company.strip().upper(),))]
        if not rows:
            raise HTTPException(404, "No statements saved for this company.")
        out, prev = [], None
        for s in rows:
            equity = s["assets"] - s["liabilities"]
            m = {"year": s["year"], "revenue": s["revenue"], "net_income": s["net_income"],
                 "net_margin": s["net_income"] / s["revenue"] * 100,
                 "gross_margin": None if s["gross_profit"] is None else s["gross_profit"] / s["revenue"] * 100,
                 "operating_cash": s["operating_cash"], "free_cash": s["operating_cash"] - s["capex"],
                 "equity": equity, "leverage": s["liabilities"] / equity if equity > 0 else None}
            for k in ("revenue", "net_income", "operating_cash"):  # growth only against the year just before
                m[k + "_growth"] = ((s[k] - prev[k]) / abs(prev[k]) * 100
                                    if prev and prev["year"] == s["year"] - 1 and prev[k] else None)
            out.append(m); prev = s
        gm = [m["gross_margin"] for m in out[-3:] if m["gross_margin"] is not None]
        if len(gm) < 3 or out[-1]["year"] - out[-3]["year"] != 2:
            moat = "Need gross margin for 3 consecutive years (banks usually do not report it)."
        elif gm[-1] - gm[0] > 1:
            moat = "Gross margin is up: possible pricing power. Check that costs did not simply fall."
        elif gm[0] - gm[-1] > 1:
            moat = "Gross margin is down: check for competition, price cuts or rising costs."
        else:
            moat = "Gross margin is broadly stable (within 1 point)."
        last, parts = rows[-1], []
        for item in last["segments"].split(";"):
            name, _, val = item.partition("=")
            try:
                parts.append({"name": name.strip(), "amount": float(val.replace(",", ""))})
            except ValueError:
                pass
        for p in parts:
            p["share"] = p["amount"] / last["revenue"] * 100
        return {"years": out, "moat": moat, "segments": parts, "business": last["business"],
                "recurring_pct": last["recurring_pct"], "retention_pct": last["retention_pct"]}

    class Flow(BaseModel):
        project: str = Field(min_length=1)
        day: date
        kind: str = Field(pattern="^(sowing|harvest|value)$")
        amount: float = Field(gt=0)

    @r.post("/api/flows")
    def add(f: Flow):
        with con() as c:
            c.execute("INSERT INTO flows(project,day,kind,amount) VALUES(?,?,?,?)", (f.project.strip(), f.day.isoformat(), f.kind, f.amount))
        return {"ok": True}

    @r.delete("/api/flows/{i}")
    def remove(i: int):
        with con() as c:
            c.execute("DELETE FROM flows WHERE id=?", (i,))
        return {"ok": True}

    @r.get("/api/projects")
    def projects():
        with con() as c:
            rows = c.execute("SELECT id,project,day,kind,amount FROM flows ORDER BY day,id").fetchall()
        groups = {}
        for row in rows:
            groups.setdefault(row[1], []).append(row)
        out = []
        for name, items in groups.items():
            sown = sum(a for *_, k, a in items if k == "sowing")
            back = sum(a for *_, k, a in items if k == "harvest")
            values = [x for x in items if x[3] == "value"]
            nav = values[-1] if values else None  # latest valuation of what is still held
            cf = [(date.fromisoformat(d), -a if k == "sowing" else a) for _, _, d, k, a in items if k != "value"]
            if nav:
                cf.append((date.fromisoformat(nav[2]), nav[4]))
            out.append({"project": name, "sown": sown, "harvested": back, "value": nav[4] if nav else 0,
                        "multiple": (back + (nav[4] if nav else 0)) / sown if sown else None,
                        "irr": xirr(cf), "flows": [{"id": i, "day": d, "kind": k, "amount": a} for i, _, d, k, a in items]})
        return out

    @r.get("/deep")
    def page():
        return FileResponse("deep.html")
    return r

def xirr(cf):
    """Annual IRR for dated cash flows, by bisection. None if it cannot be computed."""
    if not cf or not any(a < 0 for _, a in cf) or not any(a > 0 for _, a in cf):
        return None
    start = min(d for d, _ in cf)
    if max(d for d, _ in cf) == start:
        return None
    npv = lambda x: sum(a / (1 + x) ** ((d - start).days / 365) for d, a in cf)
    lo, hi = -0.99, 10.0
    if npv(lo) * npv(hi) > 0:
        return None
    for _ in range(100):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if npv(lo) * npv(mid) > 0 else (lo, mid)
    return mid * 100
