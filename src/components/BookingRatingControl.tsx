import { useState } from "react";
import { ApiError, submitRating } from "../lib/api";

type Language = "en" | "ar";

interface BookingRatingControlProps {
  bookingId: string;
  ratingEligibleAt: string;
  status: string;
  existingScore: number | null | undefined;
  language: Language;
  onRated: () => void;
  onToast: (message: string) => void;
}

const copy = {
  en: {
    ratePrompt: "Rate this experience",
    submit: "Submit rating",
    submitting: "Saving…",
    rated: (score: number) => `Rated ${score}/5`,
    saved: "Rating saved.",
    failed: "Could not save rating.",
  },
  ar: {
    ratePrompt: "قيّم هذه التجربة",
    submit: "حفظ التقييم",
    submitting: "جارٍ الحفظ…",
    rated: (score: number) => `تم التقييم ${score}/5`,
    saved: "تم حفظ التقييم.",
    failed: "تعذر حفظ التقييم.",
  },
} as const;

export function BookingRatingControl({
  bookingId,
  ratingEligibleAt,
  status,
  existingScore,
  language,
  onRated,
  onToast,
}: BookingRatingControlProps) {
  const t = copy[language];
  const [selectedScore, setSelectedScore] = useState<number>(5);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (status !== "confirmed") return null;
  if (new Date() < new Date(ratingEligibleAt)) return null;

  if (existingScore !== null && existingScore !== undefined) {
    return (
      <span className="juice-pill is-rated" data-testid="booking-rated-badge">
        ★ {t.rated(existingScore)}
      </span>
    );
  }

  const handleSubmit = async () => {
    setSubmitting(true);
    setError("");
    try {
      await submitRating(bookingId, selectedScore);
      onToast(t.saved);
      onRated();
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : t.failed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="juice-rating-box" data-testid="booking-rating-control">
      <span className="juice-rating-label">{t.ratePrompt}:</span>
      <div className="juice-rating-stars" role="radiogroup" aria-label={t.ratePrompt}>
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            className={`juice-star-btn${selectedScore === value ? " active" : ""}`}
            aria-pressed={selectedScore === value}
            onClick={() => setSelectedScore(value)}
            disabled={submitting}
          >
            {value}★
          </button>
        ))}
      </div>
      <button
        type="button"
        className="juice-btn-primary"
        onClick={() => void handleSubmit()}
        disabled={submitting}
      >
        {submitting ? t.submitting : t.submit}
      </button>
      {error && (
        <span className="juice-inline-error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
