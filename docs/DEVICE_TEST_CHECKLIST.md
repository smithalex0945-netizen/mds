# Real-device test checklist (Stage 11)

Execution by Rahul / the pilot team on real hardware — not claimed from code
alone. Tick each item with the phone model, OS version, and date; record
failures in the pilot log before widening the pilot.

## Phones

- [ ] Primary pilot phone: model ______, Android ______, app build ______
- [ ] Second phone model (different OEM if possible): model ______, Android ______

## Background GPS

- [ ] Foreground lesson tracks continuously for a full 60-minute lesson
- [ ] Screen-off lesson tracks continuously (no gaps > 2 minutes)
- [ ] App backgrounded (home button) tracks continuously
- [ ] Phone locked during a lesson tracks continuously
- [ ] App killed by the OS mid-lesson: session recoverable, points queued and synced on relaunch
- [ ] Phone restart during an active lesson: session recoverable on relaunch
- [ ] Airplane mode mid-lesson: points queue offline, sync on reconnect, no duplicates
- [ ] Low-network (2G / flaky) lesson: batch sync completes, no lost points

## OEM battery behaviour

- [ ] Battery optimisation disabled for the app (per-OEM path documented)
- [ ] Xiaomi/OPPO/Vivo/Samsung battery saver ON: tracking survives a full lesson day
- [ ] Battery drain over a full lesson day (6–8 lessons) is acceptable: ______ %

## Mock locations

- [ ] Mock-location app enabled: points flagged `isMock`, excluded from distance
- [ ] Developer options mock location OFF: normal points accepted

## GPS accuracy (see runbook GPS field-test protocol)

- [ ] GPS distance within 5% of odometer on 3+ normal city routes (record each run)
- [ ] Trust scores and exceptions visible to the owner without calling the instructor

## MFA & account recovery (Stage 11)

- [ ] OWNER enrols TOTP with a real authenticator app; login requires the code
- [ ] A backup code works once, then fails on reuse
- [ ] Password reset works end to end through the real delivery channel (email/SMS)
- [ ] Owner backup codes are stored in the school's password manager

## Deployment verification (Stage 11)

- [ ] `prisma migrate deploy` applied baseline → Stage 7 → Stage 9 → Stage 10 → Stage 11 on the target Postgres
- [ ] `prisma migrate status` reports up to date
- [ ] `GET /api/audit/verify` reports `ok: true` after the pilot seed + a test lesson
- [ ] Seed owner created; MFA enrolled; backup codes stored
