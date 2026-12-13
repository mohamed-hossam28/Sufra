import assert from "node:assert/strict";
import { test } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { PublishedTotalsSummary } from "./PublishedTotalsSummary";

const labels = {
  loading: "Loading totals…",
  error: "Published totals could not be loaded.",
  retry: "Retry totals",
  seat: "seat",
  seats: "seats",
  meal: "meal",
  meals: "meals",
  table: "table",
  tables: "tables",
};

test("published totals summary renders an accessible loading state", () => {
  const markup = renderToStaticMarkup(
    <PublishedTotalsSummary
      direction="ltr"
      title="Published totals"
      scope="All areas · Any date"
      loading
      error={false}
      totals={null}
      note=""
      labels={labels}
      onRetry={() => {}}
    />,
  );

  assert.match(markup, /dir="ltr"/);
  assert.match(markup, /role="status" aria-busy="true"/);
  assert.match(markup, /Loading totals/);
});

test("published totals summary exposes a retry action after a load error", () => {
  const markup = renderToStaticMarkup(
    <PublishedTotalsSummary
      direction="rtl"
      title="إجمالي المنشور"
      scope="المقطم، القاهرة · ١٢ يناير ٢٠٢٧"
      loading={false}
      error
      totals={null}
      note=""
      labels={{ ...labels, error: "تعذر تحميل الإجماليات.", retry: "إعادة المحاولة" }}
      onRetry={() => {}}
    />,
  );

  assert.match(markup, /dir="rtl"/);
  assert.match(markup, /role="alert"/);
  assert.match(markup, /تعذر تحميل الإجماليات/);
  assert.match(markup, /إعادة المحاولة/);
});

test("published totals summary renders scoped totals and a nearby-area warning", () => {
  const markup = renderToStaticMarkup(
    <PublishedTotalsSummary
      direction="ltr"
      title="Published totals"
      scope="Moqattam, Cairo · nearby · Jan 12, 2027"
      loading={false}
      error={false}
      totals={{ seats: 3, meals: 5, tables: 1 }}
      note="Nearby totals may omit one area without a map location."
      labels={labels}
      onRetry={() => {}}
    />,
  );

  assert.match(markup, /data-testid="published-totals"/);
  assert.match(markup, /3 seats/);
  assert.match(markup, /5 meals/);
  assert.match(markup, /1 table/);
  assert.match(markup, /Moqattam, Cairo/);
  assert.match(markup, /Nearby totals may omit one area/);
});
