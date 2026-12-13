/// <reference types="google.maps" />

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { MarketplaceListing, OfferKind } from "../lib/account";
import type { PublishedTotals } from "../lib/dashboard";
import { getDashboardAreaOptions, getListings, getPublishedTotals } from "../lib/api";
import { OfferCard } from "./MarketplaceViews";
import { OfferAreaPicker } from "./OfferAreaPicker";
import { PublishedTotalsSummary } from "./PublishedTotalsSummary";
import { resolveApproximateListingCenter } from "./googleMaps";
import {
  distanceBetweenKm,
  filterMarketplaceListings,
  formatDistanceFromSelectedArea,
} from "../lib/listing-discovery";
import type { ApproximateCenter, DiscoveryArea } from "../lib/listing-discovery";

type Language = "en" | "ar";
const text = {
  en: {
    title: "Offers around the table",
    subtitle: "Browse neighborhood iftar offers. Rahman tables are open walk-in gatherings; seats and meals show approximate areas only.",
    all: "All offers", seat: "Iftar seats", meal: "Extra meals", rahman: "Rahman tables",
    date: "Event date", anyDate: "Any date", list: "List", map: "Map", exact: "Exact public pin",
    approximate: "Approximate area only", empty: "No available offers match these filters.",
    retry: "Try again", failed: "Offers could not be loaded.", signIn: "Sign in", join: "Join Sufra",
    mapHint: "Exact pins mark public Rahman tables. Seats and meals are approximate areas, never private addresses.",
    mapFailed: "The map could not load. Approximate area labels are still available below.",
    upcoming: "Upcoming", serving: "Serving now", full: "At capacity",
    walkins: "expected walk-ins", nearby: "Include nearby areas in the same country",
    totalsTitle: "Published totals",
    totalsAllScope: "All dates · All areas",
    totalsLoading: "Loading published totals…",
    totalsError: "Published totals could not be loaded.",
    totalsSeat: "published seat",
    totalsSeats: "published seats",
    totalsMeal: "published meal",
    totalsMeals: "published meals",
    totalsTable: "Rahman table",
    totalsTables: "Rahman tables",
    totalsNearbySuffix: "+ nearby",
    totalsNearbyPartial: (count: number) =>
      `${count} nearby area${count === 1 ? "" : "s"} could not be checked by distance and may be omitted.`,
  },
  ar: {
    title: "عروض الإفطار حول المائدة",
    subtitle: "تصفح عروض الإفطار في الأحياء. موائد الرحمن مفتوحة للجميع دون حجز؛ وتعرض المقاعد والوجبات مناطق تقريبية فقط.",
    all: "كل العروض", seat: "مقاعد إفطار", meal: "وجبات إضافية", rahman: "موائد الرحمن",
    date: "تاريخ الفعالية", anyDate: "كل التواريخ", list: "قائمة", map: "خريطة", exact: "موقع عام دقيق",
    approximate: "منطقة تقريبية فقط", empty: "لا توجد عروض متاحة تطابق هذه التصفية.",
    retry: "حاول مجدداً", failed: "تعذر تحميل العروض.", signIn: "تسجيل الدخول", join: "انضم إلى سُفرة",
    mapHint: "الدبابيس الدقيقة لموائد الرحمن العامة. أما المقاعد والوجبات فتظهر مناطق تقريبية فقط.",
    mapFailed: "تعذر تحميل الخريطة. لا تزال أسماء المناطق التقريبية متاحة أدناه.",
    upcoming: "قادمة", serving: "التقديم جارٍ", full: "اكتمل العدد",
    walkins: "زائر متوقع", nearby: "ضم المناطق القريبة في الدولة نفسها",
    totalsTitle: "إجماليات المنشورات",
    totalsAllScope: "كل التواريخ · كل المناطق",
    totalsLoading: "جارٍ تحميل إجماليات المنشورات…",
    totalsError: "تعذر تحميل إجماليات المنشورات.",
    totalsSeat: "مقعد منشور",
    totalsSeats: "مقاعد منشورة",
    totalsMeal: "وجبة منشورة",
    totalsMeals: "وجبات منشورة",
    totalsTable: "مائدة رحمن",
    totalsTables: "موائد رحمن",
    totalsNearbySuffix: "+ المناطق القريبة",
    totalsNearbyPartial: (count: number) =>
      `تعذر فحص المسافة لعدد ${count} من المناطق القريبة وقد لا تظهر ضمن الإجمالي.`,
  },
} as const;

