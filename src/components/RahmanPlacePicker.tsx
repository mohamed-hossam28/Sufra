/// <reference types="google.maps" />

import { useEffect, useRef, useState } from "react";
import { loadGoogleMaps } from "./googleMaps";
import "./RahmanPlacePicker.css";

type Language = "en" | "ar";
type PlaceDetails = {
  name: string;
  placeId: string;
  area: string;
  city: string;
  countryCode: string;
  latitude: number;
  longitude: number;
};

export function RahmanPlacePicker({
  language,
  onPlace,
  onPin,
  onClear,
}: {
  language: Language;
  onPlace: (place: PlaceDetails) => void;
  onPin: (latitude: number, longitude: number) => void;
  onClear: () => void;
}) {
  const isArabic = language === "ar";
  const [method, setMethod] = useState<"device" | "manual">("device");
  const [mapError, setMapError] = useState("");
  const [geoError, setGeoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [status, setStatus] = useState("");
  const [address, setAddress] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualRegion, setManualRegion] = useState("");
  const [manualCountry, setManualCountry] = useState("");
  const [manualError, setManualError] = useState("");
  const [coordinateFallback, setCoordinateFallback] = useState(false);
  const [manualCountryCode, setManualCountryCode] = useState("");
  const [manualLatitude, setManualLatitude] = useState("");
  const [manualLongitude, setManualLongitude] = useState("");
  const mapRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<google.maps.Marker | null>(null);
  const mapInstanceRef = useRef<google.maps.Map | null>(null);
  const onPlaceRef = useRef(onPlace);
  const onPinRef = useRef(onPin);
  const onClearRef = useRef(onClear);
  onPlaceRef.current = onPlace;
  onPinRef.current = onPin;
  onClearRef.current = onClear;

  const copy = isArabic ? {
    device: "استخدام موقع الجهاز",
    manual: "إدخال العنوان يدوياً",
    intro: "حدد مكاناً عاماً يمكن للضيوف الوصول إليه.",
    publicWarning: "تنبيه: سيظهر الدبوس الدقيق والعنوان اللذان تنشرهما للجميع. لا تستخدم عنوان منزل خاص.",
    deviceHint: "سنطلب موقعاً عالي الدقة من جهازك ونحوّله إلى عنوان، ثم نضع الدبوس الدقيق.",
    locating: "جارٍ تحديد موقع الجهاز…",
    useDevice: "تحديد موقعي الحالي",
    street: "عنوان الشارع",
    streetPlaceholder: "رقم المبنى واسم الشارع",
    city: "المدينة",
    region: "المنطقة الإدارية",
    regionHint: "الولاية أو المقاطعة أو المحافظة أو الإقليم",
    country: "الدولة",
    countryPlaceholder: "اسم الدولة",
    geocode: "تحديد هذا العنوان",
    geocoding: "جارٍ تحديد العنوان…",
    mapHint: "يمكنك سحب الدبوس لضبط نقطة الوصول العامة بدقة.",
    mapFailed: "تعذر تحميل الخريطة. يمكنك إدخال العنوان أعلاه وتحديده؛ ستظل بيانات الموقع الدقيقة مطلوبة قبل النشر.",
    retry: "إعادة تحميل الخريطة",
    locateFailed: "تعذر الحصول على موقع الجهاز. تحقق من إذن الموقع أو أدخل العنوان يدوياً.",
    geoAddressFallback: "تم تحديد إحداثيات الجهاز، لكن تعذر تحويلها إلى عنوان. أدخل عنوان الشارع والمدينة والمنطقة والدولة لتأكيد الدبوس.",
    addressFailed: "تعذر العثور على هذا العنوان. أضف تفاصيل أكثر أو تحقق من كتابته.",
    addressRequired: "أدخل عنوان الشارع والمدينة والمنطقة الإدارية والدولة.",
    latitude: "خط العرض",
    longitude: "خط الطول",
    countryCode: "رمز الدولة من حرفين",
    useCoordinates: "استخدام العنوان والإحداثيات",
    coordinatesRequired: "أدخل رمز الدولة من حرفين وإحداثيات صحيحة.",
    statusPrefix: "تم تحديد الموقع: ",
  } : {
    device: "Use device location",
    manual: "Enter address manually",
    intro: "Choose a public place guests can reach.",
    publicWarning: "Public location: the exact pin and address you publish will be visible to everyone. Do not use a private home address.",
    deviceHint: "We’ll request a high-accuracy device location, turn it into an address, and set the exact pin.",
    locating: "Finding device location…",
    useDevice: "Use my current location",
    street: "Street address",
    streetPlaceholder: "Building number and street name",
    city: "City",
    region: "Administrative region",
    regionHint: "State, province, governorate, or region",
    country: "Country",
    countryPlaceholder: "Country name",
    geocode: "Find this address",
    geocoding: "Finding address…",
    mapHint: "Drag the pin to fine-tune the public arrival point.",
    mapFailed: "The map could not load. Enter the address above and locate it; exact location details are still required before publishing.",
    retry: "Retry map",
    locateFailed: "Could not get your device location. Check location permission or enter the address manually.",
    geoAddressFallback: "Device coordinates were found, but the address lookup failed. Enter the street, city, region, and country to confirm the pin.",
    addressFailed: "We couldn’t find this address. Add more detail or check the spelling.",
    addressRequired: "Enter a street address, city, administrative region, and country.",
    latitude: "Latitude",
    longitude: "Longitude",
    countryCode: "Two-letter country code",
    useCoordinates: "Use address and coordinates",
    coordinatesRequired: "Enter a two-letter country code and valid coordinates.",
    statusPrefix: "Location set: ",
  };

  function countryCodeFrom(results: google.maps.GeocoderResult[]): string {
    for (const result of results) {
      const component = result.address_components.find((item) => item.types.includes("country"));
      if (component?.short_name) return component.short_name.toUpperCase();
    }
    return "";
  }

  function partsFrom(results: google.maps.GeocoderResult[]) {
    const components = results[0]?.address_components ?? [];
    const get = (...types: string[]) =>
      components.find((component) => types.some((type) => component.types.includes(type)))?.long_name ?? "";
    const city = get("locality", "postal_town", "administrative_area_level_2", "administrative_area_level_1");
    const region = get("administrative_area_level_1", "administrative_area_level_2");
    const area = region || get("neighborhood", "sublocality", "sublocality_level_1") || city;
    const countryCode = countryCodeFrom(results);
    const streetNumber = get("street_number");
    const street = get("route");
    const name = [streetNumber, street].filter(Boolean).join(" ") || results[0]?.formatted_address || "";
    return { city, region, area, countryCode, name };
  }

  function setGeocodedLocation(
    results: google.maps.GeocoderResult[],
    location: google.maps.LatLng,
    cityFallback = "",
  ) {
    const parts = partsFrom(results);
    const label = results[0]?.formatted_address || parts.name;
    const latitude = location.lat();
    const longitude = location.lng();
    const city = parts.city || cityFallback;
    if (!city || !parts.countryCode) throw new Error("Geocoding did not return city and country.");
    const placeId = results[0]?.place_id || `manual:${parts.countryCode}:${city}:${latitude.toFixed(5)}:${longitude.toFixed(5)}`;
    onPlaceRef.current({
      name: parts.name || label,
      placeId,
      area: parts.area || parts.region || parts.city,
      city,
      countryCode: parts.countryCode,
      latitude,
      longitude,
    });
    onPinRef.current(latitude, longitude);
    setStatus(label);
    setAddress(parts.name || label);
    setManualCity(city);
    setManualRegion(parts.region || manualRegion);
    setManualCountry(results[0]?.address_components.find((item) => item.types.includes("country"))?.long_name || manualCountry);
    mapInstanceRef.current?.setCenter(location);
    mapInstanceRef.current?.setZoom(17);
    if (mapInstanceRef.current) {
      markerRef.current?.setMap(null);
      markerRef.current = new google.maps.Marker({
        map: mapInstanceRef.current,
        position: location,
        draggable: true,
        title: label,
      });
      markerRef.current.addListener("dragend", (event: google.maps.MapMouseEvent) => {
        if (event.latLng) onPinRef.current(event.latLng.lat(), event.latLng.lng());
      });
    }
  }

  async function geocodeAddress(fullAddress: string) {
    await loadGoogleMaps();
    const geocoding = await google.maps.importLibrary("geocoding") as google.maps.GeocodingLibrary;
    const geocoder = new geocoding.Geocoder();
    const response = await geocoder.geocode({ address: fullAddress });
    const result = response.results[0];
    if (!result?.geometry.location || !countryCodeFrom(response.results)) throw new Error("No geocoding result");
    setGeocodedLocation(response.results, result.geometry.location, manualCity);
  }

  function handleManualSubmit() {
    const street = address.trim();
    const city = manualCity.trim();
    const region = manualRegion.trim();
    const country = manualCountry.trim();
    if (!street || !city || !region || !country) {
      setManualError(copy.addressRequired);
      return;
    }
    setManualError("");
    setGeoError("");
    setStatus("");
    setBusy(true);
    void geocodeAddress([street, city, region, country].join(", "))
      .catch(() => {
        setManualError(copy.addressFailed);
        setCoordinateFallback(true);
      })
      .finally(() => setBusy(false));
  }

  function invalidateCurrentPin() {
    setStatus("");
    onClearRef.current();
  }

  function handleCoordinateFallback() {
    if (!address.trim() || !manualCity.trim() || !manualRegion.trim() || !manualCountry.trim()) {
      setManualError(copy.addressRequired);
      return;
    }
    const latitude = Number(manualLatitude);
    const longitude = Number(manualLongitude);
    const countryCode = manualCountryCode.trim().toUpperCase();
    if (
      !/^[A-Z]{2}$/.test(countryCode) ||
      !manualLatitude.trim() ||
      !manualLongitude.trim() ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180
    ) {
      setManualError(copy.coordinatesRequired);
      return;
    }
    const placeId = `manual:${countryCode}:${manualCity.trim()}:${latitude.toFixed(5)}:${longitude.toFixed(5)}`;
    const name = address.trim();
    onPlaceRef.current({
      name,
      placeId,
      area: manualRegion.trim(),
      city: manualCity.trim(),
      countryCode,
      latitude,
      longitude,
    });
    onPinRef.current(latitude, longitude);
    if (mapInstanceRef.current) {
      const position = { lat: latitude, lng: longitude };
      mapInstanceRef.current.setCenter(position);
      mapInstanceRef.current.setZoom(17);
      markerRef.current?.setMap(null);
      markerRef.current = new google.maps.Marker({
        map: mapInstanceRef.current,
        position,
        draggable: true,
        title: name,
      });
      markerRef.current.addListener("dragend", (drag: google.maps.MapMouseEvent) => {
        if (drag.latLng) onPinRef.current(drag.latLng.lat(), drag.latLng.lng());
      });
    }
    setStatus([name, manualCity.trim(), manualRegion.trim(), manualCountry.trim()].filter(Boolean).join(", "));
    setManualError("");
  }

  function handleCurrentLocation() {
    invalidateCurrentPin();
    setGeoError("");
    setManualError("");
    if (!navigator.geolocation) {
      setGeoError(copy.locateFailed);
      setMethod("manual");
      return;
    }
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          await loadGoogleMaps();
          const geocoding = await google.maps.importLibrary("geocoding") as google.maps.GeocodingLibrary;
          const geocoder = new geocoding.Geocoder();
          const response = await geocoder.geocode({
            location: { lat: coords.latitude, lng: coords.longitude },
          });
          if (!response.results.length || !countryCodeFrom(response.results)) throw new Error("No address result");
          const point = new google.maps.LatLng(coords.latitude, coords.longitude);
          setGeocodedLocation(response.results, point);
        } catch {
          setAddress("");
          setManualCity("");
          setManualRegion("");
          setManualCountry("");
          onPinRef.current(coords.latitude, coords.longitude);
          if (mapInstanceRef.current) {
            const position = { lat: coords.latitude, lng: coords.longitude };
            mapInstanceRef.current.setCenter(position);
            mapInstanceRef.current.setZoom(17);
            markerRef.current?.setMap(null);
            markerRef.current = new google.maps.Marker({
              map: mapInstanceRef.current,
              position,
              draggable: true,
            });
            markerRef.current.addListener("dragend", (event: google.maps.MapMouseEvent) => {
              if (event.latLng) onPinRef.current(event.latLng.lat(), event.latLng.lng());
            });
          }
          setManualLatitude(String(coords.latitude));
          setManualLongitude(String(coords.longitude));
          setCoordinateFallback(true);
          setMethod("manual");
          setGeoError(copy.geoAddressFallback);
        } finally {
          setBusy(false);
        }
      },
      () => {
        setBusy(false);
        setGeoError(copy.locateFailed);
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  }

  useEffect(() => {
    let active = true;
    void loadGoogleMaps().then(async () => {
      if (!active || !mapRef.current || !window.google?.maps?.importLibrary) return;
      await google.maps.importLibrary("geocoding");
      if (!active || !mapRef.current) return;
      const map = new google.maps.Map(mapRef.current, {
        center: { lat: 30.0444, lng: 31.2357 },
        zoom: 11,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
      });
      mapInstanceRef.current = map;
      map.addListener("click", (event: google.maps.MapMouseEvent) => {
        if (!event.latLng) return;
        markerRef.current?.setMap(null);
        markerRef.current = new google.maps.Marker({ map, position: event.latLng, draggable: true });
        onPinRef.current(event.latLng.lat(), event.latLng.lng());
        markerRef.current.addListener("dragend", (drag: google.maps.MapMouseEvent) => {
          if (drag.latLng) onPinRef.current(drag.latLng.lat(), drag.latLng.lng());
        });
      });
      setMapReady(true);
    }).catch(() => {
      if (active) {
        setMapError(copy.mapFailed);
        setCoordinateFallback(true);
      }
    });
    return () => {
      active = false;
      markerRef.current?.setMap(null);
      mapInstanceRef.current = null;
    };
  }, [language, retryCount]);

  return <div className="rahman-place-picker">
    <p className="rahman-location-intro">{copy.intro}</p>
    <div className="rahman-public-warning" role="note">
      <span className="rahman-warning-mark" aria-hidden="true">!</span>
      <p>{copy.publicWarning}</p>
    </div>
    <div className="rahman-location-methods" role="group" aria-label={isArabic ? "طريقة تحديد الموقع" : "Location method"}>
      <button type="button" aria-pressed={method === "device"} className={method === "device" ? "active" : ""} onClick={() => { setMethod("device"); setGeoError(""); invalidateCurrentPin(); }}>
        <span className="rahman-method-index">01</span><span>{copy.device}</span>
      </button>
      <button type="button" aria-pressed={method === "manual"} className={method === "manual" ? "active" : ""} onClick={() => { setMethod("manual"); setManualError(""); invalidateCurrentPin(); }}>
        <span className="rahman-method-index">02</span><span>{copy.manual}</span>
      </button>
    </div>
    {method === "device" ? <div className="rahman-location-method-panel">
      <p>{copy.deviceHint}</p>
      <button type="button" className="juice-btn-primary rahman-device-button" disabled={busy} onClick={handleCurrentLocation}>
        {busy ? copy.locating : copy.useDevice}
      </button>
      {geoError && <p className="form-error" role="alert">{geoError}</p>}
    </div> : <div className="rahman-address-form" role="group" aria-label={copy.manual}>
      <label><span>{copy.street}</span><input required autoComplete="street-address" value={address} placeholder={copy.streetPlaceholder} onChange={(event) => { setAddress(event.target.value); invalidateCurrentPin(); }} /></label>
      <label><span>{copy.city}</span><input required autoComplete="address-level2" value={manualCity} onChange={(event) => { setManualCity(event.target.value); invalidateCurrentPin(); }} /></label>
      <label><span>{copy.region}</span><small>{copy.regionHint}</small><input required autoComplete="address-level1" value={manualRegion} onChange={(event) => { setManualRegion(event.target.value); invalidateCurrentPin(); }} /></label>
      <label><span>{copy.country}</span><input required autoComplete="country-name" value={manualCountry} placeholder={copy.countryPlaceholder} onChange={(event) => { setManualCountry(event.target.value); invalidateCurrentPin(); }} /></label>
      <button type="button" className="juice-btn-primary" disabled={busy} onClick={handleManualSubmit}>{busy ? copy.geocoding : copy.geocode}</button>
      {manualError && <p className="form-error" role="alert">{manualError}</p>}
    </div>}
    {coordinateFallback && method === "manual" && !status && <div className="rahman-coordinate-fallback" role="group" aria-label={copy.useCoordinates}>
      <p>{isArabic ? "تعذر تحويل العنوان إلى دبوس تلقائياً. أدخل إحداثيات نقطة الوصول العامة لإكمال النشر." : "The address could not be converted to a pin automatically. Enter the public arrival point coordinates to continue."}</p>
      <label><span>{copy.countryCode}</span><input required maxLength={2} autoCapitalize="characters" value={manualCountryCode} onChange={(event) => setManualCountryCode(event.target.value.toUpperCase())} /></label>
      <label><span>{copy.latitude}</span><input required type="number" step="any" min={-90} max={90} value={manualLatitude} onChange={(event) => setManualLatitude(event.target.value)} /></label>
      <label><span>{copy.longitude}</span><input required type="number" step="any" min={-180} max={180} value={manualLongitude} onChange={(event) => setManualLongitude(event.target.value)} /></label>
      <button type="button" className="juice-btn-secondary" onClick={handleCoordinateFallback}>{copy.useCoordinates}</button>
    </div>}
    {status && <p className="juice-location-status rahman-location-result" role="status">{copy.statusPrefix}{status}</p>}
    {mapError && <div className="form-error rahman-map-error" role="alert">{mapError}<button type="button" className="retry-button" onClick={() => { setMapError(""); setMapReady(false); mapInstanceRef.current = null; setRetryCount((count) => count + 1); }}> {copy.retry}</button></div>}
    <div ref={mapRef} className={`rahman-publish-map${mapReady ? " is-ready" : ""}`} role="application" aria-label={isArabic ? "خريطة موقع المائدة العام" : "Public table location map"} />
    <p className="rahman-map-hint">{copy.mapHint}</p>
  </div>;
}
