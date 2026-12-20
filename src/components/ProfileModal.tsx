"use client";

import { useState } from "react";
import { UserCircle, X } from "@phosphor-icons/react";

interface ProfileModalProps {
  open: boolean;
  initialHandle: string;
  initialContact: string;
  onClose: () => void;
  onSave: (handle: string, contact: string) => void;
}

export function ProfileModal({
  open,
  initialHandle,
  initialContact,
  onClose,
  onSave,
}: ProfileModalProps) {
  const [handle, setHandle] = useState(initialHandle);
  const [contact, setContact] = useState(initialContact);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = handle.trim();
    const normalized = cleaned
      ? cleaned.startsWith("@")
        ? cleaned
        : `@${cleaned}`
      : "@misafir";
    onSave(normalized, contact.trim());
    onClose();
  }

  return (
    <div
      id="profileModal"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <form
        onSubmit={handleSubmit}
        className="relative bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 border border-slate-200"
      >
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-slate-900 flex items-center gap-2">
            <UserCircle weight="fill" className="w-5 h-5 text-indigo-600" />
            <span>Pano Profilim</span>
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Kullanıcı adınız ve varsayılan iletişim bilginiz tarayıcınızda saklanır; ilan, yorum, sohbet ve özel mesajlarda otomatik kullanılır.
        </p>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Kullanıcı Adı
            </label>
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              maxLength={32}
              placeholder="@kullaniciadi"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Varsayılan İletişim (Tel / E-posta / DM)
            </label>
            <input
              type="text"
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              maxLength={120}
              placeholder="ornek@mail.com veya 0555..."
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm outline-none focus:bg-white focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex gap-2 pt-1">
          <button
            type="submit"
            className="flex-1 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Kaydet
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors cursor-pointer"
          >
            Vazgeç
          </button>
        </div>
      </form>
    </div>
  );
}
