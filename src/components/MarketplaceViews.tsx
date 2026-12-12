import { useMemo, useState } from "react";
import type { FormEvent } from "react";
import type {
  BookingStatus,
  MarketplaceBooking,
  MarketplaceListing,
  MealOfferInput,
  OfferKind,
  OfferAudience,
  SeatOfferInput,
} from "../lib/account";
import {
  ApiError,
  cancelListing,
  editListing,
  publishMealOffer,
  publishSeatOffer,
  requestBooking,
  resolveApproximateLocation,
  updateBooking,
} from "../lib/api";

export type Language = "en" | "ar";

const SEAT_IMAGE = "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/0.jpg";
const MEAL_IMAGE = "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/1.jpg";

const copy = {
  en: {
    seat: "Iftar seats",
    meal: "Extra meals",
    approxArea: "Approx. area",
    pickup: "Pickup",
    host: "Host",
    hostRating: "Host rating",
    everyone: "Everyone is welcome",
    families: "Families with children",
    women: "Women and girls",
    men: "Men and boys",
    everyoneAudienceHint: "Guests of any gender or household type can join.",
    familiesAudienceHint: "Parents or guardians attending with children.",
    womenAudienceHint: "Seats are intended for women and girls.",
    menAudienceHint: "Seats are intended for men and boys.",
    genderWoman: "Woman",
    genderMan: "Man",
    genderAnother: "Another identity",
    student: "Student",
    worker: "Working",
    other: "Other",
    seatsLeft: (avail: number, pub: number) => `${avail} of ${pub} seats left`,
    portionsLeft: (avail: number, pub: number) => `${avail} of ${pub} portions left`,
    publishedCount: (pub: number) => `${pub} published`,
    requestSeats: "Request seats",
    requestMeals: "Request meals",
    manageOwnOffer: "Manage your offer",
    full: "Full",
    selectQty: "Select quantity",
    adults: "Adults",
    children: "Children",
    noteLabel: "Optional note for the host",
    notePlaceholder: "Share arrival notes or dietary preferences…",
    holdNotice: "Your request holds capacity for up to 2 hours or until the offer starts, whichever comes first.",
    sendRequest: "Send request",
    sending: "Sending…",
    requestSent: "Request sent — capacity held while the host decides.",
    household: "Household details",
    householdExample: "Example: A family of four with two parents, a 16-year-old son, and a 17-year-old daughter.",
    householdExampleContent: "A family of four with two parents, a 16-year-old son, and a 17-year-old daughter.",
    description: "Offer description",
    descriptionExample: "Example: Join us for a homemade iftar with dates, a shared family meal, and friendly conversation.",
    descriptionExampleContent: "Join us for a homemade iftar with dates, a shared family meal, and friendly conversation.",
    useExample: "Use example",
    foodDetails: "Food details",
    dietaryDetails: "Dietary details",
    allergens: "Allergens",
    close: "Close",
    bookingsTitle: "My bookings & requests",
    bookingsSubtitle: "Track your active holds, counteroffers, confirmed seats or meals, and cancellations.",
    noBookingsTitle: "No requests or bookings yet",
    noBookingsDesc: "Browse nearby iftar seats and extra meals to send your first request.",
    browseOffers: "Browse offers",
    inboxTitle: "Host inbox",
    inboxSubtitle: "Review incoming requests by public Sufra code and approved profile details.",
    noInboxTitle: "No guest requests yet",
    noInboxDesc: "When guests request seats or portions from your published offers, they will appear here.",
    publishOfferCta: "Publish an offer",
    requestedLabel: "Requested",
    heldLabel: "Held",
    counterofferedLabel: "Counteroffered",
    groupLabel: "Group",
    profileLabel: "Profile",
    expiresLabel: "Hold expires",
    lateCancelBadge: "Late cancellation recorded",
    accept: "Accept",
    decline: "Decline",
    withdraw: "Withdraw",
    offerFewer: "Offer fewer",
    counterQty: "Offer qty",
    acceptCounter: "Accept counteroffer",
    declineCounter: "Decline counteroffer",
    cancelBooking: "Cancel booking",
    status: {
      pending: "Pending",
      counteroffered: "Counteroffer",
      confirmed: "Confirmed",
      declined: "Declined",
      withdrawn: "Withdrawn",
      expired: "Expired",
      cancelled: "Cancelled",
    } as Record<BookingStatus, string>,
    publishTitle: "Publish an offer",
    publishSubtitle: "Share iftar seats at your table or extra meal portions for neighborhood pickup.",
    locationSectionTitle: "Neighborhood & approximate location",
    locationPrivacyHint: "Share your approximate neighborhood to auto-fill, or enter it manually. Exact addresses are never shared.",
    locationModeShare: "Share approximate location",
    locationModeManual: "Enter manually",
    shareApproxLocationBtn: "Share approximate location",
    locatingBtn: "Finding neighborhood…",
    locationFilled: (area: string, cityName: string) =>
      `Approximate location filled: ${area}, ${cityName}. You can still edit any field below.`,
    locationUnsupported: "Location sharing is not supported in this browser. Please enter your neighborhood manually.",
    locationPermissionDenied: "Location permission was denied. You can enter your neighborhood manually below.",
    locationUnavailable: "Could not detect your approximate location. Please enter your neighborhood manually below.",
    locationTimeout: "Location lookup timed out. Please try again or enter your neighborhood manually.",
    areaName: "Approximate neighborhood / area",
    areaPlaceholder: "Example: Moqattam, Maadi, Nasr City",
    city: "City",
    cityPlaceholder: "Example: Cairo",
    countryCode: "Country code",
    eventDate: "Event-local date",
    timeZone: "IANA time zone",
    pickupTime: "Pickup time",
    pickupTimeHint: "Choose the time guests should meet you to collect the meal.",
    seatSunsetHint: "Seat requests close at local sunset, calculated from the approximate neighborhood.",
    sunsetAttribution: "Sunset estimate uses OpenStreetMap data.",
    sunsetUnavailable: "We could not calculate sunset for this neighborhood. Check the area and city, or try sharing your approximate location.",
    scheduleDetails: "When",
    capacity: "Published capacity",
    audience: "Who is invited?",
    audienceHint: "Choose who is welcome at your iftar table.",
    publishBtn: "Publish offer",
    publishingBtn: "Publishing…",
    publishedToast: "Offer published and live for verified members.",
    guestPreview: "Guest preview",
    myOffersTitle: "My published offers",
    noMyOffers: "You have not published any offers yet.",
    editDetails: "Edit details or capacity",
    saveChanges: "Save changes",
    saving: "Saving…",
    cancel: "Cancel",
    cancelAndRepublish: "Cancel & republish",
    scheduleChangeHint: "Changing the date or time requires canceling this offer and publishing a new one.",
    offerUpdatedToast: "Offer updated.",
    offerCancelledToast: "Offer canceled. Publish a new offer for a different schedule.",
    actionError: "We could not complete this action. Please try again.",
    publishedStatus: "Published",
    cancelledStatus: "Cancelled",
    availableShort: "Available",
    publishedShort: "Published",
  },
  ar: {
    seat: "مقاعد إفطار",
    meal: "وجبات إضافية",
    approxArea: "منطقة تقريبية",
    pickup: "استلام",
    host: "المضيف",
    hostRating: "تقييم المضيف",
    everyone: "الجميع مرحب بهم",
    families: "العائلات مع أطفال",
    women: "النساء والفتيات",
    men: "الرجال والفتيان",
    everyoneAudienceHint: "الجميع مرحب بهم بغض النظر عن النوع أو تكوين الأسرة.",
    familiesAudienceHint: "الوالدان أو الأوصياء برفقة الأطفال.",
    womenAudienceHint: "المقاعد مخصصة للنساء والفتيات.",
    menAudienceHint: "المقاعد مخصصة للرجال والفتيان.",
    genderWoman: "امرأة",
    genderMan: "رجل",
    genderAnother: "هوية أخرى",
    student: "طالب / طالبة",
    worker: "أعمل",
    other: "أخرى",
    seatsLeft: (avail: number, pub: number) => `متبقي ${avail} من ${pub} مقاعد`,
    portionsLeft: (avail: number, pub: number) => `متبقي ${avail} من ${pub} وجبات`,
    publishedCount: (pub: number) => `${pub} منشور`,
    requestSeats: "اطلب مقاعد",
    requestMeals: "اطلب وجبات",
    manageOwnOffer: "إدارة عرضك",
    full: "مكتمل",
    selectQty: "اختر العدد",
    adults: "البالغون",
    children: "الأطفال",
    noteLabel: "ملاحظة اختيارية للمضيف",
    notePlaceholder: "شارك ملاحظة عن موعد الوصول أو التفضيلات الغذائية…",
    holdNotice: "يحتفظ طلبك بالسعة لمدة تصل إلى ساعتين أو حتى بداية العرض، أيهما أقرب.",
    sendRequest: "إرسال الطلب",
    sending: "جارٍ الإرسال…",
    requestSent: "تم إرسال الطلب — السعة محجوزة مؤقتاً بانتظار قرار المضيف.",
    household: "تفاصيل الأسرة المضيفة",
    householdExample: "مثال: أسرة من أربعة أفراد، والدان وابن يبلغ ١٦ عاماً وابنة تبلغ ١٧ عاماً.",
    householdExampleContent: "أسرة من أربعة أفراد، والدان وابن يبلغ ١٦ عاماً وابنة تبلغ ١٧ عاماً.",
    description: "وصف العرض",
    descriptionExample: "مثال: يسعدنا انضمامك إلى إفطار منزلي نتشارك فيه الطعام والتمر والحديث الودّي.",
    descriptionExampleContent: "يسعدنا انضمامك إلى إفطار منزلي نتشارك فيه الطعام والتمر والحديث الودّي.",
    useExample: "استخدم المثال",
    foodDetails: "تفاصيل الطعام",
    dietaryDetails: "التفاصيل الغذائية",
    allergens: "مسببات الحساسية",
    close: "إغلاق",
    bookingsTitle: "حجوزاتي وطلباتي",
    bookingsSubtitle: "تابع الحجوزات المؤقتة والعروض البديلة والحجوزات المؤكدة والإلغاءات.",
    noBookingsTitle: "لا توجد طلبات أو حجوزات بعد",
    noBookingsDesc: "تصفح عروض مقاعد الإفطار والوجبات الإضافية القريبة لإرسال أول طلب.",
    browseOffers: "تصفح العروض",
    inboxTitle: "صندوق المضيف",
    inboxSubtitle: "راجع الطلبات الواردة عبر رمز سُفرة العام وتفاصيل الملف المعتمدة.",
    noInboxTitle: "لا توجد طلبات من الضيوف بعد",
    noInboxDesc: "عندما يطلب الضيوف مقاعد أو وجبات من عروضك المنشورة ستظهر هنا.",
    publishOfferCta: "انشر عرضاً",
    requestedLabel: "المطلوب",
    heldLabel: "المحجوز",
    counterofferedLabel: "العرض البديل",
    groupLabel: "المجموعة",
    profileLabel: "الملف",
    expiresLabel: "تنتهي المهلة",
    lateCancelBadge: "تم تسجيل إلغاء متأخر",
    accept: "قبول",
    decline: "رفض",
    withdraw: "سحب الطلب",
    offerFewer: "عرض عدد أقل",
    counterQty: "العدد المقترح",
    acceptCounter: "قبول العرض البديل",
    declineCounter: "رفض العرض البديل",
    cancelBooking: "إلغاء الحجز",
    status: {
      pending: "قيد الانتظار",
      counteroffered: "عرض بديل",
      confirmed: "مؤكد",
      declined: "مرفوض",
      withdrawn: "مسحوب",
      expired: "منتهي",
      cancelled: "ملغى",
    } as Record<BookingStatus, string>,
    publishTitle: "انشر عرضاً",
    publishSubtitle: "شارك مقاعد إفطار على مائدتك أو وجبات إضافية للاستلام في منطقتك.",
    locationSectionTitle: "الحي والموقع التقريبي",
    locationPrivacyHint: "شارك موقعك التقريبي لملء الحقول تلقائياً، أو أدخل الحي يدوياً. لا يتم مشاركة العنوان الدقيق أبداً.",
    locationModeShare: "مشاركة الموقع التقريبي",
    locationModeManual: "إدخال يدوي",
    shareApproxLocationBtn: "مشاركة الموقع التقريبي",
    locatingBtn: "جارٍ تحديد الحي…",
    locationFilled: (area: string, cityName: string) =>
      `تم ملء الموقع التقريبي: ${area}، ${cityName}. يمكنك تعديل أي حقل أدناه.`,
    locationUnsupported: "مشاركة الموقع غير مدعومة في هذا المتصفح. يرجى إدخال الحي يدوياً.",
    locationPermissionDenied: "تم رفض إذن الموقع. يمكنك إدخال الحي يدوياً أدناه.",
    locationUnavailable: "تعذر تحديد موقعك التقريبي. يرجى إدخال الحي يدوياً أدناه.",
    locationTimeout: "انتهت مهلة تحديد الموقع. حاول مرة أخرى أو أدخل الحي يدوياً.",
    areaName: "الحي / المنطقة التقريبية",
    areaPlaceholder: "مثال: المقطم، المعادي، مدينة نصر",
    city: "المدينة",
    cityPlaceholder: "مثال: القاهرة",
    countryCode: "رمز الدولة",
    eventDate: "التاريخ المحلي للفعالية",
    timeZone: "المنطقة الزمنية IANA",
    pickupTime: "موعد الاستلام",
    pickupTimeHint: "حدد الموعد الذي يلتقي فيه الضيوف بك لاستلام الوجبة.",
    seatSunsetHint: "تُغلق طلبات المقاعد عند غروب الشمس المحلي، ويُحسب من الحي التقريبي.",
    sunsetAttribution: "تقدير الغروب يستخدم بيانات OpenStreetMap.",
    sunsetUnavailable: "تعذر حساب الغروب لهذا الحي. تحقق من الحي والمدينة أو شارك موقعك التقريبي.",
    scheduleDetails: "الموعد",
    capacity: "السعة المنشورة",
    audience: "من المدعوون؟",
    audienceHint: "اختر من ترحب بهم على مائدة الإفطار.",
    publishBtn: "نشر العرض",
    publishingBtn: "جارٍ النشر…",
    publishedToast: "تم نشر العرض وأصبح متاحاً للأعضاء الموثقين.",
    guestPreview: "معاينة الضيف",
    myOffersTitle: "عروضي المنشورة",
    noMyOffers: "لم تنشر أي عروض بعد.",
    editDetails: "تعديل التفاصيل أو السعة",
    saveChanges: "حفظ التغييرات",
    saving: "جارٍ الحفظ…",
    cancel: "إلغاء",
    cancelAndRepublish: "إلغاء وإعادة النشر",
    scheduleChangeHint: "يتطلب تغيير التاريخ أو الوقت إلغاء هذا العرض ونشر عرض جديد.",
    offerUpdatedToast: "تم تحديث العرض.",
    offerCancelledToast: "تم إلغاء العرض. انشر عرضاً جديداً لموعد مختلف.",
    actionError: "تعذر إكمال هذا الإجراء. حاول مرة أخرى.",
    publishedStatus: "منشور",
    cancelledStatus: "ملغى",
    availableShort: "المتاح",
    publishedShort: "المنشور",
  },
} as const;

