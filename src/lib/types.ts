export type BandColorId = "indigo" | "rose" | "emerald" | "amber" | "sky" | "violet";

export interface BandColorConfig {
  id: BandColorId;
  label: string;
  bg: string;
  cardBg: string;
  soft: string;
  border: string;
  text: string;
  hex: string;
}

export const BAND_COLORS: BandColorConfig[] = [
  {
    id: "indigo",
    label: "İndigo",
    bg: "bg-indigo-500",
    cardBg: "bg-indigo-100",
    soft: "bg-indigo-200/70",
    border: "border-indigo-300",
    text: "text-indigo-800",
    hex: "#6366f1",
  },
  {
    id: "rose",
    label: "Gül",
    bg: "bg-rose-500",
    cardBg: "bg-rose-100",
    soft: "bg-rose-200/70",
    border: "border-rose-300",
    text: "text-rose-800",
    hex: "#f43f5e",
  },
  {
    id: "emerald",
    label: "Zümrüt",
    bg: "bg-emerald-500",
    cardBg: "bg-emerald-100",
    soft: "bg-emerald-200/70",
    border: "border-emerald-300",
    text: "text-emerald-800",
    hex: "#10b981",
  },
  {
    id: "amber",
    label: "Kehribar",
    bg: "bg-amber-500",
    cardBg: "bg-amber-100",
    soft: "bg-amber-200/70",
    border: "border-amber-300",
    text: "text-amber-800",
    hex: "#f59e0b",
  },
  {
    id: "sky",
    label: "Gökyüzü",
    bg: "bg-sky-500",
    cardBg: "bg-sky-100",
    soft: "bg-sky-200/70",
    border: "border-sky-300",
    text: "text-sky-800",
    hex: "#0ea5e9",
  },
  {
    id: "violet",
    label: "Menekşe",
    bg: "bg-violet-500",
    cardBg: "bg-violet-100",
    soft: "bg-violet-200/70",
    border: "border-violet-300",
    text: "text-violet-800",
    hex: "#8b5cf6",
  },
];

export const CATEGORIES = [
  { value: "İlan / Satılık", label: "🏷️ İlan / Satılık" },
  { value: "İş / Kariyer", label: "💼 İş / Kariyer" },
  { value: "Emlak / Vasıta", label: "🏠 Emlak / Vasıta" },
  { value: "Reklam / Hizmet", label: "📢 Reklam / Hizmet" },
  { value: "Sohbet / Gündem", label: "💬 Sohbet / Gündem" },
] as const;

export type PostCategory = (typeof CATEGORIES)[number]["value"];

export interface PostFile {
  name: string;
  size: string;
  mimeType?: string;
  data: string;
}

export interface PostComment {
  id: string;
  author: string;
  text: string;
  timestamp: number;
  ownerId?: string;
  canDelete?: boolean;
}

export interface Post {
  id: string;
  author: string;
  contact: string;
  category: string;
  price: string;
  location: string;
  lat?: number | null;
  lng?: number | null;
  text: string;
  image: string;
  file: PostFile | null;
  link: string;
  color: BandColorId;
  votes: number;
  userVote: -1 | 0 | 1;
  canEdit?: boolean;
  canDelete?: boolean;
  isMine?: boolean;
  timestamp: number;
  editedAt?: number;
  comments: PostComment[];
}

export interface StoredPost extends Omit<Post, "userVote" | "canEdit" | "canDelete" | "isMine"> {
  ownerUserId?: string | null;
  ownerClientId?: string;
}

export interface ChatMessage {
  id: string;
  author: string;
  text: string;
  time: string;
  timestamp: number;
  color: string;
  ownerId?: string;
  canDelete?: boolean;
}

export interface DirectMessage {
  id: string;
  from: string;
  to: string;
  postId?: string;
  postSnippet?: string;
  text: string;
  time: string;
  timestamp: number;
  senderClientId: string;
  canDelete?: boolean;
}

export interface HashtagCount {
  tag: string;
  count: number;
}

export interface UserProfile {
  clientId: string;
  handle: string;
  contact: string;
}

export interface AuthSession {
  uid: string;
  username: string;
  handle: string;
  contact: string;
  isAdmin: boolean;
}

export interface StoredUser {
  uid: string;
  username: string;
  handle: string;
  contact: string;
  passwordHash: string;
  isAdmin: boolean;
  createdAt: number;
}

