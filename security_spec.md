# Security Specification — جرد الكافية (Central Admin & Offline Sync)

## 1. Data Invariants
1. **Single Super Admin Authority**: Only the verified owner account (`sevoobasha@gmail.com` with `email_verified == true`) or a trusted entry in `admins/{uid}` can act as Super Admin. No client can create or escalate into `super_admin`.
2. **Account Verification Gate**: Only `status == 'verified'` manager accounts can submit operational sync records or read shared snapshots. `new`, `pending`, `suspended`, and `cancelled` accounts are blocked at the database rule level.
3. **Granular RBAC Enforcement**: Every `syncOperations` create verifies that the authenticated manager's `managerAccess/{uid}.permissions` explicitly grants the matching operation type (not `'denied'` and not `'view_only'`).
4. **PII Isolation**: `managerAccounts` (emails, phones, notes) can only be read by Super Admin or the owning account (`linkedUid == request.auth.uid`). Managers cannot read other managers' accounts or operations.
5. **Idempotent Immutable Sync**: `syncOperations/{opId}` allows `create` only (never duplicate overwrite or delete), enforcing `actorUid == request.auth.uid` and `syncedAt == request.time`.
6. **Immutable Audit Trail**: `auditLogs` is append-only (`update: false`, `delete: false`) and readable exclusively by Super Admin.
7. **Historical Integrity**: Cancelled manager accounts keep all their historical `syncOperations` and `auditLogs`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Self-Escalation to Super Admin**: Manager writes `managerAccounts/{id}` with `role: "super_admin"`.
2. **Self-Verification**: Pending manager updates `managerAccess/{uid}` setting `status: "verified"`.
3. **Email Spoofing**: Unverified token (`email_verified: false`) claims `email: "sevoobasha@gmail.com"`.
4. **Ghost/Shadow Field**: Manager creates `syncOperations/{opId}` with extra field `isAdminApproved: true`.
5. **Actor Spoofing**: Manager A creates `syncOperations/{opId}` with `actorUid: "manager-B-uid"`.
6. **Duplicate Overwrite**: Manager replays an existing `syncOperations/{opId}` via `update`.
7. **History Deletion**: Manager deletes a `syncOperations/{opId}` or `auditLogs/{logId}` document.
8. **Cross-Manager Snooping**: Manager A lists `syncOperations` without `actorUid == request.auth.uid`.
9. **Audit Log Exfiltration**: Manager lists or reads `auditLogs`.
10. **Permission Bypass**: Cashier (where `purchases_create: "denied"`) attempts to create `syncOperations` with `opType: "purchase"`.
11. **ID Poisoning**: Creating a document with a 500-char ID or invalid characters (`../admin`).
12. **Client Timestamp Forgery**: Creating `syncOperations` or `auditLogs` with a backdated timestamp instead of `request.time`.
