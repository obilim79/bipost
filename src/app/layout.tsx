import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "bipostit - Bi post bırak, haberleşelim.",
  description:
    "140 karakterlik renkli ilan ve duyuru panosu. #etiket ile gündemi takip et, oyla, yorum yap, canlı sohbete katıl ve ilan sahiplerine anında mesaj at.",
  openGraph: {
    title: "bipostit - Bi post bırak, haberleşelim.",
    description:
      "140 karakterlik renkli ilan ve duyuru panosu, canlı sohbet ve anlık özel mesajlaşma.",
    type: "website",
    locale: "tr_TR",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem("bipost_theme_v1")==="dark"){document.documentElement.classList.add("dark");}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-[#f3f4f6] text-slate-800 antialiased selection:bg-indigo-200 selection:text-indigo-900">
        {children}
      </body>
    </html>
  );
}
