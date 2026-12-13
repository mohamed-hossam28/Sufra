import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@clerk/react";
import type {
  AccountSnapshot,
  BookingStatus,
  MarketplaceBooking,
  MarketplaceListing,
  VolunteerRole,
} from "../lib/account";
import {
  ApiError,
  createVolunteerRole,
  getAccount,
  getMyBookings,
  getVolunteerRoles,
  requestBooking,
  updateBooking,
  updateVolunteerRole,
} from "../lib/api";

export type Language = "en" | "ar";

export interface VolunteerRoleExample {
  id: string;
  title: { en: string; ar: string };
  duties: { en: string; ar: string };
  shiftStart: string;
  shiftEnd: string;
  slotCapacity: number;
}

export const VOLUNTEER_ROLE_EXAMPLES: VolunteerRoleExample[] = [
  {
    id: "distribution",
    title: { en: "Food distribution", ar: "توزيع الوجبات" },
    duties: {
      en: "Serve meal boxes and dates to walk-in guests during iftar.",
      ar: "توزيع علب الوجبات والتمر على الصائمين وقت الإفطار.",
    },
    shiftStart: "17:30",
    shiftEnd: "19:30",
    slotCapacity: 4,
  },
  {
    id: "setup",
    title: { en: "Table setup & seating", ar: "تجهيز الطاولات والترتيب" },
    duties: {
      en: "Arrange tables, chairs, and water before sunset and guide guests to open seats.",
      ar: "تجهيز الطاولات والكراسي والماء قبل المغرب وإرشاد الزوار للأماكن المتاحة.",
    },
    shiftStart: "16:30",
    shiftEnd: "18:30",
    slotCapacity: 3,
  },
  {
    id: "welcome",
    title: { en: "Dates & water welcome", ar: "استقبال بالتمر والماء" },
    duties: {
      en: "Greet arriving guests at the entrance with dates and water before Maghrib.",
      ar: "استقبال الضيوف عند المدخل بالتمر والماء قبل أذان المغرب.",
    },
    shiftStart: "17:15",
    shiftEnd: "18:30",
    slotCapacity: 2,
  },
  {
    id: "cleanup",
    title: { en: "Cleanup & packing", ar: "التنظيف وتعبئة الفائض" },
    duties: {
      en: "Clear tables, pack leftover meals safely, and tidy the area after iftar.",
      ar: "تنظيف الطاولات وتعبئة الوجبات المتبقية وترتيب المكان بعد الإفطار.",
    },
    shiftStart: "19:00",
    shiftEnd: "21:00",
    slotCapacity: 3,
  },
];

