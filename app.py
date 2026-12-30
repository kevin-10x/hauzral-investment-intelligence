import os, sqlite3, time
from datetime import date
import requests
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, Response
from pydantic import BaseModel, Field

BASE = "https://api.oanor.com/nairobi-stock-api/v1/quote"
TICKERS = "SCOM,EQTY,KCB,COOP,EABL,ABSA,NCBA,SCBK,KEGN,KPLC,BAT,SBIC,IMH,DTK,JUB,CTUM"
CACHE_SECONDS = int(os.getenv("CACHE_SECONDS", "900"))
DB = os.getenv("DB_PATH", "hauzral.db")
app = FastAPI(title="Hauzral Invest")
cache = {"at": 0, "quotes": []}

def db():
    from accounts import database_path
    c = sqlite3.connect(database_path(DB))
    c.execute("CREATE TABLE IF NOT EXISTS prices(ticker TEXT, day TEXT, price REAL, volume INTEGER, PRIMARY KEY(ticker, day))")
    c.execute("CREATE TABLE IF NOT EXISTS holdings(ticker TEXT PRIMARY KEY, shares REAL, cost REAL)")
    c.execute("CREATE TABLE IF NOT EXISTS financials(ticker TEXT, year INTEGER, eps REAL, bvps REAL, dps REAL, source TEXT, PRIMARY KEY(ticker, year))")
    return c

def quotes():
    if cache["quotes"] and time.time() - cache["at"] < CACHE_SECONDS:
        with db() as c:
            c.executemany("INSERT OR REPLACE INTO prices VALUES(?, date('now'), ?, ?)", [(q["ticker"], q["price"], q.get("volume")) for q in cache["quotes"]])
        return cache["quotes"]
    key = os.getenv("OANOR_API_KEY")
    if not key:
        raise HTTPException(503, "Set OANOR_API_KEY, then restart the server.")
    try:
        r = requests.get(BASE, params={"codes": TICKERS}, headers={"x-oanor-key": key}, timeout=30)
        r.raise_for_status()
        data = r.json()["data"]["quotes"]
    except (requests.RequestException, ValueError, KeyError) as e:
        raise HTTPException(502, "Market data provider unavailable")
    cache.update(at=time.time(), quotes=data)
    with db() as c:  # builds your own price history over time (fetch date, UTC)
        c.executemany("INSERT OR REPLACE INTO prices VALUES(?, date('now'), ?, ?)",
                      [(q["ticker"], q["price"], q.get("volume")) for q in data])
    return data

@app.get("/")
def home():
    return FileResponse("index.html")

@app.get("/api/market")
def market():
    data = quotes()
    return {"fetched_at": cache["at"], "quotes": data}

@app.get("/api/history/{ticker}")
def history(ticker: str):
    with db() as c:
        rows = c.execute("SELECT day, price FROM prices WHERE ticker=? ORDER BY day", (ticker.upper(),)).fetchall()
    return [{"day": d, "price": p} for d, p in rows]

class Holding(BaseModel):
    ticker: str
    shares: float = Field(ge=0)
    cost: float = Field(ge=0, description="Average cost per share, KES")

@app.put("/api/holdings")
def save(h: Holding):
    t = h.ticker.strip().upper()
    if t not in TICKERS.split(","):
        raise HTTPException(400, "Ticker is not on the tracked list.")
    with db() as c:
        if h.shares == 0:
            c.execute("DELETE FROM holdings WHERE ticker=?", (t,))
        else:
            c.execute("INSERT OR REPLACE INTO holdings VALUES(?,?,?)", (t, h.shares, h.cost))
    return {"ok": True}

@app.get("/api/portfolio")
def portfolio():
    price = {q["ticker"]: q["price"] for q in quotes()}
    with db() as c:
        rows = c.execute("SELECT * FROM holdings").fetchall()
    return [{"ticker": t, "shares": s, "cost": k, "price": price.get(t),
             "value": s * price[t] if t in price else None,
             "gain": s * (price[t] - k) if t in price else None} for t, s, k in rows]

class Financials(BaseModel):
    ticker: str
    year: int = Field(ge=2000, le=2100)
    eps: float
    bvps: float = Field(description="Book value per share")
    dps: float = Field(ge=0, description="Dividend per share")
    source: str = Field(min_length=3, max_length=200)

@app.put("/api/financials")
def save_financials(f: Financials):
    t = f.ticker.strip().upper()
    if t not in TICKERS.split(","):
        raise HTTPException(400, "Ticker is not on the tracked list.")
    with db() as c:
        c.execute("INSERT OR REPLACE INTO financials VALUES(?,?,?,?,?,?)", (t, f.year, f.eps, f.bvps, f.dps, f.source))
    return {"ok": True}

