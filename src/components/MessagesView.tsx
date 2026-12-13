import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type {
  ReservationChatDetail,
  ReservationChatSummary,
} from "../lib/account";
import {
  ApiError,
  geocodeExactAddress,
  getReservationChatDetail,
  markReservationChatRead,
  resolveExactLocation,
  sendReservationChatMessage,
  shareReservationChatLocation,
} from "../lib/api";
import { RahmanPinMap } from "./RahmanPinMap";
import { ReportDialog } from "./ReportDialog";

type Language = "en" | "ar";

const copy = {
  en: {
    title: "Private messages",
    subtitle: "Coordinate directly with your host or guest under public Sufra codes.",
    emptyTitle: "No reservation chats yet",
    emptyDesc: "A private chat opens automatically as soon as an iftar seat or extra meal request is confirmed.",
    browseOffers: "Browse offers",
    selectThread: "Select a conversation to view messages and location details.",
    seat: "Iftar seats",
    meal: "Extra meals",
    volunteer: "Volunteer shift",
    roleHostSeat: "You are the host",
    roleHostMeal: "You are the meal giver",
    roleHostVolunteer: "You are the table organizer",
    roleGuest: "You are the guest",
    roleVolunteer: "You are the volunteer",
    publicTablePinNotice: "This Rahman table uses its public map pin. Coordinate arrival and duties in the messages below.",
    statusConfirmed: "Confirmed",
    statusCancelled: "Cancelled",
    readOnlyCancelled: "This booking was cancelled. Chat history remains readable, but sending and location access are disabled.",
    readOnlyStopped: "An account in this booking is paused. Chat history remains readable, but sending and location access are disabled.",
    locationCardTitle: "Shared location & arrival time",
    addressNotShared: "Address not shared yet",
    addressNotSharedHostSeat: "Preview and confirm your exact pin and arrival time when you are ready to share it with your guest.",
    addressNotSharedHostMeal: "Preview and confirm the exact meeting or pickup pin and arrival time for handing over the meal.",
    addressNotSharedGuest: "Your host has not shared the exact location yet. You will receive an alert once they confirm it.",
    shareLocationSeat: "Share exact location",
    shareLocationMeal: "Share pickup / meeting location",
    correctLocation: "Correct location",
    locationRedactedCancelled: "Exact pin, arrival time, and map actions are hidden after cancellation.",
    locationRedactedStopped: "Exact pin, arrival time, and map actions are hidden while an account is paused.",
    arrivalTimeLabel: "Arrival time",
    versionUpdated: (v: number) => `Updated · v${v}`,
    copyLocation: "Copy location",
    copiedToast: "Location details copied to clipboard.",
    openInMaps: "Open in Maps",
    composerTitle: "Share exact location",
    composerCorrectTitle: "Correct shared location",
    useDevice: "Use my current location",
    locating: "Finding location…",
    findAddress: "Find address",
    finding: "Finding…",
    street: "Street / meeting spot",
    streetPlaceholder: "Building number, street, or landmark",
    city: "City",
    region: "Region / governorate",
    country: "Country",
    labelField: "Location label shown to guest",
    labelPlaceholder: "Example: 14 Al-Nasr St, entrance next to the pharmacy",
    timeField: "Arrival time",
    seatTimeHint: "Defaults to the scheduled iftar time.",
    mealTimeHint: (start: string, end: string) => `Must be within the published pickup window (${start}–${end}).`,
    noteField: "Optional arrival note",
    notePlaceholder: "Ring bell 4, or meet by the main gate…",
    mapPickHint: "Click the map or drag the pin to place the exact arrival point.",
    previewBtn: "Preview before sharing",
    cancelBtn: "Cancel",
    backToEdit: "Back to edit",
    previewHeading: (code: string) => `Confirm sharing with ${code}`,
    previewDesc: "Only this confirmed booking’s guest can see this exact pin and arrival time.",
    confirmCheckbox: (code: string) => `I confirm sharing this exact pin and arrival time with ${code} for this booking.`,
    confirmShareBtn: "Confirm & share location",
    confirmUpdateBtn: "Confirm & update location",
    sharing: "Sharing…",
    sharedToast: "Exact location shared in chat.",
    updatedToast: "Shared location updated.",
    pinRequired: "Choose a location on the map (or use device/address lookup) first.",
    labelRequired: "Enter a location label for the guest.",
    timeOutsideWindow: (start: string, end: string) => `Choose an arrival time between ${start} and ${end}.`,
    locateFailed: "Could not read your device location. Enter the address or click the map.",
    addressRequired: "Enter street, city, region, and country to search.",
    addressNotFound: "Could not find that address. Try adding more detail or clicking the map.",
    noMessages: "No messages yet. Say salam to coordinate arrival details.",
    messagePlaceholder: "Write a message…",
    send: "Send",
    sending: "Sending…",
    retry: "Retry",
    loadError: "Could not load this conversation.",
    sendError: "Message could not be sent. Retry to send without duplicating.",
  },
  ar: {
    title: "الرسائل الخاصة",
    subtitle: "نسّق مباشرةً مع المضيف أو الضيف عبر رموز سُفرة العامة فقط.",
    emptyTitle: "لا توجد محادثات حجز بعد",
    emptyDesc: "تُفتح محادثة خاصة تلقائياً بمجرد تأكيد طلب مقعد إفطار أو وجبة إضافية.",
    browseOffers: "تصفح العروض",
    selectThread: "اختر محادثة لعرض الرسائل وتفاصيل الموقع.",
    seat: "مقاعد إفطار",
    meal: "وجبات إضافية",
    volunteer: "مناوبة تطوع",
    roleHostSeat: "أنت المضيف",
    roleHostMeal: "أنت مقدّم الوجبة",
    roleHostVolunteer: "أنت منظم المائدة",
    roleGuest: "أنت الضيف",
    roleVolunteer: "أنت المتطوع",
    publicTablePinNotice: "تستخدم مائدة الرحمن موقعها العام الدقيق على الخريطة. يمكنك التنسيق حول الوصول والمهام عبر الرسائل أدناه.",
    statusConfirmed: "مؤكّد",
    statusCancelled: "ملغى",
    readOnlyCancelled: "تم إلغاء هذا الحجز. يظل سجل المحادثة متاحاً للقراءة، لكن الإرسال وعرض الموقع معطّلان.",
    readOnlyStopped: "أحد الحسابات في هذا الحجز موقوف مؤقتاً. يظل سجل المحادثة متاحاً للقراءة، لكن الإرسال وعرض الموقع معطّلان.",
    locationCardTitle: "الموقع المشترك ووقت الوصول",
    addressNotShared: "لم يُشارك العنوان بعد",
    addressNotSharedHostSeat: "عاين وأكّد الدبوس الدقيق ووقت الوصول عندما تكون مستعداً لمشاركته مع الضيف.",
    addressNotSharedHostMeal: "عاين وأكّد موقع التسليم أو نقطة اللقاء الدقيقة ووقت الاستلام للضيف.",
    addressNotSharedGuest: "لم يشارك المضيف الموقع الدقيق بعد. سيصلك تنبيه فور تأكيده.",
    shareLocationSeat: "مشاركة الموقع الدقيق",
    shareLocationMeal: "مشاركة موقع التسليم / اللقاء",
    correctLocation: "تصحيح الموقع",
    locationRedactedCancelled: "تم إخفاء الدبوس الدقيق ووقت الوصول وإجراءات الخريطة بعد الإلغاء.",
    locationRedactedStopped: "تم إخفاء الدبوس الدقيق ووقت الوصول وإجراءات الخريطة بسبب إيقاف أحد الحسابات.",
    arrivalTimeLabel: "وقت الوصول",
    versionUpdated: (v: number) => `مُحدّث · إصدار ${v}`,
    copyLocation: "نسخ الموقع",
    copiedToast: "تم نسخ تفاصيل الموقع.",
    openInMaps: "فتح في الخرائط",
    composerTitle: "مشاركة الموقع الدقيق",
    composerCorrectTitle: "تصحيح الموقع المشترك",
    useDevice: "استخدام موقعي الحالي",
    locating: "جارٍ تحديد الموقع…",
    findAddress: "البحث عن العنوان",
    finding: "جارٍ البحث…",
    street: "الشارع / نقطة اللقاء",
    streetPlaceholder: "رقم المبنى واسم الشارع أو معلم قريب",
    city: "المدينة",
    region: "المحافظة / المنطقة",
    country: "الدولة",
    labelField: "وصف الموقع الظاهر للضيف",
    labelPlaceholder: "مثال: 14 شارع النصر، المدخل بجوار الصيدلية",
    timeField: "وقت الوصول",
    seatTimeHint: "يُضبط تلقائياً على موعد الإفطار المجدول.",
    mealTimeHint: (start: string, end: string) => `يجب أن يكون ضمن نافذة الاستلام (${start}–${end}).`,
    noteField: "ملاحظة وصول اختيارية",
    notePlaceholder: "اضغط الجرس رقم 4 أو نتقابل عند البوابة الرئيسية…",
    mapPickHint: "اضغط على الخريطة أو اسحب الدبوس لتحديد نقطة الوصول بدقة.",
    previewBtn: "معاينة قبل المشاركة",
    cancelBtn: "إلغاء",
    backToEdit: "العودة للتعديل",
    previewHeading: (code: string) => `تأكيد المشاركة مع ${code}`,
    previewDesc: "فقط ضيف هذا الحجز المؤكّد يمكنه رؤية هذا الدبوس الدقيق ووقت الوصول.",
    confirmCheckbox: (code: string) => `أؤكد مشاركة هذا الدبوس الدقيق ووقت الوصول مع ${code} لهذا الحجز.`,
    confirmShareBtn: "تأكيد ومشاركة الموقع",
    confirmUpdateBtn: "تأكيد وتحديث الموقع",
    sharing: "جارٍ المشاركة…",
    sharedToast: "تمت مشاركة الموقع الدقيق في المحادثة.",
    updatedToast: "تم تحديث الموقع المشترك.",
    pinRequired: "حدد موقعاً على الخريطة أو استخدم موقع الجهاز أو البحث عن العنوان أولاً.",
    labelRequired: "أدخل وصفاً واضحاً للموقع للضيف.",
    timeOutsideWindow: (start: string, end: string) => `اختر وقت وصول بين ${start} و ${end}.`,
    locateFailed: "تعذر قراءة موقع جهازك. أدخل العنوان أو اضغط على الخريطة.",
    addressRequired: "أدخل الشارع والمدينة والمنطقة والدولة للبحث.",
    addressNotFound: "تعذر العثور على العنوان. أضف تفاصيل أكثر أو اضغط على الخريطة.",
    noMessages: "لا توجد رسائل بعد. ابدأ التحية لتنسيق تفاصيل الوصول.",
    messagePlaceholder: "اكتب رسالة…",
    send: "إرسال",
    sending: "جارٍ الإرسال…",
    retry: "إعادة المحاولة",
    loadError: "تعذر تحميل هذه المحادثة.",
    sendError: "تعذر إرسال الرسالة. أعد المحاولة دون تكرار.",
  },
} as const;

