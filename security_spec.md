# Security Specification — Subscription & Isolated Accounting Workspaces

## 1. Data Invariants
1. **No Plaintext Codes Exposed to Non-Admins**: Plain activation codes (`adminCodes`) are readable and listable ONLY by verified admins (`isAdmin()`). Non-admins cannot `list` `activationCodes` or `subscriptions`.
2. **Atomic Code Redemption**: A user can create or update `/subscriptions/{uid}` ONLY in an atomic `writeBatch` alongside updating `/activationCodes/{codeHash}` from `status == 'active'` to `status == 'used'` with `boundDeviceId` and `assignedUid == request.auth.uid`.
3. **Server-Enforced Expiration**: `expiresAt` during redemption must fall within `request.time + durationDays` (±5 minutes), preventing client-side clock tampering or arbitrary expiry extension.
4. **Device Binding & Admin Unbind**: A redeemed code is permanently bound to `boundDeviceId` and cannot be reused on another device or account unless an admin clears `deviceId` / `boundDeviceId`.
5. **Workspace Isolation & Subscription Gate**: Every document under `/workspaces/{userId}/*` enforces `ownerId == request.auth.uid`, verified email, strict schema checks, and an active non-expired `/subscriptions/{userId}` document (or `isAdmin()` for the admin's own workspace). Specifically `/workspaces/{userId}/meta/{docId}` accepts only `'settings'` or `'orderColumns'` with distinct strict schema validators.
6. **Support Contact Privacy**: `/supportMessages/{messageId}` allows verified users to create messages scoped to their own `ownerId == request.auth.uid` with `recipientEmail == 'akram2021kimo@gmail.com'`, while listing/updating/deleting all messages is restricted to admins (`isAdmin()`).

## 2. Adversarial Payloads ("Dirty Dozen")
1. Unauthenticated read on `/adminCodes` -> `PERMISSION_DENIED`
2. Non-admin `list` query on `/activationCodes` -> `PERMISSION_DENIED`
3. Non-admin `get` on `/adminCodes/{hash}` -> `PERMISSION_DENIED`
4. Non-admin `create` on `/subscriptions/{uid}` without consuming an active `/activationCodes/{hash}` -> `PERMISSION_DENIED`
5. User redeeming an already `'used'` or `'revoked'` code -> `PERMISSION_DENIED`
6. User tampering `expiresAt` to 10 years in the future during code redemption -> `PERMISSION_DENIED`
7. User adding a ghost field (`isAdmin: true`) to `/subscriptions/{uid}` -> `PERMISSION_DENIED`
8. Email spoofing (`email == 'akram2021kimo@gmail.com'` with `email_verified == false`) -> `PERMISSION_DENIED`
9. User writing `/workspaces/{otherUid}/orders/{id}` or `/workspaces/{otherUid}/meta/orderColumns` -> `PERMISSION_DENIED`
10. User with expired or revoked subscription reading/writing `/workspaces/{uid}/orders/{id}` -> `PERMISSION_DENIED`
11. User injecting oversized string (> 128 chars) as document ID `{orderId}` -> `PERMISSION_DENIED`
12. Non-admin trying to extend `expiresAt` or change `status` on `/subscriptions/{uid}`, or list/update another user's `/supportMessages` -> `PERMISSION_DENIED`
