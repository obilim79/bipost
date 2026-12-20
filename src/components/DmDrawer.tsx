"use client";

import { useState } from "react";
import { EnvelopeSimple, PaperPlaneRight, X } from "@phosphor-icons/react";
import type { DirectMessage } from "@/lib/types";

interface DmDrawerProps {
  open: boolean;
  messages: DirectMessage[];
  myHandle: string;
  onClose: () => void;
  onReply: (to: string, text: string) => Promise<boolean>;
}

export function DmDrawer({
  open,
  messages,
  myHandle,
  onClose,
  onReply,
}: DmDrawerProps) {
  const [replyTo, setReplyTo] = useState("");
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  if (!open) return null;

  async function handleQuickSend(e: React.FormEvent) {
    e.preventDefault();
    if (!replyTo.trim() || !replyText.trim() || sending) return;
    setSending(true);
    try {
      const ok = await onReply(replyTo.trim(), replyText.trim());
      if (ok) {
        setReplyText("");
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div id="dmDrawer" className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-md bg-white shadow-2xl flex flex-col h-full">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <EnvelopeSimple weight="fill" className="w-5 h-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-900 text-sm">
                Özel Mesajlarım (DM)
              </h2>
              <p className="text-[11px] text-slate-500">
                Aktif hesap: <span className="font-semibold">{myHandle}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Mesaj kutusunu kapat"
            className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50">
          {messages.length === 0 ? (
            <div className="text-center py-12 px-4">
              <EnvelopeSimple className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-semibold text-slate-600">
                Henüz özel mesajınız yok
              </p>
              <p className="text-xs text-slate-400 mt-1">
                İlan kartlarındaki &ldquo;İletişim&rdquo; veya &ldquo;Mesaj At&rdquo; butonunu kullanarak doğrudan mesaj gönderebilirsiniz.
              </p>
            </div>
          ) : (
            messages.map((dm) => (
              <div
                key={dm.id}
                className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-indigo-700 truncate">
                    {dm.from} → {dm.to}
                  </span>
                  <span className="text-[10px] text-slate-400 shrink-0">
                    {dm.time}
                  </span>
                </div>
                {dm.postSnippet && (
                  <p className="text-[11px] text-slate-500 bg-slate-50 border-l-2 border-indigo-300 pl-2 py-1 rounded-r truncate">
                    {dm.postSnippet}
                  </p>
                )}
                <p className="text-xs text-slate-800 leading-relaxed break-words">
                  {dm.text}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setReplyTo(
                      dm.from.toLowerCase() === myHandle.toLowerCase()
                        ? dm.to
                        : dm.from
                    )
                  }
                  className="text-[11px] font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  Yanıtla
                </button>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleQuickSend}
          className="p-3 bg-white border-t border-slate-200 space-y-2"
        >
          <input
            type="text"
            value={replyTo}
            onChange={(e) => setReplyTo(e.target.value)}
            placeholder="Alıcı (@kullaniciadi)"
            className="w-full px-3 py-1.5 bg-slate-100 rounded-lg text-xs font-medium outline-none focus:bg-white focus:border-indigo-500 border border-transparent"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Özel mesaj yazın..."
              maxLength={400}
              className="flex-1 px-3 py-2 bg-slate-100 rounded-xl text-xs outline-none focus:bg-white focus:border-indigo-500 border border-transparent"
            />
            <button
              type="submit"
              disabled={sending || !replyTo.trim() || !replyText.trim()}
              className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
            >
              <PaperPlaneRight weight="bold" className="w-4 h-4" />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
