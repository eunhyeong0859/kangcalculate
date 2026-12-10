"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useWorkers } from "@/lib/workers";

const LINKS = [
  { href: "/insurance", label: "급여명세서 보험료 합산기" },
  { href: "/dc", label: "퇴직연금 DC형 납입액" },
];

export default function SiteNav() {
  const pathname = usePathname();
  const { current, add } = useWorkers();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const err = await add(name);
    setBusy(false);
    if (err) { setMsg(err); return; }
    setName(""); setMsg(""); setOpen(false);
  }

  return (
    <header className="band">
      <div className="band-in">
        <h1 className="sr-only">급여 업무 도구</h1>
        <nav className="nav" aria-label="화면 이동">
          {LINKS.map((l, i) => (
            <span key={l.href} className="nav-item">
              {i === 0 && (
                <button type="button" className="nav-add" aria-label="작업자 이름 등록" aria-expanded={open} onClick={() => { setOpen(!open); setMsg(""); }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
                </button>
              )}
              <Link href={l.href} aria-current={pathname === l.href ? "page" : undefined}>
                {l.label}
              </Link>
            </span>
          ))}
        </nav>
        {open && (
          <form className="worker-add" onSubmit={submit}>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="작업자 이름" aria-label="작업자 이름" maxLength={20} autoFocus />
            <button className="btn" type="submit" disabled={busy || !name.trim()}>등록</button>
            {msg && <span className="worker-msg" role="alert">{msg}</span>}
          </form>
        )}
        {current && (
          <span className="worker-now" title={`지금 작업 중인 이름: ${current.name}`}>
            <span className="k">작업자</span>
            <span className="nm">{current.name}</span>
          </span>
        )}
      </div>
    </header>
  );
}
