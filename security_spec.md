# Security Specification — Hauzral Invest Firestore Rules

## 1. Data Invariants
1. **Strict Account Isolation**: Every user document (`profile`, `holdings`, `watchlist`, `financials`, `statements`, `flows`) resides under `/users/{userId}/...` and requires `request.auth != null && request.auth.token.email_verified == true && request.auth.uid == userId`.
2. **Owner Field Integrity**: Every document must carry `ownerId == request.auth.uid` on `create`, preserve `ownerId` immutably on `update`, and verify `resource.data.ownerId == request.auth.uid` on `list`.
3. **Server Timestamp Integrity**: `createdAt` must equal `request.time` on `create` and stay immutable on `update`; `updatedAt` must equal `request.time` on both `create` and `update`.
4. **No Shadow Fields**: Strict `hasAll` + `hasOnly` on `create`, and `affectedKeys().hasOnly(...)` on `update`, paired with full entity validation helpers on both `create` and `update`.
5. **PII Isolation**: User email, display name, and photo URL live exclusively in `/users/{userId}/profile/info` and are readable only by the verified owning user.
6. **Path & Size Hardening**: All path IDs match `^[a-zA-Z0-9_-]{1,128}$`, ticker keys match `^[A-Z]{2,10}$`, and every string and numeric field enforces strict type and range bounds.

## 2. The "Dirty Dozen" Payloads (All Must Fail with `PERMISSION_DENIED`)
1. Unauthenticated read of `/users/alice/holdings/SCOM`.
2. Unverified email user (`email_verified: false`) writing `/users/alice/holdings/SCOM`.
3. Cross-account read: Bob reading `/users/alice/profile/info`.
4. Cross-account write: Bob creating `/users/alice/holdings/SCOM` with `ownerId: "bob"`.
5. Identity spoofing: Alice creating `/users/alice/holdings/SCOM` with `ownerId: "bob"`.
6. Shadow field injection: Alice creating `/users/alice/holdings/SCOM` with extra field `isAdmin: true`.
7. Client timestamp spoofing: Alice creating `/users/alice/flows/f1` with a past `createdAt` instead of `request.time`.
8. Immutable field tampering: Alice updating `/users/alice/holdings/SCOM` to change `createdAt` or `ownerId`.
9. Value poisoning: Alice updating `/users/alice/holdings/SCOM` with `shares: -50` or `note` longer than 300 characters.
10. Invalid enum: Alice creating `/users/alice/flows/f2` with `kind: "delete_all"`.
11. Resource poisoning ID: Alice writing `/users/alice/financials/<200-char-id>`.
12. Blanket list query without owner scope: Bob listing `/users/alice/statements`.
