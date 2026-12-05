# Almanac Firestore Security Specification

## 1. Data Invariants

1. **Master Source of Truth**: Every user document sits at `/users/{userId}` where `userId == request.auth.uid` and `ownerId == request.auth.uid`.
2. **Strict PII & Tenant Isolation**: Only the authenticated, email-verified owner can read or write `/users/{userId}` or any subcollection (`sources`, `events`, `syncLogs`). Blanket `isSignedIn()` reads are prohibited.
3. **Parent Gate & Referential Integrity**: Subcollection writes require the parent `/users/{userId}` document to exist and be owned by `request.auth.uid`. Creating an `event` or `syncLog` requires the referenced `sourceId` document to exist under `/users/{userId}/sources/{sourceId}`.
4. **Temporal & Immutability Integrity**: `createdAt` must equal `request.time` on creation and can never change. `updatedAt` must equal `request.time` on updates. `ownerId` and `sourceId` are immutable after creation.
5. **Action-Based Updates & Strict Keys**: Every creation checks both `hasAll` and `hasOnly`. Every update passes through `isValid[Entity](incoming())` AND an explicit named action allowlisting `affectedKeys().hasOnly(...)`.
6. **URL Scheme & Volume Guards**: All URLs strictly match `^https?://.+` (or empty string for optional URLs). Every string has a bounded `.size()` matching `firebase-blueprint.json`, and every array is strictly bounded (`pinnedCategories <= 15`, `customCategories <= 15`, `tags <= 4`).
7. **Immutable Audit Trail**: `syncLogs` documents cannot be updated after creation (`allow update: if false`).

## 2. Dirty Dozen Adversarial Payloads (Must Return `PERMISSION_DENIED`)

1. **Unauthenticated read**: `GET /users/alice/events/ev1` with `auth = null`.
2. **Cross-tenant PII read**: `GET /users/alice` authenticated as `bob`.
3. **Unverified email write**: `CREATE /users/alice/sources/src1` with `email_verified = false`.
4. **Identity spoofing**: `CREATE /users/alice/sources/src1` as `alice` with `{ "ownerId": "bob", ... }`.
5. **Shadow field injection**: `CREATE /users/alice` with extra ghost key `{ "isAdmin": true }`.
6. **Document ID poisoning**: `CREATE /users/alice/sources/<200-char-invalid-id$!>` (fails `isValidId`).
7. **Dangerous URL scheme**: `CREATE /users/alice/sources/src1` with `{ "url": "javascript:alert(1)" }`.
8. **Orphaned event create**: `CREATE /users/alice/events/ev1` referencing nonexistent `sourceId: "missing"`.
9. **Client timestamp forgery**: `CREATE /users/alice/sources/src1` with `createdAt: Timestamp(1999-01-01)`.
10. **Immutable field mutation**: `UPDATE /users/alice/events/ev1` changing `sourceId` or `createdAt`.
11. **Value poisoning on allowed key**: `UPDATE /users/alice/events/ev1` setting `userNote` to a 5,000-character string or boolean.
12. **Array DoS / log tampering**: `UPDATE /users/alice` with 50 items in `customCategories`, or `UPDATE /users/alice/syncLogs/log1` altering `newCount`.

## 3. Red Team Audit Matrix

| Collection | Shadow Update | Email Spoofing | PII Blanket | Query Trust (`allow list`) | Value Poisoning | Terminal/Immutable Guard |
| --- | --- | --- | --- | --- | --- | --- |
| `/users/{userId}` | PASS (`hasOnly` + `affectedKeys`) | PASS (`email_verified == true`) | PASS (`isOwner(userId)`) | PASS (`allow list: if false`) | PASS (`isValidUserProfile`) | PASS (`ownerId`, `createdAt` immutable) |
| `/users/{userId}/sources/{sourceId}` | PASS (`hasOnly` + `affectedKeys`) | PASS (`email_verified == true`) | PASS (`isOwner(userId)` + parent check) | PASS (`resource.data.ownerId == request.auth.uid`) | PASS (`isValidSource`) | PASS (`ownerId`, `createdAt` immutable) |
| `/users/{userId}/events/{eventId}` | PASS (`hasOnly` + `affectedKeys`) | PASS (`email_verified == true`) | PASS (`isOwner(userId)` + parent check) | PASS (`resource.data.ownerId == request.auth.uid`) | PASS (`isValidEvent`) | PASS (`ownerId`, `sourceId`, `createdAt` immutable) |
| `/users/{userId}/syncLogs/{logId}` | PASS (`hasOnly`) | PASS (`email_verified == true`) | PASS (`isOwner(userId)` + parent check) | PASS (`resource.data.ownerId == request.auth.uid`) | PASS (`isValidSyncLog`) | PASS (`allow update: if false`) |
