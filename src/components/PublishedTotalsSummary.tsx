import type { PublishedTotals } from "../lib/dashboard";

interface PublishedTotalsSummaryProps {
  direction: "ltr" | "rtl";
  className?: string;
  title: string;
  scope: string;
  loading: boolean;
  error: boolean;
  totals: PublishedTotals | null;
  note: string;
  labels: {
    loading: string;
    error: string;
    retry: string;
    seat: string;
    seats: string;
    meal: string;
    meals: string;
    table: string;
    tables: string;
  };
  onRetry: () => void;
}

export function PublishedTotalsSummary({
  direction,
  className = "",
  title,
  scope,
  loading,
  error,
  totals,
  note,
  labels,
  onRetry,
}: PublishedTotalsSummaryProps) {
  return (
    <div className={`juice-published-summary ${className}`.trim()} dir={direction}>
      <div className="juice-published-label">{title}</div>
      <div className="juice-published-scope">{scope}</div>
      {loading ? (
        <div className="juice-published-state" role="status" aria-busy="true">
          {labels.loading}
        </div>
      ) : error ? (
        <div className="juice-published-state is-error" role="alert">
          <span>{labels.error}</span>
          <button type="button" onClick={onRetry}>
            {labels.retry}
          </button>
        </div>
      ) : totals ? (
        <>
          <div className="juice-published-row" data-testid="published-totals">
            <span>{totals.seats} {totals.seats === 1 ? labels.seat : labels.seats}</span>
            <span>{totals.meals} {totals.meals === 1 ? labels.meal : labels.meals}</span>
            <span>{totals.tables} {totals.tables === 1 ? labels.table : labels.tables}</span>
          </div>
          {note && <p className="juice-published-note" role="status">{note}</p>}
        </>
      ) : null}
    </div>
  );
}
