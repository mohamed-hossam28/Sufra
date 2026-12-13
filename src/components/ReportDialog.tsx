import { useState } from "react";
import { ApiError, submitReport } from "../lib/api";

type Language = "en" | "ar";

interface ReportDialogProps {
  language: Language;
  targetType: "listing" | "chat" | "location_card";
  listingId?: string;
  chatId?: string;
  locationVersionId?: string;
  onClose: () => void;
  onSubmitted: (message: string) => void;
}

const copy = {
  en: {
    titleListing: "Report this offer",
    titleChat: "Report this conversation",
    titleLocation: "Report shared location card",
    privacyNote: "Your report is private. The reported user will not see who filed it.",
    locationNote: "Only the exact shared location version shown here will be preserved for reviewers.",
    reasonLabel: "Reason",
    noteLabel: "Optional details",
    notePlaceholder: "Share context that helps reviewers understand what happened…",
    cancel: "Cancel",
    submit: "Submit report",
    submitting: "Submitting…",
    submitted: "Report submitted privately to the review queue.",
    failed: "Could not submit report. Please try again.",
    reasons: [
      { value: "safety", label: "Safety concern" },
      { value: "harassment", label: "Harassment or disrespect" },
      { value: "misleading", label: "Misleading offer details" },
      { value: "wrong_location", label: "Incorrect or unsafe location" },
      { value: "no_show", label: "No-show or unfulfilled booking" },
      { value: "inappropriate_content", label: "Inappropriate content" },
      { value: "other", label: "Other" },
    ],
  },
  ar: {
    titleListing: "إبلاغ عن هذا العرض",
    titleChat: "إبلاغ عن هذه المحادثة",
    titleLocation: "إبلاغ عن بطاقة الموقع المشترك",
    privacyNote: "بلاغك خاص تماماً، ولن يرى الطرف المُبلَّغ عنه هويتك.",
    locationNote: "تُحفظ نسخة بطاقة الموقع الظاهرة هنا فقط للمراجعين.",
    reasonLabel: "سبب البلاغ",
    noteLabel: "تفاصيل إضافية (اختياري)",
    notePlaceholder: "اكتب سياقاً يساعد المراجعين على فهم ما حدث…",
    cancel: "إلغاء",
    submit: "إرسال البلاغ",
    submitting: "جارٍ الإرسال…",
    submitted: "تم إرسال البلاغ بسرّية إلى طابور المراجعة.",
    failed: "تعذر إرسال البلاغ. حاول مجدداً.",
    reasons: [
      { value: "safety", label: "مشكلة أمان" },
      { value: "harassment", label: "مضايقة أو إساءة" },
      { value: "misleading", label: "معلومات مضللة في العرض" },
      { value: "wrong_location", label: "موقع غير صحيح أو غير آمن" },
      { value: "no_show", label: "عدم حضور أو إخلال بالحجز" },
      { value: "inappropriate_content", label: "محتوى غير لائق" },
      { value: "other", label: "سبب آخر" },
    ],
  },
} as const;

export function ReportDialog({
  language,
  targetType,
  listingId,
  chatId,
  locationVersionId,
  onClose,
  onSubmitted,
}: ReportDialogProps) {
  const t = copy[language];
  const [reason, setReason] = useState<string>(
    targetType === "location_card" ? "wrong_location" : "safety",
  );
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const title =
    targetType === "listing"
      ? t.titleListing
      : targetType === "location_card"
        ? t.titleLocation
        : t.titleChat;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await submitReport({
        targetType,
        listingId,
        chatId,
        locationVersionId,
        reason,
        note: note.trim() || undefined,
      });
      onSubmitted(t.submitted);
      onClose();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.failed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="juice-drawer-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="juice-drawer" dir={language === "ar" ? "rtl" : "ltr"}>
        <div className="juice-drawer-header">
          <h2>{title}</h2>
          <button type="button" className="juice-btn-ghost" onClick={onClose}>
            {t.cancel}
          </button>
        </div>

        <p className="juice-muted-note">{t.privacyNote}</p>
        {targetType === "location_card" && (
          <p className="juice-muted-note">{t.locationNote}</p>
        )}

        <form onSubmit={handleSubmit} className="juice-form-stack">
          <label className="juice-field">
            <span>{t.reasonLabel}</span>
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              {t.reasons.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="juice-field">
            <span>{t.noteLabel}</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t.notePlaceholder}
            />
          </label>

          {error && (
            <p className="juice-error-banner" role="alert">
              {error}
            </p>
          )}

          <div className="juice-drawer-actions">
            <button type="button" className="juice-btn-ghost" onClick={onClose} disabled={submitting}>
              {t.cancel}
            </button>
            <button type="submit" className="juice-btn-primary" disabled={submitting}>
              {submitting ? t.submitting : t.submit}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
