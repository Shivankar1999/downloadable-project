# Rota

Rota plans a fair monthly on-call schedule for teams across time zones. It is a Bun workspace monorepo with a Bun + Hono + tRPC API, a Next.js web app for leads, an Expo/React Native app for engineers, and shared API/domain types. All assignment and swap-eligibility decisions run on the API.

## Repository

```text
apps/
  api/       Bun, Hono, tRPC, Supabase auth/database access, holiday lookups, rota engine
  web/       Next.js dashboard, team management, rota generation, swap review
  mobile/    Expo app for sign-in, personal shifts, team rota, and swap requests
packages/
  shared/    Types shared by API, web, and mobile
supabase/
  migrations/ Database schema and swap authorization functions
```

Supabase Auth provides password-based sign-in on web and mobile. The API validates the access token with Supabase on every protected request and uses that user's token for database operations, so row-level security remains active. Clients only receive the publishable/anon key; never put a Supabase service-role key in a client or commit it.

The Next.js web app uses `@supabase/ssr` browser/server clients and middleware to refresh cookie-based sessions. Keep the Supabase URL and publishable key consistent across the web, API, and mobile environment files.

## Requirements

- Bun 1.4.5 or newer
- Node.js 20 or newer (Next.js tooling)
- Docker and the Supabase CLI for a fully local database/auth setup
- Expo Go for running the mobile app on a device, or an Android/iOS simulator

## Run locally

1. Clone the repository and install workspace dependencies:

   ```sh
   git clone https://github.com/Shivankar1999/downloadable-project.git
   cd downloadable-project
   bun install
   ```

2. Start a local Supabase stack and apply the database migrations:

   ```sh
   bunx supabase start
   bunx supabase db reset
   bunx supabase status
   ```

   `db reset` applies the checked-in migrations in `supabase/migrations`. Supabase local development requires Docker. Alternatively, create a Supabase project and apply the same migrations through its SQL editor.

3. Copy `.env.example` into each app's environment file:

   ```powershell
   Copy-Item .env.example apps/api/.env
   Copy-Item .env.example apps/web/.env.local
   Copy-Item .env.example apps/mobile/.env
   ```

   For a local Supabase stack, set the Supabase URL and publishable/anon key from `bunx supabase status`:

   | App | Variables |
   | --- | --- |
   | API | `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `CORS_ORIGINS` |
   | Web | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
   | Mobile | `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |

   For a physical phone using Expo Go, set `EXPO_PUBLIC_API_URL` to the computer's LAN IP and API port, not `localhost`. Also use the computer's LAN IP in `EXPO_PUBLIC_SUPABASE_URL` when connecting to a local Supabase instance. Configure local Supabase Auth email settings to allow sign-up; email confirmation may be disabled for local-only development.

4. Run each app in its own terminal from the repository root:

   ```sh
   bun run dev:api
   bun run dev:web
   bun run dev:mobile
   ```

   The API health check is at `http://localhost:3001/health`, the web app at `http://localhost:3000`, and Expo prints a QR code for Expo Go.

5. In the web or mobile sign-in screen, create an account. A new lead account is seeded with a sample support team across India, the UAE, Europe, and the US. An engineer joins by registering with the email their lead added to the team.

## Verify

```sh
bun test apps/api/test
bun run --cwd apps/api tsc --noEmit -p tsconfig.json
bun run --cwd apps/web build
bun run --cwd apps/mobile tsc --noEmit
```

The rota tests cover month coverage, workload balancing, local-time and holiday eligibility, uncovered slots, validation, and swap preview immutability.

## Hosting

The API is deployed at `https://rota-api-fu8c.onrender.com` and the web app at `https://rota-web-two.vercel.app`. The API is a service, not a website, so opening its base URL by itself returns `404 Not Found`; this is expected. Check service availability at [`/health`](https://rota-api-fu8c.onrender.com/health). The web and mobile clients call the tRPC endpoint at `/trpc`; protected procedures require a signed-in user, so opening them directly without credentials may return `401 Unauthorized`. Render and Vercel hold the production Supabase/CORS settings. Render's free instance may sleep when idle.

The Expo mobile app uses the same API. The app is linked to the EAS project configured in `apps/mobile/app.json`. The `preview` profile builds an installable Android APK against the hosted API; its EAS preview environment has the Supabase URL and publishable key configured. The latest preview APK is available [here](https://expo.dev/artifacts/eas/RNuSBWmW2FxC2wWnu_0scJkizvuhMDJwf8o219zQ-qg.apk). The `production` profile builds an Android App Bundle (AAB) and points `EXPO_PUBLIC_API_URL` at the hosted API. Before building a production AAB, add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the EAS `production` environment. Do not rely on local `.env` files for cloud builds.

To prepare a Play Store release, first add the Supabase URL and publishable key to the EAS `production` environment, then build with `eas build --platform android --profile production`. A Google Play Console developer account and app listing are required. EAS Submit also needs a Google service-account key assigned to the app. Complete the Play Console store listing and Data safety form, then test on an internal track before promoting the release. The deployed privacy policy and account-deletion request pages are [here](https://rota-web-two.vercel.app/privacy) and [here](https://rota-web-two.vercel.app/account-deletion).

## Confirmation emails

Web sign-up uses Supabase Auth email confirmation. The sign-in page offers a resend action after sign-up or when sign-in reports an unconfirmed email. For local development, allow `http://localhost:3002/**` in Supabase Auth's redirect URL list. For hosted use, check Supabase Auth logs and configure a custom SMTP provider for dependable delivery; the default sender has strict limits. Check spam/junk folders as well.

## Product decisions

See [ASSUMPTIONS.md](./ASSUMPTIONS.md) for scheduling, auth, holiday, hosting, and remaining-deliverable decisions.
