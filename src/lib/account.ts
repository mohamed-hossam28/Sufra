export const genders = ["woman", "man"] as const;
export type Gender = (typeof genders)[number] | "another";

export const profileStatuses = ["student", "worker", "other"] as const;
export type ProfileStatus = (typeof profileStatuses)[number];

export interface AccountProfile {
  publicCode: string;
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

export type OfferKind = "seat" | "meal";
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
}

export interface OfferBaseInput {
  areaPlaceId: string;
  areaName: string;
  city: string;
  countryCode: string;
  eventDate: string;
  timeZone: string;
  startTime: string;
  endTime: string;
}

export interface SeatOfferInput extends OfferBaseInput {
  capacity: number;
  audience: OfferAudience;
  householdDetails: string;
  description: string;
}

export interface MealOfferInput extends OfferBaseInput {
  capacity: number;
  foodDetails: string;
  dietaryDetails: string;
  allergens: string;
}
