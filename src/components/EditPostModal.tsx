"use client";

import { useState } from "react";
import {
  Crosshair,
  FloppyDisk,
  MapPin,
  PencilSimple,
  X,
} from "@phosphor-icons/react";
import {
  BAND_COLORS,
  CATEGORIES,
  type BandColorId,
  type Post,
} from "@/lib/types";

interface EditPostModalProps {
  post: Post | null;
  onClose: () => void;
  onSave: (
    postId: string,
    payload: {
      text: string;
      category: string;
      price: string;
      location: string;
      lat: number | null;
      lng: number | null;
      contact: string;
      link: string;
      color: BandColorId;
    }
  ) => Promise<boolean>;
}

const NON_GEO_LOCATION_PATTERNS =
  /^(uzaktan|remote|online|türkiye geneli|turkiye geneli|her yer|evden)$/i;

function composeAddressLabel(
  neighborhood: string,
  district: string,
  city: string
): string {
  return [neighborhood.trim(), district.trim(), city.trim()]
    .filter(Boolean)
    .join(", ")
    .slice(0, 80);
}

function parseInitialAddress(locationStr: string): {
  city: string;
  district: string;
  neighborhood: string;
} {
  const parts = locationStr
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    return {
      neighborhood: parts[0],
      district: parts[1],
      city: parts[2],
    };
  }
  if (parts.length === 2) {
    return {
      neighborhood: "",
      district: parts[0],
      city: parts[1],
    };
  }
  return { neighborhood: "", district: "", city: "" };
}

