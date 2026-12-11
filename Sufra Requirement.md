# Sufra product requirements

## Purpose and scope

Sufra helps guests find a place at iftar or collect extra meals, and helps Rahman table organizers find volunteers. Hosts publish offers. Guests request seats or meals from existing offers. Volunteers apply for specific roles. The app uses public account codes and opens private chat when a booking is confirmed.

Two builders will deliver the full Ramadan demo in two days, with worldwide area search and Arabic and English interfaces. Production will support the same listing types year-round. Guest-authored requests, public comments, SMS verification, and attendance dispute resolution are outside the demo scope.

## Accounts and permissions

| User | Permissions |
| --- | --- |
| Visitor or unverified user | Browse Rahman tables, including exact public pins and serving times. |
| Verified user | Publish offers, request seats or meals, apply for volunteer roles, and use the chat for an accepted reservation. |
| Reviewer | Review reports, dismiss reports, hide reported posts, stop accounts, and reactivate accounts. |
| Admin | Carry out reviewer actions and manage reviewer access. |
| Stopped account | Read and report existing chats. New posts, bookings, applications, and chat messages are disabled. |

- Support email and password with email verification and password reset, plus Google sign-in. A verified email from Google satisfies the verification requirement.
- Account holders must be 18 or older. An adult may include children in a reservation.
- Assign each account a stable, unique public code, such as `#4821`. Use it on posts, requests, and chats. Keep account names, email addresses, and Google profile photos private.
- Show a guest's code, gender, profile status such as student or worker, rating, review count, and requested quantity to the host reviewing their request. A family or group request can include a brief description of the group. Guests can see the host's rating and review count before requesting.
- A stopped account cannot register again with the same verified email. A reviewer or admin can reactivate the existing account. This restriction is email-based, so someone using a different email could register a separate account.

## Listings

| Type | Required details | Participation |
| --- | --- | --- |
| Iftar seats | Seat count, approximate area, date and time, intended audience, host gender, and brief household description such as “one daughter and one son” | Verified guests request one or more seats. |
| Extra meals | Portion count, approximate area, pickup date and window, and brief food description | Verified guests request one or more portions. |
| Rahman table | Exact public map pin, date, expected serving window, and expected number of people served | Guests attend as walk-ins. Verified volunteers apply for a specific role. |

- Seat listings display the intended audience, such as adult women, students, or families. Hosts use that information and the request details when deciding whom to accept. Household genders and broad age groups are optional details. Use general descriptions for children.
- Extra meal listings can include dietary and allergen information.
- When a table needs volunteers, the organizer publishes each role's duties, shift, and available slots. Guest serving capacity and volunteer slots are tracked separately.
- A user can repost a Rahman table by linking to the original. All applications, slots, location details, and status changes belong to the original.
- A table is discoverable during its serving window. Its organizer can mark it Serving, Full, or Cancelled.

## Search, maps, and languages

- Allow users to start with their current location, an approximate location, or a manually selected area. Location permission is optional.
- Support worldwide area search. Show city and country in suggestions where needed to distinguish similarly named areas. Scope results to the selected area and any nearby areas the user includes. A US search must exclude listings in Egypt.
- Filter by listing type and date. Support nearby-area search and distance sorting. Label distances to seats and pickups as approximate.
- Only Rahman tables expose exact public pins. Seat and meal listings show an approximate area. Private addresses must also stay out of public search and map data.
- Store the event's time zone and show the local schedule. Use the corresponding actual time for hold expiry, cancellation cutoffs, and rating availability.
- Use RTL for Arabic and LTR for English. Localize interface strings, dates, and plural forms so more languages can be added. Display user-written descriptions as entered.

## Reservations and volunteer applications

| Action | Result |
| --- | --- |
| Submit a seat or meal request, or apply for a role | Hold the requested capacity for up to two hours, ending sooner if bookings close. Notify the host. |
| Host accepts | Confirm the booking and open a private chat. |
| Host declines, requester withdraws, or the hold expires | Release the held capacity. |
| Host offers a smaller quantity | Keep the revised quantity held until the original expiry and release the difference. The requester accepts or declines. |
| A participant cancels a confirmed booking | Notify the other participant. Release the capacity if the listing is still bookable. |
| Booking window closes | Close new requests and release pending holds. Preserve confirmed bookings for ratings. |

- Allow one open request per account per listing and up to three pending requests across listings.
- Update requests and capacity together. Concurrent requests for the last place must result in only one hold. An expired or withdrawn request cannot be accepted.
- Hosts can edit descriptions and change capacity within the constraint that total capacity must cover existing holds and confirmed bookings.
- The Ramadan demo uses fixed event times and supports quantity counteroffers. Production counteroffers can include a different time, which applies only after acceptance.
- Mark a confirmed cancellation as late from three hours before the agreed start up to the start. For a 6 p.m. event, a 3 p.m. cancellation is late. Record the cancelling party. The demo records lateness without changing the score.

