# Publish Rahman tables as public walk-in listings

Represent an original Rahman table as a typed listing in the shared registry and its own `rahman_tables` record. Store the organizer-selected Place ID, exact public coordinates, place label, event-local date, IANA time zone, serving window, table name, description, and expected walk-in count. Derive the serving start from local sunset at the exact table pin and the event time zone; use 23:59 local time as the internal end. Do not ask organizers to enter serving start or end times. The public discovery API may return those exact coordinates for Rahman tables only; seat and meal listings continue to expose neighborhood labels without coordinates.

Keep the original Rahman table non-bookable as a walk-in event. Volunteer roles on that table use their own slots and the shared booking lifecycle; those slots do not change expected walk-in guests. Derive Upcoming, Serving, Full, Ended, and Canceled from the schedule, service state, and registry status. Public browse includes only published tables whose serving window has not ended; a direct public link may show Ended or Canceled status.

**Why:** Rahman tables are walk-in public events, unlike seat and meal offers that require a private booking and may have a private address. Exact public pins are necessary for discovery; retaining exact seat or meal coordinates would violate the existing privacy boundary.

**How to apply:** Add Rahman tables to the existing public Offers/Explore surfaces and publish flow. Show the event date in the publish preview; retain the calculated serving window for listing status and public event details. Do not add them to booking capacity holds or persist exact coordinates for seat and meal listings.
