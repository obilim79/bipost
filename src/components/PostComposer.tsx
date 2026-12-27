"use client";

import { useRef, useState } from "react";
import {
  Camera,
  Crosshair,
  Image as ImageIcon,
  Images,
  Link as LinkIcon,
  MapPin,
  Paperclip,
  PaperPlaneTilt,
  X,
} from "@phosphor-icons/react";
import {
  BAND_COLORS,
  CATEGORIES,
  type BandColorId,
  type PostFile,
} from "@/lib/types";

interface PostComposerProps {
  defaultAuthor: string;
  defaultContact: string;
  onPublish: (payload: {
    author: string;
    contact: string;
    category: string;
    price: string;
    location: string;
    lat: number | null;
    lng: number | null;
    text: string;
    image: string;
    file: PostFile | null;
    link: string;
    color: BandColorId;
  }) => Promise<boolean>;
  onToast: (message: string) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Görsel okunamadı."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new window.Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxDim = 1200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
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

export function PostComposer({
  defaultAuthor,
  defaultContact,
  onPublish,
  onToast,
  textareaRef,
}: PostComposerProps) {
  const [author, setAuthor] = useState(defaultAuthor);
  const [contact, setContact] = useState(defaultContact);
  const [category, setCategory] = useState<string>(CATEGORIES[0].value);
  const [price, setPrice] = useState("");
  const [location, setLocation] = useState("");
  const [city, setCity] = useState("");
  const [district, setDistrict] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [showManualAddress, setShowManualAddress] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [uploadedPhoto, setUploadedPhoto] = useState("");
  const [uploadedFile, setUploadedFile] = useState<PostFile | null>(null);
  const [showExtras, setShowExtras] = useState(false);
  const [selectedColorId, setSelectedColorId] = useState<BandColorId>("indigo");
  const [submitting, setSubmitting] = useState(false);

  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const selectedColor =
    BAND_COLORS.find((c) => c.id === selectedColorId) ?? BAND_COLORS[0];
  const remaining = 140 - text.length;

  const avatarInitials = (author || defaultAuthor || "SEN")
    .replace(/^@/, "")
    .slice(0, 3)
    .toUpperCase();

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
            setLocation(data.label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`);
            if (typeof data.city === "string") setCity(data.city);
            if (typeof data.district === "string") setDistrict(data.district);
            if (typeof data.neighborhood === "string") {
              setNeighborhood(data.neighborhood);
            }
          } else {
            setLocation(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
          }
          onToast("Konum bulundu ve harita pini eklendi!");
        } catch {
          setLocation(`${lat.toFixed(4)}, ${lng.toFixed(4)}`);
          onToast("GPS konumu eklendi!");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGeoError(
          "Konum alınamadı. Tarayıcı konum iznini açabilir veya şehir/ilçe elle girebilirsiniz."
        );
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  async function resolveAddressCoords(options: {
    silent?: boolean;
  } = {}): Promise<{
    lat: number;
    lng: number;
    label: string;
    precision?: string;
  } | null> {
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
        precision: data.precision,
      };
    } catch {
      if (!options.silent) {
        setGeoError("Konum servisi şu an yanıt vermiyor.");
      }
      return null;
    }
  }

  async function handleGeocodeManualLocation() {
    const hasStructured = Boolean(city.trim() || district.trim() || neighborhood.trim());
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
      if (neighborhood.trim() && resolved.precision === "district") {
        onToast("İlçe merkezi haritada işaretlendi!");
      } else {
        onToast("Konum haritada işaretlendi!");
      }
    } finally {
      setLocating(false);
    }
  }

  async function handlePhotoSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      onToast("Lütfen geçerli bir görsel dosyası seçin.");
      return;
    }
    try {
      const compressed = await compressImageFile(file);
      setUploadedPhoto(compressed);
      setShowExtras(true);
      onToast("Fotoğraf eklendi!");
    } catch {
      onToast("Fotoğraf yüklenirken hata oluştu.");
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 1_500_000) {
      onToast("Dosya boyutu en fazla 1.5 MB olabilir.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || "");
      setUploadedFile({
        name: file.name,
        size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        mimeType: file.type,
        data,
      });
      setShowExtras(true);
      onToast(`Dosya eklendi: ${file.name}`);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) {
      onToast("Lütfen bir ileti yazın.");
      textareaRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      let finalLocation =
        location.trim() || composeAddressLabel(neighborhood, district, city);
      let finalCoords = finalLocation ? coords : null;

      // Şehir/İlçe(/Mahalle) veya konum elle girildiyse ama henüz pinlenmediyse otomatik çözümle
      if (finalLocation && !finalCoords) {
        const resolved = await resolveAddressCoords({ silent: true });
        if (resolved) {
          finalCoords = { lat: resolved.lat, lng: resolved.lng };
          if (resolved.label) finalLocation = resolved.label;
        }
      }

      const ok = await onPublish({
        author: author.trim() || defaultAuthor,
        contact: contact.trim() || defaultContact,
        category,
        price: price.trim(),
        location: finalLocation,
        lat: finalLocation && finalCoords ? finalCoords.lat : null,
        lng: finalLocation && finalCoords ? finalCoords.lng : null,
        text: text.trim(),
        image: uploadedPhoto || imageUrl.trim(),
        file: uploadedFile,
        link: linkUrl.trim(),
        color: selectedColorId,
      });

      if (ok) {
        setText("");
        setPrice("");
        setLocation("");
        setCity("");
        setDistrict("");
        setNeighborhood("");
        setShowManualAddress(false);
        setCoords(null);
        setGeoError(null);
        setImageUrl("");
        setLinkUrl("");
        setUploadedPhoto("");
        setUploadedFile(null);

        const idx = BAND_COLORS.findIndex((c) => c.id === selectedColorId);
        setSelectedColorId(BAND_COLORS[(idx + 1) % BAND_COLORS.length].id);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      id="composerCard"
      onSubmit={handleSubmit}
      className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
    >
      {/* Renkli Üst Bant */}
      <div
        id="composerColorBar"
        className={`h-2.5 w-full ${selectedColor.bg} transition-colors duration-300`}
      />

      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-indigo-100 text-indigo-700 font-extrabold text-xs flex items-center justify-center shrink-0 tracking-tight">
            {avatarInitials || "SEN"}
          </div>

          <div className="flex-1 space-y-3 min-w-0">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                id="postAuthor"
                value={author}
                onChange={(e) => setAuthor(e.target.value)}
                placeholder={defaultAuthor || "@kullaniciadi (isteğe bağlı)"}
                maxLength={32}
                className="flex-1 min-w-[140px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 transition-colors"
              />
              <input
                type="text"
                id="postContact"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder={defaultContact || "İletişim (Tel/Mail/DM)"}
                maxLength={120}
                className="flex-1 min-w-[140px] px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 transition-colors"
              />
            </div>

            {/* Sahibinden Tarzı: Kategori, Fiyat ve Konum (Otomatik & Elle Şehir/İlçe/Mahalle) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                id="postCategory"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                aria-label="Kategori"
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 transition-colors"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat.value} value={cat.value}>
                    {cat.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                id="postPrice"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Fiyat (örn: 25.000 TL)"
                maxLength={40}
                className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 transition-colors"
              />
              <div className="flex gap-1">
                <input
                  type="text"
                  id="postLocation"
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setCity("");
                    setDistrict("");
                    setNeighborhood("");
                    setCoords(null);
                    setGeoError(null);
                  }}
                  placeholder="Konum (Şehir, İlçe)"
                  maxLength={80}
                  className="flex-1 min-w-0 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 transition-colors"
                />
                <button
                  type="button"
                  id="manualAddressToggleBtn"
                  onClick={() => setShowManualAddress((v) => !v)}
                  title="Şehir, İlçe, Mahalle elle gir"
                  aria-label="Şehir, İlçe, Mahalle elle gir"
                  aria-expanded={showManualAddress}
                  className={`px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center justify-center shrink-0 cursor-pointer ${
                    showManualAddress
                      ? "bg-indigo-600 border-indigo-600 text-white"
                      : "bg-slate-50 hover:bg-indigo-50 border-slate-200 text-slate-600 hover:text-indigo-700"
                  }`}
                >
                  <MapPin weight="bold" className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  id="autoLocateBtn"
                  onClick={handleAutoLocate}
                  disabled={locating}
                  title="Konumumu otomatik bul (Haritada pinle)"
                  aria-label="Konumumu otomatik bul"
                  className={`px-2 py-1.5 rounded-lg border text-xs font-semibold transition-colors flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60 ${
                    coords
                      ? "bg-emerald-50 border-emerald-300 text-emerald-700"
                      : "bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-700"
                  }`}
                >
                  <Crosshair
                    weight="bold"
                    className={`w-4 h-4 ${locating ? "animate-spin" : ""}`}
                  />
                </button>
              </div>
            </div>

            {/* Elle Şehir / İlçe / Mahalle Giriş Paneli */}
            {showManualAddress && (
              <div
                id="manualAddressPanel"
                className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                    <MapPin weight="fill" className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Elle Adres Gir (Haritada Pinle)</span>
                  </span>
                  <span className="text-[10px] text-slate-500">
                    Şehir + İlçe yeterli, Mahalle isteğe bağlı
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    id="postCity"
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
                    id="postDistrict"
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
                    id="postNeighborhood"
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
                      : "Şehir ve ilçe yazıp Haritada Bul'a basabilir veya doğrudan paylaşabilirsiniz."}
                  </span>
                  <button
                    type="button"
                    id="geocodeManualAddressBtn"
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

            {/* Harita Konum Durum Şeridi (Yalnızca konum girildiğinde veya hata oluştuğunda) */}
            {(coords || (location.trim() && !coords) || geoError) && (
              <div className="space-y-1">
                {coords ? (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-medium text-emerald-800">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin
                        weight="fill"
                        className="w-3.5 h-3.5 text-emerald-600 shrink-0"
                      />
                      <span className="truncate">
                        Haritada pinlenecek ({location || `${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}`})
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={clearAllLocation}
                      className="text-rose-600 hover:underline font-semibold shrink-0 cursor-pointer"
                    >
                      Kaldır
                    </button>
                  </div>
                ) : location.trim() ? (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
                    <span className="truncate">
                      Paylaşınca haritada otomatik pinlenir veya şimdi doğrulayabilirsiniz.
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
                  <p
                    role="alert"
                    className="text-[11px] text-rose-600 font-medium px-1"
                  >
                    {geoError}
                  </p>
                )}
              </div>
            )}

            {/* 140 Karakter Textarea */}
            <div className="relative">
              <textarea
                ref={textareaRef}
                id="postText"
                maxLength={140}
                rows={3}
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="İlanınızı, reklamınızı veya düşüncenizi yazın... #satilik #is #bursa"
                className="w-full p-3 pb-7 bg-slate-50 border border-slate-200 rounded-xl text-sm resize-none outline-none focus:bg-white focus:border-indigo-500 transition-all"
              />
              <div
                id="charCounter"
                className={`absolute bottom-2.5 right-3 text-xs font-bold ${
                  remaining <= 20 ? "text-rose-500" : "text-slate-400"
                }`}
              >
                {remaining}
              </div>
            </div>

            {/* Fotoğraf, Dosya ve Link Alanları (Açılır/Kapanır) */}
            {showExtras && (
              <div id="extraInputs" className="space-y-2.5 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <ImageIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="url"
                      id="postImage"
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="Fotoğraf URL (https://...)"
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:bg-white focus:border-indigo-500"
                    />
                  </div>
                  <div className="relative">
                    <LinkIcon className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="url"
                      id="postLink"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="Bağlantı Linki (https://...)"
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:bg-white focus:border-indigo-500"
                    />
                  </div>
                </div>

                {/* Kamera / Arşiv / Dosya butonları */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Camera weight="bold" className="w-3.5 h-3.5" />
                    <span>Fotoğraf Çek</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Images weight="bold" className="w-3.5 h-3.5" />
                    <span>Arşivden Seç</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Paperclip weight="bold" className="w-3.5 h-3.5" />
                    <span>Dosya Ekle</span>
                  </button>
                </div>

                {/* Yüklenen fotoğraf ve dosya önizlemeleri */}
                {(uploadedPhoto || uploadedFile) && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
                    {uploadedPhoto && (
                      <div className="inline-flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl p-1.5 pr-2.5">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={uploadedPhoto}
                          alt="Yüklenen fotoğraf önizlemesi"
                          className="w-10 h-10 object-cover rounded-lg border border-slate-200"
                        />
                        <button
                          type="button"
                          onClick={() => setUploadedPhoto("")}
                          className="text-xs font-semibold text-rose-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <X weight="bold" className="w-3.5 h-3.5" />
                          Kaldır
                        </button>
                      </div>
                    )}
                    {uploadedFile && (
                      <div className="inline-flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-2.5 py-1.5 text-xs">
                        <Paperclip
                          weight="bold"
                          className="w-3.5 h-3.5 text-amber-700"
                        />
                        <span className="font-semibold text-slate-800 max-w-[160px] truncate">
                          {uploadedFile.name}
                        </span>
                        <span className="text-[10px] text-slate-500">
                          ({uploadedFile.size})
                        </span>
                        <button
                          type="button"
                          onClick={() => setUploadedFile(null)}
                          className="text-rose-600 hover:text-rose-800 cursor-pointer"
                          aria-label="Dosyayı kaldır"
                        >
                          <X weight="bold" className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Gizli dosya inputları */}
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handlePhotoSelected}
              className="hidden"
            />
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileSelected}
              className="hidden"
            />

            {/* Alt Araç Çubuğu */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowExtras((v) => !v)}
                  className={`p-2 rounded-lg transition-colors cursor-pointer ${
                    showExtras
                      ? "text-indigo-600 bg-indigo-50"
                      : "text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                  }`}
                  title="URL veya Link Alanını Aç"
                >
                  <LinkIcon weight="bold" className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                  title="Fotoğraf Çek veya Arşivden Seç"
                >
                  <Camera weight="bold" className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                  title="Dosyadan Yükle (PDF, DOC, ZIP, vb.)"
                >
                  <Paperclip weight="bold" className="w-[18px] h-[18px]" />
                </button>

                <div className="h-5 w-px bg-slate-200 mx-1" />

                {/* Bant Rengi Seçici */}
                <div className="flex items-center gap-1.5" id="colorPicker">
                  {BAND_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedColorId(c.id)}
                      className={`w-5 h-5 rounded-full ${c.bg} transition-transform hover:scale-110 cursor-pointer ${
                        selectedColorId === c.id
                          ? "ring-2 ring-offset-2 ring-slate-800 scale-110"
                          : ""
                      }`}
                      title={`${c.label} bant`}
                      aria-label={`${c.label} bant rengi`}
                    />
                  ))}
                </div>
              </div>

              <button
                type="submit"
                id="publishPostBtn"
                disabled={submitting}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 disabled:opacity-60 text-white font-semibold text-sm transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <PaperPlaneTilt weight="bold" className="w-4 h-4" />
                <span>{submitting ? "Asılıyor..." : "Panoya As"}</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </form>
  );
}
