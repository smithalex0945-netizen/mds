# Stage 12 — Stitch UI visual QA checklist

**Direction:** approved regenerated DriveOps Google Stitch UI (15 screens), inspected 7 Dec 2026.
**Branch:** `stage-12-stitch-ui` (from `main` @ `0c87a00`, Stage 8 merged).

## Tokens (the only palette in use)

| Token | Value | Use |
| --- | --- | --- |
| Alabaster | `#F6F6F4` | Page background (`canvas`) |
| Surface | `#FFFFFF` | Sections, inputs |
| Carbon ink | `#141416` | Headings, primary text |
| Muted | `#66666B` | Secondary text |
| Warm border | `#E4E4E0` | Hairlines (`line`) |
| Cypress | `#1B4D3E` | Primary actions, active nav pill |
| Cypress dark | `#14382D` | Primary hover |
| Cypress soft | `#EAF2EE` | Tonal backgrounds, avatars |
| Success | `#1E6B3A` | Positive status |
| Warning | `#A14A0A` | Caution status |
| Danger | `#B91C1C` | Errors, destructive actions |

Flat — no gradients, no shadows. Radii capped at 8px (4/6/6/8). Inter
throughout; JetBrains Mono (web) / platform monospace (mobile) for IDs,
plates, check-in codes and GPS coordinates.

**Stale values deliberately NOT used:** the Stitch Design System doc still
cites `#F8FAFC` / `#111827` / `#0F766E` in places — those are the old palette.

## What was restyled

- **Web (`apps/web`):** tokens (`tailwind.config.ts`, `globals.css`),
  `components/ui.tsx` (unboxed Card, KPI StatCard, tonal dot pills,
  cypress buttons, hairline inputs), `components/AppShell.tsx` (tonal
  light sidebar, solid cypress active pill, unboxed top bar, owner
  footer), Overview, Lessons (+ segmented status filters), Lesson
  detail/proof (GPS route/telemetry/odometer/trust breakdown), RTO
  Forms 14/15 (dense tables, small-caps headers, mono plates/licences),
  Reports, Students/Instructors/Vehicles/Courses/Branches (via
  `ResourcePage`), Login (cypress panel), 404.
- **Mobile (`apps/mobile`):** tokens in `components/ui.tsx`, Login,
  Today's lessons, Lesson detail (mono check-in code), Active lesson
  (cypress hero timer, full-width cypress primary actions), End lesson
  (skill checklist chips), Lesson summary.
- **No fake data:** Stitch demo content (Northgate Academy, Marcus Vance,
  lesson `#LSN-4815`) was NOT copied in. All screens render real API data
  only; missing values still show as "Not recorded".
- **Auth/security untouched:** login/onboarding use the existing auth flow;
  no API, route, or security-control changes in this stage.

## Manual visual QA (not verifiable from the workspace alone)

- [ ] Open the dashboard in a browser at desktop width; confirm the
      sidebar active pill is solid cypress, sections are unboxed with
      hairline separators, and no card shadows remain.
- [ ] Open the dashboard at phone width; confirm tables scroll
      horizontally and the sidebar stacks above content.
- [ ] Log in as OWNER and as INSTRUCTOR; confirm the login panel is
      cypress and the sign-in flow is unchanged.
- [ ] Open a completed lesson; confirm the proof detail (GPS, odometer,
      trust breakdown) reads cleanly and the check-in code is monospace.
- [ ] Open RTO forms; confirm Form 14/15 tables match the Stitch dense
      table pattern and print output is still usable.
- [ ] Run the Expo instructor app on a real device; confirm the live
      timer hero is cypress, primary actions are full-width, and the
      skill checklist chips toggle correctly.
- [ ] Confirm Inter renders (system fallback where the font is not
      installed) and JetBrains Mono renders for codes/plates/coords.

## Known gaps / debt left

- **Onboarding screens:** the approved Stitch set includes Web Onboarding
  Setup and Android Onboarding, but MDS has no onboarding flow today
  (login only). Nothing to restyle; adding onboarding is a new feature,
  not a restyle, and is out of Stage 12 scope.
- **Bottom tab bar:** the Stitch mobile direction shows a bottom tab bar,
  but the instructor app is a linear flow (lessons → detail → active →
  end → summary) with no tab navigation. Not added; changing navigation
  structure is out of scope for a restyle stage.
- **Fonts are system fallbacks:** Inter and JetBrains Mono are declared
  in the web font stacks but are not bundled (no `@fontsource` /
  `next/font` dependency added, to avoid a network fetch at build time).
  On machines without the fonts installed, the system sans/mono fallback
  renders instead. Bundling the fonts is a follow-up if Rahul wants
  pixel-identical typography.
- **No screenshot QA in this workspace:** verification below covers
  typecheck, tests, web build and Expo export only. The checklist above
  needs a human/browser pass.
