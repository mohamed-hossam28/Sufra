import type { Pool, PoolClient } from "pg";
import { evaluateDueAutoStopsInTx } from "./enforcement-service";

export type NotificationCategory = "request" | "message";

export type NotificationEventType =
  | "booking_requested"
  | "booking_counteroffered"
  | "counteroffer_accepted"
  | "counteroffer_declined"
  | "booking_approved"
  | "booking_declined"
  | "booking_withdrawn"
  | "booking_expired"
  | "booking_cancelled"
  | "booking_cancelled_account_stop"
  | "chat_message"
  | "location_shared"
  | "location_corrected"
  | "rating_available";

export class ChatError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "ChatError";
  }
}

export type ChatLocationCard =
  | {
      state: "not_shared";
      canCopyAndOpenMaps: false;
    }
  | {
      state: "redacted";
      reason: "booking_cancelled" | "account_stopped";
      canCopyAndOpenMaps: false;
    }
  | {
      state: "shared";
      versionId: string;
      versionNumber: number;
      label: string;
      latitude: number;
      longitude: number;
      arrivalTime: string;
      note: string;
      sharedAt: string;
      canCopyAndOpenMaps: true;
    };

export interface ReservationChatSummary {
  id: string;
  bookingId: string;
  listingId: string;
  listingType: "seat" | "meal" | "volunteer";
  bookingStatus: string;
  areaName: string;
  city: string;
  eventDate: string;
  timeZone: string;
  startAt: string;
  startTime: string;
  endTime: string;
  heldQuantity: number;
  volunteerRoleTitle: string | null;
  tableName: string | null;
  publicPlaceName: string | null;
  viewerRole: "host" | "guest";
  counterpartPublicCode: string;
  canSend: boolean;
  readOnlyReason: "booking_cancelled" | "account_stopped" | null;
  hasLocationShared: boolean;
  unreadCount: number;
  updatedAt: string;
  lastMessageAt: string | null;
}

export interface ChatMessageDto {
  id: string;
  senderPublicCode: string;
  isOwn: boolean;
  body: string;
  createdAt: string;
}

export interface ReservationChatDetail {
  chat: ReservationChatSummary;
  canShareLocation: boolean;
  defaultArrivalTime: string;
  pickupWindowStart: string | null;
  pickupWindowEnd: string | null;
  locationCard: ChatLocationCard;
  messages: ChatMessageDto[];
}

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  eventType: NotificationEventType;
  bookingId: string | null;
  chatId: string | null;
  actorPublicCode: string | null;
  readAt: string | null;
  createdAt: string;
  destination: "chat" | "bookings" | "inbox";
}

type Db = Pick<Pool, "connect" | "query">;

async function inTransaction<T>(
  pool: Pick<Pool, "connect">,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}

function normalizeTimeHHMM(value: string): string {
  return value.slice(0, 5);
}

function isValidClockTime(value: string): boolean {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return false;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  return hours < 24 && minutes < 60;
}

export async function insertNotificationInTx(
  client: PoolClient,
  input: {
    recipientAccountId: string;
    eventKey: string;
    category: NotificationCategory;
    eventType: NotificationEventType;
    bookingId?: string | null;
    chatId?: string | null;
    actorPublicCode?: string | null;
  },
): Promise<void> {
  await client.query(
    `insert into notifications
       (recipient_account_id, event_key, category, event_type, booking_id, chat_id, actor_public_code)
     values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (recipient_account_id, event_key) do nothing`,
    [
      input.recipientAccountId,
      input.eventKey,
      input.category,
      input.eventType,
      input.bookingId ?? null,
      input.chatId ?? null,
      input.actorPublicCode ?? null,
    ],
  );
}

export async function ensureReservationChatInTx(
  client: PoolClient,
  input: {
    bookingId: string;
    hostAccountId: string;
    guestAccountId: string;
  },
): Promise<string> {
  const inserted = await client.query<{ id: string }>(
    `insert into reservation_chats (booking_id, host_account_id, guest_account_id)
     values ($1, $2, $3)
     on conflict (booking_id) do nothing
     returning id`,
    [input.bookingId, input.hostAccountId, input.guestAccountId],
  );
  if (inserted.rows[0]?.id) return inserted.rows[0].id;
  const existing = await client.query<{ id: string }>(
    `select id from reservation_chats where booking_id = $1`,
    [input.bookingId],
  );
  const id = existing.rows[0]?.id;
  if (!id) throw new Error("Reservation chat lookup failed after upsert.");
  return id;
}

