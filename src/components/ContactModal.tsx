"use client";

import { useState } from "react";
import {
  AddressBook,
  Copy,
  PaperPlaneTilt,
  X,
} from "@phosphor-icons/react";
import type { Post } from "@/lib/types";

interface ContactModalProps {
  post: Post | null;
  onClose: () => void;
  onSendDm: (payload: {
    to: string;
    text: string;
    postId: string;
    postSnippet: string;
    alsoPostToChat: boolean;
  }) => Promise<boolean>;
  onCopySuccess: () => void;
}

export function ContactModal({
  post,
  onClose,
  onSendDm,
  onCopySuccess,
}: ContactModalProps) {
  const [message, setMessage] = useState("");
  const [alsoPostToChat, setAlsoPostToChat] = useState(true);
  const [sending, setSending] = useState(false);

  if (!post) return null;

  async function handleCopy() {
    if (!post) return;
    try {
      await navigator.clipboard.writeText(post.contact);
      onCopySuccess();
    } catch {
      const temp = document.createElement("textarea");
      temp.value = post.contact;
      document.body.appendChild(temp);
      temp.select();
      document.execCommand("copy");
      document.body.removeChild(temp);
      onCopySuccess();
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!post || !message.trim() || sending) return;
    setSending(true);
    try {
      const ok = await onSendDm({
        to: post.author,
        text: message.trim(),
        postId: post.id,
        postSnippet: post.text,
        alsoPostToChat,
      });
      if (ok) {
        setMessage("");
        onClose();
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      id="contactModal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="contactModalTitle"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 border border-slate-200">
        <div className="flex items-center justify-between">
          <h3
            id="contactModalTitle"
            className="font-bold text-slate-900 flex items-center gap-2"
          >
            <AddressBook weight="fill" className="w-5 h-5 text-indigo-600" />
            <span>İlan Sahibi İletişim &amp; Mesaj</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Modalı kapat"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1">
          <p className="text-xs text-slate-500 font-medium">Kullanıcı</p>
          <p className="font-bold text-slate-900">{post.author}</p>
          <p className="text-xs text-slate-500 font-medium pt-2">
            İletişim Bilgisi
          </p>
          <p className="font-semibold text-indigo-600 break-all">
            {post.contact}
          </p>
        </div>

        {/* Doğrudan Özel Mesaj Formu */}
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <textarea
            id="directMsgInput"
            rows={3}
            maxLength={400}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder={`${post.author} kullanıcısına özel mesaj yazın...`}
            className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs outline-none focus:bg-white focus:border-indigo-500 resize-none"
          />

          <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={alsoPostToChat}
              onChange={(e) => setAlsoPostToChat(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Canlı sohbet akışında da bildirim bırak</span>
          </label>

          <button
            type="submit"
            disabled={sending || !message.trim()}
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <PaperPlaneTilt weight="bold" className="w-4 h-4" />
            <span>{sending ? "Gönderiliyor..." : "Özel Mesaj Gönder"}</span>
          </button>
        </form>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Copy weight="bold" className="w-3.5 h-3.5" />
            <span>Bilgiyi Kopyala</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );
}
