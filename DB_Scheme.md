# Sufra database schema

Logical schema for the two-day Replit PostgreSQL demo. The diagram uses proposed physical names and types. See [planning.md](planning.md) for the accepted behavior.

```mermaid
erDiagram
    accounts ||--o{ listings : owns
    listings ||--o| iftar_seat_offers : specializes
    listings ||--o| extra_meal_offers : specializes
    listings ||--o| rahman_tables : specializes
    rahman_tables ||--o{ volunteer_roles : offers
    rahman_tables ||--o{ rahman_table_reposts : receives
    accounts ||--o{ rahman_table_reposts : shares
    listings ||--o{ bookings : receives
    accounts ||--o{ bookings : requests
    accounts o|--o{ bookings : cancels
    volunteer_roles o|--o{ bookings : fills
    bookings ||--o| reservation_chats : opens
    reservation_chats ||--o{ chat_messages : contains
    accounts ||--o{ chat_messages : sends
    reservation_chats ||--o{ chat_read_positions : tracks
    accounts ||--o{ chat_read_positions : reads
    reservation_chats ||--o{ shared_location_versions : holds
    accounts ||--o{ shared_location_versions : shares
    accounts ||--o{ notifications : receives
    bookings ||--o{ ratings : qualifies
    accounts ||--o{ ratings : gives
    accounts ||--o{ ratings : receives
    accounts ||--o{ access_review_requests : requests
    accounts ||--o{ reports : submits
    listings o|--o{ reports : reported_listing
    reservation_chats o|--o{ reports : reported_chat
    shared_location_versions o|--o{ reports : reported_location
    reports o|--o{ moderation_actions : informs
    accounts o|--o{ moderation_actions : acts
    accounts o|--o{ moderation_actions : target_account
    listings o|--o{ moderation_actions : target_listing

    accounts {
        uuid id PK
        text clerk_user_id UK
        text verified_email_key UK
        text public_code UK
        text role
        text account_status
        text gender
        text profile_status
        timestamptz adult_confirmed_at
        timestamptz created_at
    }
    access_review_requests {
        uuid id PK
        uuid account_id FK
        text status
        timestamptz requested_at
        timestamptz reviewed_at
    }
    listings {
        uuid id PK
        uuid owner_id FK
        text listing_type
        timestamptz created_at
        timestamptz reviewer_hidden_at
    }
    iftar_seat_offers {
        uuid listing_id PK, FK
        text listing_type FK
        text listing_status
        text place_id
        text country_code
        date local_date
        text time_zone
        timestamptz starts_at
        int published_seats
        text audience
        text host_gender
        text household_description
    }
    extra_meal_offers {
        uuid listing_id PK, FK
        text listing_type FK
        text listing_status
        text place_id
        text country_code
        date local_date
        text time_zone
        timestamptz pickup_starts_at
        timestamptz pickup_ends_at
        int published_portions
        text food_description
        text dietary_details
        text allergen_details
    }
    rahman_tables {
        uuid listing_id PK, FK
        text listing_type FK
        text listing_status
        text service_status
        text place_id
        text country_code
        date local_date
        text time_zone
        timestamptz serving_starts_at
        timestamptz serving_ends_at
        int expected_walk_ins
        numeric public_latitude
        numeric public_longitude
    }
    volunteer_roles {
        uuid id PK
        uuid table_listing_id FK
        text name
        text duties
        timestamptz shift_starts_at
        timestamptz shift_ends_at
        int published_slots
    }
    rahman_table_reposts {
        uuid id PK
        uuid table_listing_id FK
        uuid account_id FK
        timestamptz created_at
    }
    bookings {
        uuid id PK
        uuid listing_id FK
        uuid requester_id FK
        uuid role_id FK "Volunteer bookings only"
        text booking_status
        int requested_quantity
        int counteroffer_quantity
        text requester_note
        timestamptz created_at
        timestamptz updated_at
        timestamptz hold_expires_at
        timestamptz booking_cutoff_at
        timestamptz confirmed_at
        timestamptz rating_eligible_at
        timestamptz qualification_processed_at
        timestamptz closed_at
        uuid canceled_by_account_id FK "Empty for a system action"
        text close_reason
        boolean canceled_late
    }
    reservation_chats {
        uuid id PK
        uuid booking_id FK, UK
        timestamptz created_at
    }
    chat_messages {
        uuid id PK
        uuid chat_id FK
        uuid sender_id FK
        bigint message_sequence
        text client_send_id
        text body
        timestamptz sent_at
    }
    chat_read_positions {
        uuid chat_id PK, FK
        uuid account_id PK, FK
        bigint last_seen_sequence
    }
    shared_location_versions {
        uuid id PK
        uuid chat_id FK
        uuid shared_by_account_id FK
        int version
        numeric private_latitude
        numeric private_longitude
        timestamptz arrival_at
        timestamptz shared_at
    }
    notifications {
        uuid id PK
        uuid recipient_id FK
        text event_key
        text category
        text destination_type
        uuid destination_id
        timestamptz created_at
        timestamptz read_at
    }
    ratings {
        uuid id PK
        uuid booking_id FK
        uuid rater_id FK
        uuid rated_account_id FK
        int stars
        timestamptz submitted_at
    }
    reports {
        uuid id PK
        uuid reporter_id FK
        text target_type
        uuid listing_id FK
        uuid chat_id FK
        uuid location_version_id FK
        text reason
        text note
        text report_status
        jsonb evidence_snapshot
        timestamptz submitted_at
    }
    moderation_actions {
        uuid id PK
        text actor_type
        uuid actor_account_id FK "Empty for a system action"
        uuid report_id FK
        uuid target_account_id FK
        uuid target_listing_id FK
        text action
        text reason
        jsonb prior_state
        jsonb resulting_state
        jsonb enforcement_facts
        timestamptz acted_at
    }
```

