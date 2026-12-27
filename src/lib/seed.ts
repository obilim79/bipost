import type { ChatMessage, DirectMessage, StoredPost } from "./types";

export const HASHTAG_REGEX = /#([a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+)/g;

export function extractHashtags(text: string): string[] {
  const matches = text.match(HASHTAG_REGEX);
  if (!matches) return [];
  return Array.from(new Set(matches.map((tag) => tag.toLocaleLowerCase("tr-TR"))));
}

export function normalizeHandle(raw: string | undefined, fallback = "@misafir"): string {
  const cleaned = (raw ?? "")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ_@.-]/g, "")
    .slice(0, 32);
  if (!cleaned || cleaned === "@") return fallback;
  return cleaned.startsWith("@") ? cleaned : `@${cleaned}`;
}

export function sanitizeExternalUrl(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return "";
  } catch {
    return "";
  }
}

export function sanitizeImageSrc(raw: string | undefined): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("/images/")) return trimmed;
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    // Cap image data URL at ~2.5MB
    return trimmed.length <= 2_600_000 ? trimmed : "";
  }
  return sanitizeExternalUrl(trimmed);
}

export function formatClockTR(ts = Date.now()): string {
  const date = new Date(ts);
  return date.toLocaleTimeString("tr-TR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Istanbul",
  });
}

export function createSeedPosts(): StoredPost[] {
  const now = Date.now();
  return [
    {
      id: "post-1",
      author: "@bursatekno",
      contact: "iletisim@bursatekno.example",
      category: "İlan / Satılık",
      price: "31.500 TL",
      location: "Nilüfer, Bursa",
      lat: 40.2141,
      lng: 28.9522,
      text: "Nilüfer içi ikinci el temiz MacBook Air M2 satılıktır. Kutu fatura tam, pil %98. Detaylar için linke bakabilirsiniz. #satilik #teknoloji #bursa",
      image: "/images/macbook-listing.jpg",
      file: null,
      link: "https://example.com/macbook-ilan",
      color: "indigo",
      votes: 24,
      timestamp: now - 1000 * 60 * 18,
      comments: [
        {
          id: "c-101",
          author: "@mertk",
          text: "Fiyat nedir hocam? Takas düşünür müsünüz?",
          timestamp: now - 1000 * 60 * 12,
        },
        {
          id: "c-102",
          author: "@bursatekno",
          text: "İletişim kısmından yazabilirsiniz, pazarlık payı var.",
          timestamp: now - 1000 * 60 * 8,
        },
      ],
    },
    {
      id: "post-2",
      author: "@kahveci_ekip",
      contact: "0555 000 11 22",
      category: "Reklam / Hizmet",
      price: "%20 İndirim",
      location: "Osmangazi, Bursa",
      lat: 40.1885,
      lng: 29.061,
      text: "Yeni açılan 3. nesil kahve dükkanımızda tüm kahveler %20 indirimli! Kod: BIPOSTIT20 #indirim #reklam #kahve #bursa",
      image: "",
      file: null,
      link: "https://example.com/kahve",
      color: "amber",
      votes: 41,
      timestamp: now - 1000 * 60 * 65,
      comments: [
        {
          id: "c-201",
          author: "@selin",
          text: "Az önce uğradım, espresso gerçekten çok başarılı.",
          timestamp: now - 1000 * 60 * 42,
        },
      ],
    },
    {
      id: "post-3",
      author: "@dev_yazilim",
      contact: "kariyer@devyazilim.example",
      category: "İş / Kariyer",
      price: "45.000 TL+",
      location: "Uzaktan",
      lat: null,
      lng: null,
      text: "Uzaktan çalışacak Jr. Frontend geliştirici arıyoruz (React/Tailwind). Portfolyo göndermek için iletişime geçin. #is #yazilim #uzaktan",
      image: "",
      file: null,
      link: "https://example.com/kariyer",
      color: "emerald",
      votes: 58,
      timestamp: now - 1000 * 60 * 180,
      comments: [],
    },
    {
      id: "post-4",
      author: "@tasarim_atolye",
      contact: "DM veya merhaba@atolye.example",
      category: "Reklam / Hizmet",
      price: "1.500 TL",
      location: "Türkiye Geneli",
      lat: null,
      lng: null,
      text: "Sosyal medya post ve banner tasarımlarınız 24 saatte teslim! Uygun fiyatlı paketler için mesaj atabilirsiniz. #reklam #tasarim #freelance",
      image: "/images/design-studio.jpg",
      file: null,
      link: "",
      color: "rose",
      votes: 12,
      timestamp: now - 1000 * 60 * 320,
      comments: [],
    },
  ];
}

export function createSeedChat(): ChatMessage[] {
  const now = Date.now();
  return [
    {
      id: "chat-1",
      author: "@mertk",
      text: "Selamlar, #satilik başlığında araç ilanı var mı?",
      time: formatClockTR(now - 1000 * 60 * 14),
      timestamp: now - 1000 * 60 * 14,
      color: "text-indigo-600",
    },
    {
      id: "chat-2",
      author: "@selin",
      text: "Az önce kahve indirimi reklamını gördüm, hemen deneyeceğim ☕",
      time: formatClockTR(now - 1000 * 60 * 9),
      timestamp: now - 1000 * 60 * 9,
      color: "text-rose-600",
    },
    {
      id: "chat-3",
      author: "@admin",
      text: "Hoş geldiniz! İlanlarınızı 140 karakter ve #hashtag ile panoya asabilirsiniz.",
      time: formatClockTR(now - 1000 * 60 * 4),
      timestamp: now - 1000 * 60 * 4,
      color: "text-emerald-600",
    },
  ];
}

export function createSeedDms(): DirectMessage[] {
  return [];
}
