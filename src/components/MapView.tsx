"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletTypes from "leaflet";
import {
  ArrowRight,
  CaretLeft,
  CaretRight,
  ChatText,
  Crosshair,
  FrameCorners,
  Heart,
  ListBullets,
  MagnifyingGlass,
  MagnifyingGlassPlus,
  MapPin,
  Minus,
  Plus,
  SquaresFour,
  Stack,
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

interface PostCluster {
  id: string;
  lat: number;
  lng: number;
  posts: Post[];
  hasDistinctCoords: boolean;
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
const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 256 256" fill="#f43f5e" style="flex-shrink:0;"><path d="M240,102c0,70-103.79,126.66-108.21,129a8,8,0,0,1-7.58,0C119.79,228.66,16,172,16,102A62.07,62.07,0,0,1,78,40c20.65,0,38.73,8.88,50,23.89C139.27,48.88,157.35,40,178,40A62.07,62.07,0,0,1,240,102Z"/></svg>`;
const CHAT_TEXT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 256 256" fill="currentColor" style="flex-shrink:0;"><path d="M216,44H40A20,20,0,0,0,20,64V224a15.84,15.84,0,0,0,9.25,14.5A16.05,16.05,0,0,0,36,240a15.89,15.89,0,0,0,10.25-3.78L83.59,204H216a20,20,0,0,0,20-20V64A20,20,0,0,0,216,44Zm-4,136H79.6a12,12,0,0,0-7.79,2.88L44,206.72V68H212ZM84,108a12,12,0,0,1,12-12h64a12,12,0,0,1,0,24H96A12,12,0,0,1,84,108Zm0,32a12,12,0,0,1,12-12h64a12,12,0,0,1,0,24H96A12,12,0,0,1,84,140Z"/></svg>`;

const CLUSTER_PIXEL_RADIUS = 60;
const STACK_PAGE_SIZE = 30;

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

/**
 * Group posts whose fixed-size pins would overlap in current screen pixels,
 * or that share the exact same coordinate (e.g., 200 posts at the same GPS spot).
 */
function clusterPostsByScreenSpace(
  posts: Post[],
  map: LeafletTypes.Map
): PostCluster[] {
  const clusters: Array<{
    sumLat: number;
    sumLng: number;
    anchorX: number;
    anchorY: number;
    posts: Post[];
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
  }> = [];

  for (const post of posts) {
    const lat = post.lat as number;
    const lng = post.lng as number;
    const pt = map.latLngToLayerPoint([lat, lng]);

    let matched = null as (typeof clusters)[number] | null;
    for (const c of clusters) {
      const dx = pt.x - c.anchorX;
      const dy = pt.y - c.anchorY;
      if (dx * dx + dy * dy <= CLUSTER_PIXEL_RADIUS * CLUSTER_PIXEL_RADIUS) {
        matched = c;
        break;
      }
    }

    if (matched) {
      matched.posts.push(post);
      matched.sumLat += lat;
      matched.sumLng += lng;
      matched.minLat = Math.min(matched.minLat, lat);
      matched.maxLat = Math.max(matched.maxLat, lat);
      matched.minLng = Math.min(matched.minLng, lng);
      matched.maxLng = Math.max(matched.maxLng, lng);
    } else {
      clusters.push({
        sumLat: lat,
        sumLng: lng,
        anchorX: pt.x,
        anchorY: pt.y,
        posts: [post],
        minLat: lat,
        maxLat: lat,
        minLng: lng,
        maxLng: lng,
      });
    }
  }

  return clusters.map((c) => {
    const count = c.posts.length;
    const lat = c.sumLat / count;
    const lng = c.sumLng / count;
    const hasDistinctCoords =
      count > 1 &&
      (Math.abs(c.maxLat - c.minLat) > 0.00015 ||
        Math.abs(c.maxLng - c.minLng) > 0.00015);
    return {
      id: c.posts.map((p) => p.id).join("|"),
      lat,
      lng,
      posts: c.posts,
      hasDistinctCoords,
    };
  });
}

function buildClusterPinHtml(cluster: PostCluster, isFocused: boolean): string {
  const lead = cluster.posts[0];
  const count = cluster.posts.length;
  const palette = getPalette(lead.color);
  const initials = escapeHtml(getAuthorInitials(lead.author));
  const firstTag = extractFirstHashtag(lead.text);
  const snippet = escapeHtml(
    lead.text.replace(/#[a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+/g, "").trim() || lead.text
  );

  const mediaHtml = lead.image
    ? `
      <div class="bipost-pin-media" style="position:relative;flex:1;min-height:0;margin:0 3.5px;border-radius:6px;overflow:hidden;border:1px solid #e2e8f0;background:#f8fafc;">
        <img src="${escapeHtml(lead.image)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block;" />
        ${
          lead.price
            ? `<span style="position:absolute;left:2px;bottom:2px;background:rgba(255,255,255,0.92);color:#047857;font-size:7px;font-weight:800;padding:0.5px 3px;border-radius:999px;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(lead.price)}</span>`
            : firstTag
              ? `<span style="position:absolute;left:2px;bottom:2px;background:rgba(255,255,255,0.92);color:${palette.text};font-size:7px;font-weight:700;padding:0.5px 3px;border-radius:999px;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(firstTag)}</span>`
              : ""
        }
      </div>
    `
    : `
      <div class="bipost-pin-textbox" style="flex:1;min-height:0;margin:0 3.5px;padding:2.5px 4px;border-radius:6px;background:${palette.bg};display:flex;flex-direction:column;justify-content:center;overflow:hidden;">
        ${
          lead.price
            ? `<div class="bipost-pin-price" style="font-size:7.5px;font-weight:800;color:#047857;margin-bottom:0.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(lead.price)}</div>`
            : ""
        }
        <div class="bipost-pin-snippet" style="font-size:7.5px;line-height:1.2;font-weight:600;color:#0f172a;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-word;">${snippet}</div>
      </div>
    `;

  const focusShadow = isFocused
    ? `box-shadow:0 0 0 2.5px ${palette.band}66, 0 8px 18px -4px rgba(15,23,42,0.42);`
    : "";

  const pinDropSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="16" viewBox="0 0 24 28"><path d="M12 0C5.37 0 0 5.37 0 12c0 8.5 12 16 12 16s12-7.5 12-16C24 5.37 18.63 0 12 0z" fill="${palette.band}"/><circle cx="12" cy="11.5" r="4.5" fill="#ffffff"/></svg>`;

  const stackBackHtml =
    count > 1
      ? `
        ${count > 2 ? `<div class="bipost-pin-stack-back-2" style="border-color:${palette.band}88;"></div>` : ""}
        <div class="bipost-pin-stack-back-1" style="border-color:${palette.band}bb;"></div>
        <div class="bipost-pin-count-badge" style="background:${palette.band};">${count}</div>
      `
      : "";

  return `
    <div style="display:flex;flex-direction:column;align-items:center;">
      <div class="bipost-pin-stack-shell">
        ${stackBackHtml}
        <div class="bipost-square-pin" style="border-color:${palette.band};${focusShadow}">
          <div style="padding:2.5px 4px 2px;display:flex;align-items:center;gap:3px;flex-shrink:0;">
            <span style="width:12px;height:12px;border-radius:999px;background:${palette.soft};color:${palette.text};font-size:6.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">${initials}</span>
            <span class="bipost-pin-author" style="font-size:8px;font-weight:800;color:#0f172a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(lead.author)}</span>
          </div>
          ${mediaHtml}
          <div style="padding:2px 4px 2.5px;display:flex;align-items:center;justify-content:space-between;gap:3px;flex-shrink:0;">
            <span class="bipost-pin-metric" style="display:inline-flex;align-items:center;gap:2px;font-size:8px;font-weight:700;color:#334155;">
              ${HEART_SVG}<span>${lead.votes}</span>
            </span>
            <span class="bipost-pin-metric" style="display:inline-flex;align-items:center;gap:2px;font-size:8px;font-weight:700;color:#475569;">
              ${CHAT_TEXT_SVG}<span>${lead.comments.length}</span>
            </span>
          </div>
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
  const [viewportTick, setViewportTick] = useState(0);

  // Active expanded cluster state (works for 1 listing OR 200+ listings at the same spot!)
  const [activeClusterPostIds, setActiveClusterPostIds] = useState<string[]>(
    []
  );
  const [activeClusterCanZoom, setActiveClusterCanZoom] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [stackDisplayMode, setStackDisplayMode] = useState<"card" | "list">(
    "card"
  );
  const [stackSearch, setStackSearch] = useState("");
  const [stackSort, setStackSort] = useState<"newest" | "popular">("newest");
  const [stackVisibleCount, setStackVisibleCount] = useState(STACK_PAGE_SIZE);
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

  // Keep live post references inside the open cluster so votes/comments stay in sync in real time
  const activeClusterPosts = useMemo(() => {
    if (activeClusterPostIds.length === 0) return [];
    const idSet = new Set(activeClusterPostIds);
    const live = pinnedPosts.filter((p) => idSet.has(p.id));
    const q = stackSearch.toLocaleLowerCase("tr-TR").trim();
    const filtered = q
      ? live.filter(
          (p) =>
            p.text.toLocaleLowerCase("tr-TR").includes(q) ||
            p.author.toLocaleLowerCase("tr-TR").includes(q) ||
            p.price.toLocaleLowerCase("tr-TR").includes(q) ||
            p.category.toLocaleLowerCase("tr-TR").includes(q)
        )
      : live;

    if (stackSort === "popular") {
      return [...filtered].sort(
        (a, b) => b.votes - a.votes || b.timestamp - a.timestamp
      );
    }
    return [...filtered].sort((a, b) => b.timestamp - a.timestamp);
  }, [activeClusterPostIds, pinnedPosts, stackSearch, stackSort]);

  const totalInActiveCluster = useMemo(() => {
    if (activeClusterPostIds.length === 0) return 0;
    const idSet = new Set(activeClusterPostIds);
    return pinnedPosts.filter((p) => idSet.has(p.id)).length;
  }, [activeClusterPostIds, pinnedPosts]);

  const safeIndex =
    activeClusterPosts.length > 0
      ? Math.min(activeIndex, activeClusterPosts.length - 1)
      : 0;
  const expandedPost = activeClusterPosts[safeIndex] ?? null;

  const closeOverlay = useCallback(() => {
    setActiveClusterPostIds([]);
    setActiveIndex(0);
    setStackDisplayMode("card");
    setStackSearch("");
    setStackSort("newest");
    setStackVisibleCount(STACK_PAGE_SIZE);
  }, []);

  // Close overlay on Escape
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        closeOverlay();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeOverlay]);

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

        map.on("click", () => {
          closeOverlay();
        });

        // Re-cluster cleanly whenever zoom changes so distinct pins split apart as you zoom in
        map.on("zoomend", () => {
          setViewportTick((t) => t + 1);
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
  }, [closeOverlay]);

  // Auto-fit initial bounds or jump to focusedPostId
  useEffect(() => {
    if (!mapReady || !mapRef.current || !leafletRef.current) return;
    const map = mapRef.current;
    const L = leafletRef.current;

    if (focusedPostId) {
      const target = pinnedPosts.find((p) => p.id === focusedPostId);
      if (
        target &&
        typeof target.lat === "number" &&
        typeof target.lng === "number"
      ) {
        map.setView([target.lat, target.lng], Math.max(map.getZoom(), 14), {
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
  }, [mapReady, pinnedPosts, focusedPostId]);

  // Render zoom-aware clustered square pins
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

    const clusters = clusterPostsByScreenSpace(pinnedPosts, map);
    const activeIdSet = new Set(activeClusterPostIds);

    for (const cluster of clusters) {
      const isFocused = cluster.posts.some(
        (p) => activeIdSet.has(p.id) || focusedPostId === p.id
      );

      const icon = L.divIcon({
        className: "bipost-map-marker-wrap",
        html: buildClusterPinHtml(cluster, isFocused),
        iconSize: [74, 96],
        iconAnchor: [37, 96],
      });

      const marker = L.marker([cluster.lat, cluster.lng], {
        icon,
        zIndexOffset: isFocused ? 1000 : cluster.posts.length > 1 ? 500 : 0,
        title:
          cluster.posts.length > 1
            ? `${cluster.posts.length} ilan — ${cluster.posts[0].location || "Bu konum"}`
            : `${cluster.posts[0].author}: ${cluster.posts[0].text}`,
      });

      marker.on("click", (e) => {
        L.DomEvent.stopPropagation(e);
        setActiveClusterPostIds(cluster.posts.map((p) => p.id));
        setActiveClusterCanZoom(cluster.hasDistinctCoords);
        setActiveIndex(0);
        setStackDisplayMode("card");
        setStackSearch("");
        setStackVisibleCount(STACK_PAGE_SIZE);
        map.panTo([cluster.lat, cluster.lng], { animate: true });
      });

      marker.addTo(layer);
    }
  }, [
    mapReady,
    pinnedPosts,
    focusedPostId,
    activeClusterPostIds,
    viewportTick,
  ]);

  function handleZoomIn() {
    mapRef.current?.zoomIn();
  }

  function handleZoomOut() {
    mapRef.current?.zoomOut();
  }

  function handleFitAll() {
    closeOverlay();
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

  function handleZoomIntoActiveCluster() {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!map || !L || activeClusterPosts.length === 0) return;
    const bounds = L.latLngBounds(
      activeClusterPosts.map(
        (p) => [p.lat as number, p.lng as number] as [number, number]
      )
    );
    closeOverlay();
    map.fitBounds(bounds, { padding: [70, 70], maxZoom: 17, animate: true });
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

  async function handleExpandedHeartClick(postId: string) {
    if (!onVote || voting) return;
    setVoting(true);
    try {
      await onVote(postId, 1);
    } finally {
      setVoting(false);
    }
  }

  const isMultiCluster = totalInActiveCluster > 1;
  const expandedPalette = expandedPost
    ? getPalette(expandedPost.color)
    : null;
  const expandedHashtag = expandedPost
    ? extractFirstHashtag(expandedPost.text)
    : null;
  const visibleStackPosts = activeClusterPosts.slice(0, stackVisibleCount);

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
              closeOverlay();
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
                  closeOverlay();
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

      {/* Harita Alanı + Özel Zoom Kontrolleri + Harita İçi Büyütülmüş İlan / Çoklu Konum Yığını */}
      <div className="relative w-full h-[540px] sm:h-[620px] bg-slate-100">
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

        {/* Haritadan Çıkmadan Büyütülmüş İlan / Aynı Konumdaki Çoklu İlan Yığını (Dışına Dokununca Haritaya Döner) */}
        {totalInActiveCluster > 0 && (
          <div
            id="mapExpandedBackdrop"
            onClick={closeOverlay}
            className="absolute inset-0 z-[500] bg-slate-900/20 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
          >
            <div
              className="flex flex-col items-center w-full max-w-[356px] max-h-full"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Çoklu Konum Üst Gezinme Çubuğu (Aynı noktada 2..200+ ilan olduğunda!) */}
              {isMultiCluster && (
                <div
                  id="mapClusterBar"
                  className="w-full mb-2 bg-white/95 backdrop-blur-md rounded-2xl border border-slate-200 shadow-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Stack
                      weight="fill"
                      className="w-4 h-4 text-indigo-600 shrink-0"
                    />
                    <span className="text-xs font-extrabold text-slate-900 truncate">
                      Bu konumda {totalInActiveCluster} ilan
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {activeClusterCanZoom && (
                      <button
                        type="button"
                        id="mapClusterZoomBtn"
                        onClick={handleZoomIntoActiveCluster}
                        title="Haritada yaklaştırıp ayır"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 text-[11px] font-semibold transition-colors cursor-pointer"
                      >
                        <MagnifyingGlassPlus
                          weight="bold"
                          className="w-3.5 h-3.5"
                        />
                        <span>Ayır</span>
                      </button>
                    )}
                    <button
                      type="button"
                      id="mapClusterModeToggle"
                      onClick={() =>
                        setStackDisplayMode((m) =>
                          m === "card" ? "list" : "card"
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold transition-colors cursor-pointer"
                    >
                      {stackDisplayMode === "card" ? (
                        <>
                          <ListBullets weight="bold" className="w-3.5 h-3.5" />
                          <span>Tümü ({totalInActiveCluster})</span>
                        </>
                      ) : (
                        <>
                          <SquaresFour weight="bold" className="w-3.5 h-3.5" />
                          <span>Kart</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* MOD A: Çoklu Konum Kaydırılabilir Liste (200+ ilan için anında arama, sıralama ve sayfalama!) */}
              {isMultiCluster && stackDisplayMode === "list" ? (
                <div
                  id="mapClusterListCard"
                  className="w-full bg-white rounded-2xl border-2 border-indigo-500 shadow-2xl overflow-hidden flex flex-col max-h-[430px]"
                >
                  {/* Yığın İçi Arama & Sıralama */}
                  <div className="p-2.5 border-b border-slate-100 bg-slate-50 space-y-2 shrink-0">
                    {totalInActiveCluster >= 3 && (
                      <div className="relative">
                        <MagnifyingGlass className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          id="mapClusterSearchInput"
                          value={stackSearch}
                          onChange={(e) => {
                            setStackSearch(e.target.value);
                            setStackVisibleCount(STACK_PAGE_SIZE);
                          }}
                          placeholder="Bu konumdaki ilanlarda ara..."
                          className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-slate-500">
                        {activeClusterPosts.length} ilan gösteriliyor
                      </span>
                      <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-lg border border-slate-200 font-semibold">
                        <button
                          type="button"
                          onClick={() => setStackSort("newest")}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            stackSort === "newest"
                              ? "bg-slate-900 text-white"
                              : "text-slate-600"
                          }`}
                        >
                          Yeni
                        </button>
                        <button
                          type="button"
                          onClick={() => setStackSort("popular")}
                          className={`px-2 py-0.5 rounded-md cursor-pointer ${
                            stackSort === "popular"
                              ? "bg-slate-900 text-white"
                              : "text-slate-600"
                          }`}
                        >
                          Popüler
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Kaydırılabilir İlan Listesi */}
                  <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-2 space-y-1.5">
                    {visibleStackPosts.length === 0 ? (
                      <p className="text-center text-xs text-slate-400 py-8">
                        Aramaya uygun ilan bulunamadı.
                      </p>
                    ) : (
                      visibleStackPosts.map((item, idx) => {
                        const pal = getPalette(item.color);
                        return (
                          <div
                            key={item.id}
                            style={{ borderLeftColor: pal.band }}
                            className="bg-slate-50/70 hover:bg-slate-100/90 rounded-xl border border-slate-200/80 border-l-4 p-2.5 flex items-center gap-2.5 transition-colors"
                          >
                            {item.image ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.image}
                                alt=""
                                className="w-12 h-12 rounded-lg object-cover border border-white shadow-sm shrink-0 cursor-pointer"
                                onClick={() => {
                                  setActiveIndex(idx);
                                  setStackDisplayMode("card");
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  backgroundColor: pal.soft,
                                  color: pal.text,
                                }}
                                onClick={() => {
                                  setActiveIndex(idx);
                                  setStackDisplayMode("card");
                                }}
                                className="w-12 h-12 rounded-lg font-extrabold text-xs flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                {getAuthorInitials(item.author)}
                              </div>
                            )}

                            <div
                              className="flex-1 min-w-0 cursor-pointer"
                              onClick={() => {
                                setActiveIndex(idx);
                                setStackDisplayMode("card");
                              }}
                            >
                              <div className="flex items-center justify-between gap-1.5">
                                <span className="text-xs font-extrabold text-slate-900 truncate">
                                  {item.author}
                                </span>
                                {item.price && (
                                  <span className="text-[10px] font-extrabold text-emerald-700 bg-white px-1.5 py-0.5 rounded border border-emerald-200 shrink-0">
                                    {item.price}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-700 line-clamp-2 leading-snug mt-0.5">
                                {item.text}
                              </p>
                              <div className="flex items-center gap-3 mt-1 text-[10px] font-bold text-slate-600">
                                <span className="inline-flex items-center gap-1">
                                  <Heart
                                    weight="fill"
                                    className="w-3 h-3 text-rose-500"
                                  />
                                  {item.votes}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <ChatText weight="bold" className="w-3 h-3" />
                                  {item.comments.length}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                closeOverlay();
                                onSelectPost(item);
                              }}
                              style={{ backgroundColor: pal.band }}
                              title="İlana Git"
                              className="p-2 rounded-xl text-white shadow-sm hover:opacity-90 shrink-0 cursor-pointer"
                            >
                              <ArrowRight weight="bold" className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })
                    )}

                    {stackVisibleCount < activeClusterPosts.length && (
                      <button
                        type="button"
                        onClick={() =>
                          setStackVisibleCount((c) => c + STACK_PAGE_SIZE)
                        }
                        className="w-full py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition-colors cursor-pointer"
                      >
                        Daha Fazla Göster (
                        {activeClusterPosts.length - stackVisibleCount} ilan daha)
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                /* MOD B: Tekil veya Çoklu Yığın Büyütülmüş Örnek Kart (Önceki / Sonraki ile!) */
                expandedPost &&
                expandedPalette && (
                  <>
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

                      {/* Orta Medya / İçerik Alanı */}
                      {expandedPost.image ? (
                        <div className="space-y-2">
                          <div className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={expandedPost.image}
                              alt={`${expandedPost.author} ilan görseli`}
                              className="w-full h-40 object-cover block"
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

                      {/* Çoklu Konumda Önceki / Sonraki Kaydırma Çubuğu */}
                      {isMultiCluster && activeClusterPosts.length > 1 && (
                        <div className="flex items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            id="mapClusterPrevBtn"
                            onClick={() =>
                              setActiveIndex((i) =>
                                i <= 0 ? activeClusterPosts.length - 1 : i - 1
                              )
                            }
                            className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <CaretLeft weight="bold" className="w-3.5 h-3.5" />
                            <span>Önceki</span>
                          </button>
                          <span
                            id="mapClusterCounter"
                            className="text-xs font-extrabold text-slate-600"
                          >
                            {safeIndex + 1} / {activeClusterPosts.length}
                          </span>
                          <button
                            type="button"
                            id="mapClusterNextBtn"
                            onClick={() =>
                              setActiveIndex(
                                (i) => (i + 1) % activeClusterPosts.length
                              )
                            }
                            className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer"
                          >
                            <span>Sonraki</span>
                            <CaretRight weight="bold" className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}

                      {/* Alt Satır: Gerçek Kalp + Yorum Sayıları ve İlana Git Butonu */}
                      <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3.5 text-xs font-bold text-slate-700">
                          <button
                            type="button"
                            id="mapExpandedHeartBtn"
                            onClick={() =>
                              handleExpandedHeartClick(expandedPost.id)
                            }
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
                            closeOverlay();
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

                    {/* Alt Ok Ucu ve Harita Pini */}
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
                  </>
                )
              )}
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
          Aynı konumdaki birden fazla ilan sayaçlı deste halinde gruplanır;
          dokunarak tümünü gezebilir veya &ldquo;İlana Git&rdquo; ile listeye
          geçebilirsiniz.
        </span>
        <span className="font-medium text-slate-600">
          Konum eklenmeyen ilanlar haritada listelenmez.
        </span>
      </div>
    </div>
  );
}
