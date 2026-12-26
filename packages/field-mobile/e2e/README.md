# Session 1 native acceptance

For an isolated local authenticated run from standalone Windows PowerShell:

```powershell
npm run mobile:session1:native
```

For Sprint 2 durable-outbox acceptance, use the
mobile:sprint2:native:api30 and mobile:sprint2:native:api36 npm scripts. These
focused journeys cover process death, offline/reconnect, SQLite restoration,
and exactly-once replay. They write separate redacted Sprint 2 evidence files
without mixing Sprint 1 and Sprint 2 verdicts.

For Emergency SOS acceptance, use the mobile:sos:native:api30 and
mobile:sos:native:api36 npm scripts. The journeys cover the two-second hold,
cancelling a false alarm, and an offline alert that survives process death and
is sent once. Every runner scope turns off push notifications and external SOS
escalation, so a test alert never leaves this PC.

Run the complete minimum/current Android matrix explicitly with:

```powershell
npm run mobile:session1:native:api30
npm run mobile:session1:native:api36
```

For a single web → native field → web assignment-response round trip, run:

```powershell
npm run mobile:web-mobile:roundtrip:api36
# Or on the Android 11 / API 30 device profile:
npm run mobile:web-mobile:roundtrip:api30
```

The round-trip runner creates an isolated SQLite fixture, opens the dispatch as
the seeded operations manager in Chromium and verifies `Pending response`,
accepts the same assignment in the Android field app, then reopens the same
dispatch in Chromium and verifies the server-received `Accepted` response. It
uses generated process-only credentials and the seeded OTP challenge. Redacted
status evidence is written to
`apps/operations/storage/framework/testing/web-mobile-roundtrip-native-evidence.txt`.

The runner uses Android Studio's external SDK and JBR, creates a dedicated
ignored SQLite database, seeds local-only fixtures, starts the Laravel API and
Metro, builds the Detox APKs, and runs the authenticated emulator journey.
Fixture credentials remain in child-process environment only. The evidence
summary never includes a password or bearer token.
Each target and build mode writes a redacted evidence file alongside the
latest-run `session1-native-evidence.txt`. Every run overwrites both its
target-and-mode file and the latest-run file with `RUNNING` before doing work,
then records `FAILED` or `PASSED`. A failed clean-build rerun therefore cannot
be mistaken for an earlier reused-artifact pass.

Before recording a pass, the runner scans the API, Metro, emulator, and
application-relevant device logs plus both generated APKs. Device capture is
restricted to React Native, Expo, Android runtime, networking, and lifecycle
tags so the Android automation/input subsystem cannot duplicate typed fixture
passwords into the retained log. It fails on fixture passwords, populated
Authorization headers, bearer-token values, password values, or Sanctum-shaped
raw tokens. Evidence records only zero/nonzero category counts and never a
matched value.

Pass `-SkipNativeBuild` directly to the PowerShell script to reuse existing
application and instrumentation APKs. That path does not invoke or claim to
validate the NDK compiler.

For a shorter device-focus diagnostic, combine `-SkipNativeBuild` with
`-SmokeOnly`. The smoke switch runs only the secure sign-in surface test and
does not claim authenticated-acceptance evidence.

Dedicated ports `18000` (isolated Laravel API) and `18081` (Metro) must be free
before the runner starts. The runner fails fast instead of reusing an unknown
process, verifies Metro through its status endpoint, and terminates the process
trees it starts. It cold-boots the selected API 30 or API 36 AVD headlessly
with Android's software renderer and gives Detox an already-online device
instead of relying on Detox's incompatible legacy emulator launch arguments.
Detox opens each fresh app state through the Expo development-client URL so
clearing app data cannot strand the test in the launcher. API, Metro, and
emulator output use timestamped per-run log files under
`storage/framework/testing` so an orphaned process cannot lock the next run's
diagnostics.

The runner keeps the selected API 30 or API 36 AVD configuration in Android
Studio's device manager, but creates its writable runtime state under the
ignored testing storage. Detox addresses that runner-owned emulator as the attached ADB device
`emulator-5554`, avoiding emulator-console discovery. Running
`e2e:test:android` directly therefore requires that serial to already be online.

Build and run the Android emulator suite from `packages/field-mobile`:

```powershell
npm run e2e:create-avd:android
npm run e2e:build:android
npm run e2e:test:android
```

The boot smoke runs without credentials. To enable the authenticated journey,
provide a verified field-role test account and a reference belonging to another
worker:

```powershell
$env:RUN_NATIVE_ACCEPTANCE = '1'
$env:FIELD_TEST_USERNAME = '<test account username>'
$env:FIELD_TEST_PASSWORD = '<test account password>'
$env:FORBIDDEN_JOB_REFERENCE = '<other worker job reference>'
npm run e2e:test:android
```

The test fails before login if the flag is enabled without all required
fixtures. Keep credentials in the process environment only; do not add them to
source, screenshots, device logs, or exported artifacts.

For a connected physical Android device with Maestro installed, use the same
fixture variables and run:

```powershell
maestro test maestro/session1-physical-device.yaml
```

The API base URL is compiled into the app through
`EXPO_PUBLIC_API_BASE_URL`. Production builds reject non-HTTPS URLs.
