# Field Mobile Checklist

Review checklist for `packages/field-mobile/` (React Native 0.86, Expo 57, expo-sqlite outbox, expo-secure-store). Back to [SKILL.md](../SKILL.md). For general React Native review, see the `react-native-review` skill. Server-side rules for the endpoints the app calls are in [laravel-web.md](laravel-web.md).

Paths are relative to `packages/field-mobile/`.

## 1. Tokens and secrets on device

- [ ] Sanctum tokens, device-trust tokens and the offline session live only in `expo-secure-store` via `src/auth/tokenStorage.ts`, with `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY`.
- [ ] No token, password or OTP in AsyncStorage, the SQLite outbox (`src/storage/outboxRepository.ts`), JSON stores in `src/storage/`, React context snapshots or crash reports.
- [ ] Logout clears the token and stages it for server revocation (`stageTokenForRevocation` / `getPendingRevocationToken`); a failed revoke is retried, not dropped.
- [ ] Nothing secret in `EXPO_PUBLIC_*` env vars or `app.json` — those ship in the bundle. API keys for OpenAI, R2 or service signing never reach the app.
- [ ] Android backup: `android/app/src/main/AndroidManifest.xml` points `fullBackupContent` / `dataExtractionRules` at the `secure_store_*` rules; a change must not start backing up secure-store data.

## 2. Transport

- [ ] `src/auth/config.ts` rejects non-HTTPS `EXPO_PUBLIC_API_BASE_URL` in production; do not weaken that check.
- [ ] All requests go through `src/services/apiClient.ts` and its layers in `src/services/api/`; no ad-hoc `fetch` to other hosts with the bearer token.
- [ ] No cleartext-traffic allowance added for release builds.

## 3. Offline outbox and idempotency

- [ ] Every queued mutation gets one UUID v4 command id at enqueue time; `getHeaders` in `src/services/api/fieldApiBase.ts` sends it as both `Idempotency-Key` and `X-Command-Id`. Retries reuse the same id.
- [ ] The server, not the device, decides HoS limits, assignment acceptance and lockouts; the app replays and accepts 409 `stale_version` / conflict responses without forcing.
- [ ] Outbox rows hold only the payload the endpoint needs; drop PII and coordinates once sent.
- [ ] Stored offline session has an allowance window (`allowanceHours`) and clock-rollback guard (`lastObservedTime`); review changes to those for extension abuse.

## 4. Location, SOS and photos

- [ ] Background location (`src/native/backgroundLocationContext.ts`, `src/services/locationService.ts`) only runs while on shift/assignment and stops on logout or tracking pause (`trackingPauseStore.ts`).
- [ ] SOS: 2-second hold, escalation to company contacts after 180s, no public-authority auto-contact. The client must not bypass the server rate limit (`throttle:sos`).
- [ ] DVIR/fuel photos (`expo-image-picker`, `src/services/durableAttachmentStorage.ts`) stay in app-private storage and are deleted after a confirmed upload.
- [ ] Permission strings in `app.json` match actual use; no new permission without a reason.

## 5. Input, rendering and deep links

- [ ] Server strings are rendered as text; any WebView gets `originWhitelist` restricted and no `injectedJavaScript` built from data.
- [ ] Notification-tap and deep-link payloads (`src/services/notification-tap-notice.ts`, navigation) are treated as untrusted: validate IDs and re-fetch through the authorized API instead of trusting payload data.

## 6. Logging and release

- [ ] No `console.log` of tokens, user objects, coordinates or API responses in `src/` (tests excepted).
- [ ] `expo-dev-client` tools stay disabled in release config; update channels (`.github/workflows/mobile-update.yml`) publish only from CI.
- [ ] Checks: `npm run types:check:mobile`, `npm run test:mobile`; lifecycle flows: `npm run test:mobile:lifecycle`.
