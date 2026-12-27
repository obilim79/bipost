import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  town?: string;
  city_district?: string;
  district?: string;
  county?: string;
  city?: string;
  province?: string;
  state?: string;
  country?: string;
}

function formatTurkishLocation(address?: NominatimAddress, fallback?: string): string {
  if (!address) return (fallback || "").slice(0, 80);
  const district =
    address.town ||
    address.city_district ||
    address.district ||
    address.county ||
    address.suburb ||
    address.neighbourhood ||
    "";
  const city = address.province || address.city || address.state || "";
  if (district && city && district.toLowerCase() !== city.toLowerCase()) {
    return `${district}, ${city}`.slice(0, 80);
  }
  if (city) return city.slice(0, 80);
  if (district) return district.slice(0, 80);
  return (fallback || "").split(",").slice(0, 2).join(",").trim().slice(0, 80);
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const latParam = searchParams.get("lat");
  const lngParam = searchParams.get("lng");
  const q = searchParams.get("q")?.trim();

  try {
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
        headers: {
          "User-Agent": "bipostit/1.0 (https://bipost-xi.vercel.app)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(7000),
      });

      if (!res.ok) {
        return NextResponse.json({
          lat,
          lng,
          label: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
        });
      }

      const data = (await res.json()) as {
        address?: NominatimAddress;
        display_name?: string;
      };
      const label =
        formatTurkishLocation(data.address, data.display_name) ||
        `${lat.toFixed(4)}, ${lng.toFixed(4)}`;

      return NextResponse.json(
        { lat, lng, label },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (q) {
      const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=1&addressdetails=1&accept-language=tr`;
      const res = await fetch(url, {
        headers: {
          "User-Agent": "bipostit/1.0 (https://bipost-xi.vercel.app)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(7000),
      });

      if (!res.ok) {
        return NextResponse.json(
          { error: "Konum servisi şu an yanıt vermiyor." },
          { status: 502 }
        );
      }

      const results = (await res.json()) as Array<{
        lat: string;
        lon: string;
        display_name?: string;
        address?: NominatimAddress;
      }>;

      if (!results || results.length === 0) {
        return NextResponse.json(
          { error: "Girilen konum haritada bulunamadı." },
          { status: 404 }
        );
      }

      const top = results[0];
      const lat = Number(top.lat);
      const lng = Number(top.lon);
      const label = formatTurkishLocation(top.address, top.display_name) || q;

      return NextResponse.json(
        { lat, lng, label },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { error: "lat/lng veya q parametresi gerekli." },
      { status: 400 }
    );
  } catch {
    return NextResponse.json(
      { error: "Konum çözümlenirken zaman aşımı veya ağ hatası oluştu." },
      { status: 502 }
    );
  }
}
