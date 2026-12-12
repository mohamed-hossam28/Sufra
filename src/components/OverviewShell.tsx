import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useClerk } from "@clerk/react";
import { Lottie } from "lottie-react";
import { Link, Redirect, useLocation } from "wouter";
import type { AccountSnapshot } from "../lib/account";
import { ApiError, fetchHealth, getAccount } from "../lib/api";
import sunAnimation from "../assets/sun-appears-then-sets.json";

export type OverviewView = "explore" | "requests" | "chat" | "publish" | "review";
type OfferType = "seats" | "meals" | "rahman";
type FilterType = "all" | OfferType;
type Language = "en" | "ar";

interface OverviewShellProps {
  language: Language;
  setLanguage: (language: Language) => void;
  activeView: OverviewView;
  basePath: string;
}

const VIEW_PATHS: Record<OverviewView, string> = {
  explore: "/overview",
  requests: "/requests",
  chat: "/messages",
  publish: "/publish",
  review: "/review",
};

const AREAS = [
  {
    id: "nasr",
    nameEn: "Nasr City",
    nameAr: "مدينة نصر",
    fullEn: "Nasr City, Cairo, Egypt",
    fullAr: "مدينة نصر، القاهرة، مصر",
    cityEn: "Cairo, Egypt",
    cityAr: "القاهرة، مصر",
  },
  {
    id: "moqattam",
    nameEn: "Moqattam",
    nameAr: "المقطم",
    fullEn: "Moqattam, Cairo, Egypt",
    fullAr: "المقطم، القاهرة، مصر",
    cityEn: "Cairo, Egypt",
    cityAr: "القاهرة، مصر",
  },
  {
    id: "helio",
    nameEn: "Heliopolis",
    nameAr: "مصر الجديدة",
    fullEn: "Heliopolis, Cairo, Egypt",
    fullAr: "مصر الجديدة، القاهرة، مصر",
    cityEn: "Cairo, Egypt",
    cityAr: "القاهرة، مصر",
  },
] as const;

