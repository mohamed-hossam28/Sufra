import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "wouter";
import type {
  AccountSnapshot,
  BookingStatus,
  MarketplaceBooking,
  MarketplaceListing,
  MealOfferInput,
  OfferAudience,
  OfferBaseInput,
  SeatOfferInput,
} from "../lib/account";
import { ApiError } from "../lib/api";
import {
  cancelListing,
  editListing,
  getAccount,
  getHostInbox,
  getListings,
  getMyBookings,
  getMyListings,
  publishMealOffer,
  publishSeatOffer,
  requestBooking,
  updateBooking,
} from "../lib/api";

type Language = "en" | "ar";
type MarketplaceMode = "offers" | "publish" | "bookings" | "inbox";

interface MarketplacePageProps {
  language: Language;
  mode: MarketplaceMode;
}

const todayLocal = (daysAhead = 0) => {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

const messages = {
  en: {
    offersTitle: "Seat and meal offers",
    offersDescription: "Browse verified community offers. Private pickup addresses are shared only after confirmation.",
    publishTitle: "Publish an iftar offer",
    publishDescription: "Choose seats or extra meals. Your event date and schedule use the selected time zone.",
    bookingsTitle: "My requests and bookings",
    bookingsDescription: "Track holds, decisions, counteroffers, and cancellations.",
    inboxTitle: "Host inbox",
    inboxDescription: "Review requests using public codes and approved profile details.",
    seat: "Iftar seats",
    meal: "Extra meals",
    area: "Approximate area",
    placeId: "Google Place ID",
    city: "City",
    country: "Country code",
    date: "Event-local date",
    timeZone: "IANA time zone",
    startTime: "Start / pickup opens",
    endTime: "End / pickup closes",
    capacity: "Published capacity",
    audience: "Intended audience",
    everyone: "Everyone",
    families: "Families",
    women: "Women",
    men: "Men",
    genderWoman: "Woman",
    genderMan: "Man",
    genderAnother: "Another identity",
    student: "Student",
    worker: "Working",
    other: "Other",
    household: "Household details",
    description: "Offer description",
    food: "Food details",
    dietary: "Dietary details",
    allergens: "Allergens",
    publish: "Publish offer",
    publishing: "Publishing…",
    published: "Offer published.",
    available: "Available",
    publishedQuantity: "Published",
    hostCode: "Host",
    hostScore: "Host rating",
    request: "Request",
    quantity: "Quantity",
    adults: "Adults",
    children: "Children",
    note: "Optional note for the host",
    sendRequest: "Request capacity",
    sending: "Sending…",
    holdInfo: "Your request holds capacity for up to two hours or until the offer starts, whichever comes first.",
    requestSent: "Request sent. Capacity is held while the host decides.",
    cancelListing: "Cancel and republish",
    cancelListingHelp: "Schedule changes require canceling this offer and publishing a new one.",
    editOffer: "Edit details or capacity",
    save: "Save changes",
    cancel: "Cancel",
    offerCancelled: "Offer canceled. Publish a new offer to change its schedule.",
    capacityError: "Capacity cannot be lower than active holds and confirmed bookings.",
    inboxRequester: "Requester",
    profileDetails: "Profile",
    groupDetails: "Group",
    requested: "Requested",
    pending: "Pending",
    counteroffered: "Counteroffer",
    confirmed: "Confirmed",
    declined: "Declined",
    withdrawn: "Withdrawn",
    expired: "Expired",
    cancelled: "Cancelled",
    accept: "Accept",
    decline: "Decline",
    withdraw: "Withdraw",
    counteroffer: "Offer fewer",
    acceptCounter: "Accept counteroffer",
    declineCounter: "Decline counteroffer",
    cancelBooking: "Cancel booking",
    counterQuantity: "Offer this quantity",
    expires: "Hold expires",
    lateCancel: "Late cancellation recorded",
    noOffers: "No offers are available right now.",
    noBookings: "You do not have any requests or bookings yet.",
    noInbox: "No requests have arrived yet.",
    noListings: "You have not published any offers yet.",
    loading: "Loading…",
    retry: "Try again",
    error: "We could not complete this action. Please try again.",
    ownOffer: "Your offer",
    areaPlaceHelp: "Use the area’s Google Place ID. This listing shows only the approximate neighborhood, not a private address.",
    selectKind: "Offer type",
    audienceLabel: "Audience",
    browseOnlyTitle: "Complete your profile to participate",
    browseOnlyText: "You can browse offers now. Complete your profile before requesting seats or meals.",
    completeProfile: "Complete profile",
    accountPausedTitle: "Your account is paused",
    accountPausedText: "You can browse offers, but cannot send new requests while your account is paused.",
    accountLink: "Review account",
  },
  ar: {
    offersTitle: "عروض المقاعد والوجبات",
    offersDescription: "تصفح عروض المجتمع الموثقة. لا تتم مشاركة عنوان الاستلام الخاص إلا بعد التأكيد.",
    publishTitle: "انشر عرض إفطار",
    publishDescription: "اختر مقاعد أو وجبات إضافية. يستخدم تاريخ الفعالية وموعدها المنطقة الزمنية المحددة.",
    bookingsTitle: "طلباتي وحجوزاتي",
    bookingsDescription: "تابع الحجوزات المؤقتة والقرارات والعروض البديلة والإلغاءات.",
    inboxTitle: "صندوق المضيف",
    inboxDescription: "راجع الطلبات باستخدام الرموز العامة وتفاصيل الملف المعتمدة.",
    seat: "مقاعد إفطار",
    meal: "وجبات إضافية",
    area: "المنطقة التقريبية",
    placeId: "معرّف Google Place",
    city: "المدينة",
    country: "رمز الدولة",
    date: "التاريخ المحلي للفعالية",
    timeZone: "المنطقة الزمنية IANA",
    startTime: "البداية / فتح الاستلام",
    endTime: "النهاية / إغلاق الاستلام",
    capacity: "السعة المنشورة",
    audience: "الفئة المستهدفة",
    everyone: "الجميع",
    families: "العائلات",
    women: "النساء",
    men: "الرجال",
    genderWoman: "امرأة",
    genderMan: "رجل",
    genderAnother: "هوية أخرى",
    student: "طالب / طالبة",
    worker: "أعمل",
    other: "أخرى",
    household: "تفاصيل الأسرة المضيفة",
    description: "وصف العرض",
    food: "تفاصيل الطعام",
    dietary: "التفاصيل الغذائية",
    allergens: "مسببات الحساسية",
    publish: "نشر العرض",
    publishing: "جارٍ النشر…",
    published: "تم نشر العرض.",
    available: "المتاح",
    publishedQuantity: "المنشور",
    hostCode: "المضيف",
    hostScore: "تقييم المضيف",
    request: "طلب",
    quantity: "العدد",
    adults: "البالغون",
    children: "الأطفال",
    note: "ملاحظة اختيارية للمضيف",
    sendRequest: "طلب السعة",
    sending: "جارٍ الإرسال…",
    holdInfo: "يحتفظ طلبك بالسعة لمدة تصل إلى ساعتين أو حتى بداية العرض، أيهما أقرب.",
    requestSent: "تم إرسال الطلب. السعة محجوزة مؤقتاً حتى يراجع المضيف الطلب.",
    cancelListing: "إلغاء وإعادة النشر",
    cancelListingHelp: "يتطلب تغيير الموعد إلغاء هذا العرض ونشر عرض جديد.",
    editOffer: "تعديل التفاصيل أو السعة",
    save: "حفظ التغييرات",
    cancel: "إلغاء",
    offerCancelled: "تم إلغاء العرض. انشر عرضاً جديداً لتغيير الموعد.",
    capacityError: "لا يمكن أن تقل السعة عن الحجوزات المؤقتة والحجوزات المؤكدة.",
    inboxRequester: "صاحب الطلب",
    profileDetails: "الملف",
    groupDetails: "المجموعة",
    requested: "المطلوب",
    pending: "قيد الانتظار",
    counteroffered: "عرض بديل",
    confirmed: "مؤكد",
    declined: "مرفوض",
    withdrawn: "مسحوب",
    expired: "منتهي",
    cancelled: "ملغى",
    accept: "قبول",
    decline: "رفض",
    withdraw: "سحب الطلب",
    counteroffer: "عرض عدد أقل",
    acceptCounter: "قبول العرض البديل",
    declineCounter: "رفض العرض البديل",
    cancelBooking: "إلغاء الحجز",
    counterQuantity: "العدد المقترح",
    expires: "تنتهي المهلة",
    lateCancel: "تم تسجيل الإلغاء المتأخر",
    noOffers: "لا توجد عروض متاحة الآن.",
    noBookings: "ليس لديك طلبات أو حجوزات بعد.",
    noInbox: "لم تصلك طلبات بعد.",
    noListings: "لم تنشر أي عروض بعد.",
    loading: "جارٍ التحميل…",
    retry: "حاول مجدداً",
    error: "تعذر إكمال هذا الإجراء. حاول مرة أخرى.",
    ownOffer: "عرضك",
    areaPlaceHelp: "استخدم معرّف Google Place للمنطقة. سيعرض هذا الإعلان الحي فقط، وليس العنوان الخاص.",
    selectKind: "نوع العرض",
    audienceLabel: "الفئة",
    browseOnlyTitle: "أكمل ملفك للمشاركة",
    browseOnlyText: "يمكنك تصفح العروض الآن. أكمل ملفك قبل طلب المقاعد أو الوجبات.",
    completeProfile: "إكمال الملف",
    accountPausedTitle: "حسابك متوقف مؤقتاً",
    accountPausedText: "يمكنك تصفح العروض، لكن لا يمكنك إرسال طلبات جديدة أثناء إيقاف الحساب.",
    accountLink: "مراجعة الحساب",
  },
} as const;

function errorText(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.code === "capacity_below_commitments") return fallback;
    return error.message;
  }
  return fallback;
}

