# Sufra Ramadan demo release evidence

## Scope

This report covers issue #19. Ratings, reports, and account enforcement from issue #18 are deferred. The current work is verified in the development database and preview only; it has not been published.

## Repeatable development seed

Run `npm run db:seed:demo` from the development workspace. The script requires an explicit development target and refuses to run when `NODE_ENV=production`.

The seed creates:

- A Cairo walkthrough for one event-local date: 3 seats, 5 meal portions, and 1 original Rahman table.
- A US seat and meal fixture for country isolation.
- Two separate synthetic participants for last-place race checks.
- One volunteer role on the original Rahman table.
- The canonical public table share path, `/offers/20000000-0000-4000-8000-000000000003`.

Synthetic accounts do not correspond to Clerk users or real email addresses. Rerunning the seed does not duplicate records or reset booking and listing changes.

## Verified in development

- PostgreSQL dashboard totals filter by event-local date, country, and one or more area Place IDs.
- Same-country nearby area IDs contribute to totals; a matching area ID in another country remains isolated.
- Published seat and meal capacity stays in totals after pending bookings while listing cards show reduced availability.
- Full and ended Rahman tables remain counted for their event date. Hidden and canceled listings are excluded.
- A public table link resolves to the original table and its volunteer roles; repeated visits do not create another dashboard count.
- The seed was run twice and returned the same Cairo date and walkthrough totals.
- PostgreSQL integration tests cover last-place concurrency, booking deadlines, privacy, idempotent retries, and timed-event processing through a fresh database pool.

## Release checks still open

- Published Clerk signup, verification, password reset, and Google linking have not been tested on a published app.
- The authenticated dashboard has not been visually verified in a signed-in browser session.
- No published URL, tested commit, or synthetic-data recording exists yet.
- Keep booking and chat in the synthetic-data preview while issue #18 is deferred; do not publish real-user flows without a working report path and an assigned reviewer.
- No production deployment has been made, so production rollback evidence remains pending.
