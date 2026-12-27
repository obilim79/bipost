"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  ChatText,
  Crown,
  Heart,
  ListBullets,
  LockKey,
  MagnifyingGlass,
  MapPin,
  MapTrifold,
  MoonStars,
  NoteBlank,
  PencilSimple,
  Plus,
  SignIn,
  SignOut,
  Sun,
  Trash,
  UserCircle,
  UserPlus,
  X,
} from "@phosphor-icons/react";
import {
  BAND_COLORS,
  CATEGORIES,
  type AuthSession,
  type Post,
} from "@/lib/types";

interface AuthModalProps {
  open: boolean;
  user: AuthSession | null;
  storageMode: string;
  posts: Post[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<string | null>;
  onRegister: (
    username: string,
    password: string,
    contact: string
  ) => Promise<string | null>;
  onLogout: () => Promise<void>;
  onEditPost: (post: Post) => void;
  onDeletePost: (postId: string) => Promise<void>;
  onViewPost: (post: Post) => void;
  onShowPostOnMap: (post: Post) => void;
  onCreatePost: () => void;
}

function timeAgoTR(ts: number): string {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return "şimdi";
  if (mins < 60) return `${mins} dk`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} sa`;
  return `${Math.floor(hrs / 24)} g`;
}

export function AuthModal({
  open,
  user,
  storageMode,
  posts,
  darkMode,
  onToggleDarkMode,
  onClose,
  onLogin,
  onRegister,
  onLogout,
  onEditPost,
  onDeletePost,
  onViewPost,
  onShowPostOnMap,
  onCreatePost,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [profileTab, setProfileTab] = useState<"account" | "posts">("account");
  const [adminScope, setAdminScope] = useState<"mine" | "all">("mine");
  const [postQuery, setPostQuery] = useState("");
  const [postCategory, setPostCategory] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const myPosts = useMemo(() => {
    if (!user) return [];
    const normalizedHandle = user.handle.toLocaleLowerCase("tr-TR");
    return posts
      .filter(
        (p) =>
          p.isMine === true ||
          (!user.isAdmin && p.canEdit === true) ||
          (p.canEdit === true &&
            p.author.toLocaleLowerCase("tr-TR") === normalizedHandle)
      )
      .sort((a, b) => b.timestamp - a.timestamp);
  }, [posts, user]);

  const allSortedPosts = useMemo(
    () => [...posts].sort((a, b) => b.timestamp - a.timestamp),
    [posts]
  );

  const activeScopePosts =
    user?.isAdmin && adminScope === "all" ? allSortedPosts : myPosts;

  const visibleProfilePosts = useMemo(() => {
    const q = postQuery.toLocaleLowerCase("tr-TR").trim();
    return activeScopePosts.filter((p) => {
      const matchCat = !postCategory || p.category === postCategory;
      const matchQ =
        !q ||
        p.text.toLocaleLowerCase("tr-TR").includes(q) ||
        p.author.toLocaleLowerCase("tr-TR").includes(q) ||
        p.location.toLocaleLowerCase("tr-TR").includes(q) ||
        p.price.toLocaleLowerCase("tr-TR").includes(q) ||
        p.category.toLocaleLowerCase("tr-TR").includes(q);
      return matchCat && matchQ;
    });
  }, [activeScopePosts, postCategory, postQuery]);

  const myStats = useMemo(() => {
    let mapped = 0;
    let totalVotes = 0;
    let totalComments = 0;
    for (const p of myPosts) {
      if (
        typeof p.lat === "number" &&
        Number.isFinite(p.lat) &&
        typeof p.lng === "number" &&
        Number.isFinite(p.lng)
      ) {
        mapped += 1;
      }
      totalVotes += p.votes;
      totalComments += p.comments.length;
    }
    return {
      total: myPosts.length,
      mapped,
      totalVotes,
      totalComments,
    };
  }, [myPosts]);

  if (!open) return null;

  function handleClose() {
    setConfirmDeleteId(null);
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const err =
        mode === "login"
          ? await onLogin(username, password)
          : await onRegister(username, password, contact);
      if (err) {
        setError(err);
      } else {
        setUsername("");
        setPassword("");
        setContact("");
        setProfileTab("account");
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLogoutClick() {
    setSubmitting(true);
    try {
      await onLogout();
      setProfileTab("account");
      setAdminScope("mine");
      setPostQuery("");
      setPostCategory("");
      setConfirmDeleteId(null);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleConfirmDelete(postId: string) {
    if (deletingId) return;
    setDeletingId(postId);
    try {
      await onDeletePost(postId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div
      id="authModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="authModalTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={handleClose}
      />
      <div
        className={`relative bg-white rounded-2xl w-full shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden ${
          user ? "max-w-lg" : "max-w-sm"
        }`}
      >
        {/* Üst Başlık */}
        <div className="px-5 pt-5 pb-3.5 flex items-center justify-between border-b border-slate-100 shrink-0">
          <h3
            id="authModalTitle"
            className="font-bold text-slate-900 flex items-center gap-2"
          >
            {user?.isAdmin ? (
              <Crown weight="fill" className="w-5 h-5 text-amber-500" />
            ) : (
              <UserCircle weight="fill" className="w-5 h-5 text-indigo-600" />
            )}
            <span>
              {user
                ? "Profilim"
                : mode === "login"
                  ? "Kullanıcı Girişi"
                  : "Yeni Hesap Oluştur"}
            </span>
          </h3>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        {user ? (
          <>
            {/* Profil Menü Sekmeleri */}
            <div className="px-5 pt-3 pb-2 shrink-0 bg-slate-50/70 border-b border-slate-100">
              <div
                id="profileMenuTabs"
                role="tablist"
                aria-label="Profil menüsü"
                className="grid grid-cols-2 gap-1 p-1 bg-slate-200/70 rounded-xl text-xs font-bold"
              >
                <button
                  type="button"
                  role="tab"
                  id="profileTabAccount"
                  aria-selected={profileTab === "account"}
                  onClick={() => {
                    setProfileTab("account");
                    setConfirmDeleteId(null);
                  }}
                  className={`py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    profileTab === "account"
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <UserCircle weight="bold" className="w-4 h-4" />
                  <span>Hesabım</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id="profileTabPosts"
                  aria-selected={profileTab === "posts"}
                  onClick={() => setProfileTab("posts")}
                  className={`py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    profileTab === "posts"
                      ? "bg-white text-indigo-700 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <ListBullets weight="bold" className="w-4 h-4" />
                  <span>İlanlarım</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                      profileTab === "posts"
                        ? "bg-indigo-100 text-indigo-700"
                        : "bg-slate-300/80 text-slate-700"
                    }`}
                  >
                    {myPosts.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Sekme İçeriği */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              {profileTab === "account" ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 text-base">
                        {user.handle}
                      </span>
                      {user.isAdmin && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300 text-[11px] font-extrabold">
                          <Crown weight="fill" className="w-3 h-3" />
                          ADMIN
                        </span>
                      )}
                    </div>

                    {user.contact && (
                      <p className="text-xs text-slate-600">{user.contact}</p>
                    )}

                    {user.isAdmin ? (
                      <div id="profileAdminPanel" className="space-y-2 pt-1">
                        <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed space-y-2">
                          <p>
                            <strong>Admin Modu Aktif ({user.handle}):</strong>{" "}
                            Tüm ilanları, yorumları, canlı sohbet mesajlarını ve
                            özel mesajları düzenleyip kalıcı olarak
                            silebilirsiniz.
                          </p>
                          {storageMode !== "ephemeral-serverless" ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[11px] font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Veritabanı Bağlı
                            </span>
                          ) : (
                            <div
                              role="alert"
                              className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-medium"
                            >
                              <strong>Ortak Veritabanı Bağlı Değil:</strong>{" "}
                              Vercel panelinde <strong>Storage</strong>{" "}
                              üzerinden veritabanı bağlayıp Redeploy edin.
                            </div>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        İlan, yorum, sohbet ve özel mesajlarınız otomatik olarak{" "}
                        <strong>{user.handle}</strong> adıyla paylaşılır. Kendi
                        ilanlarınızı <strong>İlanlarım</strong> menüsünden
                        dilediğiniz zaman görüntüleyebilir, düzenleyebilir veya
                        silebilirsiniz.
                      </p>
                    )}
                  </div>

                  {/* Özet İstatistikler & İlan Yönetimi Kısayolu */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setProfileTab("posts")}
                      className="p-3 rounded-xl bg-indigo-50/70 hover:bg-indigo-100/70 border border-indigo-200/80 text-center transition-colors cursor-pointer"
                    >
                      <div className="text-lg font-extrabold text-indigo-700 leading-none">
                        {myStats.total}
                      </div>
                      <div className="text-[11px] font-semibold text-indigo-900/80 mt-1">
                        İlanım
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileTab("posts")}
                      className="p-3 rounded-xl bg-emerald-50/70 hover:bg-emerald-100/70 border border-emerald-200/80 text-center transition-colors cursor-pointer"
                    >
                      <div className="text-lg font-extrabold text-emerald-700 leading-none">
                        {myStats.mapped}
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-900/80 mt-1">
                        Haritada
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfileTab("posts")}
                      className="p-3 rounded-xl bg-rose-50/70 hover:bg-rose-100/70 border border-rose-200/80 text-center transition-colors cursor-pointer"
                    >
                      <div className="text-lg font-extrabold text-rose-600 leading-none">
                        {myStats.totalVotes}
                      </div>
                      <div className="text-[11px] font-semibold text-rose-900/80 mt-1">
                        Beğeni
                      </div>
                    </button>
                  </div>

