"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletTypes from "leaflet";
import {
  ArrowRight,
  ChatText,
  Crosshair,
  FrameCorners,
  Heart,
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
  onVote?: (postId: string, delta: -1 | 1) => Promise<void>;
}

interface PinPalette {
  bg: string;
  soft: string;
  band: string;
  border: string;
  text: string;
}

const PIN_PALETTES: Record<BandColorId, PinPalette> = {
  indigo: {
    bg: "#eef2ff",
    soft: "#e0e7ff",
    band: "#6366f1",
    border: "#6366f1",
    text: "#3730a3",
  },
  rose: {
    bg: "#fff1f2",
    soft: "#ffe4e6",
    band: "#f43f5e",
    border: "#f43f5e",
    text: "#9f1239",
  },
  emerald: {
    bg: "#ecfdf5",
    soft: "#d1fae5",
    band: "#10b981",
    border: "#10b981",
    text: "#065f46",
  },
  amber: {
    bg: "#fffbeb",
    soft: "#fef3c7",
    band: "#f59e0b",
    border: "#f59e0b",
    text: "#92400e",
  },
  sky: {
    bg: "#f0f9ff",
    soft: "#e0f2fe",
    band: "#0ea5e9",
    border: "#0ea5e9",
    text: "#075985",
  },
  violet: {
    bg: "#f5f3ff",
    soft: "#ede9fe",
    band: "#8b5cf6",
    border: "#8b5cf6",
    text: "#5b21b6",
  },
};

// Exact Phosphor Heart (fill) and ChatText (bold) SVG paths so Map pins & List cards use identical icons
const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 256 256" fill="#f43f5e" style="flex-shrink:0;"><path d="M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z"/></svg>`;
const CHAT_TEXT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 256 256" fill="#475569" style="flex-shrink:0;"><path d="M216,44H40A20,20,0,0,0,20,64V224a15.84,15.84,0,0,0,9.25,14.5A16.05,16.05,0,0,0,36,240a15.89,15.89,0,0,0,10.25-3.78L83.59,204H216a20,20,0,0,0,20-20V64A20,20,0,0,0,216,44Zm-4,136H79.6a12,12,0,0,0-7.79,2.88L44,206.72V68H212ZM84,108a12,12,0,0,1,12-12h64a12,12,0,0,1,0,24H96A12,12,0,0,1,84,108Zm0,32a12,12,0,0,1,12-12h64a12,12,0,0,1,0,24H96A12,12,0,0,1,84,140Z"/></svg>`;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getPalette(color: BandColorId): PinPalette {
  const valid: BandColorId = BAND_COLORS.some((c) => c.id === color)
    ? color
    : "indigo";
  return PIN_PALETTES[valid];
}

function getCategoryLabel(category: string): string {
  return CATEGORIES.find((c) => c.value === category)?.label || category;
}

