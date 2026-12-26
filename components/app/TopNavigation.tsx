"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useApp } from "./AppProvider";
import Menu from "./Menu";

const Chevron = () => (
  <svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
);

export default function TopNavigation() {
  const pathname = usePathname();
  const { selected, email, member, ready, signOut } = useApp();
  const id = selected?.id;
  // 회원사 화면은 선택된 회원사 주소로 (없으면 고르라는 안내 화면)
  const of = (path: (id: string) => string) => (id ? path(id) : "/company-info");
  const tools = [
    { href: of((x) => `/payroll/${x}`), on: pathname.startsWith("/payroll/"), label: "급여내역", desc: "회원사별 월 급여내역" },
    { href: "/payroll-status", on: pathname === "/payroll-status", label: "급여 등록현황", desc: "연도별로 몇 월까지 등록했는지" },
    { href: "/insurance", on: pathname === "/insurance", label: "급여명세서 보험료 합산기", desc: "명세서 PDF로 연말·퇴직정산" },
  ];
  const tool = tools.find((t) => t.on);
  const employee = /^\/company-info\/[^/]+\/employee$/.test(pathname);
  const links = [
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
        <Menu className={"navitem" + (tool ? " on" : "")} label={<>기능{tool && <span className="nav-now">{tool.label}</span>}<Chevron /></>}>
          {(close) => tools.map((t) => (
            <Link key={t.label} href={t.href} className="menu-item" aria-current={t.on ? "page" : undefined} onClick={close}>
              <strong>{t.label}</strong><span>{t.desc}</span>
            </Link>
          ))}
        </Menu>
        {links.map((l) => (
          <Link key={l.label} href={l.href} className={"navitem" + (l.on ? " on" : "")} aria-current={l.on ? "page" : undefined}>{l.label}</Link>
        ))}
      </nav>
      <div className="account">
        {!ready ? null : email ? (
          <Menu className="navitem acct" align="right" label={<><span className="acct-mail">{email}</span><Chevron /></>}>
            {(close) => (
              <>
                <p className="menu-note">{member?.org_name}{member?.status === "active" ? ` · ${member.role === "admin" ? "관리자" : "담당자"}` : " · 승인 대기"}</p>
                {member?.status === "active" && member.role === "admin" && <Link href="/members" className="menu-item" onClick={close}><strong>담당자 관리</strong></Link>}
                <button type="button" className="menu-item" onClick={() => { close(); void signOut(); }}><strong>로그아웃</strong></button>
              </>
            )}
          </Menu>
        ) : <Link href="/login" className="btn ghost">로그인</Link>}
      </div>
    </header>
  );
}