export function SharedOffersMap({ listings, language }: { listings: MarketplaceListing[]; language: Language }) {
  const [error, setError] = useState(false);
  const mapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = mapRef.current;
    if (!container) return;

    let alive = true;
    setError(false);

    let map: L.Map;
    try {
      map = L.map(container, {
        center: [30.0444, 31.2357],
        zoom: 11,
        scrollWheelZoom: false,
        attributionControl: true,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
    } catch {
      setError(true);
      return;
    }

    const layerGroup = L.layerGroup().addTo(map);
    const pinIcon = L.divIcon({
      className: "rahman-leaflet-pin-wrap",
      html: '<span class="rahman-leaflet-pin" aria-hidden="true"></span>',
      iconSize: [30, 38],
      iconAnchor: [15, 36],
    });

    const escapeHtml = (value: string) => value.replace(/[<>&"]/g, "");
    const pinned = listings.filter((item) => item.type === "rahman" && item.latitude !== null && item.longitude !== null);
    const approximate = listings.filter((item) => item.type !== "rahman");

    const boundsPoints: L.LatLngExpression[] = [];

    pinned.forEach((listing) => {
      const point: [number, number] = [listing.latitude!, listing.longitude!];
      boundsPoints.push(point);
      const safeTitle = escapeHtml(listing.table_name || "Rahman table");
      const safePlace = escapeHtml(listing.public_place_name || `${listing.area_name}, ${listing.city}`);
      L.marker(point, { icon: pinIcon })
        .bindPopup(`<strong>${safeTitle}</strong><br>${safePlace}`)
        .addTo(layerGroup);
    });

    if (boundsPoints.length > 0) {
      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 13);
      } else {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [48, 48] });
      }
    }

    void Promise.all(
      approximate.slice(0, 25).map((listing) => resolveApproximateListingCenter(listing)),
    ).then((approximateCenters) => {
      if (!alive) return;
      approximate.slice(0, 25).forEach((listing, index) => {
        const center = approximateCenters[index];
        if (!center) return;
        const point: [number, number] = [center.lat, center.lng];
        boundsPoints.push(point);
        const isSeat = listing.type === "seat";
        L.circle(point, {
          radius: 1100,
          fillColor: isSeat ? "#c88a1a" : "#795077",
          fillOpacity: 0.18,
          color: isSeat ? "#a86e08" : "#624268",
          opacity: 0.75,
          weight: 1.5,
        })
          .bindPopup(
            `<strong>${escapeHtml(isSeat ? text[language].seat : text[language].meal)}</strong><br>${escapeHtml(listing.area_name)}, ${escapeHtml(listing.city)} · ${escapeHtml(text[language].approximate)}`,
          )
          .addTo(layerGroup);
      });

      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 13);
      } else if (boundsPoints.length > 1) {
        map.fitBounds(L.latLngBounds(boundsPoints), { padding: [48, 48] });
      }
      map.invalidateSize();
    });

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    resizeObserver?.observe(container);
    const frameId = requestAnimationFrame(() => map.invalidateSize());

    return () => {
      alive = false;
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      layerGroup.clearLayers();
      map.remove();
    };
  }, [language, listings]);

  const copy = text[language];
  const approximate = listings.filter((item) => item.type !== "rahman");
  return <section className="public-map-surface" aria-label={copy.map}>
    <div className="juice-map-container public-google-map">
      <div ref={mapRef} role="application" aria-label={copy.map} style={{ width: "100%", height: "100%", minHeight: 380 }} />
      <p className="juice-map-legend">{error ? copy.mapFailed : copy.mapHint}</p>
    </div>
    {!!approximate.length && <aside className="approximate-area-list" aria-label={copy.approximate}>
      <h2>{copy.approximate}</h2>
      <ul>{approximate.map((listing) => <li key={listing.id}><span>{listing.area_name}, {listing.city}</span><small>{listing.type === "seat" ? text[language].seat : text[language].meal}</small></li>)}</ul>
    </aside>}
  </section>;
}

