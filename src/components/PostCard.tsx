"use client";

import { useState } from "react";
import {
  ArrowSquareOut,
  CaretDown,
  CaretUp,
  ChatText,
  EnvelopeSimple,
  FileArrowDown,
  Heart,
  MapPin,
  PencilSimple,
  PhoneCall,
  ShareNetwork,
  Trash,
} from "@phosphor-icons/react";
import { BAND_COLORS, type Post } from "@/lib/types";

interface PostCardProps {
  post: Post;
  fallbackIndex: number;
  highlighted?: boolean;
  onVote: (postId: string, delta: -1 | 1) => Promise<void>;
  onAddComment: (postId: string, text: string) => Promise<boolean>;
  onDeleteComment?: (postId: string, commentId: string) => Promise<void>;
  onEdit?: (post: Post) => void;
  onDelete?: (postId: string) => Promise<void>;
  onFilterHashtag: (tag: string) => void;
  onShowOnMap?: (post: Post) => void;
  onOpenContact: (post: Post) => void;
  onOpenImage: (src: string, caption: string) => void;
  onShare: (post: Post) => void;
}

function timeAgoTR(ts: number): string {
  const mins = Math.floor((Date.now() - ts) / 60000);
  if (mins < 1) return "şimdi";
  if (mins < 60) return `${mins} dk`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} sa`;
  return `${Math.floor(hrs / 24)} g`;
}

function renderHashtagSegments(
  text: string,
  onFilterHashtag: (tag: string) => void
) {
  const parts = text.split(/(#[a-zA-Z0-9çğıöşüÇĞİÖŞÜ_]+)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("#") && part.length > 1) {
      const normalized = part.toLocaleLowerCase("tr-TR");
      return (
        <button
          key={`${part}-${idx}`}
          type="button"
          onClick={() => onFilterHashtag(normalized)}
          className="font-semibold text-indigo-700 hover:underline cursor-pointer"
        >
          {part}
        </button>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function PostCard({
  post,
  fallbackIndex,
  highlighted = false,
  onVote,
  onAddComment,
  onDeleteComment,
  onEdit,
  onDelete,
  onFilterHashtag,
  onShowOnMap,
  onOpenContact,
  onOpenImage,
  onShare,
}: PostCardProps) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [voting, setVoting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const color =
    BAND_COLORS.find((c) => c.id === post.color) ??
    BAND_COLORS[fallbackIndex % BAND_COLORS.length];

  const hasMapCoords =
    typeof post.lat === "number" &&
    Number.isFinite(post.lat) &&
    typeof post.lng === "number" &&
    Number.isFinite(post.lng);

  async function handleVote(delta: -1 | 1) {
    if (voting) return;
    setVoting(true);
    try {
      await onVote(post.id, delta);
    } finally {
      setVoting(false);
    }
  }

  async function handleCommentSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!commentText.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const ok = await onAddComment(post.id, commentText.trim());
      if (ok) {
        setCommentText("");
        setCommentsOpen(true);
      }
    } finally {
      setSendingComment(false);
    }
  }

  return (
    <article
      id={`post-card-${post.id}`}
      className={`tape-card ${color.cardBg} rounded-2xl border ${color.border} overflow-hidden shadow-md flex relative ${
        highlighted ? "ring-2 ring-indigo-500 ring-offset-2" : ""
      }`}
    >
      {/* Üst Orta Post-it Raptiye / Bant Efekti */}
      <div
        className={`w-12 h-2.5 ${color.bg} opacity-85 rounded-b-md absolute top-0 left-1/2 -translate-x-1/2 shadow-sm`}
      />

      {/* Sol Oylama Sütunu (Reddit tarzı) */}
      <div
        className={`w-12 py-4 flex flex-col items-center justify-start gap-1 ${color.soft} border-r ${color.border} shrink-0`}
      >
        <button
          type="button"
          onClick={() => handleVote(1)}
          disabled={voting}
          title="Yukarı oyla (+1)"
          aria-label="Yukarı oyla"
          className={`p-1 rounded hover:bg-white/60 transition-colors cursor-pointer ${
            post.userVote === 1 ? color.text : "text-slate-600"
          }`}
        >
          <CaretUp weight="bold" className="w-[18px] h-[18px]" />
        </button>
        <span
          title="Toplam oy puanı"
          className={`text-xs font-extrabold ${
            post.userVote !== 0 ? color.text : "text-slate-800"
          }`}
        >
          {post.votes}
        </span>
        <button
          type="button"
          onClick={() => handleVote(-1)}
          disabled={voting}
          title="Aşağı oyla (-1)"
          aria-label="Aşağı oyla"
          className={`p-1 rounded hover:bg-white/60 transition-colors cursor-pointer ${
            post.userVote === -1 ? "text-rose-600" : "text-slate-600"
          }`}
        >
          <CaretDown weight="bold" className="w-[18px] h-[18px]" />
        </button>
      </div>

      {/* İçerik Alanı */}
      <div className="flex-1 p-4 pt-5 min-w-0">
        {/* Üst Bilgi */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-sm font-bold text-slate-900 truncate">
              {post.author}
            </span>
            <span
              suppressHydrationWarning
              className="text-xs text-slate-600 shrink-0"
            >
              • {timeAgoTR(post.timestamp)}
            </span>
            {post.editedAt && (
              <span className="text-[10px] text-slate-500 italic shrink-0">
                (düzenlendi)
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {post.canEdit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(post)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/85 hover:bg-amber-500 text-slate-700 hover:text-white border border-slate-200/80 text-xs font-semibold transition-colors cursor-pointer"
                title="İlanı düzenle"
                aria-label="İlanı düzenle"
              >
                <PencilSimple weight="bold" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Düzenle</span>
              </button>
            )}
            {post.canDelete && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(post.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-xs font-semibold transition-colors cursor-pointer"
                title="İlanı sil"
                aria-label="İlanı sil"
              >
                <Trash weight="bold" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sil</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenContact(post)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/85 hover:bg-indigo-600 hover:text-white text-slate-800 text-xs font-semibold transition-colors shadow-sm cursor-pointer"
            >
              <PhoneCall weight="bold" className="w-3.5 h-3.5" />
              <span>İletişim</span>
            </button>
          </div>
        </div>

        {/* Sahibinden Tarzı Kategori, Fiyat ve Konum Rozetleri */}
        {(post.category || post.price || post.location) && (
          <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
            {post.category && (
              <span className="px-2 py-0.5 rounded-md bg-white/75 text-slate-700 text-[11px] font-semibold">
                {post.category}
              </span>
            )}
            {post.price && (
              <span className="px-2 py-0.5 rounded-md bg-white/95 text-emerald-700 border border-emerald-300 text-[11px] font-bold">
                {post.price}
              </span>
            )}
            {post.location &&
              (hasMapCoords && onShowOnMap ? (
                <button
                  type="button"
                  onClick={() => onShowOnMap(post)}
                  title="Haritada göster"
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/85 hover:bg-indigo-600 text-amber-800 hover:text-white border border-amber-300/70 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  <MapPin weight="fill" className="w-3 h-3" />
                  <span>{post.location}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/75 text-amber-800 text-[11px] font-medium">
                  <MapPin weight="bold" className="w-3 h-3" />
                  {post.location}
                </span>
              ))}
          </div>
        )}

        {/* 140 Karakter Metin */}
        <p className="text-[15px] text-slate-900 font-medium leading-relaxed break-words">
          {renderHashtagSegments(post.text, onFilterHashtag)}
        </p>

        {/* Fotoğraf */}
        {post.image && !imgFailed && (
          <button
            type="button"
            onClick={() =>
              onOpenImage(post.image, `${post.author} — ${post.text}`)
            }
            className="mt-3 block w-full rounded-xl overflow-hidden border border-white/70 bg-white/50 shadow-sm cursor-zoom-in group"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.image}
              alt={`${post.author} ilan görseli`}
              onError={() => setImgFailed(true)}
              className="w-full max-h-72 object-cover group-hover:scale-[1.01] transition-transform duration-200"
            />
          </button>
        )}

        {/* Eklenen Dosya */}
        {post.file && (
          <a
            href={post.file.data}
            download={post.file.name}
            className="mt-3 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/85 hover:bg-white border border-white/95 text-xs font-semibold text-slate-800 transition-colors"
          >
            <span className="flex items-center gap-2 truncate">
              <FileArrowDown
                weight="bold"
                className="w-4 h-4 text-indigo-600 shrink-0"
              />
              <span className="truncate">{post.file.name}</span>
            </span>
            <span className="text-[10px] text-slate-500 shrink-0">
              {post.file.size}
            </span>
          </a>
        )}

        {/* Link Önizleme */}
        {post.link && (
          <a
            href={post.link}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-white/75 hover:bg-white border border-white/85 text-xs font-semibold text-indigo-700 transition-colors"
          >
            <ArrowSquareOut weight="bold" className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{post.link}</span>
          </a>
        )}

        {/* Alt Aksiyonlar */}
        <div className="mt-3 pt-2.5 border-t border-black/10 flex flex-wrap items-center gap-4 text-xs font-semibold text-slate-700">
          <button
            type="button"
            onClick={() => handleVote(1)}
            disabled={voting}
            title="Beğen / Oyla"
            className="flex items-center gap-1.5 hover:text-rose-600 transition-colors cursor-pointer"
          >
            <Heart
              weight="fill"
              className={`w-4 h-4 ${
                post.userVote === 1 ? "text-rose-600" : "text-rose-500"
              }`}
            />
            <span>{post.votes}</span>
          </button>
          <button
            type="button"
            onClick={() => setCommentsOpen((v) => !v)}
            className="flex items-center gap-1.5 hover:text-slate-950 transition-colors cursor-pointer"
          >
            <ChatText weight="bold" className="w-4 h-4" />
            <span>{post.comments.length} Yorum</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenContact(post)}
            className="flex items-center gap-1.5 hover:text-indigo-700 transition-colors cursor-pointer"
          >
            <EnvelopeSimple weight="bold" className="w-4 h-4" />
            <span>Mesaj At</span>
          </button>
          <button
            type="button"
            onClick={() => onShare(post)}
            className="flex items-center gap-1.5 hover:text-slate-950 transition-colors cursor-pointer ml-auto"
          >
            <ShareNetwork weight="bold" className="w-4 h-4" />
            <span>Paylaş</span>
          </button>
        </div>

        {/* Yorumlar Bölümü */}
        {commentsOpen && (
          <div className="mt-3 pt-3 border-t border-black/10 space-y-2.5">
            {post.comments.length === 0 ? (
              <p className="text-xs text-slate-600/80 italic">
                Henüz yorum yok. İlk yorumu sen yaz!
              </p>
            ) : (
              post.comments.map((c) => (
                <div
                  key={c.id}
                  className="bg-white/75 rounded-xl px-3 py-2 text-xs flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-900">{c.author}:</span>
                    <span className="text-slate-700 ml-1 break-words">
                      {c.text}
                    </span>
                  </div>
                  {c.canDelete && onDeleteComment && (
                    <button
                      type="button"
                      onClick={() => onDeleteComment(post.id, c.id)}
                      aria-label="Yorumu sil"
                      title="Yorumu sil"
                      className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
                    >
                      <Trash weight="bold" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))
            )}
            <form onSubmit={handleCommentSubmit} className="flex gap-2 pt-1">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                maxLength={280}
                placeholder="Yorum yaz..."
                className="flex-1 px-3 py-1.5 bg-white/85 border border-black/10 rounded-lg text-xs outline-none focus:bg-white focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={sendingComment}
                className="px-3 py-1.5 bg-slate-900 text-white rounded-lg text-xs font-semibold hover:bg-indigo-600 disabled:opacity-60 transition-colors cursor-pointer"
              >
                Gönder
              </button>
            </form>
          </div>
        )}
      </div>
    </article>
  );
}
