# Security Specification & Red-Team Spec

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: All customer records (`name`, `accountNumber`, `mobile`, `address`, `notes`), user preferences, and daily call queues live under `/users/{userId}/...` and can ONLY be read, listed, created, updated, or deleted when `request.auth != null`, `request.auth.token.email_verified == true`, `request.auth.uid == userId`, and `resource.data.ownerId == request.auth.uid` (for existing documents) / `request.resource.data.ownerId == request.auth.uid` (for incoming writes).
2. **Path & ID Hardening**: Every document ID (`userId`, `customerId`, `settingId`, `dateKey`) MUST satisfy `isValidId()` (`size() <= 128` and `^[a-zA-Z0-9_\-]+$`) on single-document operations (`get`, `create`, `update`, `delete`). `settingId` is strictly restricted to `'preferences'`, and `dateKey` MUST match `^[0-9]{4}-[0-9]{2}-[0-9]{2}$` and equal `incoming().date`.
3. **Strict Key Allowlisting**: Every `create` verifies `keys().hasAll(...)` and `keys().hasOnly(...)` matching `firebase-blueprint.json`. Every `update` explicitly validates `isValid[Entity](incoming())` AND restricts modified fields using `incoming().diff(existing()).affectedKeys().hasOnly([...])`.
4. **Immutable Ownership & Creation Metadata**: `id`, `ownerId`, `createdAt`, `clientCreatedAt` (and `date` on daily queues) MUST never change after creation.
5. **Server Timestamp Integrity**: `createdAt` on create and `updatedAt` on both create and update MUST equal `request.time`.
6. **Bounded Strings & Arrays**: All string fields have explicit `.size()` bounds; `calledDates` is bounded to `<= 365` strings; `callHistory` is bounded to `<= 50` maps; `customerIds` is bounded to `<= 500` strings.

---

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Cross-User PII Read / List Attempt**: User `attacker_uid` attempts `get` or `list` on `/users/victim_uid/customers` -> **DENIED** (`userId != request.auth.uid` & `resource.data.ownerId != request.auth.uid`).
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `/users/{uid}/customers/cust_1` -> **DENIED** (`email_verified == true` required).
3. **Owner UID Spoofing on Create**: User `attacker_uid` writes to `/users/attacker_uid/customers/cust_1` with `ownerId: "victim_uid"` -> **DENIED** (`incoming().ownerId == request.auth.uid` fails).
4. **Ghost / Shadow Field Injection**: User includes extra undocumented key `isAdmin: true` or `shadowTag: "x"` in customer create or update -> **DENIED** (`hasOnly` rejects unknown keys).
5. **Document ID Poisoning (1.5KB / Invalid Chars)**: Create `/users/{uid}/customers/bad$id!...` or 500-char ID -> **DENIED** (`isValidId(customerId)` fails).
6. **Client Timestamp Forgery**: Create or update customer with `createdAt: "2020-01-01T00:00:00Z"` or client `Date` instead of `request.time` -> **DENIED** (`incoming().createdAt == request.time` / `updatedAt == request.time` fails).
7. **Immutable Field Tampering on Update**: Update customer attempting to mutate `ownerId`, `id`, or `createdAt` -> **DENIED** (`affectedKeys().hasOnly(...)` & immutability checks fail).
8. **Oversized Notes / Denial-of-Wallet Payload**: Create or update customer with 5,000-char `notes` (limit `2000`) or 300-char `name` (limit `120`) -> **DENIED** (`size()` guard fails).
9. **Invalid Enum Value**: Set `color: "neon_pink"` on customer or `theme: "rainbow"` / `language: "fr"` on settings -> **DENIED** (`in [...]` enum guard fails).
10. **Unbounded Array / Type Poisoning**: Set `calledDates` with 400 elements (limit `365`) or `[12345]` (non-string first element) -> **DENIED** (`size() <= 365` and `calledDates[0] is string` fail).
11. **Arbitrary Settings Doc ID**: Create `/users/{uid}/settings/admin_overrides` instead of `preferences` -> **DENIED** (`settingId == 'preferences'` fails).
12. **Daily Queue Date / Goal Boundary Bypass**: Write `dailyCallGoal: 9999` (limit `1..500`) or malformed `dateKey: "invalid"` -> **DENIED** (integer range and date regex guards fail).