                  <button
                    type="button"
                    id="profileGoToMyPostsBtn"
                    onClick={() => setProfileTab("posts")}
                    className="w-full py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-sm font-bold transition-colors flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <ListBullets weight="bold" className="w-4 h-4" />
                      <span>İlanlarımı Görüntüle ve Yönet ({myPosts.length})</span>
                    </span>
                    <ArrowRight weight="bold" className="w-4 h-4" />
                  </button>

                  {/* Profil Ayarı: Gece Görünümü (Dark Mod) */}
                  <div
                    id="profileAppearanceSetting"
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          darkMode
                            ? "bg-indigo-600 text-white"
                            : "bg-amber-100 text-amber-700"
                        }`}
                      >
                        {darkMode ? (
                          <MoonStars weight="fill" className="w-5 h-5" />
                        ) : (
                          <Sun weight="fill" className="w-5 h-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900">
                          Gece Görünümü (Dark Mod)
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {darkMode
                            ? "Koyu tema aktif"
                            : "Aydınlık tema aktif"}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      id="darkModeToggleBtn"
                      role="switch"
                      aria-checked={darkMode}
                      aria-label="Gece görünümü (Dark Mod) aç veya kapat"
                      onClick={onToggleDarkMode}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        darkMode ? "bg-indigo-600" : "bg-slate-300"
                      }`}
                    >
                      <span
                        style={{ backgroundColor: "#ffffff" }}
                        className={`inline-block h-4.5 w-4.5 rounded-full shadow-sm transition-transform ${
                          darkMode ? "translate-x-5.5" : "translate-x-0.5"
                        }`}
                      />
                    </button>
                  </div>

                  <button
                    type="button"
                    id="logoutBtn"
                    disabled={submitting}
                    onClick={handleLogoutClick}
                    className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <SignOut weight="bold" className="w-4 h-4" />
                    <span>
                      {submitting ? "Çıkış yapılıyor..." : "Çıkış Yap"}
                    </span>
                  </button>
                </div>
              ) : (
                <div id="profilePostsPanel" className="space-y-3">
                  {/* Admin Kapsam Seçici */}
                  {user.isAdmin && (
                    <div className="flex items-center gap-1.5 p-1 rounded-xl bg-amber-50 border border-amber-200/80 text-xs font-bold">
                      <button
                        type="button"
                        id="profileScopeMine"
                        onClick={() => setAdminScope("mine")}
                        className={`flex-1 py-1.5 px-2.5 rounded-lg transition-colors cursor-pointer ${
                          adminScope === "mine"
                            ? "bg-white text-amber-900 shadow-sm"
                            : "text-amber-800/80 hover:text-amber-950"
                        }`}
                      >
                        Kendi İlanlarım ({myPosts.length})
                      </button>
                      <button
                        type="button"
                        id="profileScopeAll"
                        onClick={() => setAdminScope("all")}
                        className={`flex-1 py-1.5 px-2.5 rounded-lg transition-colors cursor-pointer ${
                          adminScope === "all"
                            ? "bg-white text-amber-900 shadow-sm"
                            : "text-amber-800/80 hover:text-amber-950"
                        }`}
                      >
                        Tüm İlanlar ({allSortedPosts.length})
                      </button>
                    </div>
                  )}

                  {/* Arama & Kategori Filtresi */}
                  {activeScopePosts.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                      <div className="sm:col-span-7 relative">
                        <MagnifyingGlass className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          id="profilePostsSearch"
                          value={postQuery}
                          onChange={(e) => setPostQuery(e.target.value)}
                          placeholder="İlanlarında ara..."
                          className="w-full pl-9 pr-7 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
                        />
                        {postQuery && (
                          <button
                            type="button"
                            onClick={() => setPostQuery("")}
                            aria-label="Aramayı temizle"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                          >
                            <X weight="bold" className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <select
                        id="profilePostsCategory"
                        value={postCategory}
                        onChange={(e) => setPostCategory(e.target.value)}
                        aria-label="Kategori filtresi"
                        className="sm:col-span-5 px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium outline-none focus:bg-white focus:border-indigo-500"
                      >
                        <option value="">Tüm Kategoriler</option>
                        {CATEGORIES.map((cat) => (
                          <option key={cat.value} value={cat.value}>
                            {cat.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* İlan Listesi */}
                  <div id="profilePostsList" className="space-y-2.5">
                    {visibleProfilePosts.length === 0 ? (
                      <div className="p-6 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-2.5">
                        <NoteBlank className="w-9 h-9 text-slate-300 mx-auto" />
                        <p className="text-xs font-semibold text-slate-600">
                          {activeScopePosts.length === 0
                            ? "Henüz paylaştığınız bir ilan bulunmuyor."
                            : "Arama veya kategori filtresine uyan ilan bulunamadı."}
                        </p>
                        {activeScopePosts.length === 0 ? (
                          <button
                            type="button"
                            onClick={() => {
                              handleClose();
                              onCreatePost();
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors cursor-pointer"
                          >
                            <Plus weight="bold" className="w-3.5 h-3.5" />
                            <span>Yeni İlan Ver</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setPostQuery("");
                              setPostCategory("");
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold transition-colors cursor-pointer"
                          >
                            Filtreleri Temizle
                          </button>
                        )}
                      </div>
                    ) : (
                      visibleProfilePosts.map((post, idx) => {
                        const color =
                          BAND_COLORS.find((c) => c.id === post.color) ??
                          BAND_COLORS[idx % BAND_COLORS.length];
                        const hasCoords =
                          typeof post.lat === "number" &&
                          Number.isFinite(post.lat) &&
                          typeof post.lng === "number" &&
                          Number.isFinite(post.lng);
                        const isConfirming = confirmDeleteId === post.id;
                        const isDeleting = deletingId === post.id;

                        return (
                          <article
                            key={post.id}
                            data-profile-post-id={post.id}
                            className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden flex"
                          >
                            {/* Renk Şeridi */}
                            <div className={`w-1.5 shrink-0 ${color.bg}`} />

                            <div className="flex-1 p-3 space-y-2 min-w-0">
                              {/* Üst Satır: Kategori, Fiyat, Zaman */}
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                  {user.isAdmin && adminScope === "all" && (
                                    <span className="text-[11px] font-bold text-slate-900">
                                      {post.author}
                                    </span>
                                  )}
                                  {post.category && (
                                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                                      {post.category}
                                    </span>
                                  )}
                                  {post.price && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                      {post.price}
                                    </span>
                                  )}
                                  {post.location && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/80 text-[10px] font-medium max-w-[160px] truncate">
                                      <MapPin
                                        weight="fill"
                                        className="w-2.5 h-2.5 shrink-0"
                                      />
                                      <span className="truncate">
                                        {post.location}
                                      </span>
                                    </span>
                                  )}
                                </div>
                                <span
                                  suppressHydrationWarning
                                  className="text-[10px] text-slate-400 font-medium shrink-0"
                                >
                                  {timeAgoTR(post.timestamp)}
                                  {post.editedAt ? " • düzenlendi" : ""}
                                </span>
                              </div>

                              {/* İçerik + Opsiyonel Küçük Görsel */}
                              <div className="flex items-start gap-2.5">
                                <p className="flex-1 text-xs text-slate-800 font-medium leading-relaxed break-words">
                                  {post.text}
                                </p>
                                {post.image && (
                                  /* eslint-disable-next-line @next/next/no-img-element */
                                  <img
                                    src={post.image}
                                    alt="İlan görseli"
                                    className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                                  />
                                )}
                              </div>

                              {/* Alt Satır: İstatistikler ve Aksiyon Butonları */}
                              <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-500">
                                  <span className="inline-flex items-center gap-1">
                                    <Heart
                                      weight={
                                        post.userVote === 1 ? "fill" : "bold"
                                      }
                                      className={`w-3.5 h-3.5 ${
                                        post.userVote === 1
                                          ? "text-rose-500"
                                          : "text-slate-400"
                                      }`}
                                    />
                                    <span>{post.votes}</span>
                                  </span>
                                  <span className="inline-flex items-center gap-1">
                                    <ChatText
                                      weight="bold"
                                      className="w-3.5 h-3.5 text-slate-400"
                                    />
                                    <span>{post.comments.length}</span>
                                  </span>
                                </div>

                                {isConfirming ? (
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[11px] font-semibold text-rose-700">
                                      Silinsin mi?
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() =>
                                        handleConfirmDelete(post.id)
                                      }
                                      className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[11px] font-bold transition-colors cursor-pointer"
                                    >
                                      {isDeleting ? "Siliniyor..." : "Evet, Sil"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition-colors cursor-pointer"
                                    >
                                      Vazgeç
                                    </button>
                                  </div>
                                ) : (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        handleClose();
                                        onViewPost(post);
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-600 text-slate-700 hover:text-white text-[11px] font-semibold transition-colors cursor-pointer"
                                      title="Listede görüntüle"
                                    >
                                      <ListBullets
                                        weight="bold"
                                        className="w-3 h-3"
                                      />
                                      <span>Gör</span>
                                    </button>
                                    {hasCoords && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          handleClose();
                                          onShowPostOnMap(post);
                                        }}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-semibold transition-colors cursor-pointer"
                                        title="Haritada görüntüle"
                                      >
                                        <MapTrifold
                                          weight="bold"
                                          className="w-3 h-3"
                                        />
                                        <span>Harita</span>
                                      </button>
                                    )}
                                    {post.canEdit && (
                                      <button
                                        type="button"
                                        onClick={() => onEditPost(post)}
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 text-[11px] font-semibold transition-colors cursor-pointer"
                                        title="İlanı düzenle"
                                      >
                                        <PencilSimple
                                          weight="bold"
                                          className="w-3 h-3"
                                        />
                                        <span>Düzenle</span>
                                      </button>
                                    )}
                                    {post.canDelete && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmDeleteId(post.id)
                                        }
                                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-semibold transition-colors cursor-pointer"
                                        title="İlanı sil"
                                      >
                                        <Trash
                                          weight="bold"
                                          className="w-3 h-3"
                                        />
                                        <span>Sil</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 space-y-3.5 overflow-y-auto">
            {/* Giriş / Kayıt Sekmeleri */}
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl text-xs font-semibold">
              <button
                type="button"
                id="tabLogin"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`py-2 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <SignIn weight="bold" className="w-3.5 h-3.5" />
                <span>Giriş Yap</span>
              </button>
              <button
                type="button"
                id="tabRegister"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`py-2 rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                  mode === "register"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <UserPlus weight="bold" className="w-3.5 h-3.5" />
                <span>Kayıt Ol</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              İlanlarınızı profilinizden görebilmek, düzenleyebilmek veya
              silebilmek için hesabınızla giriş yapın.
            </p>

            {error && (
              <div
                role="alert"
                className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700"
              >
                {error}
              </div>
            )}

            <div className="space-y-2.5">
              <div>
                <label
                  htmlFor="authUsername"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Kullanıcı Adı
                </label>
                <input
                  id="authUsername"
                  type="text"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="kullaniciadi"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white focus:border-indigo-500"
                />
              </div>

              <div>
                <label
                  htmlFor="authPassword"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Şifre
                </label>
                <div className="relative">
                  <LockKey className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="authPassword"
                    type="password"
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white focus:border-indigo-500"
                  />
                </div>
              </div>

              {mode === "register" && (
                <div>
                  <label
                    htmlFor="authContact"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    İletişim Bilgisi (isteğe bağlı)
                  </label>
                  <input
                    id="authContact"
                    type="text"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="Tel / E-posta / DM"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white focus:border-indigo-500"
                  />
                </div>
              )}
            </div>

            <button
              type="submit"
              id="authSubmitBtn"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting
                ? "İşleniyor..."
                : mode === "login"
                  ? "Giriş Yap"
                  : "Hesap Oluştur"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