export async function processTimedEvents(pool: Pick<Pool, "connect">): Promise<{
  expiredCount: number;
  ratingNotificationsInserted: number;
  accountsAutoStopped: number;
}> {
  return inTransaction(pool, async (client) => {
    const expired = await client.query<{
      id: string;
      requester_account_id: string;
      owner_account_id: string;
      requester_code: string;
      owner_code: string;
    }>(
      `with due as (
         update bookings
         set status = 'expired', held_quantity = 0, updated_at = now()
         where status in ('pending', 'counteroffered')
           and (expires_at <= now() or cutoff_at <= now())
         returning id, listing_id, requester_account_id
       )
       select d.id, d.requester_account_id, l.owner_account_id,
              req.public_code as requester_code, host.public_code as owner_code
       from due d
       join listing_registry l on l.id = d.listing_id
       join accounts req on req.id = d.requester_account_id
       join accounts host on host.id = l.owner_account_id`,
    );

    for (const row of expired.rows) {
      await insertNotificationInTx(client, {
        recipientAccountId: row.requester_account_id,
        eventKey: `booking_expired:${row.id}`,
        category: "request",
        eventType: "booking_expired",
        bookingId: row.id,
        actorPublicCode: row.owner_code,
      });
      await insertNotificationInTx(client, {
        recipientAccountId: row.owner_account_id,
        eventKey: `booking_expired:${row.id}`,
        category: "request",
        eventType: "booking_expired",
        bookingId: row.id,
        actorPublicCode: row.requester_code,
      });
    }

    const ratingDue = await client.query<{
      id: string;
      requester_account_id: string;
      owner_account_id: string;
      requester_code: string;
      owner_code: string;
      chat_id: string | null;
    }>(
      `select b.id, b.requester_account_id, l.owner_account_id,
              req.public_code as requester_code, host.public_code as owner_code,
              c.id as chat_id
       from bookings b
       join listing_registry l on l.id = b.listing_id
       join accounts req on req.id = b.requester_account_id
       join accounts host on host.id = l.owner_account_id
       left join reservation_chats c on c.booking_id = b.id
       where b.status = 'confirmed'
         and b.rating_eligible_at <= now()
         and not exists (
           select 1 from notifications n
           where n.recipient_account_id = b.requester_account_id
             and n.event_key = ('rating_available:' || b.id::text)
         )`,
    );

    let ratingNotificationsInserted = 0;
    for (const row of ratingDue.rows) {
      await insertNotificationInTx(client, {
        recipientAccountId: row.requester_account_id,
        eventKey: `rating_available:${row.id}`,
        category: "request",
        eventType: "rating_available",
        bookingId: row.id,
        chatId: row.chat_id,
        actorPublicCode: row.owner_code,
      });
      await insertNotificationInTx(client, {
        recipientAccountId: row.owner_account_id,
        eventKey: `rating_available:${row.id}`,
        category: "request",
        eventType: "rating_available",
        bookingId: row.id,
        chatId: row.chat_id,
        actorPublicCode: row.requester_code,
      });
      ratingNotificationsInserted += 2;
    }

    const { accountsAutoStopped } = await evaluateDueAutoStopsInTx(client);

    return {
      expiredCount: expired.rows.length,
      ratingNotificationsInserted,
      accountsAutoStopped,
    };
  });
}

interface RawChatRow {
  id: string;
  booking_id: string;
  listing_id: string;
  listing_type: "seat" | "meal" | "volunteer";
  booking_status: string;
  area_name: string;
  city: string;
  event_date: string;
  time_zone: string;
  start_at: Date;
  start_time: string;
  end_time: string;
  held_quantity: number;
  volunteer_role_title: string | null;
  table_name: string | null;
  public_place_name: string | null;
  host_account_id: string;
  guest_account_id: string;
  host_public_code: string;
  guest_public_code: string;
  host_status: string;
  guest_status: string;
  has_location_shared: boolean;
  unread_count: number;
  updated_at: Date;
  last_message_at: Date | null;
}

