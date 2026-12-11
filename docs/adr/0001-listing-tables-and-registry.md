# Use typed listing tables with a shared registry

Store iftar seat offers, extra meal offers, and original Rahman tables in separate PostgreSQL tables so each can carry its own fields, listing status, and search indexes. A shared listing registry holds the ID, owner, and type, so bookings and reports can reference the same listing identity and a repost can reference the original Rahman table. Each booking has its own status, and several booking statuses can coexist on a published listing.

Each listing table stores the selected Place ID, country code, event-local date, IANA time zone, and actual start and end times as applicable. Search uses these fields. Fetch provider labels and geometry as needed and store the organizer’s public Rahman table pin with the table.
