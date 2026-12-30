# Hauzral Investment Intelligence — authenticated React candidate

This branch is a **review candidate**, not an approved production release.
The existing free Render instance must remain unchanged until controlled real Google
sign-in and isolation verification have passed. It supersedes neither the currently
live historical Python release nor the separate offline-preview draft.

## Access control and release gate

- Exact Firebase project: `gen-lang-client-0971623404`.
- Exact named Firestore database: `ai-studio-hauzralinvestmen-c444c0c9-df3c-4ce4-beaf-242802e78d50`.
- Confirm ownership and the published rules on that named database, not `(default)`.
  The proposed `firestore.rules` requires a verified Google identity and
  an admin-provisioned `investmentAccess/{uid}` document containing the exact
  verified email and `enabled: true`. Clients cannot write this collection.
  Review this database-specific change with the owner, including any existing
  legitimate accounts, before applying it. Never change rules on other databases.
- Add the exact Render hostname to the existing project's authorized domains only
  with approval. Do not create new OAuth credentials or broader permissions.
- Set `ALLOWED_EMAILS` to the authorized verified email(s) in Render's private
  environment, no credentials in the repo or chat. The server uses the Firebase Admin
  SDK to verify ID-token signatures against Firebase's public certificates, plus
  issuer, audience, expiration, UID, Google provider and verified email. No service
  account key is required for this signature-only verification. Sessions are
  bounded by token expiry; revocation checks would require separately scoped
  server credentials. Remove emails from the server allowlist and disable the Firestore entitlement
  if access needs to be revoked. Access requires both backend allowlist and Firestore entitlement.
- Keep `ENABLE_OANOR=0` and `ENABLE_GEMINI=0`. The market and AI provider endpoints
  are disabled by default, regardless of any existing API key. Explicit future
  activation needs owner approval, provider quota/billing checks and an independent
  privacy review, including before sending report content to Gemini.
  In-process limits (2 market, 5 combined AI provider-route attempts per UTC day,
  1 per minute each) reset on service restart; they are not durable quota caps.
- Paper trading is simulated with session-local state, no migration of earlier shared
  browser storage. No real securities trades, payments, or migration of old data.
  Firebase account-specific storage is unrelated to the former Python local disk.
- Controlled real sign-in must confirm approved identity, matching UID, entitlement,
  own synthetic-data read/write only with consent, and denied unauthorized access.
  Preserve rollback to the known-good service; do not deploy or merge until approved.
  No paid Render plan or disk is required.

## Local verification

Use Node 24, Bun 1.5, Java 21 and the frozen lock file:
```sh
bun install --frozen-lockfile
bun run lint
bun run build
node --test tests/auth.test.mjs
node_modules/.bin/firebase emulators:exec --config firebase.emulator.json --project demo-hauzral-rules --only firestore 'node --test tests/rules.test.mjs'
```
Use only disposable synthetic fixtures; no production Firebase project or data.