function mapChatSummary(row: RawChatRow, viewerAccountId: string): ReservationChatSummary {
  const viewerRole: "host" | "guest" =
    row.host_account_id === viewerAccountId ? "host" : "guest";
  const readOnlyReason: "booking_cancelled" | "account_stopped" | null =
    row.booking_status === "cancelled"
      ? "booking_cancelled"
      : row.host_status !== "active" || row.guest_status !== "active"
        ? "account_stopped"
        : null;
  const canSend = row.booking_status === "confirmed" && readOnlyReason === null;

  return {
    id: row.id,
    bookingId: row.booking_id,
    listingId: row.listing_id,
    listingType: row.listing_type,
    bookingStatus: row.booking_status,
    areaName: row.area_name,
    city: row.city,
    eventDate: row.event_date,
    timeZone: row.time_zone,
    startAt: row.start_at.toISOString(),
    startTime: normalizeTimeHHMM(row.start_time),
    endTime: normalizeTimeHHMM(row.end_time),
    heldQuantity: row.held_quantity,
    volunteerRoleTitle: row.volunteer_role_title,
    tableName: row.table_name,
    publicPlaceName: row.public_place_name,
    viewerRole,
    counterpartPublicCode:
      viewerRole === "host" ? row.guest_public_code : row.host_public_code,
    canSend,
    readOnlyReason,
    hasLocationShared: row.has_location_shared,
    unreadCount: Number(row.unread_count) || 0,
    updatedAt: row.updated_at.toISOString(),
    lastMessageAt: row.last_message_at ? row.last_message_at.toISOString() : null,
  };
}

const chatSummarySelect = `
  select c.id, c.booking_id, b.listing_id,
         case when l.type = 'rahman' then 'volunteer' else l.type end as listing_type,
         b.status as booking_status,
         l.area_name, l.city, l.event_date, l.time_zone,
         b.start_at,
         coalesce(s.start_time, m.pickup_start, vr.shift_start, r.serving_start)::text as start_time,
         coalesce(s.end_time, m.pickup_end, vr.shift_end, r.serving_end)::text as end_time,
         b.held_quantity,
         vr.title as volunteer_role_title,
         r.table_name,
         r.place_name as public_place_name,
         c.host_account_id, c.guest_account_id,
         host.public_code as host_public_code,
         guest.public_code as guest_public_code,
         host.account_status as host_status,
         guest.account_status as guest_status,
         exists (
           select 1 from chat_location_versions lv where lv.chat_id = c.id
         ) as has_location_shared,
         (
           select count(*)::int
           from chat_messages m
           left join chat_read_positions rp
             on rp.chat_id = c.id and rp.account_id = $1
           left join chat_messages rm on rm.id = rp.last_read_message_id
           where m.chat_id = c.id
             and m.sender_account_id <> $1
             and (
               rp.id is null
               or (
                 rm.id is not null
                 and (m.created_at, m.id) > (rm.created_at, rm.id)
               )
               or (
                 rm.id is null
                 and m.created_at > rp.last_read_at
               )
             )
         ) as unread_count,
         c.updated_at,
         (
           select max(m.created_at) from chat_messages m where m.chat_id = c.id
         ) as last_message_at
  from reservation_chats c
  join bookings b on b.id = c.booking_id
  join listing_registry l on l.id = b.listing_id
  left join seat_offers s on s.listing_id = l.id
  left join meal_offers m on m.listing_id = l.id
  left join rahman_tables r on r.listing_id = l.id
  left join volunteer_roles vr on vr.id = b.volunteer_role_id
  join accounts host on host.id = c.host_account_id
  join accounts guest on guest.id = c.guest_account_id
`;

export async function listReservationChats(
  pool: Pick<Pool, "query">,
  accountId: string,
): Promise<ReservationChatSummary[]> {
  const result = await pool.query<RawChatRow>(
    `${chatSummarySelect}
     where c.host_account_id = $1 or c.guest_account_id = $1
     order by coalesce((select max(m.created_at) from chat_messages m where m.chat_id = c.id), c.updated_at) desc`,
    [accountId],
  );
  return result.rows.map((row) => mapChatSummary(row, accountId));
}

