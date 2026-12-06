"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "급여명세서 보험료 합산기" },
  { href: "/dc", label: "퇴직연금 DC형 납입액" },
];

export default function SiteNav() {
  const pathname = usePathname();
  return (
    <header className="band">
      <div className="band-in">
        <span className="logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 4v16M4 12h16" />
          </svg>
        </span>
        <h1 className="sr-only">급여 업무 도구</h1>
        <nav className="nav" aria-label="화면 이동">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