function extractFirstHashtag(text: string): string | null {
  const match = text.match(/#[a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+/);
  return match ? match[0] : null;
}

function getAuthorInitials(author: string): string {
  return author.replace(/^@/, "").slice(0, 2).toUpperCase() || "BP";
}

function buildSquarePinHtml(post: Post, isFocused: boolean): string {
  const palette = getPalette(post.color);
  const initials = escapeHtml(getAuthorInitials(post.author));
  const firstTag = extractFirstHashtag(post.text);
  const snippet = escapeHtml(
    post.text.replace(/#[a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+/g, "").trim() || post.text
  );

  const mediaHtml = post.image
    ? `
      <div style="position:relative;flex:1;min-height:0;margin:0 5px;border-radius:8px;overflow:hidden;border:1px solid #e2e8f0;background:#f8fafc;">
        <img src="${escapeHtml(post.image)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
        ${
          post.price
            ? `<span style="position:absolute;left:3px;bottom:3px;background:rgba(255,255,255,0.92);color:#047857;font-size:8px;font-weight:800;padding:1px 4px;border-radius:999px;max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(post.price)}</span>`
            : firstTag
              ? `<span style="position:absolute;left:3px;bottom:3px;background:rgba(255,255,255,0.92);color:${palette.text};font-size:8px;font-weight:700;padding:1px 4px;border-radius:999px;max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(firstTag)}</span>`
              : ""
        }
      </div>
    `
    : `
      <div style="flex:1;min-height:0;margin:0 5px;padding:4px 5px;border-radius:8px;background:${palette.bg};display:flex;flex-direction:column;justify-content:center;overflow:hidden;">
        ${
          post.price
            ? `<div style="font-size:9px;font-weight:800;color:#047857;margin-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(post.price)}</div>`
            : ""
        }
        <div style="font-size:9px;line-height:1.25;font-weight:600;color:#0f172a;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${snippet}</div>
      </div>
    `;

  const focusShadow = isFocused
    ? `box-shadow:0 0 0 3px ${palette.band}55, 0 12px 24px -4px rgba(15,23,42,0.4);`
    : "";

  const pinDropSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="18" height="22" viewBox="0 0 24 28"><path d="M12 0C5.37 0 0 5.37 0 12c0 8.5 12 16 12 16s12-7.5 12-16C24 5.37 18.63 0 12 0z" fill="${palette.band}"/><circle cx="12" cy="11.5" r="4.5" fill="#ffffff"/></svg>`;

  return `
    <div style="display:flex;flex-direction:column;align-items:center;">
      <div class="bipost-square-pin" style="border-color:${palette.band};${focusShadow}">
        <div style="padding:4px 6px 3px;display:flex;align-items:center;gap:4px;flex-shrink:0;">
          <span style="width:16px;height:16px;border-radius:999px;background:${palette.soft};color:${palette.text};font-size:8px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${initials}</span>
          <span style="font-size:9.5px;font-weight:800;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(post.author)}</span>
        </div>
        ${mediaHtml}
        <div style="padding:3px 6px 4px;display:flex;align-items:center;justify-content:space-between;gap:4px;flex-shrink:0;">
          <span style="display:inline-flex;align-items:center;gap:3px;font-size:9.5px;font-weight:700;color:#334155;">
            ${HEART_SVG}<span>${post.votes}</span>
          </span>
          <span style="display:inline-flex;align-items:center;gap:3px;font-size:9.5px;font-weight:700;color:#475569;">
            ${CHAT_TEXT_SVG}<span>${post.comments.length}</span>
          </span>
        </div>
      </div>
      <div class="bipost-pin-pointer" style="border-right-color:${palette.band};border-bottom-color:${palette.band};"></div>
      <div class="bipost-pin-drop">${pinDropSvg}</div>
    </div>
  `;
}

export function MapView({
  posts,
  activeCategory,
  focusedPostId,
  onSelectCategory,
  onSelectPost,
  onVote,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletTypes.Map | null>(null);
  const leafletRef = useRef<typeof LeafletTypes | null>(null);
  const markersLayerRef = useRef<LeafletTypes.LayerGroup | null>(null);
  const hasAutoFittedRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locatingMe, setLocatingMe] = useState(false);
  const [expandedPostId, setExpandedPostId] = useState<string | null>(null);
  const [voting, setVoting] = useState(false);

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

  // Live reference to the currently expanded post so votes/comments stay in sync in real time
  const expandedPost = useMemo(
    () =>
      expandedPostId
        ? pinnedPosts.find((p) => p.id === expandedPostId) ?? null
        : null,
    [expandedPostId, pinnedPosts]
  );

  // Close expanded preview on Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setExpandedPostId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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

        const map = L.map(containerRef.current, {
          center: [39.92, 32.85],
          zoom: 6,
          minZoom: 3,
          maxZoom: 18,
          zoomControl: false,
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
          setMapError((prev) => (prev?.includes("karoları") ? null : prev));
        });

        tileLayer.addTo(map);

        // Clicking empty map area closes any expanded preview
        map.on("click", () => {
          setExpandedPostId(null);
        });

        const layerGroup = L.layerGroup().addTo(map);
        mapRef.current = map;
        markersLayerRef.current = layerGroup;
        setMapReady(true);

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

  // Render square framed Post-it markers whenever pinnedPosts or focusedPostId changes
  useEffect(() => {
    if (
      !mapReady ||
      !mapRef.current ||
      !markersLayerRef.current ||
      !leafletRef.current
    ) {
      return;
    }

    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = markersLayerRef.current;
    layer.clearLayers();

    for (const post of pinnedPosts) {
      const lat = post.lat as number;
      const lng = post.lng as number;
      const isFocused =
        expandedPostId === post.id || focusedPostId === post.id;

      const icon = L.divIcon({
        className: "bipost-map-marker-wrap",
        html: buildSquarePinHtml(post, isFocused),
        iconSize: [112, 141],
        iconAnchor: [56, 141],
      });

      const marker = L.marker([lat, lng], {
        icon,
        zIndexOffset: isFocused ? 1000 : 0,
        title: `${post.author}: ${post.text}`,
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        setExpandedPostId(post.id);
        map.panTo([lat, lng], { animate: true });
      });

      marker.addTo(layer);
    }

    // Focus a specific post if jumped from Liste view
    if (focusedPostId) {
      const target = pinnedPosts.find((p) => p.id === focusedPostId);
      if (
        target &&
        typeof target.lat === "number" &&
        typeof target.lng === "number"
      ) {
        map.setView([target.lat, target.lng], Math.max(map.getZoom(), 13), {
          animate: true,
        });
        hasAutoFittedRef.current = true;
        return;
      }
    }

    if (!hasAutoFittedRef.current && pinnedPosts.length > 0) {
      const bounds = L.latLngBounds(
        pinnedPosts.map(
          (p) => [p.lat as number, p.lng as number] as [number, number]
        )
      );
      if (pinnedPosts.length === 1) {
        map.setView(
          [pinnedPosts[0].lat as number, pinnedPosts[0].lng as number],
          12
        );
      } else {
        map.fitBounds(bounds, { padding: [80, 80], maxZoom: 13 });
      }
      hasAutoFittedRef.current = true;
    }
  }, [mapReady, pinnedPosts, focusedPostId, expandedPostId]);

  function handleZoomIn() {
    mapRef.current?.zoomIn();
  }

  function handleZoomOut() {
    mapRef.current?.zoomOut();
  }

  function handleFitAll() {
    setExpandedPostId(null);
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L) return;
    if (pinnedPosts.length === 0) {
      map.setView([39.92, 32.85], 6, { animate: true });
      return;
    }
    if (pinnedPosts.length === 1) {
      map.setView(
        [pinnedPosts[0].lat as number, pinnedPosts[0].lng as number],
        12,
        { animate: true }
      );
      return;
    }
    const bounds = L.latLngBounds(
      pinnedPosts.map(
        (p) => [p.lat as number, p.lng as number] as [number, number]
      )
    );
    map.fitBounds(bounds, { padding: [80, 80], maxZoom: 13, animate: true });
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
        setMapError(
          "Konum izni alınamadı. Tarayıcı ayarlarından izin verebilirsiniz."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleExpandedHeartClick() {
    if (!expandedPost || !onVote || voting) return;
    setVoting(true);
    try {
      await onVote(expandedPost.id, 1);
    } finally {
      setVoting(false);
    }
  }

  const expandedPalette = expandedPost
    ? getPalette(expandedPost.color)
    : null;
  const expandedHashtag = expandedPost
    ? extractFirstHashtag(expandedPost.text)
    : null;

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
              <FrameCorners
                weight="bold"
                className="w-3.5 h-3.5 text-indigo-600"
              />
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
        <div
          className="flex flex-wrap items-center gap-1.5"
          id="mapCategoryFilters"
        >
          <button
            type="button"
            id="mapCatAll"
            onClick={() => {
              setExpandedPostId(null);
              onSelectCategory(null);
            }}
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
                onClick={() => {
                  setExpandedPostId(null);
                  onSelectCategory(selected ? null : cat.value);
                }}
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
          <WarningCircle
            weight="fill"
            className="w-4 h-4 shrink-0 text-rose-600"
          />
          <span>{mapError}</span>
        </div>
      )}

      {/* Harita Alanı + Özel Zoom In / Zoom Out + Harita İçi Büyütülmüş İlan Kartı */}
      <div className="relative w-full h-[520px] sm:h-[600px] bg-slate-100">
        <div
          ref={containerRef}
          id="bipostLeafletMap"
          className="w-full h-full"
        />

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

        {/* Haritadan Çıkmadan Büyütülmüş İlan Önizleme Kartı (Dışına Dokununca Haritaya Döner) */}
        {expandedPost && expandedPalette && (
          <div
            id="mapExpandedBackdrop"
            onClick={() => setExpandedPostId(null)}
            className="absolute inset-0 z-[500] bg-slate-900/20 backdrop-blur-[1px] flex items-center justify-center p-4"
          >
            <div
              className="flex flex-col items-center w-full max-w-[330px]"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                id="mapExpandedCard"
                style={{ borderColor: expandedPalette.band }}
                className="w-full bg-white rounded-2xl border-[2.5px] shadow-2xl p-3.5 space-y-3"
              >
                {/* Üst Satır: Avatar + @kullanıcı + Kategori Rozeti */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      style={{
                        backgroundColor: expandedPalette.soft,
                        color: expandedPalette.text,
                      }}
                      className="w-8 h-8 rounded-full font-extrabold text-xs flex items-center justify-center shrink-0"
                    >
                      {getAuthorInitials(expandedPost.author)}
                    </div>
                    <span className="text-sm font-extrabold text-slate-900 truncate">
                      {expandedPost.author}
                    </span>
                  </div>
                  {expandedPost.category && (
                    <span
                      style={{
                        backgroundColor: expandedPalette.bg,
                        color: expandedPalette.text,
                      }}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 max-w-[148px] truncate"
                    >
                      {getCategoryLabel(expandedPost.category)}
                    </span>
                  )}
                </div>

                {/* Orta Medya / İçerik Alanı (Fotoğraf + Üzerinde #etiket ve Konum Rozetleri) */}
                {expandedPost.image ? (
                  <div className="space-y-2">
                    <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={expandedPost.image}
                        alt={`${expandedPost.author} ilan görseli`}
                        className="w-full h-44 object-cover block"
                      />
                      <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1 min-w-0">
                          {expandedHashtag && (
                            <span
                              style={{ color: expandedPalette.text }}
                              className="px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-sm text-[11px] font-bold shadow-sm truncate"
                            >
                              {expandedHashtag}
                            </span>
                          )}
                          {expandedPost.price && (
                            <span className="px-2 py-0.5 rounded-full bg-white/95 text-emerald-700 text-[11px] font-extrabold shadow-sm shrink-0">
                              {expandedPost.price}
                            </span>
                          )}
                        </div>
                        {expandedPost.location && (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white/90 backdrop-blur-sm text-slate-800 text-[11px] font-semibold shadow-sm shrink-0 max-w-[140px] truncate">
                            <MapPin
                              weight="fill"
                              className="w-3 h-3 text-amber-600 shrink-0"
                            />
                            <span className="truncate">
                              {expandedPost.location}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-800 font-medium leading-relaxed break-words">
                      {expandedPost.text}
                    </p>
                  </div>
                ) : (
                  <div
                    style={{ backgroundColor: expandedPalette.bg }}
                    className="rounded-xl p-3 space-y-2.5 border border-black/5"
                  >
                    <p className="text-sm text-slate-900 font-medium leading-relaxed break-words">
                      {expandedPost.text}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        {expandedHashtag && (
                          <span
                            style={{ color: expandedPalette.text }}
                            className="px-2 py-0.5 rounded-full bg-white/90 text-[11px] font-bold shadow-sm"
                          >
                            {expandedHashtag}
                          </span>
                        )}
                        {expandedPost.price && (
                          <span className="px-2 py-0.5 rounded-full bg-white text-emerald-700 text-[11px] font-extrabold shadow-sm">
                            {expandedPost.price}
                          </span>
                        )}
                      </div>
                      {expandedPost.location && (
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white/90 text-slate-800 text-[11px] font-semibold shadow-sm">
                          <MapPin
                            weight="fill"
                            className="w-3 h-3 text-amber-600 shrink-0"
                          />
                          <span>{expandedPost.location}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {/* Alt Satır: Gerçek Kalp + Yorum Sayıları ve İlana Git Butonu */}
                <div className="pt-1 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 text-xs font-bold text-slate-700">
                    <button
                      type="button"
                      id="mapExpandedHeartBtn"
                      onClick={handleExpandedHeartClick}
                      disabled={voting || !onVote}
                      title="Beğen / Oyla"
                      className="inline-flex items-center gap-1 hover:scale-105 transition-transform cursor-pointer disabled:cursor-default"
                    >
                      <Heart
                        weight="fill"
                        className={`w-4 h-4 ${
                          expandedPost.userVote === 1
                            ? "text-rose-600"
                            : "text-rose-500"
                        }`}
                      />
                      <span>{expandedPost.votes}</span>
                    </button>
                    <span className="inline-flex items-center gap-1 text-slate-600">
                      <ChatText weight="bold" className="w-4 h-4" />
                      <span>{expandedPost.comments.length}</span>
                    </span>
                  </div>

                  <button
                    type="button"
                    id="mapGoToPostBtn"
                    onClick={() => {
                      const target = expandedPost;
                      setExpandedPostId(null);
                      onSelectPost(target);
                    }}
                    style={{ backgroundColor: expandedPalette.band }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-white text-xs font-bold shadow-md hover:opacity-95 transition-opacity cursor-pointer"
                  >
                    <span>İlana Git</span>
                    <ArrowRight weight="bold" className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Alt Ok Ucu ve Harita Pini (Örnekteki gibi) */}
              <div
                style={{
                  borderRightColor: expandedPalette.band,
                  borderBottomColor: expandedPalette.band,
                }}
                className="w-3.5 h-3.5 bg-white border-r-[2.5px] border-b-[2.5px] rotate-45 -mt-[8px] relative z-10"
              />
              <div className="mt-1 drop-shadow">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="26"
                  viewBox="0 0 24 28"
                >
                  <path
                    d="M12 0C5.37 0 0 5.37 0 12c0 8.5 12 16 12 16s12-7.5 12-16C24 5.37 18.63 0 12 0z"
                    fill={expandedPalette.band}
                  />
                  <circle cx="12" cy="11.5" r="4.5" fill="#ffffff" />
                </svg>
              </div>
            </div>
          </div>
        )}

        {/* Konumlu ilan yoksa bilgi kutusu */}
        {mapReady && pinnedPosts.length === 0 && (
          <div className="pointer-events-none absolute inset-x-4 bottom-4 z-[400] flex justify-center">
            <div className="bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl px-4 py-2.5 shadow-lg text-center max-w-sm">
              <p className="text-xs font-semibold text-slate-700">
                Bu filtrede konum işaretli ilan bulunmuyor.
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                İlan verirken &ldquo;Konum Bul&rdquo; butonunu kullanarak
                ilanınızı haritada sabitleyebilirsiniz.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Alt Bilgi Çubuğu */}
      <div className="px-4 py-2.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          Haritadaki ilana basarak büyütebilir, &ldquo;İlana Git&rdquo; ile
          liste görünümüne geçebilirsiniz.
        </span>
        <span className="font-medium text-slate-600">
          Konum eklenmeyen ilanlar haritada listelenmez.
        </span>
      </div>
    </div>
  );
}
