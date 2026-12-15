# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Invite Code Lookup Isolation**: `/inviteCodes/{codeHash}` is keyed by SHA-256 hex of the normalized invite code (`0116`), allows `get` only to verified users who already know the code, and strictly forbids `list` (`allow list: if false;`) so no user can enumerate or scrape invite codes.
2. **Membership Gate**: Every room document and subcollection (`/rooms/{roomId}`, `members`, `colorClaims`, `events`, `memos`, `reactions`, `stories`, `storyViews`, `bubbles`) is readable and writable ONLY by verified members (`exists(/databases/$(database)/documents/rooms/$(roomId)/members/$(request.auth.uid))`).
3. **Rule-Enforced Room Entry**: Creating `/rooms/{roomId}/members/{uid}` requires `incoming().inviteCode == getAfter(/databases/$(database)/documents/rooms/$(roomId)).data.inviteCode`, preventing outsiders from joining rooms without knowing the room's stored invite code.
4. **Exclusive Symbolic Color Lock**: Each `/rooms/{roomId}/colorClaims/{colorId}` (`RRGGBB`) enforces `allow update: if false;` and `allow delete: if existing().uid == request.auth.uid`, preventing concurrent overwrites via Firestore transactions.
5. **PII Isolation**: `/users/{userId}` containing `email` is strictly restricted to `isOwner(userId)`.
6. **Inline Avatar & Story Validation**: Member avatars (`<= 100KB` base64 data URL) and 24-hour stories (`<= 700KB` base64 data URL) are strictly size- and regex-validated inside Firestore rules.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Non-member room read**: `get /rooms/room_1` by `uid_outsider` -> DENIED.
2. **Invite code enumeration**: `list /inviteCodes` by any user -> DENIED.
3. **Direct member creation without matching `inviteCode`**: `create /rooms/room_1/members/uid_outsider` with `{ inviteCode: "9999" }` -> DENIED (`inviteCode` mismatch).
4. **Shadow field injection on member creation**: `create /rooms/room_1/members/uid_user` with extra `{ isAdmin: true }` -> DENIED (`hasOnly` check).
5. **Role escalation on member creation**: `create /rooms/room_1/members/uid_user` on another user's room with `{ role: "owner" }` -> DENIED.
6. **Hijacking another user's color claim**: `update /rooms/room_1/colorClaims/192A51` or `delete /rooms/room_1/colorClaims/192A51` by `uid_other` -> DENIED.
7. **Invalid color ID**: `create /rooms/room_1/colorClaims/INVALID` -> DENIED (`colorId` regex check).
8. **Event creation by non-member**: `create /rooms/room_1/events/ev_1` by `uid_outsider` -> DENIED.
9. **Author spoofing on event creation**: `create /rooms/room_1/events/ev_1` by `uid_member` with `{ authorId: "uid_victim" }` -> DENIED (`incoming().authorId == request.auth.uid`).
10. **Editing another member's event**: `update /rooms/room_1/events/ev_owner` by `uid_member2` -> DENIED.
11. **PII leak across users**: `get /users/uid_victim` by `uid_attacker` -> DENIED.
12. **Timestamp spoofing & expired story read**: `create /rooms/room_1/memos/m1` with backdated `createdAt` or `get /rooms/room_1/stories/old` after 24h -> DENIED.
