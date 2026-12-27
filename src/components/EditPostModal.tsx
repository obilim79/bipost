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

export function EditPostModal({ post, onClose, onSave }: EditPostModalProps) {
  const [text, setText] = useState(post?.text ?? "");
  const [category, setCategory] = useState(post?.category ?? CATEGORIES[0].value);
  const [price, setPrice] = useState(post?.price ?? "");
  const [location, setLocation] = useState(post?.location ?? "");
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
          }
        } catch {
          setLocation(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGeoError("Konum izni alınamadı.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!post || !text.trim() || saving) return;
    setSaving(true);
    try {
      const ok = await onSave(post.id, {
        text: text.trim(),
        category,
        price: price.trim(),
        location: location.trim(),
        lat: location.trim() && coords ? coords.lat : null,
        lng: location.trim() && coords ? coords.lng : null,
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

        {/* Konum & Otomatik Konum Bul */}
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={location}
              onChange={(e) => {
                setLocation(e.target.value);
                if (!e.target.value.trim()) setCoords(null);
              }}
              placeholder="Konum (isteğe bağlı — boş bırakılırsa haritada yer almaz)"
              maxLength={80}
              className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
            />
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
          {coords && (
            <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800 font-medium">
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin weight="fill" className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Haritada pinli ({coords.lat.toFixed(4)}, {coords.lng.toFixed(4)})
                </span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setCoords(null);
                  setLocation("");
                }}
                className="text-rose-600 hover:underline font-semibold shrink-0 cursor-pointer"
              >
                Haritadan Kaldır
              </button>
            </div>
          )}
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
