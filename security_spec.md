# Security Specification — Dipika Electronic Center (My Business Manager)

## 1. Data Invariants
1. Every business document and subcollection sits strictly under `/businesses/{businessId}/...` where `businessId == request.auth.uid`.
2. Every write requires an authenticated user with `request.auth.token.email_verified == true`.
3. `ownerId` is immutable and must equal `request.auth.uid` on both create and update.
4. All document IDs (`businessId`, `partyId`, `productId`, `importId`, `saleId`, etc.) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars.
5. `auditLogs` are append-only (`allow update, delete: if false;`) to preserve accounting integrity.
6. All strings have strict `.size()` upper bounds, and all arrays (`roles`, `items`, `imageIds`) are capped to prevent denial-of-wallet attacks.
7. Timestamps (`createdAt`, `updatedAt`) are enforced to equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All MUST return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B reads `/businesses/{userA}/sales/inv1`.
2. **Unverified Email Write**: User with `email_verified: false` creates `/businesses/{uid}/parties/p1`.
3. **Owner Spoofing**: User A creates `/businesses/{userA}/sales/s1` with `ownerId: userB`.
4. **ID Poisoning**: Creating a document with ID exceeding 128 chars or containing `$` / spaces.
5. **Shadow Field Injection**: Updating `/businesses/{uid}/parties/p1` with `{ isAdmin: true }`.
6. **Negative Price / Overflow**: Creating a payment with `amount: -5000` or string `"100"`.
7. **Timestamp Forgery**: Creating a sale with client-forged `createdAt` in 2020 instead of `request.time`.
8. **Audit Log Tampering**: Attempting to update or delete `/businesses/{uid}/auditLogs/log1`.
9. **Immutable Field Overwrite**: Updating a sale to change its `ownerId` or `createdAt`.
10. **Unbounded Items Array**: Creating a sale invoice with 500 line items.
11. **Oversized Attachment Blob**: Uploading a 2MB base64 string into `/businesses/{uid}/attachments/a1`.
12. **Blanket List Query**: Unauthenticated or cross-tenant `list` query on `/businesses/{userA}/parties`.
