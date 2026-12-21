import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/components/Language";
import { getLang } from "@/lib/i18n-server";

export const metadata: Metadata = {
  title: "Quản lý dự án · Demo Property",
  description: "Demo Property — không gian quản lý và vận hành dự án.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} suppressHydrationWarning>
      <body>
        <link rel="preload" href="/fonts/be-vietnam-pro-400.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/be-vietnam-pro-600.woff2" as="font" type="font/woff2" crossOrigin="" />
        <link rel="preload" href="/fonts/be-vietnam-pro-700.woff2" as="font" type="font/woff2" crossOrigin="" />
        {lang !== "vi" ? <link rel="preload" href="/i18n/dict.json?v=36" as="fetch" crossOrigin="anonymous" /> : null}
        <script dangerouslySetInnerHTML={{ __html: `(function(){try{var mode=localStorage.getItem('ap-appearance-v2');document.documentElement.dataset.theme=mode==='dark'||(mode==='system'&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';var l=(document.cookie.match(/(?:^|; )ap_lang=(en|ko)/)||[])[1];if(l){document.documentElement.classList.add('i18n-pending');setTimeout(function(){document.documentElement.classList.remove('i18n-pending')},2500)}var size=localStorage.getItem('ap-text-size-v1');document.documentElement.dataset.textSize=size==='compact'||size==='large'?size:'normal'}catch(e){}})();` }} />
        <LanguageProvider initial={lang}>{children}</LanguageProvider>
        <script src="/i18n/translator.js?v=36" defer />
      </body>
    </html>
  );
}
