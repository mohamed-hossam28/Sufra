# Use one booking lifecycle and derive availability

Keep the same booking identity from the initial capacity hold through confirmation, decline, withdrawal, expiry, or cancellation. Seats, meals, and volunteer roles share this lifecycle. A volunteer booking has quantity one and references a role on its original Rahman table.

A confirmed booking occupies the same requester-and-listing slot as a pending request. A requester who needs a different quantity or volunteer role must first cancel the confirmed booking while cancellation and new requests are still open. Keep published schedules fixed for the demo. A changed schedule requires canceling and republishing.

Derive availability from published capacity, live holds, and confirmed quantities. Serialize booking writes on the requester and the capacity owner so the pending limit and last available place hold under concurrency. Counteroffers retain the original hold deadline.
