# Sufra planning decisions

Two builders deliver the full Ramadan demo in two days. The [implementation spec](https://github.com/mohamed-hossam28/Sufra/issues/11) defines the build. The [architecture map](https://github.com/mohamed-hossam28/Sufra/issues/1) indexes the accepted decisions, and the [database diagram](DB_Scheme.md) gives the table design, constraints, and initial indexes.

## Application and access

- Use one TypeScript app on a Replit Reserved VM. Serve React and Vite and the Node.js API from the same origin, with Express as the default. Use Replit PostgreSQL and Replit-managed Clerk. Keep development and production data separate. The web process and periodic worker share the deployment and production database.
- Support verified email/password, password reset, and Google sign-in. Linked methods use one Sufra account, public account code, and stopped status. Keep the verified sign-in email fixed during the demo. If a distinct Clerk ID appears for an existing email association, require account recovery.
- Visitors and unverified users browse public Rahman tables. Verified users with an incomplete profile can also browse seat and meal offers. Participation requires verified email, 18+ confirmation, gender, and profile status. Adults may include children in a reservation.
- Use public account codes in listings, requests, and chats. Keep names, email addresses, and Google profile photos private. The host reviewing a request sees the guest’s code, gender, profile status, score and review count, quantity, and optional group description. A guest sees the host’s score and review count before requesting.
- Use the approved Juice design and Iftar Horizon startup. Browser language sets the initial direction. Arabic is RTL, English is LTR and the fallback. The language switch updates the current page and moves the header logo without replaying the animation. Play the intro once per tab session, respect reduced motion, and show localized loading feedback if the app needs more time.

[Deployment](https://github.com/mohamed-hossam28/Sufra/issues/3#issuecomment-7620923164) · [Identity](https://github.com/mohamed-hossam28/Sufra/issues/6#issuecomment-7623331895) · [Approved bilingual journeys](https://github.com/mohamed-hossam28/Sufra/issues/5)

## Listings, discovery, and totals

- Store iftar seat offers, extra meal offers, and original Rahman tables in separate typed tables with their own statuses and indexes. The registry provides the shared listing ID, owner, and type for bookings and reports. Booking status belongs to each booking. A published five-portion offer can have one pending hold, one confirmed booking, and three portions still available.
- Original Rahman tables own their roles, shift slots, public pin, and status. Reposts link to the original. Keep expected walk-in capacity separate from volunteer slots. Let visitors browse table roles and return to the selected role after sign-in.
- Use Google Places IDs for area identity across Arabic and English, and show city and country where needed. Support current, approximate, and manual locations with optional permission. Search the selected area by default. Nearby search is opt-in and stays within the selected country.
- Store the selected Place ID, country code, event-local date, IANA zone, and actual schedule on each typed listing. Fetch Google place labels and geometry as needed. Shade the approximate area for seats and meals and sort using distance to its center. Original Rahman tables display an exact public pin. Private pins stay out of public search, map data, and notification previews. An authorized participant can explicitly use the private map picker or open the shared pin in Google Maps.
- An original Rahman table is Upcoming before service. During service, Serving and Full tables are discoverable. Ended and canceled tables leave discovery. A direct link to a canceled table shows its status.
- Dashboard totals count published seats, published meal portions, and original Rahman tables for the selected local date and areas. Full and ended tables count for that date. Hidden and canceled listings are excluded. Holds and bookings change current availability on cards.

[Listings, location, and dashboard](https://github.com/mohamed-hossam28/Sufra/issues/7#issuecomment-7624347234) · [Listing table ADR](docs/adr/0001-listing-tables-and-registry.md)

## Bookings and chat

- Use one booking ID from request through its terminal outcome. Requests hold capacity until the earlier of two hours or the start of the iftar, pickup window, or shift. Enforce one active booking or request per account and original listing and at most three pending requests per account. An expiry, decline, withdrawal, or cancellation releases applicable capacity. Confirmation and capacity writes are transactional.
- A smaller quantity counteroffer releases the difference immediately, keeps its original deadline, and counts as one pending request. For a different confirmed quantity or volunteer role, cancel the existing booking before submitting again while the listing remains bookable. Fixed published schedules require cancellation and republication to change.
- A confirmed cancellation in the three hours before start is late. Record who canceled and keep the demo score independent of lateness. Once a booking qualifies for ratings, it stays in rating history and cancellation closes.
- Create one private chat on confirmation. For seats and meals, the host previews and confirms a pin and arrival time for that booking. Seats default to the iftar start and pickup times must fall within the pickup window. Each correction updates the same card using a new stored version. Volunteers use the public table pin and shift.
- On cancellation or a stop, existing chats remain readable and reportable with sending disabled. Omit the private pin, arrival time, and map actions from the participant API and interface. A normally completed booking stays usable in chat while both accounts are active.
- Persist in-app notifications and unread state. The foreground refresh interval is five seconds, with an immediate refresh on focus. Requests and Messages badges are separate, read state follows the account across devices, and receipts are private. Deduplicate message sends and notifications with stable identifiers. Notify relevant users of requests, decisions, counteroffers and responses, withdrawals, expiry, cancellation, new messages, location changes, and rating availability.

[Booking rules](https://github.com/mohamed-hossam28/Sufra/issues/4#issuecomment-7620989433) · [Chat and notifications](https://github.com/mohamed-hossam28/Sufra/issues/8#issuecomment-7624626564) · [Booking ADR](docs/adr/0002-booking-lifecycle-and-capacity.md)

## Ratings, reports, and stops

- Each active participant can give one integer rating from 1 to 5 to the other participant per qualifying reservation. Eligibility starts at iftar time for seats and at the end of the pickup window or shift for meals and volunteers. Public walk-ins do not generate ratings. Each reservation counts once regardless of quantity.
- At three qualifying reservations, evaluate the exact average of received ratings. Below **3.5/5** stops the account. Exactly **3.5** stays active, and a user with zero ratings has no score to evaluate. After manual reactivation, the next new valid rating triggers a fresh check even if the average stays the same.
- Automatic and manual stops hide open offers, close inbound and outbound pending requests, cancel confirmed bookings that have yet to qualify, release applicable capacity, and notify affected counterparts. Reactivation restores still-open offers hidden solely by the stop. Reviewer-hidden listings, canceled bookings, and released holds stay closed. A reviewer hide by itself blocks discovery and new requests while existing holds and bookings follow their usual rules.
- Reports go to a private reviewer queue with a reason, optional note, target, and snapshot. A report on the shared-location card keeps the exact version reported. Other chat reports omit the structured location card. The reported user never sees who submitted the report. Stopped users can report existing chats.
- Reviewers can dismiss reports, hide reported listings, stop accounts, and reactivate them. Admins also manage reviewer access. Preserve append-only audit entries with the actor, action, time, reason, target, state change, and linked report when available.

[Ratings, reports, and enforcement](https://github.com/mohamed-hossam28/Sufra/issues/9#issuecomment-7627259429) · [Private evidence ADR](docs/adr/0003-report-evidence-and-private-locations.md) · [Unread state and scores ADR](docs/adr/0004-unread-state-and-account-scores.md)

## Delivery and verification

| Day | Work |
| --- | --- |
| 1 | Set up Replit, PostgreSQL, and Clerk. Build account flows, the three publishing paths, and the first booking and search flows alongside the bilingual screens. Publish an early preview once it starts reliably. |
| 2 | Finish the full scope. Run automated booking, privacy, timing, and enforcement checks and the published walkthrough. Record the URL, tested commit, results, and synthetic-data walkthrough. |

- Publish the preview before all features are ready if useful. Use synthetic data for early walkthroughs. Open each real-user flow after its applicable access, privacy, and booking checks pass. Before real users book and chat, provide a working report path and an assigned reviewer.
- Exercise the user-facing API against PostgreSQL for concurrency, private access, and retry behavior. Use the published browser journeys for integration with Clerk and Google and for the English LTR and Arabic RTL flows on mobile and desktop. Cover loading, empty, and retryable error states.
- Seed the walkthrough with three Moqattam seats, five meal portions, and one original Rahman table with a role and repost. Keep US isolation, last-place races, and enforcement fixtures outside the walkthrough totals. The completed demo must pass all eight [acceptance criteria](Sufra%20Requirement.md#demo-acceptance-criteria).
- If an enabled flow fails a blocking check, disable the affected flow or restore a known-good deployment. Recheck it before restoring access.

[Two-day release gates](https://github.com/mohamed-hossam28/Sufra/issues/10#issuecomment-7627439851)
