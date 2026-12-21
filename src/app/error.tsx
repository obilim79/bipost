"use client";

import { useEffect } from "react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[bipostit ErrorPage]", error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-[#f3f4f6]">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 shadow-sm text-center space-y-3">
        <h2 className="text-lg font-bold text-slate-900">
          Bir sorun oluştu
        </h2>
        <p className="text-xs text-slate-600 break-words">
          {error.message || "Sayfa yüklenirken beklenmeyen bir hata oluştu."}
        </p>
        <button
          type="button"
          onClick={() => reset()}
          className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold cursor-pointer"
        >
          Tekrar Dene
        </button>
      </div>
    </div>
  );
}
