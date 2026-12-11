# Sufra

Sufra is a bilingual, privacy-first iftar meal-sharing app. Its sign-in and
participant profile flow uses Clerk for authentication and PostgreSQL for
Sufra account records.

## Run locally

1. Install the Node.js dependencies with `npm install`.
2. Configure the Replit-managed Clerk integration and ensure the app has
   `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `VITE_CLERK_PUBLISHABLE_KEY`,
   `SESSION_SECRET`, and `DATABASE_URL` in its environment.
3. Apply the schema with `npm run db:push`.
4. Start the app with `npm run dev`. The development server listens on port
   `5000`.

Enable email/password sign-in and Google as sign-in methods in the workspace
Auth pane. Google sign-in depends on that provider being configured for the
environment where the app runs.

## Account behavior

- Clerk manages credentials, email verification, and password recovery.
- Sufra stores the Clerk user ID, a keyed verified-email association, a stable
  public code, account status, and the minimum profile fields needed to check
  participation eligibility.
- Names, email addresses, and photos are not returned by the Sufra account API.
- A conflicting Clerk identity for an existing verified email returns an
  account-recovery response instead of creating or merging accounts.
- A participant must verify email, remain active, confirm they are 18 or older,
  and complete gender and profile-status fields before participating.
- The public home page is available without signing in.

## Checks

- `npm test` runs account-service, route, and development-database tests. The
  database test creates and removes a synthetic account record.
- `npm run check` runs TypeScript checks.
- `npm run build` creates the production client bundle.