export function PublicOffersPage({ language, setLanguage }: { language: Language; setLanguage: (language: Language) => void }) {
  const t = text[language];
  const [, navigate] = useLocation();
  const params = new URLSearchParams(window.location.search);
  const initialKind = params.get("type");
  const [kind, setKind] = useState<"all" | OfferKind>(initialKind === "rahman" || initialKind === "seat" || initialKind === "meal" ? initialKind : "all");
  const [date, setDate] = useState(params.get("date") || "");
  const [mode, setMode] = useState<"list" | "map">("list");
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [selectedArea, setSelectedArea] = useState<DiscoveryArea | null>(null);
  const [includeNearby, setIncludeNearby] = useState(false);
  const [areaCenters, setAreaCenters] = useState<Map<string, ApproximateCenter>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [publishedTotals, setPublishedTotals] = useState<PublishedTotals | null>(null);
  const [publishedTotalsLoading, setPublishedTotalsLoading] = useState(true);
  const [publishedTotalsError, setPublishedTotalsError] = useState(false);
  const [publishedTotalsNote, setPublishedTotalsNote] = useState("");
  const dashboardRequestIdRef = useRef(0);
  const isAr = language === "ar";

  const refreshPublishedTotals = useCallback(async () => {
    const requestId = ++dashboardRequestIdRef.current;
    setPublishedTotalsLoading(true);
    setPublishedTotalsError(false);
    setPublishedTotalsNote("");
    try {
      let areaPlaceIds: string[] = [];
      let unresolvedNearbyAreas = 0;

      if (selectedArea) {
        const areaOptions = await getDashboardAreaOptions({
          eventDate: date || undefined,
          countryCode: selectedArea.countryCode,
        });
        if (requestId !== dashboardRequestIdRef.current) return;

        const normalizeText = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
        const matchedAreas = areaOptions.areas.filter((area) => {
          if (area.area_place_id === selectedArea.placeId) return true;
          const targetArea = normalizeText(selectedArea.areaName);
          const targetLabel = normalizeText(selectedArea.label);
          const candidateArea = normalizeText(area.area_name);
          const city = normalizeText(selectedArea.city);
          return (
            (targetArea.length > 1 && candidateArea === targetArea) ||
            (targetLabel.length > 1 && candidateArea === targetLabel) ||
            (city.length > 1 && normalizeText(area.city) === city && targetArea === city)
          );
        });
        areaPlaceIds = matchedAreas.length > 0
          ? matchedAreas.map((area) => area.area_place_id)
          : [selectedArea.placeId];

        if (
          includeNearby &&
          selectedArea.latitude !== undefined &&
          selectedArea.longitude !== undefined
        ) {
          const candidates = areaOptions.areas.filter((area) => !areaPlaceIds.includes(area.area_place_id));
          const nearbyIds: string[] = [];
          if (candidates.length > 0) {
            const centers = await Promise.all(
              candidates.map((area) =>
                resolveApproximateListingCenter({
                  area_place_id: area.area_place_id,
                  area_name: area.area_name,
                  city: area.city,
                  country_code: area.country_code,
                }),
              ),
            );
            if (requestId !== dashboardRequestIdRef.current) return;
            candidates.forEach((area, index) => {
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
        eventDate: date || undefined,
        countryCode: selectedArea?.countryCode,
        areaPlaceIds,
      });
      if (requestId !== dashboardRequestIdRef.current) return;
      setPublishedTotals(response.totals);
      if (unresolvedNearbyAreas > 0) {
        setPublishedTotalsNote(t.totalsNearbyPartial(unresolvedNearbyAreas));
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
  }, [date, includeNearby, selectedArea, t]);

  useEffect(() => {
    void refreshPublishedTotals();
    return () => {
      dashboardRequestIdRef.current += 1;
    };
  }, [refreshPublishedTotals]);

  const publishedTotalsScope = useMemo(() => {
    if (!date && !selectedArea) return t.totalsAllScope;
    const parts: string[] = [];
    if (date) parts.push(date);
    if (selectedArea) {
      parts.push(
        includeNearby
          ? `${selectedArea.label} ${t.totalsNearbySuffix}`
          : selectedArea.label,
      );
    }
    return parts.join(" · ");
  }, [date, includeNearby, selectedArea, t]);

  async function refresh() {
    setLoading(true); setError(false);
    try {
      const result = await getListings();
      setListings(result.listings.filter((item) => item.type !== "rahman" || (!["cancelled", "ended"].includes(item.service_status || "") && item.status !== "cancelled")));
    } catch { setError(true); } finally { setLoading(false); }
  }
  useEffect(() => { void refresh(); }, []);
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
    }))
      .then((results) => {
        if (canceled) return;
        setAreaCenters(new Map(results.filter((entry): entry is readonly [string, ApproximateCenter] => entry[1] !== null)));
      });
    return () => { canceled = true; };
  }, [includeNearby, listings, selectedArea]);
  const filtered = useMemo(() => filterMarketplaceListings(listings, {
    kind,
    eventDate: date,
    area: selectedArea,
    includeNearby,
    centers: areaCenters,
  }), [areaCenters, date, includeNearby, kind, listings, selectedArea]);
  const filters: Array<"all" | OfferKind> = ["all", "seat", "meal", "rahman"];

  return <div className="juice-state-page" dir={isAr ? "rtl" : "ltr"}>
    <header className="site-header">
      <Link href="/" className="brand-link" aria-label="Sufra"><img src="/sufra-logo.svg" alt="Sufra سُفرة" /></Link>
      <nav className="header-actions" aria-label={isAr ? "التنقل" : "Navigation"}>
        <button type="button" className="juice-lang-toggle" onClick={() => setLanguage(isAr ? "en" : "ar")}>{isAr ? "English" : "العربية"}</button>
        <Link href="/sign-in" className="quiet-link">{t.signIn}</Link><Link href="/sign-up" className="header-cta">{t.join}</Link>
      </nav>
    </header>
    <main className="juice-public-main public-offers-main">
      <div className="juice-page-header"><div><span className="eyebrow">{isAr ? "سُفرة · اكتشف" : "SUFRA · DISCOVER"}</span><h1 className="juice-page-title">{t.title}</h1><p className="juice-public-subtitle">{t.subtitle}</p></div>
        <div className="juice-view-toggle" role="group" aria-label={isAr ? "طريقة العرض" : "View mode"}>
          <button type="button" className={mode === "list" ? "active" : ""} onClick={() => setMode("list")}>{t.list}</button>
          <button type="button" className={mode === "map" ? "active" : ""} onClick={() => setMode("map")}>{t.map}</button>
        </div>
      </div>
      <div className="juice-controls-row">
        <div className="juice-filter-chips" role="tablist" aria-label={isAr ? "أنواع العروض" : "Offer types"}>
          {filters.map((value) => <button key={value} type="button" role="tab" aria-selected={kind === value} className={`juice-chip${kind === value ? " active" : ""}`} onClick={() => setKind(value)}>{value === "all" ? t.all : t[value]}</button>)}
        </div>
        <label className="public-date-filter">{t.date}<input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></label>
      </div>
      <OfferAreaPicker
        language={language}
        selectedArea={selectedArea}
        onSelect={(area) => { setSelectedArea(area); setIncludeNearby(false); }}
        onClear={() => { setSelectedArea(null); setIncludeNearby(false); }}
      />
      {selectedArea && selectedArea.latitude !== undefined && selectedArea.longitude !== undefined && <label className="nearby-area-toggle">
        <input type="checkbox" checked={includeNearby} onChange={(event) => setIncludeNearby(event.target.checked)} />
        <span>{t.nearby}</span>
      </label>}
      <PublishedTotalsSummary
        direction={isAr ? "rtl" : "ltr"}
        className="public-published-summary"
        title={t.totalsTitle}
        scope={publishedTotalsScope}
        loading={publishedTotalsLoading}
        error={publishedTotalsError}
        totals={publishedTotals}
        note={publishedTotalsNote}
        labels={{
          loading: t.totalsLoading,
          error: t.totalsError,
          retry: t.retry,
          seat: t.totalsSeat,
          seats: t.totalsSeats,
          meal: t.totalsMeal,
          meals: t.totalsMeals,
          table: t.totalsTable,
          tables: t.totalsTables,
        }}
        onRetry={() => void refreshPublishedTotals()}
      />
      {loading ? <div className="juice-offers-grid" aria-busy="true" aria-label={isAr ? "جارٍ تحميل العروض" : "Loading offers"}>{[0,1,2].map((item) => <div key={item} className="surface-card"><div className="skeleton skeleton-block" /><div className="skeleton skeleton-line" /></div>)}</div>
        : error ? <section className="juice-empty-state" role="alert"><h2>{t.failed}</h2><button type="button" className="juice-btn-primary" onClick={() => void refresh()}>{t.retry}</button></section>
          : mode === "map" ? <SharedOffersMap listings={filtered} language={language} />
             : filtered.length ? <div className="juice-offers-grid">{filtered.map((listing) => {
               const center = areaCenters.get(listing.id);
               const distanceLabel = selectedArea?.latitude !== undefined && selectedArea.longitude !== undefined && includeNearby && center && listing.type !== "rahman"
                 ? formatDistanceFromSelectedArea(distanceBetweenKm(
                   { lat: selectedArea.latitude, lng: selectedArea.longitude },
                   center,
                 ), language)
                 : undefined;
               return listing.type === "rahman"
                 ? <RahmanOfferCard key={listing.id} listing={listing} language={language} />
                 : <OfferCard key={listing.id} listing={listing} language={language} isOwn={false} distanceLabel={distanceLabel} onRequest={() => navigate(`/sign-in?returnTo=${encodeURIComponent("/offers")}`)} onManageOwn={() => undefined} />;
             })}</div>
              : <section className="juice-empty-state"><h2>{t.empty}</h2><button className="juice-btn-secondary" type="button" onClick={() => { setKind("all"); setDate(""); }}>{t.all}</button></section>}
    </main>
  </div>;
}

