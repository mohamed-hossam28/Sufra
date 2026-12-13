import type {
  AccountSnapshot,
  BookingStatus,
  ChatLocationCard,
  ChatMessageDto,
  MarketplaceBooking,
  MarketplaceListing,
  MealOfferInput,
  NotificationsSnapshot,
  RahmanTableInput,
  ReservationChatDetail,
  ReservationChatSummary,
  ResolvedExactLocation,
  SeatOfferInput,
  ParticipationEligibility,
  ProfileInput,
  VolunteerRole,
  VolunteerRoleInput,
} from "./account";
import type {
  DashboardAreaOption,
  PublishedTotals,
  PublishedTotalsFilters,
} from "./dashboard";

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...init?.headers,
    },
  });

  const body = (await response.json().catch(() => ({}))) as {
    error?: string;
    code?: string;
  };

  if (!response.ok) {
    throw new ApiError(
      body.error || "The request could not be completed.",
      response.status,
      body.code,
    );
  }

  return body as T;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  database?: "connected" | "unavailable";
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse> {
  const response = await fetch("/api/health", {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });

  if (!response.ok) {
    throw new ApiError("Health check failed.", response.status, "health_unavailable");
  }

  const body = (await response.json()) as Partial<HealthResponse>;
  if (body.status !== "ok") {
    throw new ApiError("Health check returned an invalid response.", response.status, "health_invalid");
  }

  return {
    status: "ok",
    service: body.service ?? "sufra",
    database: body.database,
  };
}

export function getAccount(): Promise<AccountSnapshot> {
  return request<AccountSnapshot>("/api/account/me");
}

export function saveAccountProfile(input: ProfileInput): Promise<AccountSnapshot> {
  return request<AccountSnapshot>("/api/account/profile", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export function getParticipationEligibility(): Promise<ParticipationEligibility> {
  return request<ParticipationEligibility>("/api/account/participation-check");
}

export function requestAccessReview(): Promise<{ received: true; message: string }> {
  return request<{ received: true; message: string }>("/api/account/access-review", {
    method: "POST",
  });
}

export function getListings(): Promise<{ listings: MarketplaceListing[] }> {
  return request("/api/listings");
}

export function getDashboardAreaOptions(input: {
  countryCode: string;
  eventDate?: string;
}): Promise<{ areas: DashboardAreaOption[] }> {
  const query = new URLSearchParams({ countryCode: input.countryCode });
  if (input.eventDate) query.set("eventDate", input.eventDate);
  return request(`/api/listings/dashboard-areas?${query.toString()}`);
}

export function getPublishedTotals(
  input: PublishedTotalsFilters,
): Promise<{
  eventDate: string | null;
  countryCode: string | null;
  areaPlaceIds: string[];
  totals: PublishedTotals;
}> {
  const query = new URLSearchParams();
  if (input.eventDate) query.set("eventDate", input.eventDate);
  if (input.countryCode) query.set("countryCode", input.countryCode);
  for (const areaPlaceId of input.areaPlaceIds ?? []) {
    query.append("areaPlaceId", areaPlaceId);
  }
  const queryString = query.toString();
  const suffix = queryString ? `?${queryString}` : "";
  return request(`/api/listings/dashboard-totals${suffix}`);
}

export function getPublicRahmanTable(listingId: string): Promise<{ listing: MarketplaceListing }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}`);
}

export function getVolunteerRoles(listingId: string): Promise<{ roles: VolunteerRole[] }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}/volunteer-roles`);
}

export function createVolunteerRole(
  listingId: string,
  input: VolunteerRoleInput,
): Promise<{ id: string }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}/volunteer-roles`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateVolunteerRole(
  listingId: string,
  roleId: string,
  input: { status?: "open" | "closed"; slotCapacity?: number },
): Promise<{ updated: true }> {
  return request(
    `/api/listings/${encodeURIComponent(listingId)}/volunteer-roles/${encodeURIComponent(roleId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input),
    },
  );
}

export function getMyListings(): Promise<{ listings: MarketplaceListing[] }> {
  return request("/api/listings/mine");
}

export interface ResolvedApproximateLocation {
  areaName: string;
  city: string;
  countryCode: string;
  areaPlaceId: string;
}

