# Continuous Integration

Last reviewed: 2026-12-17.

Core-2 has one GitHub Actions workflow, [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml). Shared PHP, Composer, and Node setup lives in [`.github/actions/setup`](../../.github/actions/setup/action.yml).

## When it runs

| Trigger | Lanes |
| :--- | :--- |
| Pull request into `main` | Only the lanes the changed paths touch |
| Push to `main` | Every lane |
| Nightly, 02:00 Asia/Manila | Every lane on `main` |
| Manual (`workflow_dispatch`) | Every lane |

Pushes to `main` never skip lanes, so a small commit cannot report green while an untouched area is broken.

## Lanes

| Job | Checks |
| :--- | :--- |
| PHP quality | `composer validate --strict`, Pint (`composer lint:check`), PHPStan (`composer types:check`), `composer audit` |
| Web quality | Prettier, ESLint, `tsc`, Vitest, `npm audit --omit=dev`, image-size hardening |
| Build web assets | `npm run build` once; the result is shared with the test lanes |
| Operations tests | Operations Pest suite on SQLite |
| Tracking tests | Tracking Pest suite |
| PostgreSQL security & concurrency | Migrations apply, fully roll back, and re-apply; row-lock concurrency suite; RLS and grant suite |
| Browser acceptance & accessibility (1/2, 2/2) | The Playwright suite, including the accessibility specs, split by spec file across two runners. Each shard runs serially against its own server and seeded database |
| Mobile package & bundling | Mobile typecheck, unit and component tests, Expo Doctor (offline, against the SDK pinned in the lockfile), Android bundle export. The nightly run also reports newer Expo patch releases without failing |
| Docker build & service integration | Dockerfile check, production and Tracking images, frontend build verification, service integration contract, Compose smoke test |
| `ci-gate` | Passes only when every lane passed or was skipped |

`ci-gate` is the single required status check on `main`.

## Running the same checks locally

Run from the repository root:

| Scope | Command |
| :--- | :--- |
| Quality, backend, and mobile lanes | `composer run ci:check` |
| Browser lane | `npm run build`, then `npm run test:e2e` (includes accessibility; `npm run test:a11y` runs only those specs) |
| Docker lane | `npm run test:integration:services` |

The PostgreSQL concurrency suite needs the POSIX PCNTL extension, so it only runs on Linux (CI or the Docker `test-runner` image). On Windows, check the migration round trip against a scratch PostgreSQL database:

```bash
php apps/operations/artisan migrate:fresh --force --database=pgsql
php apps/operations/artisan migrate:reset --force --database=pgsql
php apps/operations/artisan migrate --force --database=pgsql
```

Point `DB_DATABASE` at a throwaway database first; these commands drop every table.

## Keeping CI green

- A migration that drops tables cannot be reversed, so earlier migrations' `down()` methods must check `Schema::hasTable()` before touching those tables. The PostgreSQL lane's round trip catches this.
- Git does not track empty directories. A test that reads a directory must not depend on one that only exists locally.
- Dependabot opens grouped weekly updates for npm, Composer (`apps/operations`, `apps/tracking`), Docker, and GitHub Actions. Merge them only when `ci-gate` passes.

## Mobile OTA updates

Automated Android over-the-air publishing for `packages/field-mobile` lives in [`.github/workflows/mobile-update.yml`](../../.github/workflows/mobile-update.yml) (`Mobile OTA Update`).

- **Automatic `preview` publish**: Triggers via `workflow_run` after the `ci` workflow succeeds on a push to `main` when mobile-relevant paths (`packages/field-mobile/`, `package.json`, `package-lock.json`, `third_party/image-size/`, `.easignore`) changed. Computes and logs the Android runtime fingerprint and runs `eas update --channel preview --environment preview --platform android --non-interactive`.
- **Manual release actions (`workflow_dispatch`)**:
  - `update`: Publish a new Android OTA bundle to `preview` or `production` with an optional `rollout_percentage` (`1`–`100`) and custom `message`.
  - `republish-to-production`: Promote an already-verified update group (`group_id`, required) to the `production` channel via `eas update:republish` with an optional `rollout_percentage`.
  - `rollback`: Revert a faulty Android update via `eas update:rollback`. If `group_id` is omitted, the workflow resolves the latest Android update group on the selected channel matching the current Android runtime fingerprint.
- **Secrets & approval gate**:
  - Requires the `EXPO_TOKEN` repository secret under **Settings → Secrets and variables → Actions**. On automatic `workflow_run` executions, a missing `EXPO_TOKEN` logs setup guidance in the job summary and skips gracefully without failing `main`; on manual `workflow_dispatch`, a missing token fails the job.
  - Preview actions run under the `mobile-preview` GitHub Environment and production actions (`channel: production` or `action: republish-to-production`) run under `mobile-production`. Both inherit repository secrets automatically, and maintainers can optionally configure required reviewers on `mobile-production` in GitHub Settings to gate production OTA releases. See [Deployment & Hosting Architecture](../architecture/deployment.md#4-mobile-field-app-configuration--ota-updates-packagesfield-mobile) for EAS environment variables, fingerprint builds, and CLI equivalents.
