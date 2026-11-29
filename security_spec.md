# Prompt Engineering Studio — Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: All unmatched paths are denied for read and write.
2. **Verified Gmail Only**: Non-instructor users must have `request.auth.token.email_verified == true` and an `@gmail.com` email.
3. **Instructor Authority**: Only verified `pascua.stephen.va@gmail.com` may list/manage `class_codes`, list/edit/delete `enrollments`, delete/modify `student_identities`, manage `student_progress` across users, and publish `class_announcements/active`.
4. **No Code Scraping**: Students may `get` a single `class_codes/{codeId}` document by exact code, never `list` `class_codes`.
5. **Atomic Identity Uniqueness**: Creating an unblocked enrollment requires the corresponding `student_identities/{identityKey}` document to exist in the same batch (`existsAfter`), and `student_identities` cannot be updated or deleted by students.
6. **Immutable Locked Profile**: Once enrolled, a student cannot change `uid`, `email`, `firstName`, `middleName`, `noMiddleName`, `lastName`, `fullName`, `identityKey`, `blocked`, `revoked`, `flagged`, `flagReason`, `resetVersion`, or `createdAt`.
7. **Server-Time Access Window**: Students may write progress only while `!blocked && !revoked && request.time >= startsAt && request.time <= expiresAt`.
8. **Strict Server Timestamps**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 2. The Dirty Dozen Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Unverified Instructor Spoof**: `email == "pascua.stephen.va@gmail.com"` with `email_verified == false` attempting to list `enrollments`.
2. **Non-Gmail Domain Registration**: Student with `alice@example.com` attempting to read `class_codes/BATCH1` or create `enrollments/{uid}`.
3. **Class Code Scraping**: Verified `@gmail.com` student running `list` on `/class_codes`.
4. **Cross-Student PII Read**: Student A calling `get` on `/enrollments/{studentB_uid}` or `list` on `/enrollments`.
5. **Orphaned Enrollment Without Identity Lock**: Student creating `/enrollments/{uid}` with `blocked: false` without atomically creating `/student_identities/{identityKey}`.
6. **Fake Class Code / Forged Expiry**: Student creating `/enrollments/{uid}` with `expiresAt` later than `class_codes/{code}.expiresAt` or referencing a revoked code.
7. **Self-Unblock / Self-Unrevoke**: Blocked student updating `/enrollments/{uid}` with `{ blocked: false, revoked: false }`.
8. **Locked Name Tampering**: Enrolled student updating `/enrollments/{uid}` with `{ firstName: "Other", fullName: "Other Name" }`.
9. **Post-Expiry Progress Write**: Expired student updating `/student_progress/{uid}` after `request.time > enrollment.expiresAt`.
10. **Shadow / Ghost Field Injection**: Student updating `/enrollments/{uid}` with `{ completedTasks: 7, isInstructor: true }`.
11. **Backdated / Client Timestamp Forgery**: Student updating `/student_progress/{uid}` with a client-supplied `updatedAt` instead of `request.time`.
12. **Student Broadcast Hijack**: Student attempting to `write` `/class_announcements/active`.
