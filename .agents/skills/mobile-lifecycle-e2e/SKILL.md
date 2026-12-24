---
name: mobile-lifecycle-e2e
description: Run and report the checks for the field operator lifecycle (dispatch offer, shift and HoS, unit link, DVIR, transit, location, job completion, offline outbox) across the Operations API, web tracking map and packages/field-mobile. Use after changing those flows or before calling them done.
---

# Mobile Lifecycle Verification

Run the existing checks that cover the field operator lifecycle and report what
actually passed. This skill runs tests; it does not define behaviour.

## Where expected behaviour lives

- **Requirements and business rules:** [Docs/srs/](../../../Docs/srs/README.md)
  only. Read the module file for the flow you touched and cite requirement IDs
  (for example `FR-DSP-*`, `FR-ASG-*`, `FR-HOS-*`, `FR-DVR-*`, `FR-TRK-*`,
  `FR-SOS-*`, and the offline and privacy rules in `non-functional.md`). Check
  each ID's status: do not test for or build `Planned` or `Deferred` items.
- **Field journey:** the PRD in [Docs/prds/mobile-prd/](../../../Docs/prds/mobile-prd/).
  Where it disagrees with the SRS, the SRS wins; log the gap in
  `Docs/srs/open-issues.md` instead of choosing one yourself.
- **Native UI:** [Docs/design/mobile.md](../../../Docs/design/mobile.md).

Do not copy rules, thresholds or limits into tests, reports or this skill. Link
to the SRS ID.

## Before running

1. Run `git status` and note unrelated changes; do not touch them.
2. Confirm each script below still exists in the root `package.json` or
   `composer.json`. If one is gone, say so; never invent a replacement command.

## Checks

Run from the repository root.

| Tier | Command | Covers |
| :--- | :--- | :--- |
| Backend lifecycle | `npm run test:mobile:lifecycle` | The master Pest lifecycle feature test in `apps/operations` |
| Backend full suite | `composer test:operations` | All Operations Pest tests, plus Pint and PHPStan for that app |
| Tracking service | `composer test:tracking` | Run when location ingest or the Tracking microservice changed |
| Web map | `npm run test:e2e:maplibre` | Playwright tracking map journey |
| Web journeys | `npm run test:e2e` | All Playwright browser workflows, including dispatch and field tracking specs |
| Mobile types | `npm run types:check:mobile` | TypeScript check for `packages/field-mobile` |
| Mobile tests | `npm run test:mobile` | Mobile unit (`tsx`) and component (`jest`) tests |

Pick the tiers that the change touches. Run the backend lifecycle test and both
mobile commands for any change to the field flow. A single Pest file can be
run from `apps/operations/` with that app's test runner while iterating, but
report the result of the scripts above.

Native device checks (Detox on an Android emulator) use the `mobile:e2e:*`
scripts in the root `package.json`. They need an emulator and a native build;
if you cannot run them, say so in the report.

## Leak check

Scan test output and any evidence you save for passwords, bearer tokens,
session cookies, OTP codes, and raw personal coordinates. Do not paste them into
reports. Save evidence only under gitignored paths.

## Report

For each tier: the command run, pass or fail, and the failing test names with
the relevant output. List tiers you skipped and why. Name the SRS IDs the
change affects and whether a test covers each one. Never report a tier as
passing without its command output.
