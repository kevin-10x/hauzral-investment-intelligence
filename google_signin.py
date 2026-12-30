"""Google OIDC login for the explicitly allowlisted single-instance demo.

No refresh/access/ID tokens are persisted. Signed, expiring session cookies carry
the stable Google subject and verified email; per-account data stays separate.
"""
import hashlib
import os
import secrets
import time
from urllib.parse import urlencode

import requests
from fastapi import Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse
from google.auth.transport.requests import Request as GoogleRequest
from google.oauth2.id_token import verify_oauth2_token
from itsdangerous import BadData, URLSafeTimedSerializer

CALLBACK = "https://hauzral-investment-intelligence.onrender.com/auth/callback"
ORIGIN = "https://hauzral-investment-intelligence.onrender.com"
AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
SESSION = "__Host-hauzral_session"
FLOW = "__Host-hauzral_oauth"
FLOW_MAX_AGE = 600
SESSION_MAX_AGE = 8 * 60 * 60
ENV_KEYS = ("GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "SESSION_SECRET", "ALLOWED_EMAILS")


def configured():
    return any(os.getenv(key) for key in ENV_KEYS)


def config():
    client_id, client_secret, secret, emails = (os.getenv(key, "").strip() for key in ENV_KEYS)
    allowlist = {e.strip().casefold() for e in emails.split(",") if e.strip()}
    if not client_id or not client_secret or len(secret) < 32 or not allowlist or os.getenv("MULTI_USER") != "1":
        return None
    return client_id, client_secret, secret, allowlist


def serializer(cfg, salt):
    return URLSafeTimedSerializer(cfg[2], salt=salt)


def load(request, cfg, cookie, max_age):
    try:
        return serializer(cfg, cookie).loads(request.cookies.get(cookie, ""), max_age=max_age)
    except BadData:
        return None


def save(response, cfg, cookie, data, age):
    response.set_cookie(cookie, serializer(cfg, cookie).dumps(data), max_age=age,
                        secure=True, httponly=True, samesite="lax", path="/")


def clear(response, cookie):
    response.delete_cookie(cookie, path="/", secure=True, httponly=True, samesite="lax")


def protect(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Content-Security-Policy"] = "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"
    return response


def identity_from_session(request, cfg):
    data = load(request, cfg, SESSION, SESSION_MAX_AGE)
    if not isinstance(data, dict):
        return None
    sub, email, aud = data.get("sub"), data.get("email"), data.get("aud")
    if (not isinstance(sub, str) or not sub or len(sub) > 255 or
            not isinstance(email, str) or email not in cfg[3] or aud != cfg[0]):
        return None
    return "google-" + hashlib.sha256(sub.encode("utf-8")).hexdigest()


def login_page():
    return HTMLResponse("""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hauzral Investment Intelligence | Sign in</title>
<style>body{font:16px/1.6 system-ui,sans-serif;background:#f3f6f5;color:#10262b;
max-width:34rem;margin:12vh auto;padding:20px}main{background:white;border-radius:16px;padding:30px}
a{display:inline-block;background:#10262b;color:white;padding:12px 20px;border-radius:8px;text-decoration:none}</style>
<main><h1>Hauzral Investment Intelligence</h1><p>Sign in with your authorized Google account.
Your investment workspace is private. Data on the free hosting instance is temporary.</p>
<a href="/auth/login">Sign in with Google</a></main></html>""")


def start_flow(cfg):
    import base64
    state, nonce, verifier = (secrets.token_urlsafe(32) for _ in range(3))
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    response = RedirectResponse(AUTH_URL + "?" + urlencode({
        "client_id": cfg[0], "redirect_uri": CALLBACK, "response_type": "code",
        "scope": "openid email", "state": state, "nonce": nonce,
        "code_challenge": challenge, "code_challenge_method": "S256",
        "prompt": "select_account",
    }))
    save(response, cfg, FLOW, {"state": state, "nonce": nonce, "verifier": verifier}, FLOW_MAX_AGE)
    return response


def finish_flow(request, cfg):
    def failure(status=401):
        response = HTMLResponse('<h1>Google sign-in not completed</h1><p>Use an authorized account and <a href="/login">try again</a>.</p>', status_code=status)
        clear(response, FLOW)
        return response
    flow = load(request, cfg, FLOW, FLOW_MAX_AGE)
    state, code = request.query_params.get("state", ""), request.query_params.get("code", "")
    if (not isinstance(flow, dict) or not state or not code or
            request.query_params.get("error") or not secrets.compare_digest(state, flow.get("state", ""))):
        return failure()
    try:
        result = requests.post(TOKEN_URL, data={
            "code": code, "client_id": cfg[0], "client_secret": cfg[1],
            "redirect_uri": CALLBACK, "grant_type": "authorization_code",
            "code_verifier": flow["verifier"],
        }, timeout=15, allow_redirects=False)
        result.raise_for_status()
        claims = verify_oauth2_token(result.json()["id_token"], GoogleRequest(), audience=cfg[0])
    except Exception:
        # Do not expose or log credentials, provider payloads, or authorization codes.
        return failure()
    if not isinstance(claims, dict):
        return failure()
    sub = claims.get("sub")
    email = claims.get("email")
    nonce = claims.get("nonce")
    exp = claims.get("exp")
    if (claims.get("iss") not in ("accounts.google.com", "https://accounts.google.com") or
            claims.get("aud") != cfg[0] or claims.get("azp", cfg[0]) != cfg[0] or
            not isinstance(exp, (int, float)) or exp <= time.time() or
            not isinstance(sub, str) or not sub or len(sub) > 255 or
            not isinstance(email, str) or claims.get("email_verified") is not True or
            not isinstance(nonce, str) or not secrets.compare_digest(nonce, flow["nonce"])):
        return failure()
    email = email.casefold()
    if email not in cfg[3]:
        return failure(403)
    response = RedirectResponse("/", status_code=303)
    clear(response, FLOW)
    save(response, cfg, SESSION, {"sub": sub, "email": email, "aud": cfg[0]}, SESSION_MAX_AGE)
    return response


async def enforce(request, call_next):
    """Called before legacy Basic auth; partial OAuth configuration fails closed."""
    from accounts import identity
    from starlette.concurrency import run_in_threadpool
    cfg = config()
    if not cfg:
        return protect(JSONResponse({"detail": "Google sign-in is not configured."}, status_code=503))
    path, method = request.url.path, request.method
    if method == "GET":
        if path == "/login":
            return protect(login_page())
        if path == "/auth/login":
            return protect(start_flow(cfg))
        if path == "/auth/callback":
            return protect(await run_in_threadpool(finish_flow, request, cfg))
    # Browser-issued state changes must come from the exact canonical origin.
    if method not in ("GET", "HEAD", "OPTIONS") and request.headers.get("origin") != ORIGIN:
        return protect(JSONResponse({"detail": "Cross-origin request denied."}, status_code=403))
    user = identity_from_session(request, cfg)
    if not user:
        if path.startswith("/api/") or method not in ("GET", "HEAD"):
            return protect(JSONResponse({"detail": "Sign-in required."}, status_code=401))
        return protect(RedirectResponse("/login", status_code=303))
    if path == "/auth/logout" and method == "POST":
        response = RedirectResponse("/login", status_code=303)
        clear(response, SESSION)
        clear(response, FLOW)
        return protect(response)
    if path == "/auth/status" and method == "GET":
        return protect(JSONResponse({"google": True}))
    context = identity.set(user)
    try:
        return protect(await call_next(request))
    finally:
        identity.reset(context)
