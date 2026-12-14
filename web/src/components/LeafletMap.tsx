import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";

export interface MapMarker {
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
  radius?: number;
}

interface LeafletMapProps {
  center: { lat: number; lng: number };
  zoom: number;
  markers?: MapMarker[];
  selectedIndex?: number | null;
  onSelectMarker?: (index: number) => void;
  onMapClick?: (lat: number, lng: number) => void;
  className?: string;
}

export function LeafletMap({
  center,
  zoom,
  markers = [],
  selectedIndex = null,
  onSelectMarker,
  onMapClick,
  className = "h-80 w-full",
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectMarker);
  const onClickRef = useRef(onMapClick);

  onSelectRef.current = onSelectMarker;
  onClickRef.current = onMapClick;

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      center: [center.lat, center.lng],
      zoom,
      zoomControl: true,
      attributionControl: true,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap",
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    map.on("click", (e: L.LeafletMouseEvent) => {
      onClickRef.current?.(e.latlng.lat, e.latlng.lng);
    });

    mapRef.current = map;
    layerRef.current = group;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setView([center.lat, center.lng], zoom, { animate: true });
  }, [center.lat, center.lng, zoom]);

  useEffect(() => {
    const group = layerRef.current;
    if (!group) return;
    group.clearLayers();

    markers.forEach((m, index) => {
      const isSelected = selectedIndex === index;
      const circle = L.circleMarker([m.lat, m.lng], {
        radius: isSelected ? (m.radius ?? 8) + 3 : (m.radius ?? 8),
        color: isSelected ? "#17211c" : "#ffffff",
        weight: isSelected ? 3 : 2,
        fillColor: m.color ?? "#0b5d43",
        fillOpacity: 0.92,
      });

      if (m.title) {
        circle.bindTooltip(
          m.subtitle ? `${m.title}<br/>${m.subtitle}` : m.title,
          { direction: "top", offset: [0, -6] },
        );
      }

      circle.on("click", (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        onSelectRef.current?.(index);
      });

      circle.addTo(group);
    });
  }, [markers, selectedIndex]);

  return <div ref={containerRef} className={className} />;
}