const copy = {
  en: {
    heading: "Volunteer roles",
    subtitle: "Help organize this public Rahman table by applying for a specific role and shift.",
    empty: "No volunteer roles have been published for this table yet.",
    slotsOpen: (avail: number, total: number) => `${avail} of ${total} slots open`,
    confirmedSummary: (confirmed: number) => `${confirmed} confirmed`,
    statusOpen: "Open",
    statusFull: "Full",
    statusClosed: "Closed",
    statusCutoff: "Shift started",
    applyBtn: "Apply for this role",
    selectedBtn: "Selected",
    signInToApply: "Sign in to apply",
    completeProfileToApply: "Complete profile to apply",
    pausedAccount: "Your account is paused and cannot submit volunteer applications.",
    applyTitle: "Confirm volunteer application",
    confirmCheckbox: (roleTitle: string, shift: string) =>
      `I confirm I am applying for "${roleTitle}" (${shift}) for 1 volunteer slot.`,
    noteLabel: "Optional note for the organizer",
    notePlaceholder: "Share experience, arrival time, or anything helpful…",
    holdNotice:
      "Your application holds 1 slot for up to 2 hours or until the shift starts, whichever comes first. Once the organizer confirms, a private chat opens so you can coordinate.",
    submitApp: "Submit application",
    submittingApp: "Submitting…",
    cancelSelection: "Cancel",
    appSent: "Volunteer application sent. Your slot is held while the organizer reviews it.",
    myAppHeading: "Your volunteer application on this table",
    holdExpires: "Hold expires",
    openChat: "Open private chat",
    withdraw: "Withdraw application",
    cancelBooking: "Cancel confirmed shift",
    switchNoticePending:
      "You already have a pending application on this table. Withdraw it first to apply for another role.",
    switchNoticeConfirmed:
      "You already have a confirmed volunteer shift on this table. Cancel it first to apply for another role.",
    targetUnavailable: (state: string) =>
      `The role you selected is currently ${state.toLowerCase()} and can no longer accept applications.`,
    ownerAddHeading: "Add a volunteer role",
    ownerExamplesLabel: "Quick role examples",
    roleTitleLabel: "Role title",
    roleTitlePlaceholder: "Example: Food distribution",
    roleDutiesLabel: "Duties",
    roleDutiesPlaceholder: "Describe what volunteers in this role will help with…",
    roleSlotsLabel: "Volunteers needed",
    shiftStartLabel: "Shift start",
    shiftEndLabel: "Shift end",
    addRoleBtn: "Publish volunteer role",
    addingRoleBtn: "Publishing…",
    closeRoleBtn: "Close role",
    reopenRoleBtn: "Reopen role",
    actionError: "We could not complete this action. Please try again.",
    bookingStatus: {
      pending: "Pending",
      counteroffered: "Counteroffer",
      confirmed: "Confirmed",
      declined: "Declined",
      withdrawn: "Withdrawn",
      expired: "Expired",
      cancelled: "Cancelled",
    } as Record<BookingStatus, string>,
  },
  ar: {
    heading: "أدوار التطوع",
    subtitle: "شارك في تنظيم هذه المائدة العامة بالتقديم على دور وموعد محدد.",
    empty: "لم يتم نشر أدوار تطوع لهذه المائدة بعد.",
    slotsOpen: (avail: number, total: number) => `${avail} من ${total} مقاعد تطوع متاحة`,
    confirmedSummary: (confirmed: number) => `${confirmed} مؤكد`,
    statusOpen: "متاح",
    statusFull: "مكتمل",
    statusClosed: "مغلق",
    statusCutoff: "بدأ الموعد",
    applyBtn: "التقديم لهذا الدور",
    selectedBtn: "محدد",
    signInToApply: "سجل الدخول للتقديم",
    completeProfileToApply: "أكمل ملفك للتقديم",
    pausedAccount: "حسابك موقوف مؤقتاً ولا يمكنك إرسال طلبات تطوع.",
    applyTitle: "تأكيد طلب التطوع",
    confirmCheckbox: (roleTitle: string, shift: string) =>
      `أؤكد رغبتي في التطوع لدور "${roleTitle}" (${shift}) لمقعد تطوع واحد.`,
    noteLabel: "ملاحظة اختيارية للمنظم",
    notePlaceholder: "شارك خبرتك أو موعد وصولك أو أي تفاصيل مفيدة…",
    holdNotice:
      "يحجز طلبك مقعداً واحداً لمدة تصل إلى ساعتين أو حتى بداية المناوبة أيهما أقرب. عند موافقة المنظم تُفتح محادثة خاصة للتنسيق.",
    submitApp: "إرسال طلب التطوع",
    submittingApp: "جارٍ الإرسال…",
    cancelSelection: "إلغاء",
    appSent: "تم إرسال طلب التطوع وحجز المقعد مؤقتاً حتى يراجعه المنظم.",
    myAppHeading: "طلب التطوع الخاص بك على هذه المائدة",
    holdExpires: "تنتهي المهلة",
    openChat: "فتح المحادثة الخاصة",
    withdraw: "سحب الطلب",
    cancelBooking: "إلغاء المناوبة المؤكدة",
    switchNoticePending:
      "لديك طلب تطوع قيد الانتظار على هذه المائدة. اسحبه أولاً للتقديم على دور آخر.",
    switchNoticeConfirmed:
      "لديك مناوبة تطوع مؤكدة على هذه المائدة. ألغها أولاً للتقديم على دور آخر.",
    targetUnavailable: (state: string) =>
      `الدور الذي اخترته أصبح حالياً (${state}) ولا يقبل طلبات جديدة.`,
    ownerAddHeading: "إضافة دور تطوع",
    ownerExamplesLabel: "أمثلة سريعة للأدوار",
    roleTitleLabel: "اسم الدور",
    roleTitlePlaceholder: "مثال: توزيع الوجبات",
    roleDutiesLabel: "المهام",
    roleDutiesPlaceholder: "اشرح ما سيساعد فيه المتطوعون في هذا الدور…",
    roleSlotsLabel: "عدد المتطوعين المطلوب",
    shiftStartLabel: "بداية المناوبة",
    shiftEndLabel: "نهاية المناوبة",
    addRoleBtn: "نشر دور التطوع",
    addingRoleBtn: "جارٍ النشر…",
    closeRoleBtn: "إغلاق الدور",
    reopenRoleBtn: "إعادة فتح الدور",
    actionError: "تعذر إكمال هذا الإجراء. حاول مرة أخرى.",
    bookingStatus: {
      pending: "قيد الانتظار",
      counteroffered: "عرض بديل",
      confirmed: "مؤكد",
      declined: "مرفوض",
      withdrawn: "مسحوب",
      expired: "منتهي",
      cancelled: "ملغى",
    } as Record<BookingStatus, string>,
  },
} as const;

