"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMembers } from "@/lib/members";

const LINKS = [
  { href: "/", label: "급여명세서 보험료 합산기" },
  { href: "/dc", label: "퇴직연금 DC형 납입액" },
];

export default function SiteNav() {
  const pathname = usePathname();
  const { members, select, add, remove } = useMembers();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const box = useRef<HTMLDivElement>(null);

  // 바깥을 누르거나 Esc를 누르면 닫는다
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <header className="band">
      <div className="band-in">
        <div className="member-box" ref={box}>
          <button
            type="button"
            className="logo"
            aria-label="회원사 선택"
            aria-haspopup="true"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v16M4 12h16" />
            </svg>
          </button>
          {open && (
            <div className="member-menu" role="dialog" aria-label="회원사 선택">
              <strong className="member-title">회원사</strong>
              {members.list.length ? (
                <ul className="member-list">
                  {members.list.map((name) => (
                    <li key={name} className={name === members.current ? "on" : undefined}>
                      <button
                        type="button"
                        className="member-pick"
                        aria-pressed={name === members.current}
                        onClick={() => { select(name); setOpen(false); }}
                      >
                        {name}
                      </button>
                      <button type="button" className="x" aria-label={`${name} 삭제`} onClick={() => remove(name)}>×</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="hint">등록된 회원사가 없습니다. 아래에서 추가하세요.</p>
              )}
              <form
                className="add-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!input.trim()) return;
                  add(input);
                  setInput("");
                  setOpen(false);
                }}
              >
                <input type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="회원사 이름" aria-label="새 회원사 이름" autoFocus />
                <button className="btn" type="submit">추가</button>
              </form>
            </div>
          )}
        </div>
        <h1 className="sr-only">급여 업무 도구</h1>
        <nav className="nav" aria-label="화면 이동">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
              {l.label}
            </Link>
          ))}
        </nav>
        {members.current && (
          <button type="button" className="member-now" onClick={() => setOpen(true)} title="회원사 바꾸기">
            <span className="k">회원사</span>
            {members.current}
          </button>
        )}
      </div>
    </header>
  );
}