export async function getReservationChatDetail(
  pool: Pick<Pool, "query">,
  accountId: string,
  chatId: string,
): Promise<ReservationChatDetail> {
  const chatResult = await pool.query<RawChatRow>(
    `${chatSummarySelect}
     where c.id = $2`,
    [accountId, chatId],
  );
  const row = chatResult.rows[0];
  if (!row) {
    throw new ChatError("Reservation chat not found.", 404, "chat_not_found");
  }
  if (row.host_account_id !== accountId && row.guest_account_id !== accountId) {
    throw new ChatError("You cannot access this reservation chat.", 403, "not_chat_participant");
  }

  const summary = mapChatSummary(row, accountId);

  const messagesResult = await pool.query<{
    id: string;
    sender_account_id: string;
    sender_public_code: string;
    body: string;
    created_at: Date;
  }>(
    `select m.id, m.sender_account_id, a.public_code as sender_public_code, m.body, m.created_at
     from chat_messages m
     join accounts a on a.id = m.sender_account_id
     where m.chat_id = $1
     order by m.created_at asc, m.id asc`,
    [chatId],
  );

  let locationCard: ChatLocationCard;
  if (!summary.canSend) {
    locationCard = {
      state: "redacted",
      reason: summary.readOnlyReason ?? "booking_cancelled",
      canCopyAndOpenMaps: false,
    };
  } else {
    const latestLocation = await pool.query<{
      id: string;
      version_number: number;
      label: string;
      latitude: number;
      longitude: number;
      arrival_time: string;
      note: string;
      created_at: Date;
    }>(
      `select id, version_number, label, latitude, longitude,
              arrival_time::text as arrival_time, note, created_at
       from chat_location_versions
       where chat_id = $1
       order by version_number desc
       limit 1`,
      [chatId],
    );
    const loc = latestLocation.rows[0];
    if (!loc) {
      locationCard = {
        state: "not_shared",
        canCopyAndOpenMaps: false,
      };
    } else {
      locationCard = {
        state: "shared",
        versionId: loc.id,
        versionNumber: loc.version_number,
        label: loc.label,
        latitude: loc.latitude,
        longitude: loc.longitude,
        arrivalTime: normalizeTimeHHMM(loc.arrival_time),
        note: loc.note,
        sharedAt: loc.created_at.toISOString(),
        canCopyAndOpenMaps: true,
      };
    }
  }

  return {
    chat: summary,
    canShareLocation:
      summary.canSend && summary.viewerRole === "host" && summary.listingType !== "volunteer",
    defaultArrivalTime: summary.startTime,
    pickupWindowStart: summary.listingType === "meal" ? summary.startTime : null,
    pickupWindowEnd: summary.listingType === "meal" ? summary.endTime : null,
    locationCard,
    messages: messagesResult.rows.map((msg) => ({
      id: msg.id,
      senderPublicCode: msg.sender_public_code,
      isOwn: msg.sender_account_id === accountId,
      body: msg.body,
      createdAt: msg.created_at.toISOString(),
    })),
  };
}

