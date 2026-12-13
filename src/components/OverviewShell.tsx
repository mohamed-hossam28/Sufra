import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useClerk } from "@clerk/react";
import { Lottie } from "lottie-react";
import { Link, Redirect, useLocation } from "wouter";
import type {
  AccountSnapshot,
  MarketplaceBooking,
  MarketplaceListing,
  NotificationEventType,
  NotificationItem,
  ReservationChatSummary,
} from "../lib/account";
import {
  ApiError,
  fetchHealth,
  getAccount,
  getDashboardAreaOptions,
  getHostInbox,
  getListings,
  getMyBookings,
  getMyListings,
  getNotifications,
  getPublishedTotals,
  getReservationChats,
  markAllRequestNotificationsRead,
  markNotificationRead,
} from "../lib/api";
import sunAnimation from "../assets/sun-appears-then-sets.json";
import {
  HostInboxView,
  MyBookingsView,
  OfferCard,
  OfferRequestDrawer,
  PublishOfferView,
} from "./MarketplaceViews";
import { MessagesView } from "./MessagesView";
import { SharedOffersMap } from "./PublicOffersPage";
import { OfferAreaPicker } from "./OfferAreaPicker";
import { resolveApproximateListingCenter } from "./googleMaps";
import {
  distanceBetweenKm,
  filterMarketplaceListings,
  formatDistanceFromSelectedArea,
} from "../lib/listing-discovery";
import type { ApproximateCenter, DiscoveryArea } from "../lib/listing-discovery";
import type { PublishedTotals } from "../lib/dashboard";

export type OverviewView = "explore" | "bookings" | "inbox" | "publish" | "chat" | "review";
type OfferFilter = "all" | "seat" | "meal" | "rahman";
type Language = "en" | "ar";

interface OverviewShellProps {
  language: Language;
  setLanguage: (language: Language) => void;
  activeView: OverviewView;
  basePath: string;
}

const VIEW_PATHS: Record<OverviewView, string> = {
  explore: "/overview",
  bookings: "/bookings",
  inbox: "/host-inbox",
  publish: "/publish",
  chat: "/messages",
  review: "/review",
};

