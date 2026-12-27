import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  quarter?: string;
  village?: string;
  town?: string;
  city_district?: string;
  district?: string;
  county?: string;
  city?: string;
  province?: string;
  state?: string;
  country?: string;
}

interface GeocodePayload {
  lat: number;
  lng: number;
  label: string;
  city: string;
  district: string;
  neighborhood: string;
  precision: "neighborhood" | "district" | "city" | "point";
}

const NOMINATIM_HEADERS = {
  "User-Agent": "bipostit/1.0 (https://bipost-xi.vercel.app)",
  Accept: "application/json",
};

const geocodeCache = new Map<string, GeocodePayload>();
const MAX_CACHE_SIZE = 300;

function setCached(key: string, value: GeocodePayload) {
  if (geocodeCache.size >= MAX_CACHE_SIZE) {
    const oldest = geocodeCache.keys().next().value;
    if (oldest) geocodeCache.delete(oldest);
  }
  geocodeCache.set(key, value);
}

function normTR(val: string): string {
  return val.trim().toLocaleLowerCase("tr-TR");
}

function cleanPart(val: string | null | undefined, maxLen = 40): string {
  return (val ?? "").replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function buildLocationLabel(parts: {
  neighborhood?: string;
  district?: string;
  city?: string;
}): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of [parts.neighborhood, parts.district, parts.city]) {
    const cleaned = cleanPart(raw, 40);
    if (!cleaned) continue;
    const key = normTR(cleaned);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(cleaned);
  }
  return unique.join(", ").slice(0, 80);
}

function extractTurkishParts(address?: NominatimAddress): {
  neighborhood: string;
  district: string;
  city: string;
} {
  if (!address) return { neighborhood: "", district: "", city: "" };

  const city = cleanPart(address.province || address.city || address.state);
  const rawDistrict = cleanPart(
    address.town ||
      address.city_district ||
      address.district ||
      address.county
  );
  const district =
    rawDistrict && normTR(rawDistrict) !== normTR(city) ? rawDistrict : "";

  const rawNeighborhood = cleanPart(
    address.neighbourhood ||
      address.quarter ||
      address.suburb ||
      address.village
  );
  const neighborhood =
    rawNeighborhood &&
    normTR(rawNeighborhood) !== normTR(district) &&
    normTR(rawNeighborhood) !== normTR(city)
      ? rawNeighborhood
      : "";

  return { neighborhood, district, city };
}

function formatTurkishLocation(
  address?: NominatimAddress,
  fallback?: string
): { label: string; neighborhood: string; district: string; city: string } {
  const parts = extractTurkishParts(address);
  const label =
    buildLocationLabel(parts) ||
    (fallback || "")
      .split(",")
      .slice(0, 3)
      .map((s) => s.trim())
      .filter(Boolean)
      .join(", ")
      .slice(0, 80);
  return { label, ...parts };
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    name?: string;
    city?: string;
    county?: string;
    district?: string;
    locality?: string;
    state?: string;
    countrycode?: string;
  };
}

