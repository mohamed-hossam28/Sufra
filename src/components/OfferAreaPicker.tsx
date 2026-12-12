/// <reference types="google.maps" />

import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import type { DiscoveryArea } from "../lib/listing-discovery";
import { resolveApproximateLocation } from "../lib/api";
import { loadGoogleMaps } from "./googleMaps";

type Language = "en" | "ar";

const copy = {
  en: {
    search: "Search a neighborhood, city, or country",
    current: "Use my approximate location",
    locating: "Finding your area…",
    clear: "All areas",
    locationDenied: "Location access was denied. Search for an area instead.",
    locationUnavailable: "We could not determine your location. Search for an area instead.",
    mapsUnavailable: "Place search is unavailable. You can still browse all areas.",
    manual: "Enter an area manually",
    area: "Neighborhood or area",
    city: "City",
    country: "Country code",
    areaExample: "Example: Nasr City",
    cityExample: "Example: Cairo",
    countryExample: "Example: EG",
    apply: "Apply area",
    manualRequired: "Enter an area, city, and two-letter country code.",
    selected: "Selected area",
  },
  ar: {
    search: "ابحث عن حي أو مدينة أو دولة",
    current: "استخدم موقعي التقريبي",
    locating: "جارٍ تحديد منطقتك…",
    clear: "كل المناطق",
    locationDenied: "تم رفض إذن الموقع. ابحث عن منطقة بدلاً من ذلك.",
    locationUnavailable: "تعذر تحديد موقعك. ابحث عن منطقة بدلاً من ذلك.",
    mapsUnavailable: "البحث عن الأماكن غير متاح. يمكنك تصفح كل المناطق.",
    manual: "أدخل المنطقة يدوياً",
    area: "الحي أو المنطقة",
    city: "المدينة",
    country: "رمز الدولة",
    areaExample: "مثال: مدينة نصر",
    cityExample: "مثال: القاهرة",
    countryExample: "مثال: EG",
    apply: "تطبيق المنطقة",
    manualRequired: "أدخل المنطقة والمدينة ورمز الدولة المكوّن من حرفين.",
    selected: "المنطقة المحددة",
  },
} as const;

interface OfferAreaPickerProps {
  language: Language;
  selectedArea: DiscoveryArea | null;
  onSelect: (area: DiscoveryArea) => void;
  onClear: () => void;
}