function statusLabel(status: BookingStatus, t: (typeof messages)[Language]): string {
  return t[status];
}

function profileLabel(
  value: string | null | undefined,
  t: (typeof messages)[Language],
): string {
  if (!value) return "—";
  if (value === "woman") return t.genderWoman;
  if (value === "man") return t.genderMan;
  if (value === "another") return t.genderAnother;
  if (value === "student") return t.student;
  if (value === "worker") return t.worker;
  if (value === "other") return t.other;
  return value;
}

function dateTimeLabel(value: string, timeZone: string, language: Language): string {
  return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(value));
}

export function MarketplacePage({ language, mode }: MarketplacePageProps) {
  const t = messages[language];
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [bookings, setBookings] = useState<MarketplaceBooking[]>([]);
  const [inbox, setInbox] = useState<MarketplaceBooking[]>([]);
  const [accountSnapshot, setAccountSnapshot] = useState<AccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [kind, setKind] = useState<"seat" | "meal">("seat");
  const [selectedListing, setSelectedListing] = useState<string | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [groupAdults, setGroupAdults] = useState(1);
  const [groupChildren, setGroupChildren] = useState(0);
  const [requestNote, setRequestNote] = useState("");
  const [counterQuantities, setCounterQuantities] = useState<Record<string, number>>({});
  const [editIds, setEditIds] = useState<string[]>([]);
  const [eventDate, setEventDate] = useState(todayLocal(1));
  const [timeZone, setTimeZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Cairo");
  const [form, setForm] = useState({
    areaPlaceId: "",
    areaName: "",
    city: "",
    countryCode: "EG",
    startTime: "18:00",
    endTime: "19:30",
    capacity: "3",
    audience: "everyone" as OfferAudience,
    householdDetails: "",
    description: "",
    foodDetails: "",
    dietaryDetails: "",
    allergens: "",
  });
  const [editForms, setEditForms] = useState<Record<string, { capacity: string; description: string; foodDetails: string; dietaryDetails: string; allergens: string }>>({});

  const title = useMemo(() => ({
    offers: t.offersTitle,
    publish: t.publishTitle,
    bookings: t.bookingsTitle,
    inbox: t.inboxTitle,
  })[mode], [mode, t]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (mode === "offers") {
        const [result, account] = await Promise.all([getListings(), getAccount()]);
        setListings(result.listings);
        setAccountSnapshot(account);
      } else if (mode === "publish") {
        const result = await getMyListings();
        setListings(result.listings);
      } else if (mode === "bookings") {
        const result = await getMyBookings();
        setBookings(result.bookings);
      } else {
        const result = await getHostInbox();
        setInbox(result.bookings);
      }
    } catch (caught) {
      setError(errorText(caught, t.error));
    } finally {
      setLoading(false);
    }
  }, [mode, t.error]);

  useEffect(() => {
    void load();
  }, [load]);

  const getBaseInput = (): OfferBaseInput => ({
    areaPlaceId: form.areaPlaceId,
    areaName: form.areaName,
    city: form.city,
    countryCode: form.countryCode.toUpperCase(),
    eventDate,
    timeZone,
    startTime: form.startTime,
    endTime: form.endTime,
  });

  async function submitOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      const base = getBaseInput();
      if (kind === "seat") {
        const input: SeatOfferInput = {
          ...base,
          capacity: Number(form.capacity),
          audience: form.audience,
          householdDetails: form.householdDetails,
          description: form.description,
        };
        await publishSeatOffer(input);
      } else {
        const input: MealOfferInput = {
          ...base,
          capacity: Number(form.capacity),
          foodDetails: form.foodDetails,
          dietaryDetails: form.dietaryDetails,
          allergens: form.allergens,
        };
        await publishMealOffer(input);
      }
      setNotice(t.published);
      setForm((current) => ({ ...current, areaPlaceId: "", areaName: "", description: "", householdDetails: "", foodDetails: "", dietaryDetails: "", allergens: "" }));
      await load();
    } catch (caught) {
      setError(errorText(caught, t.error));
    } finally {
      setWorking(false);
    }
  }

  async function submitBooking(event: FormEvent<HTMLFormElement>, listingId: string) {
    event.preventDefault();
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await requestBooking(listingId, {
        quantity: quantities[listingId] ?? 1,
        groupAdults,
        groupChildren,
        note: requestNote,
      });
      setNotice(t.requestSent);
      setSelectedListing(null);
      setRequestNote("");
      await load();
    } catch (caught) {
      setError(errorText(caught, t.error));
    } finally {
      setWorking(false);
    }
  }

  async function bookingAction(
    bookingId: string,
    action: "accept" | "decline" | "withdraw" | "counteroffer" | "accept-counteroffer" | "decline-counteroffer" | "cancel",
  ) {
    setWorking(true);
    setError("");
    setNotice("");
    try {
      await updateBooking(
        bookingId,
        action,
        action === "counteroffer" ? counterQuantities[bookingId] ?? 1 : undefined,
      );
      await load();
    } catch (caught) {
      setError(errorText(caught, t.error));
    } finally {
      setWorking(false);
    }
  }

  async function saveOfferEdit(listing: MarketplaceListing) {
    const edit = editForms[listing.id];
    if (!edit) return;
    setWorking(true);
    setError("");
    try {
      await editListing(listing.id, {
        capacity: Number(edit.capacity),
        ...(listing.type === "seat"
          ? { description: edit.description }
          : { foodDetails: edit.foodDetails, dietaryDetails: edit.dietaryDetails, allergens: edit.allergens }),
      });
      setEditIds((current) => current.filter((id) => id !== listing.id));
      await load();
    } catch (caught) {
      setError(errorText(caught, t.capacityError));
    } finally {
      setWorking(false);
    }
  }

  async function cancelOffer(listingId: string) {
    if (!window.confirm(t.cancelListingHelp)) return;
    setWorking(true);
    setError("");
    try {
      await cancelListing(listingId);
      setNotice(t.offerCancelled);
      await load();
    } catch (caught) {
      setError(errorText(caught, t.error));
    } finally {
      setWorking(false);
    }
  }

  const formatListingLocation = (listing: MarketplaceListing) =>
    `${listing.area_name}, ${listing.city}, ${listing.country_code}`;

  return (
    <main className="page-frame marketplace-page">
      <div className="page-top marketplace-page-top">
        <div>
          <span className="eyebrow">SUFRA · {language === "ar" ? "إفطار يجمعنا" : "IFTAR TOGETHER"}</span>
          <h1>{title}</h1>
          <p>{mode === "offers" ? t.offersDescription : mode === "publish" ? t.publishDescription : mode === "bookings" ? t.bookingsDescription : t.inboxDescription}</p>
        </div>
      </div>

      {error && <div className="form-error marketplace-notice" role="alert">{error}</div>}
      {notice && <div className="notice-recovery marketplace-notice" role="status">{notice}</div>}
      {loading ? <p role="status">{t.loading}</p> : null}

      {!loading && mode === "offers" && accountSnapshot?.state === "profile_incomplete" && (
        <div className="marketplace-access-banner" data-testid="marketplace-profile-banner">
          <div><strong>{t.browseOnlyTitle}</strong><p>{t.browseOnlyText}</p></div>
          <Link className="button-primary" href={`/profile?returnTo=${encodeURIComponent("/offers")}`}>{t.completeProfile}</Link>
        </div>
      )}
      {!loading && mode === "offers" && accountSnapshot?.state === "stopped" && (
        <div className="marketplace-access-banner is-paused" data-testid="marketplace-paused-banner">
          <div><strong>{t.accountPausedTitle}</strong><p>{t.accountPausedText}</p></div>
          <Link className="button-secondary" href="/account">{t.accountLink}</Link>
        </div>
      )}

      {!loading && mode === "publish" && (
        <div className="marketplace-grid">
          <section className="surface-card marketplace-form-card">
            <form className="marketplace-form" onSubmit={submitOffer}>
              <div className="choice-grid marketplace-kind-toggle">
                {(["seat", "meal"] as const).map((value) => (
                  <label className={`choice-card${kind === value ? " is-selected" : ""}`} key={value}>
                    <input type="radio" name="offerKind" value={value} checked={kind === value} onChange={() => setKind(value)} />
                    <span>{value === "seat" ? t.seat : t.meal}</span>
                  </label>
                ))}
              </div>

              <div className="marketplace-field-grid">
                <label className="field-stack">
                  <span>{t.area}</span>
                  <input className="text-input" required maxLength={120} value={form.areaName} onChange={(event) => setForm({ ...form, areaName: event.target.value })} />
                </label>
                <label className="field-stack">
                  <span>{t.placeId}</span>
                  <input className="text-input" required maxLength={200} value={form.areaPlaceId} onChange={(event) => setForm({ ...form, areaPlaceId: event.target.value })} />
                </label>
                <label className="field-stack">
                  <span>{t.city}</span>
                  <input className="text-input" required maxLength={120} value={form.city} onChange={(event) => setForm({ ...form, city: event.target.value })} />
                </label>
                <label className="field-stack">
                  <span>{t.country}</span>
                  <input className="text-input" required minLength={2} maxLength={2} pattern="[A-Za-z]{2}" value={form.countryCode} onChange={(event) => setForm({ ...form, countryCode: event.target.value.toUpperCase() })} />
                </label>
                <label className="field-stack">
                  <span>{t.date}</span>
                  <input className="text-input" type="date" min={todayLocal()} required value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
                </label>
                <label className="field-stack">
                  <span>{t.timeZone}</span>
                  <input className="text-input" required maxLength={100} value={timeZone} onChange={(event) => setTimeZone(event.target.value)} />
                </label>
                <label className="field-stack">
                  <span>{t.startTime}</span>
                  <input className="text-input" type="time" required value={form.startTime} onChange={(event) => setForm({ ...form, startTime: event.target.value })} />
                </label>
                <label className="field-stack">
                  <span>{t.endTime}</span>
                  <input className="text-input" type="time" required value={form.endTime} onChange={(event) => setForm({ ...form, endTime: event.target.value })} />
                </label>
                <label className="field-stack">
                  <span>{t.capacity}</span>
                  <input className="text-input" type="number" min={1} max={kind === "seat" ? 30 : 100} required value={form.capacity} onChange={(event) => setForm({ ...form, capacity: event.target.value })} />
                </label>
              </div>

              <p className="field-help marketplace-help">{t.areaPlaceHelp}</p>
              {kind === "seat" ? (
                <>
                  <label className="field-stack">
                    <span>{t.audienceLabel}</span>
                    <select className="text-input" value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value as OfferAudience })}>
                      {(["everyone", "families", "women", "men"] as const).map((audience) => (
                        <option key={audience} value={audience}>{t[audience]}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field-stack">
                    <span>{t.household}</span>
                    <textarea className="text-input marketplace-textarea" required maxLength={1000} value={form.householdDetails} onChange={(event) => setForm({ ...form, householdDetails: event.target.value })} />
                  </label>
                  <label className="field-stack">
                    <span>{t.description}</span>
                    <textarea className="text-input marketplace-textarea" required maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} />
                  </label>
                </>
              ) : (
                <>
                  <label className="field-stack">
                    <span>{t.food}</span>
                    <textarea className="text-input marketplace-textarea" required maxLength={2000} value={form.foodDetails} onChange={(event) => setForm({ ...form, foodDetails: event.target.value })} />
                  </label>
                  <label className="field-stack">
                    <span>{t.dietary}</span>
                    <textarea className="text-input marketplace-textarea" maxLength={1000} value={form.dietaryDetails} onChange={(event) => setForm({ ...form, dietaryDetails: event.target.value })} />
                  </label>
                  <label className="field-stack">
                    <span>{t.allergens}</span>
                    <textarea className="text-input marketplace-textarea" maxLength={1000} value={form.allergens} onChange={(event) => setForm({ ...form, allergens: event.target.value })} />
                  </label>
                </>
              )}
              <button className="form-submit" type="submit" disabled={working}>
                {working ? t.publishing : t.publish}
              </button>
            </form>
          </section>

          <section className="marketplace-list-column">
            <h2>{t.editOffer}</h2>
            {listings.length === 0 ? <p className="field-help">{t.noListings}</p> : listings.map((listing) => {
              const edit = editForms[listing.id] ?? {
                capacity: String(listing.published_capacity),
                description: listing.description ?? "",
                foodDetails: listing.food_details ?? "",
                dietaryDetails: listing.dietary_details ?? "",
                allergens: listing.allergens ?? "",
              };
              const isEditing = editIds.includes(listing.id);
              return (
                <article className="surface-card marketplace-listing" key={listing.id}>
                  <div className="marketplace-listing-heading">
                    <div>
                      <span className="eyebrow">{listing.type === "seat" ? t.seat : t.meal} · {listing.status}</span>
                      <h3>{formatListingLocation(listing)}</h3>
                      <p>{dateTimeLabel(listing.start_at, listing.time_zone, language)}</p>
                    </div>
                  </div>
                  <p><strong>{t.available}: {listing.available_quantity}</strong> · {t.publishedQuantity}: {listing.published_capacity}</p>
                  {isEditing && listing.status === "published" ? (
                    <div className="marketplace-edit-form">
                      <label className="field-stack">
                        <span>{t.capacity}</span>
                        <input className="text-input" type="number" min={1} max={listing.type === "seat" ? 30 : 100} value={edit.capacity} onChange={(event) => setEditForms({ ...editForms, [listing.id]: { ...edit, capacity: event.target.value } })} />
                      </label>
                      {listing.type === "seat" ? (
                        <label className="field-stack">
                          <span>{t.description}</span>
                          <textarea className="text-input marketplace-textarea" value={edit.description} onChange={(event) => setEditForms({ ...editForms, [listing.id]: { ...edit, description: event.target.value } })} />
                        </label>
                      ) : (
                        <>
                          <label className="field-stack"><span>{t.food}</span><textarea className="text-input marketplace-textarea" value={edit.foodDetails} onChange={(event) => setEditForms({ ...editForms, [listing.id]: { ...edit, foodDetails: event.target.value } })} /></label>
                          <label className="field-stack"><span>{t.dietary}</span><textarea className="text-input marketplace-textarea" value={edit.dietaryDetails} onChange={(event) => setEditForms({ ...editForms, [listing.id]: { ...edit, dietaryDetails: event.target.value } })} /></label>
                          <label className="field-stack"><span>{t.allergens}</span><textarea className="text-input marketplace-textarea" value={edit.allergens} onChange={(event) => setEditForms({ ...editForms, [listing.id]: { ...edit, allergens: event.target.value } })} /></label>
                        </>
                      )}
                      <div className="marketplace-inline-actions">
                        <button className="button-primary" type="button" disabled={working} onClick={() => void saveOfferEdit(listing)}>{t.save}</button>
                        <button className="button-secondary" type="button" onClick={() => setEditIds((current) => current.filter((id) => id !== listing.id))}>{t.cancel}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="marketplace-inline-actions">
                      {listing.status === "published" && (
                        <>
                          <button className="button-secondary" type="button" onClick={() => {
                            setEditForms({ ...editForms, [listing.id]: edit });
                            setEditIds((current) => [...current, listing.id]);
                          }}>{t.editOffer}</button>
                          <button className="button-secondary marketplace-danger" type="button" disabled={working} onClick={() => void cancelOffer(listing.id)}>{t.cancelListing}</button>
                        </>
                      )}
                      <p className="field-help">{t.cancelListingHelp}</p>
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      )}

      {!loading && mode === "offers" && (
        listings.length === 0 ? <div className="surface-card marketplace-empty">{t.noOffers}</div> : (
          <div className="marketplace-offer-grid">
            {listings.map((listing) => {
              const selected = selectedListing === listing.id;
              const maxQuantity = Math.max(1, listing.available_quantity);
              return (
                <article className="surface-card marketplace-offer-card" key={listing.id}>
                  <div className="marketplace-card-topline">
                    <span className="eyebrow">{listing.type === "seat" ? t.seat : t.meal}</span>
                    <span className="marketplace-public-code">{t.hostCode} {listing.host_public_code}</span>
                  </div>
                  <h2>{formatListingLocation(listing)}</h2>
                  <p>{dateTimeLabel(listing.start_at, listing.time_zone, language)}</p>
                  {listing.type === "seat" ? (
                    <>
                      <p>{listing.audience && t[listing.audience]} · {profileLabel(listing.host_gender, t)}</p>
                      <p>{listing.household_details}</p>
                      <p>{listing.description}</p>
                    </>
                  ) : (
                    <>
                      <p>{listing.food_details}</p>
                      {listing.dietary_details && <p>{t.dietary}: {listing.dietary_details}</p>}
                      {listing.allergens && <p>{t.allergens}: {listing.allergens}</p>}
                    </>
                  )}
                  {listing.host_score !== null && listing.host_review_count > 0 && (
                    <p>{t.hostScore}: {Number(listing.host_score).toFixed(1)} ({listing.host_review_count})</p>
                  )}
                  <div className="marketplace-capacity">
                    <strong>{t.available}: {listing.available_quantity}</strong>
                    <span>{t.publishedQuantity}: {listing.published_capacity}</span>
                  </div>
                  {selected ? (
                    <form className="marketplace-request-form" onSubmit={(event) => void submitBooking(event, listing.id)}>
                      <p className="field-help">{t.holdInfo}</p>
                      <label className="field-stack"><span>{t.quantity}</span>
                        <input className="text-input" type="number" min={1} max={maxQuantity} required value={quantities[listing.id] ?? 1} onChange={(event) => setQuantities({ ...quantities, [listing.id]: Number(event.target.value) })} />
                      </label>
                      <div className="marketplace-field-grid compact">
                        <label className="field-stack"><span>{t.adults}</span><input className="text-input" type="number" min={1} max={20} value={groupAdults} onChange={(event) => setGroupAdults(Number(event.target.value))} /></label>
                        <label className="field-stack"><span>{t.children}</span><input className="text-input" type="number" min={0} max={20} value={groupChildren} onChange={(event) => setGroupChildren(Number(event.target.value))} /></label>
                      </div>
                      <label className="field-stack"><span>{t.note}</span><textarea className="text-input marketplace-textarea" maxLength={1000} value={requestNote} onChange={(event) => setRequestNote(event.target.value)} /></label>
                      <div className="marketplace-inline-actions">
                        <button className="form-submit" type="submit" disabled={working || listing.available_quantity < 1}>{working ? t.sending : t.sendRequest}</button>
                        <button className="button-secondary" type="button" onClick={() => setSelectedListing(null)}>{t.cancel}</button>
                      </div>
                    </form>
                  ) : (
                    <button className="form-submit" type="button" disabled={listing.available_quantity < 1} onClick={() => setSelectedListing(listing.id)}>
                      {listing.available_quantity > 0 ? `${t.request} · ${listing.type === "seat" ? t.seat : t.meal}` : t.available + ": 0"}
                    </button>
                  )}
                </article>
              );
            })}
          </div>
        )
      )}

      {!loading && mode === "bookings" && (
        bookings.length === 0 ? <div className="surface-card marketplace-empty">{t.noBookings}</div> : (
          <div className="marketplace-stack">
            {bookings.map((booking) => {
              const effectiveStatus: BookingStatus = ["pending", "counteroffered"].includes(booking.status) &&
                (new Date(booking.expires_at) <= new Date() || new Date(booking.cutoff_at) <= new Date())
                ? "expired"
                : booking.status;
              return (
                <article className="surface-card marketplace-booking" key={booking.id}>
                  <div className="marketplace-card-topline">
                    <span className={`marketplace-status status-${effectiveStatus}`}>{statusLabel(effectiveStatus, t)}</span>
                    <strong>{booking.type === "seat" ? t.seat : t.meal} · {booking.area_name}</strong>
                  </div>
                  <p>{t.quantity}: {booking.held_quantity || booking.requested_quantity} · {t.adults}: {booking.group_adults} · {t.children}: {booking.group_children}</p>
                  {booking.request_note && <p>{booking.request_note}</p>}
                  {effectiveStatus === "pending" && <p>{t.expires}: {dateTimeLabel(booking.expires_at, booking.time_zone ?? "UTC", language)}</p>}
                  {effectiveStatus === "counteroffered" && <p>{t.counterQuantity}: {booking.counteroffer_quantity}</p>}
                  {booking.late_cancelled && <p>{t.lateCancel}</p>}
                  <div className="marketplace-inline-actions">
                    {effectiveStatus === "pending" && <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "withdraw")}>{t.withdraw}</button>}
                    {effectiveStatus === "counteroffered" && <>
                      <button className="button-primary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "accept-counteroffer")}>{t.acceptCounter}</button>
                      <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "decline-counteroffer")}>{t.declineCounter}</button>
                    </>}
                    {effectiveStatus === "confirmed" && <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "cancel")}>{t.cancelBooking}</button>}
                  </div>
                </article>
              );
            })}
          </div>
        )
      )}

      {!loading && mode === "inbox" && (
        inbox.length === 0 ? <div className="surface-card marketplace-empty">{t.noInbox}</div> : (
          <div className="marketplace-stack">
            {inbox.map((booking) => {
              const effectiveStatus: BookingStatus = ["pending", "counteroffered"].includes(booking.status) &&
                (new Date(booking.expires_at) <= new Date() || new Date(booking.cutoff_at) <= new Date())
                ? "expired"
                : booking.status;
              const counterQuantity = counterQuantities[booking.id] ?? Math.max(1, booking.held_quantity - 1);
              return (
                <article className="surface-card marketplace-booking" key={booking.id}>
                  <div className="marketplace-card-topline">
                    <span className={`marketplace-status status-${effectiveStatus}`}>{statusLabel(effectiveStatus, t)}</span>
                    <strong>{booking.type === "seat" ? t.seat : t.meal} · {booking.area_name}</strong>
                  </div>
                  <p><strong>{t.inboxRequester} {booking.requester_public_code}</strong></p>
                  <p>{t.profileDetails}: {profileLabel(booking.requester_gender, t)} · {profileLabel(booking.requester_profile_status, t)}</p>
                  <p>{t.groupDetails}: {t.adults} {booking.group_adults} · {t.children} {booking.group_children}</p>
                  <p>{t.requested}: {booking.requested_quantity} · {t.quantity}: {booking.held_quantity}</p>
                  {booking.request_note && <p>{booking.request_note}</p>}
                  {effectiveStatus === "pending" && <p>{t.expires}: {dateTimeLabel(booking.expires_at, booking.time_zone ?? "UTC", language)}</p>}
                  {effectiveStatus === "pending" && (
                    <div className="marketplace-inline-actions">
                      <button className="button-primary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "accept")}>{t.accept}</button>
                      <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "decline")}>{t.decline}</button>
                      {booking.held_quantity > 1 && <>
                        <label className="marketplace-counter-label">{t.counterQuantity}
                          <input className="text-input" type="number" min={1} max={booking.held_quantity - 1} value={counterQuantity} onChange={(event) => setCounterQuantities({ ...counterQuantities, [booking.id]: Number(event.target.value) })} />
                        </label>
                        <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "counteroffer")}>{t.counteroffer}</button>
                      </>}
                    </div>
                  )}
                  {effectiveStatus === "counteroffered" && <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "decline")}>{t.decline}</button>}
                  {effectiveStatus === "confirmed" && <button className="button-secondary" type="button" disabled={working} onClick={() => void bookingAction(booking.id, "cancel")}>{t.cancelBooking}</button>}
                </article>
              );
            })}
          </div>
        )
      )}

      {!loading && error && <button className="button-secondary marketplace-retry" type="button" onClick={() => void load()}>{t.retry}</button>}
    </main>
  );
}