function formatShiftRange(
  startIso: string,
  endIso: string,
  timeZone: string,
  language: Language,
): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    const fmt = new Intl.DateTimeFormat(locale, {
      hour: "numeric",
      minute: "2-digit",
      timeZone,
    });
    return `${fmt.format(new Date(startIso))}–${fmt.format(new Date(endIso))}`;
  } catch {
    return `${startIso.slice(11, 16)}–${endIso.slice(11, 16)}`;
  }
}

function formatDeadline(iso: string, timeZone: string | undefined, language: Language): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    return new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: timeZone || undefined,
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function statusPillClass(status: BookingStatus): string {
  if (status === "confirmed") return "juice-status-confirmed";
  if (status === "pending") return "juice-status-pending";
  if (status === "counteroffered") return "juice-status-counter";
  return "juice-status-closed";
}

export function RahmanVolunteerRoles({
  listing,
  isOwner,
  language,
}: {
  listing: MarketplaceListing;
  isOwner: boolean;
  language: Language;
}) {
  const { isSignedIn } = useAuth();
  const [, navigate] = useLocation();
  const t = copy[language];

  const [roles, setRoles] = useState<VolunteerRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [myBooking, setMyBooking] = useState<MarketplaceBooking | null>(null);

  const initialRoleFromUrl = useMemo(() => {
    if (typeof window === "undefined") return null;
    return new URLSearchParams(window.location.search).get("role");
  }, [listing.id]);

  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(initialRoleFromUrl);
  const [confirmedShift, setConfirmedShift] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyBooking, setBusyBooking] = useState(false);
  const [busyRoleId, setBusyRoleId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  // Organizer new-role form state
  const [roleTitle, setRoleTitle] = useState("");
  const [roleDuties, setRoleDuties] = useState("");
  const [roleCapacity, setRoleCapacity] = useState(3);
  const [shiftStart, setShiftStart] = useState("17:30");
  const [shiftEnd, setShiftEnd] = useState("19:30");
  const [addingRole, setAddingRole] = useState(false);
  const [ownerError, setOwnerError] = useState("");

  async function refresh() {
    setLoading(true);
    try {
      const rolesRes = await getVolunteerRoles(listing.id);
      setRoles(rolesRes.roles);
      if (isSignedIn) {
        const [accRes, bookingsRes] = await Promise.all([
          getAccount().catch(() => null),
          getMyBookings().catch(() => ({ bookings: [] })),
        ]);
        setAccount(accRes);
        const matching = bookingsRes.bookings.filter((b) => b.listing_id === listing.id);
        const active =
          matching.find((b) => ["pending", "counteroffered", "confirmed"].includes(b.status)) ??
          matching[0] ??
          null;
        setMyBooking(active);
      } else {
        setAccount(null);
        setMyBooking(null);
      }
    } catch {
      // Keep previous state on transient error
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, [listing.id, isSignedIn]);

  const selectedRole = roles.find((r) => r.id === selectedRoleId) ?? null;
  const hasLiveBooking =
    myBooking !== null && ["pending", "counteroffered", "confirmed"].includes(myBooking.status);
  const canOwnerManage =
    isOwner && listing.status === "published" && !["ended", "cancelled"].includes(listing.service_status || "");

  function roleStatusLabel(role: VolunteerRole): string {
    if (role.display_status === "full") return t.statusFull;
    if (role.display_status === "closed") return t.statusClosed;
    if (role.display_status === "cutoff_passed") return t.statusCutoff;
    return t.statusOpen;
  }

  function handleSelectRole(role: VolunteerRole) {
    setError("");
    setFeedback("");
    setConfirmedShift(false);
    const returnPath = `/offers/${encodeURIComponent(listing.id)}?role=${encodeURIComponent(role.id)}`;
    if (!isSignedIn) {
      navigate(`/sign-in?returnTo=${encodeURIComponent(returnPath)}`);
      return;
    }
    if (account && account.state === "profile_incomplete") {
      navigate(`/profile?returnTo=${encodeURIComponent(returnPath)}`);
      return;
    }
    if (account && account.state === "stopped") {
      setError(t.pausedAccount);
      return;
    }
    setSelectedRoleId(role.id);
  }

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedRole) return;
    setSubmitting(true);
    setError("");
    setFeedback("");
    try {
      await requestBooking(listing.id, {
        quantity: 1,
        groupAdults: 1,
        groupChildren: 0,
        note: note.trim(),
        volunteerRoleId: selectedRole.id,
        confirmVolunteerRole: confirmedShift,
      });
      setNote("");
      setConfirmedShift(false);
      setSelectedRoleId(null);
      setFeedback(t.appSent);
      await refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionError);
      await refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBookingAction(action: "withdraw" | "cancel") {
    if (!myBooking) return;
    setBusyBooking(true);
    setError("");
    setFeedback("");
    try {
      await updateBooking(myBooking.id, action);
      await refresh();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setBusyBooking(false);
    }
  }

  async function handleToggleRoleStatus(role: VolunteerRole) {
    setBusyRoleId(role.id);
    setOwnerError("");
    try {
      await updateVolunteerRole(listing.id, role.id, {
        status: role.status === "open" ? "closed" : "open",
      });
      await refresh();
    } catch (caught) {
      setOwnerError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setBusyRoleId(null);
    }
  }

  async function submitNewRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAddingRole(true);
    setOwnerError("");
    try {
      await createVolunteerRole(listing.id, {
        title: roleTitle.trim(),
        duties: roleDuties.trim(),
        shiftStart,
        shiftEnd,
        slotCapacity: roleCapacity,
      });
      setRoleTitle("");
      setRoleDuties("");
      setRoleCapacity(3);
      await refresh();
    } catch (caught) {
      setOwnerError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setAddingRole(false);
    }
  }

  const canCancelConfirmed =
    myBooking?.status === "confirmed" &&
    Boolean(myBooking.rating_eligible_at) &&
    new Date() < new Date(myBooking.rating_eligible_at);

  return (
    <section className="rahman-volunteer-section" aria-labelledby="volunteer-roles-heading">
      <div className="rahman-volunteer-header">
        <div>
          <h2 id="volunteer-roles-heading">{t.heading}</h2>
          <p>{t.subtitle}</p>
        </div>
      </div>

      {feedback && (
        <div className="juice-location-status" role="status">
          {feedback}
        </div>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}

      {myBooking && (
        <div className="surface-card rahman-my-application" data-testid="my-volunteer-application">
          <div className="juice-req-top">
            <div>
              <strong>{t.myAppHeading}</strong>
              <p className="rahman-my-app-role">
                {myBooking.volunteer_role_title || t.heading}
                {myBooking.volunteer_shift_start && myBooking.volunteer_shift_end
                  ? ` · ${myBooking.volunteer_shift_start.slice(0, 5)}–${myBooking.volunteer_shift_end.slice(0, 5)}`
                  : ""}
              </p>
            </div>
            <span className={`juice-status-pill ${statusPillClass(myBooking.status)}`}>
              {t.bookingStatus[myBooking.status]}
            </span>
          </div>
          {["pending", "counteroffered"].includes(myBooking.status) && (
            <p className="juice-req-meta">
              {t.holdExpires}: {formatDeadline(myBooking.expires_at, myBooking.time_zone, language)}
            </p>
          )}
          {myBooking.request_note && <p className="juice-req-note">{myBooking.request_note}</p>}
          <div className="juice-req-actions">
            {myBooking.chat_id && (
              <button
                type="button"
                className="juice-btn-sm juice-btn-sm-forest"
                onClick={() => navigate(`/messages?chat=${encodeURIComponent(myBooking.chat_id as string)}`)}
              >
                {t.openChat}
              </button>
            )}
            {["pending", "counteroffered"].includes(myBooking.status) && (
              <button
                type="button"
                className="juice-btn-sm juice-btn-sm-outline"
                disabled={busyBooking}
                onClick={() => void handleBookingAction("withdraw")}
              >
                {t.withdraw}
              </button>
            )}
            {canCancelConfirmed && (
              <button
                type="button"
                className="juice-btn-sm juice-btn-sm-danger"
                disabled={busyBooking}
                onClick={() => void handleBookingAction("cancel")}
              >
                {t.cancelBooking}
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <div className="surface-card" aria-busy="true">
          <div className="skeleton skeleton-line" />
        </div>
      ) : roles.length === 0 ? (
        <div className="rahman-roles-empty">{t.empty}</div>
      ) : (
        <div className="rahman-roles-grid">
          {roles.map((role) => {
            const shiftText = formatShiftRange(
              role.shift_start_at,
              role.shift_end_at,
              role.time_zone,
              language,
            );
            const isSelected = selectedRoleId === role.id;
            const isOpen = role.display_status === "open";
            return (
              <article
                key={role.id}
                className={`rahman-role-card${isSelected ? " is-selected" : ""}`}
                data-testid={`volunteer-role-${role.id}`}
              >
                <div className="juice-req-top">
                  <h3>{role.title}</h3>
                  <span
                    className={`juice-status-pill ${
                      isOpen ? "juice-status-confirmed" : "juice-status-closed"
                    }`}
                  >
                    {roleStatusLabel(role)}
                  </span>
                </div>
                <p className="rahman-role-shift">{shiftText}</p>
                <p className="rahman-role-duties">{role.duties}</p>
                <div className="rahman-role-slots">
                  <span>{t.slotsOpen(role.available_slots, role.slot_capacity)}</span>
                  {role.confirmed_count > 0 && (
                    <span className="juice-capacity-pub">{t.confirmedSummary(role.confirmed_count)}</span>
                  )}
                </div>

                {!isOwner && isOpen && (
                  <button
                    type="button"
                    className="juice-btn-primary"
                    onClick={() => handleSelectRole(role)}
                  >
                    {!isSignedIn
                      ? t.signInToApply
                      : account?.state === "profile_incomplete"
                        ? t.completeProfileToApply
                        : isSelected
                          ? t.selectedBtn
                          : t.applyBtn}
                  </button>
                )}

                {canOwnerManage && (
                  <div className="juice-req-actions">
                    <button
                      type="button"
                      className="juice-btn-sm juice-btn-sm-outline"
                      disabled={busyRoleId === role.id}
                      onClick={() => void handleToggleRoleStatus(role)}
                    >
                      {role.status === "open" ? t.closeRoleBtn : t.reopenRoleBtn}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {selectedRole && !isOwner && isSignedIn && account?.state === "ready" && (
        <div className="surface-card rahman-role-application" data-testid="volunteer-apply-panel">
          <h3>{t.applyTitle}</h3>
          {selectedRole.display_status !== "open" ? (
            <div className="form-error" role="status">
              {t.targetUnavailable(roleStatusLabel(selectedRole))}
            </div>
          ) : hasLiveBooking && myBooking ? (
            <div className="rahman-switch-guard" role="status">
              <p>
                {myBooking.status === "confirmed"
                  ? t.switchNoticeConfirmed
                  : t.switchNoticePending}
              </p>
              <div className="juice-req-actions">
                {["pending", "counteroffered"].includes(myBooking.status) && (
                  <button
                    type="button"
                    className="juice-btn-sm juice-btn-sm-outline"
                    disabled={busyBooking}
                    onClick={() => void handleBookingAction("withdraw")}
                  >
                    {t.withdraw}
                  </button>
                )}
                {canCancelConfirmed && (
                  <button
                    type="button"
                    className="juice-btn-sm juice-btn-sm-danger"
                    disabled={busyBooking}
                    onClick={() => void handleBookingAction("cancel")}
                  >
                    {t.cancelBooking}
                  </button>
                )}
                <button
                  type="button"
                  className="juice-btn-sm juice-btn-sm-outline"
                  onClick={() => setSelectedRoleId(null)}
                >
                  {t.cancelSelection}
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(event) => void submitApplication(event)}>
              <p className="rahman-role-shift">
                <strong>{selectedRole.title}</strong> ·{" "}
                {formatShiftRange(
                  selectedRole.shift_start_at,
                  selectedRole.shift_end_at,
                  selectedRole.time_zone,
                  language,
                )}
              </p>
              <p className="juice-req-meta">{selectedRole.duties}</p>
              <label className="rahman-confirm-check">
                <input
                  type="checkbox"
                  checked={confirmedShift}
                  required
                  onChange={(event) => setConfirmedShift(event.target.checked)}
                />
                <span>
                  {t.confirmCheckbox(
                    selectedRole.title,
                    formatShiftRange(
                      selectedRole.shift_start_at,
                      selectedRole.shift_end_at,
                      selectedRole.time_zone,
                      language,
                    ),
                  )}
                </span>
              </label>
              <div className="juice-form-field">
                <label htmlFor="vol-apply-note">{t.noteLabel}</label>
                <textarea
                  id="vol-apply-note"
                  rows={3}
                  maxLength={1000}
                  placeholder={t.notePlaceholder}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </div>
              <p className="juice-field-hint">{t.holdNotice}</p>
              <div className="juice-req-actions">
                <button
                  type="submit"
                  className="juice-btn-primary juice-btn-inline"
                  disabled={submitting || !confirmedShift}
                >
                  {submitting ? t.submittingApp : t.submitApp}
                </button>
                <button
                  type="button"
                  className="juice-btn-secondary"
                  onClick={() => setSelectedRoleId(null)}
                >
                  {t.cancelSelection}
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {canOwnerManage && (
        <form
          className="surface-card rahman-role-form"
          onSubmit={(event) => void submitNewRole(event)}
          data-testid="owner-add-volunteer-role"
        >
          <h3>{t.ownerAddHeading}</h3>
          {ownerError && (
            <div className="form-error" role="alert">
              {ownerError}
            </div>
          )}
          <div className="rahman-role-examples">
            <span className="rahman-role-examples-label">{t.ownerExamplesLabel}:</span>
            <div className="rahman-role-example-chips">
              {VOLUNTEER_ROLE_EXAMPLES.map((example) => (
                <button
                  key={example.id}
                  type="button"
                  className="juice-example-button"
                  onClick={() => {
                    setRoleTitle(example.title[language]);
                    setRoleDuties(example.duties[language]);
                    setRoleCapacity(example.slotCapacity);
                    setShiftStart(example.shiftStart);
                    setShiftEnd(example.shiftEnd);
                  }}
                >
                  {example.title[language]}
                </button>
              ))}
            </div>
          </div>
          <div className="juice-inline-fields">
            <div className="juice-form-field">
              <label htmlFor="owner-role-title">{t.roleTitleLabel}</label>
              <input
                id="owner-role-title"
                type="text"
                required
                maxLength={100}
                placeholder={t.roleTitlePlaceholder}
                value={roleTitle}
                onChange={(event) => setRoleTitle(event.target.value)}
              />
            </div>
            <div className="juice-form-field">
              <label htmlFor="owner-role-slots">{t.roleSlotsLabel}</label>
              <input
                id="owner-role-slots"
                type="number"
                required
                min={1}
                max={100}
                value={roleCapacity}
                onChange={(event) =>
                  setRoleCapacity(Math.min(100, Math.max(1, Number(event.target.value) || 1)))
                }
              />
            </div>
          </div>
          <div className="juice-inline-fields">
            <div className="juice-form-field">
              <label htmlFor="owner-role-start">{t.shiftStartLabel}</label>
              <input
                id="owner-role-start"
                type="time"
                required
                value={shiftStart}
                onChange={(event) => setShiftStart(event.target.value)}
              />
            </div>
            <div className="juice-form-field">
              <label htmlFor="owner-role-end">{t.shiftEndLabel}</label>
              <input
                id="owner-role-end"
                type="time"
                required
                value={shiftEnd}
                onChange={(event) => setShiftEnd(event.target.value)}
              />
            </div>
          </div>
          <div className="juice-form-field">
            <label htmlFor="owner-role-duties">{t.roleDutiesLabel}</label>
            <textarea
              id="owner-role-duties"
              rows={3}
              required
              maxLength={1000}
              placeholder={t.roleDutiesPlaceholder}
              value={roleDuties}
              onChange={(event) => setRoleDuties(event.target.value)}
            />
          </div>
          <button type="submit" className="juice-btn-primary juice-btn-inline" disabled={addingRole}>
            {addingRole ? t.addingRoleBtn : t.addRoleBtn}
          </button>
        </form>
      )}
    </section>
  );
}
