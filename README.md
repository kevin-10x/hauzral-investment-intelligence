# Hauzral Invest

**Current React/Node build:** see the protected free Render preview section below. The original Python deployment instructions immediately below are historical and no longer describe the current source. Do not provision paid infrastructure from them.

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

## Existing free Render service: protected read-only sample preview
The latest React UI can be deployed to the existing Free Docker service without
creating new services or a persistent disk. Before deploying, set a unique strong
`APP_PASSWORD` in Render's Environment tab (at least 16 characters, preferably
32 random characters); the old deployment was protected, so do not publish the
replacement without the password gate. Enter it privately in Render and use it
in the HTTPS Basic prompt (any nonempty username). No secret belongs in Git or chat.

The Dockerfile builds with `bun install --frozen-lockfile` / `bun run build:render`
and runs the separate `render-preview.mjs`, honoring Render's `PORT`. Health is
`/health`; it fails when a required password is absent. UI displays explicitly
illustrative market fixtures (not live prices). Google sign-in, Firestore, private
account reads/writes, AI, market API calls, and trading are disabled in this
read-only preview. The separate full Vite/Node source remains available for later
verified production integration. The offline build substitutes no-op authentication
and blocked storage implementations and sets browser connect-src 'self'. No account
data is migrated; preserve the previous Render deployment as rollback.

Local disposable preview (generate a throwaway secret, do not reuse real one):
```sh
bun install --frozen-lockfile
bun run lint
bun run build:render
bun run test:render
APP_PASSWORD="$(openssl rand -hex 32)" bun run start:render
```

Do not set live provider credentials for this preview; no Oanor/Gemini calls are
made. Production Google auth and published Firestore rules require independent
verification before real customer or investment records are enabled. No real
trading, payment, or investment recommendation functionality is authorized.