async function searchPhoton(
  query: string,
  countryCode?: string
): Promise<{
  lat: number;
  lng: number;
  display_name?: string;
  address?: NominatimAddress;
} | null> {
  const params = new URLSearchParams({
    q: query,
    limit: countryCode ? "5" : "1",
  });
  const res = await fetch(
    `https://photon.komoot.io/api/?${params.toString()}`,
    {
      headers: NOMINATIM_HEADERS,
      signal: AbortSignal.timeout(6000),
    }
  );
  if (!res.ok) return null;

  const data = (await res.json()) as { features?: PhotonFeature[] };
  const features = data.features ?? [];
  const picked = countryCode
    ? features.find(
        (f) =>
          (f.properties?.countrycode || "").toLowerCase() ===
          countryCode.toLowerCase()
      )
    : features[0];

  const coords = picked?.geometry?.coordinates;
  if (!picked || !coords || coords.length < 2) return null;

  const lng = Number(coords[0]);
  const lat = Number(coords[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const p = picked.properties ?? {};
  return {
    lat: Math.round(lat * 1_000_000) / 1_000_000,
    lng: Math.round(lng * 1_000_000) / 1_000_000,
    display_name: [p.locality, p.district, p.county, p.city, p.state]
      .filter(Boolean)
      .join(", "),
    address: {
      neighbourhood: p.locality,
      district: p.district || p.county,
      city: p.city,
      state: p.state,
    },
  };
}

async function searchNominatim(
  query: string,
  countryCode?: string
): Promise<{
  lat: number;
  lng: number;
  display_name?: string;
  address?: NominatimAddress;
} | null> {
  const params = new URLSearchParams({
    format: "jsonv2",
    q: query,
    limit: "1",
    addressdetails: "1",
    "accept-language": "tr",
  });
  if (countryCode) {
    params.set("countrycodes", countryCode);
  }

  let nominatimErrored = false;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?${params.toString()}`,
      {
        headers: NOMINATIM_HEADERS,
        signal: AbortSignal.timeout(5500),
      }
    );
    if (res.ok) {
      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name?: string;
        address?: NominatimAddress;
      }>;
      if (results && results.length > 0) {
        const top = results[0];
        const lat = Number(top.lat);
        const lng = Number(top.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          return {
            lat: Math.round(lat * 1_000_000) / 1_000_000,
            lng: Math.round(lng * 1_000_000) / 1_000_000,
            display_name: top.display_name,
            address: top.address,
          };
        }
      }
    } else {
      nominatimErrored = true;
    }
  } catch {
    nominatimErrored = true;
  }

  // Fallback to Photon (OpenStreetMap-based) if Nominatim returned no match or rate-limited
  try {
    const photonMatch = await searchPhoton(query, countryCode);
    if (photonMatch) return photonMatch;
  } catch {
    if (nominatimErrored) {
      throw new Error("UPSTREAM_UNAVAILABLE");
    }
  }

  if (nominatimErrored) {
    throw new Error("UPSTREAM_UNAVAILABLE");
  }
  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");
  const cityParam = cleanPart(searchParams.get("city"));
  const districtParam = cleanPart(searchParams.get("district"));
  const neighborhoodParam = cleanPart(searchParams.get("neighborhood"));
  const q = cleanPart(searchParams.get("q"), 120);

  try {
    // 1. Reverse geocoding (GPS lat/lng -> Mahalle, İlçe, Şehir)
    if (latParam !== null && lngParam !== null) {
      const lat = Number(latParam);
      const lng = Number(lngParam);
      if (
        !Number.isFinite(lat) ||
        !Number.isFinite(lng) ||
        lat < -90 ||
        lat > 90 ||
        lng < -180 ||
        lng > 180
      ) {
        return NextResponse.json(
          { error: "Geçersiz koordinat." },
          { status: 400 }
        );
      }

      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=tr`;
      const res = await fetch(url, {
        headers: NOMINATIM_HEADERS,
        signal: AbortSignal.timeout(7000),
      });

      if (!res.ok) {
        return NextResponse.json({
          lat,
          lng,
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          city: "",
          district: "",
          neighborhood: "",
          precision: "point",
        });
      }

      const data = (await res.json()) as {
        address?: NominatimAddress;
        display_name?: string;
      };
      const formatted = formatTurkishLocation(data.address, data.display_name);
      const label = formatted.label || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      return NextResponse.json(
        {
          lat,
          lng,
          label,
          city: formatted.city,
          district: formatted.district,
          neighborhood: formatted.neighborhood,
          precision: "point",
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    // 2. Structured Turkish address lookup (Şehir + İlçe + isteğe bağlı Mahalle)
    if (cityParam || districtParam || neighborhoodParam) {
      if (!cityParam || !districtParam) {
        return NextResponse.json(
          { error: "Haritada konum bulmak için en az Şehir ve İlçe girin." },
          { status: 400 }
        );
      }

      const cacheKey = `tr:${normTR(cityParam)}|${normTR(districtParam)}|${normTR(neighborhoodParam)}`;
      const cached = geocodeCache.get(cacheKey);
      if (cached) {
        return NextResponse.json(cached, {
          headers: { "Cache-Control": "no-store" },
        });
      }

      const desiredLabel = buildLocationLabel({
        neighborhood: neighborhoodParam,
        district: districtParam,
        city: cityParam,
      });

      const candidates: Array<{
        query: string;
        precision: GeocodePayload["precision"];
      }> = [];

      if (neighborhoodParam) {
        const hasMahSuffix = /\b(mah\.?|mahallesi|köyü|koyu)\b/i.test(
          neighborhoodParam
        );
        if (!hasMahSuffix) {
          candidates.push({
            query: `${neighborhoodParam} Mahallesi, ${districtParam}, ${cityParam}, Türkiye`,
            precision: "neighborhood",
          });
        }
        candidates.push({
          query: `${neighborhoodParam}, ${districtParam}, ${cityParam}, Türkiye`,
          precision: "neighborhood",
        });
      }

      candidates.push({
        query: `${districtParam}, ${cityParam}, Türkiye`,
        precision: "district",
      });

      for (const candidate of candidates) {
        const match = await searchNominatim(candidate.query, "tr");
        if (match) {
          const payload: GeocodePayload = {
            lat: match.lat,
            lng: match.lng,
            label: desiredLabel || formatTurkishLocation(match.address, match.display_name).label,
            city: cityParam,
            district: districtParam,
            neighborhood: neighborhoodParam,
            precision: candidate.precision,
          };
          setCached(cacheKey, payload);
          return NextResponse.json(payload, {
            headers: { "Cache-Control": "no-store" },
          });
        }
      }

      return NextResponse.json(
        {
          error:
            "Girilen şehir/ilçe/mahalle haritada bulunamadı. Yazımı kontrol edin.",
        },
        { status: 404 }
      );
    }

    // 3. Free-text location lookup (e.g. "Görükle, Nilüfer, Bursa" or "Kadıköy, İstanbul")
    if (q) {
      const cacheKey = `q:${normTR(q)}`;
      const cached = geocodeCache.get(cacheKey);
      if (cached) {
        return NextResponse.json(cached, {
          headers: { "Cache-Control": "no-store" },
        });
      }

      const commaParts = q
        .split(/[,/-]+/)
        .map((s) => s.trim())
        .filter(Boolean);

      const attempts: Array<{
        query: string;
        country?: string;
        precision: GeocodePayload["precision"];
      }> = [];

      if (commaParts.length >= 3) {
        const hasMahSuffix = /\b(mah\.?|mahallesi|köyü|koyu)\b/i.test(
          commaParts[0]
        );
        if (!hasMahSuffix) {
          attempts.push({
            query: `${commaParts[0]} Mahallesi, ${commaParts.slice(1).join(", ")}, Türkiye`,
            country: "tr",
            precision: "neighborhood",
          });
        }
      }

      attempts.push({ query: q, country: "tr", precision: commaParts.length >= 3 ? "neighborhood" : "district" });
      attempts.push({ query: q, country: undefined, precision: "district" });

      // Fallback to District + City if 3-part neighborhood query didn't match OSM
      if (commaParts.length >= 3) {
        attempts.push({
          query: `${commaParts[1]}, ${commaParts[2]}, Türkiye`,
          country: "tr",
          precision: "district",
        });
        attempts.push({
          query: `${commaParts[0]}, ${commaParts[1]}, Türkiye`,
          country: "tr",
          precision: "district",
        });
      }

      for (const attempt of attempts) {
        const match = await searchNominatim(attempt.query, attempt.country);
        if (match) {
          const formatted = formatTurkishLocation(
            match.address,
            match.display_name
          );
          const payload: GeocodePayload = {
            lat: match.lat,
            lng: match.lng,
            label: commaParts.length >= 3 ? q.slice(0, 80) : formatted.label || q.slice(0, 80),
            city: formatted.city,
            district: formatted.district,
            neighborhood: formatted.neighborhood,
            precision: attempt.precision,
          };
          setCached(cacheKey, payload);
          return NextResponse.json(payload, {
            headers: { "Cache-Control": "no-store" },
          });
        }
      }

      return NextResponse.json(
        { error: "Girilen konum haritada bulunamadı." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { error: "lat/lng, city/district veya q parametresi gerekli." },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: "Konum çözümlenirken zaman aşımı veya ağ hatası oluştu." },
      { status: 502 }
    );
  }
}
