# Supabase Tyre Sync Deployment Guide

## Overview
This document explains how to deploy and validate the end-to-end tyre balance synchronization pipeline. The flow begins with admin-triggered balance adjustments, persists through PostgreSQL functions and triggers, sends push notifications via the `notify-tyre-update` edge function, and ends with the mobile client refreshing its balance.

## Prerequisites
- Supabase CLI installed (`supabase`)
- Docker running locally (for Supabase containers)
- Deno runtime available (project workflow uses `DENO_VERSION=2.1.4`)
- Expo access token with permission to call the Expo push API
- Environment variables stored in `supabase/.env.local` (never check secrets into source control)

## Environment Variables
Populate `supabase/.env.local` with the following keys before running functions locally or deploying:

```
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
EXPO_PUSH_ENDPOINT=https://exp.host/--/api/v2/push/send
EXPO_ACCESS_TOKEN=...
PUSH_EDGE_AUTH_TOKEN=...
SENTRY_DSN=...
SENTRY_ENVIRONMENT=...
SENTRY_RELEASE=...
```

> Keep production credentials in your secret manager. Use `.env.template` as a reference when onboarding new environments.

Load the variables when running CLI commands:

```bash
export $(grep -v '^#' supabase/.env.local | xargs -0)
```

## Database Pipeline
1. Apply migrations and seed data:
   ```bash
   cd supabase
   supabase db reset --local
   ```
2. Execute the pgTAP suite to verify RLS and tyre logic:
   ```bash
   supabase db test
   ```
   Expect 14 assertions to pass (see `supabase/tests/20251107_push_support.sql`).

3. Regenerate shared TypeScript types when the schema changes:
   ```bash
   supabase gen types --schema public --lang typescript --local > ../shared/types.ts
   ```

## Edge Function Deployment
1. Install local Deno toolchain (if not already cached):
   ```bash
   cd supabase
   DENO_VERSION=2.1.4 bash scripts/install-deno.sh
   export PATH="$PWD/.deno/bin:$PATH"
   ```
2. Run unit tests for the edge function:
   ```bash
   cd functions/notify-tyre-update
   deno test
   ```
3. Serve locally for manual testing:
   ```bash
   supabase functions serve notify-tyre-update --env-file ../.env.local
   ```
4. Deploy to Supabase:
   ```bash
   supabase functions deploy notify-tyre-update --env-file ../.env.local
   ```

## Automated Workflow Runner

Use `supabase/scripts/run-workflow.sh` to execute the entire verification (and optional deployment) pipeline in one command:

```bash
cd supabase
./scripts/run-workflow.sh
```

The script performs:
- Local Supabase start (without storage/studio), `supabase db reset --local`, and `supabase db test`.
- Deno toolchain bootstrap pinned to `2.1.4` using the shared installer.
- Edge function tests via `deno task test`.

To push migrations and deploy the function after local verification, provide your environment file (defaults to `.env.local`) or rely on exported variables:

```bash
cd supabase
./scripts/run-workflow.sh --deploy
```

Required environment variables: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_PROJECT_REF`, `SUPABASE_URL`, `SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `EXPO_PUSH_ENDPOINT`, `EXPO_ACCESS_TOKEN`, and `PUSH_EDGE_AUTH_TOKEN`. Values must live in `.env.local` (or the file provided via `--env-file`) and remain outside the codebase.

## End-to-End Smoke Test
1. Deploy the latest database migrations and edge function.
2. Using the admin panel or a SQL console, execute:
   ```sql
   select * from public.adjust_customer_tyres(
     'CUSTOMER_UUID',
     5,
     'admin-credit',
     'ADMIN_UUID',
     '{"source":"smoke-test"}'::jsonb
   );
   ```
3. Confirm the edge function logs a notification attempt.
4. Check the Expo push receipt (via Expo dashboard or logs) to ensure delivery success.
5. Open the mobile app (foreground or cold start) to verify the updated tyre balance appears.

## CI Integration (Recommended)
- Add a GitHub Actions workflow step that runs `supabase db test` on every pull request touching SQL files.
- Install Deno in CI using the supplied script, then execute `deno test` inside `supabase/functions/notify-tyre-update/`.
- Cache Docker layers or Supabase CLI assets to keep pipelines snappy.

## Troubleshooting
- **Missing environment variables**: The edge function logs a warning if any required key is absent. Confirm the values exist in `supabase/.env.local` or the Supabase Dashboard secrets tab.
- **Push failures**: Review Expo response payloads. Tokens returning `DeviceNotRegistered` are pruned automatically; verify the device re-registers through the mobile app login flow.
- **Mismatched balances**: Run `supabase db test` to confirm RLS/pgTAP expectations. Verify the mobile client refresh logic is subscribed to Expo notification listeners and foreground events.
- **Permission errors**: Ensure the invoking service includes the `Authorization: Bearer $PUSH_EDGE_AUTH_TOKEN` header when triggering the edge function.

## Next Steps
- Implement GitHub Actions that execute both the pgTAP suite and Deno tests.
- Automate Supabase deployments (migrations + functions) with a scripted workflow or CI pipeline gated by green tests.
- Continue unifying table naming conventions per issue #18 action items.