export function OfferAreaPicker({ language, selectedArea, onSelect, onClear }: OfferAreaPickerProps) {
  const t = copy[language];
  const searchRef = useRef<HTMLDivElement | null>(null);
  const onSelectRef = useRef(onSelect);
  const [searchError, setSearchError] = useState("");
  const [locationError, setLocationError] = useState("");
  const [locating, setLocating] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualAreaName, setManualAreaName] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualCountryCode, setManualCountryCode] = useState("");

  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!selectedArea) return;
    setManualAreaName(selectedArea.areaName);
    setManualCity(selectedArea.city);
    setManualCountryCode(selectedArea.countryCode);
  }, [selectedArea?.placeId]);

  useEffect(() => {
    let alive = true;
    let autocomplete: google.maps.places.PlaceAutocompleteElement | null = null;
    loadGoogleMaps()
      .then(async () => {
        if (!alive || !searchRef.current) return;
        const places = await google.maps.importLibrary("places") as google.maps.PlacesLibrary;
        if (!alive || !searchRef.current) return;
        autocomplete = new places.PlaceAutocompleteElement();
        autocomplete.setAttribute("aria-label", t.search);
        autocomplete.setAttribute("placeholder", t.search);
        searchRef.current.replaceChildren(autocomplete);
        autocomplete.addEventListener("gmp-select", async (event) => {
          try {
            const place = event.placePrediction.toPlace();
            await place.fetchFields({
              fields: ["id", "displayName", "formattedAddress", "location", "addressComponents"],
            });
            const location = place.location;
            if (!location) throw new Error("Selected place has no location.");
            const components = place.addressComponents || [];
            const readPart = (...types: string[]) =>
              components.find((component) => types.some((type) => component.types.includes(type)))?.longText || "";
            const countryCode = components.find((component) => component.types.includes("country"))?.shortText || "";
            const city =
              readPart("locality", "postal_town", "administrative_area_level_2") ||
              readPart("administrative_area_level_1");
            const areaName =
              readPart("sublocality_level_1", "sublocality", "neighborhood") ||
              place.displayName ||
              city;
            const placeId = place.id || "";
            if (!city || countryCode.length !== 2 || !placeId) {
              throw new Error("Choose a place with a city and country.");
            }
            const address = place.formattedAddress || [areaName, city, countryCode].filter(Boolean).join(", ");
            onSelectRef.current({
              placeId,
              areaName,
              city,
              countryCode: countryCode.toUpperCase(),
              label: address,
              latitude: location.lat(),
              longitude: location.lng(),
            });
            setLocationError("");
            setSearchError("");
          } catch {
            setSearchError(language === "ar" ? "اختر نتيجة مكان تتضمن المدينة والدولة." : "Choose a result with a city and country.");
          }
        });
        setSearchError("");
      })
      .catch(() => {
        if (alive) {
          setSearchError(t.mapsUnavailable);
          setManualOpen(true);
        }
      });
    return () => {
      alive = false;
      autocomplete?.remove();
    };
  }, [language, t.mapsUnavailable, t.search]);

  function useCurrentLocation() {
    setLocationError("");
    if (!navigator.geolocation) {
      setLocationError(t.locationUnavailable);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const latitude = Math.round(position.coords.latitude * 100) / 100;
        const longitude = Math.round(position.coords.longitude * 100) / 100;
        try {
          const resolved = await resolveApproximateLocation({ latitude, longitude, language });
          onSelect({
            placeId: resolved.areaPlaceId,
            areaName: resolved.areaName,
            city: resolved.city,
            countryCode: resolved.countryCode.toUpperCase(),
            label: `${resolved.areaName}, ${resolved.city}, ${resolved.countryCode}`,
            latitude,
            longitude,
          });
        } catch {
          setLocationError(t.locationUnavailable);
        } finally {
          setLocating(false);
        }
      },
      (error) => {
        setLocationError(error.code === error.PERMISSION_DENIED ? t.locationDenied : t.locationUnavailable);
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 },
    );
  }

  function applyManualArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const areaName = manualAreaName.trim();
    const city = manualCity.trim();
    const countryCode = manualCountryCode.trim().toUpperCase();
    if (!areaName || !city || !/^[A-Z]{2}$/.test(countryCode)) {
      setSearchError(t.manualRequired);
      return;
    }
    const placeId = `manual:${countryCode}:${city.toLowerCase()}:${areaName.toLowerCase()}`;
    onSelect({
      placeId,
      areaName,
      city,
      countryCode,
      label: `${areaName}, ${city}, ${countryCode}`,
    });
    setSearchError("");
    setLocationError("");
  }

  return (
    <section className="offer-area-picker" aria-label={t.search}>
      <div className="offer-area-search-row">
        <div ref={searchRef} className="offer-area-google-search" />
        <button type="button" className="juice-btn-secondary" onClick={useCurrentLocation} disabled={locating}>
          {locating ? t.locating : t.current}
        </button>
        <button type="button" className="juice-btn-ghost" onClick={() => setManualOpen((open) => !open)}>
          {t.manual}
        </button>
        {selectedArea && (
          <button type="button" className="juice-btn-ghost" onClick={onClear}>
            {t.clear}
          </button>
        )}
      </div>
      {selectedArea && (
        <p className="offer-area-selected" role="status">
          <strong>{t.selected}:</strong> {selectedArea.label}
        </p>
      )}
      {(searchError || locationError) && <p className="form-error offer-area-error" role="status">{locationError || searchError}</p>}
      {manualOpen && <form className="offer-area-manual" onSubmit={applyManualArea}>
        <label>
          <span>{t.area}</span>
          <input required placeholder={t.areaExample} value={manualAreaName} onChange={(event) => setManualAreaName(event.target.value)} />
        </label>
        <label>
          <span>{t.city}</span>
          <input required placeholder={t.cityExample} value={manualCity} onChange={(event) => setManualCity(event.target.value)} />
        </label>
        <label>
          <span>{t.country}</span>
          <input required maxLength={2} autoCapitalize="characters" placeholder={t.countryExample} value={manualCountryCode} onChange={(event) => setManualCountryCode(event.target.value)} />
        </label>
        <button type="submit" className="juice-btn-primary">{t.apply}</button>
      </form>}
    </section>
  );
}

