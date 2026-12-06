import type { Metadata } from "next";
import { Suspense } from "react";
import { IBM_Plex_Sans_KR, IBM_Plex_Mono } from "next/font/google";
import Sidebar from "@/components/Sidebar";
import SiteNav from "@/components/SiteNav";
import "./globals.css";

const plexKr = IBM_Plex_Sans_KR({
  variable: "--font-plex-kr",
  weight: ["400", "500", "600", "700"],
  subsets: ["latin"],
  preload: false,
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  weight: ["500", "600"],
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "급여 업무 도구",
    template: "%s",
  },
  description: "급여명세서 PDF에서 보험료를 합산하고 퇴직연금 DC형 납입액을 산정합니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${plexKr.variable} ${plexMono.variable}`}>
      <body>
        {/* 둘 다 현재 주소(usePathname)를 읽으므로, 동적 라우트(/companies/[name]) 사전 렌더링을 막지 않게 Suspense로 감싼다 */}
        <Suspense fallback={<header className="band"><div className="band-in" /></header>}>
          <SiteNav />
        </Suspense>
        <div className="shell">
          <Suspense fallback={<aside className="sidebar" />}>
            <Sidebar />
          </Suspense>
          <div className="content">{children}</div>
        </div>
      </body>
    </html>
  );
}