export function formatEventWindow(
  type: OfferKind,
  startIso: string,
  timeZone: string,
  language: Language,
): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    const start = new Date(startIso);
    const datePart = new Intl.DateTimeFormat(locale, {
      timeZone,
      month: "short",
      day: "numeric",
    }).format(start);
    if (type === "seat") return datePart;
    const timeFmt = new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    });
    return `${datePart} · ${timeFmt.format(start)} (${timeZone})`;
  } catch {
    return startIso;
  }
}

function formatEventDate(eventDate: string, language: Language): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    const noonUtc = new Date(`${eventDate}T12:00:00.000Z`);
    return new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      month: "short",
      day: "numeric",
    }).format(noonUtc);
  } catch {
    return eventDate;
  }
}

function formatPickupTime(pickupTime: string, timeZone: string, language: Language): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    const time = new Date(`2000-01-01T${pickupTime}:00.000Z`);
    const formattedTime = new Intl.DateTimeFormat(locale, {
      timeZone: "UTC",
      hour: "numeric",
      minute: "2-digit",
    }).format(time);
    return `${formattedTime} (${timeZone})`;
  } catch {
    return pickupTime;
  }
}

function formatDateTime(iso: string, timeZone: string | undefined, language: Language): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    return new Intl.DateTimeFormat(locale, {
      ...(timeZone ? { timeZone } : {}),
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function profileLabel(value: string | null | undefined, t: (typeof copy)[Language]): string {
  if (!value) return "—";
  if (value === "woman") return t.genderWoman;
  if (value === "man") return t.genderMan;
  if (value === "another") return t.genderAnother;
  if (value === "student") return t.student;
  if (value === "worker") return t.worker;
  if (value === "other") return t.other;
  return value;
}

function statusPillClass(status: BookingStatus): string {
  if (status === "confirmed") return "juice-status-confirmed";
  if (status === "counteroffered") return "juice-status-counter";
  if (status === "pending") return "juice-status-pending";
  return "juice-status-muted";
}

function todayLocal(daysAhead = 0): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function OfferCard({
  listing,
  language,
  isOwn,
  onRequest,
  onManageOwn,
}: {
  listing: MarketplaceListing;
  language: Language;
  isOwn: boolean;
  onRequest: (listing: MarketplaceListing) => void;
  onManageOwn: () => void;
}) {
  const t = copy[language];
  const isSeat = listing.type === "seat";
  const seatTitle = listing.description ?? t.seat;
  const mealTitle = listing.food_details ?? t.meal;
  const title = isSeat
    ? seatTitle.slice(0, 64) + (seatTitle.length > 64 ? "…" : "")
    : mealTitle.slice(0, 64) + (mealTitle.length > 64 ? "…" : "");

  return (
    <article className="juice-offer-card" data-testid={`offer-card-${listing.id}`}>
      <div className="juice-offer-media">
        <img
          src={isSeat ? SEAT_IMAGE : MEAL_IMAGE}
          alt={isSeat ? t.seat : t.meal}
          loading="lazy"
        />
        <span className={`juice-type-badge ${isSeat ? "juice-type-seats" : "juice-type-meals"}`}>
          <span>{isSeat ? t.seat : t.meal}</span>
        </span>
        <span className="juice-host-badge code-ltr">{listing.host_public_code}</span>
      </div>
      <div className="juice-offer-body">
        <h2 className="juice-offer-title">{title}</h2>
        <div className="juice-offer-meta">
          <div className="juice-meta-line">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>
              {listing.area_name}, {listing.city} · {isSeat ? t.approxArea : t.pickup}
            </span>
          </div>
          <div className="juice-meta-line">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>{formatEventWindow(listing.type, listing.start_at, listing.time_zone, language)}</span>
          </div>
          {isSeat ? (
            <div className="juice-meta-line">
              <span>
                {listing.audience ? t[listing.audience] : ""}
                {listing.host_gender ? ` · ${profileLabel(listing.host_gender, t)}` : ""}
              </span>
            </div>
          ) : (
            (listing.dietary_details || listing.allergens) && (
              <div className="juice-meta-line">
                <span>{[listing.dietary_details, listing.allergens].filter(Boolean).join(" · ")}</span>
              </div>
            )
          )}
          {listing.host_score !== null && listing.host_review_count > 0 && (
            <div className="juice-meta-line">
              <span>
                {t.hostRating}: {Number(listing.host_score).toFixed(1)} ({listing.host_review_count})
              </span>
            </div>
          )}
        </div>
        <div className="juice-capacity-row">
          <span className="juice-capacity-avail">
            {isSeat
              ? t.seatsLeft(listing.available_quantity, listing.published_capacity)
              : t.portionsLeft(listing.available_quantity, listing.published_capacity)}
          </span>
          <span className="juice-capacity-pub">{t.publishedCount(listing.published_capacity)}</span>
        </div>
        {isOwn ? (
          <button type="button" className="juice-btn-secondary" style={{ width: "100%" }} onClick={onManageOwn}>
            {t.manageOwnOffer}
          </button>
        ) : (
          <button
            type="button"
            className="juice-btn-primary"
            disabled={listing.available_quantity < 1}
            onClick={() => onRequest(listing)}
          >
            {listing.available_quantity < 1
              ? t.full
              : isSeat
                ? t.requestSeats
                : t.requestMeals}
          </button>
        )}
      </div>
    </article>
  );
}

export function OfferRequestDrawer({
  listing,
  language,
  onClose,
  onSuccess,
}: {
  listing: MarketplaceListing;
  language: Language;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const t = copy[language];
  const isSeat = listing.type === "seat";
  const maxQty = Math.max(1, listing.available_quantity);
  const [qty, setQty] = useState(1);
  const [groupAdults, setGroupAdults] = useState(1);
  const [groupChildren, setGroupChildren] = useState(0);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await requestBooking(listing.id, {
        quantity: qty,
        groupAdults,
        groupChildren,
        note: note.trim(),
      });
      onSuccess(t.requestSent);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="juice-drawer-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="juice-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="juice-drawer-header">
          <span
            className={`juice-type-badge ${isSeat ? "juice-type-seats" : "juice-type-meals"}`}
            style={{ position: "static" }}
          >
            {isSeat ? t.seat : t.meal}
          </span>
          <button type="button" className="juice-btn-secondary" aria-label={t.close} onClick={onClose}>
            ×
          </button>
        </div>

        <h2 className="juice-offer-title" id="drawer-title" style={{ fontSize: 22 }}>
          {listing.area_name}, {listing.city}
        </h2>

        <div className="juice-offer-meta">
          <div>
            <strong>{t.host}:</strong> <span className="code-ltr">{listing.host_public_code}</span>
            {listing.host_score !== null && listing.host_review_count > 0
              ? ` · ${Number(listing.host_score).toFixed(1)} (${listing.host_review_count})`
              : ""}
          </div>
          <div>{formatEventWindow(listing.type, listing.start_at, listing.time_zone, language)}</div>
          {isSeat ? (
            <>
              <div>
                {listing.audience ? t[listing.audience] : ""}
                {listing.host_gender ? ` · ${profileLabel(listing.host_gender, t)}` : ""}
              </div>
              {listing.household_details && (
                <div>
                  <strong>{t.household}:</strong> {listing.household_details}
                </div>
              )}
              <div>
                <strong>{t.description}:</strong> {listing.description}
              </div>
            </>
          ) : (
            <>
              {listing.food_details && (
                <div>
                  <strong>{t.foodDetails}:</strong> {listing.food_details}
                </div>
              )}
              {listing.dietary_details && (
                <div>
                  <strong>{t.dietaryDetails}:</strong> {listing.dietary_details}
                </div>
              )}
              {listing.allergens && (
                <div>
                  <strong>{t.allergens}:</strong> {listing.allergens}
                </div>
              )}
            </>
          )}
        </div>

        <div className="juice-capacity-row">
          <span className="juice-capacity-avail">
            {isSeat
              ? t.seatsLeft(listing.available_quantity, listing.published_capacity)
              : t.portionsLeft(listing.available_quantity, listing.published_capacity)}
          </span>
          <span className="juice-capacity-pub">{t.publishedCount(listing.published_capacity)}</span>
        </div>

        <form className="juice-drawer-form" onSubmit={handleSubmit}>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}

          <div className="juice-qty-row">
            <span style={{ fontWeight: 600 }}>{t.selectQty}</span>
            <div className="juice-qty-stepper">
              <button type="button" onClick={() => setQty((prev) => Math.max(1, prev - 1))}>
                −
              </button>
              <strong data-testid="drawer-qty-value">{qty}</strong>
              <button type="button" onClick={() => setQty((prev) => Math.min(maxQty, prev + 1))}>
                +
              </button>
            </div>
          </div>

          <div className="juice-inline-fields">
            <div className="juice-form-field">
              <label htmlFor="drawer-adults">{t.adults}</label>
              <input
                id="drawer-adults"
                type="number"
                min={1}
                max={20}
                value={groupAdults}
                onChange={(event) => setGroupAdults(Math.max(1, Number(event.target.value) || 1))}
              />
            </div>
            <div className="juice-form-field">
              <label htmlFor="drawer-children">{t.children}</label>
              <input
                id="drawer-children"
                type="number"
                min={0}
                max={20}
                value={groupChildren}
                onChange={(event) => setGroupChildren(Math.max(0, Number(event.target.value) || 0))}
              />
            </div>
          </div>

          <div className="juice-form-field">
            <label htmlFor="drawer-note">{t.noteLabel}</label>
            <textarea
              id="drawer-note"
              rows={3}
              maxLength={1000}
              placeholder={t.notePlaceholder}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </div>

          <p className="juice-hold-note">{t.holdNotice}</p>

          <button type="submit" className="juice-btn-primary" disabled={submitting}>
            {submitting ? t.sending : t.sendRequest}
          </button>
        </form>
      </div>
    </div>
  );
}

export function MyBookingsView({
  bookings,
  language,
  onBrowseOffers,
  onRefresh,
  onToast,
}: {
  bookings: MarketplaceBooking[];
  language: Language;
  onBrowseOffers: () => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
}) {
  const t = copy[language];
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function runAction(
    bookingId: string,
    action: "withdraw" | "accept-counteroffer" | "decline-counteroffer" | "cancel",
  ) {
    setBusyId(bookingId);
    setError("");
    try {
      await updateBooking(bookingId, action);
      await onRefresh();
      onToast(t.status[action === "accept-counteroffer" ? "confirmed" : action === "decline-counteroffer" ? "declined" : action === "withdraw" ? "withdrawn" : "cancelled"]);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="juice-view" aria-labelledby="bookings-heading">
      <div className="juice-page-header">
        <div>
          <h1 className="juice-page-title" id="bookings-heading">
            {t.bookingsTitle}
          </h1>
          <p className="juice-page-subtitle">{t.bookingsSubtitle}</p>
        </div>
      </div>

      {error && (
        <div className="form-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="juice-empty-state" data-testid="bookings-empty-state">
          <h2>{t.noBookingsTitle}</h2>
          <p>{t.noBookingsDesc}</p>
          <button type="button" className="juice-btn-primary juice-btn-inline" onClick={onBrowseOffers}>
            {t.browseOffers}
          </button>
        </div>
      ) : (
        <div className="juice-panel">
          <div className="juice-req-list">
            {bookings.map((booking) => {
              const canCancel =
                booking.status === "confirmed" &&
                Boolean(booking.rating_eligible_at) &&
                new Date() < new Date(booking.rating_eligible_at as string);
              return (
                <div className="juice-req-card" key={booking.id} data-testid={`booking-card-${booking.id}`}>
                  <div className="juice-req-top">
                    <div className="juice-req-heading">
                      <span
                        className={`juice-type-badge ${booking.type === "seat" ? "juice-type-seats" : "juice-type-meals"}`}
                        style={{ position: "static" }}
                      >
                        {booking.type === "seat" ? t.seat : t.meal}
                      </span>
                      <strong>
                        {booking.area_name}, {booking.city}
                      </strong>
                    </div>
                    <span className={`juice-status-pill ${statusPillClass(booking.status)}`}>
                      {t.status[booking.status]}
                    </span>
                  </div>

                  <div className="juice-req-meta">
                    {(booking.type && booking.time_zone
                      ? formatEventWindow(booking.type, booking.start_at, booking.time_zone, language)
                      : formatDateTime(booking.start_at, booking.time_zone, language))} · {t.requestedLabel}:{" "}
                    {booking.requested_quantity} · {t.heldLabel}: {booking.held_quantity}
                    {booking.counteroffer_quantity !== null
                      ? ` · ${t.counterofferedLabel}: ${booking.counteroffer_quantity}`
                      : ""}
                  </div>
                  <div className="juice-req-meta">
                    {t.groupLabel}: {booking.group_adults} {t.adults}, {booking.group_children} {t.children}
                    {["pending", "counteroffered"].includes(booking.status)
                      ? ` · ${t.expiresLabel}: ${formatDateTime(booking.expires_at, booking.time_zone, language)}`
                      : ""}
                  </div>
                  {booking.request_note && <div className="juice-req-note">{booking.request_note}</div>}
                  {booking.late_cancelled && (
                    <span className="juice-status-pill juice-status-counter" style={{ alignSelf: "flex-start" }}>
                      {t.lateCancelBadge}
                    </span>
                  )}

                  <div className="juice-req-actions">
                    {booking.status === "counteroffered" && (
                      <>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-amber"
                          disabled={busyId === booking.id}
                          onClick={() => runAction(booking.id, "accept-counteroffer")}
                        >
                          {t.acceptCounter}
                        </button>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-outline"
                          disabled={busyId === booking.id}
                          onClick={() => runAction(booking.id, "decline-counteroffer")}
                        >
                          {t.declineCounter}
                        </button>
                      </>
                    )}
                    {["pending", "counteroffered"].includes(booking.status) && (
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-outline"
                        disabled={busyId === booking.id}
                        onClick={() => runAction(booking.id, "withdraw")}
                      >
                        {t.withdraw}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-danger"
                        disabled={busyId === booking.id}
                        onClick={() => runAction(booking.id, "cancel")}
                      >
                        {t.cancelBooking}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function HostInboxView({
  inbox,
  language,
  onGoPublish,
  onRefresh,
  onToast,
}: {
  inbox: MarketplaceBooking[];
  language: Language;
  onGoPublish: () => void;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
}) {
  const t = copy[language];
  const [busyId, setBusyId] = useState<string | null>(null);
  const [counterDrafts, setCounterDrafts] = useState<Record<string, number>>({});
  const [error, setError] = useState("");

  async function runHostAction(
    bookingId: string,
    action: "accept" | "decline" | "counteroffer" | "cancel",
    quantity?: number,
  ) {
    setBusyId(bookingId);
    setError("");
    try {
      await updateBooking(bookingId, action, quantity);
      await onRefresh();
      onToast(
        action === "accept"
          ? t.status.confirmed
          : action === "counteroffer"
            ? t.status.counteroffered
            : action === "decline"
              ? t.status.declined
              : t.status.cancelled,
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="juice-view" aria-labelledby="inbox-heading">
      <div className="juice-page-header">
        <div>
          <h1 className="juice-page-title" id="inbox-heading">
            {t.inboxTitle}
          </h1>
          <p className="juice-page-subtitle">{t.inboxSubtitle}</p>
        </div>
      </div>

      {error && (
        <div className="form-error" role="alert" style={{ marginBottom: 16 }}>
          {error}
        </div>
      )}

      {inbox.length === 0 ? (
        <div className="juice-empty-state" data-testid="inbox-empty-state">
          <h2>{t.noInboxTitle}</h2>
          <p>{t.noInboxDesc}</p>
          <button type="button" className="juice-btn-primary juice-btn-inline" onClick={onGoPublish}>
            {t.publishOfferCta}
          </button>
        </div>
      ) : (
        <div className="juice-panel">
          <div className="juice-req-list">
            {inbox.map((booking) => {
              const maxCounter = Math.max(1, booking.held_quantity - 1);
              const counterValue = counterDrafts[booking.id] ?? maxCounter;
              const canCancel = booking.status === "confirmed";
              return (
                <div className="juice-req-card" key={booking.id} data-testid={`inbox-card-${booking.id}`}>
                  <div className="juice-req-top">
                    <div className="juice-req-heading">
                      <strong className="code-ltr">{booking.requester_public_code}</strong>
                      <span className="juice-req-meta">
                        · {t.profileLabel}: {profileLabel(booking.requester_gender, t)} ·{" "}
                        {profileLabel(booking.requester_profile_status, t)}
                      </span>
                    </div>
                    <span className={`juice-status-pill ${statusPillClass(booking.status)}`}>
                      {t.status[booking.status]}
                    </span>
                  </div>

                  <div className="juice-req-meta">
                    {booking.type === "seat" ? t.seat : t.meal} · {booking.area_name}, {booking.city} ·{" "}
                    {booking.type && booking.time_zone
                      ? formatEventWindow(booking.type, booking.start_at, booking.time_zone, language)
                      : formatDateTime(booking.start_at, booking.time_zone, language)}
                  </div>
                  <div className="juice-req-meta">
                    {t.requestedLabel}: {booking.requested_quantity} · {t.heldLabel}: {booking.held_quantity} ·{" "}
                    {t.groupLabel}: {booking.group_adults} {t.adults}, {booking.group_children} {t.children}
                    {["pending", "counteroffered"].includes(booking.status)
                      ? ` · ${t.expiresLabel}: ${formatDateTime(booking.expires_at, booking.time_zone, language)}`
                      : ""}
                  </div>
                  {booking.request_note && <div className="juice-req-note">{booking.request_note}</div>}

                  <div className="juice-req-actions">
                    {booking.status === "pending" && (
                      <>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-forest"
                          disabled={busyId === booking.id}
                          onClick={() => runHostAction(booking.id, "accept")}
                        >
                          {t.accept}
                        </button>
                        {booking.held_quantity > 1 && (
                          <div className="juice-counter-group">
                            <label className="sr-only" htmlFor={`counter-${booking.id}`}>
                              {t.counterQty}
                            </label>
                            <input
                              id={`counter-${booking.id}`}
                              type="number"
                              min={1}
                              max={maxCounter}
                              value={counterValue}
                              onChange={(event) =>
                                setCounterDrafts((prev) => ({
                                  ...prev,
                                  [booking.id]: Math.max(
                                    1,
                                    Math.min(maxCounter, Number(event.target.value) || 1),
                                  ),
                                }))
                              }
                            />
                            <button
                              type="button"
                              className="juice-btn-sm juice-btn-sm-amber"
                              disabled={busyId === booking.id}
                              onClick={() => runHostAction(booking.id, "counteroffer", counterValue)}
                            >
                              {t.offerFewer}
                            </button>
                          </div>
                        )}
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-outline"
                          disabled={busyId === booking.id}
                          onClick={() => runHostAction(booking.id, "decline")}
                        >
                          {t.decline}
                        </button>
                      </>
                    )}
                    {booking.status === "counteroffered" && (
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-outline"
                        disabled={busyId === booking.id}
                        onClick={() => runHostAction(booking.id, "decline")}
                      >
                        {t.decline}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-danger"
                        disabled={busyId === booking.id}
                        onClick={() => runHostAction(booking.id, "cancel")}
                      >
                        {t.cancelBooking}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

export function PublishOfferView({
  myListings,
  language,
  hostPublicCode,
  onRefresh,
  onToast,
}: {
  myListings: MarketplaceListing[];
  language: Language;
  hostPublicCode: string;
  onRefresh: () => Promise<void>;
  onToast: (message: string) => void;
}) {
  const t = copy[language];
  const defaultTz = useMemo(
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Cairo",
    [],
  );

  const [kind, setKind] = useState<"seat" | "meal">("seat");
  const [locationMode, setLocationMode] = useState<"location" | "manual">("location");
  const [areaName, setAreaName] = useState("Moqattam");
  const [areaPlaceId, setAreaPlaceId] = useState("manual:eg-cairo-moqattam");
  const [city, setCity] = useState("Cairo");
  const [countryCode, setCountryCode] = useState("EG");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const [locationStatus, setLocationStatus] = useState("");
  const [eventDate, setEventDate] = useState(() => todayLocal(1));
  const [timeZone, setTimeZone] = useState(defaultTz);
  const [pickupTime, setPickupTime] = useState("18:00");
  const [capacity, setCapacity] = useState(3);
  const [audience, setAudience] = useState<OfferAudience>("everyone");
  const [householdDetails, setHouseholdDetails] = useState("");
  const [description, setDescription] = useState("");
  const [foodDetails, setFoodDetails] = useState("");
  const [dietaryDetails, setDietaryDetails] = useState("");
  const [allergens, setAllergens] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editCapacity, setEditCapacity] = useState(1);
  const [editText, setEditText] = useState("");
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState("");

  function buildManualPlaceId(nextArea: string, nextCity: string, nextCountry: string): string {
    const slug = `${nextCountry}-${nextCity}-${nextArea}`
      .toLowerCase()
      .replace(/[^a-z0-9\u0600-\u06ff]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 120);
    return `manual:${slug || "custom-area"}`;
  }

  function handleShareApproximateLocation() {
    setLocationMode("location");
    setLocationError("");
    setLocationStatus("");

    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocationError(t.locationUnsupported);
      setLocationMode("manual");
      return;
    }

    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const approxLat = Math.round(position.coords.latitude * 100) / 100;
          const approxLng = Math.round(position.coords.longitude * 100) / 100;
          const resolved = await resolveApproximateLocation({
            latitude: approxLat,
            longitude: approxLng,
            language,
          });
          setAreaName(resolved.areaName);
          setCity(resolved.city);
          setCountryCode(resolved.countryCode);
          setAreaPlaceId(resolved.areaPlaceId);
          setLocationStatus(t.locationFilled(resolved.areaName, resolved.city));
        } catch (caught) {
          setLocationError(caught instanceof ApiError ? caught.message : t.locationUnavailable);
        } finally {
          setLocating(false);
        }
      },
      (geoError) => {
        setLocating(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setLocationError(t.locationPermissionDenied);
        } else if (geoError.code === geoError.TIMEOUT) {
          setLocationError(t.locationTimeout);
        } else {
          setLocationError(t.locationUnavailable);
        }
      },
      {
        enableHighAccuracy: false,
        timeout: 12000,
        maximumAge: 300000,
      },
    );
  }

  async function handlePublish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const normalizedArea = areaName.trim();
      const normalizedCity = city.trim();
      const normalizedCountry = countryCode.trim().toUpperCase();
      const resolvedPlaceId =
        areaPlaceId.trim() || buildManualPlaceId(normalizedArea, normalizedCity, normalizedCountry);
      const base = {
        areaPlaceId: resolvedPlaceId,
        areaName: normalizedArea,
        city: normalizedCity,
        countryCode: normalizedCountry,
        eventDate,
        timeZone: timeZone.trim(),
      };
      if (kind === "seat") {
        const input: SeatOfferInput = {
          ...base,
          capacity,
          audience,
          householdDetails: householdDetails.trim(),
          description: description.trim(),
        };
        await publishSeatOffer(input);
      } else {
        const input: MealOfferInput = {
          ...base,
          capacity,
          pickupTime,
          foodDetails: foodDetails.trim(),
          dietaryDetails: dietaryDetails.trim(),
          allergens: allergens.trim(),
        };
        await publishMealOffer(input);
      }
      setHouseholdDetails("");
      setDescription("");
      setFoodDetails("");
      setDietaryDetails("");
      setAllergens("");
      await onRefresh();
      onToast(t.publishedToast);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.code === "sunset_unavailable"
            ? t.sunsetUnavailable
            : caught.message
          : t.actionError,
      );
    } finally {
      setSubmitting(false);
    }
  }

  function startEdit(listing: MarketplaceListing) {
    setEditingId(listing.id);
    setEditCapacity(listing.published_capacity);
    setEditText(listing.type === "seat" ? (listing.description ?? "") : (listing.food_details ?? ""));
    setEditError("");
  }

  async function saveEdit(listing: MarketplaceListing) {
    setEditBusy(true);
    setEditError("");
    try {
      const payload: Record<string, string | number> = { capacity: editCapacity };
      if (listing.type === "seat") payload.description = editText.trim();
      else payload.foodDetails = editText.trim();
      await editListing(listing.id, payload);
      setEditingId(null);
      await onRefresh();
      onToast(t.offerUpdatedToast);
    } catch (caught) {
      setEditError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setEditBusy(false);
    }
  }

  async function handleCancelListing(listingId: string) {
    setEditBusy(true);
    setEditError("");
    try {
      await cancelListing(listingId);
      setEditingId(null);
      await onRefresh();
      onToast(t.offerCancelledToast);
    } catch (caught) {
      setEditError(caught instanceof ApiError ? caught.message : t.actionError);
    } finally {
      setEditBusy(false);
    }
  }

  const previewTitle =
    kind === "seat"
      ? description.trim() || `${t.seat} · ${areaName || "Moqattam"}`
      : foodDetails.trim() || `${t.meal} · ${areaName || "Moqattam"}`;
  const previewSchedule =
    kind === "seat"
      ? formatEventDate(eventDate, language)
      : `${formatEventDate(eventDate, language)} · ${formatPickupTime(pickupTime, timeZone, language)}`;
  const audienceOptions: Array<{ value: OfferAudience; label: string; hint: string }> = [
    { value: "everyone", label: t.everyone, hint: t.everyoneAudienceHint },
    { value: "families", label: t.families, hint: t.familiesAudienceHint },
    { value: "women", label: t.women, hint: t.womenAudienceHint },
    { value: "men", label: t.men, hint: t.menAudienceHint },
  ];

  return (
    <section className="juice-view" aria-labelledby="publish-heading">
      <div className="juice-page-header">
        <div>
          <h1 className="juice-page-title" id="publish-heading">
            {t.publishTitle}
          </h1>
          <p className="juice-page-subtitle">{t.publishSubtitle}</p>
        </div>
      </div>

      <div className="juice-publish-grid">
        <form className="juice-panel" onSubmit={handlePublish}>
          <div className="juice-filter-chips" style={{ marginBottom: 20 }}>
            <button
              type="button"
              className={`juice-chip${kind === "seat" ? " active" : ""}`}
              onClick={() => setKind("seat")}
            >
              <span className="juice-chip-dot" style={{ background: "var(--amber)" }} />
              <span>{t.seat}</span>
            </button>
            <button
              type="button"
              className={`juice-chip${kind === "meal" ? " active" : ""}`}
              onClick={() => setKind("meal")}
            >
              <span className="juice-chip-dot" style={{ background: "var(--plum)" }} />
              <span>{t.meal}</span>
            </button>
          </div>

          {error && (
            <div className="form-error" role="alert" style={{ marginBottom: 16 }}>
              {error}
            </div>
          )}

          <div className="juice-location-box">
            <div className="juice-location-header">
              <div>
                <div className="juice-location-title">{t.locationSectionTitle}</div>
                <p className="juice-location-hint">{t.locationPrivacyHint}</p>
              </div>
              <div className="juice-location-mode-toggle" role="group" aria-label={t.locationSectionTitle}>
                <button
                  type="button"
                  className={`juice-location-mode-btn${locationMode === "location" ? " active" : ""}`}
                  onClick={() => setLocationMode("location")}
                >
                  {t.locationModeShare}
                </button>
                <button
                  type="button"
                  className={`juice-location-mode-btn${locationMode === "manual" ? " active" : ""}`}
                  onClick={() => setLocationMode("manual")}
                >
                  {t.locationModeManual}
                </button>
              </div>
            </div>

            {locationMode === "location" && (
              <div className="juice-location-share-bar">
                <button
                  type="button"
                  className="juice-btn-location"
                  disabled={locating}
                  onClick={handleShareApproximateLocation}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 21s-6-5.4-6-10a6 6 0 1 1 12 0c0 4.6-6 10-6 10z" />
                    <circle cx="12" cy="11" r="2.2" />
                  </svg>
                  <span>{locating ? t.locatingBtn : t.shareApproxLocationBtn}</span>
                </button>
              </div>
            )}

            {locationStatus && (
              <div className="juice-location-status" role="status">
                {locationStatus}
              </div>
            )}
            {locationError && (
              <div className="form-error" role="alert" style={{ marginBottom: 12 }}>
                {locationError}
              </div>
            )}

            <div className="juice-form-field">
              <label htmlFor="pub-area">{t.areaName}</label>
              <input
                id="pub-area"
                type="text"
                required
                placeholder={t.areaPlaceholder}
                value={areaName}
                onChange={(event) => {
                  const nextArea = event.target.value;
                  setAreaName(nextArea);
                  setAreaPlaceId(buildManualPlaceId(nextArea, city, countryCode));
                }}
              />
            </div>

            <div className="juice-inline-fields">
              <div className="juice-form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="pub-city">{t.city}</label>
                <input
                  id="pub-city"
                  type="text"
                  required
                  placeholder={t.cityPlaceholder}
                  value={city}
                  onChange={(event) => {
                    const nextCity = event.target.value;
                    setCity(nextCity);
                    setAreaPlaceId(buildManualPlaceId(areaName, nextCity, countryCode));
                  }}
                />
              </div>
              <div className="juice-form-field" style={{ marginBottom: 0 }}>
                <label htmlFor="pub-country">{t.countryCode}</label>
                <input
                  id="pub-country"
                  type="text"
                  required
                  maxLength={2}
                  value={countryCode}
                  onChange={(event) => {
                    const nextCountry = event.target.value.toUpperCase();
                    setCountryCode(nextCountry);
                    setAreaPlaceId(buildManualPlaceId(areaName, city, nextCountry));
                  }}
                />
              </div>
            </div>
          </div>

          <section className="juice-schedule-box" aria-labelledby="pub-schedule-heading">
            <h2 className="juice-schedule-heading" id="pub-schedule-heading">
              {t.scheduleDetails}
            </h2>
            <div className="juice-inline-fields juice-schedule-fields">
              <div className="juice-form-field">
                <label htmlFor="pub-date">{t.eventDate}</label>
                <input
                  id="pub-date"
                  type="date"
                  required
                  value={eventDate}
                  onChange={(event) => setEventDate(event.target.value)}
                />
              </div>
              <div className="juice-form-field">
                <label htmlFor="pub-tz">{t.timeZone}</label>
                <input
                  id="pub-tz"
                  type="text"
                  required
                  value={timeZone}
                  onChange={(event) => setTimeZone(event.target.value)}
                />
              </div>
            </div>
            {kind === "meal" ? (
              <div className="juice-form-field juice-pickup-time-field">
                <label htmlFor="pub-pickup-time">{t.pickupTime}</label>
                <input
                  id="pub-pickup-time"
                  type="time"
                  required
                  max="23:58"
                  value={pickupTime}
                  onChange={(event) => setPickupTime(event.target.value)}
                />
                <p className="juice-field-hint">{t.pickupTimeHint}</p>
              </div>
            ) : (
              <p className="juice-sunset-hint">
                {t.seatSunsetHint}{" "}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  {t.sunsetAttribution}
                </a>
              </p>
            )}
          </section>

          <div className="juice-inline-fields juice-publish-capacity">
            <div className="juice-form-field">
              <label htmlFor="pub-qty">{t.capacity}</label>
              <input
                id="pub-qty"
                type="number"
                required
                min={1}
                max={kind === "seat" ? 30 : 100}
                value={capacity}
                onChange={(event) => setCapacity(Math.max(1, Number(event.target.value) || 1))}
              />
            </div>
          </div>

          {kind === "seat" && (
            <fieldset className="juice-audience-fieldset">
              <legend>{t.audience}</legend>
              <p className="juice-audience-hint">{t.audienceHint}</p>
              <div className="juice-audience-options">
                {audienceOptions.map((option) => (
                  <label
                    key={option.value}
                    className={`juice-audience-option${audience === option.value ? " active" : ""}`}
                  >
                    <input
                      type="radio"
                      name="pub-audience"
                      value={option.value}
                      checked={audience === option.value}
                      required
                      onChange={() => setAudience(option.value)}
                    />
                    <span className="juice-audience-option-copy">
                      <strong>{option.label}</strong>
                      <small>{option.hint}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {kind === "seat" ? (
            <>
              <div className="juice-form-field">
                <div className="juice-field-heading-row">
                  <label htmlFor="pub-household">{t.household}</label>
                  <button
                    className="juice-example-button"
                    type="button"
                    aria-controls="pub-household"
                    onClick={() => setHouseholdDetails(t.householdExampleContent)}
                  >
                    {t.useExample}
                  </button>
                </div>
                <textarea
                  id="pub-household"
                  className="juice-publish-textarea"
                  rows={3}
                  required
                  maxLength={1000}
                  placeholder={t.householdExample}
                  value={householdDetails}
                  onChange={(event) => setHouseholdDetails(event.target.value)}
                />
              </div>
              <div className="juice-form-field">
                <div className="juice-field-heading-row">
                  <label htmlFor="pub-desc">{t.description}</label>
                  <button
                    className="juice-example-button"
                    type="button"
                    aria-controls="pub-desc"
                    onClick={() => setDescription(t.descriptionExampleContent)}
                  >
                    {t.useExample}
                  </button>
                </div>
                <textarea
                  id="pub-desc"
                  className="juice-publish-textarea"
                  rows={4}
                  required
                  maxLength={2000}
                  placeholder={t.descriptionExample}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </div>
            </>
          ) : (
            <>
              <div className="juice-form-field">
                <label htmlFor="pub-food">{t.foodDetails}</label>
                <textarea
                  id="pub-food"
                  rows={3}
                  required
                  maxLength={2000}
                  value={foodDetails}
                  onChange={(event) => setFoodDetails(event.target.value)}
                />
              </div>
              <div className="juice-form-field">
                <label htmlFor="pub-dietary">{t.dietaryDetails}</label>
                <input
                  id="pub-dietary"
                  type="text"
                  maxLength={1000}
                  value={dietaryDetails}
                  onChange={(event) => setDietaryDetails(event.target.value)}
                />
              </div>
              <div className="juice-form-field">
                <label htmlFor="pub-allergens">{t.allergens}</label>
                <input
                  id="pub-allergens"
                  type="text"
                  maxLength={1000}
                  value={allergens}
                  onChange={(event) => setAllergens(event.target.value)}
                />
              </div>
            </>
          )}

          <button type="submit" className="juice-btn-primary" disabled={submitting}>
            {submitting ? t.publishingBtn : t.publishBtn}
          </button>
        </form>

        <div className="juice-publish-aside">
          <div className="juice-panel">
            <h2 className="juice-panel-title">{t.guestPreview}</h2>
            <div className="juice-offer-card" style={{ boxShadow: "none" }}>
              <div className="juice-offer-body">
                <div className="juice-req-top">
                  <span
                    className={`juice-type-badge ${kind === "seat" ? "juice-type-seats" : "juice-type-meals"}`}
                    style={{ position: "static" }}
                  >
                    {kind === "seat" ? t.seat : t.meal}
                  </span>
                  <span className="code-ltr" style={{ fontSize: 13, color: "var(--forest)" }}>
                    {hostPublicCode}
                  </span>
                </div>
                <h3 className="juice-offer-title">{previewTitle}</h3>
                <div className="juice-offer-meta">
                  <span>
                    {areaName || "Moqattam"}, {city || "Cairo"} · {kind === "seat" ? t.approxArea : t.pickup}
                  </span>
                  <span>{previewSchedule}</span>
                </div>
                <div className="juice-capacity-row">
                  <span className="juice-capacity-avail">
                    {kind === "seat"
                      ? t.seatsLeft(capacity, capacity)
                      : t.portionsLeft(capacity, capacity)}
                  </span>
                  <span className="juice-capacity-pub">{t.publishedCount(capacity)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="juice-panel">
            <h2 className="juice-panel-title">{t.myOffersTitle}</h2>
            {editError && (
              <div className="form-error" role="alert" style={{ marginBottom: 12 }}>
                {editError}
              </div>
            )}
            {myListings.length === 0 ? (
              <p className="juice-req-meta">{t.noMyOffers}</p>
            ) : (
              <div className="juice-req-list">
                {myListings.map((listing) => (
                  <div className="juice-req-card" key={listing.id} data-testid={`my-listing-${listing.id}`}>
                    <div className="juice-req-top">
                      <strong>
                        {listing.type === "seat" ? t.seat : t.meal} · {listing.area_name}
                      </strong>
                      <span
                        className={`juice-status-pill ${
                          listing.status === "published" ? "juice-status-confirmed" : "juice-status-muted"
                        }`}
                      >
                        {listing.status === "published" ? t.publishedStatus : t.cancelledStatus}
                      </span>
                    </div>
                    <div className="juice-req-meta">
                      {formatEventWindow(listing.type, listing.start_at, listing.time_zone, language)}
                    </div>
                    <div className="juice-req-meta">
                      {t.availableShort}: {listing.available_quantity} · {t.publishedShort}:{" "}
                      {listing.published_capacity}
                    </div>

                    {listing.status === "published" && editingId === listing.id ? (
                      <div className="juice-edit-box">
                        <div className="juice-form-field">
                          <label htmlFor={`edit-cap-${listing.id}`}>{t.capacity}</label>
                          <input
                            id={`edit-cap-${listing.id}`}
                            type="number"
                            min={1}
                            max={listing.type === "seat" ? 30 : 100}
                            value={editCapacity}
                            onChange={(event) => setEditCapacity(Math.max(1, Number(event.target.value) || 1))}
                          />
                        </div>
                        <div className="juice-form-field">
                          <label htmlFor={`edit-text-${listing.id}`}>
                            {listing.type === "seat" ? t.description : t.foodDetails}
                          </label>
                          <textarea
                            id={`edit-text-${listing.id}`}
                            rows={2}
                            value={editText}
                            onChange={(event) => setEditText(event.target.value)}
                          />
                        </div>
                        <div className="juice-req-actions">
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-forest"
                            disabled={editBusy}
                            onClick={() => saveEdit(listing)}
                          >
                            {editBusy ? t.saving : t.saveChanges}
                          </button>
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-outline"
                            onClick={() => setEditingId(null)}
                          >
                            {t.cancel}
                          </button>
                        </div>
                      </div>
                    ) : listing.status === "published" ? (
                      <>
                        <div className="juice-req-actions">
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-outline"
                            onClick={() => startEdit(listing)}
                          >
                            {t.editDetails}
                          </button>
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-danger"
                            disabled={editBusy}
                            onClick={() => handleCancelListing(listing.id)}
                          >
                            {t.cancelAndRepublish}
                          </button>
                        </div>
                        <div className="juice-req-meta">{t.scheduleChangeHint}</div>
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
