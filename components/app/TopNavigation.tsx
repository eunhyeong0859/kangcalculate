"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";

export default function TopNavigation() {
  const pathname = usePathname();
  const { selected, lock } = useApp();
  const id = selected?.id;
  // 회원사 화면은 선택된 회원사 주소로 (없으면 고르라는 안내 화면)
  const of = (path: (id: string) => string) => (id ? path(id) : "/company-info");
  const employee = /^\/company-info\/[^/]+\/employee$/.test(pathname);
  const links = [
    { href: "/payroll-status", label: "급여내역 등록현황", on: pathname === "/payroll-status" },
    { href: "/retire-search", label: "퇴직정산", on: pathname === "/retire-search" },
    { href: "/dc", label: "DC형", on: pathname === "/dc" },
    { href: of((x) => `/company-info/${x}`), label: "회원사 정보", on: pathname.startsWith("/company-info") && !employee },
    { href: of((x) => `/company-info/${x}/employee`), label: "근로자명부", on: employee },
  ];
  return (
    <header className="topnav">
      <Link href="/" className="logo">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="5" fill="var(--accent)" /><path d="M7 6v12M7 12.5 14.5 6M10 10.5 15.5 18" stroke="var(--accent-ink)" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" /></svg>
        강앤파트너스
      </Link>
      <nav className="mainmenu" aria-label="주 메뉴">
        {links.map((l) => (
          <Link key={l.label} href={l.href} className={"navitem" + (l.on ? " on" : "")} aria-current={l.on ? "page" : undefined}>{l.label}</Link>
        ))}
      </nav>
      <div className="account">
        <button type="button" className="btn ghost" title="이 브라우저에서 비밀번호를 다시 묻게 합니다" onClick={lock}>잠그기</button>
      </div>
    </header>
  );
}
