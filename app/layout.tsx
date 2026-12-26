import type { Metadata } from "next";
import { Suspense } from "react";
import { IBM_Plex_Sans_KR, IBM_Plex_Mono } from "next/font/google";
import AppLayout from "@/components/app/AppLayout";
import AppProvider from "@/components/app/AppProvider";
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
    default: "강앤파트너스 인사급여관리",
    template: "%s · 강앤파트너스",
  },
  description: "회원사별 급여내역, 근로자명부, 보험료 합산, 퇴직정산, 퇴직연금 DC형 납입액을 관리합니다.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={`${plexKr.variable} ${plexMono.variable}`}>
      <body>
        {/* 현재 주소(usePathname·useParams)를 읽으므로 Suspense로 감싼다 */}
        <Suspense fallback={<div className="shell"><header className="topnav" /></div>}>
          <AppProvider>
            <AppLayout>{children}</AppLayout>
          </AppProvider>
        </Suspense>
      </body>
    </html>
  );
}
