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
- Dashboard summary rendering tests cover English LTR and Arabic RTL loading, retryable-error, scoped-total, and partial nearby-area warning states.
- A full-page screenshot records the synthetic public Rahman table and its volunteer role. It does not show the authenticated dashboard.
- A local production-mode smoke test showed the read-only notice, rejected offer creation, booking transitions, and chat messages with HTTP 503, and kept the health endpoint available. This used the development database; it is not a published-app test.

![Synthetic Cairo Rahman table and volunteer role](sufra-ramadan-table-walkthrough.jpg)

## Release checks still open

- Published Clerk signup, verification, password reset, and Google linking have not been tested on a published app.
- The authenticated dashboard has not been visually verified in a signed-in browser session.
- No published URL, tested commit, or full synthetic-data recording exists yet. The screenshot above is only public-table evidence.
- Keep booking and chat in the synthetic-data preview while issue #18 is deferred; do not publish real-user flows without a working report path and an assigned reviewer.

## Disable and restore

The deployment service currently reports that this project has no active deployment. No production rollback has been performed, and there is no production URL to record.

The next publish is configured for Autoscale with `npm run build` and `npm run start`.

In production mode, a visible notice explains that the demo is read-only. The server blocks writes that create or change offers, bookings, and private chat messages or locations. Browsing, map-location lookups, and reading existing data remain available. The development preview keeps interactive flows enabled for synthetic testing. Re-enabling production writes requires a code change after the reporting and reviewer gates are satisfied.

If a blocking check fails before publication, keep the app unpublished and keep real-user booking and chat out of scope. If the app is published before those gates pass, use the full-deployment shutdown as the immediate stop:

1. Open **Publishing**, choose **Shut down deployment**, and confirm. This stops the live deployment and deployment charges without deleting project files, code, or the database. Custom domain connections are removed and must be re-added if the project is published again.
2. Fix the blocking issue and rerun `npm run check`, `npm test`, and `npm run build`.
3. In **Publishing → History**, select the last known-good build and choose **Redeploy** only if restoring that older build is safer than publishing the fix.
4. Before reopening access, verify the actual published URL, run the health and dashboard-total smoke checks, and repeat every affected release check.

Replit references:

- [Deployment and publishing](https://docs.replit.com/help/deployment-and-publishing)
- [After you publish](https://docs.replit.com/features/publishing/after-you-publish)
