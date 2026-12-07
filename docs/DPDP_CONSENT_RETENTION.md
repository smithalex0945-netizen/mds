# DPDP consent & retention (Stage 11)

Engineering note for the MDS pilot. This is not legal advice; the school should
confirm the retention periods and the erasure procedure with its own counsel
before a real pilot. The DPDP Act, 2023 requires consent for processing
personal data, purpose limitation, and erasure on withdrawal/request
(subject to legal-obligation retention).

## What personal data MDS holds

| Data | Where | Purpose |
| --- | --- | --- |
| Student name, phone, address, learner/driving licence numbers | `students` | Enrolment, Form 14 register, Sarathi workflow |
| Staff name, email, phone, password hash | `users` | Accounts, RBAC |
| Sarathi application numbers | `sarathi_applications` | Deep links to the Sarathi portal (consent-gated) |
| Fee receipts (number, amount, method) | `fee_receipts` | Payment records |
| Lesson GPS points (lat/lon, time, speed, accuracy) | `gps_points` | Lesson verification, trust scoring |
| Session summaries (distance, duration, trust score, skills) | `lesson_sessions` | Proof of training, Form 15 |
| Form 5 certificates + frozen readiness evidence | `form5_certificates` | RTO completion evidence |
| Audit log (actions, entity ids, request ids) | `audit_logs` | Accountability; contains no names, phones, or licence numbers by design |

## Consent

Consent is recorded per (subject, purpose) via `POST /api/privacy/consent`
and read via `GET /api/privacy/consent/:subjectType/:subjectId`. The latest
row for a subject + purpose is the current state; a `granted: false` row is a
withdrawal and is itself kept as the record of the withdrawal.

Purposes: `LESSON_GPS_TRACKING` (phone GPS during lessons only),
`SARATHI_APPLICATION` (storing the Sarathi application number),
`RTO_FILING` (including the student's data in Forms 14/15/5 and the RTO
export pack), `MARKETING` (optional contact about courses).

Notes:

- A Sarathi application number is stored only with explicit consent
  (`consentGivenAt` + `consentGivenByUserId`, server-stamped). No Sarathi
  password or credential is ever stored.
- GPS tracking is lesson-only: the instructor app starts tracking after the
  API creates the session and stops at lesson end. Withdrawing
  `LESSON_GPS_TRACKING` consent means the student cannot be taught through
  tracked lessons — the school must use its existing manual process instead.
- Consent records are never deleted by erasure: they are the proof of what
  was consented to or withdrawn, keyed by subject id only.

## Retention

| Data | Retention | Mechanism |
| --- | --- | --- |
| Raw GPS points | `GPS_RETENTION_DAYS` (default 90) | In-process job (`runGpsRetentionOnce`, daily by default); session summaries and trust scores are kept for dispute history; deletions are audit-logged |
| Password-reset tokens | Until used or expired (default 60 min) | `runPrivacyRetentionOnce` purges expired/used tokens on the same interval; audit-logged when any are purged |
| Refresh tokens | Until expiry (default 30 days) or revocation | Revoked on logout, password change/reset, MFA disable |
| Audit log | Indefinite for the pilot (legal record) | Hash-chained; verify with `GET /api/audit/verify` |
| Student/course/lesson records | Until erasure is requested, then anonymised per below | `POST /api/privacy/erase` |

The retention jobs run in-process on a single API instance only. Before
multi-instance deployment, move them to a single scheduled job (see the
runbook). Confirm the GPS retention period with the school before a real
pilot — 90 days is a default, not a legal determination.

## Erasure (`POST /api/privacy/erase`, OWNER only, `confirm: true`)

What happens, in order:

1. Raw GPS points of all the student's sessions are deleted.
2. Licence-number references on the student's licence stages are nulled
   (the stage history itself is kept).
3. Sarathi application numbers, document-checklist rows, and fee-receipt
   rows for the student are deleted.
4. The student record is anonymised: name → `Erased student`, phone,
   address, learner-licence number/dates, and driving-licence number → null.
5. A linked user account (if any) is deactivated and anonymised
   (name → `Erased user`, email/phone/password → null, MFA cleared,
   sessions revoked via token-version bump).

What is kept, and why:

- Lessons, sessions (summaries/trust scores), Form 5 certificates, payments,
  and enrolments: the school's operational and RTO-evidence records. After
  erasure they are keyed by internal IDs only and contain no name, phone,
  address, or licence number.
- Consent records: proof of consent/withdrawal (subject id only).
- Audit log rows: the tamper-evident legal record; audit metadata never
  contains PII by design.

Erasure is audited (`DPDP_DATA_ERASED`) with the deletion counts. It is
destructive and cannot be undone — the `confirm: true` field exists so a
client cannot trigger it by accident.

## Export (`GET /api/privacy/export?studentId=`, OWNER/BRANCH_MANAGER)

Returns the student's full record as JSON: student + linked user, enrolments,
lessons, sessions with GPS points, licence stages, Form 5 certificates,
Sarathi applications/documents, fee receipts, payments, and consent records.
Use it to answer a principal's access request, and to confirm what erasure
will remove before running it.
