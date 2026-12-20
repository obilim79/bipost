"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsClockwise,
  ChartBar,
  ChatsCircle,
  CheckCircle,
  EnvelopeSimple,
  Hash,
  MagnifyingGlass,
  Megaphone,
  NoteBlank,
  Plus,
  PushPin,
  Tag,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import {
  CATEGORIES,
  type BandColorId,
  type ChatMessage,
  type DirectMessage,
  type HashtagCount,
  type Post,
  type PostFile,
} from "@/lib/types";
import { D3HashtagChart } from "./D3HashtagChart";
import { PostComposer } from "./PostComposer";
import { PostCard } from "./PostCard";
import { ChatPanel } from "./ChatPanel";
import { ContactModal } from "./ContactModal";
import { DmDrawer } from "./DmDrawer";
import { ProfileModal } from "./ProfileModal";

interface BipostAppProps {
  initialPosts: Post[];
  initialHashtags: HashtagCount[];
  initialChat: ChatMessage[];
  initialOnlineCount: number;
}

const PROFILE_STORAGE_KEY = "bipost_profile_v1";

function getOrCreateClientProfile(): {
  clientId: string;
  handle: string;
  contact: string;
} {
  if (typeof window === "undefined") {
    return { clientId: "", handle: "@misafir", contact: "" };
  }
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.clientId) {
        return {
          clientId: String(parsed.clientId),
          handle: String(parsed.handle || "@misafir"),
          contact: String(parsed.contact || ""),
        };
      }
    }
  } catch {
    // ignore storage errors
  }

  const clientId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `c-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const profile = { clientId, handle: "@misafir", contact: "" };
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
  return profile;
}

export function BipostApp({
  initialPosts,
  initialHashtags,
  initialChat,
  initialOnlineCount,
}: BipostAppProps) {
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [hashtags, setHashtags] = useState<HashtagCount[]>(initialHashtags);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(initialChat);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(initialOnlineCount);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"newest" | "popular">("newest");
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(
    null
  );

  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [dmDrawerOpen, setDmDrawerOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [contactPost, setContactPost] = useState<Post | null>(null);
  const [lightbox, setLightbox] = useState<{
    src: string;
    caption: string;
  } | null>(null);

  const [profile, setProfile] = useState({
    clientId: "",
    handle: "@misafir",
    contact: "",
  });

  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  // Load client profile & URL query params (?tag=, ?post=) after mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      const loaded = getOrCreateClientProfile();
      setProfile(loaded);

      const params = new URLSearchParams(window.location.search);
      const urlTag = params.get("tag");
      const urlPost = params.get("post");
      if (urlTag) {
        setActiveHashtag(
          urlTag.startsWith("#")
            ? urlTag.toLowerCase()
            : `#${urlTag.toLowerCase()}`
        );
      }
      if (urlPost) {
        setHighlightedPostId(urlPost);
        setTimeout(() => {
          document
            .getElementById(`post-card-${urlPost}`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 250);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const authHeaders = useCallback(
    (clientIdOverride?: string): HeadersInit => {
      const id = clientIdOverride ?? profile.clientId;
      return id ? { "x-bipost-client": id } : {};
    },
    [profile.clientId]
  );

  const syncBoard = useCallback(
    async (silent = true, clientIdOverride?: string) => {
      const cid = clientIdOverride ?? profile.clientId;
      if (!cid) return;
      if (!silent) setRefreshing(true);
      try {
        const [postsRes, chatRes, dmRes] = await Promise.all([
          fetch("/api/posts", { headers: authHeaders(cid), cache: "no-store" }),
          fetch("/api/chat", { headers: authHeaders(cid), cache: "no-store" }),
          fetch(
            `/api/dm?handle=${encodeURIComponent(profile.handle || "@misafir")}`,
            { headers: authHeaders(cid), cache: "no-store" }
          ),
        ]);

        if (postsRes.ok) {
          const data = await postsRes.json();
          setPosts(data.posts ?? []);
          setHashtags(data.hashtags ?? []);
          if (typeof data.onlineCount === "number") {
            setOnlineCount(data.onlineCount);
          }
        }
        if (chatRes.ok) {
          const data = await chatRes.json();
          setChatMessages(data.messages ?? []);
          if (typeof data.onlineCount === "number") {
            setOnlineCount(data.onlineCount);
          }
        }
        if (dmRes.ok) {
          const data = await dmRes.json();
          setDirectMessages(data.messages ?? []);
        }
      } catch {
        if (!silent) showToast("Bağlantı yenilenirken hata oluştu.");
      } finally {
        if (!silent) setRefreshing(false);
      }
    },
    [authHeaders, profile.clientId, profile.handle, showToast]
  );

  // Initial sync with clientId (to load personal votes, canDelete flags, and DMs) + live polling
  useEffect(() => {
    if (!profile.clientId) return;
    const initialTimer = setTimeout(() => {
      void syncBoard(true, profile.clientId);
    }, 0);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncBoard(true, profile.clientId);
      }
    }, 4500);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [profile.clientId, syncBoard]);

  // Escape key closes modals/drawers
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setContactPost(null);
        setChatDrawerOpen(false);
        setDmDrawerOpen(false);
        setProfileModalOpen(false);
        setLightbox(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.toLocaleLowerCase("tr-TR").trim();
    const list = posts.filter((p) => {
      const matchTag =
        !activeHashtag ||
        p.text.toLocaleLowerCase("tr-TR").includes(activeHashtag);
      const matchCat = !activeCategory || p.category === activeCategory;
      const matchQuery =
        !q ||
        p.text.toLocaleLowerCase("tr-TR").includes(q) ||
        p.author.toLocaleLowerCase("tr-TR").includes(q) ||
        p.location.toLocaleLowerCase("tr-TR").includes(q) ||
        p.price.toLocaleLowerCase("tr-TR").includes(q) ||
        p.category.toLocaleLowerCase("tr-TR").includes(q);
      return matchTag && matchCat && matchQuery;
    });

    if (sortBy === "popular") {
      return [...list].sort(
        (a, b) => b.votes - a.votes || b.timestamp - a.timestamp
      );
    }
    return [...list].sort((a, b) => b.timestamp - a.timestamp);
  }, [posts, searchQuery, activeHashtag, activeCategory, sortBy]);

  function resetFilters() {
    setActiveHashtag(null);
    setActiveCategory(null);
    setSearchQuery("");
    setHighlightedPostId(null);
  }

  function handleFilterHashtag(tag: string) {
    setActiveHashtag((prev) => (prev === tag ? null : tag));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollToComposer() {
    document
      .getElementById("composerCard")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
    setTimeout(() => composerTextareaRef.current?.focus(), 200);
  }

  function handleSaveProfile(handle: string, contact: string) {
    const updated = { ...profile, handle, contact };
    setProfile(updated);
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    showToast(`Profil güncellendi: ${handle}`);
  }

  async function handlePublishPost(payload: {
    author: string;
    contact: string;
    category: string;
    price: string;
    location: string;
    text: string;
    image: string;
    file: PostFile | null;
    link: string;
    color: BandColorId;
  }): Promise<boolean> {
    try {
      const res = await fetch("/api/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "İlan yayınlanamadı.");
        return false;
      }

      // If user typed a custom handle/contact in the composer, remember it
      if (payload.author && payload.author !== "@misafir") {
        const normalized = payload.author.startsWith("@")
          ? payload.author
          : `@${payload.author}`;
        const updated = {
          ...profile,
          handle: normalized,
          contact: payload.contact || profile.contact,
        };
        setProfile(updated);
        try {
          window.localStorage.setItem(
            PROFILE_STORAGE_KEY,
            JSON.stringify(updated)
          );
        } catch {
          // ignore
        }
      }

      setPosts((prev) => [data.post, ...prev]);
      await syncBoard(true);
      showToast("İlanınız panoya asıldı!");
      return true;
    } catch {
      showToast("Sunucuya ulaşılamadı. Lütfen tekrar deneyin.");
      return false;
    }
  }

  async function handleDeletePost(postId: string) {
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "İlan silinemedi.");
        return;
      }
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      await syncBoard(true);
      showToast("İlan panodan kaldırıldı.");
    } catch {
      showToast("İlan silinirken hata oluştu.");
    }
  }

  async function handleVote(postId: string, delta: -1 | 1) {
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/vote`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({ delta }),
      });
      if (!res.ok) return;
      const data = await res.json();
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? data.post : p))
      );
    } catch {
      showToast("Oy işlenemedi.");
    }
  }

  async function handleAddComment(
    postId: string,
    text: string
  ): Promise<boolean> {
    try {
      const res = await fetch(
        `/api/posts/${encodeURIComponent(postId)}/comments`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...authHeaders(),
          },
          body: JSON.stringify({
            author: profile.handle || "@misafir",
            text,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Yorum gönderilemedi.");
        return false;
      }
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? data.post : p))
      );
      showToast("Yorumunuz eklendi.");
      return true;
    } catch {
      showToast("Yorum eklenirken hata oluştu.");
      return false;
    }
  }

  async function handleSendChat(text: string): Promise<boolean> {
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          author:
            profile.handle && profile.handle !== "@misafir"
              ? profile.handle
              : "@sen",
          text,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Mesaj gönderilemedi.");
        return false;
      }
      setChatMessages((prev) =>
        prev.some((m) => m.id === data.message.id)
          ? prev
          : [...prev, data.message]
      );
      return true;
    } catch {
      showToast("Mesaj gönderilemedi.");
      return false;
    }
  }

  async function handleSendDm(payload: {
    to: string;
    text: string;
    postId?: string;
    postSnippet?: string;
    alsoPostToChat?: boolean;
  }): Promise<boolean> {
    try {
      const res = await fetch("/api/dm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          from:
            profile.handle && profile.handle !== "@misafir"
              ? profile.handle
              : "@sen",
          to: payload.to,
          text: payload.text,
          postId: payload.postId,
          postSnippet: payload.postSnippet,
          alsoPostToChat: payload.alsoPostToChat ?? false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Özel mesaj gönderilemedi.");
        return false;
      }
      setDirectMessages((prev) => [data.message, ...prev]);
      if (payload.alsoPostToChat) {
        await syncBoard(true);
      }
      showToast(`${payload.to} kullanıcısına mesajınız iletildi!`);
      return true;
    } catch {
      showToast("Özel mesaj gönderilirken hata oluştu.");
      return false;
    }
  }

  async function handleSharePost(post: Post) {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast("İlan bağlantısı kopyalandı!");
    } catch {
      showToast(shareUrl);
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Üst Navigasyon */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Logo */}
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-2.5 cursor-pointer text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 flex items-center justify-center text-white shadow-md">
              <PushPin weight="bold" className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                bi<span className="text-indigo-600">post</span>
              </h1>
              <p className="text-[10px] font-medium text-slate-500 tracking-wide mt-0.5">
                Bi post bırak, haberleşelim.
              </p>
            </div>
          </button>

          {/* Arama Çubuğu (Desktop) */}
          <div className="hidden md:flex flex-1 max-w-md relative">
            <MagnifyingGlass className="w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              id="searchInput"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="İlan, @kullanıcı, konum veya #hashtag ara..."
              className="w-full pl-10 pr-9 py-2 bg-slate-100 hover:bg-slate-200/70 focus:bg-white border border-transparent focus:border-indigo-500 rounded-full text-sm outline-none transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Aramayı temizle"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X weight="bold" className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Sağ Butonlar */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              id="profileBtn"
              onClick={() => setProfileModalOpen(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
              title="Pano Profilini Düzenle"
            >
              <UserCircle weight="bold" className="w-4 h-4 text-indigo-600" />
              <span className="max-w-[96px] truncate">{profile.handle}</span>
            </button>

            <button
              type="button"
              id="dmInboxBtn"
              onClick={() => setDmDrawerOpen(true)}
              className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
              title="Özel Mesajlarım"
            >
              <EnvelopeSimple weight="bold" className="w-5 h-5" />
              {directMessages.length > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center absolute -top-1 -right-1 ring-2 ring-white">
                  {directMessages.length}
                </span>
              )}
            </button>

            <button
              type="button"
              id="openChatDrawerBtn"
              onClick={() => setChatDrawerOpen(true)}
              className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
            >
              <ChatsCircle weight="bold" className="w-5 h-5" />
              <span className="hidden sm:inline">Canlı Sohbet</span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
            </button>

            <button
              type="button"
              id="newPostCtaBtn"
              onClick={scrollToComposer}
              className="px-3.5 sm:px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-md shadow-indigo-200 transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <Plus weight="bold" className="w-4 h-4" />
              <span>İlan Ver</span>
            </button>
          </div>
        </div>
      </header>

      {/* Ana İçerik Alanı (3 Sütun: Sol Gündem | Orta Akış | Sağ Canlı Chat) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sol Sütun: Ekşi Sözlük Tarzı Gündem / Hashtag Başlıkları */}
        <aside className="lg:col-span-3 space-y-4 lg:sticky lg:top-24">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <Hash weight="fill" className="w-4 h-4 text-indigo-600" />
                <span>Gündem Etiketler</span>
              </h2>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
              >
                Tümü
              </button>
            </div>
            <div id="hashtagList" className="space-y-1.5">
              {hashtags.length === 0 ? (
                <p className="text-xs text-slate-400">Henüz etiket yok.</p>
              ) : (
                hashtags.slice(0, 10).map((item) => (
                  <button
                    key={item.tag}
                    type="button"
                    onClick={() => handleFilterHashtag(item.tag)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      activeHashtag === item.tag
                        ? "bg-indigo-600 text-white"
                        : "hover:bg-slate-100 text-slate-700"
                    }`}
                  >
                    <span className="truncate">{item.tag}</span>
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full ${
                        activeHashtag === item.tag
                          ? "bg-white/20 text-white"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {item.count}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Hızlı Kategori Filtresi */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <div className="flex items-center justify-between mb-2.5">
              <h2 className="font-bold text-slate-900 flex items-center gap-2 text-sm">
                <Tag weight="fill" className="w-4 h-4 text-indigo-600" />
                <span>Kategoriler</span>
              </h2>
              {activeCategory && (
                <button
                  type="button"
                  onClick={() => setActiveCategory(null)}
                  className="text-xs font-medium text-indigo-600 hover:underline cursor-pointer"
                >
                  Temizle
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const selected = activeCategory === cat.value;
                return (
                  <button
                    key={cat.value}
                    type="button"
                    onClick={() =>
                      setActiveCategory(selected ? null : cat.value)
                    }
                    className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 hover:bg-slate-200/80 text-slate-700"
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bilgi Kartı */}
          <div className="bg-gradient-to-br from-slate-900 to-slate-800 text-white rounded-2xl p-4 shadow-sm">
            <h3 className="font-bold text-sm flex items-center gap-2 mb-1.5">
              <Megaphone weight="fill" className="w-4 h-4 text-amber-400" />
              <span>Pano Kuralları</span>
            </h3>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside">
              <li>
                Her ileti maksimum <strong>140 karakter</strong> olabilir.
              </li>
              <li>
                Konuları <strong>#etiket</strong> ile gruplayın.
              </li>
              <li>Fotoğraf, dosya ve bağlantı ekleyerek ilanınızı öne çıkarın.</li>
              <li>İletişim için sağdaki sohbeti veya kart içi DM&apos;i kullanın.</li>
            </ul>
          </div>

          {/* D3.js Hashtag Yoğunluk Grafiği */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2 mb-2">
              <ChartBar weight="fill" className="w-4 h-4 text-indigo-600" />
              <span>Etiket Yoğunluğu</span>
            </h3>
            <D3HashtagChart
              data={hashtags}
              activeTag={activeHashtag}
              onSelectTag={handleFilterHashtag}
            />
          </div>
        </aside>

        {/* Orta Sütun: 140 Karakter İlan Oluşturucu ve Renkli Bantlı Akış */}
        <section className="lg:col-span-6 space-y-5">
          {/* Mobil Arama */}
          <div className="md:hidden relative">
            <MagnifyingGlass className="w-[18px] h-[18px] absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              id="mobileSearchInput"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="İlan, @kullanıcı veya #hashtag ara..."
              className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 focus:border-indigo-500 rounded-xl text-sm outline-none shadow-sm"
            />
          </div>

          {/* İlan / Reklam Oluşturma Kartı */}
          <PostComposer
            key={`${profile.handle}-${profile.contact}`}
            defaultAuthor={
              profile.handle === "@misafir" ? "" : profile.handle
            }
            defaultContact={profile.contact}
            onPublish={handlePublishPost}
            onToast={showToast}
            textareaRef={composerTextareaRef}
          />

          {/* Aktif Filtre & Sıralama Çubuğu */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex flex-wrap items-center gap-2">
              {activeHashtag && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-xs font-bold">
                  <span>{activeHashtag}</span>
                  <button
                    type="button"
                    onClick={() => setActiveHashtag(null)}
                    aria-label="Etiket filtresini kaldır"
                    className="hover:text-indigo-950 cursor-pointer"
                  >
                    <X weight="bold" className="w-3 h-3" />
                  </button>
                </span>
              )}
              {activeCategory && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white text-xs font-bold">
                  <span>{activeCategory}</span>
                  <button
                    type="button"
                    onClick={() => setActiveCategory(null)}
                    aria-label="Kategori filtresini kaldır"
                    className="hover:text-slate-300 cursor-pointer"
                  >
                    <X weight="bold" className="w-3 h-3" />
                  </button>
                </span>
              )}
              <span
                id="postCountText"
                className="text-xs font-semibold text-slate-500"
              >
                {filteredPosts.length} ilan listeleniyor
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => syncBoard(false)}
                aria-label="Akışı yenile"
                title="Akışı yenile"
                className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-indigo-600 hover:border-indigo-300 transition-colors cursor-pointer"
              >
                <ArrowsClockwise
                  weight="bold"
                  className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
              </button>
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200 text-xs font-semibold">
                <button
                  type="button"
                  id="sortNewest"
                  onClick={() => setSortBy("newest")}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    sortBy === "newest"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Yeni
                </button>
                <button
                  type="button"
                  id="sortPopular"
                  onClick={() => setSortBy("popular")}
                  className={`px-3 py-1 rounded-lg transition-colors cursor-pointer ${
                    sortBy === "popular"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  Popüler
                </button>
              </div>
            </div>
          </div>

          {/* İlan / Reklam Akışı */}
          <div id="feedContainer" className="space-y-4">
            {filteredPosts.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                <NoteBlank className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                <p className="text-slate-600 font-semibold">
                  Bu filtreye uygun ilan bulunamadı.
                </p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-3 px-4 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100 transition-colors cursor-pointer"
                >
                  Filtreleri Temizle
                </button>
              </div>
            ) : (
              filteredPosts.map((post, idx) => (
                <PostCard
                  key={post.id}
                  post={post}
                  fallbackIndex={idx}
                  highlighted={highlightedPostId === post.id}
                  onVote={handleVote}
                  onAddComment={handleAddComment}
                  onDelete={handleDeletePost}
                  onFilterHashtag={handleFilterHashtag}
                  onOpenContact={(p) => setContactPost(p)}
                  onOpenImage={(src, caption) => setLightbox({ src, caption })}
                  onShare={handleSharePost}
                />
              ))
            )}
          </div>
        </section>

        {/* Sağ Sütun: Canlı Kullanıcı Sohbeti (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col rounded-2xl border border-slate-200 shadow-sm h-[calc(100vh-7.5rem)] sticky top-24 overflow-hidden">
          <ChatPanel
            messages={chatMessages}
            onlineCount={onlineCount}
            variant="desktop"
            onSend={handleSendChat}
          />
        </aside>
      </main>

      {/* Mobil / Drawer Canlı Sohbet Modalı */}
      {chatDrawerOpen && (
        <div id="chatDrawer" className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
            onClick={() => setChatDrawerOpen(false)}
          />
          <div className="relative w-full max-w-sm h-full shadow-2xl">
            <ChatPanel
              messages={chatMessages}
              onlineCount={onlineCount}
              variant="mobile"
              onSend={handleSendChat}
              onClose={() => setChatDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Özel Mesaj Kutusu Drawer */}
      <DmDrawer
        open={dmDrawerOpen}
        messages={directMessages}
        myHandle={profile.handle}
        onClose={() => setDmDrawerOpen(false)}
        onReply={(to, text) =>
          handleSendDm({ to, text, alsoPostToChat: false })
        }
      />

      {/* Profil Modalı */}
      <ProfileModal
        key={`profile-${profileModalOpen}`}
        open={profileModalOpen}
        initialHandle={profile.handle}
        initialContact={profile.contact}
        onClose={() => setProfileModalOpen(false)}
        onSave={handleSaveProfile}
      />

      {/* İletişim & DM Modalı */}
      <ContactModal
        post={contactPost}
        onClose={() => setContactPost(null)}
        onSendDm={handleSendDm}
        onCopySuccess={() => {
          showToast("İletişim bilgisi kopyalandı!");
          setContactPost(null);
        }}
      />

      {/* Görsel Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightbox(null)}
              aria-label="Görseli kapat"
              className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/75 hover:bg-slate-900 text-white cursor-pointer"
            >
              <X weight="bold" className="w-4 h-4" />
            </button>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightbox.src}
              alt={lightbox.caption}
              className="w-full max-h-[75vh] object-contain bg-slate-950"
            />
            <p className="p-3.5 text-xs text-slate-700 font-medium">
              {lightbox.caption}
            </p>
          </div>
        </div>
      )}

      {/* Bildirim Toast */}
      <div
        id="toast"
        role="status"
        aria-live="polite"
        className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-4 py-2.5 rounded-xl text-sm font-medium shadow-lg transition-all duration-300 flex items-center gap-2 ${
          toast
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-2 pointer-events-none"
        }`}
      >
        <CheckCircle weight="fill" className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{toast ?? ""}</span>
      </div>
    </div>
  );
}
