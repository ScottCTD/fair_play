# Fair Play

Fair Play is an Expo app for running live multi-table table-tennis sessions against one shared club record. The app now uses Supabase directly for auth, persistence, sessions, and Elo rankings. There is no custom backend server to run.

## What It Does

- Public live-session floor with no user login
- Admin-only email/password sign-in with Supabase Auth
- Global player roster and battle history
- Global Elo ladder
- Live multi-table session editing for anyone on the floor
- Admin-only session creation and roster management
- Tie/void-aware result entry with immediate Elo rebuilds
- Read-cache fallback for rankings, players, and sessions when the network is unavailable

## Stack

- Expo SDK 55
- Expo Router 5
- React Query
- Supabase Auth + Postgres + RLS + SQL RPCs
- EAS for deployment

## Local Setup

1. Create a Supabase project.
2. Apply the SQL files in `supabase/migrations/` in order.
3. Bootstrap the first admin with `supabase/bootstrap_admin.sql`.
4. Copy `frontend/.env.example` to `frontend/.env` and fill in the Supabase URL + publishable key.
5. Run:

```bash
cd frontend
npm install
npm run typecheck
npx expo start
```

## Project Layout

```text
frontend/
  app/                Expo Router routes
  features/           Admin auth, players, rankings, sessions
  lib/                Supabase client and cache helpers
supabase/
  migrations/         Schema, RLS/views, RPCs
  bootstrap_admin.sql First-admin bootstrap script
docs/
  supabase_expo_setup.md
```

## Provisioning And Deployment

Use the full step-by-step guide in [`docs/supabase_expo_setup.md`](docs/supabase_expo_setup.md).

That guide covers:

- creating the hosted Supabase project
- configuring auth for this prototype
- applying migrations with the SQL editor or Supabase CLI
- bootstrapping the first admin
- exposing the live-session floor publicly
- local Expo setup
- EAS web deployment
- EAS iOS/Android builds and submission

## Updating A Deployment After Frontend Changes

After you change the frontend code, you need to ship a new Expo build or deploy again. Expo does not automatically update an existing deployed artifact.

### Web

Re-export the web bundle and deploy it again:

```bash
cd frontend
npx expo export --platform web
eas deploy --environment production
```

If you changed any `EXPO_PUBLIC_` environment variable, you must re-export and redeploy. Those values are baked into the generated web bundle.

### iOS and Android

Create a new build after frontend changes:

```bash
cd frontend
eas build --platform ios --profile production
eas build --platform android --profile production
```

Then submit the new build if you want it in TestFlight/App Store Connect or Google Play:

```bash
eas submit --platform ios --latest
eas submit --platform android --latest
```

For internal testing only, you can use the `preview` or `development` profile instead of `production`.