## Constraints and access

- **Typed listings.** Each registry row has exactly one matching detail row. Create them in one transaction. Check the fixed type on each detail table and reference the registry with a composite foreign key on ID and type. Reposts reference `rahman_tables`.
- **Capacity.** Check positive quantities, ordered windows, valid coordinates, and integer stars within 1–5. The volunteer role and booking must reference the same original table, and its requested quantity is one. Apply constraints to both the published capacity and subsequent changes against active commitments.
- **Booking states.** Use Pending, Counteroffered, Confirmed, Declined, Withdrawn, Expired, and Canceled. A partial unique index covers Pending, Counteroffered, and Confirmed by requester and canonical listing. Close elapsed holds in the transaction before applying uniqueness and pending limits. A qualifying booking stays confirmed as rating history.
- **Time.** Store times as `timestamptz` and keep the IANA zone and local start date on each listing. Check actual time after locks. A booking before its rating-eligibility time can be canceled under the normal rules. A booking that has qualified remains in rating history.
- **Chats and delivery.** Uniqueness covers booking-to-chat, chat plus message sequence, chat plus sender plus client send ID, chat plus location version, recipient plus notification event key, and booking plus rater. The chat read-position primary key is the chat/account pair.
- **Report targets.** Select exactly one target type. A listing report has a listing reference, a chat report has a chat reference, and a location report has a location version on its referenced chat. Store the accepted snapshot with the report. Location details stay out of ordinary chat reports and notifications.
- **Moderation.** Scope reads to the reported content. An account stop and a reviewer hide are independent. Keep audit entries append-only. Use an explicit system actor in the audit record when the actor account is empty.

## Initial indexes

| Query | Index starting point |
| --- | --- |
| Search and dashboard per listing type | Country code, Place ID, local date, with status and schedule available for filtering |
| Booking holds and slot availability | Listing ID, role ID, booking status, and hold expiry |
| Requester limits | Requester ID, booking status, and hold expiry |
| Timed worker | Hold expiry for pending states and rating eligibility for unprocessed confirmed bookings |
| Messages and unread notifications | Chat ID and message sequence, and recipient plus creation time for unread notifications |
| Scores and reviewer queue | Rated account ID, and report status plus submission time |

Current availability, published dashboard totals, account scores, and unread counts are derived from these records.
