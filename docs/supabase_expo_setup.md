# Supabase + Expo Setup And Deployment

This project no longer runs a custom backend. Supabase is the hosted backend, and the Expo app talks to it directly.

## 1. Create the Supabase project

1. Create a new project in the Supabase dashboard.
2. Wait for the database to finish provisioning.
3. Copy these two values from the project settings/API area:
   - Project URL
   - Publishable key (`anon` / publishable client key)

## 2. Configure Supabase Auth

For this app, auth is `email + password`.

1. In the Supabase dashboard, open `Authentication`.
2. Keep the Email provider enabled.
3. For this prototype, disable email confirmation so signup returns a session immediately.
   - Supabase documents that when email confirmation is disabled, signup returns a live session instead of requiring inbox verification.

## 3. Apply the database schema

There are two supported ways to provision the database.

### Option A: SQL editor

Run these files in order inside the Supabase SQL editor:

1. `supabase/migrations/0001_schema.sql`
2. `supabase/migrations/0002_rls_views.sql`
3. `supabase/migrations/0003_rpc.sql`

### Option B: Supabase CLI

```bash
npx supabase login
npx supabase link
npx supabase db push
```

Supabase's current CLI docs support running the CLI with `npx` instead of a global npm install.

`npx supabase link` connects this repo to your hosted project, and `npx supabase db push` applies the versioned migrations in `supabase/migrations/`.

## 4. Bootstrap the first admin

1. Start the Expo app locally.
2. Sign up with the email address that should become the first admin.
3. Open `supabase/bootstrap_admin.sql`.
4. Replace `admin@example.com` with that real email.
5. Run the script in the Supabase SQL editor.
6. Sign out and sign back in if the role/status does not refresh immediately.

That account will now be able to review player claim requests.

## 5. Configure the Expo app locally

Create `frontend/.env` from `frontend/.env.example`:

```env
EXPO_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-anon-key
```

Install dependencies and start Expo:

```bash
cd frontend
npm install
npm run typecheck
npx expo start
```

The same Expo app supports iOS, Android, and web.

## 6. Local usage flow

1. Sign up or sign in with email/password.
2. If you are not approved yet, open the `Players` tab and submit a claim request.
3. If you are the admin, open `Players -> Review` and approve requests.
4. Approved members can create sessions and record results.

## 7. Deploy Supabase

Supabase itself is already hosted. There is no application server to deploy.

For this project, “deploying Supabase” means:

1. Creating the hosted Supabase project.
2. Applying the SQL migrations.
3. Reapplying future schema changes with the SQL editor or `npx supabase db push`.

## 8. Deploy Expo Web

Install and authenticate EAS CLI:

```bash
npm install -g eas-cli
eas login
```

Initialize EAS once inside `frontend/`:

```bash
eas init
```

Push the same Supabase values you use locally (see §5) to EAS production. From `frontend/`:

```bash
eas env:push production --path .env
```

**Check it:** from `frontend/`, list what EAS stored for production:

```bash
eas env:list production
```

You should see `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Confirm the URL matches `frontend/.env` character-for-character. To inspect one name:

```bash
eas env:get production --variable-name EXPO_PUBLIC_SUPABASE_URL
```

You can also open **expo.dev** → your account → the project → **Environment variables** and confirm the same names exist for **production**.

Re-run `env:push` with `--force` if those keys already exist and you want to overwrite without prompts. The default `--path` is `.env.local`; this repo uses `.env` for local Expo config.

Build and deploy the static web app:

```bash
cd frontend
npx expo export --platform web -c
eas deploy --environment production
```

Use **`-c` (`--clear`)** so Metro does not reuse an old bundle where `EXPO_PUBLIC_*` was inlined—for example after **`npm run export:web:test`**, which sets `https://example.supabase.co` and a dummy key. If `rg 'example\\.supabase\\.co' dist` prints a match, your `.env` files can still be correct; clear the cache and export again.

Important: Expo documents that `EXPO_PUBLIC_` variables are inlined when you export/build. If you change them later, rebuild and redeploy.

## 9. Deploy Expo iOS and Android

Inside `frontend/`:

```bash
eas build --platform ios --profile production
eas build --platform android --profile production
```

When the builds are ready, submit them:

```bash
eas submit --platform ios --latest
eas submit --platform android --latest
```

You will still need:

- an Apple Developer account for iOS
- a Google Play Console account for Android
- store metadata, icons, screenshots, and signing credentials

## 10. Production checklist

- Supabase project created
- migrations applied
- first admin bootstrapped
- `EXPO_PUBLIC_SUPABASE_URL` set for local and production
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` set for local and production
- `eas init` completed
- a successful `npm run typecheck`
- at least one successful `eas build`