const i18n = {
  en: {
    nav_explore: "Explore",
    nav_requests: "Requests",
    nav_chat: "Messages",
    nav_publish: "Publish offer",
    nav_review: "Review queue",
    nav_account: "Account",
    sign_out: "Sign out",
    published_totals: "Published today",
    pub_seats: "3 seats",
    pub_meals: "5 meals",
    pub_tables: "1 table",
    verified_guest: "Verified",
    paused_guest: "Paused",
    use_location: "Use my location",
    date_today: "14 Ramadan",
    search_aria: "Search area",
    preview_pill: "Early preview · Synthetic listings",
    explore_title_prefix: "Iftar offers near",
    filter_all: "All offers",
    type_seats: "Iftar seats",
    type_meals: "Extra meals",
    type_rahman: "Rahman tables",
    type_rahman_singular: "Rahman table",
    view_list: "List",
    view_map: "Map",
    card1_title: "Family Iftar in Moqattam",
    card1_area: "Moqattam · Approx. area",
    card1_time: "6:05 PM · Families & solo",
    card1_pub: "3 published",
    card2_title: "Al-Reef Grill Extra Meals",
    card2_area: "Nasr City · Pickup",
    card2_time: "5:30 – 6:15 PM · Nut-free",
    card2_pub: "5 published",
    card3_title: "Al-Noor Mosque Table",
    card3_area: "Abbas El-Akkad · Exact pin",
    card3_time: "6:05 PM · Walk-in open",
    card3_avail: "2 setup shifts left",
    card3_pub: "1 table",
    act_request_seats: "Request seats",
    act_request_meals: "Request meals",
    act_volunteer: "Apply to volunteer",
    pin_seats: "Moqattam · 2 seats",
    pin_meals: "Nasr City · 5 meals",
    pin_rahman: "Al-Noor Table · Exact pin",
    map_legend_approx: "Shaded approximate areas for seats & meals · Exact pin for Rahman tables",
    empty_title: "No offers match this area or filter",
    empty_desc: "Try clearing your search or switching back to all offers near Cairo.",
    empty_reset: "Reset filters",
    requests_title: "Requests & bookings",
    my_requests: "My requests",
    host_inbox: "Host inbox",
    st_confirmed: "Confirmed",
    st_counter: "Counteroffer",
    st_pending: "Pending",
    st_declined: "Declined",
    st_open: "Open",
    req1_meta: "1 seat · Host #2104 · 6:05 PM",
    req2_meta: "Requested 3 → Offered 2 portions · Expires 5:15 PM",
    host_req_meta: "Requested 1 seat · Family Iftar in Moqattam",
    act_open_chat: "Open private chat",
    act_accept_two: "Accept 2",
    act_accept: "Accept",
    act_decline: "Decline",
    act_offer_fewer: "Offer fewer",
    chat_title: "Private messages",
    act_share_addr: "Share address",
    act_report: "Report",
    act_report_listing: "Report listing",
    chat_m1: "Ahlan! Your seat is confirmed for 6:05 PM.",
    chat_m2: "Thank you so much! I will be on time.",
    chat_ph: "Write a message...",
    act_send: "Send",
    shared_addr_label: "Shared address:",
    shared_addr_value: "14 Street 9, Middle Plateau, Moqattam, Apt 3",
    publish_title: "Publish an offer",
    lbl_title: "Offer title",
    lbl_area: "Approximate area",
    lbl_qty: "Total seats / portions",
    act_publish: "Publish offer",
    guest_preview: "Guest preview",
    available_suffix: "available",
    review_title: "Reports & review queue",
    rep_item: "Reported listing · Extra meals #882",
    rep_reason: "Reason: Pickup window passed · Reporter identity hidden",
    act_dismiss: "Dismiss",
    act_hide: "Hide listing",
    act_reactivate: "Reactivate",
    select_qty: "Select quantity",
    act_confirm_req: "Send request",
    loading_title: "Setting the table…",
    loading_desc: "Loading your Sufra overview and nearby Ramadan listings.",
    error_title: "We could not load your Sufra overview",
    error_desc: "The server took too long to respond or encountered a temporary issue. Please try again.",
    retry: "Try again",
    recovery_title: "Account recovery needed",
    recovery_desc: "We could not safely connect this account to its existing Sufra profile. Please use account recovery to continue.",
    recovery_action: "Open account recovery",
    unverified_title: "Verify your email to continue",
    unverified_desc: "Finish verifying your email address to browse seat and meal offers, or explore public Rahman tables right away.",
    unverified_action: "Continue email verification",
    browse_rahman_action: "Browse public Rahman tables",
    incomplete_banner_title: "Complete your profile to participate",
    incomplete_banner_desc: "You can browse nearby seat and meal offers now. Confirm 18+, gender, and status before requesting, volunteering, or publishing.",
    incomplete_banner_cta: "Complete profile",
    stopped_banner_title: "Your account is paused",
    stopped_banner_desc: "You can still browse offers and read existing reservation chats. New requests and publishing are paused.",
    stopped_banner_cta: "Review account status",
    toast_stopped: "Your account is paused — open Account to request an access review",
    toast_location: "Location set to Nasr City, Cairo",
    toast_req_sent: "Request sent — published totals unchanged",
    toast_counter_accepted: "Counteroffer accepted",
    toast_counter_declined: "Counteroffer declined",
    toast_host_accepted: "Accepted request — private chat unlocked",
    toast_host_fewer: "Counteroffer sent to guest",
    toast_host_declined: "Request declined",
    toast_addr_shared: "Address shared in private chat",
    toast_published: "Offer published to preview",
    toast_review: "Review action applied",
    toast_report: "Report submitted privately",
    lang_label: "العربية",
    lang_aria: "Switch language to Arabic",
    close: "Close",
    logo_alt: "Sufra سُفرة — Iftar Horizon",
  },
  ar: {
    nav_explore: "استكشف",
    nav_requests: "الطلبات",
    nav_chat: "الرسائل",
    nav_publish: "انشر عرضاً",
    nav_review: "المراجعة",
    nav_account: "الحساب",
    sign_out: "تسجيل الخروج",
    published_totals: "المنشور اليوم",
    pub_seats: "٣ مقاعد",
    pub_meals: "٥ وجبات",
    pub_tables: "١ مائدة",
    verified_guest: "موثّق",
    paused_guest: "متوقف مؤقتاً",
    use_location: "استخدم موقعي",
    date_today: "١٤ رمضان",
    search_aria: "ابحث عن منطقة",
    preview_pill: "معاينة مبكرة · عروض تجريبية",
    explore_title_prefix: "عروض الإفطار بالقرب من",
    filter_all: "كل العروض",
    type_seats: "مقاعد إفطار",
    type_meals: "وجبات إضافية",
    type_rahman: "موائد الرحمن",
    type_rahman_singular: "مائدة رحمن",
    view_list: "قائمة",
    view_map: "خريطة",
    card1_title: "إفطار عائلي في المقطم",
    card1_area: "المقطم · منطقة تقريبية",
    card1_time: "٦:٠٥ مساءً · عائلات وأفراد",
    card1_pub: "٣ منشورة",
    card2_title: "وجبات إضافية من مشويات الريف",
    card2_area: "مدينة نصر · استلام",
    card2_time: "٥:٣٠ – ٦:١٥ مساءً · خالٍ من المكسرات",
    card2_pub: "٥ منشورة",
    card3_title: "مائدة مسجد النور",
    card3_area: "عباس العقاد · موقع دقيق",
    card3_time: "٦:٠٥ مساءً · الدخول متاح للجميع",
    card3_avail: "متبقي ورديتان للتجهيز",
    card3_pub: "١ مائدة",
    act_request_seats: "اطلب مقاعد",
    act_request_meals: "اطلب وجبات",
    act_volunteer: "تقدّم للتطوع",
    pin_seats: "المقطم · مقعدان",
    pin_meals: "مدينة نصر · ٥ وجبات",
    pin_rahman: "مائدة النور · موقع دقيق",
    map_legend_approx: "مناطق تقريبية للمقاعد والوجبات · دبوس دقيق لموائد الرحمن",
    empty_title: "لا توجد عروض مطابقة لهذه المنطقة أو التصفية",
    empty_desc: "جرّب مسح البحث أو العودة إلى جميع العروض القريبة من القاهرة.",
    empty_reset: "إعادة ضبط التصفية",
    requests_title: "الطلبات والحجوزات",
    my_requests: "طلباتي",
    host_inbox: "صندوق المضيف",
    st_confirmed: "مؤكّد",
    st_counter: "عرض بديل",
    st_pending: "قيد الانتظار",
    st_declined: "مرفوض",
    st_open: "مفتوح",
    req1_meta: "مقعد واحد · المضيف #2104 · ٦:٠٥ مساءً",
    req2_meta: "طلبت ٣ ← عرض المضيف وجبتين · ينتهي ٥:١٥ مساءً",
    host_req_meta: "طلب مقعداً واحداً · إفطار عائلي في المقطم",
    act_open_chat: "افتح المحادثة الخاصة",
    act_accept_two: "قبول ٢",
    act_accept: "قبول",
    act_decline: "رفض",
    act_offer_fewer: "عرض عدد أقل",
    chat_title: "الرسائل الخاصة",
    act_share_addr: "مشاركة العنوان",
    act_report: "إبلاغ",
    act_report_listing: "الإبلاغ عن العرض",
    chat_m1: "أهلاً بك! تم تأكيد مقعدك للساعة ٦:٠٥ مساءً.",
    chat_m2: "شكراً جزيلاً، سأصل في الموعد.",
    chat_ph: "اكتب رسالة...",
    act_send: "إرسال",
    shared_addr_label: "العنوان المشترك:",
    shared_addr_value: "شارع ٩، الهضبة الوسطى، المقطم، عمارة ١٤ الدور الثالث",
    publish_title: "انشر عرضاً جديداً",
    lbl_title: "عنوان العرض",
    lbl_area: "المنطقة التقريبية",
    lbl_qty: "إجمالي المقاعد / الوجبات",
    act_publish: "نشر العرض",
    guest_preview: "معاينة الضيف",
    available_suffix: "متاح",
    review_title: "البلاغات والمراجعة",
    rep_item: "عرض مُبلّغ عنه · وجبات إضافية #882",
    rep_reason: "السبب: انتهى وقت الاستلام · هوية المُبلّغ مخفية",
    act_dismiss: "تجاهل",
    act_hide: "إخفاء العرض",
    act_reactivate: "إعادة التفعيل",
    select_qty: "اختر العدد",
    act_confirm_req: "إرسال الطلب",
    loading_title: "نجهّز المائدة…",
    loading_desc: "جارٍ تحميل نظرة عامة على سُفرة وعروض رمضان القريبة.",
    error_title: "تعذر تحميل نظرة عامة على سُفرة",
    error_desc: "استغرق الخادم وقتاً أطول أو حدث خطأ مؤقت. يرجى المحاولة مرة أخرى.",
    retry: "حاول مجدداً",
    recovery_title: "الحساب بحاجة إلى استرداد",
    recovery_desc: "لم نتمكن من ربط هذا الحساب بأمان بملف سُفرة الحالي. استخدم استرداد الحساب للمتابعة.",
    recovery_action: "بدء استرداد الحساب",
    unverified_title: "تحقق من بريدك الإلكتروني للمتابعة",
    unverified_desc: "أكمل التحقق من بريدك الإلكتروني لتصفح مقاعد الإفطار والوجبات، أو تصفح موائد الرحمن العامة الآن.",
    unverified_action: "متابعة التحقق من البريد",
    browse_rahman_action: "تصفح موائد الرحمن العامة",
    incomplete_banner_title: "أكمل ملفك الشخصي للمشاركة",
    incomplete_banner_desc: "يمكنك تصفح عروض المقاعد والوجبات الآن. أكّد العمر (+18) والنوع والحالة قبل الطلب أو التطوع أو النشر.",
    incomplete_banner_cta: "إكمال الملف",
    stopped_banner_title: "حسابك متوقف مؤقتاً",
    stopped_banner_desc: "لا يزال بإمكانك تصفح العروض وقراءة محادثاتك الحالية. الطلبات الجديدة والنشر متوقفة مؤقتاً.",
    stopped_banner_cta: "مراجعة حالة الحساب",
    toast_stopped: "حسابك متوقف مؤقتاً — افتح الحساب لطلب مراجعة الوصول",
    toast_location: "تم تحديث الموقع إلى مدينة نصر، القاهرة",
    toast_req_sent: "تم إرسال طلبك بنجاح — الإجمالي المنشور ثابت",
    toast_counter_accepted: "تم قبول العرض البديل",
    toast_counter_declined: "تم رفض العرض البديل",
    toast_host_accepted: "تم قبول الطلب — فُتحت المحادثة الخاصة",
    toast_host_fewer: "تم إرسال عرض بعدد أقل للضيف",
    toast_host_declined: "تم رفض الطلب",
    toast_addr_shared: "تمت مشاركة العنوان داخل المحادثة",
    toast_published: "تم نشر العرض في المعاينة",
    toast_review: "تم تحديث حالة البلاغ",
    toast_report: "تم إرسال البلاغ بسرية",
    lang_label: "English",
    lang_aria: "Switch language to English",
    close: "إغلاق",
    logo_alt: "سُفرة Sufra — أفق الإفطار",
  },
} as const;

