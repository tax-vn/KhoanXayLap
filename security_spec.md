# Security Specification — XAYLAP-KHOAN PRO Firestore Rules

## 1. Data Invariants
1. **Strict Owner Isolation (Zero PII Leakage):** Every workspace document (`/users/{userId}`, `/companies/{companyId}`, `/workers/{workerId}`, `/projects/{projectId}`) contains confidential corporate tax/bank data or personal worker PII (CCCD, MST cá nhân, home address). Only the authenticated, email-verified user whose `request.auth.uid == userId` may read, list, create, update, or delete their own documents.
2. **Master Gate Relational Integrity:**
   - A `CompanyDoc` cannot be created or updated unless its parent `/users/{userId}` document exists and belongs to `request.auth.uid`.
   - A `WorkerDoc` or `ProjectDoc` cannot be created or updated unless its parent `/users/{userId}/companies/{companyId}` document exists and has `ownerId == request.auth.uid`.
3. **Strict Schema & No Ghost Fields:** Every document write must satisfy `hasAll(...) && hasOnly(...)` on create and `affectedKeys().hasOnly(...)` on update, with explicit type and `.size()` bounds on every string and array.
4. **Immutability & Temporal Integrity:** `ownerId`, `id`, `companyId`, and `createdAt` are immutable after creation. `createdAt == request.time` on create; `updatedAt == request.time` on both create and update.
5. **Path ID Poisoning Protection:** Every single-document path variable (`userId`, `companyId`, `workerId`, `projectId`) must match `^[a-zA-Z0-9_\-]+$` with length `<= 128`.
6. **Bounded Arrays:** `ProjectDoc.batches` is strictly bounded to `.size() <= 24`, with element type checked (`batches[0] is map` when non-empty).

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unauthenticated Read:** `GET /users/uid_alice/companies/comp_1/workers/w_1` with `auth = null`.
2. **Unverified Email Write:** `CREATE /users/uid_alice` with `auth.uid = "uid_alice"` and `auth.token.email_verified = false`.
3. **Cross-Tenant PII Read:** `GET /users/uid_alice/companies/comp_1/workers/w_1` as `auth.uid = "uid_bob"` (`email_verified = true`).
4. **Cross-Tenant List Scraping:** `LIST /users/uid_alice/companies/comp_1/workers` as `auth.uid = "uid_bob"`.
5. **Identity Spoofing on Create:** `CREATE /users/uid_alice/companies/comp_1` with `ownerId: "uid_bob"` while authenticated as `uid_alice`.
6. **Shadow / Ghost Field Injection:** `UPDATE /users/uid_alice/companies/comp_1` adding `{ "isAdmin": true }` or `{ "ghostField": "pwned" }`.
7. **Immutable Field Tampering (`ownerId` / `createdAt`):** `UPDATE /users/uid_alice/companies/comp_1` modifying `ownerId` or `createdAt`.
8. **Client-Forged Timestamp:** `CREATE /users/uid_alice/companies/comp_1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
9. **Orphan Subcollection Write:** `CREATE /users/uid_alice/companies/nonexistent_comp/workers/w_1` when parent company does not exist.
10. **ID Poisoning Attack:** `CREATE /users/uid_alice/companies/comp..evil$id` or an ID exceeding 128 characters.
11. **Value Poisoning / Resource Exhaustion:** `UPDATE /users/uid_alice/companies/comp_1/workers/w_1` with `fullName` of 5,000 characters or invalid enum `role: "SUPER_ADMIN"`.
12. **Unbounded Batch Array Injection:** `UPDATE /users/uid_alice/companies/comp_1/projects/proj_1` with `batches` containing 25 elements or non-map element `[ "not-a-map" ]`.
