# MputPos Security Specification

## 1. Data Invariants
1. **User Isolation & PII Protection**: `/users/{userId}` stores `ownerEmail` (PII). Only `request.auth.uid == userId` with `email_verified == true` may read or write this document.
2. **PII-Free Public Storefront**: `/storefronts/{userId}` contains ONLY public catalog data (`storeName`, `logoUrl`, `isOpen`, `targetSheetId`, `areas`, `menuItems`) with zero owner PII (`ownerEmail`, `ownerName`, financial data, or existing orders). Single-document `get` is allowed publicly only when `isOpen == true`; `list` is permanently denied (`false`).
3. **Write-Only Customer Order Intake**: `/storefronts/{userId}/publicOrders/{publicOrderId}` allows public `create` only when the parent storefront exists and `isOpen == true`, with strict field validation (`customerName` 1..100, `items` 1..50, `totalAmount >= 0`, `createdAt == request.time`). Public `get`, `list`, `update`, and `delete` are denied; only the verified owner (`isOwner(userId)`) may read, list, and delete incoming submissions to sync them into `/users/{userId}/orders`.
4. **Master Gate Parent Existence**: Subcollections (`/sheets`, `/areas`, `/menuItems`, `/orders`, `/expenses`) require the parent `/users/{userId}` document to exist on single-document operations (`get`, `create`, `update`, `delete`).
5. **Referential Integrity on Create**: Creating an `Order` or `Expense` requires the referenced `sheetId` document in `/users/{userId}/sheets/{sheetId}` to exist, and `Order` requires `areaId` in `/users/{userId}/areas/{areaId}` to exist.
6. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
7. **Bounded Payloads**: All strings, numbers, and arrays enforce strict size bounds matching `firebase-blueprint.json` (`logoUrl` & `imageUrl` <= 220000 chars, `items` <= 50, `variants` <= 20, `addons` <= 20, stock counts `0..1000000`).
8. **Zero Query Delegation**: All `allow list` rules explicitly enforce `isOwner(userId)` paired with `resource.data.ownerId == request.auth.uid` (or `resource.data.storeId == request.auth.uid` on `publicOrders`) without `get()`/`exists()` lookups.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read/write to `/users/uid1`.
2. Authenticated User B reading `/users/uid1` (PII leak).
3. Unverified email (`email_verified: false`) writing to `/users/uid1/orders/ord1`.
4. Shadow field injection (`isAdmin: true`) on `UserStore` or `PublicStorefront` create.
5. Identity spoofing (`ownerId: "other-uid"`) when creating a `Sheet` or `Order`.
6. Modifying `ownerId` or `createdAt` during an `Order` update.
7. Client-forged timestamp (`createdAt` != `request.time`) on `MenuItem` or `PublicOrderSubmission` create.
8. Listing `/storefronts` (`allow list: false`) or listing `/storefronts/uid1/publicOrders` as non-owner.
9. Reading `/storefronts/uid1` publicly when `isOpen == false`, or submitting to `publicOrders` when `isOpen == false`.
10. Unbounded array injection (`items` > 50 or `items` empty `[]`) on `Order` or `PublicOrderSubmission`.
11. Negative pricing or negative stock (`basePrice: -5000`, `totalAmount: -1`, `stockAci: -5`).
12. Orphaned `Order` referencing non-existent `sheetId` or `areaId`.
