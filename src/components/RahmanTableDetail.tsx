import { useEffect, useState } from "react";
import { Link, useParams } from "wouter";
import { useAuth } from "@clerk/react";
import type { MarketplaceListing } from "../lib/account";
import { cancelListing, getMyListings, getPublicRahmanTable, updateRahmanServiceStatus } from "../lib/api";
import { RahmanPinMap } from "./RahmanPinMap";
import { RahmanVolunteerRoles } from "./RahmanVolunteerRoles";
import { ReportDialog } from "./ReportDialog";

type Language = "en" | "ar";
const messages = {
  en: {
    back: "All offers", loading: "Loading table details…", error: "We could not load this table.",
    retry: "Try again", walkin: "Open walk-in table · no booking required", expected: "Expected walk-in guests",
    status: "Serving status", upcoming: "Upcoming", serving: "Serving now", full: "At capacity", ended: "Ended",
    cancelled: "Cancelled", markServing: "Mark as serving", markFull: "Mark full", cancel: "Cancel table",
    confirmCancel: "Cancel this public table?",
    actionError: "Could not update this table. Please try again.", canceledNote: "This table has been cancelled.",
    endedNote: "This serving window has ended.", publicPin: "Exact public location",
    mapUnavailable: "Map unavailable. The place is shown by its public name and area.",
    share: "Share this table", shareCopied: "Table link copied.", shareSent: "Share sheet opened.",
    shareError: "Could not copy the table link. Copy it from this field.", shareLink: "Public table link",
  },
  ar: {
    back: "كل العروض", loading: "جارٍ تحميل تفاصيل المائدة…", error: "تعذر تحميل هذه المائدة.",
    retry: "حاول مجدداً", walkin: "مائدة مفتوحة للجميع · لا حاجة للحجز", expected: "العدد المتوقع للزوار",
    status: "حالة التقديم", upcoming: "قادمة", serving: "التقديم جارٍ", full: "اكتمل العدد",
    ended: "انتهت", cancelled: "ملغاة", markServing: "بدء التقديم", markFull: "تحديد أنها ممتلئة",
    cancel: "إلغاء المائدة", actionError: "تعذر تحديث المائدة. حاول مرة أخرى.",
    confirmCancel: "هل تريد إلغاء هذه المائدة العامة؟",
    canceledNote: "تم إلغاء هذه المائدة.", endedNote: "انتهت فترة التقديم.", publicPin: "الموقع العام الدقيق",
    mapUnavailable: "الخريطة غير متاحة. يظهر المكان باسمه العام ومنطقته.",
    share: "مشاركة المائدة", shareCopied: "تم نسخ رابط المائدة.", shareSent: "تم فتح نافذة المشاركة.",
    shareError: "تعذر نسخ الرابط. انسخه من هذا الحقل.", shareLink: "رابط المائدة العام",
  },
} as const;

function RahmanMap({ listing, language }: { listing: MarketplaceListing; language: Language }) {
  if (listing.latitude == null || listing.longitude == null) {
    return (
      <div className="rahman-detail-map-wrap">
        <p role="status">{messages[language].mapUnavailable}</p>
      </div>
    );
  }
  return (
    <div className="rahman-detail-map-wrap">
      <RahmanPinMap
        latitude={listing.latitude}
        longitude={listing.longitude}
        interactive
        zoom={16}
        className="rahman-detail-map"
        ariaLabel={messages[language].publicPin}
      />
    </div>
  );
}

