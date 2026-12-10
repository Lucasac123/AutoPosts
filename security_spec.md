# Security Specification & Dirty Dozen Audit — AutoPosts

## 1. Data Invariants
1. **PII Isolation**: `users/{userId}` stores personal `email`, UI theme, and agent avatar preferences (AI and Canva keys live exclusively in server/Vercel environment variables). Only the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`) may read, create, update, or delete their document. Listing `/users` is strictly denied (`allow list: if false`).
2. **Master Gate on Conversations**: A `users/{userId}/conversations/{conversationId}` document may only exist if the parent `users/{userId}` document exists (`exists(/databases/$(database)/documents/users/$(userId))`) and `ownerId == userId == request.auth.uid`.
3. **Immutable Ownership & Creation Time**: `uid`, `ownerId`, `id`, and `createdAt` cannot be altered after creation. `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Key & Size Bounds**: Every document enforces `keys().hasAll(...) && keys().hasOnly(...)` on write and `affectedKeys().hasOnly(...)` on update, preventing shadow fields, role injection, or 1MB payload exhaustion.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/users/userA`.
2. Unauthenticated `list` on `/users`.
3. Authenticated `userB` attempting `get` on `/users/userA` (cross-user PII/key read).
4. Authenticated `userA` with `email_verified: false` attempting `create` on `/users/userA`.
5. `userA` attempting `create` on `/users/userA` with shadow field `{ isAdmin: true }`.
6. `userA` attempting `create` on `/users/userA` with `theme: "rainbow"` (invalid enum).
7. `userA` attempting `update` on `/users/userA` changing `createdAt` or `uid`.
8. `userA` attempting `create` on `/users/userA/conversations/conv1` when parent `/users/userA` does not exist.
9. `userB` attempting `list` or `get` on `/users/userA/conversations`.
10. `userA` attempting `create` on `/users/userA/conversations/conv1` with `ownerId: "userB"` (identity spoofing).
11. `userA` attempting `create` on `/users/userA/conversations/` with an invalid 200-char or special-char document ID (`bad$id`).
12. `userA` attempting `update` on `/users/userA/conversations/conv1` with `messages` array length > 80 or `title` > 160 chars.