export async function sendChatMessage(
  pool: Pick<Pool, "connect">,
  accountId: string,
  chatId: string,
  input: { clientSendId: string; body: string },
): Promise<{ message: ChatMessageDto; deduplicated: boolean }> {
  const clientSendId = input.clientSendId.trim();
  const body = input.body.trim();
  if (!clientSendId || clientSendId.length > 120) {
    throw new ChatError("A valid client send ID is required.", 400, "invalid_send_id");
  }
  if (!body || body.length > 2000) {
    throw new ChatError("Message text must be between 1 and 2000 characters.", 400, "invalid_message");
  }

  return inTransaction(pool, async (client) => {
    const chatRes = await client.query<{
      id: string;
      booking_id: string;
      host_account_id: string;
      guest_account_id: string;
    }>(
      `select id, booking_id, host_account_id, guest_account_id
       from reservation_chats where id = $1 for update`,
      [chatId],
    );
    const chat = chatRes.rows[0];
    if (!chat) throw new ChatError("Reservation chat not found.", 404, "chat_not_found");
    if (chat.host_account_id !== accountId && chat.guest_account_id !== accountId) {
      throw new ChatError("You cannot send messages in this chat.", 403, "not_chat_participant");
    }

    const bookingRes = await client.query<{ status: string }>(
      `select status from bookings where id = $1 for update`,
      [chat.booking_id],
    );
    const booking = bookingRes.rows[0];
    if (!booking || booking.status !== "confirmed") {
      throw new ChatError(
        "This reservation chat is read-only because the booking is no longer confirmed.",
        409,
        "chat_read_only",
      );
    }

    const participantIds = [chat.host_account_id, chat.guest_account_id].sort();
    const accountsRes = await client.query<{
      id: string;
      public_code: string;
      account_status: string;
    }>(
      `select id, public_code, account_status
       from accounts where id = any($1::uuid[]) order by id for update`,
      [participantIds],
    );
    const sender = accountsRes.rows.find((row) => row.id === accountId);
    const other = accountsRes.rows.find((row) => row.id !== accountId);
    if (!sender || !other) {
      throw new ChatError("Participant account not found.", 404, "account_not_found");
    }
    if (sender.account_status !== "active" || other.account_status !== "active") {
      throw new ChatError(
        "This reservation chat is read-only because an account is paused.",
        403,
        "account_stopped",
      );
    }

    const inserted = await client.query<{ id: string; body: string; created_at: Date }>(
      `insert into chat_messages (chat_id, sender_account_id, client_send_id, body)
       values ($1, $2, $3, $4)
       on conflict (chat_id, sender_account_id, client_send_id) do nothing
       returning id, body, created_at`,
      [chatId, accountId, clientSendId, body],
    );

    if (!inserted.rows[0]) {
      const existing = await client.query<{ id: string; body: string; created_at: Date }>(
        `select id, body, created_at
         from chat_messages
         where chat_id = $1 and sender_account_id = $2 and client_send_id = $3`,
        [chatId, accountId, clientSendId],
      );
      const row = existing.rows[0];
      if (!row) throw new Error("Idempotent message lookup returned no row.");
      return {
        message: {
          id: row.id,
          senderPublicCode: sender.public_code,
          isOwn: true,
          body: row.body,
          createdAt: row.created_at.toISOString(),
        },
        deduplicated: true,
      };
    }

    const saved = inserted.rows[0];
    await client.query(
      `update reservation_chats set updated_at = now() where id = $1`,
      [chatId],
    );
    await client.query(
      `insert into chat_read_positions (chat_id, account_id, last_read_message_id, last_read_at, updated_at)
       values ($1, $2, $3, $4, now())
       on conflict (chat_id, account_id) do update
       set last_read_message_id = excluded.last_read_message_id,
           last_read_at = greatest(chat_read_positions.last_read_at, excluded.last_read_at),
           updated_at = now()`,
      [chatId, accountId, saved.id, saved.created_at],
    );

    await insertNotificationInTx(client, {
      recipientAccountId: other.id,
      eventKey: `chat_message:${saved.id}`,
      category: "message",
      eventType: "chat_message",
      bookingId: chat.booking_id,
      chatId,
      actorPublicCode: sender.public_code,
    });

    return {
      message: {
        id: saved.id,
        senderPublicCode: sender.public_code,
        isOwn: true,
        body: saved.body,
        createdAt: saved.created_at.toISOString(),
      },
      deduplicated: false,
    };
  });
}

