import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const DEFAULT_CENTER: [number, number] = [30.0444, 31.2357];

function createSufraPinIcon(): L.DivIcon {
  return L.divIcon({
    className: "rahman-leaflet-pin-wrap",
    html: '<span class="rahman-leaflet-pin" aria-hidden="true"></span>',
    iconSize: [30, 38],
    iconAnchor: [15, 36],
  });
}

export function RahmanPinMap({
  latitude,
  longitude,
  interactive = false,
  onPinMove,
  ariaLabel,
  className = "rahman-publish-map",
  zoom = 16,
}: {
  latitude: number | null;
  longitude: number | null;
  interactive?: boolean;
  onPinMove?: (latitude: number, longitude: number) => void;
  ariaLabel: string;
  className?: string;
  zoom?: number;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onPinMoveRef = useRef(onPinMove);
  onPinMoveRef.current = onPinMove;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const hasCoords = latitude !== null && longitude !== null;
    const map = L.map(container, {
      center: hasCoords ? [latitude, longitude] : DEFAULT_CENTER,
      zoom: hasCoords ? zoom : 11,
      zoomControl: interactive,
      dragging: interactive,
      scrollWheelZoom: false,
      doubleClickZoom: interactive,
      boxZoom: interactive,
      keyboard: interactive,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    }).addTo(map);

    mapRef.current = map;
    const canMovePin = interactive && Boolean(onPinMoveRef.current);

    if (canMovePin) {
      map.on("click", (event: L.LeafletMouseEvent) => {
        const nextLat = event.latlng.lat;
        const nextLng = event.latlng.lng;
        if (!markerRef.current) {
          markerRef.current = L.marker([nextLat, nextLng], {
            draggable: true,
            icon: createSufraPinIcon(),
          }).addTo(map);
          markerRef.current.on("dragend", () => {
            const pos = markerRef.current?.getLatLng();
            if (pos) onPinMoveRef.current?.(pos.lat, pos.lng);
          });
        } else {
          markerRef.current.setLatLng([nextLat, nextLng]);
        }
        onPinMoveRef.current?.(nextLat, nextLng);
      });
    }

    const resizeObserver =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            map.invalidateSize();
          })
        : null;
    resizeObserver?.observe(container);
    const frameId = requestAnimationFrame(() => map.invalidateSize());

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      markerRef.current?.remove();
      markerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, [interactive]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (latitude === null || longitude === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }

    const position: [number, number] = [latitude, longitude];
    const canMovePin = interactive && Boolean(onPinMoveRef.current);
    if (!markerRef.current) {
      markerRef.current = L.marker(position, {
        draggable: canMovePin,
        icon: createSufraPinIcon(),
      }).addTo(map);
      if (canMovePin) {
        markerRef.current.on("dragend", () => {
          const pos = markerRef.current?.getLatLng();
          if (pos) onPinMoveRef.current?.(pos.lat, pos.lng);
        });
      }
    } else {
      markerRef.current.setLatLng(position);
    }

    map.setView(position, zoom, { animate: true });
    requestAnimationFrame(() => map.invalidateSize());
  }, [latitude, longitude, interactive, zoom]);

  return (
    <div
      ref={containerRef}
      className={`${className} is-ready`}
      role="application"
      aria-label={ariaLabel}
    />
  );
}