export function resolveApproximateLocation(input: {
  latitude: number;
  longitude: number;
  language: "en" | "ar";
}): Promise<ResolvedApproximateLocation> {
  return request<ResolvedApproximateLocation>("/api/listings/resolve-location", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function resolveExactLocation(input: {
  latitude: number;
  longitude: number;
  language: "en" | "ar";
}): Promise<ResolvedExactLocation> {
  return request<ResolvedExactLocation>("/api/listings/resolve-exact-location", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function geocodeExactAddress(input: {
  streetAddress: string;
  city: string;
  region: string;
  country: string;
  language: "en" | "ar";
}): Promise<ResolvedExactLocation> {
  return request<ResolvedExactLocation>("/api/listings/geocode-exact-address", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function publishSeatOffer(input: SeatOfferInput): Promise<{ id: string }> {
  return request("/api/listings/seats", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function publishMealOffer(input: MealOfferInput): Promise<{ id: string }> {
  return request("/api/listings/meals", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function publishRahmanTable(input: RahmanTableInput): Promise<{ id: string }> {
  return request("/api/listings/rahman", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function updateRahmanServiceStatus(
  listingId: string,
  serviceStatus: "serving" | "full",
): Promise<{ updated: true }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}/service-status`, {
    method: "PATCH",
    body: JSON.stringify({ serviceStatus }),
  });
}

export function editListing(
  listingId: string,
  input: Record<string, string | number>,
): Promise<{ updated: true }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export function cancelListing(listingId: string): Promise<{ cancelled: true }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}/cancel`, {
    method: "POST",
  });
}

export function requestBooking(
  listingId: string,
  input: {
    quantity: number;
    groupAdults: number;
    groupChildren: number;
    note: string;
    volunteerRoleId?: string;
    confirmVolunteerRole?: boolean;
  },
): Promise<{ id: string; status: BookingStatus; expiresAt: string; heldQuantity: number }> {
  return request(`/api/listings/${encodeURIComponent(listingId)}/bookings`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getMyBookings(): Promise<{ bookings: MarketplaceBooking[] }> {
  return request("/api/bookings/mine");
}

export function getHostInbox(): Promise<{ bookings: MarketplaceBooking[] }> {
  return request("/api/bookings/host-inbox");
}

export function updateBooking(
  bookingId: string,
  action: "accept" | "decline" | "withdraw" | "counteroffer" | "accept-counteroffer" | "decline-counteroffer" | "cancel",
  quantity?: number,
): Promise<{ id: string; status: BookingStatus; heldQuantity: number }> {
  return request(`/api/bookings/${encodeURIComponent(bookingId)}/${action}`, {
    method: "POST",
    ...(quantity === undefined ? {} : { body: JSON.stringify({ quantity }) }),
  });
}

export function getReservationChats(): Promise<{ chats: ReservationChatSummary[] }> {
  return request<{ chats: ReservationChatSummary[] }>("/api/chats");
}

export function getReservationChatDetail(chatId: string): Promise<ReservationChatDetail> {
  return request<ReservationChatDetail>(`/api/chats/${encodeURIComponent(chatId)}`);
}

export function sendReservationChatMessage(
  chatId: string,
  input: { clientSendId: string; body: string },
): Promise<{ message: ChatMessageDto; deduplicated: boolean }> {
  return request<{ message: ChatMessageDto; deduplicated: boolean }>(
    `/api/chats/${encodeURIComponent(chatId)}/messages`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function markReservationChatRead(
  chatId: string,
  lastReadMessageId?: string | null,
): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/api/chats/${encodeURIComponent(chatId)}/read`, {
    method: "POST",
    body: JSON.stringify(lastReadMessageId ? { lastReadMessageId } : {}),
  });
}

export function shareReservationChatLocation(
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
  return request<{ locationCard: ChatLocationCard }>(
    `/api/chats/${encodeURIComponent(chatId)}/location`,
    {
      method: "POST",
      body: JSON.stringify(input),
    },
  );
}

export function getNotifications(): Promise<NotificationsSnapshot> {
  return request<NotificationsSnapshot>("/api/notifications");
}

export function markNotificationRead(notificationId: string): Promise<{ ok: true }> {
  return request<{ ok: true }>(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export function markAllRequestNotificationsRead(): Promise<{ ok: true }> {
  return request<{ ok: true }>("/api/notifications/read-all-requests", {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export interface ReviewerReportItem {
  id: string;
  targetType: "listing" | "chat" | "location_card";
  status: "open" | "dismissed" | "actioned";
  reason: string;
  note: string;
  evidenceSnapshot: Record<string, unknown>;
  listingId: string | null;
  listingStatus: string | null;
  listingHiddenReason: string | null;
  chatId: string | null;
  locationVersionId: string | null;
  reporterPublicCode: string;
  reportedAccountId: string;
  reportedPublicCode: string;
  reportedAccountStatus: "active" | "stopped";
  resolvedByPublicCode: string | null;
  resolvedAt: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actorType: "system" | "reviewer" | "admin";
  actorPublicCode: string | null;
  action: string;
  targetType: string;
  targetId: string;
  reportId: string | null;
  reason: string;
  priorState: Record<string, unknown>;
  resultingState: Record<string, unknown>;
  evidence: Record<string, unknown>;
  createdAt: string;
}

export interface AdminAccountItem {
  id: string;
  publicCode: string;
  role: "participant" | "reviewer" | "admin";
  accountStatus: "active" | "stopped";
  score: number | null;
  reviewCount: number;
  hasPendingAccessReview: boolean;
  createdAt: string;
}

export function submitRating(
  bookingId: string,
  score: number,
): Promise<{
  rating: { id: string; bookingId: string; score: number; createdAt: string };
  deduplicated: boolean;
  autoStopped: boolean;
}> {
  return request(`/api/ratings/${encodeURIComponent(bookingId)}`, {
    method: "POST",
    body: JSON.stringify({ score }),
  });
}

export function submitReport(input: {
  targetType: "listing" | "chat" | "location_card";
  listingId?: string;
  chatId?: string;
  locationVersionId?: string;
  reason: string;
  note?: string;
}): Promise<{ id: string; targetType: string; status: string; createdAt: string }> {
  return request("/api/reports", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getReviewerReports(
  status?: "open" | "dismissed" | "actioned",
): Promise<{ reports: ReviewerReportItem[] }> {
  const query = status ? `?status=${encodeURIComponent(status)}` : "";
  return request<{ reports: ReviewerReportItem[] }>(`/api/review/reports${query}`);
}

export function dismissReport(
  reportId: string,
  reason: string,
): Promise<{ reportId: string; status: "dismissed"; auditLogId: string }> {
  return request(`/api/review/reports/${encodeURIComponent(reportId)}/dismiss`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export function hideListingAsReviewer(
  listingId: string,
  reason: string,
  reportId?: string,
): Promise<{ listingId: string; status: "hidden"; hiddenReason: "reviewer_hide"; auditLogId: string }> {
  return request(`/api/review/listings/${encodeURIComponent(listingId)}/hide`, {
    method: "POST",
    body: JSON.stringify({ reason, ...(reportId ? { reportId } : {}) }),
  });
}

export function stopAccountAsReviewer(
  accountId: string,
  reason: string,
  reportId?: string,
): Promise<{ accountId: string; alreadyStopped: boolean; auditLogId: string | null }> {
  return request(`/api/review/accounts/${encodeURIComponent(accountId)}/stop`, {
    method: "POST",
    body: JSON.stringify({ reason, ...(reportId ? { reportId } : {}) }),
  });
}

export function reactivateAccountAsReviewer(
  accountId: string,
  reason: string,
  reportId?: string,
): Promise<{ accountId: string; accountStatus: "active"; restoredListingIds: string[]; auditLogId: string }> {
  return request(`/api/review/accounts/${encodeURIComponent(accountId)}/reactivate`, {
    method: "POST",
    body: JSON.stringify({ reason, ...(reportId ? { reportId } : {}) }),
  });
}

export function getAuditLogs(): Promise<{ logs: AuditLogItem[] }> {
  return request<{ logs: AuditLogItem[] }>("/api/review/audit-logs");
}

export function getAdminAccounts(): Promise<{ accounts: AdminAccountItem[] }> {
  return request<{ accounts: AdminAccountItem[] }>("/api/review/admin/accounts");
}

export function setReviewerRole(
  accountId: string,
  grant: boolean,
  reason: string,
): Promise<{ accountId: string; role: "participant" | "reviewer" | "admin"; auditLogId: string | null }> {
  return request(`/api/review/admin/accounts/${encodeURIComponent(accountId)}/reviewer`, {
    method: "POST",
    body: JSON.stringify({ grant, reason }),
  });
}
