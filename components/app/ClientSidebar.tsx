"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { addCompany, errText } from "@/lib/data";
import { useStored } from "@/lib/useStored";
import { useApp } from "./AppProvider";

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

// 왼쪽 회원사 목록: 회원사를 고르는 곳. 기능 메뉴는 두지 않는다
export default function ClientSidebar() {
  const { ready, active, email, authError, companies, companiesError, reloadCompanies, setCompanies, selected, select, notify } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [folded, setFolded] = useStored<boolean>("sidebar-folded", false);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLUListElement>(null);

  // 목록이 길어도 선택된 회원사가 보이게
  const selId = selected?.id;
  const loaded = !!companies;
  useEffect(() => { list.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest" }); }, [selId, loaded, folded]);

  // 회원사별 화면(DC형·퇴직정산·회원사 정보·근로자명부)에서는 그 메뉴를 유지하고 회원사만 바꾼다. 그 밖에는 최근 급여내역으로
  function open(id: string) {
    const again = id === selId;
    select(id);
    if (!again && ["/dc", "/retire-search", "/payroll-status"].includes(pathname)) return;
    const m = /^\/company-info(?:\/[^/]+(\/employee)?)?$/.exec(pathname);
    router.push(!again && m ? `/company-info/${id}${m[1] ?? ""}` : `/payroll/${id}`);
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const c = await addCompany(name);
      setCompanies((p) => [...p, c].sort((a, b) => a.name.localeCompare(b.name, "ko")));
      setName(""); setAdding(false); setQ("");
      select(c.id);
      router.push(`/company-info/${c.id}`);
      notify(`${c.name}을(를) 등록했습니다.`);
    } catch (err) { notify(errText(err), { bad: true }); }
    setBusy(false);
  }

  if (folded) {
    return (
      <aside className="side folded" aria-label="회원사">
        <button type="button" className="iconbtn" aria-label="회원사 목록 펼치기" title="회원사 목록 펼치기" onClick={() => setFolded(false)}><Fold flip /></button>
        <span className="side-v">{selected?.name ?? "회원사"}</span>
      </aside>
    );
  }
  const key = squash(q);
  const shown = (companies ?? []).filter((c) => !key || squash(c.name).includes(key));
  return (
    <aside className="side" aria-label="회원사">
      <div className="side-top">
        <h2>회원사{companies && <span>{companies.length}</span>}</h2>
        {active && (
          <button type="button" className="iconbtn" aria-label="회원사 추가" title="회원사 추가" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        )}
        <button type="button" className="iconbtn" aria-label="회원사 목록 접기" title="회원사 목록 접기" onClick={() => setFolded(true)}><Fold /></button>
      </div>
      {active && adding && (
        <form className="side-add" onSubmit={add} onKeyDown={(e) => { if (e.key === "Escape") setAdding(false); }}>
          <input type="text" autoFocus value={name} maxLength={100} placeholder="새 회원사명" aria-label="새 회원사명" onChange={(e) => setName(e.target.value)} />
          <button className="btn" type="submit" disabled={busy || !name.trim()}>추가</button>
        </form>
      )}
      {active && (
        <div className="side-search">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input type="search" value={q} placeholder="회원사 검색" aria-label="회원사 검색" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) open(shown[0].id); }} />
        </div>
      )}
      <ul className="side-list" ref={list}>
        {shown.map((c) => (
          <li key={c.id}>
            <button type="button" title={c.name} aria-current={c.id === selId ? "true" : undefined} onClick={() => open(c.id)}>{c.name}</button>
          </li>
        ))}
      </ul>
      {(!active || !companies || !shown.length) && (
        <div className="side-msg">
          {!ready ? "불러오는 중…"
            : authError ? authError
            : !email ? <>회원사 자료는 로그인 후 볼 수 있습니다.<Link className="btn" href="/login">로그인</Link></>
            : !active ? <>담당자 승인이 필요합니다.<Link className="btn ghost" href="/login">확인하기</Link></>
            : companiesError ? <>{companiesError}<button type="button" className="btn ghost" onClick={() => void reloadCompanies()}>다시 불러오기</button></>
            : !companies ? "불러오는 중…"
            : companies.length ? "찾는 회원사가 없습니다."
            : "등록된 회원사가 없습니다. 위 + 버튼으로 추가하거나 급여내역 엑셀을 올려 주세요."}
        </div>
      )}
    </aside>
  );
}

const Fold = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={flip ? { transform: "scaleX(-1)" } : undefined}><path d="m11 17-5-5 5-5M18 17l-5-5 5-5" /></svg>
);