function RahmanOfferCard({ listing, language }: { listing: MarketplaceListing; language: Language }) {
  const t = text[language];
  const serviceStatus = listing.service_status === "serving" ? t.serving : listing.service_status === "full" ? t.full : t.upcoming;
  const date = new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { dateStyle: "medium", timeZone: listing.time_zone }).format(new Date(listing.start_at));
  return <article className="juice-offer-card rahman-offer-card">
    <div className="juice-offer-media rahman-media"><span className="juice-type-badge juice-type-rahman">{t.rahman}</span><span className="rahman-pin-mark" aria-hidden="true" /></div>
    <div className="juice-offer-body"><h2 className="juice-offer-title">{listing.table_name || listing.public_place_name}</h2>
      <div className="juice-offer-meta"><div className="juice-meta-line">{listing.public_place_name}, {listing.area_name}, {listing.city} · {t.exact}</div><div className="juice-meta-line">{date} · {new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { timeZone: listing.time_zone, hour: "numeric", minute: "2-digit" }).format(new Date(listing.start_at))}–{new Intl.DateTimeFormat(language === "ar" ? "ar-EG" : "en-US", { timeZone: listing.time_zone, hour: "numeric", minute: "2-digit" }).format(new Date(listing.end_at))}</div><div className="juice-meta-line"><strong>{serviceStatus}</strong> · {listing.expected_walk_in_count ?? 0} {t.walkins}</div>{(listing.volunteer_role_count ?? 0) > 0 && <div className="juice-meta-line rahman-volunteer-pill">{language === "ar" ? `تحتاج متطوعين · ${listing.open_volunteer_slots ?? 0} مقاعد متاحة` : `Volunteers needed · ${listing.open_volunteer_slots ?? 0} slots open`}</div>}</div>
      <p>{listing.table_description || listing.description}</p><Link href={`/offers/${encodeURIComponent(listing.id)}`} className="juice-btn-primary">{language === "ar" ? "تفاصيل المائدة" : "Table details"}</Link>
    </div>
  </article>;
}
