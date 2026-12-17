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
   git clone <repository-url>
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

   For a physical phone, set `EXPO_PUBLIC_API_URL` to the computer's LAN IP and API port, not `localhost`. Configure the local Supabase Auth email settings to allow sign-up; email confirmation may be disabled for local-only development.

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

The API has a Render Docker deployment definition in `render.yaml` and the web app can be deployed from `apps/web` on Vercel. Set the Supabase and CORS environment variables in the host dashboards; the web app's `NEXT_PUBLIC_API_URL` must point at the deployed API. Deploying requires access to hosting accounts and a configured Supabase project.

The mobile app can be built as an Android APK with EAS using the `preview` profile in `apps/mobile/eas.json`. Set the Expo public API URL to the hosted API before building.

## Confirmation emails

Web sign-up uses Supabase Auth email confirmation. The sign-in page offers a resend action after sign-up or when sign-in reports an unconfirmed email. For local development, allow `http://localhost:3002/**` in Supabase Auth's redirect URL list. For hosted use, check Supabase Auth logs and configure a custom SMTP provider for dependable delivery; the default sender has strict limits. Check spam/junk folders as well.

## Product decisions

See [ASSUMPTIONS.md](./ASSUMPTIONS.md) for scheduling, auth, holiday, hosting, and remaining-deliverable decisions.
