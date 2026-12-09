# Security Specification (`drivers` Collection)

## 1. Data Invariants
1. **Owner Isolation**: Every `Driver` document in `/drivers/{driverId}` MUST contain `ownerId == request.auth.uid`, and only the owner can `get`, `list`, `create`, `update`, or `delete` their records.
2. **Verified Identity**: All mutations (`create`, `update`, `delete`) require `request.auth != null` and `request.auth.token.email_verified == true`.
3. **Strict Schema & No Shadow Fields**: Documents MUST contain exact keys `['ownerId', 'name', 'cpf', 'phone', 'plate', 'submittedDate', 'status', 'notes', 'createdAt', 'updatedAt']`.
4. **Immutable Ownership & Creation Time**: `ownerId` and `createdAt` are immutable after creation; `updatedAt` and `createdAt` MUST equal `request.time`.
5. **Bounded Payload & Valid Enum**: String fields enforce strict `.size()` limits (`name` 1..120, `cpf` 0..20, `phone` 0..30, `plate` 0..40, `notes` 0..1000, `submittedDate` YYYY-MM-DD), `status` must be in `['enviado', 'em_analise', 'pendente_doc', 'aprovado', 'recusado']`, and document IDs must match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated List/Read**: Calling `getDocs(collection(db, 'drivers'))` without auth.
2. **Cross-Tenant List**: User B listing `/drivers` without `where('ownerId', '==', userB.uid)`.
3. **Cross-Tenant Get**: User B calling `getDoc(doc(db, 'drivers', userADriverId))`.
4. **Identity Spoofing on Create**: User A creating a driver with `ownerId: 'userB'`.
5. **Unverified Email Mutation**: User with `email_verified: false` creating or updating a driver.
6. **Shadow Field Injection**: Creating/updating with an extra ghost key `{ isAdmin: true }`.
7. **Invalid Document ID Poisoning**: Creating `/drivers/../../bad$id` or 200-char ID.
8. **Oversized Notes Resource Poisoning**: Creating/updating `notes` with 5,000 characters (> 1,000 limit).
9. **Empty Driver Name**: Creating/updating `name: ""`.
10. **Invalid Status Enum**: Updating `status: "hacked_status"`.
11. **Client Timestamp Forgery**: Creating with `createdAt: new Date('2020-01-01')` instead of `request.time`.
12. **Immutable Field Mutation**: Updating `ownerId` or `createdAt` on an existing document.
