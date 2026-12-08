# MDS deployment brief — for Claude Code (AWS)

## Goal
Deploy the MDS motor driving school platform for private testing only. Nothing public until Rahul has tested the deployed version.

## Repo
- Local: `~/workspace/mds`, GitHub: `https://github.com/smithalex0945-netizen/mds`
- Main is at the security fix merged via PR #14 (after Stage 12). Verify with `git log --oneline -3` before deploying.
- Monorepo (npm workspaces): `apps/web` (Next.js 15 dashboard), `apps/api` (Fastify 5 API), `apps/mobile` (Expo instructor app — NOT part of this deploy), `packages/shared`.

## Target architecture (Rahul's choice: AWS, he has free credits)
- Dashboard on Vercel (Next.js) — or AWS Amplify if preferred.
- API on EC2 t3.micro running in Docker, public subnet (no NAT gateway — $33/mo trap).
- Postgres on RDS (PostGIS extension required — the app uses PostGIS; enable `CREATE EXTENSION postgis`).
- HTTPS end-to-end. Dashboard `NEXT_PUBLIC_API_BASE_URL` must be `https://` in production (enforced in `apps/web/src/lib/api.ts`).

## API production env requirements (enforced in `apps/api/src/config/env.ts`)
- `NODE_ENV=production`, `DATABASE_URL` (required, no in-memory fallback in prod)
- `JWT_SECRET` >= 32 chars
- `MFA_ENCRYPTION_KEY` — base64-encoded 32 random bytes (required in prod, fails fast without it)
- `CORS_ORIGINS` — must list the dashboard origin(s), `https://` only
- `SEED_DEMO_USERS` must NOT be true in production (refused at boot)
- First owner account: run the pilot seed `npm run db:seed --workspace=@mds/api` with `PILOT_BRANCH_NAME`, `PILOT_BRANCH_CITY`, `PILOT_OWNER_NAME`, `PILOT_OWNER_EMAIL`, `PILOT_OWNER_PASSWORD` (>= 12 chars). Idempotent; see `apps/api/prisma/seed.ts`.
- Run `prisma migrate deploy` on the RDS database before starting the API (baseline migration + Stages 7–11 deltas; verified locally against Postgres 16 + PostGIS 3.4 in Stage 11).

## Constraints from the security reaudit (87/100, 7 Dec 2026)
- Single API instance only — rate limiting is in-memory and the audit hash chain can fork across instances (no Redis yet).
- Password-reset delivery is NOT wired — production returns success but sends nothing; owner recovery beyond the pilot team is blocked until email/SMS is wired.
- `npm audit` is blocked in this environment (403 policy_denied) — run it from an unrestricted network before calling the deployment done.
- No demo users in production. Change the pilot owner password after first login.

## Cost notes
- Roughly $25–30/month once credits run out (EC2 ~$8, RDS db.t3.micro ~$13, storage + public IPv4 ~$5). Set a billing alarm.
- Free-tier shape depends on account age: accounts opened before 15 Jul 2025 get 12-month 750h/mo EC2/RDS; newer accounts get $100 + up to $100 credits on a 6-month plan.

## Done when
- Dashboard loads over HTTPS, login works with the pilot owner account, a lesson can be created and viewed end-to-end, and Forms 14/15 + export pack render. Report the URLs and the test results back to Rahul.
