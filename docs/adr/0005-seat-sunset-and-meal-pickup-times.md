# Calculate seat cutoffs at local sunset and use one meal pickup time

Seat offers ask hosts for an event date, neighborhood, and time zone, but do not ask them to enter an iftar start or end time. Calculate local sunset from the event date and neighborhood-level geocoding, then use that instant as the booking cutoff. Round geocoded coordinates to two decimal places and do not persist or display coordinates.

Extra meal offers ask for one pickup time because hosts and guests meet then. Derive an internal end time for booking eligibility; do not expose an end pickup time in the form or guest-facing schedule. Seat schedules are displayed as dates only, while meal schedules show the event date and pickup time.

**Why:** Iftar seats follow sunset, while extra meals require a specific handoff time. A hidden manually entered end time can mislead hosts and guests, and exact coordinates are not needed to identify a neighborhood-level sunset.