const OVERVIEW_INTRO_KEY = "sufra.overviewIntroPlayed";

function shouldPlayOpeningAnimation(): boolean {
  if (typeof window === "undefined") return false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  try {
    return window.sessionStorage.getItem(OVERVIEW_INTRO_KEY) !== "1";
  } catch {
    return true;
  }
}

export function OverviewShell({
  language,
  setLanguage,
  activeView,
  basePath,
}: OverviewShellProps) {
  const t = i18n[language];
  const isAr = language === "ar";
  const [, navigate] = useLocation();
  const { signOut } = useClerk();

  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [introPlaying, setIntroPlaying] = useState<boolean>(shouldPlayOpeningAnimation);

  const [selectedAreaId, setSelectedAreaId] = useState<(typeof AREAS)[number]["id"]>("nasr");
  const [areaQuery, setAreaQuery] = useState("");
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [filter, setFilter] = useState<FilterType>("all");
  const [exploreMode, setExploreMode] = useState<"list" | "map">("list");

  const [seatsAvail, setSeatsAvail] = useState(2);
  const [mealsAvail, setMealsAvail] = useState(5);
  const [drawerOffer, setDrawerOffer] = useState<OfferType | null>(null);
  const [qty, setQty] = useState(1);

  const [counterStatus, setCounterStatus] = useState<"counter" | "confirmed" | "declined">("counter");
  const [hostInboxStatus, setHostInboxStatus] = useState<"pending" | "confirmed" | "counter" | "declined">("pending");
  const [addressShared, setAddressShared] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [extraMessages, setExtraMessages] = useState<string[]>([]);

  const [pubType, setPubType] = useState<OfferType>("seats");
  const [pubTitle, setPubTitle] = useState("Family Iftar in Moqattam");
  const [pubArea, setPubArea] = useState("Moqattam, Cairo");
  const [pubQty, setPubQty] = useState("3");

  const [reviewStatus, setReviewStatus] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const searchGroupRef = useRef<HTMLDivElement | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const loadData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    let cancelled = false;
    let timedOut = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 12_000);
    Promise.all([fetchHealth(controller.signal), getAccount()])
      .then(([, accountResult]) => {
        if (!cancelled) setSnapshot(accountResult);
      })
      .catch((caught) => {
        if (cancelled) return;
        if (timedOut) {
          setLoadError(new ApiError("Timed out", 504, "timeout"));
        } else {
          setLoadError(caught);
        }
      })
      .finally(() => {
        window.clearTimeout(timeout);
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, []);

  useEffect(() => {
    return loadData();
  }, [loadData]);

  useEffect(() => {
    if (!introPlaying) return;
    try {
      window.sessionStorage.setItem(OVERVIEW_INTRO_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
    // sun-appears-then-sets.json is 114 frames at 30 fps (3.8s).
    const fallbackTimer = window.setTimeout(() => setIntroPlaying(false), 4200);
    return () => window.clearTimeout(fallbackTimer);
  }, [introPlaying]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (searchGroupRef.current && !searchGroupRef.current.contains(event.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerOffer(null);
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const selectedArea = useMemo(
    () => AREAS.find((area) => area.id === selectedAreaId) ?? AREAS[0],
    [selectedAreaId],
  );

  const areaDisplayValue = areaQuery !== ""
    ? areaQuery
    : isAr
      ? selectedArea.fullAr
      : selectedArea.fullEn;

  const offers = useMemo(
    () => [
      {
        id: "seats" as const,
        type: "seats" as const,
        image: "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/0.jpg",
        imageAlt: isAr
          ? "طبق إفطار منزلي دافئ مع التمر والأطباق الجانبية"
          : "Woman holding a cream platter heaped with dates and small serving dishes in a warmly lit room",
        badge: t.type_seats,
        title: t.card1_title,
        area: t.card1_area,
        time: t.card1_time,
        avail: isAr ? `متبقي ${seatsAvail} من ٣ مقاعد` : `${seatsAvail} of 3 seats left`,
        pub: t.card1_pub,
        action: t.act_request_seats,
        maxQty: Math.max(1, seatsAvail),
        keywords: "moqattam cairo nasr city المقطم القاهرة مدينة نصر family iftar seats إفطار عائلي مقاعد",
      },
      {
        id: "meals" as const,
        type: "meals" as const,
        image: "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/1.jpg",
        imageAlt: isAr
          ? "أطباق أرز بالزعفران ومشويات جاهزة للمشاركة"
          : "Overhead view of hands spooning orange saffron rice onto a brass platter of grilled meats",
        badge: t.type_meals,
        title: t.card2_title,
        area: t.card2_area,
        time: t.card2_time,
        avail: isAr ? `متبقي ${mealsAvail} من ٥ وجبات` : `${mealsAvail} of 5 portions left`,
        pub: t.card2_pub,
        action: t.act_request_meals,
        maxQty: Math.max(1, Math.min(3, mealsAvail)),
        keywords: "nasr city cairo heliopolis مدينة نصر القاهرة مصر الجديدة al-reef grill extra meals وجبات إضافية مشويات",
      },
      {
        id: "rahman" as const,
        type: "rahman" as const,
        image: "https://tryjuice.ai/api/photos/6399b3e0-10b5-4a61-a94b-927629ac1b99/2.jpg",
        imageAlt: isAr
          ? "متطوعان يقدمان الطعام الساخن في مائدة رحمن"
          : "Two volunteers ladling warm food from a large metal pot at an outdoor Rahman table",
        badge: t.type_rahman_singular,
        title: t.card3_title,
        area: t.card3_area,
        time: t.card3_time,
        avail: t.card3_avail,
        pub: t.card3_pub,
        action: t.act_volunteer,
        maxQty: 2,
        keywords: "nasr city abbas el-akkad cairo heliopolis مدينة نصر عباس العقاد القاهرة مصر الجديدة al-noor mosque rahman table مائدة رحمن النور",
      },
    ],
    [isAr, mealsAvail, seatsAvail, t],
  );

  const visibleOffers = useMemo(() => {
    const normalizedQuery = areaQuery.trim().toLowerCase();
    return offers.filter((offer) => {
      if (filter !== "all" && offer.type !== filter) return false;
      if (!normalizedQuery) return true;
      return (
        offer.title.toLowerCase().includes(normalizedQuery) ||
        offer.area.toLowerCase().includes(normalizedQuery) ||
        offer.keywords.includes(normalizedQuery)
      );
    });
  }, [areaQuery, filter, offers]);

  const activeDrawerItem = useMemo(
    () => (drawerOffer ? offers.find((item) => item.id === drawerOffer) ?? null : null),
    [drawerOffer, offers],
  );

  const toggleLanguage = () => setLanguage(language === "en" ? "ar" : "en");

  const goToView = (view: OverviewView) => {
    navigate(VIEW_PATHS[view]);
  };

  const openDrawer = (offerId: OfferType) => {
    if (snapshot?.state === "profile_incomplete") {
      navigate(`/profile?returnTo=${encodeURIComponent(VIEW_PATHS[activeView])}`);
      return;
    }
    if (snapshot && snapshot.state !== "unverified" && snapshot.account.accountStatus === "stopped") {
      showToast(t.toast_stopped);
      return;
    }
    setDrawerOffer(offerId);
    setQty(1);
  };

  const submitOfferRequest = () => {
    if (drawerOffer === "seats" && seatsAvail > 0) {
      setSeatsAvail((prev) => Math.max(0, prev - qty));
    } else if (drawerOffer === "meals" && mealsAvail > 0) {
      setMealsAvail((prev) => Math.max(0, prev - qty));
    }
    setDrawerOffer(null);
    showToast(t.toast_req_sent);
  };

  const handleChatSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    setExtraMessages((prev) => [...prev, trimmed]);
    setChatInput("");
  };

  if (loading || introPlaying) {
    return (
      <div className="juice-state-page juice-loading-screen" data-testid="overview-loading">
        <main className="juice-state-main juice-loading-main" aria-live="polite" aria-busy="true">
          <section className="juice-loading-stage">
            <h1 className="sr-only">{t.loading_title}</h1>
            <Lottie
              className="juice-loading-animation"
              src={sunAnimation}
              autoplay
              loop={!introPlaying}
              subscriptions={
                introPlaying
                  ? {
                      complete: () => setIntroPlaying(false),
                    }
                  : undefined
              }
              aria-hidden="true"
            />
          </section>
        </main>
      </div>
    );
  }

  if (loadError) {
    const needsRecovery = loadError instanceof ApiError && loadError.code === "account_recovery_required";
    return (
      <div className="juice-state-page" data-testid="overview-error">
        <header className="site-header">
          <Link href="/overview" className="brand-link" aria-label={t.logo_alt}>
            <img src="/sufra-logo.svg" alt={t.logo_alt} />
          </Link>
          <div className="header-actions">
            <button
              className="juice-lang-toggle"
              type="button"
              onClick={toggleLanguage}
              aria-label={t.lang_aria}
            >
              <span>{t.lang_label}</span>
            </button>
          </div>
        </header>
        <main className="juice-state-main" aria-live="assertive">
          <section className="juice-state-card" role="alert">
            <h1>{needsRecovery ? t.recovery_title : t.error_title}</h1>
            <p>{needsRecovery ? t.recovery_desc : t.error_desc}</p>
            {needsRecovery ? (
              <Link href="/sign-in/forgot-password" className="juice-btn-primary">
                {t.recovery_action}
              </Link>
            ) : (
              <button type="button" className="juice-btn-primary" onClick={loadData}>
                {t.retry}
              </button>
            )}
          </section>
        </main>
      </div>
    );
  }

  if (!snapshot) return null;

  if (snapshot.state === "profile_incomplete" && activeView === "publish") {
    return <Redirect to={`/profile?returnTo=${encodeURIComponent(VIEW_PATHS[activeView])}`} />;
  }

  if (snapshot.state === "unverified") {
    return (
      <div className="juice-state-page">
        <header className="site-header">
          <Link href="/overview" className="brand-link" aria-label={t.logo_alt}>
            <img src="/sufra-logo.svg" alt={t.logo_alt} />
          </Link>
          <div className="header-actions">
            <button
              className="juice-lang-toggle"
              type="button"
              onClick={toggleLanguage}
              aria-label={t.lang_aria}
            >
              <span>{t.lang_label}</span>
            </button>
          </div>
        </header>
        <main className="juice-state-main">
          <section className="juice-state-card">
            <h1>{t.unverified_title}</h1>
            <p>{t.unverified_desc}</p>
            <div className="juice-state-actions">
              <Link
                href={`/sign-in/verify-email-address?returnTo=${encodeURIComponent("/profile")}`}
                className="juice-btn-primary"
              >
                {t.unverified_action}
              </Link>
              <Link href="/rahman-tables" className="juice-btn-secondary">
                {t.browse_rahman_action}
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  const account = snapshot.account;
  const isProfileIncomplete = snapshot.state === "profile_incomplete";
  const isStopped = account.accountStatus === "stopped";
  const userInitial = account.publicCode.replace(/[^A-Z0-9]/gi, "").slice(-1) || "S";
  const userStatusLabel = isStopped ? t.paused_guest : t.verified_guest;
  const exploreHeading = `${t.explore_title_prefix} ${isAr ? selectedArea.nameAr : selectedArea.nameEn}`;

  return (
    <div className="juice-shell" data-testid="overview-shell">
      {/* Desktop Sidebar (left in LTR, right in RTL) */}
      <aside className="juice-sidebar" aria-label="Sufra navigation">
        <div>
          <Link href="/overview" className="juice-brand" data-testid="sidebar-brand" aria-label={t.logo_alt}>
            <img src="/sufra-logo.svg" alt={t.logo_alt} />
          </Link>

          <nav className="juice-nav-list" aria-label="Main navigation">
            <button
              type="button"
              className={`juice-nav-item${activeView === "explore" ? " active" : ""}`}
              onClick={() => goToView("explore")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <span>{t.nav_explore}</span>
              </span>
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "requests" ? " active" : ""}`}
              onClick={() => goToView("requests")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>{t.nav_requests}</span>
              </span>
              <span className="juice-nav-badge">2</span>
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "chat" ? " active" : ""}`}
              onClick={() => goToView("chat")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span>{t.nav_chat}</span>
              </span>
              <span className="juice-nav-badge">1</span>
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "publish" ? " active" : ""}`}
              onClick={() => goToView("publish")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="16" />
                  <line x1="8" y1="12" x2="16" y2="12" />
                </svg>
                <span>{t.nav_publish}</span>
              </span>
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "review" ? " active" : ""}`}
              onClick={() => goToView("review")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
                <span>{t.nav_review}</span>
              </span>
              <span className="juice-nav-badge">1</span>
            </button>
          </nav>
        </div>

        <div className="juice-sidebar-footer">
          <div className="juice-published-summary">
            <div className="juice-published-label">{t.published_totals}</div>
            <div className="juice-published-row">
              <span>{t.pub_seats}</span>
              <span>{t.pub_meals}</span>
              <span>{t.pub_tables}</span>
            </div>
          </div>

          <Link href="/account" className="juice-user-pill" data-testid="overview-user-pill">
            <div className="juice-user-meta">
              <div className="juice-user-avatar">{userInitial}</div>
              <div>
                <div className="juice-user-name code-ltr" data-testid="overview-public-code">
                  {account.publicCode}
                </div>
                <div className={`juice-user-status${account.accountStatus === "stopped" ? " is-paused" : ""}`}>
                  {userStatusLabel}
                </div>
              </div>
            </div>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </Link>

          <button
            type="button"
            className="juice-signout-btn"
            onClick={() => signOut({ redirectUrl: basePath || "/" })}
          >
            {t.sign_out}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="juice-main-col">
        {/* Mobile Header (logo top-left in LTR, top-right in RTL) */}
        <header className="juice-mobile-header">
          <Link href="/overview" className="juice-mobile-brand" data-testid="mobile-brand" aria-label={t.logo_alt}>
            <img src="/sufra-logo.svg" alt={t.logo_alt} />
          </Link>
          <div className="juice-mobile-actions">
            <Link href="/account" className="juice-mobile-code code-ltr">
              {account.publicCode}
            </Link>
            <button
              type="button"
              className="juice-lang-toggle"
              onClick={toggleLanguage}
              aria-label={t.lang_aria}
            >
              <span>{t.lang_label}</span>
            </button>
          </div>
        </header>

        {/* Mobile Navigation Strip */}
        <nav className="juice-mobile-nav" aria-label="Mobile navigation">
          {(["explore", "requests", "chat", "publish", "review"] as const).map((view) => (
            <button
              key={view}
              type="button"
              className={`juice-mobile-tab${activeView === view ? " active" : ""}`}
              onClick={() => goToView(view)}
            >
              {view === "explore"
                ? t.nav_explore
                : view === "requests"
                  ? t.nav_requests
                  : view === "chat"
                    ? t.nav_chat
                    : view === "publish"
                      ? t.nav_publish
                      : t.nav_review}
            </button>
          ))}
        </nav>

        {/* Top Bar */}
        <header className="juice-topbar">
          <div className="juice-search-group" ref={searchGroupRef}>
            <div className="juice-search-box">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <input
                type="text"
                value={areaDisplayValue}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(event) => {
                  setAreaQuery(event.target.value);
                  setSuggestionsOpen(true);
                }}
                aria-label={t.search_aria}
                autoComplete="off"
              />
            </div>

            {suggestionsOpen && (
              <div className="juice-search-suggestions">
                {AREAS.map((area) => (
                  <button
                    key={area.id}
                    type="button"
                    className="juice-suggestion-item"
                    onClick={() => {
                      setSelectedAreaId(area.id);
                      setAreaQuery("");
                      setSuggestionsOpen(false);
                    }}
                  >
                    <span>{isAr ? area.nameAr : area.nameEn}</span>
                    <span className="juice-suggestion-sub">{isAr ? area.cityAr : area.cityEn}</span>
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              className="juice-btn-ghost"
              onClick={() => {
                setSelectedAreaId("nasr");
                setAreaQuery("");
                setSuggestionsOpen(false);
                showToast(t.toast_location);
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="3" />
                <path d="M12 2v3m0 14v3M2 12h3m14 0h3" />
              </svg>
              <span>{t.use_location}</span>
            </button>
          </div>

          <div className="juice-topbar-actions">
            <button type="button" className="juice-btn-ghost">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              <span>{t.date_today}</span>
            </button>

            <button
              type="button"
              className="juice-lang-toggle juice-desktop-lang"
              data-testid="overview-lang-toggle"
              onClick={toggleLanguage}
              aria-label={t.lang_aria}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="2" y1="12" x2="22" y2="12" />
                <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
              </svg>
              <span>{t.lang_label}</span>
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="juice-content">
          {isProfileIncomplete && (
            <div className="juice-status-banner" data-testid="incomplete-profile-banner" role="status">
              <div>
                <strong>{t.incomplete_banner_title}</strong>
                <p>{t.incomplete_banner_desc}</p>
              </div>
              <Link
                href={`/profile?returnTo=${encodeURIComponent(VIEW_PATHS[activeView])}`}
                className="juice-btn-primary"
              >
                {t.incomplete_banner_cta}
              </Link>
            </div>
          )}
          {isStopped && (
            <div className="juice-status-banner is-stopped" data-testid="stopped-account-banner" role="status">
              <div>
                <strong>{t.stopped_banner_title}</strong>
                <p>{t.stopped_banner_desc}</p>
              </div>
              <Link href="/account" className="juice-btn-secondary">
                {t.stopped_banner_cta}
              </Link>
            </div>
          )}
          {activeView === "explore" && (
            <section className="juice-view" aria-labelledby="explore-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="explore-heading">
                  {exploreHeading}
                </h1>
                <span className="juice-preview-pill">{t.preview_pill}</span>
              </div>

              <div className="juice-controls-row">
                <div className="juice-filter-chips" role="tablist" aria-label="Offer categories">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "all"}
                    className={`juice-chip${filter === "all" ? " active" : ""}`}
                    onClick={() => setFilter("all")}
                  >
                    {t.filter_all}
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "seats"}
                    className={`juice-chip${filter === "seats" ? " active" : ""}`}
                    onClick={() => setFilter("seats")}
                  >
                    <span className="juice-chip-dot" style={{ background: "var(--amber)" }} />
                    <span>{t.type_seats}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "meals"}
                    className={`juice-chip${filter === "meals" ? " active" : ""}`}
                    onClick={() => setFilter("meals")}
                  >
                    <span className="juice-chip-dot" style={{ background: "var(--plum)" }} />
                    <span>{t.type_meals}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "rahman"}
                    className={`juice-chip${filter === "rahman" ? " active" : ""}`}
                    onClick={() => setFilter("rahman")}
                  >
                    <span className="juice-chip-dot" style={{ background: "var(--forest)" }} />
                    <span>{t.type_rahman}</span>
                  </button>
                </div>

                <div className="juice-view-toggle">
                  <button
                    type="button"
                    className={exploreMode === "list" ? "active" : ""}
                    onClick={() => setExploreMode("list")}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <line x1="8" y1="6" x2="21" y2="6" />
                      <line x1="8" y1="12" x2="21" y2="12" />
                      <line x1="8" y1="18" x2="21" y2="18" />
                      <line x1="3" y1="6" x2="3.01" y2="6" />
                      <line x1="3" y1="12" x2="3.01" y2="12" />
                      <line x1="3" y1="18" x2="3.01" y2="18" />
                    </svg>
                    <span>{t.view_list}</span>
                  </button>
                  <button
                    type="button"
                    className={exploreMode === "map" ? "active" : ""}
                    onClick={() => setExploreMode("map")}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
                      <line x1="8" y1="2" x2="8" y2="18" />
                      <line x1="16" y1="6" x2="16" y2="22" />
                    </svg>
                    <span>{t.view_map}</span>
                  </button>
                </div>
              </div>

              {exploreMode === "list" ? (
                visibleOffers.length > 0 ? (
                  <div className="juice-offers-grid">
                    {visibleOffers.map((offer) => (
                      <article className="juice-offer-card" key={offer.id} data-testid={`offer-card-${offer.id}`}>
                        <div className="juice-offer-media">
                          <img src={offer.image} alt={offer.imageAlt} loading="lazy" />
                          <span className={`juice-type-badge juice-type-${offer.type}`}>
                            <span>{offer.badge}</span>
                          </span>
                        </div>
                        <div className="juice-offer-body">
                          <h2 className="juice-offer-title">{offer.title}</h2>
                          <div className="juice-offer-meta">
                            <div className="juice-meta-line">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                                <circle cx="12" cy="10" r="3" />
                              </svg>
                              <span>{offer.area}</span>
                            </div>
                            <div className="juice-meta-line">
                              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                              </svg>
                              <span>{offer.time}</span>
                            </div>
                          </div>
                          <div className="juice-capacity-row">
                            <span className="juice-capacity-avail">{offer.avail}</span>
                            <span className="juice-capacity-pub">{offer.pub}</span>
                          </div>
                          <button
                            type="button"
                            className="juice-btn-primary"
                            onClick={() => openDrawer(offer.id)}
                          >
                            {offer.action}
                          </button>
                        </div>
                      </article>
                    ))}
                  </div>
                ) : (
                  <div className="juice-empty-state" data-testid="explore-empty-state">
                    <h2>{t.empty_title}</h2>
                    <p>{t.empty_desc}</p>
                    <button
                      type="button"
                      className="juice-btn-primary juice-btn-inline"
                      onClick={() => {
                        setFilter("all");
                        setAreaQuery("");
                        setSelectedAreaId("nasr");
                      }}
                    >
                      {t.empty_reset}
                    </button>
                  </div>
                )
              ) : (
                <div className="juice-map-container" data-testid="explore-map-view">
                  <div className="juice-map-grid" />
                  <div
                    className="juice-map-road"
                    style={{ top: "42%", left: "-5%", width: "110%", height: "14px", transform: "rotate(-6deg)" }}
                  />
                  <div
                    className="juice-map-road"
                    style={{ top: "-5%", left: "54%", width: "14px", height: "110%", transform: "rotate(12deg)" }}
                  />
                  <div className="juice-map-zone juice-zone-seats" style={{ top: "66%", left: "32%" }} />
                  <div className="juice-map-zone juice-zone-meals" style={{ top: "34%", left: "58%" }} />

                  <button
                    type="button"
                    className="juice-map-pin juice-type-seats"
                    style={{ top: "66%", left: "32%" }}
                    onClick={() => openDrawer("seats")}
                  >
                    <span>{t.pin_seats}</span>
                  </button>
                  <button
                    type="button"
                    className="juice-map-pin juice-type-meals"
                    style={{ top: "34%", left: "58%" }}
                    onClick={() => openDrawer("meals")}
                  >
                    <span>{t.pin_meals}</span>
                  </button>
                  <button
                    type="button"
                    className="juice-map-pin juice-type-rahman"
                    style={{ top: "48%", left: "72%" }}
                    onClick={() => openDrawer("rahman")}
                  >
                    <span>{t.pin_rahman}</span>
                  </button>
                  <div className="juice-map-legend">{t.map_legend_approx}</div>
                </div>
              )}
            </section>
          )}

          {activeView === "requests" && (
            <section className="juice-view" aria-labelledby="requests-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="requests-heading">
                  {t.requests_title}
                </h1>
              </div>

              <div className="juice-split-grid">
                <div className="juice-panel">
                  <h2 className="juice-panel-title">{t.my_requests}</h2>
                  <div className="juice-req-list">
                    <div className="juice-req-card">
                      <div className="juice-req-top">
                        <strong>{t.card1_title}</strong>
                        <span className="juice-status-pill juice-status-confirmed">{t.st_confirmed}</span>
                      </div>
                      <div className="juice-req-meta">{t.req1_meta}</div>
                      <div className="juice-req-actions">
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-forest"
                          onClick={() => goToView("chat")}
                        >
                          {t.act_open_chat}
                        </button>
                      </div>
                    </div>

                    <div className="juice-req-card">
                      <div className="juice-req-top">
                        <strong>{t.card2_title}</strong>
                        <span
                          className={`juice-status-pill ${
                            counterStatus === "confirmed"
                              ? "juice-status-confirmed"
                              : counterStatus === "declined"
                                ? "juice-status-muted"
                                : "juice-status-counter"
                          }`}
                        >
                          {counterStatus === "confirmed"
                            ? t.st_confirmed
                            : counterStatus === "declined"
                              ? t.st_declined
                              : t.st_counter}
                        </span>
                      </div>
                      <div className="juice-req-meta">{t.req2_meta}</div>
                      <div className="juice-req-actions">
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-amber"
                          onClick={() => {
                            setCounterStatus("confirmed");
                            showToast(t.toast_counter_accepted);
                          }}
                        >
                          {t.act_accept_two}
                        </button>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-outline"
                          onClick={() => {
                            setCounterStatus("declined");
                            showToast(t.toast_counter_declined);
                          }}
                        >
                          {t.act_decline}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="juice-panel">
                  <h2 className="juice-panel-title">{t.host_inbox}</h2>
                  <div className="juice-req-list">
                    <div className="juice-req-card">
                      <div className="juice-req-top">
                        <span>
                          <strong className="code-ltr">{account.publicCode}</strong> · {t.verified_guest}
                        </span>
                        <span
                          className={`juice-status-pill ${
                            hostInboxStatus === "confirmed"
                              ? "juice-status-confirmed"
                              : hostInboxStatus === "counter"
                                ? "juice-status-counter"
                                : hostInboxStatus === "declined"
                                  ? "juice-status-muted"
                                  : "juice-status-pending"
                          }`}
                        >
                          {hostInboxStatus === "confirmed"
                            ? t.st_confirmed
                            : hostInboxStatus === "counter"
                              ? t.st_counter
                              : hostInboxStatus === "declined"
                                ? t.st_declined
                                : t.st_pending}
                        </span>
                      </div>
                      <div className="juice-req-meta">{t.host_req_meta}</div>
                      <div className="juice-req-actions">
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-forest"
                          onClick={() => {
                            setHostInboxStatus("confirmed");
                            showToast(t.toast_host_accepted);
                          }}
                        >
                          {t.act_accept}
                        </button>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-outline"
                          onClick={() => {
                            setHostInboxStatus("counter");
                            showToast(t.toast_host_fewer);
                          }}
                        >
                          {t.act_offer_fewer}
                        </button>
                        <button
                          type="button"
                          className="juice-btn-sm juice-btn-sm-outline"
                          onClick={() => {
                            setHostInboxStatus("declined");
                            showToast(t.toast_host_declined);
                          }}
                        >
                          {t.act_decline}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeView === "chat" && (
            <section className="juice-view" aria-labelledby="chat-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="chat-heading">
                  {t.chat_title}
                </h1>
              </div>

              <div className="juice-chat-layout">
                <div className="juice-panel" style={{ padding: 14 }}>
                  <div className="juice-req-card" style={{ background: "var(--bg-sidebar)", borderColor: "var(--amber)" }}>
                    <div className="juice-req-top">
                      <strong className="code-ltr">#2104</strong>
                      <span className="juice-status-pill juice-status-confirmed">{t.st_confirmed}</span>
                    </div>
                    <div className="juice-req-meta">{t.card1_title}</div>
                  </div>
                </div>

                <div className="juice-chat-thread">
                  <div className="juice-chat-header">
                    <div>
                      <strong className="code-ltr">#2104</strong> ·{" "}
                      <span className="juice-req-meta">{t.card1_title}</span>
                    </div>
                    <div className="juice-req-actions">
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-amber"
                        onClick={() => {
                          if (addressShared) return;
                          setAddressShared(true);
                          showToast(t.toast_addr_shared);
                        }}
                      >
                        {t.act_share_addr}
                      </button>
                      <button
                        type="button"
                        className="juice-btn-sm juice-btn-sm-outline"
                        onClick={() => showToast(t.toast_report)}
                      >
                        {t.act_report}
                      </button>
                    </div>
                  </div>

                  <div className="juice-chat-messages">
                    <div className="juice-msg juice-msg-in">{t.chat_m1}</div>
                    <div className="juice-msg juice-msg-out">{t.chat_m2}</div>
                    {addressShared && (
                      <div className="juice-address-card">
                        <strong>{t.shared_addr_label}</strong> {t.shared_addr_value}
                      </div>
                    )}
                    {extraMessages.map((msg, index) => (
                      <div className="juice-msg juice-msg-out" key={`${index}-${msg}`}>
                        {msg}
                      </div>
                    ))}
                  </div>

                  <form className="juice-chat-input-bar" onSubmit={handleChatSubmit}>
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(event) => setChatInput(event.target.value)}
                      placeholder={t.chat_ph}
                    />
                    <button type="submit" className="juice-btn-sm juice-btn-sm-forest">
                      {t.act_send}
                    </button>
                  </form>
                </div>
              </div>
            </section>
          )}

          {activeView === "publish" && (
            <section className="juice-view" aria-labelledby="publish-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="publish-heading">
                  {t.publish_title}
                </h1>
              </div>

              <div className="juice-publish-grid">
                <div className="juice-panel">
                  <div className="juice-filter-chips" style={{ marginBottom: 20 }}>
                    {(["seats", "meals", "rahman"] as const).map((type) => (
                      <button
                        key={type}
                        type="button"
                        className={`juice-chip${pubType === type ? " active" : ""}`}
                        onClick={() => setPubType(type)}
                      >
                        {type === "seats"
                          ? t.type_seats
                          : type === "meals"
                            ? t.type_meals
                            : t.type_rahman_singular}
                      </button>
                    ))}
                  </div>

                  <div className="juice-form-field">
                    <label htmlFor="pub-title">{t.lbl_title}</label>
                    <input
                      id="pub-title"
                      type="text"
                      value={pubTitle}
                      onChange={(event) => setPubTitle(event.target.value)}
                    />
                  </div>
                  <div className="juice-form-field">
                    <label htmlFor="pub-area">{t.lbl_area}</label>
                    <input
                      id="pub-area"
                      type="text"
                      value={pubArea}
                      onChange={(event) => setPubArea(event.target.value)}
                    />
                  </div>
                  <div className="juice-form-field">
                    <label htmlFor="pub-qty">{t.lbl_qty}</label>
                    <input
                      id="pub-qty"
                      type="number"
                      min={1}
                      max={50}
                      value={pubQty}
                      onChange={(event) => setPubQty(event.target.value)}
                    />
                  </div>

                  <button
                    type="button"
                    className="juice-btn-primary"
                    onClick={() => {
                      showToast(t.toast_published);
                      goToView("explore");
                    }}
                  >
                    {t.act_publish}
                  </button>
                </div>

                <div className="juice-panel">
                  <div className="juice-panel-title">{t.guest_preview}</div>
                  <div className="juice-offer-card" style={{ boxShadow: "none" }}>
                    <div className="juice-offer-body">
                      <span className="juice-status-pill juice-status-confirmed" style={{ alignSelf: "flex-start" }}>
                        {pubType === "seats"
                          ? t.type_seats
                          : pubType === "meals"
                            ? t.type_meals
                            : t.type_rahman_singular}
                      </span>
                      <h3 className="juice-offer-title">{pubTitle || t.card1_title}</h3>
                      <div className="juice-offer-meta">
                        <span>{pubArea || "Moqattam, Cairo"}</span>
                        <span>
                          {pubQty || "1"} {t.available_suffix}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          )}

          {activeView === "review" && (
            <section className="juice-view" aria-labelledby="review-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="review-heading">
                  {t.review_title}
                </h1>
              </div>

              <div className="juice-panel">
                <div className="juice-req-card">
                  <div className="juice-req-top">
                    <strong>{t.rep_item}</strong>
                    <span
                      className={`juice-status-pill ${
                        reviewStatus ? "juice-status-confirmed" : "juice-status-pending"
                      }`}
                    >
                      {reviewStatus ?? t.st_open}
                    </span>
                  </div>
                  <div className="juice-req-meta">{t.rep_reason}</div>
                  <div className="juice-req-actions">
                    <button
                      type="button"
                      className="juice-btn-sm juice-btn-sm-outline"
                      onClick={() => {
                        setReviewStatus(t.act_dismiss);
                        showToast(t.toast_review);
                      }}
                    >
                      {t.act_dismiss}
                    </button>
                    <button
                      type="button"
                      className="juice-btn-sm juice-btn-sm-amber"
                      onClick={() => {
                        setReviewStatus(t.act_hide);
                        showToast(t.toast_review);
                      }}
                    >
                      {t.act_hide}
                    </button>
                    <button
                      type="button"
                      className="juice-btn-sm juice-btn-sm-forest"
                      onClick={() => {
                        setReviewStatus(t.act_reactivate);
                        showToast(t.toast_review);
                      }}
                    >
                      {t.act_reactivate}
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Offer Details Drawer */}
      {activeDrawerItem && (
        <div
          className="juice-drawer-backdrop"
          onClick={(event) => {
            if (event.target === event.currentTarget) setDrawerOffer(null);
          }}
        >
          <div className="juice-drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
            <div className="juice-drawer-header">
              <span className={`juice-type-badge juice-type-${activeDrawerItem.type}`} style={{ position: "static" }}>
                {activeDrawerItem.badge}
              </span>
              <button
                type="button"
                className="juice-btn-secondary"
                aria-label={t.close}
                onClick={() => setDrawerOffer(null)}
              >
                ×
              </button>
            </div>

            <h2 className="juice-offer-title" id="drawer-title" style={{ fontSize: 24 }}>
              {activeDrawerItem.title}
            </h2>
            <div className="juice-offer-meta">
              {activeDrawerItem.area} · {activeDrawerItem.time}
            </div>

            <div className="juice-capacity-row">
              <span className="juice-capacity-avail">{activeDrawerItem.avail}</span>
              <span className="juice-capacity-pub">{activeDrawerItem.pub}</span>
            </div>

            <div className="juice-qty-row">
              <span style={{ fontWeight: 600 }}>{t.select_qty}</span>
              <div className="juice-qty-stepper">
                <button type="button" onClick={() => setQty((prev) => Math.max(1, prev - 1))}>
                  −
                </button>
                <strong>{qty}</strong>
                <button
                  type="button"
                  onClick={() => setQty((prev) => Math.min(activeDrawerItem.maxQty, prev + 1))}
                >
                  +
                </button>
              </div>
            </div>

            <button type="button" className="juice-btn-primary" onClick={submitOfferRequest}>
              {t.act_confirm_req}
            </button>
            <button
              type="button"
              className="juice-btn-ghost"
              style={{ justifyContent: "center" }}
              onClick={() => {
                setDrawerOffer(null);
                showToast(t.toast_report);
              }}
            >
              {t.act_report_listing}
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="juice-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