@app.get("/api/research")
def research():
    price = {q["ticker"]: q["price"] for q in quotes()}
    with db() as c:  # latest year per company
        rows = c.execute("SELECT ticker, MAX(year), eps, bvps, dps, source FROM financials GROUP BY ticker").fetchall()
    out = []
    for t, year, eps, bvps, dps, source in rows:
        px = price.get(t)
        flags = [m for bad, m in ((eps <= 0, "Loss-making"), (bvps <= 0, "Negative equity"),
                                  (dps > eps, "Dividend exceeds earnings")) if bad]
        out.append({"ticker": t, "year": year, "source": source, "flags": flags,
                    "pe": px / eps if px and eps > 0 else None,
                    "pb": px / bvps if px and bvps > 0 else None,
                    "roe": eps / bvps * 100 if bvps > 0 else None,  # on year-end equity
                    "yield": dps / px * 100 if px else None})
    return out

# Financial year-end month where it is not December. Verify against each company's reports.
YEAR_END = {"SCOM": 3, "CTUM": 3, "EABL": 6, "KEGN": 6, "KPLC": 6}
PUBLISH_MONTHS = 4  # results are expected within 4 months of year-end

def due_month(t):
    return (YEAR_END.get(t, 12) + PUBLISH_MONTHS - 1) % 12 + 1

def expected_year(t, today):
    """Latest financial year (named by the year it ends) whose results should be out."""
    m = YEAR_END.get(t, 12) + PUBLISH_MONTHS  # months counted from January of the FY
    y = today.year
    while (y * 12 + m) >= (today.year * 12 + today.month):
        y -= 1
    return y

@app.get("/api/reminders")
def reminders():
    with db() as c:
        have = dict(c.execute("SELECT ticker, MAX(year) FROM financials GROUP BY ticker").fetchall())
    today = date.today()
    return [{"ticker": t, "due": expected_year(t, today), "have": have.get(t)}
            for t in TICKERS.split(",") if (have.get(t) or 0) < expected_year(t, today)]

@app.get("/reminders.ics")
def calendar():
    today, lines = date.today(), ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Hauzral//Invest//EN"]
    for t in TICKERS.split(","):
        m = due_month(t)
        start = date(today.year + (date(today.year, m, 1) < today), m, 1)
        lines += ["BEGIN:VEVENT", f"UID:report-{t}@hauzral", f"DTSTAMP:{today:%Y%m%d}T000000Z",
                  f"DTSTART;VALUE=DATE:{start:%Y%m%d}", "RRULE:FREQ=YEARLY",
                  f"SUMMARY:Download {t} annual report", "BEGIN:VALARM", "ACTION:DISPLAY",
                  f"DESCRIPTION:Download {t} annual report", "TRIGGER:PT9H", "END:VALARM", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return Response("\r\n".join(lines) + "\r\n", media_type="text/calendar",
                    headers={"Content-Disposition": "attachment; filename=hauzral-reports.ics"})

from deep import router
app.include_router(router(db))

# --- access control and health ---
import base64, secrets
from fastapi import Request

@app.middleware("http")
async def require_password(request: Request, call_next):
    """One shared password (HTTP Basic). Use only over HTTPS when hosted."""
    import google_signin
    if request.url.path != "/health" and google_signin.configured():
        return await google_signin.enforce(request, call_next)
    password = os.getenv("APP_PASSWORD")
    multi = os.getenv("MULTI_USER") == "1"
    if multi and request.url.path != "/health":
        from accounts import authenticate, identity
        from starlette.concurrency import run_in_threadpool
        try:
            scheme, _, token = request.headers.get("authorization", "").partition(" ")
            if scheme.lower() != "basic": raise ValueError()
            name, given = base64.b64decode(token, validate=True).decode().split(":", 1)
            user = await run_in_threadpool(authenticate, name, given)
        except ValueError:
            user = None
        if not user:
            return Response("Password required", 401, {"WWW-Authenticate": "Basic"})
        context = identity.set(user)
        try:
            return await call_next(request)
        finally:
            identity.reset(context)
    if password and request.url.path != "/health":
        try:
            scheme, _, token = request.headers.get("authorization", "").partition(" ")
            if scheme.lower() != "basic":
                raise ValueError("Invalid authorization scheme")
            _, separator, given = base64.b64decode(token, validate=True).decode().partition(":")
            if not separator:
                raise ValueError("Invalid credentials")
        except ValueError:
            given = ""
        if not secrets.compare_digest(given.encode(), password.encode()):
            return Response("Password required", 401, {"WWW-Authenticate": "Basic"})
    return await call_next(request)

@app.get("/health")
def health():
    with db() as c:
        c.execute("SELECT 1")
    return {"status": "ok"}
