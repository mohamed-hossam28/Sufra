import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "wouter";
import type {
  BookingStatus,
  MarketplaceBooking,
  MarketplaceListing,
  MealOfferInput,
  OfferKind,
  OfferAudience,
  SeatOfferInput,
  RahmanTableInput,
  VolunteerRoleInput,
} from "../lib/account";
import {
  ApiError,
  cancelListing,
  editListing,
  publishMealOffer,
  publishRahmanTable,
  publishSeatOffer,
  requestBooking,
  resolveApproximateLocation,
  updateBooking,
} from "../lib/api";
import { RahmanPlacePicker as GeocodedRahmanPlacePicker } from "./RahmanPlacePicker";
import { RahmanPinMap } from "./RahmanPinMap";
import { VOLUNTEER_ROLE_EXAMPLES } from "./RahmanVolunteerRoles";
import { BookingRatingControl } from "./BookingRatingControl";
import { ReportDialog } from "./ReportDialog";

export type Language = "en" | "ar";

const SEAT_IMAGE = "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/0.jpg";
const MEAL_IMAGE = "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/1.jpg";

const copy = {
  en: {
    seat: "Iftar seats",
    meal: "Extra meals",
    rahman: "Rahman table",
    volunteer: "Volunteer role",
    askForVolunteers: "Need volunteers for this table?",
    askForVolunteersHint: "Specify the roles, duties, shift times, and number of volunteers needed. Walk-in guest estimates stay separate.",
    volunteerExamplesLabel: "Quick role examples",
    addVolunteerRole: "+ Add another volunteer role",
    removeVolunteerRole: "Remove role",
    roleTitleLabel: "Role title",
    roleTitlePlaceholder: "Example: Food distribution",
    roleDutiesLabel: "Role duties",
    roleDutiesPlaceholder: "Describe what volunteers in this role will help with…",
    roleSlotsLabel: "Volunteers needed",
    shiftStartLabel: "Shift start",
    shiftEndLabel: "Shift end",
    volunteerRoleRequiredError: "Add at least one volunteer role with title, duties, valid shift times, and volunteer count.",
    rahmanUpcoming: "Upcoming",
    rahmanServing: "Serving now",
    rahmanFull: "At capacity",
    expectedWalkIns: "expected walk-ins",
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
    tableDescriptionExample: "Example: Join our open iftar for dates, water, and a shared meal. Please use the public entrance and follow the volunteer signs.",
    tableDescriptionExampleContent: "Join our open iftar for dates, water, and a shared meal. Please use the public entrance and follow the volunteer signs.",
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
    openChat: "Open private chat",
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
    publishSubtitle: "Publish iftar seats, extra meal portions, or an open Rahman table for walk-in guests.",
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
    rahmanScheduleHint: "Serving starts at local sunset and runs until 11:59 PM. The time is calculated from the table’s exact location.",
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
    publishedToast: "Your offer is published and visible on Sufra.",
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
    requiredFields: "Complete the required fields before publishing.",
    seatRequiredFields: "Add household details and an offer description before publishing an iftar seat.",
    publishedStatus: "Published",
    cancelledStatus: "Cancelled",
    availableShort: "Available",
    publishedShort: "Published",
  },
  ar: {
    seat: "مقاعد إفطار",
    meal: "وجبات إضافية",
    rahman: "مائدة رحمن",
    volunteer: "دور تطوع",
    askForVolunteers: "هل تحتاج متطوعين لهذه المائدة؟",
    askForVolunteersHint: "حدد الأدوار والمهام ومواعيد المناوبة وعدد المتطوعين المطلوب. يبقى عدد الزوار المتوقع مستقلاً عن التطوع.",
    volunteerExamplesLabel: "أمثلة سريعة للأدوار",
    addVolunteerRole: "+ إضافة دور تطوع آخر",
    removeVolunteerRole: "حذف الدور",
    roleTitleLabel: "اسم الدور",
    roleTitlePlaceholder: "مثال: توزيع الوجبات",
    roleDutiesLabel: "مهام الدور",
    roleDutiesPlaceholder: "اشرح ما سيساعد فيه المتطوعون في هذا الدور…",
    roleSlotsLabel: "عدد المتطوعين المطلوب",
    shiftStartLabel: "بداية المناوبة",
    shiftEndLabel: "نهاية المناوبة",
    volunteerRoleRequiredError: "أضف دور تطوع واحداً على الأقل مع الاسم والمهام وموعد المناوبة وعدد المتطوعين.",
    rahmanUpcoming: "قادمة",
    rahmanServing: "التقديم جارٍ",
    rahmanFull: "اكتمل العدد",
    expectedWalkIns: "زائر متوقع",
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
    tableDescriptionExample: "مثال: ندعوكم إلى إفطار مفتوح يتضمن التمر والماء ووجبة مشتركة. يرجى الدخول من المدخل العام واتباع الإرشادات.",
    tableDescriptionExampleContent: "ندعوكم إلى إفطار مفتوح يتضمن التمر والماء ووجبة مشتركة. يرجى الدخول من المدخل العام واتباع الإرشادات.",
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
    openChat: "فتح المحادثة الخاصة",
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
    publishSubtitle: "انشر مقاعد للإفطار أو وجبات إضافية أو مائدة رحمن مفتوحة للزوار دون حجز.",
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
    rahmanScheduleHint: "يبدأ التقديم عند غروب الشمس المحلي ويستمر حتى 11:59 مساءً. يُحسب الموعد من الموقع الدقيق للمائدة.",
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
    publishedToast: "تم نشر عرضك وأصبح ظاهراً على سُفرة.",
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
    requiredFields: "أكمل الحقول المطلوبة قبل نشر العرض.",
    seatRequiredFields: "أضف تفاصيل الأسرة ووصف العرض قبل نشر مقاعد الإفطار.",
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

function formatRahmanServingWindow(
  startIso: string,
  endIso: string,
  timeZone: string,
  language: Language,
): string {
  const locale = language === "ar" ? "ar-EG" : "en-US";
  try {
    const date = new Intl.DateTimeFormat(locale, {
      timeZone,
      month: "short",
      day: "numeric",
    }).format(new Date(startIso));
    const time = new Intl.DateTimeFormat(locale, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
    });
    return `${date} · ${time.format(new Date(startIso))}–${time.format(new Date(endIso))} (${timeZone})`;
  } catch {
    return `${startIso}–${endIso}`;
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
  distanceLabel,
}: {
  listing: MarketplaceListing;
  language: Language;
  isOwn: boolean;
  onRequest: (listing: MarketplaceListing) => void;
  onManageOwn: () => void;
  distanceLabel?: string;
}) {
  const t = copy[language];
  const isSeat = listing.type === "seat";
  const isRahman = listing.type === "rahman";
  const seatTitle = listing.description ?? t.seat;
  const mealTitle = listing.food_details ?? t.meal;
  const title = isRahman ? listing.table_name || listing.public_place_name || t.rahman
    : (isSeat ? seatTitle : mealTitle).slice(0, 64) + ((isSeat ? seatTitle : mealTitle).length > 64 ? "…" : "");

  return (
    <article className="juice-offer-card" data-testid={`offer-card-${listing.id}`}>
      <div className="juice-offer-media">
        <img
          src={isSeat ? SEAT_IMAGE : isRahman ? SEAT_IMAGE : MEAL_IMAGE}
          alt={isSeat ? t.seat : isRahman ? t.rahman : t.meal}
          loading="lazy"
        />
        <span className={`juice-type-badge ${isSeat ? "juice-type-seats" : isRahman ? "juice-type-rahman" : "juice-type-meals"}`}>
          <span>{isSeat ? t.seat : isRahman ? t.rahman : t.meal}</span>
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
              {isRahman ? `${listing.public_place_name}, ${listing.area_name}, ${listing.city} · ${language === "ar" ? "موقع دقيق" : "Exact pin"}` : `${listing.area_name}, ${listing.city} · ${isSeat ? t.approxArea : t.pickup}`}
            </span>
          </div>
          {distanceLabel && !isRahman && <div className="juice-meta-line">{distanceLabel}</div>}
          <div className="juice-meta-line">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
            <span>
              {isRahman
                ? formatRahmanServingWindow(listing.start_at, listing.end_at, listing.time_zone, language)
                : formatEventWindow(listing.type, listing.start_at, listing.time_zone, language)}
            </span>
          </div>
          {isRahman ? <div className="juice-meta-line">
            <strong>
              {listing.service_status === "serving"
                ? t.rahmanServing
                : listing.service_status === "full"
                  ? t.rahmanFull
                  : t.rahmanUpcoming}
            </strong>
            {" · "}{listing.expected_walk_in_count ?? 0} {t.expectedWalkIns}
            {" · "}{language === "ar" ? "دخول دون حجز" : "walk-in"}
          </div> : isSeat ? (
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
        {!isRahman && <div className="juice-capacity-row">
          <span className="juice-capacity-avail">
            {isSeat
              ? t.seatsLeft(listing.available_quantity, listing.published_capacity)
              : t.portionsLeft(listing.available_quantity, listing.published_capacity)}
          </span>
          <span className="juice-capacity-pub">{t.publishedCount(listing.published_capacity)}</span>
        </div>}
        {isRahman ? (
          <Link href={`/offers/${encodeURIComponent(listing.id)}`} className="juice-btn-primary">{language === "ar" ? "عرض تفاصيل المائدة" : "View table details"}</Link>
        ) : isOwn ? (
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
  const [reportOpen, setReportOpen] = useState(false);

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
          <button
            type="button"
            className="juice-btn-ghost"
            onClick={() => setReportOpen(true)}
            data-testid="report-listing-btn"
          >
            {language === "ar" ? "إبلاغ عن هذا العرض" : "Report this offer"}
          </button>
        </form>
      </div>
      {reportOpen && (
        <ReportDialog
          language={language}
          targetType="listing"
          listingId={listing.id}
          onClose={() => setReportOpen(false)}
          onSubmitted={onSuccess}
        />
      )}
    </div>
  );
}

export function MyBookingsView({
  bookings,
  language,
  onBrowseOffers,
  onOpenChat,
  onRefresh,
  onToast,
}: {
  bookings: MarketplaceBooking[];
  language: Language;
  onBrowseOffers: () => void;
  onOpenChat: (chatId: string) => void;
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
                        className={`juice-type-badge ${
                          booking.type === "seat"
                            ? "juice-type-seats"
                            : booking.volunteer_role_id || booking.type === "rahman"
                              ? "juice-type-rahman"
                              : "juice-type-meals"
                        }`}
                        style={{ position: "static" }}
                      >
                        {booking.type === "seat"
                          ? t.seat
                          : booking.volunteer_role_id || booking.type === "rahman"
                            ? t.volunteer
                            : t.meal}
                      </span>
                      <strong>
                        {booking.volunteer_role_title
                          ? `${booking.volunteer_role_title}${booking.table_name ? ` · ${booking.table_name}` : ""}`
                          : `${booking.area_name}, ${booking.city}`}
                      </strong>
                    </div>
                    <span className={`juice-status-pill ${statusPillClass(booking.status)}`}>
                      {t.status[booking.status]}
                    </span>
                  </div>

                  <div className="juice-req-meta">
                    {booking.volunteer_shift_start && booking.volunteer_shift_end
                      ? `${formatEventDate(booking.event_date || "", language)} · ${booking.volunteer_shift_start.slice(0, 5)}–${booking.volunteer_shift_end.slice(0, 5)}`
                      : booking.type && booking.time_zone
                        ? formatEventWindow(booking.type, booking.start_at, booking.time_zone, language)
                        : formatDateTime(booking.start_at, booking.time_zone, language)} · {t.requestedLabel}:{" "}
                    {booking.requested_quantity} · {t.heldLabel}: {booking.held_quantity}
                    {booking.counteroffer_quantity !== null
                      ? ` · ${t.counterofferedLabel}: ${booking.counteroffer_quantity}`
                      : ""}
                  </div>
                  <div className="juice-req-meta">
                    {booking.volunteer_role_id
                      ? `${booking.area_name}, ${booking.city}`
                      : `${t.groupLabel}: ${booking.group_adults} ${t.adults}, ${booking.group_children} ${t.children}`}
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
                    {booking.chat_id && (
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-forest"
                        onClick={() => onOpenChat(booking.chat_id as string)}
                      >
                        {t.openChat}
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
                  <BookingRatingControl
                    bookingId={booking.id}
                    ratingEligibleAt={booking.rating_eligible_at}
                    status={booking.status}
                    existingScore={booking.my_rating_score}
                    language={language}
                    onRated={() => void onRefresh()}
                    onToast={onToast}
                  />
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
  onOpenChat,
  onRefresh,
  onToast,
}: {
  inbox: MarketplaceBooking[];
  language: Language;
  onGoPublish: () => void;
  onOpenChat: (chatId: string) => void;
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
            {(() => {
              const sortedInbox = [...inbox].sort((a, b) => {
                const aVol = a.volunteer_role_id ? 1 : 0;
                const bVol = b.volunteer_role_id ? 1 : 0;
                if (aVol !== bVol) return bVol - aVol;
                if (aVol && bVol) {
                  const keyA = `${a.listing_id}:${a.volunteer_shift_start ?? ""}:${a.volunteer_role_title ?? ""}`;
                  const keyB = `${b.listing_id}:${b.volunteer_shift_start ?? ""}:${b.volunteer_role_title ?? ""}`;
                  if (keyA !== keyB) return keyA.localeCompare(keyB);
                }
                return new Date(b.requested_at).getTime() - new Date(a.requested_at).getTime();
              });
              let lastGroupKey = "";
              return sortedInbox.map((booking) => {
                const groupKey = booking.volunteer_role_id
                  ? `${booking.listing_id}:${booking.volunteer_role_id}:${booking.volunteer_shift_start ?? ""}-${booking.volunteer_shift_end ?? ""}`
                  : "";
                const showGroupHeader = Boolean(groupKey) && groupKey !== lastGroupKey;
                if (groupKey) lastGroupKey = groupKey;
                const maxCounter = Math.max(1, booking.held_quantity - 1);
                const counterValue = counterDrafts[booking.id] ?? maxCounter;
                const canCancel =
                  booking.status === "confirmed" &&
                  Boolean(booking.rating_eligible_at) &&
                  new Date() < new Date(booking.rating_eligible_at as string);
                return (
                  <Fragment key={booking.id}>
                    {showGroupHeader && (
                      <div className="rahman-inbox-group-header" data-testid={`inbox-role-group-${booking.volunteer_role_id}`}>
                        <strong>
                          {booking.volunteer_role_title || t.volunteer}
                          {booking.table_name ? ` · ${booking.table_name}` : ""}
                        </strong>
                        <span>
                          {booking.volunteer_shift_start && booking.volunteer_shift_end
                            ? `${booking.volunteer_shift_start.slice(0, 5)}–${booking.volunteer_shift_end.slice(0, 5)}`
                            : ""}
                        </span>
                      </div>
                    )}
                    <div className="juice-req-card" data-testid={`inbox-card-${booking.id}`}>
                      <div className="juice-req-top">
                        <div className="juice-req-heading">
                          <strong className="code-ltr">{booking.requester_public_code}</strong>
                          <span className="juice-req-meta">
                            · {t.profileLabel}: {profileLabel(booking.requester_gender, t)} ·{" "}
                            {profileLabel(booking.requester_profile_status, t)}
                            {booking.requester_score !== null &&
                            booking.requester_score !== undefined &&
                            (booking.requester_review_count ?? 0) > 0
                              ? ` · ★ ${Number(booking.requester_score).toFixed(1)} (${booking.requester_review_count})`
                              : ""}
                          </span>
                        </div>
                        <span className={`juice-status-pill ${statusPillClass(booking.status)}`}>
                          {t.status[booking.status]}
                        </span>
                      </div>

                      <div className="juice-req-meta">
                        {booking.volunteer_role_id
                          ? `${t.volunteer}: ${booking.volunteer_role_title ?? ""} · ${booking.table_name || booking.area_name}`
                          : `${booking.type === "seat" ? t.seat : t.meal} · ${booking.area_name}, ${booking.city}`}{" "}
                        ·{" "}
                        {booking.volunteer_shift_start && booking.volunteer_shift_end
                          ? `${booking.volunteer_shift_start.slice(0, 5)}–${booking.volunteer_shift_end.slice(0, 5)}`
                          : booking.type && booking.time_zone
                            ? formatEventWindow(booking.type, booking.start_at, booking.time_zone, language)
                            : formatDateTime(booking.start_at, booking.time_zone, language)}
                      </div>
                      <div className="juice-req-meta">
                        {t.requestedLabel}: {booking.requested_quantity} · {t.heldLabel}: {booking.held_quantity}
                        {!booking.volunteer_role_id &&
                          ` · ${t.groupLabel}: ${booking.group_adults} ${t.adults}, ${booking.group_children} ${t.children}`}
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
                            {!booking.volunteer_role_id && booking.held_quantity > 1 && (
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
                        {booking.chat_id && (
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-forest"
                            onClick={() => onOpenChat(booking.chat_id as string)}
                          >
                            {t.openChat}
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
                      <BookingRatingControl
                        bookingId={booking.id}
                        ratingEligibleAt={booking.rating_eligible_at}
                        status={booking.status}
                        existingScore={booking.my_rating_score}
                        language={language}
                        onRated={() => void onRefresh()}
                        onToast={onToast}
                      />
                    </div>
                  </Fragment>
                );
              });
            })()}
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

  const [kind, setKind] = useState<"seat" | "meal" | "rahman">("seat");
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
  const [tableName, setTableName] = useState("");
  const [tableDescription, setTableDescription] = useState("");
  const [publicPlaceName, setPublicPlaceName] = useState("");
  const [placeSelected, setPlaceSelected] = useState(false);
  const [exactLatitude, setExactLatitude] = useState<number | null>(null);
  const [exactLongitude, setExactLongitude] = useState<number | null>(null);
  const [expectedWalkInCount, setExpectedWalkInCount] = useState(40);
  const [askForVolunteers, setAskForVolunteers] = useState(false);
  const [volunteerRoleDrafts, setVolunteerRoleDrafts] = useState<
    Array<VolunteerRoleInput & { id: string }>
  >([
    {
      id: "draft-1",
      title: "",
      duties: "",
      shiftStart: "17:30",
      shiftEnd: "19:30",
      slotCapacity: 3,
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const publishErrorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!error) return;
    publishErrorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    publishErrorRef.current?.focus({ preventScroll: true });
  }, [error]);

  function addEmptyRoleDraft() {
    setVolunteerRoleDrafts((prev) => [
      ...prev,
      {
        id: `draft-${Date.now()}-${prev.length + 1}`,
        title: "",
        duties: "",
        shiftStart: "17:30",
        shiftEnd: "19:30",
        slotCapacity: 3,
      },
    ]);
  }

  function applyRoleExample(exampleId: string) {
    const example = VOLUNTEER_ROLE_EXAMPLES.find((item) => item.id === exampleId);
    if (!example) return;
    setVolunteerRoleDrafts((prev) => {
      const emptyIndex = prev.findIndex((draft) => !draft.title.trim() && !draft.duties.trim());
      const filled = {
        id: emptyIndex >= 0 ? prev[emptyIndex].id : `draft-${Date.now()}-${prev.length + 1}`,
        title: example.title[language],
        duties: example.duties[language],
        shiftStart: example.shiftStart,
        shiftEnd: example.shiftEnd,
        slotCapacity: example.slotCapacity,
      };
      if (emptyIndex >= 0) {
        return prev.map((draft, index) => (index === emptyIndex ? filled : draft));
      }
      return [...prev, filled];
    });
  }

  function updateRoleDraft(
    draftId: string,
    patch: Partial<VolunteerRoleInput>,
  ) {
    setVolunteerRoleDrafts((prev) =>
      prev.map((draft) => (draft.id === draftId ? { ...draft, ...patch } : draft)),
    );
  }

  function removeRoleDraft(draftId: string) {
    setVolunteerRoleDrafts((prev) =>
      prev.length <= 1 ? prev : prev.filter((draft) => draft.id !== draftId),
    );
  }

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
    setError("");
    if (!event.currentTarget.reportValidity()) return;
    setSubmitting(true);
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
        if (kind === "rahman") {
          if (!placeSelected || !publicPlaceName.trim() || exactLatitude === null || exactLongitude === null) {
            throw new Error(language === "ar" ? "اختر مكاناً عاماً وحدد الدبوس على الخريطة." : "Choose a public place and set its exact map pin.");
          }
          let volunteerRoles: VolunteerRoleInput[] | undefined;
          if (askForVolunteers) {
            const prepared = volunteerRoleDrafts.map((draft) => ({
              title: draft.title.trim(),
              duties: draft.duties.trim(),
              shiftStart: draft.shiftStart,
              shiftEnd: draft.shiftEnd,
              slotCapacity: draft.slotCapacity,
            }));
            if (
              prepared.length === 0 ||
              prepared.some(
                (role) =>
                  !role.title ||
                  !role.duties ||
                  role.slotCapacity < 1 ||
                  role.shiftEnd <= role.shiftStart,
              )
            ) {
              throw new Error(t.volunteerRoleRequiredError);
            }
            volunteerRoles = prepared;
          }
          const input: RahmanTableInput = {
            ...base,
            tableName: tableName.trim(),
            description: tableDescription.trim(),
            placeName: publicPlaceName.trim(),
            latitude: exactLatitude,
            longitude: exactLongitude,
            expectedWalkInCount,
            ...(volunteerRoles ? { volunteerRoles } : {}),
          };
          await publishRahmanTable(input);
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
      }
      setHouseholdDetails("");
      setDescription("");
      setFoodDetails("");
      setDietaryDetails("");
      setAllergens("");
      setTableName("");
      setTableDescription("");
      setAskForVolunteers(false);
      setVolunteerRoleDrafts([
        {
          id: `draft-${Date.now()}`,
          title: "",
          duties: "",
          shiftStart: "17:30",
          shiftEnd: "19:30",
          slotCapacity: 3,
        },
      ]);
      await onRefresh();
      onToast(t.publishedToast);
    } catch (caught) {
      setError(
        caught instanceof ApiError
          ? caught.code === "sunset_unavailable"
            ? t.sunsetUnavailable
            : caught.message
          : caught instanceof Error ? caught.message : t.actionError,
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
      : kind === "rahman" ? tableName.trim() || publicPlaceName || (language === "ar" ? "مائدة رحمن" : "Rahman table")
        : foodDetails.trim() || `${t.meal} · ${areaName || "Moqattam"}`;
  const previewSchedule =
    kind === "seat"
      ? formatEventDate(eventDate, language)
      : kind === "rahman" ? formatEventDate(eventDate, language)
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
        <form
          className="juice-panel"
          onSubmit={handlePublish}
          noValidate
          onInvalidCapture={(event) => {
            const target = event.target as HTMLInputElement | HTMLTextAreaElement;
            setError(
              kind === "seat" &&
                (target.id === "pub-household" || target.id === "pub-desc")
                ? t.seatRequiredFields
                : t.requiredFields,
            );
          }}
        >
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
            <button
              type="button"
              className={`juice-chip${kind === "rahman" ? " active" : ""}`}
              onClick={() => { setKind("rahman"); setLocationMode("manual"); }}
            >
              <span className="juice-chip-dot" style={{ background: "var(--forest)" }} />
              <span>{language === "ar" ? "مائدة رحمن عامة" : "Public Rahman table"}</span>
            </button>
          </div>

          {error && (
            <div
              ref={publishErrorRef}
              className="form-error"
              role="alert"
              tabIndex={-1}
              style={{ marginBottom: 16 }}
            >
              {error}
            </div>
          )}

          <div className="juice-location-box">
            <div className="juice-location-header">
              <div>
                <div className="juice-location-title">{kind === "rahman" ? (language === "ar" ? "المكان العام الدقيق" : "Exact public place") : t.locationSectionTitle}</div>
                <p className="juice-location-hint">{kind === "rahman" ? (language === "ar" ? "ستظهر هذه النقطة الدقيقة للجميع. استخدم مكاناً عاماً مثل مسجد أو مركز مجتمعي." : "This exact pin is public. Select a public place such as a mosque or community center.") : t.locationPrivacyHint}</p>
              </div>
              {kind !== "rahman" && <div className="juice-location-mode-toggle" role="group" aria-label={t.locationSectionTitle}>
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
              </div>}
            </div>

            {kind === "rahman" ? <GeocodedRahmanPlacePicker
              language={language}
              onClear={() => {
                setPlaceSelected(false);
                setExactLatitude(null);
                setExactLongitude(null);
              }}
              onPlace={(place) => {
                setPlaceSelected(true);
                setPublicPlaceName(place.name);
                setAreaName(place.area || place.city);
                setCity(place.city);
                setCountryCode(place.countryCode.toUpperCase());
                setAreaPlaceId(place.placeId);
                setExactLatitude(place.latitude);
                setExactLongitude(place.longitude);
              }}
              onPin={(latitude, longitude) => { setExactLatitude(latitude); setExactLongitude(longitude); }}
            /> : locationMode === "location" && (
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

            {kind !== "rahman" && locationStatus && (
              <div className="juice-location-status" role="status">
                {locationStatus}
              </div>
            )}
            {kind !== "rahman" && locationError && (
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
            {kind === "rahman" && <div className="juice-form-field rahman-public-place-field">
              <label htmlFor="pub-place">{language === "ar" ? "اسم المكان العام" : "Public place name"}</label>
              <input id="pub-place" required value={publicPlaceName} onChange={(event) => { setPublicPlaceName(event.target.value); }} placeholder={language === "ar" ? "يُملأ من العنوان المحدد أو أدخل اسم المعلم العام" : "Filled from your selected address, or enter a landmark name"} />
            </div>}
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
            ) : kind === "seat" ? (
              <p className="juice-sunset-hint">
                {t.seatSunsetHint}{" "}
                <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                  {t.sunsetAttribution}
                </a>
              </p>
            ) : <p className="juice-sunset-hint">{t.rahmanScheduleHint}</p>}
          </section>

          {kind !== "rahman" && <div className="juice-inline-fields juice-publish-capacity">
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
          </div>}

          {kind === "rahman" && <div className="rahman-publish-fields">
            <div className="juice-form-field"><label htmlFor="rahman-table-name">{language === "ar" ? "اسم المائدة" : "Table name"}</label><input id="rahman-table-name" required maxLength={100} value={tableName} onChange={(event) => setTableName(event.target.value)} /></div>
            <div className="juice-form-field"><label htmlFor="rahman-count">{language === "ar" ? "العدد المتوقع للزوار" : "Expected walk-in count"}</label><input id="rahman-count" type="number" min={1} max={10000} required value={expectedWalkInCount} onChange={(event) => setExpectedWalkInCount(Math.min(10000, Math.max(1, Number(event.target.value) || 1)))} /></div>
            <div className="juice-form-field">
              <div className="juice-field-heading-row">
                <label htmlFor="rahman-description">{language === "ar" ? "وصف المائدة" : "Table description"}</label>
                <button
                  className="juice-example-button"
                  type="button"
                  aria-controls="rahman-description"
                  onClick={() => setTableDescription(t.tableDescriptionExampleContent)}
                >
                  {t.useExample}
                </button>
              </div>
              <textarea
                id="rahman-description"
                className="juice-publish-textarea"
                rows={4}
                maxLength={2000}
                required
                placeholder={t.tableDescriptionExample}
                value={tableDescription}
                onChange={(event) => setTableDescription(event.target.value)}
              />
            </div>

            <section className="rahman-publish-volunteers" aria-label={t.askForVolunteers}>
              <label className="rahman-confirm-check">
                <input
                  type="checkbox"
                  checked={askForVolunteers}
                  onChange={(event) => setAskForVolunteers(event.target.checked)}
                />
                <span>
                  <strong>{t.askForVolunteers}</strong>
                  <small className="rahman-publish-volunteers-hint">{t.askForVolunteersHint}</small>
                </span>
              </label>

              {askForVolunteers && (
                <div className="rahman-publish-volunteers-body" data-testid="publish-volunteer-roles-builder">
                  <div className="rahman-role-examples">
                    <span className="rahman-role-examples-label">{t.volunteerExamplesLabel}:</span>
                    <div className="rahman-role-example-chips">
                      {VOLUNTEER_ROLE_EXAMPLES.map((example) => (
                        <button
                          key={example.id}
                          type="button"
                          className="juice-example-button"
                          onClick={() => applyRoleExample(example.id)}
                        >
                          {example.title[language]}
                        </button>
                      ))}
                    </div>
                  </div>

                  {volunteerRoleDrafts.map((draft, index) => (
                    <div key={draft.id} className="rahman-role-draft">
                      <div className="juice-req-top">
                        <strong>
                          {t.volunteer} #{index + 1}
                        </strong>
                        {volunteerRoleDrafts.length > 1 && (
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-outline"
                            onClick={() => removeRoleDraft(draft.id)}
                          >
                            {t.removeVolunteerRole}
                          </button>
                        )}
                      </div>
                      <div className="juice-inline-fields">
                        <div className="juice-form-field">
                          <label htmlFor={`pub-vol-title-${draft.id}`}>{t.roleTitleLabel}</label>
                          <input
                            id={`pub-vol-title-${draft.id}`}
                            type="text"
                            required
                            maxLength={100}
                            placeholder={t.roleTitlePlaceholder}
                            value={draft.title}
                            onChange={(event) =>
                              updateRoleDraft(draft.id, { title: event.target.value })
                            }
                          />
                        </div>
                        <div className="juice-form-field">
                          <label htmlFor={`pub-vol-slots-${draft.id}`}>{t.roleSlotsLabel}</label>
                          <input
                            id={`pub-vol-slots-${draft.id}`}
                            type="number"
                            required
                            min={1}
                            max={100}
                            value={draft.slotCapacity}
                            onChange={(event) =>
                              updateRoleDraft(draft.id, {
                                slotCapacity: Math.min(
                                  100,
                                  Math.max(1, Number(event.target.value) || 1),
                                ),
                              })
                            }
                          />
                        </div>
                      </div>
                      <div className="juice-inline-fields">
                        <div className="juice-form-field">
                          <label htmlFor={`pub-vol-start-${draft.id}`}>{t.shiftStartLabel}</label>
                          <input
                            id={`pub-vol-start-${draft.id}`}
                            type="time"
                            required
                            value={draft.shiftStart}
                            onChange={(event) =>
                              updateRoleDraft(draft.id, { shiftStart: event.target.value })
                            }
                          />
                        </div>
                        <div className="juice-form-field">
                          <label htmlFor={`pub-vol-end-${draft.id}`}>{t.shiftEndLabel}</label>
                          <input
                            id={`pub-vol-end-${draft.id}`}
                            type="time"
                            required
                            value={draft.shiftEnd}
                            onChange={(event) =>
                              updateRoleDraft(draft.id, { shiftEnd: event.target.value })
                            }
                          />
                        </div>
                      </div>
                      <div className="juice-form-field" style={{ marginBottom: 0 }}>
                        <label htmlFor={`pub-vol-duties-${draft.id}`}>{t.roleDutiesLabel}</label>
                        <textarea
                          id={`pub-vol-duties-${draft.id}`}
                          rows={2}
                          required
                          maxLength={1000}
                          placeholder={t.roleDutiesPlaceholder}
                          value={draft.duties}
                          onChange={(event) =>
                            updateRoleDraft(draft.id, { duties: event.target.value })
                          }
                        />
                      </div>
                    </div>
                  ))}

                  {volunteerRoleDrafts.length < 12 && (
                    <button
                      type="button"
                      className="juice-btn-secondary"
                      onClick={addEmptyRoleDraft}
                    >
                      {t.addVolunteerRole}
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>}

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
          ) : kind === "meal" ? (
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
          ) : null}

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
                    className={`juice-type-badge ${kind === "seat" ? "juice-type-seats" : kind === "rahman" ? "juice-type-rahman" : "juice-type-meals"}`}
                    style={{ position: "static" }}
                  >
                    {kind === "seat" ? t.seat : kind === "rahman" ? t.rahman : t.meal}
                  </span>
                  <span className="code-ltr" style={{ fontSize: 13, color: "var(--forest)" }}>
                    {hostPublicCode}
                  </span>
                </div>
                <h3 className="juice-offer-title">{previewTitle}</h3>
                <div className="juice-offer-meta">
                  <span>
                    {kind === "rahman" ? `${publicPlaceName || (language === "ar" ? "مكان عام" : "Public place")}${areaName ? `, ${areaName}` : ""}${city ? `, ${city}` : ""} · ${language === "ar" ? "موقع دقيق" : "Exact pin"}` : `${areaName || "Moqattam"}, ${city || "Cairo"} · ${kind === "seat" ? t.approxArea : t.pickup}`}
                  </span>
                  <span>{previewSchedule}</span>
                  {kind === "rahman" && askForVolunteers && (
                    <span className="rahman-volunteer-pill">
                      {language === "ar"
                        ? `متطوعون مطلوبون · ${volunteerRoleDrafts.reduce((sum, item) => sum + item.slotCapacity, 0)} مقاعد (${volunteerRoleDrafts.length} أدوار)`
                        : `Volunteers needed · ${volunteerRoleDrafts.reduce((sum, item) => sum + item.slotCapacity, 0)} slots (${volunteerRoleDrafts.length} roles)`}
                    </span>
                  )}
                </div>
                {kind === "rahman" && (
                  exactLatitude !== null && exactLongitude !== null ? (
                    <div className="rahman-preview-map-wrap">
                      <RahmanPinMap
                        latitude={exactLatitude}
                        longitude={exactLongitude}
                        interactive={false}
                        zoom={15}
                        className="rahman-preview-map"
                        ariaLabel={language === "ar" ? "معاينة الدبوس الدقيق على الخريطة" : "Exact pin map preview"}
                      />
                    </div>
                  ) : (
                    <p className="rahman-preview-pin-empty">
                      {language === "ar"
                        ? "حدد موقع المائدة أعلاه لعرض الدبوس الدقيق هنا."
                        : "Select a location to preview the exact pin on the map."}
                    </p>
                  )
                )}
                {kind !== "rahman" && <div className="juice-capacity-row">
                  <span className="juice-capacity-avail">
                    {kind === "seat"
                      ? t.seatsLeft(capacity, capacity)
                      : t.portionsLeft(capacity, capacity)}
                  </span>
                  <span className="juice-capacity-pub">{t.publishedCount(capacity)}</span>
                </div>}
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
                        {listing.type === "seat" ? t.seat : listing.type === "rahman" ? t.rahman : t.meal} · {listing.area_name}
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
                      {listing.type === "rahman"
                        ? formatRahmanServingWindow(listing.start_at, listing.end_at, listing.time_zone, language)
                        : formatEventWindow(listing.type, listing.start_at, listing.time_zone, language)}
                    </div>
                    {listing.type === "rahman" ? <div className="juice-req-meta">{listing.public_place_name} · {listing.expected_walk_in_count ?? 0} {language === "ar" ? "زائر متوقع" : "expected walk-ins"}</div> : <div className="juice-req-meta">
                      {t.availableShort}: {listing.available_quantity} · {t.publishedShort}:{" "}
                      {listing.published_capacity}
                    </div>}

                    {listing.type === "rahman" ? (
                      <div className="juice-req-actions">
                        <Link className="juice-btn-sm juice-btn-sm-outline" href={`/offers/${encodeURIComponent(listing.id)}`}>{language === "ar" ? "إدارة حالة التقديم" : "Manage serving status"}</Link>
                      </div>
                    ) : listing.status === "published" && editingId === listing.id ? (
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
