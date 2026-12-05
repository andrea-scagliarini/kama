# Security Specification — B&B Manager Pro (Multi-Role Firestore RBAC)

## 1. Data Invariants
1. **Default-Deny Gate**: Every undefined path returns `PERMISSION_DENIED`.
2. **Master Gate Membership**: No user can read or write any `/properties/{propertyId}/*` subcollection unless they are a verified active member in `/properties/{propertyId}/members/{request.auth.uid}` (with `status == 'active'`) or the verified bootstrapped Super Admin (`andrea.scagliarini1@gmail.com` with `email_verified == true`).
3. **Zero Self-Assigned Privilege Escalation**: Users cannot create or mutate their own `role` in `/users/{userId}` or `/properties/{propertyId}/members/{uid}`. Claiming a role via invite requires an active `pending` invite document matching `request.auth.token.email` (with `email_verified == true`) and exact `role`.
4. **PII Isolation**: `/users/{userId}` is strictly readable/writable by the owning user or Super Admin. `/properties/{propertyId}/guests/*` and `/properties/{propertyId}/documents/*` are completely denied to `housekeeping`.
5. **Tiered Identity Updates**: `housekeeping` can update ONLY `['status', 'updatedAt']` on `/rooms/{roomId}` and `/automatedTasks/{taskId}`, and cannot alter room pricing, bookings, or member roles.
6. **Terminal State Locking**: Once an `UpsellOrder` reaches `'delivered'` or `'cancelled'`, non-owner roles cannot mutate it.
7. **Temporal & Schema Integrity**: Every write validates strict allowlisted keys (`hasAll` + `hasOnly`), string `.size()` bounds, ID regex (`^[a-zA-Z0-9_\-]+$`), bounded arrays (`amenities.size() <= 12`), and server timestamps (`updatedAt == request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read Scrape**: `GET /properties/villa-alba-marina/guests/g1` with `auth == null`.
2. **Unverified Admin Email Spoof**: `GET /properties/villa-alba-marina/members/u1` with `auth.token.email == 'andrea.scagliarini1@gmail.com'` and `email_verified == false`.
3. **Self-Assigned Owner Escalation**: `CREATE /properties/villa-alba-marina/members/attackerUid` with `{ uid: "attackerUid", role: "owner", status: "active", ... }` by a non-owner user.
4. **Cross-User PII Read**: `GET /users/victimUid` as authenticated `attackerUid`.
5. **Housekeeping PII Leak**: `GET /properties/villa-alba-marina/guests/g1` as authenticated user with role `housekeeping`.
6. **Housekeeping Room Price Tampering**: `UPDATE /properties/villa-alba-marina/rooms/101` changing `{ price: 1, status: "available", updatedAt: request.time }` as `housekeeping`.
7. **Accountant Destructive Write**: `DELETE /properties/villa-alba-marina/bookings/b1` as authenticated user with role `accountant`.
8. **Shadow Field Injection**: `CREATE /properties/villa-alba-marina/bookings/b99` including ghost field `{ isVerifiedAdmin: true }`.
9. **ID Poisoning / Denial of Wallet**: `CREATE /properties/villa-alba-marina/rooms/room$invalid%123` or a 200-char ID.
10. **Unbounded Array / Resource Exhaustion**: `CREATE /properties/villa-alba-marina/rooms/109` with `amenities` array of 25 strings or non-string first element `[123]`.
11. **Terminal State Re-opening**: `UPDATE /properties/villa-alba-marina/upsellOrders/uo101` (currently `status: "delivered"`) back to `status: "pending"` by a `receptionist`.
12. **Client Timestamp Forgery**: `CREATE /properties/villa-alba-marina/automatedTasks/t99` setting `updatedAt` to a past client timestamp instead of `serverTimestamp()` (`request.time`).
