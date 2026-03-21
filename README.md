# Fair Play

Fair Play is an Expo app for running live multi-table table-tennis sessions against one shared club record.

The app talks directly to Supabase for auth, persistence, scheduling state, and ratings. There is no custom backend server to deploy.

<img src="docs/images/app-snapshot.png" alt="Fair Play session screen" width="420" />

## ✨ What It Includes

- 🏓 Public live floor: sessions, rankings, roster, and player history are readable without signing in.
- 🔐 Admin auth: email/password sign-in through Supabase Auth for privileged actions.
- 👥 Global player roster: create and manage players once, then reuse them across sessions.
- 📈 Global rankings: Elo ladder across all recorded club play.
- 🧾 Player history: per-opponent encounter history with rating deltas.
- 🏟️ Live sessions: create active sessions with a roster and multiple tables.
- 🪑 Named tables: default labels such as `AC1` and `AC3`, plus per-session table renaming.
- ➕ Roster controls: add active players to a live session, pause them, and resume them.
- 🎯 Best-of formats: `BO1`, `BO3`, and `BO5`.
- 🧩 Per-game result tracking: record each game winner inside a best-of encounter.
- ✅ Automatic series completion: an encounter finishes as soon as someone reaches the required wins.
- 🚫 Void handling: void a whole encounter without affecting ratings.
- 🛠️ Result correction: reopen completed encounters and correct game-by-game winners.
- 🧮 Encounter scorelines: completed encounters keep both the winner and the final game score.
- ♻️ Immediate rating rebuilds: encounter corrections rebuild Elo from encounter history.
- 📦 Offline-friendly reads: cached reads for rankings, players, and sessions when the network is unavailable.

## 🧠 Scheduler Highlight

Fair Play does not run a static bracket. It chooses the best set of pairings for the exact live floor state right now.

The scheduler:

- 🎯 maximizes how many open tables it can fill
- ⚖️ prioritizes player game-balance before pair-repeat fairness
- ⏳ uses real wait fairness after those higher-priority ties
- 📉 can optionally prefer smaller Elo gaps
- 🪑 assigns selected pairs back onto tables with continuity-aware table costs

That behavior is specified in [docs/fair_pair_algorithm.md](docs/fair_pair_algorithm.md).

## 🛠️ Stack

- Expo SDK 55
- Expo Router
- React Query
- NativeWind / Tailwind CSS
- Supabase Auth
- Supabase Postgres, RLS, views, and SQL RPCs
- Playwright for smoke coverage
- EAS for web, iOS, and Android delivery

## 🚀 Developer Quick Start

### Prerequisites

- Node.js and npm
- A Supabase project
- Expo tooling available through `npx`

### 1. Configure Supabase

Create a Supabase project, then apply the SQL in `supabase/migrations/`.

If your local repo is linked to the project, you can push with:

```bash
npx supabase db push --linked
```

Then bootstrap the first admin from `supabase/bootstrap_admin.sql`.

More detail lives in [docs/supabase_expo_setup.md](docs/supabase_expo_setup.md).

### 2. Configure frontend env

For local development, create `frontend/.env` with:

```bash
EXPO_PUBLIC_SUPABASE_URL=...
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=...
```

For production web exports and deploys, also set `frontend/.env.production` with the real production values if your deploy workflow runs `npx expo export` locally before `eas deploy`.

Why: Expo inlines `EXPO_PUBLIC_*` values during `npx expo export`, and that export runs in production mode. If the right production values are only present later in EAS, the already-exported web bundle will still contain the wrong client endpoint.

So the practical setup for this repo is:

- `frontend/.env`: local development
- `frontend/.env.production`: local production export / deploy
- EAS production environment variables: keep production values in sync for EAS-managed jobs and visibility

### 3. Install and run

```bash
cd frontend
npm install
npm run typecheck
npx expo start
```

First local iPhone dev build on a physical device:

```bash
cd frontend
npx expo install expo-dev-client
npx expo prebuild --clean -p ios
npx expo run:ios --device
```

Use the clean prebuild step for the first iOS device build so the generated native project matches the current Expo config before Xcode signing runs.

## 🧪 Useful Commands

From `frontend/`:

```bash
npm run start
npm run ios
npm run android
npm run web
npm run typecheck
npm run test:e2e
```

Useful Supabase commands from the repo root:

```bash
npx supabase db push --linked
```

## 📁 Project Layout

```text
frontend/
  app/                      Expo Router routes
  features/
    auth/                   Admin auth flow
    players/                Roster and player history
    rankings/               Elo ladder
    sessions/               Live floor, scheduler, tables, BO tracking
  lib/                      Supabase client and cache helpers
  e2e/                      Playwright smoke tests
supabase/
  migrations/               Database schema, views, RPCs
  bootstrap_admin.sql       First-admin bootstrap
  reset_match_data.sql      Reset sessions and ratings
docs/
  fair_pair_algorithm.md    Scheduler behavior
  supabase_expo_setup.md    Setup and deployment guide
  images/                   README assets
```

## 🏗️ How The App Is Structured

- The Expo app is the only application runtime.
- Supabase is the system of record for auth, sessions, pairings, encounters, encounter games, rankings, and views.
- Most writes go through SQL RPCs rather than direct table writes from the client.
- Rankings and player stats are rebuilt from encounter history so corrections stay deterministic.

## ✅ Testing

- `npm run typecheck` checks the Expo codebase.
- `npm run test:e2e` runs Playwright smoke coverage against the exported web app.

## 🌍 Deployment

Fair Play has two deployment surfaces:

- Supabase: hosted backend project plus schema migrations
- Expo / EAS: web export and native builds

For full deployment steps, use [docs/supabase_expo_setup.md](docs/supabase_expo_setup.md).

Common web flow:

```bash
cd frontend
npx expo export --platform web
eas deploy --environment production
```

Common native flow:

```bash
cd frontend
eas build --platform ios --profile production
eas build --platform android --profile production
```

Local physical-iPhone dev flow:

```bash
cd frontend
npx expo install expo-dev-client
npx expo prebuild --clean -p ios
npx expo run:ios --device
```

## 📝 Notes

- Changing `EXPO_PUBLIC_` variables requires rebuilding or re-exporting the app.
- The public floor is intentionally open for live session operation; admin sign-in is only required for privileged management actions.
- The database-side source of truth is documented separately in [supabase/README.md](supabase/README.md).