export function EditPostModal({ post, onClose, onSave }: EditPostModalProps) {
  const initialAddr = parseInitialAddress(post?.location ?? "");
  const [text, setText] = useState(post?.text ?? "");
  const [category, setCategory] = useState(post?.category ?? CATEGORIES[0].value);
  const [price, setPrice] = useState(post?.price ?? "");
  const [location, setLocation] = useState(post?.location ?? "");
  const [city, setCity] = useState(initialAddr.city);
  const [district, setDistrict] = useState(initialAddr.district);
  const [neighborhood, setNeighborhood] = useState(initialAddr.neighborhood);
  const [showManualAddress, setShowManualAddress] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    typeof post?.lat === "number" && typeof post?.lng === "number"
      ? { lat: post.lat, lng: post.lng }
      : null
  );
  const [contact, setContact] = useState(post?.contact ?? "");
  const [link, setLink] = useState(post?.link ?? "");
  const [color, setColor] = useState<BandColorId>(post?.color ?? "indigo");
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!post) return null;

  const remaining = 140 - text.length;

  function updateStructuredAddress(next: {
    city?: string;
    district?: string;
    neighborhood?: string;
  }) {
    const nextCity = next.city !== undefined ? next.city : city;
    const nextDistrict = next.district !== undefined ? next.district : district;
    const nextNeighborhood =
      next.neighborhood !== undefined ? next.neighborhood : neighborhood;

    setCity(nextCity);
    setDistrict(nextDistrict);
    setNeighborhood(nextNeighborhood);
    setLocation(composeAddressLabel(nextNeighborhood, nextDistrict, nextCity));
    setCoords(null);
    setGeoError(null);
  }

  function clearAllLocation() {
    setCoords(null);
    setLocation("");
    setCity("");
    setDistrict("");
    setNeighborhood("");
    setGeoError(null);
  }

  function handleAutoLocate() {
    if (!navigator.geolocation) {
      setGeoError("Tarayıcınız otomatik konum bulmayı desteklemiyor.");
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        try {
          const res = await fetch(
            `/api/geocode?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(lng)}`
          );
          if (res.ok) {
            const data = await res.json();
            if (data.label) setLocation(data.label);
            if (typeof data.city === "string") setCity(data.city);
            if (typeof data.district === "string") setDistrict(data.district);
            if (typeof data.neighborhood === "string") {
              setNeighborhood(data.neighborhood);
            }
          }
        } catch {
          setLocation(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGeoError("Konum izni alınamadı. Şehir/ilçe elle girebilirsiniz.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function resolveAddressCoords(options: {
    silent?: boolean;
  } = {}): Promise<{ lat: number; lng: number; label: string } | null> {
    const cleanCity = city.trim();
    const cleanDistrict = district.trim();
    const cleanNeighborhood = neighborhood.trim();
    const cleanLocation = location.trim();

    let url = "";
    if (cleanCity && cleanDistrict) {
      const params = new URLSearchParams({
        city: cleanCity,
        district: cleanDistrict,
      });
      if (cleanNeighborhood) {
        params.set("neighborhood", cleanNeighborhood);
      }
      url = `/api/geocode?${params.toString()}`;
    } else if (cleanLocation) {
      if (options.silent && NON_GEO_LOCATION_PATTERNS.test(cleanLocation)) {
        return null;
      }
      url = `/api/geocode?q=${encodeURIComponent(cleanLocation)}`;
    } else {
      return null;
    }

    try {
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok || typeof data.lat !== "number" || typeof data.lng !== "number") {
        if (!options.silent) {
          setGeoError(data.error || "Konum haritada bulunamadı.");
        }
        return null;
      }
      return {
        lat: data.lat,
        lng: data.lng,
        label:
          (cleanCity && cleanDistrict
            ? composeAddressLabel(cleanNeighborhood, cleanDistrict, cleanCity)
            : "") ||
          data.label ||
          cleanLocation,
      };
    } catch {
      if (!options.silent) {
        setGeoError("Konum servisi şu an yanıt vermiyor.");
      }
      return null;
    }
  }

  async function handleGeocodeManualLocation() {
    const hasStructured = Boolean(
      city.trim() || district.trim() || neighborhood.trim()
    );
    if (hasStructured && (!city.trim() || !district.trim())) {
      setGeoError("Haritada konum bulmak için en az Şehir ve İlçe girin.");
      return;
    }
    if (!hasStructured && !location.trim()) {
      handleAutoLocate();
      return;
    }
    setLocating(true);
    setGeoError(null);
    try {
      const resolved = await resolveAddressCoords({ silent: false });
      if (!resolved) return;
      setCoords({ lat: resolved.lat, lng: resolved.lng });
      if (resolved.label) setLocation(resolved.label);
    } finally {
      setLocating(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!post || !text.trim() || saving) return;
    setSaving(true);
    try {
      let finalLocation =
        location.trim() || composeAddressLabel(neighborhood, district, city);
      let finalCoords = finalLocation ? coords : null;

      if (finalLocation && !finalCoords) {
        const resolved = await resolveAddressCoords({ silent: true });
        if (resolved) {
          finalCoords = { lat: resolved.lat, lng: resolved.lng };
          if (resolved.label) finalLocation = resolved.label;
        }
      }

      const ok = await onSave(post.id, {
        text: text.trim(),
        category,
        price: price.trim(),
        location: finalLocation,
        lat: finalLocation && finalCoords ? finalCoords.lat : null,
        lng: finalLocation && finalCoords ? finalCoords.lng : null,
        contact: contact.trim(),
        link: link.trim(),
        color,
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      id="editPostModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="editPostModalTitle"
      className="fixed inset-0 z-[60] flex items-center justify-center p-4"
    >
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <form
        onSubmit={handleSubmit}
        className="relative bg-white rounded-2xl max-w-lg w-full p-5 shadow-2xl space-y-3.5 border border-slate-200 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h3
            id="editPostModalTitle"
            className="font-bold text-slate-900 flex items-center gap-2"
          >
            <PencilSimple weight="fill" className="w-5 h-5 text-indigo-600" />
            <span>İlanı Düzenle</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Kategori"
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
          >
            {CATEGORIES.map((cat) => (
              <option key={cat.value} value={cat.value}>
                {cat.label}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Fiyat (örn: 25.000 TL)"
            maxLength={40}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
          />
        </div>

        {/* Konum & Otomatik / Elle Şehir-İlçe-Mahalle Konum Bul */}
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <input
              type="text"
              id="editPostLocation"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                setCity("");
                setDistrict("");
                setNeighborhood("");
                setCoords(null);
                setGeoError(null);
              }}
              placeholder="Konum (Şehir, İlçe — boş bırakılırsa haritada yer almaz)"
              maxLength={80}
              className="flex-1 min-w-0 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
            />
            <button
              type="button"
              id="editManualAddressToggleBtn"
              onClick={() => setShowManualAddress((v) => !v)}
              title="Şehir, İlçe, Mahalle elle gir"
              aria-expanded={showManualAddress}
              className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                showManualAddress
                  ? "bg-indigo-600 border-indigo-600 text-white"
                  : "bg-slate-50 hover:bg-indigo-50 border-slate-200 text-slate-700 hover:text-indigo-700"
              }`}
            >
              <MapPin weight="bold" className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Şehir/İlçe</span>
            </button>
            <button
              type="button"
              onClick={handleAutoLocate}
              disabled={locating}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              <Crosshair
                weight="bold"
                className={`w-3.5 h-3.5 ${locating ? "animate-spin" : ""}`}
              />
              <span>Konum Bul</span>
            </button>
          </div>

          {showManualAddress && (
            <div
              id="editManualAddressPanel"
              className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                  <MapPin weight="fill" className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Elle Adres Gir</span>
                </span>
                <span className="text-[10px] text-slate-500">
                  Şehir + İlçe yeterli, Mahalle isteğe bağlı
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  id="editPostCity"
                  value={city}
                  onChange={(e) =>
                    updateStructuredAddress({ city: e.target.value })
                  }
                  placeholder="Şehir (örn: Bursa)"
                  maxLength={40}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  id="editPostDistrict"
                  value={district}
                  onChange={(e) =>
                    updateStructuredAddress({ district: e.target.value })
                  }
                  placeholder="İlçe (örn: Nilüfer)"
                  maxLength={40}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium outline-none focus:border-indigo-500"
                />
                <input
                  type="text"
                  id="editPostNeighborhood"
                  value={neighborhood}
                  onChange={(e) =>
                    updateStructuredAddress({ neighborhood: e.target.value })
                  }
                  placeholder="Mahalle (isteğe bağlı)"
                  maxLength={40}
                  className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-medium outline-none focus:border-indigo-500"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-500 truncate">
                  {city.trim() && district.trim()
                    ? `Adres: ${composeAddressLabel(neighborhood, district, city)}`
                    : "Şehir ve ilçe yazıp Haritada Bul'a basabilir veya doğrudan kaydedebilirsiniz."}
                </span>
                <button
                  type="button"
                  id="editGeocodeManualBtn"
                  onClick={handleGeocodeManualLocation}
                  disabled={locating || !city.trim() || !district.trim()}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
                >
                  <MapPin weight="bold" className="w-3 h-3" />
                  <span>{locating ? "Aranıyor..." : "Haritada Bul"}</span>
                </button>
              </div>
            </div>
          )}

          {coords ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium">
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin weight="fill" className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span className="truncate">
                  Haritada pinli ({location || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`})
                </span>
              </span>
              <button
                type="button"
                onClick={clearAllLocation}
                className="text-rose-600 hover:underline font-semibold shrink-0 cursor-pointer"
              >
                Haritadan Kaldır
              </button>
            </div>
          ) : location.trim() ? (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              <span className="truncate">
                Kaydedince haritada otomatik pinlenir veya şimdi doğrulayabilirsiniz.
              </span>
              <button
                type="button"
                onClick={handleGeocodeManualLocation}
                disabled={locating}
                className="text-indigo-600 hover:underline font-semibold shrink-0 cursor-pointer"
              >
                {locating ? "Aranıyor..." : "Haritada Pinle"}
              </button>
            </div>
          ) : null}
          {geoError && (
            <p role="alert" className="text-[11px] text-rose-600 font-medium">
              {geoError}
            </p>
          )}
        </div>

        {/* 140 Karakter Metin */}
        <div className="relative">
          <textarea
            id="editPostText"
            maxLength={140}
            rows={3}
            required
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full p-3 pb-7 bg-slate-50 border border-slate-200 rounded-xl text-sm resize-none outline-none focus:bg-white focus:border-indigo-500"
          />
          <div
            className={`absolute bottom-2.5 right-3 text-xs font-bold ${
              remaining <= 20 ? "text-rose-500" : "text-slate-400"
            }`}
          >
            {remaining}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <input
            type="text"
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="İletişim (Tel/Mail/DM)"
            maxLength={120}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
          />
          <input
            type="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="Bağlantı Linki (https://...)"
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
          />
        </div>

        {/* Bant Rengi */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            {BAND_COLORS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setColor(c.id)}
                className={`w-5 h-5 rounded-full ${c.bg} transition-transform hover:scale-110 cursor-pointer ${
                  color === c.id
                    ? "ring-2 ring-offset-2 ring-slate-800 scale-110"
                    : ""
                }`}
                title={`${c.label} bant`}
              />
            ))}
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              id="saveEditPostBtn"
              disabled={saving || !text.trim()}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <FloppyDisk weight="bold" className="w-4 h-4" />
              <span>{saving ? "Kaydediliyor..." : "Kaydet"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
