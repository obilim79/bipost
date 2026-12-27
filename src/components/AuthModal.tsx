"use client";

import { useState } from "react";
import {
  Crown,
  LockKey,
  SignIn,
  SignOut,
  UserCircle,
  UserPlus,
  X,
} from "@phosphor-icons/react";
import type { AuthSession } from "@/lib/types";

interface AuthModalProps {
  open: boolean;
  user: AuthSession | null;
  storageMode: string;
  onClose: () => void;
  onLogin: (username: string, password: string) => Promise<string | null>;
  onRegister: (
    username: string,
    password: string,
    contact: string
  ) => Promise<string | null>;
  onLogout: () => Promise<void>;
}

export function AuthModal({
  open,
  user,
  storageMode,
  onClose,
  onLogin,
  onRegister,
  onLogout,
}: AuthModalProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [contact, setContact] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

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
      onClose();
    } finally {
      setSubmitting(false);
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
        onClick={onClose}
      />
      <div className="relative bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4 border border-slate-200">
        <div className="flex items-center justify-between">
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
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X weight="bold" className="w-4 h-4" />
          </button>
        </div>

        {user ? (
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
                <div
                  id="profileAdminPanel"
                  className="space-y-2 pt-1"
                >
                  <div className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3 leading-relaxed space-y-2">
                    <p>
                      <strong>Admin Modu Aktif ({user.handle}):</strong> Tüm ilanları, yorumları, canlı sohbet mesajlarını ve özel mesajları düzenleyip kalıcı olarak silebilirsiniz.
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
                        <strong>Ortak Veritabanı Bağlı Değil:</strong> Vercel panelinde <strong>Storage</strong> üzerinden veritabanı bağlayıp Redeploy edin.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 leading-relaxed">
                  İlan, yorum, sohbet ve özel mesajlarınız otomatik olarak{" "}
                  <strong>{user.handle}</strong> adıyla paylaşılır. Kendi ilanlarınızı dilediğiniz zaman düzenleyebilir veya silebilirsiniz.
                </p>
              )}
            </div>

            <button
              type="button"
              id="logoutBtn"
              disabled={submitting}
              onClick={handleLogoutClick}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <SignOut weight="bold" className="w-4 h-4" />
              <span>{submitting ? "Çıkış yapılıyor..." : "Çıkış Yap"}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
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
              İlanlarınızı daha sonra düzenleyebilmek veya silebilmek için hesabınızla giriş yapın.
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
