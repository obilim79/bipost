"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowsClockwise,
  ChartBar,
  ChatsCircle,
  CheckCircle,
  Crown,
  EnvelopeSimple,
  Hash,
  ListBullets,
  MagnifyingGlass,
  MapTrifold,
  Megaphone,
  NoteBlank,
  Plus,
  PushPin,
  SignIn,
  Tag,
  UserCircle,
  X,
} from "@phosphor-icons/react";
import {
  CATEGORIES,
  type AuthSession,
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
import { AuthModal } from "./AuthModal";
import { EditPostModal } from "./EditPostModal";
import { MapView } from "./MapView";

interface BipostAppProps {
  initialPosts: Post[];
  initialHashtags: HashtagCount[];
  initialChat: ChatMessage[];
  initialOnlineCount: number;
  initialUser: AuthSession | null;
  initialStorageMode: string;
}

const CLIENT_ID_STORAGE_KEY = "bipost_client_id_v1";
const THEME_STORAGE_KEY = "bipost_theme_v1";

function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing) return existing;
    const legacyRaw = window.localStorage.getItem("bipost_profile_v1");
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw);
      if (legacy?.clientId) {
        window.localStorage.setItem(
          CLIENT_ID_STORAGE_KEY,
          String(legacy.clientId)
        );
        return String(legacy.clientId);
      }
    }
  } catch {
    // ignore
  }

  const clientId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `c-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  try {
    window.localStorage.setItem(CLIENT_ID_STORAGE_KEY, clientId);
  } catch {
    // ignore
  }
  return clientId;
}

export function BipostApp({
  initialPosts,
  initialHashtags,
  initialChat,
  initialOnlineCount,
  initialUser,
  initialStorageMode,
}: BipostAppProps) {
  const [user, setUser] = useState<AuthSession | null>(initialUser);
  const [storageMode, setStorageMode] = useState<string>(initialStorageMode);
  const [clientId, setClientId] = useState("");
  const [darkMode, setDarkMode] = useState(false);
  const [posts, setPosts] = useState<Post[]>(initialPosts);
  const [hashtags, setHashtags] = useState<HashtagCount[]>(initialHashtags);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>(initialChat);
  const [directMessages, setDirectMessages] = useState<DirectMessage[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(initialOnlineCount);

  const [viewMode, setViewMode] = useState<"list" | "map">("list");
  const [mapFocusedPostId, setMapFocusedPostId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<"newest" | "popular">("newest");
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(
    null
  );

  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [dmDrawerOpen, setDmDrawerOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [contactPost, setContactPost] = useState<Post | null>(null);
  const [lightbox, setLightbox] = useState<{
    src: string;
    caption: string;
  } | null>(null);

  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const composerTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const mutationVersionRef = useRef(0);

  const activeHandle = user?.handle || "@misafir";
  const activeContact = user?.contact || "";
  const isAdmin = Boolean(user?.isAdmin);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => {
      const next = !prev;
      if (typeof document !== "undefined") {
        document.documentElement.classList.toggle("dark", next);
      }
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next ? "dark" : "light");
      } catch {
        // ignore
      }
      showToast(next ? "Gece görünümü açıldı." : "Gündüz görünümü açıldı.");
      return next;
    });
  }, [showToast]);

  // Load client ID, saved theme & URL query params (?tag=, ?post=, ?view=map) after mount
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setClientId(getOrCreateClientId());

      try {
        const savedDark =
          window.localStorage.getItem(THEME_STORAGE_KEY) === "dark" ||
          document.documentElement.classList.contains("dark");
        setDarkMode(savedDark);
        document.documentElement.classList.toggle("dark", savedDark);
      } catch {
        // ignore
      }

      const params = new URLSearchParams(window.location.search);
      const urlTag = params.get("tag");
      const urlPost = params.get("post");
      const urlView = params.get("view");
      if (urlView === "map") {
        setViewMode("map");
      }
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
      const id = clientIdOverride ?? clientId;
      return id ? { "x-bipost-client": id } : {};
    },
    [clientId]
  );

  const syncBoard = useCallback(
    async (silent = true, clientIdOverride?: string) => {
      const cid = clientIdOverride ?? clientId;
      if (!cid) return;
      const startVersion = mutationVersionRef.current;
      if (!silent) setRefreshing(true);
      try {
        const [postsRes, chatRes, dmRes] = await Promise.all([
          fetch("/api/posts", { headers: authHeaders(cid), cache: "no-store" }),
          fetch("/api/chat", { headers: authHeaders(cid), cache: "no-store" }),
          fetch(`/api/dm?handle=${encodeURIComponent(activeHandle)}`, {
            headers: authHeaders(cid),
            cache: "no-store",
          }),
        ]);

        if (mutationVersionRef.current !== startVersion) {
          return;
        }

        if (postsRes.ok) {
          const data = await postsRes.json();
          setPosts(data.posts ?? []);
          setHashtags(data.hashtags ?? []);
          if (typeof data.onlineCount === "number") {
            setOnlineCount(data.onlineCount);
          }
          if (typeof data.storageMode === "string") {
            setStorageMode(data.storageMode);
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
    [authHeaders, clientId, activeHandle, showToast]
  );

  // Initial sync & live polling
  useEffect(() => {
    if (!clientId) return;
    const initialTimer = setTimeout(() => {
      void syncBoard(true, clientId);
    }, 0);

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        void syncBoard(true, clientId);
      }
    }, 4500);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [clientId, syncBoard]);

  // Escape key closes modals/drawers (stacked EditPostModal closes first)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        if (editingPost) {
          setEditingPost(null);
          return;
        }
        setContactPost(null);
        setChatDrawerOpen(false);
        setDmDrawerOpen(false);
        setAuthModalOpen(false);
        setLightbox(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editingPost]);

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

  const mappedPostsCount = useMemo(
    () =>
      filteredPosts.filter(
        (p) =>
          typeof p.lat === "number" &&
          Number.isFinite(p.lat) &&
          typeof p.lng === "number" &&
          Number.isFinite(p.lng)
      ).length,
    [filteredPosts]
  );

  function resetFilters() {
    setActiveHashtag(null);
    setActiveCategory(null);
    setSearchQuery("");
    setHighlightedPostId(null);
    setMapFocusedPostId(null);
  }

  function handleFilterHashtag(tag: string) {
    setActiveHashtag((prev) => (prev === tag ? null : tag));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function scrollToComposer() {
    setViewMode("list");
    setTimeout(() => {
      document
        .getElementById("composerCard")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      setTimeout(() => composerTextareaRef.current?.focus(), 200);
    }, 60);
  }

  // Integrated Map -> List jump when user clicks a square pin on the map
  const handleSelectPostFromMap = useCallback((post: Post) => {
    setViewMode("list");
    setHighlightedPostId(post.id);
    setTimeout(() => {
      document
        .getElementById(`post-card-${post.id}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
  }, []);

  // Integrated List -> Map jump when user clicks a post's location badge
  const handleShowPostOnMap = useCallback((post: Post) => {
    setMapFocusedPostId(post.id);
    setViewMode("map");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  // Profile -> List jump (clears filters if they would hide the user's listing)
  const handleViewPostFromProfile = useCallback(
    (post: Post) => {
      const visibleInFiltered = filteredPosts.some((p) => p.id === post.id);
      if (!visibleInFiltered) {
        setActiveHashtag(null);
        setActiveCategory(null);
        setSearchQuery("");
      }
      setViewMode("list");
      setHighlightedPostId(post.id);
      setTimeout(() => {
        document
          .getElementById(`post-card-${post.id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 120);
    },
    [filteredPosts]
  );

  // Profile -> Map jump (clears filters if they would hide the user's listing)
  const handleShowPostOnMapFromProfile = useCallback(
    (post: Post) => {
      const visibleInFiltered = filteredPosts.some((p) => p.id === post.id);
      if (!visibleInFiltered) {
        setActiveHashtag(null);
        setActiveCategory(null);
        setSearchQuery("");
      }
      setMapFocusedPostId(post.id);
      setViewMode("map");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [filteredPosts]
  );

  /* ==================== AUTH HANDLERS ==================== */

  async function handleLogin(
    username: string,
    password: string
  ): Promise<string | null> {
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return data.error || "Giriş yapılamadı.";
      }
      mutationVersionRef.current += 1;
      setUser(data.user);
      await syncBoard(true);
      showToast(
        data.user.isAdmin
          ? `Admin girişi yapıldı (${data.user.handle})`
          : `Hoş geldin, ${data.user.handle}!`
      );
      return null;
    } catch {
      return "Sunucuya bağlanılamadı.";
    }
  }

  async function handleRegister(
    username: string,
    password: string,
    contact: string
  ): Promise<string | null> {
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password, contact }),
      });
      const data = await res.json();
      if (!res.ok) {
        return data.error || "Kayıt tamamlanamadı.";
      }
      mutationVersionRef.current += 1;
      setUser(data.user);
      await syncBoard(true);
      showToast(`Hesabın oluşturuldu: ${data.user.handle}`);
      return null;
    } catch {
      return "Sunucuya bağlanılamadı.";
    }
  }

  async function handleLogout() {
    try {
      mutationVersionRef.current += 1;
      await fetch("/api/auth/logout", { method: "POST" });
      setUser(null);
      await syncBoard(true);
      showToast("Çıkış yapıldı.");
    } catch {
      showToast("Çıkış yapılırken hata oluştu.");
    }
  }

  /* ==================== POST / COMMENT / CHAT / DM HANDLERS ==================== */

  async function handlePublishPost(payload: {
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
  }): Promise<boolean> {
    mutationVersionRef.current += 1;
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

      mutationVersionRef.current += 1;
      setPosts((prev) =>
        prev.some((p) => p.id === data.post.id) ? prev : [data.post, ...prev]
      );
      if (Array.isArray(data.hashtags)) {
        setHashtags(data.hashtags);
      }
      showToast("İlanınız panoya asıldı!");
      return true;
    } catch {
      showToast("Sunucuya ulaşılamadı. Lütfen tekrar deneyin.");
      return false;
    }
  }

  async function handleEditPost(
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
  ): Promise<boolean> {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "İlan güncellenemedi.");
        return false;
      }
      mutationVersionRef.current += 1;
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? data.post : p))
      );
      if (Array.isArray(data.hashtags)) {
        setHashtags(data.hashtags);
      }
      showToast("İlanınız güncellendi!");
      return true;
    } catch {
      showToast("İlan güncellenirken hata oluştu.");
      return false;
    }
  }

  async function handleDeletePost(postId: string) {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "İlan silinemedi.");
        return;
      }
      mutationVersionRef.current += 1;
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setDirectMessages((prev) => prev.filter((d) => d.postId !== postId));
      if (Array.isArray(data.hashtags)) {
        setHashtags(data.hashtags);
      }
      showToast("İlan kalıcı olarak silindi.");
    } catch {
      showToast("İlan silinirken hata oluştu.");
    }
  }

  async function handleVote(postId: string, delta: -1 | 1) {
    mutationVersionRef.current += 1;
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
      mutationVersionRef.current += 1;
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
    mutationVersionRef.current += 1;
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
            author: activeHandle,
            text,
          }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Yorum gönderilemedi.");
        return false;
      }
      mutationVersionRef.current += 1;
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

  async function handleDeleteComment(postId: string, commentId: string) {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch(
        `/api/posts/${encodeURIComponent(postId)}/comments/${encodeURIComponent(commentId)}`,
        {
          method: "DELETE",
          headers: authHeaders(),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Yorum silinemedi.");
        return;
      }
      mutationVersionRef.current += 1;
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? data.post : p))
      );
      showToast("Yorum kalıcı olarak silindi.");
    } catch {
      showToast("Yorum silinirken hata oluştu.");
    }
  }

  async function handleSendChat(text: string): Promise<boolean> {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          author: user?.handle || "@sen",
          text,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Mesaj gönderilemedi.");
        return false;
      }
      mutationVersionRef.current += 1;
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

  async function handleDeleteChatMessage(messageId: string) {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch(`/api/chat/${encodeURIComponent(messageId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "Mesaj silinemedi.");
        return;
      }
      mutationVersionRef.current += 1;
      setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
      showToast("Sohbet mesajı kalıcı olarak silindi.");
    } catch {
      showToast("Mesaj silinirken hata oluştu.");
    }
  }

  async function handleSendDm(payload: {
    to: string;
    text: string;
    postId?: string;
    postSnippet?: string;
    alsoPostToChat?: boolean;
  }): Promise<boolean> {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch("/api/dm", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders(),
        },
        body: JSON.stringify({
          from: user?.handle || "@sen",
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
      mutationVersionRef.current += 1;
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

  async function handleDeleteDm(dmId: string) {
    mutationVersionRef.current += 1;
    try {
      const res = await fetch(`/api/dm/${encodeURIComponent(dmId)}`, {
        method: "DELETE",
        headers: authHeaders(),
      });
      if (!res.ok) {
        const data = await res.json();
        showToast(data.error || "Özel mesaj silinemedi.");
        return;
      }
      mutationVersionRef.current += 1;
      setDirectMessages((prev) => prev.filter((m) => m.id !== dmId));
      showToast("Özel mesaj kalıcı olarak silindi.");
    } catch {
      showToast("Özel mesaj silinirken hata oluştu.");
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
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Logo */}
          <button
            type="button"
            onClick={resetFilters}
            className="flex items-center gap-2 cursor-pointer text-left shrink-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 via-purple-600 to-pink-500 flex items-center justify-center text-white shadow-md shrink-0">
              <PushPin weight="bold" className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold tracking-tight text-slate-900 leading-none">
                bi<span className="text-indigo-600">postit</span>
              </h1>
              <p className="hidden xs:block sm:block text-[10px] font-medium text-slate-500 tracking-wide mt-0.5 truncate">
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
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Giriş Yap / Profilim (Mobilde de görünür) */}
            <button
              type="button"
              id="authBtn"
              onClick={() => setAuthModalOpen(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                isAdmin
                  ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300"
                  : user
                    ? "bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-800"
              }`}
              title={
                user ? "Profil bilgileri ve çıkış" : "Giriş yap veya kayıt ol"
              }
            >
              {isAdmin ? (
                <Crown
                  weight="fill"
                  className="w-4 h-4 text-amber-600 shrink-0"
                />
              ) : user ? (
                <UserCircle
                  weight="fill"
                  className="w-4 h-4 text-indigo-600 shrink-0"
                />
              ) : (
                <SignIn
                  weight="bold"
                  className="w-4 h-4 text-indigo-600 shrink-0"
                />
              )}
              <span className="max-w-[82px] sm:max-w-[110px] truncate">
                {user ? user.handle : "Giriş"}
              </span>
              {isAdmin && (
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-amber-500 text-white text-[9px] font-extrabold tracking-wide">
                  ADMIN
                </span>
              )}
            </button>

            <button
              type="button"
              id="dmInboxBtn"
              onClick={() => setDmDrawerOpen(true)}
              className="relative p-2 sm:p-2.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
              title="Özel Mesajlarım"
              aria-label="Özel Mesajlarım"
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
              className="relative p-2 sm:p-2.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-600 transition-colors flex items-center gap-1.5 font-medium text-sm cursor-pointer"
              title="Canlı Sohbet"
              aria-label="Canlı Sohbet"
            >
              <ChatsCircle weight="bold" className="w-5 h-5" />
              <span className="hidden md:inline">Canlı Sohbet</span>
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 absolute -top-0.5 -right-0.5 ring-2 ring-white" />
            </button>

            <button
              type="button"
              id="newPostCtaBtn"
              onClick={scrollToComposer}
              className="px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs sm:text-sm shadow-md shadow-indigo-200 transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus weight="bold" className="w-4 h-4 shrink-0" />
              <span>İlan Ver</span>
            </button>
          </div>
        </div>
      </header>

      {/* Ortalanmış Liste & Harita Görünüm Şeridi */}
      <div
        id="viewSwitcherBar"
        className="bg-white/95 border-b border-slate-200"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-center">
          <div
            role="tablist"
            aria-label="Görünüm seçimi"
            className="inline-flex items-center gap-1 p-1 rounded-2xl bg-slate-100 border border-slate-200/80 shadow-inner"
          >
            <button
              type="button"
              role="tab"
              id="viewTabList"
              aria-selected={viewMode === "list"}
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 px-4 sm:px-5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                viewMode === "list"
                  ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ListBullets weight="bold" className="w-4 h-4" />
              <span>Liste</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  viewMode === "list"
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-slate-200/80 text-slate-600"
                }`}
              >
                {filteredPosts.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              id="viewTabMap"
              aria-selected={viewMode === "map"}
              onClick={() => setViewMode("map")}
              className={`inline-flex items-center gap-1.5 px-4 sm:px-5 py-1.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer ${
                viewMode === "map"
                  ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200/80"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <MapTrifold weight="bold" className="w-4 h-4" />
              <span>Harita</span>
              <span
                className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  viewMode === "map"
                    ? "bg-indigo-100 text-indigo-700"
                    : "bg-slate-200/80 text-slate-600"
                }`}
              >
                {mappedPostsCount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Ana İçerik Alanı (3 Sütun: Sol Gündem | Orta Akış veya Harita | Sağ Canlı Chat) */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Sol Sütun: Ekşi Sözlük Tarzı Gündem / Hashtag Başlıkları */}
        <aside
          className={`lg:col-span-3 space-y-4 lg:sticky lg:top-24 ${
            viewMode === "map" ? "order-2 lg:order-1" : ""
          }`}
        >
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
              <li>
                Fotoğraf, dosya, konum ve bağlantı ekleyerek ilanınızı öne
                çıkarın.
              </li>
              <li>
                İletişim için sağdaki sohbeti veya kart içi DM&apos;i kullanın.
              </li>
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

        {/* Orta Sütun: Liste veya Harita Görünümü */}
        <section
          className={`lg:col-span-6 space-y-5 ${
            viewMode === "map" ? "order-1 lg:order-2" : ""
          }`}
        >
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

          {viewMode === "map" ? (
            <MapView
              posts={filteredPosts}
              activeCategory={activeCategory}
              focusedPostId={mapFocusedPostId}
              onSelectCategory={(cat) => setActiveCategory(cat)}
              onSelectPost={handleSelectPostFromMap}
              onVote={handleVote}
            />
          ) : (
            <>
              {/* İlan / Reklam Oluşturma Kartı */}
              <PostComposer
                key={`${user?.uid ?? "guest"}-${activeHandle}-${activeContact}`}
                defaultAuthor={user?.handle || ""}
                defaultContact={activeContact}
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
                      title="En yeni ilanları üste al"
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
                      title="En çok oy alan ilanları üste al"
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
                      onDeleteComment={handleDeleteComment}
                      onEdit={(p) => setEditingPost(p)}
                      onDelete={handleDeletePost}
                      onFilterHashtag={handleFilterHashtag}
                      onShowOnMap={handleShowPostOnMap}
                      onOpenContact={(p) => setContactPost(p)}
                      onOpenImage={(src, caption) =>
                        setLightbox({ src, caption })
                      }
                      onShare={handleSharePost}
                    />
                  ))
                )}
              </div>
            </>
          )}
        </section>

        {/* Sağ Sütun: Canlı Kullanıcı Sohbeti (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 lg:order-3 flex-col rounded-2xl border border-slate-200 shadow-sm h-[calc(100vh-7.5rem)] sticky top-24 overflow-hidden">
          <ChatPanel
            messages={chatMessages}
            onlineCount={onlineCount}
            variant="desktop"
            onSend={handleSendChat}
            onDeleteMessage={handleDeleteChatMessage}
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
              onDeleteMessage={handleDeleteChatMessage}
              onClose={() => setChatDrawerOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Özel Mesaj Kutusu Drawer */}
      <DmDrawer
        open={dmDrawerOpen}
        messages={directMessages}
        myHandle={activeHandle}
        isAdmin={isAdmin}
        onClose={() => setDmDrawerOpen(false)}
        onReply={(to, text) =>
          handleSendDm({ to, text, alsoPostToChat: false })
        }
        onDeleteDm={handleDeleteDm}
      />

      {/* Kullanıcı Girişi / Kayıt / Profil & Admin Modalı */}
      <AuthModal
        open={authModalOpen}
        user={user}
        storageMode={storageMode}
        posts={posts}
        darkMode={darkMode}
        onToggleDarkMode={handleToggleDarkMode}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onLogout={handleLogout}
        onEditPost={(p) => setEditingPost(p)}
        onDeletePost={handleDeletePost}
        onViewPost={handleViewPostFromProfile}
        onShowPostOnMap={handleShowPostOnMapFromProfile}
        onCreatePost={scrollToComposer}
      />

      {/* İlan Düzenleme Modalı */}
      <EditPostModal
        key={editingPost?.id ?? "closed"}
        post={editingPost}
        onClose={() => setEditingPost(null)}
        onSave={handleEditPost}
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
        <CheckCircle
          weight="fill"
          className="w-4 h-4 text-emerald-400 shrink-0"
        />
        <span>{toast ?? ""}</span>
      </div>
    </div>
  );
}
