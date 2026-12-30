# Security Specification — ZusPiterWorld 2026 Shared 2P World Saves

## 1. Data Invariants
1. **Default Deny**: All unmatched Firestore paths deny read and write (`match /{document=**} { allow read, write: if false; }`).
2. **Verified Identity**: Every read/write requires `request.auth != null && request.auth.token.email_verified == true`.
3. **Zero PII in Firestore**: No emails, phone numbers, or addresses are ever stored in `/users`, `/worlds`, or `/worldCodes`.
4. **Strict Ownership & Membership**:
   - `/users/{userId}`: Only `request.auth.uid == userId` may read/write; `allow list: if false`.
   - `/worlds/{worldId}`: Only users in `resource.data.memberIds` (bounded 1..2 UIDs) may `get` or `list`. Only `ownerId` may `delete`.
   - `/worldCodes/{code}`: `allow list: if false` (no scraping). Only `ownerId` may `create` (atomically paired with `/worlds/{worldId}` via `existsAfter`) or `delete`.
5. **Immutable & Server-Timestamped Fields**: `createdAt == request.time` on create and immutable on update; `updatedAt == request.time` on create & update; `ownerId`, `worldId`, `inviteCode` are immutable; `partnerId` is immutable once bound.
6. **Action-Based Updates & No Shadow Fields**: Every update runs `isValid*()` and restricts changed keys via `affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Fail -> PERMISSION_DENIED)
1. **Unauthenticated read** of `/worlds/w_abc123`.
2. **Unverified email write** (`email_verified: false`) creating `/users/u1`.
3. **Cross-user profile read** (`uid: u2` reading `/users/u1`).
4. **Blanket list scraping** of `/worldCodes` or `/users`.
5. **Identity spoofing on world create** (`ownerId: 'victim'` when `auth.uid: 'attacker'`).
6. **Shadow / ghost field injection** (`isAdmin: true` on `/worlds/w_1` create or update).
7. **ID poisoning** (150-char or slash-containing `worldId` / invalid `inviteCode`).
8. **Member array overflow** (`memberIds` with 3 UIDs on create or join).
9. **Partner hijack** (3rd user trying to overwrite an already-bound `partnerId`).
10. **Immutable field tampering** (member modifying `ownerId`, `inviteCode`, or `createdAt` during save).
11. **Timestamp spoofing** (client-forged `updatedAt != request.time` or non-incrementing `version`).
12. **Value poisoning** (`name` > 60 chars, `lastSavedRole: 'admin'`, `coins: -50`, or `state` not a map).