export async function markChatRead(
  pool: Pick<Pool, "connect">,
  accountId: string,
  chatId: string,
  lastReadMessageId?: string | null,
): Promise<{ ok: true }> {
  return inTransaction(pool, async (client) => {
    const chatRes = await client.query<{
      host_account_id: string;
      guest_account_id: string;
    }>(
      `select host_account_id, guest_account_id from reservation_chats where id = $1`,
      [chatId],
    );
    const chat = chatRes.rows[0];
    if (!chat) throw new ChatError("Reservation chat not found.", 404, "chat_not_found");
    if (chat.host_account_id !== accountId && chat.guest_account_id !== accountId) {
      throw new ChatError("You cannot access this reservation chat.", 403, "not_chat_participant");
    }

    let cutoffAt = new Date();
    let verifiedMessageId: string | null = null;

    if (lastReadMessageId) {
      const msgRes = await client.query<{ id: string; created_at: Date }>(
        `select id, created_at from chat_messages where id = $1 and chat_id = $2`,
        [lastReadMessageId, chatId],
      );
      const msg = msgRes.rows[0];
      if (!msg) {
        throw new ChatError("Message not found in this chat.", 400, "invalid_message_id");
      }
      verifiedMessageId = msg.id;
      cutoffAt = msg.created_at;

      const existingPos = await client.query<{
        last_read_message_id: string | null;
        last_read_at: Date;
        existing_msg_created_at: Date | null;
      }>(
        `select rp.last_read_message_id, rp.last_read_at, m.created_at as existing_msg_created_at
         from chat_read_positions rp
         left join chat_messages m on m.id = rp.last_read_message_id
         where rp.chat_id = $1 and rp.account_id = $2`,
        [chatId, accountId],
      );
      const existing = existingPos.rows[0];
      const shouldAdvance =
        !existing ||
        !existing.existing_msg_created_at ||
        msg.created_at > existing.existing_msg_created_at ||
        (msg.created_at.getTime() === existing.existing_msg_created_at.getTime() &&
          msg.id > (existing.last_read_message_id ?? ""));

      if (shouldAdvance) {
        await client.query(
          `insert into chat_read_positions (chat_id, account_id, last_read_message_id, last_read_at, updated_at)
           values ($1, $2, $3, $4, now())
           on conflict (chat_id, account_id) do update
           set last_read_message_id = excluded.last_read_message_id,
               last_read_at = excluded.last_read_at,
               updated_at = now()`,
          [chatId, accountId, verifiedMessageId, cutoffAt],
        );
      }
    }

    await client.query(
      `update notifications
       set read_at = now()
       where recipient_account_id = $1
         and chat_id = $2
         and category = 'message'
         and read_at is null
         and (
           event_type in ('location_shared', 'location_corrected')
           or created_at <= $3
         )`,
      [accountId, chatId, cutoffAt],
    );

    return { ok: true };
  });
}

