"use client";

import { useEffect, useState } from "react";
import { dbErrorText } from "@/lib/errors";
import { fmt } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { CopyButton, Ico } from "./ui";

interface Hit {
  id: string;
  created_at: string;
  company_name: string | null;
  employee_name: string;
  settlement_year: number;
  hire_date: string | null;
  loss_date: string | null;
  total_pay: number;
  months_worked: number | null;
}

// 날짜(YYYY-MM-DD)는 그대로, 저장 시각은 이 컴퓨터 시간대의 날짜로
const day = (iso: string | null) => {
  if (!iso) return "–";
  if (iso.length <= 10) return iso.replace(/-/g, ".");
  const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
};
const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

// 보험료 합산기에서 '보수총액 기억하기'로 남긴 퇴직정산 보수총액 목록 (회사명·이름으로 거르고, X로 지운다)
export default function RetireSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [msg, setMsg] = useState("불러오는 중…");
  const [busy, setBusy] = useState<string | null>(null);

  // 목록 받기: 처음 열 때와 '새로고침'
  function load(alive: () => boolean = () => true) {
    createClient().rpc("list_retirement_settlements").then(({ data, error }) => {
      if (!alive()) return;
      if (error) { setHits([]); setMsg(dbErrorText(error, "목록을 불러오지 못했습니다.")); return; }
      setHits((data ?? []) as Hit[]);
      setMsg("");
    });
  }
  useEffect(() => {
    let on = true;
    load(() => on);
    return () => { on = false; };
  }, []);

  async function remove(h: Hit) {
    setBusy(h.id);
    const { error } = await createClient().rpc("delete_retirement_settlement", { p_id: h.id });
    setBusy(null);
    if (error) { setMsg(dbErrorText(error, "지우지 못했습니다.")); return; }
    setHits((p) => (p ?? []).filter((x) => x.id !== h.id));
    setMsg(`${h.employee_name}님의 보수총액을 지웠습니다.`);
  }

  const key = squash(q);
  const shown = (hits ?? []).filter((h) => !key || squash(`${h.company_name ?? ""}${h.employee_name}`).includes(key));

  return (
    <section className="panel" aria-labelledby="h-find">
      <div className="ph">
        <h2 id="h-find">
          <Ico><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Ico>
          퇴직정산 보수총액 찾기
        </h2>
        <button className="btn ghost" type="button" onClick={() => { setMsg("불러오는 중…"); load(); }}>새로고침</button>
      </div>
      <p className="hint">급여명세서 보험료 합산기에서 &lsquo;보수총액 기억하기&rsquo;를 누른 퇴직정산이 최근 것부터 보입니다. 회사명이나 이름 일부로 거를 수 있습니다.</p>
      <div className="add-row" role="search">
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 홍길동, ○○의원" aria-label="회사명 또는 이름으로 거르기" maxLength={50} />
      </div>
      <p className="hint save-msg" role="status">
        {msg || (hits && (hits.length ? (key ? `${shown.length}건 / 전체 ${hits.length}건` : `${hits.length}건`) : "아직 기억한 보수총액이 없습니다."))}
      </p>
      {shown.length > 0 && (
        <ul className="found">
          {shown.map((h) => (
            <li key={h.id}>
              <div className="found-top">
                <span className="found-who">
                  <span className="found-co">{h.company_name || "회사명 없음"}</span>
                  <strong>{h.employee_name}</strong>
                </span>
                <span className="hint">{h.settlement_year}년 퇴직정산</span>
                <button className="x" type="button" disabled={busy === h.id} aria-label={`${h.company_name ?? ""} ${h.employee_name} 보수총액 지우기`} onClick={() => remove(h)}>×</button>
              </div>
              <div className="found-pay">
                <span className="k">보수총액</span>
                <span className="v">{fmt(h.total_pay)}<small> 원</small></span>
                <CopyButton className="btn ghost" aria-label={`${h.employee_name} 보수총액 복사`} getText={() => String(h.total_pay)} />
              </div>
              <p className="hint">
                입사 {day(h.hire_date)} · 상실 {day(h.loss_date)}
                {h.months_worked != null ? ` · ${h.months_worked}개월` : ""} · 기억 {day(h.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
