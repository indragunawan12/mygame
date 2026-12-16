# Security Specification — MyGame Leaderboard (`firestore.rules`)

## Phase 0: Data Invariants
1. **Strict Document Ownership**: A player may only create, update, or delete `/leaderboard/{entryId}` when `entryId == request.auth.uid`, `ownerId == request.auth.uid`, and `request.auth.token.email_verified == true`.
2. **Zero PII Exposure**: Leaderboard documents contain only public gameplay metrics (`displayName`, optional `avatarUrl`, `highScore`, `unlockedLevel`, `totalStars`, `isPublic`, `createdAt`, `updatedAt`). No email, phone, password hash, or private account data may ever be written.
3. **Rule-Enforced Public Queries**: `allow list` explicitly checks `resource.data.isPublic == true` rather than delegating filtering to the client.
4. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create & update) must equal `request.time`.
5. **Bounded Types & Strict Schema**: Every string has explicit min/max `.size()` bounds; numeric stats are bounded (`highScore` 0..100,000,000, `unlockedLevel` 1..10,000, `totalStars` 0..30,000); unknown/shadow fields are rejected via `keys().hasAll(...) && keys().hasOnly(...)` and `affectedKeys().hasOnly(...)`.
6. **ID Poisoning Guard**: Every single-document path operation (`get`, `create`, `update`, `delete`) enforces `isValidId(entryId)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`).

## The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Anonymous/unauthenticated `setDoc('/leaderboard/uid1', ...)` -> Denied.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempting create/update -> Denied.
3. **Identity Spoofing (Path Mismatch)**: User `uidA` writing to `/leaderboard/uidB` -> Denied.
4. **Identity Spoofing (Body Mismatch)**: User `uidA` writing to `/leaderboard/uidA` with `ownerId: "uidB"` -> Denied.
5. **Shadow / Ghost Field Injection**: Adding `isAdmin: true` or `role: "moderator"` on create or update -> Denied.
6. **ID Poisoning**: Creating `/leaderboard/${'a'.repeat(200)}` or `/leaderboard/bad$id!` -> Denied.
7. **Display Name Exhaustion / Empty**: `displayName: ""` or `displayName: "x".repeat(200)` -> Denied.
8. **Client-Forged Timestamp**: Setting `createdAt` or `updatedAt` to a client `Timestamp` != `request.time` -> Denied.
9. **Mutating Immutable `createdAt` / `ownerId`**: Updating `createdAt` or `ownerId` after creation -> Denied.
10. **Negative / Out-of-Bounds Score Tampering**: `highScore: -50`, `unlockedLevel: 0`, or `highScore: 999999999999` -> Denied.
11. **Type Poisoning**: Updating `highScore: "999999"` (string instead of number) or `isPublic: "true"` -> Denied.
12. **Unscoped List Query**: Querying `/leaderboard` without filtering `where('isPublic', '==', true)` -> Denied when evaluating `resource.data.isPublic == true`.