export async function shareChatLocation(
  pool: Pick<Pool, "connect">,
  accountId: string,
  chatId: string,
  input: {
    label: string;
    latitude: number;
    longitude: number;
    arrivalTime?: string;
    note?: string;
    confirmed: boolean;
  },
): Promise<{ locationCard: ChatLocationCard }> {
  if (!input.confirmed) {
    throw new ChatError(
      "Confirm the exact pin and arrival time before sharing with the guest.",
      400,
      "confirmation_required",
    );
  }
  const label = input.label.trim();
  const note = (input.note ?? "").trim();
  if (!label || label.length > 240) {
    throw new ChatError("Enter a clear street address or meeting spot label.", 400, "invalid_location");
  }
  if (
    !Number.isFinite(input.latitude) ||
    input.latitude < -90 ||
    input.latitude > 90 ||
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    throw new ChatError("Choose a valid map pin.", 400, "invalid_coordinates");
  }
  if (note.length > 500) {
    throw new ChatError("Meeting note must be 500 characters or fewer.", 400, "invalid_note");
  }

  return inTransaction(pool, async (client) => {
    const chatRes = await client.query<{
      id: string;
      booking_id: string;
      host_account_id: string;
      guest_account_id: string;
    }>(
      `select id, booking_id, host_account_id, guest_account_id
       from reservation_chats where id = $1 for update`,
      [chatId],
    );
    const chat = chatRes.rows[0];
    if (!chat) throw new ChatError("Reservation chat not found.", 404, "chat_not_found");
    if (chat.host_account_id !== accountId && chat.guest_account_id !== accountId) {
      throw new ChatError("You cannot access this reservation chat.", 403, "not_chat_participant");
    }
    if (chat.host_account_id !== accountId) {
      throw new ChatError("Only the host can share or correct the booking location.", 403, "host_only_location_share");
    }

    const bookingRes = await client.query<{
      status: string;
      listing_type: "seat" | "meal" | "rahman";
      start_time: string;
      end_time: string;
    }>(
      `select b.status, l.type as listing_type,
              coalesce(s.start_time, m.pickup_start, r.serving_start)::text as start_time,
              coalesce(s.end_time, m.pickup_end, r.serving_end)::text as end_time
       from bookings b
       join listing_registry l on l.id = b.listing_id
       left join seat_offers s on s.listing_id = l.id
       left join meal_offers m on m.listing_id = l.id
       left join rahman_tables r on r.listing_id = l.id
       where b.id = $1
       for update of b`,
      [chat.booking_id],
    );
    const booking = bookingRes.rows[0];
    if (!booking || booking.status !== "confirmed") {
      throw new ChatError(
        "Location can only be shared while the booking is confirmed.",
        409,
        "chat_read_only",
      );
    }
    if (booking.listing_type === "rahman") {
      throw new ChatError(
        "Rahman tables already display a public map pin and do not use private location sharing.",
        409,
        "public_location_already_shown",
      );
    }

    const participantIds = [chat.host_account_id, chat.guest_account_id].sort();
    const accountsRes = await client.query<{
      id: string;
      public_code: string;
      account_status: string;
    }>(
      `select id, public_code, account_status
       from accounts where id = any($1::uuid[]) order by id for update`,
      [participantIds],
    );
    const host = accountsRes.rows.find((row) => row.id === chat.host_account_id);
    const guest = accountsRes.rows.find((row) => row.id === chat.guest_account_id);
    if (!host || !guest) {
      throw new ChatError("Participant account not found.", 404, "account_not_found");
    }
    if (host.account_status !== "active" || guest.account_status !== "active") {
      throw new ChatError(
        "Location sharing is disabled because an account is paused.",
        403,
        "account_stopped",
      );
    }

    const defaultStart = normalizeTimeHHMM(booking.start_time);
    const windowEnd = normalizeTimeHHMM(booking.end_time);
    const arrivalTime = (input.arrivalTime?.trim() || defaultStart);
    if (!isValidClockTime(arrivalTime)) {
      throw new ChatError("Choose a valid arrival time (HH:MM).", 400, "invalid_arrival_time");
    }
    if (booking.listing_type === "meal") {
      if (arrivalTime < defaultStart || arrivalTime > windowEnd) {
        throw new ChatError(
          `Meal pickup arrival time must be within the pickup window (${defaultStart}–${windowEnd}).`,
          400,
          "arrival_outside_pickup_window",
        );
      }
    }

    const versionRes = await client.query<{ next_version: number }>(
      `select coalesce(max(version_number), 0)::int + 1 as next_version
       from chat_location_versions where chat_id = $1`,
      [chatId],
    );
    const versionNumber = versionRes.rows[0]?.next_version ?? 1;

    const inserted = await client.query<{
      id: string;
      version_number: number;
      label: string;
      latitude: number;
      longitude: number;
      arrival_time: string;
      note: string;
      created_at: Date;
    }>(
      `insert into chat_location_versions
         (chat_id, booking_id, shared_by_account_id, version_number, label, latitude, longitude, arrival_time, note)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       returning id, version_number, label, latitude, longitude, arrival_time::text as arrival_time, note, created_at`,
      [
        chatId,
        chat.booking_id,
        accountId,
        versionNumber,
        label,
        input.latitude,
        input.longitude,
        arrivalTime,
        note,
      ],
    );
    const saved = inserted.rows[0];
    if (!saved) throw new Error("Location version insert returned no row.");

    await client.query(
      `update reservation_chats set updated_at = now() where id = $1`,
      [chatId],
    );

    await insertNotificationInTx(client, {
      recipientAccountId: guest.id,
      eventKey: `location_version:${saved.id}`,
      category: "message",
      eventType: versionNumber === 1 ? "location_shared" : "location_corrected",
      bookingId: chat.booking_id,
      chatId,
      actorPublicCode: host.public_code,
    });

    return {
      locationCard: {
        state: "shared",
        versionId: saved.id,
        versionNumber: saved.version_number,
        label: saved.label,
        latitude: saved.latitude,
        longitude: saved.longitude,
        arrivalTime: normalizeTimeHHMM(saved.arrival_time),
        note: saved.note,
        sharedAt: saved.created_at.toISOString(),
        canCopyAndOpenMaps: true,
      },
    };
  });
}

