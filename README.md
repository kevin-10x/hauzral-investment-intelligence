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
