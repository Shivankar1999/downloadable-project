# Assumptions

- **Authentication:** Supabase Auth password sign-in is used on web and mobile. Leads are created on first sign-up; engineers join when their sign-up email matches the email on their lead-created member record. Supabase access tokens are validated by the API, which preserves database row-level security.
- **Persistence:** Supabase Postgres stores profiles, teams, members, monthly rotas, and swap requests. This satisfies persistence across API restarts; local setup uses the Supabase CLI and Docker.
- **Coverage slots:** Daytime coverage is three four-hour UTC slots beginning at 08:00, 12:00, and 16:00. Full coverage uses six four-hour UTC slots. UTC keeps shift boundaries consistent between clients and members.
- **Availability:** A member is eligible only when every half-hour in the shift falls between 07:00 (inclusive) and 23:00 (exclusive) in their timezone and outside their local holiday dates. If nobody qualifies, the slot remains explicitly uncovered rather than assigning a night or holiday shift.
- **Fairness:** The API prioritizes the lowest shift count, then weekend load, and then recent assignments. Reasons are stored with assignments. Swap previews report the same hour-load fairness score before and after the exchange and validate the saved eligibility lists.
- **Public holidays:** Nager.Date is queried for each member's country before a lead's rota is saved. Its regional holiday responses are conservatively included. If Nager.Date does not list a country, the lead must explicitly confirm that they reviewed the local holiday calendar and can supply dates in the generation form. A failed holiday request stops generation rather than saving a rota with unknown holidays.
- **Roles and clients:** Only the lead can add team members or generate/regenerate a rota; engineers can view shifts and submit swaps. The recipient alone can accept or decline, and the database rechecks that assignments remain eligible at acceptance time.
- **Local time presentation:** Web displays shift start/end in the browser's timezone and includes the assigned engineer's timezone. Mobile uses the device's timezone. The API persists all shift instants in UTC.
- **Hosting:** No public deployment has been completed from this workspace. The repo includes Render and Vercel setup guidance, but deployments require the owner's hosting accounts, Supabase project values, and environment configuration. Set free-tier sleep/wake expectations in this section after deployment.

## Not done

- Deploy API and web app, configure production Supabase/CORS variables, and add the final public URLs and test-account sign-in steps here. Use the Render blueprint for the API and Vercel for `apps/web`; verify the hosted web app calls the hosted API.
- Build and publish the Android APK or Expo link against the hosted API. Configure `EXPO_PUBLIC_API_URL` and run the EAS `preview` profile.
- Record and share the continuous first-15-minutes screen recording. This workspace began after the first work session, so that recording cannot be recreated honestly.
- Run the full install/build/test matrix in an environment with Bun, Docker, the Supabase CLI, and Expo tooling. Add CI for API tests, Next build, and the Expo TypeScript check before submission.
