"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

// 상단 메뉴: 화면이 여러 개라는 것을 알아보기 쉽게, 모든 화면을 아이콘과 함께 탭처럼 늘 보여 주고 화면마다 색을 달리한다
const LINKS = [
  {
    href: "/insurance",
    tone: "ins",
    label: "급여명세서 보험료 합산기",
    icon: <><rect x="4" y="2" width="16" height="20" rx="2" /><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h4" /></>,
  },
  {
    href: "/retire-search",
    tone: "ret",
    label: "퇴직정산 보수총액 찾기",
    icon: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  },
  {
    href: "/dc",
    tone: "dc",
    label: "퇴직연금 DC형 납입액",
    icon: <><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>,
  },
];

export default function SiteNav() {
  const pathname = usePathname();
  return (
    <header className="band">
      <div className="band-in">
        <h1 className="sr-only">급여 업무 도구</h1>
        <nav className="nav" aria-label="화면 이동">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={"tone-" + l.tone} aria-current={pathname === l.href ? "page" : undefined}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {l.icon}
              </svg>
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