const i18n = {
  en: {
    nav_explore: "Offers",
    nav_bookings: "My bookings",
    nav_inbox: "Host inbox",
    nav_publish: "Publish offer",
    nav_chat: "Messages",
    nav_review: "Review queue",
    sign_out: "Sign out",
    published_totals: "Published totals",
    published_totals_loading: "Loading totals…",
    published_totals_error: "Published totals could not be loaded.",
    published_totals_retry: "Retry totals",
    nearby_short: "nearby",
    nearby_totals_partial: (count: number) => `Nearby totals may omit ${count} area${count === 1 ? "" : "s"} without a map location.`,
    seats_unit: "seats",
    meals_unit: "meals",
    tables_unit: "tables",
    verified_guest: "Verified",
    paused_guest: "Paused",
    use_location: "All areas",
    search_placeholder: "Search by neighborhood, city, or dish…",
    search_aria: "Search area or offer",
    explore_title_all: "Iftar offers",
    explore_title_near: "Iftar offers near",
    live_pill: (count: number) => `${count} live ${count === 1 ? "offer" : "offers"}`,
    filter_all: "All offers",
    type_seats: "Iftar seats",
    type_meals: "Extra meals",
    type_rahman: "Rahman tables",
    date_filter: "Event date",
    any_date: "Any date",
    nearby_filter: "Include nearby areas in the same country",
    view_list: "List",
    view_map: "Map",
    map_legend_approx: "Approximate areas only · Private addresses are shared after confirmation",
    empty_title: "No offers match this area or filter",
    empty_desc: "Try clearing your search or publish the first iftar offer in your neighborhood.",
    empty_reset: "Show all offers",
    empty_publish: "Publish an offer",
    chat_title: "Private messages",
    chat_preview_note: "Reservation chats will unlock automatically when a booking is confirmed.",
    review_title: "Reports & review queue",
    review_preview_note: "Moderator review queue for reported listings and chats.",
    loading_title: "Setting the table…",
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
    incomplete_banner_desc: "You can browse nearby seat and meal offers now. Confirm 18+, gender, and status before requesting or publishing.",
    incomplete_banner_cta: "Complete profile",
    stopped_banner_title: "Your account is paused",
    stopped_banner_desc: "You can still browse offers. New requests and publishing are paused.",
    stopped_banner_cta: "Review account status",
    toast_stopped: "Your account is paused — open Account to request an access review",
    toast_all_areas: "Showing offers across all areas",
    lang_label: "العربية",
    lang_aria: "Switch language to Arabic",
    logo_alt: "Sufra سُفرة",
    quick_publish: "Publish offer",
    notifications_title: "Alerts",
    notifications_empty: "No alerts yet.",
    notifications_mark_read: "Mark request alerts read",
    notifications_requests_badge: "Requests",
    notifications_messages_badge: "Messages",
    notification_labels: {
      booking_requested: "New booking request",
      booking_counteroffered: "New counteroffer on your request",
      counteroffer_accepted: "Counteroffer accepted — booking confirmed",
      counteroffer_declined: "Counteroffer declined",
      booking_approved: "Booking approved — private chat is open",
      booking_declined: "Booking request declined",
      booking_withdrawn: "Booking request withdrawn",
      booking_expired: "Booking request expired",
      booking_cancelled: "Booking was cancelled",
      booking_cancelled_account_stop: "Booking cancelled due to account pause",
      chat_message: "New private message",
      location_shared: "Exact location shared in chat",
      location_corrected: "Shared location updated in chat",
      rating_available: "Ratings are now available for your booking",
    } as Record<NotificationEventType, string>,
  },
  ar: {
    nav_explore: "العروض",
    nav_bookings: "حجوزاتي",
    nav_inbox: "صندوق المضيف",
    nav_publish: "نشر عرض",
    nav_chat: "الرسائل",
    nav_review: "المراجعة",
    sign_out: "تسجيل الخروج",
    published_totals: "إجمالي المنشور",
    published_totals_loading: "جارٍ تحميل الإجماليات…",
    published_totals_error: "تعذر تحميل إجمالي المنشور.",
    published_totals_retry: "إعادة تحميل الإجماليات",
    nearby_short: "والقريبة",
    nearby_totals_partial: (count: number) => `قد لا تشمل إجماليات المناطق القريبة ${count} منطقة تعذر تحديد موقعها على الخريطة.`,
    seats_unit: "مقاعد",
    meals_unit: "وجبات",
    tables_unit: "موائد",
    verified_guest: "حساب موثق",
    paused_guest: "متوقف مؤقتاً",
    use_location: "كل المناطق",
    search_placeholder: "ابحث بالمنطقة أو المدينة أو الطعام…",
    search_aria: "ابحث عن منطقة أو عرض",
    explore_title_all: "عروض الإفطار",
    explore_title_near: "عروض الإفطار بالقرب من",
    live_pill: (count: number) => `${count} عروض متاحة`,
    filter_all: "كل العروض",
    type_seats: "مقاعد إفطار",
    type_meals: "وجبات إضافية",
    type_rahman: "موائد الرحمن",
    date_filter: "تاريخ الفعالية",
    any_date: "كل التواريخ",
    nearby_filter: "ضم المناطق القريبة في الدولة نفسها",
    view_list: "قائمة",
    view_map: "خريطة",
    map_legend_approx: "مناطق تقريبية فقط · لا يُشارك العنوان الخاص إلا بعد التأكيد",
    empty_title: "لا توجد عروض تطابق هذه المنطقة أو التصفية",
    empty_desc: "جرّب مسح البحث أو انشر أول عرض إفطار في منطقتك.",
    empty_reset: "عرض كل العروض",
    empty_publish: "انشر عرضاً",
    chat_title: "الرسائل الخاصة",
    chat_preview_note: "تُفتح محادثة الحجز الخاصة تلقائياً عند تأكيد الحجز.",
    review_title: "البلاغات وطابور المراجعة",
    review_preview_note: "طابور مراجعة المشرفين للبلاغات على العروض والمحادثات.",
    loading_title: "جارٍ تجهيز المائدة…",
    error_title: "تعذر تحميل نظرة سُفرة العامة",
    error_desc: "استغرق الخادم وقتاً طويلاً أو حدثت مشكلة مؤقتة. حاول مرة أخرى.",
    retry: "حاول مجدداً",
    recovery_title: "الحساب بحاجة إلى استرداد",
    recovery_desc: "لم نتمكن من ربط هذا الحساب بأمان بملف سُفرة الحالي. استخدم استرداد الحساب للمتابعة.",
    recovery_action: "بدء استرداد الحساب",
    unverified_title: "تحقق من بريدك الإلكتروني للمتابعة",
    unverified_desc: "أكمل التحقق من بريدك الإلكتروني لتصفح عروض المقاعد والوجبات، أو تصفح موائد الرحمن العامة الآن.",
    unverified_action: "متابعة التحقق من البريد",
    browse_rahman_action: "تصفح موائد الرحمن العامة",
    incomplete_banner_title: "أكمل ملفك الشخصي للمشاركة",
    incomplete_banner_desc: "يمكنك تصفح عروض المقاعد والوجبات الآن. أكّد العمر (+١٨) والجندر والحالة قبل الطلب أو النشر.",
    incomplete_banner_cta: "إكمال الملف",
    stopped_banner_title: "حسابك متوقف مؤقتاً",
    stopped_banner_desc: "لا يزال بإمكانك تصفح العروض. الطلبات الجديدة والنشر متوقفة مؤقتاً.",
    stopped_banner_cta: "مراجعة حالة الحساب",
    toast_stopped: "حسابك متوقف مؤقتاً — افتح الحساب لطلب مراجعة الوصول",
    toast_all_areas: "عرض العروض في كل المناطق",
    lang_label: "English",
    lang_aria: "Switch language to English",
    logo_alt: "Sufra سُفرة",
    quick_publish: "نشر عرض",
    notifications_title: "التنبيهات",
    notifications_empty: "لا توجد تنبيهات بعد.",
    notifications_mark_read: "تحديد تنبيهات الطلبات كمقروءة",
    notifications_requests_badge: "الطلبات",
    notifications_messages_badge: "الرسائل",
    notification_labels: {
      booking_requested: "طلب حجز جديد",
      booking_counteroffered: "عرض بديل جديد لطلبك",
      counteroffer_accepted: "تم قبول العرض البديل — تأكد الحجز",
      counteroffer_declined: "تم رفض العرض البديل",
      booking_approved: "تم تأكيد الحجز — المحادثة الخاصة مفتوحة",
      booking_declined: "تم رفض طلب الحجز",
      booking_withdrawn: "تم سحب طلب الحجز",
      booking_expired: "انتهت صلاحية طلب الحجز",
      booking_cancelled: "تم إلغاء الحجز",
      booking_cancelled_account_stop: "تم إلغاء الحجز بسبب إيقاف حساب",
      chat_message: "رسالة خاصة جديدة",
      location_shared: "تمت مشاركة الموقع الدقيق في المحادثة",
      location_corrected: "تم تحديث الموقع المشترك في المحادثة",
      rating_available: "التقييم متاح الآن لحجزك",
    } as Record<NotificationEventType, string>,
  },
} as const;

