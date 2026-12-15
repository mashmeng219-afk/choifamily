# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Invite Code Isolation**: Invite codes and the global room code list live exclusively on the Node server (`./data/rooms.json`) and are NEVER stored in a client-readable Firestore collection or exposed by any list endpoint.
2. **Membership Gate**: Every room document and subcollection (`/rooms/{roomId}`, `members`, `colorClaims`, `events`, `memos`, `reactions`) is readable and writable ONLY by verified members (`exists(/databases/$(database)/documents/rooms/$(roomId)/members/$(request.auth.uid))`).
3. **Server-Verified Room Entry**: Creating `/rooms/{roomId}/members/{uid}` requires `hashing.sha256(incoming().joinKey) == roomData.joinKeyHash`, where `joinKey` is a 256-bit secret issued by the Node server ONLY after verifying a valid invite code (`POST /api/rooms/verify-invite`).
4. **Exclusive Symbolic Color Lock**: Each `/rooms/{roomId}/colorClaims/{colorId}` (`c01`..`c12`) enforces `allow update: if false;` and `allow delete: if existing().uid == request.auth.uid`, preventing concurrent overwrites via Firestore transactions.
5. **PII Isolation**: `/users/{userId}` containing `email` is strictly restricted to `isOwner(userId)`.
6. **File Access Confinement**: Profile image uploads and downloads via `/api/rooms/:roomId/upload` and `/api/rooms/:roomId/files/:fileId` require a verified Firebase ID token and server-side room membership verification plus path confinement.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Non-member room read**: `get /rooms/room_1` by `uid_outsider` -> DENIED.
2. **Direct member creation without valid `joinKey`**: `create /rooms/room_1/members/uid_outsider` with `{ joinKey: "wrong_key_1234567890" }` -> DENIED (`sha256` mismatch).
3. **Shadow field injection on member creation**: `create /rooms/room_1/members/uid_user` with extra `{ isAdmin: true }` -> DENIED (`hasOnly` check).
4. **Role escalation on member creation**: `create /rooms/room_1/members/uid_user` on another user's room with `{ role: "owner" }` -> DENIED.
5. **Hijacking another user's color claim**: `update /rooms/room_1/colorClaims/c01` or `delete /rooms/room_1/colorClaims/c01` by `uid_other` -> DENIED.
6. **Invalid color ID outside 12 colors**: `create /rooms/room_1/colorClaims/c99` -> DENIED (`colorId` regex check).
7. **Event creation by non-member**: `create /rooms/room_1/events/ev_1` by `uid_outsider` -> DENIED.
8. **Author spoofing on event creation**: `create /rooms/room_1/events/ev_1` by `uid_member` with `{ authorId: "uid_victim" }` -> DENIED (`incoming().authorId == request.auth.uid`).
9. **Editing another member's event**: `update /rooms/room_1/events/ev_owner` by `uid_member2` -> DENIED.
10. **PII leak across users**: `get /users/uid_victim` by `uid_attacker` -> DENIED.
11. **Oversized payload / ID poisoning**: `create /rooms/room_1/events/<200-char-invalid-id>` or `title` > 80 chars -> DENIED.
12. **Timestamp spoofing**: `create /rooms/room_1/memos/m1` with backdated `createdAt` (`!= request.time`) -> DENIED.
