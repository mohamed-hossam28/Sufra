import { useRef, useState } from "react";
import { ApiError, geocodeExactAddress, resolveExactLocation } from "../lib/api";
import { RahmanPinMap } from "./RahmanPinMap";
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
  const [geoError, setGeoError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [deviceFilled, setDeviceFilled] = useState(false);
  const [address, setAddress] = useState("");
  const [manualCity, setManualCity] = useState("");
  const [manualRegion, setManualRegion] = useState("");
  const [manualCountry, setManualCountry] = useState("");
  const [manualError, setManualError] = useState("");
  const [pinLatitude, setPinLatitude] = useState<number | null>(null);
  const [pinLongitude, setPinLongitude] = useState<number | null>(null);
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
    deviceHint: "سنطلب موقعاً عالي الدقة من جهازك ونملأ عنوان الشارع والمدينة والمنطقة والدولة ونضع الدبوس الدقيق على الخريطة.",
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
    mapHint: "اضغط على الخريطة أو اسحب الدبوس لضبط نقطة الوصول العامة بدقة.",
    locateFailed: "تعذر الحصول على موقع الجهاز. تحقق من إذن الموقع أو أدخل العنوان يدوياً.",
    geoAddressFallback: "تم وضع الدبوس على موقع جهازك، لكن تعذر استخراج العنوان تلقائياً. أدخل عنوان الشارع والمدينة والمنطقة والدولة أدناه.",
    addressFailed: "تعذر العثور على هذا العنوان. أضف تفاصيل أكثر أو تحقق من كتابته.",
    addressRequired: "أدخل عنوان الشارع والمدينة والمنطقة الإدارية والدولة.",
    statusPrefix: "تم تحديد الموقع: ",
  } : {
    device: "Use device location",
    manual: "Enter address manually",
    intro: "Choose a public place guests can reach.",
    publicWarning: "Public location: the exact pin and address you publish will be visible to everyone. Do not use a private home address.",
    deviceHint: "We’ll request a high-accuracy device location, fill in the street address, city, region, and country, and place the exact pin on the map.",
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
    mapHint: "Click the map or drag the pin to fine-tune the public arrival point.",
    locateFailed: "Could not get your device location. Check location permission or enter the address manually.",
    geoAddressFallback: "Your device pin was placed on the map, but we couldn’t read the street address automatically. Enter the street, city, region, and country below.",
    addressFailed: "We couldn’t find this address. Add more detail or check the spelling.",
    addressRequired: "Enter a street address, city, administrative region, and country.",
    statusPrefix: "Location set: ",
  };

  function invalidateCurrentPin(clearMapPin = false) {
    setStatus("");
    if (clearMapPin) {
      setPinLatitude(null);
      setPinLongitude(null);
    }
    onClearRef.current();
  }

  function applyResolvedPlace(resolved: {
    streetAddress: string;
    areaName: string;
    city: string;
    region: string;
    country: string;
    countryCode: string;
    areaPlaceId: string;
    displayName: string;
    latitude: number;
    longitude: number;
  }) {
    setAddress(resolved.streetAddress);
    setManualCity(resolved.city);
    setManualRegion(resolved.region);
    setManualCountry(resolved.country);
    setPinLatitude(resolved.latitude);
    setPinLongitude(resolved.longitude);
    const label = [resolved.streetAddress, resolved.city, resolved.region, resolved.country]
      .filter(Boolean)
      .join(", ");
    setStatus(label || resolved.displayName);
    onPlaceRef.current({
      name: resolved.streetAddress,
      placeId: resolved.areaPlaceId,
      area: resolved.areaName || resolved.region || resolved.city,
      city: resolved.city,
      countryCode: resolved.countryCode,
      latitude: resolved.latitude,
      longitude: resolved.longitude,
    });
    onPinRef.current(resolved.latitude, resolved.longitude);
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
    void geocodeExactAddress({
      streetAddress: street,
      city,
      region,
      country,
      language,
    })
      .then((resolved) => {
        applyResolvedPlace(resolved);
      })
      .catch((caught) => {
        setManualError(caught instanceof ApiError ? caught.message : copy.addressFailed);
      })
      .finally(() => setBusy(false));
  }

  function handleCurrentLocation() {
    invalidateCurrentPin(true);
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
        setPinLatitude(coords.latitude);
        setPinLongitude(coords.longitude);
        onPinRef.current(coords.latitude, coords.longitude);
        try {
          const resolved = await resolveExactLocation({
            latitude: coords.latitude,
            longitude: coords.longitude,
            language,
          });
          setDeviceFilled(true);
          applyResolvedPlace(resolved);
        } catch (caught) {
          setDeviceFilled(true);
          setGeoError(caught instanceof ApiError ? caught.message : copy.geoAddressFallback);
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

  function handlePinMove(nextLat: number, nextLng: number) {
    setPinLatitude(nextLat);
    setPinLongitude(nextLng);
    onPinRef.current(nextLat, nextLng);
  }

  const showAddressFields = method === "manual" || deviceFilled;

  return <div className="rahman-place-picker">
    <p className="rahman-location-intro">{copy.intro}</p>
    <div className="rahman-public-warning" role="note">
      <span className="rahman-warning-mark" aria-hidden="true">!</span>
      <p>{copy.publicWarning}</p>
    </div>
    <div className="rahman-location-methods" role="group" aria-label={isArabic ? "طريقة تحديد الموقع" : "Location method"}>
      <button type="button" aria-pressed={method === "device"} className={method === "device" ? "active" : ""} onClick={() => { setMethod("device"); setGeoError(""); setManualError(""); }}>
        <span className="rahman-method-index">01</span><span>{copy.device}</span>
      </button>
      <button type="button" aria-pressed={method === "manual"} className={method === "manual" ? "active" : ""} onClick={() => { setMethod("manual"); setManualError(""); setGeoError(""); }}>
        <span className="rahman-method-index">02</span><span>{copy.manual}</span>
      </button>
    </div>

    {method === "device" && <div className="rahman-location-method-panel">
      <p>{copy.deviceHint}</p>
      <button type="button" className="juice-btn-primary rahman-device-button" disabled={busy} onClick={handleCurrentLocation}>
        {busy ? copy.locating : copy.useDevice}
      </button>
      {geoError && <p className="form-error" role="alert">{geoError}</p>}
    </div>}

    {showAddressFields && <div className="rahman-address-form" role="group" aria-label={copy.manual}>
      <label>
        <span>{copy.street}</span>
        <input
          required
          autoComplete="street-address"
          value={address}
          placeholder={copy.streetPlaceholder}
          onChange={(event) => {
            setAddress(event.target.value);
            invalidateCurrentPin(false);
          }}
        />
      </label>
      <label>
        <span>{copy.city}</span>
        <input
          required
          autoComplete="address-level2"
          value={manualCity}
          onChange={(event) => {
            setManualCity(event.target.value);
            invalidateCurrentPin(false);
          }}
        />
      </label>
      <label>
        <span>{copy.region}</span>
        <input
          required
          autoComplete="address-level1"
          value={manualRegion}
          onChange={(event) => {
            setManualRegion(event.target.value);
            invalidateCurrentPin(false);
          }}
        />
        <small>{copy.regionHint}</small>
      </label>
      <label>
        <span>{copy.country}</span>
        <input
          required
          autoComplete="country-name"
          value={manualCountry}
          placeholder={copy.countryPlaceholder}
          onChange={(event) => {
            setManualCountry(event.target.value);
            invalidateCurrentPin(false);
          }}
        />
      </label>
      <button type="button" className="juice-btn-primary" disabled={busy} onClick={handleManualSubmit}>
        {busy ? copy.geocoding : copy.geocode}
      </button>
      {manualError && <p className="form-error" role="alert">{manualError}</p>}
    </div>}

    {status && <p className="juice-location-status rahman-location-result" role="status">{copy.statusPrefix}{status}</p>}

    <RahmanPinMap
      latitude={pinLatitude}
      longitude={pinLongitude}
      interactive
      onPinMove={handlePinMove}
      ariaLabel={isArabic ? "خريطة موقع المائدة العام" : "Public table location map"}
      className="rahman-publish-map"
    />
    <p className="rahman-map-hint">{copy.mapHint}</p>
  </div>;
}