## Private chat and notifications

- Create one chat per confirmed reservation. Participants appear under their public codes. Access belongs to the participants, with reviewer access to relevant messages through the report workflow.
- Opening chat requires acceptance. Sharing a private address requires a separate action by the host. **Share address** displays it only in that reservation's chat.
- Send in-app notifications for new requests, counteroffers, approvals, declines, cancellations, new messages, and rating availability. Email is used for account verification and password reset.

## Ratings and account enforcement

- Each participant can rate the other once per confirmed, non-canceled reservation. Ratings open after the scheduled iftar time for a seat booking, or after the end of the pickup window or volunteer shift. Public walk-ins do not generate ratings.
- Calculate the score as the average of received ratings on a five-star scale. Show the score and review count together.
- Enforce the threshold after three qualifying reservations. A reservation qualifies when it was confirmed, was not canceled, and has reached the time when ratings open. Each reservation counts once regardless of quantity.
- Evaluate the threshold when the third reservation qualifies and when a new rating changes the score for an eligible account. Stop accounts below **3.5/5**. Exactly **3.5/5** stays active. An account with no reviews has no score to evaluate.
- When an account stops, hide its open offers, cancel affected active bookings, release capacity on other hosts' listings where applicable, and notify affected participants. Existing chats remain readable and reportable.
- Reactivation restores access. Canceled bookings remain canceled. Check automatic enforcement again when a new qualifying rating arrives.

## Reports and moderation

- Provide a **Report** action on every post and chat. Send the report privately to the reviewer queue with a reason, optional note, and a reference to the reported content.
- Keep the reporter's identity private from the reported user. Show reviewers the reported post or relevant chat messages.
- A report goes to a reviewer for a decision. Reviewers and admins can dismiss reports, hide posts, stop accounts, and reactivate accounts. Record the actor, action, and time.

## Dashboard

Show published seat capacity, published meal portions, and the number of original Rahman tables for the selected area and date. Exclude hidden or canceled listings. Reposts do not add tables and reservations do not reduce published totals. Listing cards show current availability separately.

## Two-day plan

| Day | Deliverable |
| --- | --- |
| 1 | Set up Replit, PostgreSQL, and account flows. Build publishing for all three listing types and start the booking and search flows in parallel with the Arabic and English screens. Publish a preview once the app starts reliably. |
| 2 | Complete search, bookings, volunteer applications, chat and location sharing, notifications, ratings, moderation, and dashboard totals. Run the acceptance checks on the published app and record the walkthrough. |

The early Replit preview can use synthetic data before all features are ready. Open each flow to real users after its access, privacy, and booking checks pass. Have a working report path and an assigned reviewer before real users can book and chat. Completion of the full demo requires all eight acceptance criteria below.

## Demo acceptance criteria

1. A family in Moqattam publishes three seats for students. A guest in Nasr City uses nearby-area search and requests a seat. The host sees the guest profile and accepts. Chat opens under account codes, and the address only appears after the host shares it.
2. A restaurant publishes five extra portions. A guest requests one. The pending request holds one portion, while the dashboard still counts all five published portions.
3. A signed-out visitor finds a Rahman table's exact pin and serving time. A verified volunteer applies for a named role. The organizer accepts, and chat opens. A repost opens the same original table.
4. Two requests compete for the last seat and only one gets a hold. A decline or expired hold frees capacity. A late cancellation frees capacity while bookings are open and records lateness without changing the demo score.
5. After an account reaches three qualifying reservations, a low review brings its score below 3.5. The account is stopped and a new booking attempt is blocked. A reviewer can reactivate it without restoring canceled bookings.
6. A user reports a post or chat. A reviewer can inspect it and take action. The reported user does not see who submitted it.
7. Switching between Cairo and a US area changes the geography of search results. Switching between Arabic and English changes layout direction and preserves access to the booking flow.
8. The demo dashboard shows **3 seats, 5 meals, and 1 table** after reservations are made.

## Working assumptions and deferred decisions

- The demo makes Rahman tables public and requires verification to browse seat and extra meal listings.
- Rating enforcement uses the reviews received when the account reaches three qualifying reservations. For example, one 2-star review after three qualifying reservations triggers a stop.
- A host shares a private address separately for each reservation.
- The amount and scoring method for late-cancellation deductions are deferred. Attendance disputes and year-round scheduling are outside the demo scope.