const OVERVIEW_INTRO_KEY = "sufra.overviewIntroShown";

function shouldPlayOverviewIntro(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
    return window.sessionStorage.getItem(OVERVIEW_INTRO_KEY) !== "1";
  } catch {
    return false;
  }
}

export function OverviewShell({ language, setLanguage, activeView, basePath }: OverviewShellProps) {
  const [, navigate] = useLocation();
  const { signOut } = useClerk();
  const t = i18n[language];
  const isAr = language === "ar";

  const [snapshot, setSnapshot] = useState<AccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [introPlaying, setIntroPlaying] = useState<boolean>(shouldPlayOverviewIntro);

  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [publishedTotals, setPublishedTotals] = useState<PublishedTotals | null>(null);
  const [publishedTotalsLoading, setPublishedTotalsLoading] = useState(true);
  const [publishedTotalsError, setPublishedTotalsError] = useState(false);
  const [publishedTotalsNote, setPublishedTotalsNote] = useState("");
  const [marketplaceRefreshVersion, setMarketplaceRefreshVersion] = useState(0);
  const [myListings, setMyListings] = useState<MarketplaceListing[]>([]);
  const [myBookings, setMyBookings] = useState<MarketplaceBooking[]>([]);
  const [hostInbox, setHostInbox] = useState<MarketplaceBooking[]>([]);
  const [chats, setChats] = useState<ReservationChatSummary[]>([]);
  const [selectedChatId, setSelectedChatId] = useState<string | null>(() => {
    return new URLSearchParams(window.location.search).get("chat");
  });
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadRequestsCount, setUnreadRequestsCount] = useState(0);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);

  const [areaQuery, setAreaQuery] = useState("");
  const [selectedArea, setSelectedArea] = useState<DiscoveryArea | null>(null);
  const [includeNearby, setIncludeNearby] = useState(false);
  const [areaCenters, setAreaCenters] = useState<Map<string, ApproximateCenter>>(new Map());
  const [filter, setFilter] = useState<OfferFilter>(() => {
    const value = new URLSearchParams(window.location.search).get("type");
    return value === "seat" || value === "meal" || value === "rahman" ? value : "all";
  });
  const [eventDateFilter, setEventDateFilter] = useState(() => new URLSearchParams(window.location.search).get("date") || "");
  const [exploreMode, setExploreMode] = useState<"list" | "map">("list");
  const [drawerListing, setDrawerListing] = useState<MarketplaceListing | null>(null);
  const [toast, setToast] = useState("");
  const toastTimerRef = useRef<number | null>(null);
  const dashboardRequestIdRef = useRef(0);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 2800);
  }, []);

  const refreshChatsAndNotifications = useCallback(async () => {
    const [chatList, notifSnap] = await Promise.all([
      getReservationChats(),
      getNotifications(),
    ]);
    setChats(chatList.chats);
    setNotifications(notifSnap.notifications);
    setUnreadRequestsCount(notifSnap.unreadRequestsCount);
    setUnreadMessagesCount(notifSnap.unreadMessagesCount);
  }, []);

  const refreshMarketplace = useCallback(async () => {
    const [allOffers, ownedOffers, guestBookings, incomingInbox] = await Promise.all([
      getListings(),
      getMyListings(),
      getMyBookings(),
      getHostInbox(),
    ]);
    setListings(allOffers.listings);
      setMarketplaceRefreshVersion((current) => current + 1);
    setMyListings(ownedOffers.listings);
    setMyBookings(guestBookings.bookings);
    setHostInbox(incomingInbox.bookings);
    await refreshChatsAndNotifications();
  }, [refreshChatsAndNotifications]);

  const loadData = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);

    Promise.all([fetchHealth(controller.signal), getAccount()])
      .then(async ([, accountSnapshot]) => {
        setSnapshot(accountSnapshot);
        if (accountSnapshot.state !== "unverified") {
          await refreshMarketplace();
        }
      })
      .catch((error) => {
        setLoadError(error);
      })
      .finally(() => {
        window.clearTimeout(timer);
        setLoading(false);
      });
  }, [refreshMarketplace]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const refreshPublishedTotals = useCallback(async () => {
    const requestId = ++dashboardRequestIdRef.current;
    setPublishedTotalsLoading(true);
    setPublishedTotalsError(false);
    setPublishedTotalsNote("");
    try {
      let areaPlaceIds: string[] | undefined;
      let unresolvedNearbyAreas = 0;
      if (selectedArea) {
        areaPlaceIds = [selectedArea.placeId];
        if (
          includeNearby &&
          selectedArea.latitude !== undefined &&
          selectedArea.longitude !== undefined
        ) {
          const { areas } = await getDashboardAreaOptions({
            countryCode: selectedArea.countryCode,
            eventDate: eventDateFilter || undefined,
          });
          const uniqueAreas = new Map(areas.map((area) => [area.area_place_id, area]));
          uniqueAreas.delete(selectedArea.placeId);
          const candidates = [...uniqueAreas.values()];
          const nearbyIds: string[] = [];
          for (let start = 0; start < candidates.length; start += 8) {
            const batch = candidates.slice(start, start + 8);
            const centers = await Promise.all(
              batch.map((area) => resolveApproximateListingCenter({
                area_place_id: area.area_place_id,
                area_name: area.area_name,
                city: area.city,
                country_code: area.country_code,
              })),
            );
            if (requestId !== dashboardRequestIdRef.current) return;
            batch.forEach((area, index) => {
              const center = centers[index];
              if (!center) {
                unresolvedNearbyAreas += 1;
                return;
              }
              if (
                distanceBetweenKm(
                  { lat: selectedArea.latitude!, lng: selectedArea.longitude! },
                  center,
                ) <= 25
              ) {
                nearbyIds.push(area.area_place_id);
              }
            });
          }
          areaPlaceIds = [...new Set([...areaPlaceIds, ...nearbyIds])];
        }
      }

      const response = await getPublishedTotals({
        eventDate: eventDateFilter || undefined,
        countryCode: selectedArea?.countryCode,
        areaPlaceIds,
      });
      if (requestId !== dashboardRequestIdRef.current) return;
      setPublishedTotals(response.totals);
      if (unresolvedNearbyAreas > 0) {
        setPublishedTotalsNote(t.nearby_totals_partial(unresolvedNearbyAreas));
      }
    } catch {
      if (requestId !== dashboardRequestIdRef.current) return;
      setPublishedTotals(null);
      setPublishedTotalsError(true);
    } finally {
      if (requestId === dashboardRequestIdRef.current) {
        setPublishedTotalsLoading(false);
      }
    }
  }, [eventDateFilter, includeNearby, selectedArea, t]);

  useEffect(() => {
    void refreshPublishedTotals();
    return () => {
      dashboardRequestIdRef.current += 1;
    };
  }, [marketplaceRefreshVersion, refreshPublishedTotals]);

  // 5-second visible polling + immediate refresh on focus/visibilitychange
  useEffect(() => {
    if (!snapshot || snapshot.state === "unverified") return;
    const tick = () => {
      if (document.visibilityState === "visible") {
        void refreshChatsAndNotifications().catch(() => undefined);
      }
    };
    const interval = window.setInterval(tick, 5_000);
    const onFocus = () => void refreshChatsAndNotifications().catch(() => undefined);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshChatsAndNotifications().catch(() => undefined);
      }
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [snapshot, refreshChatsAndNotifications]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!introPlaying) return;
    try {
      window.sessionStorage.setItem(OVERVIEW_INTRO_KEY, "1");
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
    const fallbackTimer = window.setTimeout(() => setIntroPlaying(false), 4200);
    return () => window.clearTimeout(fallbackTimer);
  }, [introPlaying]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setDrawerListing(null);
        setNotifOpen(false);
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const openChatById = useCallback(
    (chatId: string) => {
      setSelectedChatId(chatId);
      setNotifOpen(false);
      navigate(`/messages?chat=${encodeURIComponent(chatId)}`);
    },
    [navigate],
  );

  const handleNotificationClick = useCallback(
    async (item: NotificationItem) => {
      setNotifOpen(false);
      if (!item.readAt) {
        void markNotificationRead(item.id)
          .then(() => refreshChatsAndNotifications())
          .catch(() => undefined);
      }
      if (item.destination === "chat" && item.chatId) {
        openChatById(item.chatId);
      } else if (item.destination === "inbox") {
        navigate("/host-inbox");
      } else {
        navigate("/bookings");
      }
    },
    [navigate, openChatById, refreshChatsAndNotifications],
  );

  useEffect(() => {
    if (!selectedArea || !includeNearby) {
      setAreaCenters(new Map());
      return;
    }
    let canceled = false;
    const candidates = listings.slice(0, 40);
    void Promise.all(candidates.map(async (listing) => {
      if (listing.type === "rahman" && listing.latitude !== null && listing.longitude !== null) {
        return [listing.id, { lat: listing.latitude, lng: listing.longitude }] as const;
      }
      if (listing.type === "rahman") return [listing.id, null] as const;
      return [listing.id, await resolveApproximateListingCenter(listing)] as const;
    })).then((results) => {
      if (canceled) return;
      setAreaCenters(new Map(results.filter((entry): entry is readonly [string, ApproximateCenter] => entry[1] !== null)));
    });
    return () => { canceled = true; };
  }, [includeNearby, listings, selectedArea]);

  const visibleOffers = useMemo(() => {
    const query = areaQuery.trim().toLowerCase();
    const locationFiltered = filterMarketplaceListings(listings, {
      kind: filter,
      eventDate: eventDateFilter,
      area: selectedArea,
      includeNearby,
      centers: areaCenters,
    });
    return locationFiltered.filter((listing) => {
      if (!query) return true;
      const haystack = [
        listing.area_name,
        listing.city,
        listing.country_code,
        listing.host_public_code,
        listing.description,
        listing.household_details,
        listing.food_details,
        listing.dietary_details,
        listing.allergens,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [areaCenters, areaQuery, eventDateFilter, filter, includeNearby, listings, selectedArea]);

  const activeBookingsCount = useMemo(
    () => myBookings.filter((b) => ["pending", "counteroffered", "confirmed"].includes(b.status)).length,
    [myBookings],
  );

  const pendingInboxCount = useMemo(
    () => hostInbox.filter((b) => ["pending", "counteroffered"].includes(b.status)).length,
    [hostInbox],
  );

  const toggleLanguage = () => setLanguage(language === "en" ? "ar" : "en");

  const goToView = (view: OverviewView) => {
    navigate(VIEW_PATHS[view]);
  };

  const handleOpenRequestDrawer = (listing: MarketplaceListing) => {
    if (snapshot?.state === "profile_incomplete") {
      navigate(`/profile?returnTo=${encodeURIComponent(VIEW_PATHS[activeView])}`);
      return;
    }
    if (snapshot && snapshot.state !== "unverified" && snapshot.account.accountStatus === "stopped") {
      showToast(t.toast_stopped);
      return;
    }
    setDrawerListing(listing);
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
  const exploreHeading = selectedArea
    ? `${t.explore_title_near} ${selectedArea.areaName}, ${selectedArea.city}`
    : areaQuery.trim()
    ? `${t.explore_title_near} ${areaQuery.trim()}`
    : t.explore_title_all;
  const formattedTotalsDate = eventDateFilter
    ? new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", {
        dateStyle: "medium",
        timeZone: "UTC",
      }).format(new Date(`${eventDateFilter}T00:00:00Z`))
    : t.any_date;
  const totalsScope = [
    selectedArea
      ? `${selectedArea.areaName}, ${selectedArea.city}${includeNearby ? ` · ${t.nearby_short}` : ""}`
      : t.use_location,
    formattedTotalsDate,
  ].join(" · ");
  const renderPublishedTotals = (className = "") => (
    <div className={`juice-published-summary ${className}`.trim()}>
      <div className="juice-published-label">{t.published_totals}</div>
      <div className="juice-published-scope">{totalsScope}</div>
      {publishedTotalsLoading ? (
        <div className="juice-published-state" role="status" aria-busy="true">
          {t.published_totals_loading}
        </div>
      ) : publishedTotalsError ? (
        <div className="juice-published-state is-error" role="alert">
          <span>{t.published_totals_error}</span>
          <button type="button" onClick={() => void refreshPublishedTotals()}>
            {t.published_totals_retry}
          </button>
        </div>
      ) : publishedTotals ? (
        <>
          <div className="juice-published-row" data-testid="published-totals">
            <span>{publishedTotals.seats} {t.seats_unit}</span>
            <span>{publishedTotals.meals} {t.meals_unit}</span>
            <span>{publishedTotals.tables} {t.tables_unit}</span>
          </div>
          {publishedTotalsNote && (
            <p className="juice-published-note" role="status">{publishedTotalsNote}</p>
          )}
        </>
      ) : null}
    </div>
  );

  return (
    <div className="juice-shell" data-testid="overview-shell">
      {/* Desktop Sidebar */}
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
              {listings.length > 0 && <span className="juice-nav-badge">{listings.length}</span>}
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "bookings" ? " active" : ""}`}
              onClick={() => goToView("bookings")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="18" rx="2" />
                  <line x1="16" y1="2" x2="16" y2="6" />
                  <line x1="8" y1="2" x2="8" y2="6" />
                  <line x1="3" y1="10" x2="21" y2="10" />
                </svg>
                <span>{t.nav_bookings}</span>
              </span>
              {activeBookingsCount > 0 && <span className="juice-nav-badge">{activeBookingsCount}</span>}
            </button>

            <button
              type="button"
              className={`juice-nav-item${activeView === "inbox" ? " active" : ""}`}
              onClick={() => goToView("inbox")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
                  <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
                </svg>
                <span>{t.nav_inbox}</span>
              </span>
              {pendingInboxCount > 0 && <span className="juice-nav-badge">{pendingInboxCount}</span>}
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
              className={`juice-nav-item${activeView === "chat" ? " active" : ""}`}
              onClick={() => goToView("chat")}
            >
              <span className="juice-nav-left">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                <span>{t.nav_chat}</span>
              </span>
              {unreadMessagesCount > 0 && (
                <span className="juice-nav-badge" data-testid="unread-messages-badge">
                  {unreadMessagesCount}
                </span>
              )}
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
            </button>
          </nav>
        </div>

        <div className="juice-sidebar-footer">
          {renderPublishedTotals()}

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
        {/* Mobile Header */}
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
          {(["explore", "bookings", "inbox", "chat", "publish"] as const).map((view) => (
            <button
              key={view}
              type="button"
              className={`juice-mobile-tab${activeView === view ? " active" : ""}`}
              onClick={() => goToView(view)}
            >
              <span>
                {view === "explore"
                  ? t.nav_explore
                  : view === "bookings"
                    ? t.nav_bookings
                    : view === "inbox"
                      ? t.nav_inbox
                      : view === "chat"
                        ? t.nav_chat
                        : t.nav_publish}
              </span>
              {view === "chat" && unreadMessagesCount > 0 && (
                <span className="juice-nav-badge">{unreadMessagesCount}</span>
              )}
            </button>
          ))}
        </nav>
        {renderPublishedTotals("juice-published-summary-mobile")}

        {/* Top Bar */}
        <header className="juice-topbar">
          <div className="juice-search-group">
            <div className="juice-search-box">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="var(--ink-muted)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                <circle cx="12" cy="10" r="3" />
              </svg>
              <input
                type="text"
                value={areaQuery}
                placeholder={t.search_placeholder}
                onChange={(event) => {
                  setAreaQuery(event.target.value);
                  if (activeView !== "explore") goToView("explore");
                }}
                aria-label={t.search_aria}
                autoComplete="off"
              />
            </div>

            {(areaQuery || selectedArea) && (
              <button
                type="button"
                className="juice-btn-ghost"
                onClick={() => {
                  setAreaQuery("");
                  setSelectedArea(null);
                  setIncludeNearby(false);
                  showToast(t.toast_all_areas);
                }}
              >
                <span>{t.use_location}</span>
              </button>
            )}
          </div>

          <div className="juice-topbar-actions">
            {activeView !== "publish" && (
              <button
                type="button"
                className="juice-btn-ghost"
                onClick={() => goToView("publish")}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="16" />
                  <line x1="8" y1="12" x2="16" y2="12" />
                </svg>
                <span>{t.quick_publish}</span>
              </button>
            )}

            <div className="juice-notif-wrap">
              <button
                type="button"
                className="juice-notif-btn"
                aria-label={t.notifications_title}
                aria-expanded={notifOpen}
                data-testid="notifications-toggle"
                onClick={() => setNotifOpen((prev) => !prev)}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {unreadRequestsCount > 0 && (
                  <span className="juice-notif-dot" data-testid="unread-requests-badge">
                    {unreadRequestsCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="juice-notif-popover" role="region" aria-label={t.notifications_title} data-testid="notifications-popover">
                  <div className="juice-notif-header">
                    <strong>{t.notifications_title}</strong>
                    <div className="juice-notif-counts">
                      <span className="juice-status-pill juice-status-pending">
                        {t.notifications_requests_badge}: {unreadRequestsCount}
                      </span>
                      <span className="juice-status-pill juice-status-confirmed">
                        {t.notifications_messages_badge}: {unreadMessagesCount}
                      </span>
                    </div>
                  </div>
                  {unreadRequestsCount > 0 && (
                    <button
                      type="button"
                      className="juice-notif-mark-all"
                      onClick={() => {
                        void markAllRequestNotificationsRead()
                          .then(() => refreshChatsAndNotifications())
                          .catch(() => undefined);
                      }}
                    >
                      {t.notifications_mark_read}
                    </button>
                  )}
                  <div className="juice-notif-list">
                    {notifications.length === 0 ? (
                      <p className="juice-notif-empty">{t.notifications_empty}</p>
                    ) : (
                      notifications.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className={`juice-notif-item${item.readAt ? "" : " is-unread"}`}
                          onClick={() => void handleNotificationClick(item)}
                        >
                          <div className="juice-notif-item-title">
                            {t.notification_labels[item.eventType]}
                          </div>
                          <div className="juice-notif-item-meta">
                            {item.actorPublicCode && (
                              <span className="code-ltr">{item.actorPublicCode}</span>
                            )}
                            <span>
                              {new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", {
                                month: "short",
                                day: "numeric",
                                hour: "numeric",
                                minute: "2-digit",
                              }).format(new Date(item.createdAt))}
                            </span>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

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
                <span className="juice-preview-pill">{t.live_pill(visibleOffers.length)}</span>
              </div>

              <OfferAreaPicker
                language={language}
                selectedArea={selectedArea}
                onSelect={(area) => { setSelectedArea(area); setIncludeNearby(false); }}
                onClear={() => { setSelectedArea(null); setIncludeNearby(false); }}
              />
              {selectedArea && selectedArea.latitude !== undefined && selectedArea.longitude !== undefined && <label className="nearby-area-toggle">
                <input type="checkbox" checked={includeNearby} onChange={(event) => setIncludeNearby(event.target.checked)} />
                <span>{t.nearby_filter}</span>
              </label>}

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
                    aria-selected={filter === "seat"}
                    className={`juice-chip${filter === "seat" ? " active" : ""}`}
                    onClick={() => setFilter("seat")}
                  >
                    <span className="juice-chip-dot" style={{ background: "var(--amber)" }} />
                    <span>{t.type_seats}</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={filter === "meal"}
                    className={`juice-chip${filter === "meal" ? " active" : ""}`}
                    onClick={() => setFilter("meal")}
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

                <label className="overview-date-filter">{t.date_filter}
                  <input type="date" value={eventDateFilter} onChange={(event) => setEventDateFilter(event.target.value)} />
                </label>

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
                    {visibleOffers.map((listing) => {
                      const center = areaCenters.get(listing.id);
                      const distanceLabel = selectedArea?.latitude !== undefined && selectedArea.longitude !== undefined && includeNearby && center && listing.type !== "rahman"
                        ? formatDistanceFromSelectedArea(distanceBetweenKm(
                          { lat: selectedArea.latitude, lng: selectedArea.longitude },
                          center,
                        ), language)
                        : undefined;
                      return <OfferCard
                        key={listing.id}
                        listing={listing}
                        language={language}
                        isOwn={listing.host_public_code === account.publicCode}
                        distanceLabel={distanceLabel}
                        onRequest={handleOpenRequestDrawer}
                        onManageOwn={() => goToView("publish")}
                      />;
                    })}
                  </div>
                ) : (
                  <div className="juice-empty-state" data-testid="explore-empty-state">
                    <h2>{t.empty_title}</h2>
                    <p>{t.empty_desc}</p>
                    <div className="juice-state-actions" style={{ justifyContent: "center" }}>
                      {(filter !== "all" || areaQuery || selectedArea || eventDateFilter) && (
                        <button
                          type="button"
                          className="juice-btn-secondary"
                          onClick={() => {
                            setFilter("all");
                            setAreaQuery("");
                            setSelectedArea(null);
                            setIncludeNearby(false);
                            setEventDateFilter("");
                          }}
                        >
                          {t.empty_reset}
                        </button>
                      )}
                      <button
                        type="button"
                        className="juice-btn-primary juice-btn-inline"
                        onClick={() => goToView("publish")}
                      >
                        {t.empty_publish}
                      </button>
                    </div>
                  </div>
                )
              ) : (
                <div data-testid="explore-map-view"><SharedOffersMap listings={visibleOffers} language={language} /></div>
              )}
            </section>
          )}

          {activeView === "bookings" && (
            <MyBookingsView
              bookings={myBookings}
              language={language}
              onBrowseOffers={() => goToView("explore")}
              onOpenChat={openChatById}
              onRefresh={refreshMarketplace}
              onToast={showToast}
            />
          )}

          {activeView === "inbox" && (
            <HostInboxView
              inbox={hostInbox}
              language={language}
              onGoPublish={() => goToView("publish")}
              onOpenChat={openChatById}
              onRefresh={refreshMarketplace}
              onToast={showToast}
            />
          )}

          {activeView === "publish" && (
            <PublishOfferView
              myListings={myListings}
              language={language}
              hostPublicCode={account.publicCode}
              onRefresh={refreshMarketplace}
              onToast={showToast}
            />
          )}

          {activeView === "chat" && (
            <MessagesView
              chats={chats}
              selectedChatId={selectedChatId}
              onSelectChat={setSelectedChatId}
              language={language}
              onBrowseOffers={() => goToView("explore")}
              onRefreshChatsAndNotifications={refreshChatsAndNotifications}
              onToast={showToast}
            />
          )}

          {activeView === "review" && (
            <section className="juice-view" aria-labelledby="review-heading">
              <div className="juice-page-header">
                <h1 className="juice-page-title" id="review-heading">
                  {t.review_title}
                </h1>
              </div>
              <div className="juice-empty-state">
                <p>{t.review_preview_note}</p>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* Offer Details & Request Drawer */}
      {drawerListing && (
        <OfferRequestDrawer
          listing={drawerListing}
          language={language}
          onClose={() => setDrawerListing(null)}
          onSuccess={async (message) => {
            setDrawerListing(null);
            await refreshMarketplace();
            showToast(message);
          }}
        />
      )}

      {toast && (
        <div className="juice-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