function formatTimeStamp(iso: string, language: Language): string {
  try {
    return new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function generateSendId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `send-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function MessagesView({
  chats,
  selectedChatId,
  onSelectChat,
  language,
  onBrowseOffers,
  onRefreshChatsAndNotifications,
  onToast,
}: {
  chats: ReservationChatSummary[];
  selectedChatId: string | null;
  onSelectChat: (chatId: string) => void;
  language: Language;
  onBrowseOffers: () => void;
  onRefreshChatsAndNotifications: () => Promise<void>;
  onToast: (message: string) => void;
}) {
  const t = copy[language];
  const [detail, setDetail] = useState<ReservationChatDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState("");

  // Message composer state (preserves clientSendId across retries!)
  const [draft, setDraft] = useState("");
  const [pendingSendId, setPendingSendId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");

  // Host location share/correction modal state
  const [locationOpen, setLocationOpen] = useState(false);
  const [locationStep, setLocationStep] = useState<"edit" | "preview">("edit");
  const [locLabel, setLocLabel] = useState("");
  const [locLat, setLocLat] = useState<number | null>(null);
  const [locLng, setLocLng] = useState<number | null>(null);
  const [locTime, setLocTime] = useState("");
  const [locNote, setLocNote] = useState("");
  const [locConfirmed, setLocConfirmed] = useState(false);
  const [locError, setLocError] = useState("");
  const [locBusy, setLocBusy] = useState(false);
  const [searchStreet, setSearchStreet] = useState("");
  const [searchCity, setSearchCity] = useState("");
  const [searchRegion, setSearchRegion] = useState("");
  const [searchCountry, setSearchCountry] = useState("");
  const [lookupBusy, setLookupBusy] = useState(false);
  const [reportTarget, setReportTarget] = useState<
    | { targetType: "chat"; chatId: string }
    | { targetType: "location_card"; chatId: string; locationVersionId: string }
    | null
  >(null);

  const lastMarkedRef = useRef<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activeChatId = selectedChatId || chats[0]?.id || null;

  useEffect(() => {
    if (!selectedChatId && chats[0]?.id) {
      onSelectChat(chats[0].id);
    }
  }, [chats, onSelectChat, selectedChatId]);

  const loadDetail = useCallback(
    async (chatId: string, silent = false) => {
      if (!silent) {
        setLoadingDetail(true);
        setDetailError("");
      }
      try {
        const result = await getReservationChatDetail(chatId);
        setDetail(result);
        setDetailError("");
        const latestMsg = result.messages[result.messages.length - 1];
        const markKey = `${chatId}:${latestMsg?.id ?? "empty"}:${result.locationCard.state === "shared" ? result.locationCard.versionId : "none"}`;
        if (lastMarkedRef.current !== markKey) {
          lastMarkedRef.current = markKey;
          void markReservationChatRead(chatId, latestMsg?.id ?? null)
            .then(() => onRefreshChatsAndNotifications())
            .catch(() => undefined);
        }
      } catch (caught) {
        if (!silent) {
          setDetailError(caught instanceof ApiError ? caught.message : t.loadError);
        }
      } finally {
        if (!silent) setLoadingDetail(false);
      }
    },
    [onRefreshChatsAndNotifications, t.loadError],
  );

  useEffect(() => {
    if (!activeChatId) {
      setDetail(null);
      return;
    }
    setLocationOpen(false);
    setSendError("");
    setPendingSendId(null);
    void loadDetail(activeChatId, false);
  }, [activeChatId, loadDetail]);

  // Poll active chat every 5s while visible & immediately on focus
  useEffect(() => {
    if (!activeChatId) return;
    const tick = () => {
      if (document.visibilityState === "visible") {
        void loadDetail(activeChatId, true);
      }
    };
    const interval = window.setInterval(tick, 5_000);
    const onFocus = () => void loadDetail(activeChatId, true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") void loadDetail(activeChatId, true);
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [activeChatId, loadDetail]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [detail?.messages.length]);

  async function handleSendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeChatId || !detail?.chat.canSend) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    const sendId = pendingSendId ?? generateSendId();
    setPendingSendId(sendId);
    setSending(true);
    setSendError("");
    try {
      await sendReservationChatMessage(activeChatId, {
        clientSendId: sendId,
        body: trimmed,
      });
      setDraft("");
      setPendingSendId(null);
      await loadDetail(activeChatId, true);
      await onRefreshChatsAndNotifications();
    } catch (caught) {
      setSendError(caught instanceof ApiError ? caught.message : t.sendError);
    } finally {
      setSending(false);
    }
  }

  function openLocationComposer() {
    if (!detail) return;
    setLocationStep("edit");
    setLocConfirmed(false);
    setLocError("");
    if (detail.locationCard.state === "shared") {
      setLocLabel(detail.locationCard.label);
      setLocLat(detail.locationCard.latitude);
      setLocLng(detail.locationCard.longitude);
      setLocTime(detail.locationCard.arrivalTime);
      setLocNote(detail.locationCard.note);
    } else {
      setLocLabel("");
      setLocLat(null);
      setLocLng(null);
      setLocTime(detail.defaultArrivalTime);
      setLocNote("");
    }
    setSearchCity(detail.chat.city);
    setLocationOpen(true);
  }

  function handleUseDeviceForLocation() {
    setLocError("");
    if (!navigator.geolocation) {
      setLocError(t.locateFailed);
      return;
    }
    setLookupBusy(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        setLocLat(coords.latitude);
        setLocLng(coords.longitude);
        try {
          const resolved = await resolveExactLocation({
            latitude: coords.latitude,
            longitude: coords.longitude,
            language,
          });
          setLocLabel(
            [resolved.streetAddress, resolved.areaName, resolved.city]
              .filter(Boolean)
              .join(", "),
          );
          setSearchStreet(resolved.streetAddress);
          setSearchCity(resolved.city);
          setSearchRegion(resolved.region);
          setSearchCountry(resolved.country);
        } catch {
          setLocError(t.locateFailed);
        } finally {
          setLookupBusy(false);
        }
      },
      () => {
        setLookupBusy(false);
        setLocError(t.locateFailed);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  }

  async function handleGeocodeAddress() {
    const street = searchStreet.trim();
    const city = searchCity.trim();
    const region = searchRegion.trim();
    const country = searchCountry.trim();
    if (!street || !city || !region || !country) {
      setLocError(t.addressRequired);
      return;
    }
    setLocError("");
    setLookupBusy(true);
    try {
      const resolved = await geocodeExactAddress({
        streetAddress: street,
        city,
        region,
        country,
        language,
      });
      setLocLat(resolved.latitude);
      setLocLng(resolved.longitude);
      setLocLabel(
        [resolved.streetAddress, resolved.areaName, resolved.city]
          .filter(Boolean)
          .join(", "),
      );
    } catch (caught) {
      setLocError(caught instanceof ApiError ? caught.message : t.addressNotFound);
    } finally {
      setLookupBusy(false);
    }
  }

  function handleProceedToPreview() {
    if (!detail) return;
    if (locLat === null || locLng === null) {
      setLocError(t.pinRequired);
      return;
    }
    if (!locLabel.trim()) {
      setLocError(t.labelRequired);
      return;
    }
    if (
      detail.chat.listingType === "meal" &&
      detail.pickupWindowStart &&
      detail.pickupWindowEnd &&
      (locTime < detail.pickupWindowStart || locTime > detail.pickupWindowEnd)
    ) {
      setLocError(t.timeOutsideWindow(detail.pickupWindowStart, detail.pickupWindowEnd));
      return;
    }
    setLocError("");
    setLocConfirmed(false);
    setLocationStep("preview");
  }

  async function handleConfirmShareLocation() {
    if (!activeChatId || !detail || locLat === null || locLng === null || !locConfirmed) return;
    setLocBusy(true);
    setLocError("");
    const wasShared = detail.locationCard.state === "shared";
    try {
      await shareReservationChatLocation(activeChatId, {
        label: locLabel.trim(),
        latitude: locLat,
        longitude: locLng,
        arrivalTime: locTime || detail.defaultArrivalTime,
        note: locNote.trim(),
        confirmed: true,
      });
      setLocationOpen(false);
      await loadDetail(activeChatId, true);
      await onRefreshChatsAndNotifications();
      onToast(wasShared ? t.updatedToast : t.sharedToast);
    } catch (caught) {
      setLocError(caught instanceof ApiError ? caught.message : t.loadError);
    } finally {
      setLocBusy(false);
    }
  }

  async function handleCopyLocation() {
    if (!detail || detail.locationCard.state !== "shared") return;
    const card = detail.locationCard;
    const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${card.latitude},${card.longitude}`)}`;
    const text = [
      card.label,
      `${t.arrivalTimeLabel}: ${card.arrivalTime} (${detail.chat.timeZone})`,
      card.note || null,
      mapsUrl,
    ]
      .filter(Boolean)
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      onToast(t.copiedToast);
    } catch {
      onToast(mapsUrl);
    }
  }

  return (
    <section className="juice-view" aria-labelledby="chat-heading">
      <div className="juice-page-header">
        <div>
          <h1 className="juice-page-title" id="chat-heading">
            {t.title}
          </h1>
          <p className="juice-page-subtitle">{t.subtitle}</p>
        </div>
      </div>

      {chats.length === 0 ? (
        <div className="juice-empty-state" data-testid="chat-empty-state">
          <h2>{t.emptyTitle}</h2>
          <p>{t.emptyDesc}</p>
          <button type="button" className="juice-btn-primary juice-btn-inline" onClick={onBrowseOffers}>
            {t.browseOffers}
          </button>
        </div>
      ) : (
        <div className="juice-chat-layout" data-testid="chat-layout">
          <aside className="juice-chat-list" aria-label={t.title}>
            {chats.map((chat) => {
              const isSelected = chat.id === activeChatId;
              return (
                <button
                  key={chat.id}
                  type="button"
                  className={`juice-chat-list-item${isSelected ? " active" : ""}`}
                  onClick={() => onSelectChat(chat.id)}
                  data-testid={`chat-list-item-${chat.id}`}
                >
                  <div className="juice-chat-list-top">
                    <strong className="code-ltr">{chat.counterpartPublicCode}</strong>
                    {chat.unreadCount > 0 && (
                      <span className="juice-nav-badge" aria-label={`${chat.unreadCount} unread`}>
                        {chat.unreadCount}
                      </span>
                    )}
                  </div>
                  <div className="juice-chat-list-meta">
                    <span>
                      {chat.listingType === "seat"
                        ? t.seat
                        : chat.listingType === "volunteer"
                          ? chat.volunteerRoleTitle || t.volunteer
                          : t.meal}
                    </span>
                    <span>·</span>
                    <span>{chat.tableName || `${chat.areaName}, ${chat.city}`}</span>
                  </div>
                  <div className="juice-chat-list-foot">
                    <span>{chat.eventDate}</span>
                    <span
                      className={`juice-status-pill ${
                        chat.bookingStatus === "confirmed"
                          ? "juice-status-confirmed"
                          : "juice-status-muted"
                      }`}
                    >
                      {chat.bookingStatus === "confirmed" ? t.statusConfirmed : t.statusCancelled}
                    </span>
                  </div>
                </button>
              );
            })}
          </aside>

          <div className="juice-chat-thread" data-testid="chat-thread">
            {loadingDetail && !detail ? (
              <div className="juice-chat-messages">
                <div className="skeleton skeleton-line" />
                <div className="skeleton skeleton-block" />
              </div>
            ) : detailError && !detail ? (
              <div className="juice-chat-messages">
                <p className="form-error" role="alert">{detailError}</p>
                {activeChatId && (
                  <button
                    type="button"
                    className="juice-btn-secondary juice-btn-inline"
                    onClick={() => void loadDetail(activeChatId, false)}
                  >
                    {t.retry}
                  </button>
                )}
              </div>
            ) : !detail ? (
              <div className="juice-chat-messages">
                <p>{t.selectThread}</p>
              </div>
            ) : (
              <>
                <header className="juice-chat-header">
                  <div>
                    <div className="juice-chat-header-title">
                      <strong className="code-ltr">{detail.chat.counterpartPublicCode}</strong>
                      <span
                        className={`juice-type-badge ${
                          detail.chat.listingType === "seat"
                            ? "juice-type-seats"
                            : detail.chat.listingType === "volunteer"
                              ? "juice-type-rahman"
                              : "juice-type-meals"
                        }`}
                        style={{ position: "static" }}
                      >
                        {detail.chat.listingType === "seat"
                          ? t.seat
                          : detail.chat.listingType === "volunteer"
                            ? t.volunteer
                            : t.meal}
                      </span>
                    </div>
                    <p className="juice-chat-header-sub">
                      {detail.chat.viewerRole === "host"
                        ? detail.chat.listingType === "seat"
                          ? t.roleHostSeat
                          : detail.chat.listingType === "volunteer"
                            ? t.roleHostVolunteer
                            : t.roleHostMeal
                        : detail.chat.listingType === "volunteer"
                          ? t.roleVolunteer
                          : t.roleGuest}{" "}
                      {detail.chat.volunteerRoleTitle ? `· ${detail.chat.volunteerRoleTitle} (${detail.chat.startTime}–${detail.chat.endTime}) ` : ""}
                      · {detail.chat.tableName ? `${detail.chat.tableName}, ` : ""}
                      {detail.chat.areaName}, {detail.chat.city} · {detail.chat.eventDate}
                    </p>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <button
                      type="button"
                      className="juice-btn-sm juice-btn-sm-outline"
                      data-testid="report-chat-btn"
                      onClick={() =>
                        setReportTarget({ targetType: "chat", chatId: detail.chat.id })
                      }
                    >
                      {language === "ar" ? "إبلاغ عن المحادثة" : "Report chat"}
                    </button>
                    <span
                      className={`juice-status-pill ${
                        detail.chat.bookingStatus === "confirmed"
                          ? "juice-status-confirmed"
                          : "juice-status-muted"
                      }`}
                    >
                      {detail.chat.bookingStatus === "confirmed" ? t.statusConfirmed : t.statusCancelled}
                    </span>
                  </div>
                </header>

                {!detail.chat.canSend && (
                  <div className="juice-chat-readonly-banner" role="status">
                    {detail.chat.readOnlyReason === "account_stopped"
                      ? t.readOnlyStopped
                      : t.readOnlyCancelled}
                  </div>
                )}

                <div className="juice-chat-messages">
                  {detail.chat.listingType === "volunteer" && (
                    <section className="juice-address-card juice-address-card-full" data-testid="volunteer-chat-public-pin-info">
                      <strong>
                        {detail.chat.tableName || t.volunteer}
                        {detail.chat.publicPlaceName ? ` · ${detail.chat.publicPlaceName}` : ""}
                      </strong>
                      <p className="juice-address-card-muted">{t.publicTablePinNotice}</p>
                    </section>
                  )}
                  {/* Dedicated Shared-Location Card */}
                  <section
                    className="juice-address-card juice-address-card-full"
                    aria-label={t.locationCardTitle}
                    data-testid="chat-location-card"
                    hidden={detail.chat.listingType === "volunteer"}
                    style={detail.chat.listingType === "volunteer" ? { display: "none" } : undefined}
                  >
                    <div className="juice-address-card-top">
                      <strong>{t.locationCardTitle}</strong>
                      {detail.locationCard.state === "shared" && detail.locationCard.versionNumber > 1 && (
                        <span className="juice-status-pill juice-status-counter">
                          {t.versionUpdated(detail.locationCard.versionNumber)}
                        </span>
                      )}
                    </div>

                    {detail.locationCard.state === "redacted" ? (
                      <p className="juice-address-card-muted">
                        {detail.locationCard.reason === "account_stopped"
                          ? t.locationRedactedStopped
                          : t.locationRedactedCancelled}
                      </p>
                    ) : detail.locationCard.state === "not_shared" ? (
                      <>
                        <p className="juice-address-card-status">{t.addressNotShared}</p>
                        <p className="juice-address-card-muted">
                          {detail.canShareLocation
                            ? detail.chat.listingType === "meal"
                              ? t.addressNotSharedHostMeal
                              : t.addressNotSharedHostSeat
                            : t.addressNotSharedGuest}
                        </p>
                        {detail.canShareLocation && !locationOpen && (
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-forest"
                            onClick={openLocationComposer}
                            data-testid="open-share-location-btn"
                          >
                            {detail.chat.listingType === "meal"
                              ? t.shareLocationMeal
                              : t.shareLocationSeat}
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="juice-address-card-details">
                          <div className="juice-address-card-label">{detail.locationCard.label}</div>
                          <div className="juice-address-card-time">
                            {t.arrivalTimeLabel}: <strong>{detail.locationCard.arrivalTime}</strong>{" "}
                            <span>({detail.chat.timeZone})</span>
                          </div>
                          {detail.locationCard.note && (
                            <p className="juice-address-card-note">{detail.locationCard.note}</p>
                          )}
                        </div>

                        <div className="rahman-preview-map-wrap">
                          <RahmanPinMap
                            latitude={detail.locationCard.latitude}
                            longitude={detail.locationCard.longitude}
                            interactive={false}
                            zoom={16}
                            className="rahman-preview-map"
                            ariaLabel={t.locationCardTitle}
                          />
                        </div>

                        <div className="juice-address-card-actions">
                          {detail.locationCard.canCopyAndOpenMaps && (
                            <>
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-forest"
                                onClick={() => void handleCopyLocation()}
                              >
                                {t.copyLocation}
                              </button>
                              <a
                                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                  `${detail.locationCard.latitude},${detail.locationCard.longitude}`,
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="juice-btn-sm juice-btn-sm-outline"
                              >
                                {t.openInMaps}
                              </a>
                            </>
                          )}
                          {detail.canShareLocation && !locationOpen && (
                            <button
                              type="button"
                              className="juice-btn-sm juice-btn-sm-amber"
                              onClick={openLocationComposer}
                              data-testid="correct-location-btn"
                            >
                              {t.correctLocation}
                            </button>
                          )}
                          <button
                            type="button"
                            className="juice-btn-sm juice-btn-sm-outline"
                            data-testid="report-location-card-btn"
                            onClick={() =>
                              detail.locationCard.state === "shared" &&
                              setReportTarget({
                                targetType: "location_card",
                                chatId: detail.chat.id,
                                locationVersionId: detail.locationCard.versionId,
                              })
                            }
                          >
                            {language === "ar" ? "إبلاغ عن بطاقة الموقع" : "Report location card"}
                          </button>
                        </div>
                      </>
                    )}

                    {/* Host / Meal-Giver Share or Correct Location Panel */}
                    {locationOpen && detail.canShareLocation && (
                      <div className="juice-location-composer" data-testid="location-composer">
                        <h3>
                          {detail.locationCard.state === "shared"
                            ? t.composerCorrectTitle
                            : t.composerTitle}
                        </h3>

                        {locError && (
                          <p className="form-error" role="alert">
                            {locError}
                          </p>
                        )}

                        {locationStep === "edit" ? (
                          <div className="juice-location-composer-body">
                            <div className="juice-location-lookup-bar">
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-forest"
                                disabled={lookupBusy}
                                onClick={handleUseDeviceForLocation}
                              >
                                {lookupBusy ? t.locating : t.useDevice}
                              </button>
                            </div>

                            <div className="juice-location-search-grid">
                              <label>
                                <span>{t.street}</span>
                                <input
                                  type="text"
                                  value={searchStreet}
                                  placeholder={t.streetPlaceholder}
                                  onChange={(event) => setSearchStreet(event.target.value)}
                                />
                              </label>
                              <label>
                                <span>{t.city}</span>
                                <input
                                  type="text"
                                  value={searchCity}
                                  onChange={(event) => setSearchCity(event.target.value)}
                                />
                              </label>
                              <label>
                                <span>{t.region}</span>
                                <input
                                  type="text"
                                  value={searchRegion}
                                  onChange={(event) => setSearchRegion(event.target.value)}
                                />
                              </label>
                              <label>
                                <span>{t.country}</span>
                                <input
                                  type="text"
                                  value={searchCountry}
                                  onChange={(event) => setSearchCountry(event.target.value)}
                                />
                              </label>
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-outline"
                                disabled={lookupBusy}
                                onClick={() => void handleGeocodeAddress()}
                              >
                                {lookupBusy ? t.finding : t.findAddress}
                              </button>
                            </div>

                            <RahmanPinMap
                              latitude={locLat}
                              longitude={locLng}
                              interactive
                              onPinMove={(lat, lng) => {
                                setLocLat(lat);
                                setLocLng(lng);
                              }}
                              ariaLabel={t.composerTitle}
                              className="rahman-publish-map"
                            />
                            <p className="rahman-map-hint">{t.mapPickHint}</p>

                            <div className="juice-form-field">
                              <label htmlFor="chat-loc-label">{t.labelField}</label>
                              <input
                                id="chat-loc-label"
                                type="text"
                                maxLength={240}
                                value={locLabel}
                                placeholder={t.labelPlaceholder}
                                onChange={(event) => setLocLabel(event.target.value)}
                              />
                            </div>

                            <div className="juice-form-field">
                              <label htmlFor="chat-loc-time">{t.timeField}</label>
                              <input
                                id="chat-loc-time"
                                type="time"
                                value={locTime}
                                min={detail.pickupWindowStart ?? undefined}
                                max={detail.pickupWindowEnd ?? undefined}
                                onChange={(event) => setLocTime(event.target.value)}
                              />
                              <p className="juice-field-hint">
                                {detail.chat.listingType === "meal" &&
                                detail.pickupWindowStart &&
                                detail.pickupWindowEnd
                                  ? t.mealTimeHint(detail.pickupWindowStart, detail.pickupWindowEnd)
                                  : t.seatTimeHint}
                              </p>
                            </div>

                            <div className="juice-form-field">
                              <label htmlFor="chat-loc-note">{t.noteField}</label>
                              <input
                                id="chat-loc-note"
                                type="text"
                                maxLength={500}
                                value={locNote}
                                placeholder={t.notePlaceholder}
                                onChange={(event) => setLocNote(event.target.value)}
                              />
                            </div>

                            <div className="juice-address-card-actions">
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-forest"
                                onClick={handleProceedToPreview}
                              >
                                {t.previewBtn}
                              </button>
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-outline"
                                onClick={() => setLocationOpen(false)}
                              >
                                {t.cancelBtn}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="juice-location-preview-step">
                            <h4>{t.previewHeading(detail.chat.counterpartPublicCode)}</h4>
                            <p className="juice-address-card-muted">{t.previewDesc}</p>
                            <div className="juice-address-card-details">
                              <div className="juice-address-card-label">{locLabel}</div>
                              <div className="juice-address-card-time">
                                {t.arrivalTimeLabel}: <strong>{locTime}</strong>{" "}
                                <span>({detail.chat.timeZone})</span>
                              </div>
                              {locNote.trim() && <p className="juice-address-card-note">{locNote}</p>}
                            </div>
                            {locLat !== null && locLng !== null && (
                              <div className="rahman-preview-map-wrap">
                                <RahmanPinMap
                                  latitude={locLat}
                                  longitude={locLng}
                                  interactive={false}
                                  zoom={16}
                                  className="rahman-preview-map"
                                  ariaLabel={t.previewHeading(detail.chat.counterpartPublicCode)}
                                />
                              </div>
                            )}
                            <label className="juice-location-confirm-check">
                              <input
                                type="checkbox"
                                checked={locConfirmed}
                                onChange={(event) => setLocConfirmed(event.target.checked)}
                              />
                              <span>{t.confirmCheckbox(detail.chat.counterpartPublicCode)}</span>
                            </label>
                            <div className="juice-address-card-actions">
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-forest"
                                disabled={!locConfirmed || locBusy}
                                onClick={() => void handleConfirmShareLocation()}
                              >
                                {locBusy
                                  ? t.sharing
                                  : detail.locationCard.state === "shared"
                                    ? t.confirmUpdateBtn
                                    : t.confirmShareBtn}
                              </button>
                              <button
                                type="button"
                                className="juice-btn-sm juice-btn-sm-outline"
                                disabled={locBusy}
                                onClick={() => setLocationStep("edit")}
                              >
                                {t.backToEdit}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </section>

                  {/* Messages Stream */}
                  {detail.messages.length === 0 ? (
                    <p className="juice-chat-empty-thread">{t.noMessages}</p>
                  ) : (
                    detail.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`juice-msg ${msg.isOwn ? "juice-msg-out" : "juice-msg-in"}`}
                      >
                        <div className="juice-msg-meta">
                          <span className="code-ltr">{msg.senderPublicCode}</span>
                          <span>{formatTimeStamp(msg.createdAt, language)}</span>
                        </div>
                        <div className="juice-msg-body">{msg.body}</div>
                      </div>
                    ))
                  )}
                  <div ref={messagesEndRef} />
                </div>

                {sendError && (
                  <div className="juice-chat-send-error" role="alert">
                    {sendError}
                  </div>
                )}

                <form className="juice-chat-input-bar" onSubmit={handleSendMessage}>
                  <input
                    type="text"
                    maxLength={2000}
                    disabled={!detail.chat.canSend || sending}
                    placeholder={
                      detail.chat.canSend
                        ? t.messagePlaceholder
                        : detail.chat.readOnlyReason === "account_stopped"
                          ? t.readOnlyStopped
                          : t.readOnlyCancelled
                    }
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value);
                      setPendingSendId(null);
                    }}
                  />
                  <button
                    type="submit"
                    className="juice-btn-sm juice-btn-sm-forest"
                    disabled={!detail.chat.canSend || sending || !draft.trim()}
                  >
                    {sending ? t.sending : sendError && pendingSendId ? t.retry : t.send}
                  </button>
                </form>
              </>
            )}
          </div>
        </div>
      )}
      {reportTarget && (
        <ReportDialog
          language={language}
          targetType={reportTarget.targetType}
          chatId={reportTarget.chatId}
          locationVersionId={
            reportTarget.targetType === "location_card"
              ? reportTarget.locationVersionId
              : undefined
          }
          onClose={() => setReportTarget(null)}
          onSubmitted={onToast}
        />
      )}
    </section>
  );
}