export function RahmanTableDetail({ language, setLanguage }: { language: Language; setLanguage: (language: Language) => void }) {
  const { listingId } = useParams<{ listingId: string }>();
  const { isSignedIn } = useAuth();
  const t = messages[language];
  const [listing, setListing] = useState<MarketplaceListing | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [shareStatus, setShareStatus] = useState<"copied" | "shared" | "error" | "">("");
  const [shareFallbackUrl, setShareFallbackUrl] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessage, setReportMessage] = useState("");

  async function load() {
    if (!listingId) return;
    setLoading(true); setError("");
    try {
      const response = await getPublicRahmanTable(listingId);
      setListing(response.listing);
      if (isSignedIn) {
        try { setIsOwner((await getMyListings()).listings.some((own) => own.id === listingId)); } catch { setIsOwner(false); }
      }
    } catch { setError(t.error); } finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [listingId, isSignedIn]);

  async function updateStatus(status: "serving" | "full" | "cancelled") {
    if (!listingId) return;
    if (status === "cancelled" && !window.confirm(t.confirmCancel)) return;
    setActionBusy(true); setActionError("");
    try {
      if (status === "cancelled") await cancelListing(listingId);
      else await updateRahmanServiceStatus(listingId, status);
      await load();
    } catch { setActionError(t.actionError); } finally { setActionBusy(false); }
  }

  async function shareTable() {
    if (!listing) return;
    const url = new URL(`/offers/${listing.id}`, window.location.origin).toString();
    setShareStatus("");
    setShareFallbackUrl("");
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: listing.table_name || listing.public_place_name || "Sufra", url });
        setShareStatus("shared");
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setShareStatus("error");
        setShareFallbackUrl(url);
      }
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard is unavailable.");
      await navigator.clipboard.writeText(url);
      setShareStatus("copied");
    } catch {
      setShareStatus("error");
      setShareFallbackUrl(url);
    }
  }

  const status = listing?.service_status || "upcoming";
  const statusText = status === "serving" ? t.serving : status === "full" ? t.full : status === "ended" ? t.ended : status === "cancelled" ? t.cancelled : t.upcoming;
  return <div className="juice-state-page" dir={language === "ar" ? "rtl" : "ltr"}>
    <header className="site-header">
      <Link href="/offers" className="brand-link" aria-label="Sufra"><img src="/sufra-logo.svg" alt="Sufra سُفرة" /></Link>
      <div className="header-actions"><button className="juice-lang-toggle" type="button" onClick={() => setLanguage(language === "en" ? "ar" : "en")}>{language === "en" ? "العربية" : "English"}</button><Link href="/offers" className="quiet-link">{t.back}</Link></div>
    </header>
    <main className="juice-public-main rahman-detail-main">
      {loading ? <section className="surface-card" aria-busy="true"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-block" /></section>
        : error || !listing ? <section className="juice-empty-state" role="alert"><h1>{error || t.error}</h1><button className="juice-btn-primary" type="button" onClick={() => void load()}>{t.retry}</button></section>
          : <article className="rahman-detail">
            <Link href="/offers?type=rahman" className="inline-nav">{t.back}</Link>
            <div className="rahman-detail-heading"><div><span className="juice-type-badge juice-type-rahman" style={{ position: "static" }}>{language === "ar" ? "مائدة رحمن" : "Rahman table"}</span><h1>{listing.table_name || listing.public_place_name}</h1><p>{listing.public_place_name} · {listing.area_name}, {listing.city}</p></div><span className={`rahman-status status-${status}`} role="status">{statusText}</span></div>
            <div className="rahman-share-actions">
              <button type="button" className="juice-btn-secondary" onClick={() => void shareTable()}>{t.share}</button>
              {isSignedIn && !isOwner && (
                <button
                  type="button"
                  className="juice-btn-ghost"
                  onClick={() => setReportOpen(true)}
                  data-testid="report-rahman-table-btn"
                >
                  {language === "ar" ? "إبلاغ عن هذه المائدة" : "Report this table"}
                </button>
              )}
              {reportMessage && <p role="status">{reportMessage}</p>}
              {shareStatus && (
                <p role={shareStatus === "error" ? "alert" : "status"}>
                  {shareStatus === "copied" ? t.shareCopied : shareStatus === "shared" ? t.shareSent : t.shareError}
                </p>
              )}
              {shareFallbackUrl && (
                <label>
                  <span>{t.shareLink}</span>
                  <input
                    type="url"
                    readOnly
                    value={shareFallbackUrl}
                    onFocus={(event) => event.currentTarget.select()}
                  />
                </label>
              )}
            </div>
            <p className="rahman-walkin">{t.walkin}</p>
            {(status === "cancelled" || status === "ended") && <div className="form-error" role="status">{status === "cancelled" ? t.canceledNote : t.endedNote}</div>}
            <RahmanMap listing={listing} language={language} />
            <div className="rahman-detail-facts"><div><span>{t.status}</span><strong>{statusText}</strong></div><div><span>{t.expected}</span><strong>{listing.expected_walk_in_count ?? "—"}</strong></div><div><span>{language === "ar" ? "الموعد المحلي" : "Local serving window"}</span><strong>{new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { dateStyle: "full", timeZone: listing.time_zone }).format(new Date(listing.start_at))}<br />{new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { timeZone: listing.time_zone, hour: "numeric", minute: "2-digit" }).format(new Date(listing.start_at))}–{new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { timeZone: listing.time_zone, hour: "numeric", minute: "2-digit" }).format(new Date(listing.end_at))} · {listing.time_zone}</strong></div></div>
            <p className="rahman-description">{listing.table_description || listing.description}</p>
            <RahmanVolunteerRoles listing={listing} isOwner={isOwner} language={language} />
            {isOwner && !["ended", "cancelled"].includes(status) && <section className="rahman-owner-actions" aria-label={t.status}>
              {actionError && <p role="alert" className="form-error">{actionError}</p>}
              {status !== "serving" && <button className="juice-btn-primary" disabled={actionBusy} onClick={() => void updateStatus("serving")}>{t.markServing}</button>}
              {status !== "full" && <button className="juice-btn-secondary" disabled={actionBusy} onClick={() => void updateStatus("full")}>{t.markFull}</button>}
              <button className="juice-btn-secondary" disabled={actionBusy} onClick={() => void updateStatus("cancelled")}>{t.cancel}</button>
            </section>}
            {reportOpen && (
              <ReportDialog
                language={language}
                targetType="listing"
                listingId={listing.id}
                onClose={() => setReportOpen(false)}
                onSubmitted={(message) => setReportMessage(message)}
              />
            )}
          </article>}
    </main>
  </div>;
}
