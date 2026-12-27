"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletTypes from "leaflet";
import {
  Crosshair,
  FrameCorners,
  MapPin,
  Minus,
  Plus,
  WarningCircle,
} from "@phosphor-icons/react";
import { BAND_COLORS, CATEGORIES, type BandColorId, type Post } from "@/lib/types";

interface MapViewProps {
  posts: Post[];
  activeCategory: string | null;
  focusedPostId: string | null;
  onSelectCategory: (category: string | null) => void;
  onSelectPost: (post: Post) => void;
}

interface PinPalette {
  bg: string;
  band: string;
  border: string;
  text: string;
}

const PIN_PALETTES: Record<BandColorId, PinPalette> = {
  indigo: { bg: "#e0e7ff", band: "#6366f1", border: "#818cf8", text: "#312e81" },
  rose: { bg: "#ffe4e6", band: "#f43f5e", border: "#fb7185", text: "#881337" },
  emerald: { bg: "#d1fae5", band: "#10b981", border: "#34d399", text: "#064e3b" },
  amber: { bg: "#fef3c7", band: "#f59e0b", border: "#fbbf24", text: "#78350f" },
  sky: { bg: "#e0f2fe", band: "#0ea5e9", border: "#38bdf8", text: "#0c4a6e" },
  violet: { bg: "#ede9fe", band: "#8b5cf6", border: "#a78bfa", text: "#4c1d95" },
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getCategoryEmoji(category: string): string {
  const found = CATEGORIES.find((c) => c.value === category);
  if (!found) return "📌";
  return found.label.split(" ")[0] || "📌";
}

function buildSquarePinHtml(post: Post, isFocused: boolean): string {
  const colorId: BandColorId = BAND_COLORS.some((c) => c.id === post.color)
    ? post.color
    : "indigo";
  const palette = PIN_PALETTES[colorId];
  const emoji = getCategoryEmoji(post.category);
  const snippet = escapeHtml(
    post.text.replace(/#[a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+/g, "").trim() || post.text
  );
  const priceHtml = post.price
    ? `<div style="font-size:10px;font-weight:800;color:#047857;background:rgba(255,255,255,0.92);border-radius:5px;padding:1px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-bottom:2px;">${escapeHtml(post.price)}</div>`
    : "";
  const thumbHtml = post.image
    ? `<img src="${escapeHtml(post.image)}" alt="" style="width:100%;height:34px;object-fit:cover;border-radius:6px;margin-bottom:3px;border:1px solid rgba(255,255,255,0.8);" />`
    : `<div style="font-size:10px;line-height:1.25;font-weight:600;color:#0f172a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${snippet}</div>`;

  const ringStyle = isFocused
    ? "box-shadow:0 0 0 3px #4f46e5, 0 12px 24px -4px rgba(15,23,42,0.4);"
    : "";

  return `
    <div style="display:flex;flex-direction:column;align-items:center;">
      <div class="bipost-square-pin" style="background:${palette.bg};border-color:${palette.band};${ringStyle}">
        <div style="height:7px;width:100%;background:${palette.band};flex-shrink:0;"></div>
        <div style="padding:4px 5px 5px;display:flex;flex-direction:column;justify-content:space-between;flex:1;min-height:0;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:2px;margin-bottom:2px;">
            <span style="font-size:11px;line-height:1;">${emoji}</span>
            <span style="font-size:9px;font-weight:700;color:${palette.text};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(post.author)}</span>
          </div>
          ${priceHtml}
          ${thumbHtml}
        </div>
      </div>
      <div class="bipost-pin-tip" style="border-top-color:${palette.band};"></div>
    </div>
  `;
}

export function MapView({
  posts,
  activeCategory,
  focusedPostId,
  onSelectCategory,
  onSelectPost,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletTypes.Map | null>(null);
  const leafletRef = useRef<typeof LeafletTypes | null>(null);
  const markersLayerRef = useRef<LeafletTypes.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);

  // Only list posts that have real numeric coordinates (lat & lng)
  const pinnedPosts = useMemo(
    () =>
      posts.filter(
        (p) =>
          typeof p.lat === "number" &&
          Number.isFinite(p.lat) &&
          typeof p.lng === "number" &&
          Number.isFinite(p.lng)
      ),
    [posts]
  );

  // Initialize Leaflet map once on client
  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      const container = containerRef.current;
      if (!container || mapRef.current) return;

      try {
        const L = await import("leaflet");
        if (cancelled || !containerRef.current) return;

        leafletRef.current = L;

        // Default center: Türkiye
        const map = L.map(containerRef.current, {
          center: [39.92, 32.85],
          zoom: 6,
          minZoom: 3,
          maxZoom: 18,
          zoomControl: false, // Using custom crisp + / - controls
        });

        const tileLayer = L.tileLayer(
          "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
          {
            attribution: "&copy; OpenStreetMap",
            maxZoom: 19,
          }
        );

        tileLayer.on("tileerror", () => {
          setMapError(
            "Harita karoları yüklenirken ağ hatası oluştu; pinler konumlarında görünmeye devam eder."
          );
        });
        tileLayer.on("tileload", () => {
          setMapError((prev) =>
            prev?.includes("karoları") ? null : prev
          );
        });

        tileLayer.addTo(map);

        const layerGroup = L.layerGroup().addTo(map);
        mapRef.current = map;
        markersLayerRef.current = layerGroup;
        setMapReady(true);

        // Fix sizing when switching from Liste -> Harita
        setTimeout(() => {
          map.invalidateSize();
        }, 120);
      } catch {
        setMapError("Harita bileşeni başlatılamadı.");
      }
    }

    void initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
      }
    };
  }, []);

  // Render square Post-it markers whenever pinnedPosts or focusedPostId changes
  useEffect(() => {
    if (!mapReady || !mapRef.current || !markersLayerRef.current || !leafletRef.current) {
      return;
    }

    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    for (const post of pinnedPosts) {
      const lat = post.lat as number;
      const lng = post.lng as number;
      const isFocused = focusedPostId === post.id;

      const icon = L.divIcon({
        className: "bipost-map-marker-wrap",
        html: buildSquarePinHtml(post, isFocused),
        iconSize: [92, 102],
        iconAnchor: [46, 102],
      });

      const marker = L.marker([lat, lng], {
        icon,
        zIndexOffset: isFocused ? 1000 : 0,
        title: `${post.author}: ${post.text}`,
      });

      marker.on("click", () => {
        onSelectPost(post);
      });

      marker.addTo(layer);
    }

    // Focus a specific post if requested from Liste view
    if (focusedPostId) {
      const target = pinnedPosts.find((p) => p.id === focusedPostId);
      if (target && typeof target.lat === "number" && typeof target.lng === "number") {
        map.setView([target.lat, target.lng], Math.max(map.getZoom(), 13), {
          animate: true,
        });
        hasAutoFittedRef.current = true;
        return;
      }
    }

    // Fit bounds automatically on initial map load when pinned posts exist
    if (!hasAutoFittedRef.current && pinnedPosts.length > 0) {
      const bounds = L.latLngBounds(
        pinnedPosts.map((p) => [p.lat as number, p.lng as number] as [number, number])
      );
      if (pinnedPosts.length === 1) {
        map.setView([pinnedPosts[0].lat as number, pinnedPosts[0].lng as number], 12);
      } else {
        map.fitBounds(bounds, { padding: [70, 70], maxZoom: 13 });
      }
      hasAutoFittedRef.current = true;
    }
  }, [mapReady, pinnedPosts, focusedPostId, onSelectPost]);

  function handleZoomIn() {
    mapRef.current?.zoomIn();
  }

  function handleZoomOut() {
    mapRef.current?.zoomOut();
  }

  function handleFitAll() {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    if (pinnedPosts.length === 0) {
      map.setView([39.92, 32.85], 6, { animate: true });
      return;
    }
    if (pinnedPosts.length === 1) {
      map.setView([pinnedPosts[0].lat as number, pinnedPosts[0].lng as number], 12, {
        animate: true,
      });
      return;
    }
    const bounds = L.latLngBounds(
      pinnedPosts.map((p) => [p.lat as number, p.lng as number] as [number, number])
    );
    map.fitBounds(bounds, { padding: [70, 70], maxZoom: 13, animate: true });
  }

  function handleLocateMe() {
    if (!navigator.geolocation) {
      setMapError("Tarayıcınız konum servisini desteklemiyor.");
      return;
    }
    setLocatingMe(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingMe(false);
        mapRef.current?.setView(
          [pos.coords.latitude, pos.coords.longitude],
          13,
          { animate: true }
        );
      },
      () => {
        setLocatingMe(false);
        setMapError("Konum izni alınamadı. Tarayıcı ayarlarından izin verebilirsiniz.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div
      id="mapViewPanel"
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Harita Kategori Filtreleme & Tümü Çubuğu */}
      <div className="p-3 sm:p-4 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <MapPin weight="fill" className="w-4 h-4 text-indigo-600" />
              <span>İlan Haritası</span>
            </span>
            <span
              id="mapPinnedCount"
              className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[11px] font-bold"
            >
              {pinnedPosts.length} konumlu ilan
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              id="mapFitAllBtn"
              onClick={handleFitAll}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              title="Tüm konumlu ilanları ekrana sığdır"
            >
              <FrameCorners weight="bold" className="w-3.5 h-3.5 text-indigo-600" />
              <span>Tümünü Gör</span>
            </button>
            <button
              type="button"
              id="mapLocateMeBtn"
              onClick={handleLocateMe}
              disabled={locatingMe}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-indigo-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer disabled:opacity-60"
              title="Kendi konumuma git"
            >
              <Crosshair
                weight="bold"
                className={`w-3.5 h-3.5 text-indigo-600 ${locatingMe ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Konumum</span>
            </button>
          </div>
        </div>

        {/* Kategori Filtre Butonları (Tümü + 5 Kategori) */}
        <div className="flex flex-wrap items-center gap-1.5" id="mapCategoryFilters">
          <button
            type="button"
            id="mapCatAll"
            onClick={() => onSelectCategory(null)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              activeCategory === null
                ? "bg-indigo-600 text-white shadow-sm"
                : "bg-white hover:bg-slate-100 text-slate-700 border border-slate-200"
            }`}
          >
            Tümü
          </button>
          {CATEGORIES.map((cat) => {
            const selected = activeCategory === cat.value;
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => onSelectCategory(selected ? null : cat.value)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  selected
                    ? "bg-slate-900 text-white shadow-sm"
                    : "bg-white hover:bg-slate-100 text-slate-700 border border-slate-200"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Görünür Hata Bandı */}
      {mapError && (
        <div
          role="alert"
          className="px-4 py-2 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs font-medium flex items-center gap-2"
        >
          <WarningCircle weight="fill" className="w-4 h-4 shrink-0 text-rose-600" />
          <span>{mapError}</span>
        </div>
      )}

      {/* Harita Alanı + Özel Zoom In / Zoom Out Kontrolleri */}
      <div className="relative w-full h-[520px] sm:h-[600px] bg-slate-100">
        <div ref={containerRef} id="bipostLeafletMap" className="w-full h-full" />

        {/* Sağ Üst Özel Zoom Kontrolleri (+ / -) */}
        <div className="absolute top-3 right-3 z-[400] flex flex-col gap-1.5">
          <button
            type="button"
            id="mapZoomInBtn"
            onClick={handleZoomIn}
            aria-label="Haritayı yakınlaştır"
            title="Yakınlaştır (+)"
            className="w-9 h-9 rounded-xl bg-white/95 hover:bg-indigo-600 text-slate-800 hover:text-white border border-slate-200 shadow-md flex items-center justify-center transition-colors cursor-pointer"
          >
            <Plus weight="bold" className="w-4 h-4" />
          </button>
          <button
            type="button"
            id="mapZoomOutBtn"
            onClick={handleZoomOut}
            aria-label="Haritayı uzaklaştır"
            title="Uzaklaştır (-)"
            className="w-9 h-9 rounded-xl bg-white/95 hover:bg-indigo-600 text-slate-800 hover:text-white border border-slate-200 shadow-md flex items-center justify-center transition-colors cursor-pointer"
          >
            <Minus weight="bold" className="w-4 h-4" />
          </button>
        </div>

        {/* Konumlu ilan yoksa bilgi kutusu */}
        {mapReady && pinnedPosts.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[400] flex justify-center">
            <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-4 py-2.5 shadow-lg text-center max-w-sm">
              <p className="text-xs font-semibold text-slate-700">
                Bu filtrede konum işaretli ilan bulunmuyor.
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                İlan verirken &ldquo;Konum Bul&rdquo; butonunu kullanarak ilanınızı haritada sabitleyebilirsiniz.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Alt Bilgi Çubuğu */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Haritadaki kare ilan pinine tıklayarak doğrudan ilana gidebilirsiniz.
        </span>
        <span className="font-medium text-slate-600">
          Konum eklenmeyen ilanlar haritada listelenmez.
        </span>
      </div>
    </div>
  );
}
