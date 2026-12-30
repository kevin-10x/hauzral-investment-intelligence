# Hauzral Invest

1. Get a key at https://www.oanor.com/api/nairobi-stock-api
2. Run:

    python -m venv .venv && source .venv/bin/activate
    pip install -r requirements.txt
    export OANOR_API_KEY=your_key
    uvicorn app:app

3. Open http://127.0.0.1:8000

Notes: no login yet, so keep it on your own computer. Quotes are delayed 15 minutes and the
provider names TradingView as a source. Confirm redistribution rights (or license from the NSE)
before showing this data to customers. History is collected only while the app is used.

## Docker
    docker build -t hauzral .
    docker run -p 127.0.0.1:8000:8000 -v hauzral-data:/data -e OANOR_API_KEY -e APP_PASSWORD hauzral

Put HTTPS in front before exposing it to the internet. Tests: `pip install pytest httpx && pytest`

## Deployment limitations
This is a single-owner application, not a multi-tenant service. The shared password
must be configured and HTTPS terminated by the hosting provider. Mount persistent
storage at /data. Never commit actual credentials or database files. PostgreSQL,
individual accounts, MFA, RBAC and full NSE coverage remain future work.

## Multi-user deployment
Set MULTI_USER=1 and ACCOUNT_DIR=/data/accounts on a persistent private volume. Provision each account interactively with `python -m accounts USERNAME` on the host. HTTP Basic credentials must only travel over HTTPS. Each account has a separate SQLite database, including holdings, statements and project flows. Existing shared records are not automatically migrated. Public registration, MFA, PostgreSQL and rate limiting are not included. Set OANOR_API_KEY privately; quotes are delayed, and provider access must be verified before launch. The Docker container refuses to start unless multi-user mode is enabled.

## Google sign-in on the existing Render instance
Use a Google OAuth Web application client with the exact authorized redirect URI
`https://hauzral-investment-intelligence.onrender.com/auth/callback`. Keep the OAuth
consent screen in testing mode and add the authorized account(s) as test users.
Configure the following privately in Render (never put these values in Git):

- `MULTI_USER=1` and existing `ACCOUNT_DIR` and `DB_PATH`
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from the dedicated Google OAuth client
- `SESSION_SECRET` containing at least 32 characters of cryptographic randomness
- `ALLOWED_EMAILS` with your exact Google email, comma-separated if explicitly adding others.

OAuth requests only openid/email; token signatures, issuer, audience, expiry, state,
nonce, PKCE and verified email are checked. The email allowlist is checked on every
session request; Google subject IDs are mapped to separate SQLite files. No cloud
access tokens are stored. All OAuth cookies are Secure, HttpOnly and SameSite=Lax.
The OAuth mode fails closed when only some settings are configured; Basic mode is
retained if all OAuth settings are absent. Existing Basic or shared database records
are not migrated automatically. The free Render filesystem is ephemeral; do not
enter irreplaceable or real customer financial records unless persistence is set up.
The current public free service is configured directly via its dashboard: do not
create a new paid Blueprint or attach a disk. No market API key is required for login.
