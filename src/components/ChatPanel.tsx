"use client";

import { useEffect, useRef, useState } from "react";
import { PaperPlaneRight, Trash, X } from "@phosphor-icons/react";
import type { ChatMessage } from "@/lib/types";

interface ChatPanelProps {
  messages: ChatMessage[];
  onlineCount: number;
  variant: "desktop" | "mobile";
  onSend: (text: string) => Promise<boolean>;
  onDeleteMessage?: (messageId: string) => Promise<void>;
  onClose?: () => void;
}

export function ChatPanel({
  messages,
  onlineCount,
  variant,
  onSend,
  onDeleteMessage,
  onClose,
}: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = listRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || sending) return;
    setSending(true);
    try {
      const ok = await onSend(input.trim());
      if (ok) {
        setInput("");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Üst Başlık */}
      <div className="p-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
          <h2 className="font-bold text-slate-900 text-sm">Canlı Pano Sohbet</h2>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-500 bg-white px-2 py-0.5 rounded-full border border-slate-200">
            {onlineCount} çevrimiçi
          </span>
          {variant === "mobile" && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Sohbeti kapat"
              className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
            >
              <X weight="bold" className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mesaj Akışı */}
      <div
        ref={listRef}
        id={variant === "desktop" ? "desktopChatMessages" : "mobileChatMessages"}
        className="flex-1 p-3 space-y-2.5 overflow-y-auto bg-slate-50/60"
      >
        {messages.length === 0 ? (
          <p className="text-center text-xs text-slate-400 py-8">
            Sohbette henüz mesaj yok.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              data-chat-id={m.id}
              className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-sm group"
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <span className={`text-xs font-bold truncate ${m.color}`}>
                  {m.author}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] text-slate-400">{m.time}</span>
                  {m.canDelete && onDeleteMessage && (
                    <button
                      type="button"
                      onClick={() => onDeleteMessage(m.id)}
                      aria-label="Sohbet mesajını sil"
                      title="Mesajı sil"
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                    >
                      <Trash weight="bold" className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed break-words">
                {m.text}
              </p>
            </div>
          ))
        )}
      </div>

      {/* Mesaj Formu */}
      <form
        onSubmit={handleSubmit}
        className="p-3 bg-white border-t border-slate-100 flex gap-2 shrink-0"
      >
        <input
          type="text"
          id={variant === "desktop" ? "desktopChatInput" : "mobileChatInput"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={300}
          placeholder="Bir mesaj yazın..."
          className={`flex-1 px-3 bg-slate-100 rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-indigo-500/20 border border-transparent focus:border-indigo-500 transition-all ${
            variant === "mobile" ? "py-2.5 text-sm" : "py-2 text-xs"
          }`}
        />
        <button
          type="submit"
          disabled={sending}
          aria-label="Sohbet mesajı gönder"
          className={`rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white transition-colors shrink-0 cursor-pointer ${
            variant === "mobile"
              ? "px-4 py-2.5 font-semibold text-sm"
              : "p-2.5 flex items-center justify-center"
          }`}
        >
          {variant === "mobile" ? (
            "Gönder"
          ) : (
            <PaperPlaneRight weight="bold" className="w-4 h-4" />
          )}
        </button>
      </form>
    </div>
  );
}