function destinationForNotification(
  eventType: NotificationEventType,
  chatId: string | null,
): "chat" | "bookings" | "inbox" {
  if (
    chatId &&
    (eventType === "chat_message" ||
      eventType === "location_shared" ||
      eventType === "location_corrected" ||
      eventType === "booking_approved" ||
      eventType === "counteroffer_accepted")
  ) {
    return "chat";
  }
  if (
    eventType === "booking_requested" ||
    eventType === "counteroffer_declined" ||
    eventType === "booking_withdrawn"
  ) {
    return "inbox";
  }
  return "bookings";
}

export async function listNotifications(
  pool: Db,
  accountId: string,
): Promise<{
  notifications: NotificationItem[];
  unreadRequestsCount: number;
  unreadMessagesCount: number;
}> {
  const [notifRes, requestCountRes, unreadMsgCountRes, unreadLocationNotifRes] = await Promise.all([
    pool.query<{
      id: string;
      category: NotificationCategory;
      event_type: NotificationEventType;
      booking_id: string | null;
      chat_id: string | null;
      actor_public_code: string | null;
      read_at: Date | null;
      created_at: Date;
    }>(
      `select id, category, event_type, booking_id, chat_id, actor_public_code, read_at, created_at
       from notifications
       where recipient_account_id = $1
       order by created_at desc
       limit 50`,
      [accountId],
    ),
    pool.query<{ count: number }>(
      `select count(*)::int as count
       from notifications
       where recipient_account_id = $1
         and category = 'request'
         and read_at is null`,
      [accountId],
    ),
    pool.query<{ count: number }>(
      `select count(*)::int as count
       from chat_messages m
       join reservation_chats c on c.id = m.chat_id
       left join chat_read_positions rp
         on rp.chat_id = c.id and rp.account_id = $1
       left join chat_messages rm on rm.id = rp.last_read_message_id
       where (c.host_account_id = $1 or c.guest_account_id = $1)
         and m.sender_account_id <> $1
         and (
           rp.id is null
           or (
             rm.id is not null
             and (m.created_at, m.id) > (rm.created_at, rm.id)
           )
           or (
             rm.id is null
             and m.created_at > rp.last_read_at
           )
         )`,
      [accountId],
    ),
    pool.query<{ count: number }>(
      `select count(*)::int as count
       from notifications
       where recipient_account_id = $1
         and category = 'message'
         and event_type in ('location_shared', 'location_corrected')
         and read_at is null`,
      [accountId],
    ),
  ]);

  return {
    notifications: notifRes.rows.map((row) => ({
      id: row.id,
      category: row.category,
      eventType: row.event_type,
      bookingId: row.booking_id,
      chatId: row.chat_id,
      actorPublicCode: row.actor_public_code,
      readAt: row.read_at ? row.read_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      destination: destinationForNotification(row.event_type, row.chat_id),
    })),
    unreadRequestsCount: requestCountRes.rows[0]?.count ?? 0,
    unreadMessagesCount:
      (unreadMsgCountRes.rows[0]?.count ?? 0) +
      (unreadLocationNotifRes.rows[0]?.count ?? 0),
  };
}

export async function markNotificationRead(
  pool: Pick<Pool, "query">,
  accountId: string,
  notificationId: string,
): Promise<{ ok: true }> {
  await pool.query(
    `update notifications
     set read_at = coalesce(read_at, now())
     where id = $1 and recipient_account_id = $2`,
    [notificationId, accountId],
  );
  return { ok: true };
}

export async function markAllRequestNotificationsRead(
  pool: Pick<Pool, "query">,
  accountId: string,
): Promise<{ ok: true }> {
  await pool.query(
    `update notifications
     set read_at = now()
     where recipient_account_id = $1
       and category = 'request'
       and read_at is null`,
    [accountId],
  );
  return { ok: true };
}
