export const genders = ["woman", "man"] as const;
export type Gender = (typeof genders)[number] | "another";

export const profileStatuses = ["student", "worker", "other"] as const;
export type ProfileStatus = (typeof profileStatuses)[number];

export type AccountRole = "participant" | "reviewer" | "admin";

export interface AccountProfile {
  publicCode: string;
  role: AccountRole;
  accountStatus: "active" | "stopped";
  profileComplete: boolean;
  gender: Gender | null;
  profileStatus: ProfileStatus | null;
}

export type AccountSnapshot =
  | { state: "unverified" }
  | { state: "profile_incomplete" | "ready" | "stopped"; account: AccountProfile };

export type ParticipationReason =
  | "email_unverified"
  | "account_stopped"
  | "profile_incomplete"
  | null;

export interface ParticipationEligibility {
  allowed: boolean;
  reason: ParticipationReason;
}

export interface ProfileInput {
  adultConfirmed: true;
  gender: Gender;
  profileStatus: ProfileStatus;
}

export type OfferKind = "seat" | "meal" | "rahman";
export type RahmanServiceStatus = "upcoming" | "serving" | "full" | "ended" | "cancelled";
export type OfferAudience = "everyone" | "families" | "women" | "men";
export type BookingStatus =
  | "pending"
  | "counteroffered"
  | "confirmed"
  | "declined"
  | "withdrawn"
  | "expired"
  | "cancelled";

export interface MarketplaceListing {
  id: string;
  type: OfferKind;
  status: string;
  area_place_id: string;
  area_name: string;
  city: string;
  country_code: string;
  event_date: string;
  time_zone: string;
  start_at: string;
  end_at: string;
  published_capacity: number;
  available_quantity: number;
  host_public_code: string;
  host_score: number | null;
  host_review_count: number;
  audience: OfferAudience | null;
  host_gender: Gender | null;
  household_details: string | null;
  description: string | null;
  food_details: string | null;
  dietary_details: string | null;
  allergens: string | null;
  table_name: string | null;
  table_description: string | null;
  public_place_name: string | null;
  latitude: number | null;
  longitude: number | null;
  expected_walk_in_count: number | null;
  service_status: RahmanServiceStatus | null;
  volunteer_role_count?: number;
  open_volunteer_slots?: number;
}

export type VolunteerRoleDisplayStatus = "open" | "full" | "closed" | "cutoff_passed";

export interface VolunteerRole {
  id: string;
  listing_id: string;
  title: string;
  duties: string;
  shift_start: string;
  shift_end: string;
  shift_start_at: string;
  shift_end_at: string;
  slot_capacity: number;
  confirmed_count: number;
  held_count: number;
  available_slots: number;
  status: "open" | "closed";
  display_status: VolunteerRoleDisplayStatus;
  event_date: string;
  time_zone: string;
  listing_status: string;
}

export interface VolunteerRoleInput {
  title: string;
  duties: string;
  shiftStart: string;
  shiftEnd: string;
  slotCapacity: number;
}

export interface MarketplaceBooking {
  id: string;
  status: BookingStatus;
  requested_quantity: number;
  held_quantity: number;
  counteroffer_quantity: number | null;
  group_adults: number;
  group_children: number;
  request_note: string;
  requested_at: string;
  expires_at: string;
  cutoff_at: string;
  start_at: string;
  rating_eligible_at: string;
  late_cancelled: boolean;
  listing_id: string;
  volunteer_role_id?: string | null;
  volunteer_role_title?: string | null;
  volunteer_role_duties?: string | null;
  volunteer_shift_start?: string | null;
  volunteer_shift_end?: string | null;
  table_name?: string | null;
  public_place_name?: string | null;
  type?: OfferKind;
  listing_status?: string;
  area_name?: string;
  city?: string;
  country_code?: string;
  event_date?: string;
  time_zone?: string;
  requester_public_code?: string;
  requester_gender?: Gender | null;
  requester_profile_status?: ProfileStatus | null;
  requester_score?: number | null;
  requester_review_count?: number;
  host_public_code?: string;
  host_score?: number | null;
  host_review_count?: number;
  my_rating_score?: number | null;
  chat_id?: string | null;
}

export interface OfferBaseInput {
  areaPlaceId: string;
  areaName: string;
  city: string;
  countryCode: string;
  eventDate: string;
  timeZone: string;
}

export interface SeatOfferInput extends OfferBaseInput {
  capacity: number;
  audience: OfferAudience;
  householdDetails: string;
  description: string;
}

export interface MealOfferInput extends OfferBaseInput {
  capacity: number;
  pickupTime: string;
  foodDetails: string;
  dietaryDetails: string;
  allergens: string;
}

export interface RahmanTableInput extends OfferBaseInput {
  tableName: string;
  description: string;
  placeName: string;
  latitude: number;
  longitude: number;
  expectedWalkInCount: number;
  volunteerRoles?: VolunteerRoleInput[];
}

export interface ResolvedExactLocation {
  streetAddress: string;
  areaName: string;
  city: string;
  region: string;
  country: string;
  countryCode: string;
  areaPlaceId: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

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

export interface NotificationsSnapshot {
  notifications: NotificationItem[];
  unreadRequestsCount: number;
  unreadMessagesCount: number;
}
