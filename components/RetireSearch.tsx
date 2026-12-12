"use client";

import { useState, useSyncExternalStore } from "react";
import { dbErrorText } from "@/lib/errors";
import { fmt } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { CopyButton, Ico } from "./ui";

interface Hit {
  id: string;
  created_at: string;
  employee_name: string;
  settlement_year: number;
  hire_date: string | null;
  loss_date: string | null;
  total_pay: number;
  months_worked: number | null;
}

// 저장된 퇴직정산은 2026-12-12부터 3일마다 한국 시각 자정에 모두 지워진다 (Supabase 예약 작업과 같은 기준)
const RESET_FROM = Date.UTC(2026, 11, 12);
function nextReset(): string {
  const kst = new Date(Date.now() + 9 * 3600_000); // 한국 시각의 날짜
  const today = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate());
  const days = Math.round((today - RESET_FROM) / 86400_000);
  const next = new Date(RESET_FROM + (Math.floor(days / 3) + 1) * 3 * 86400_000);
  return `${next.getUTCMonth() + 1}월 ${next.getUTCDate()}일 0시`;
}

const noop = () => () => {};

// 날짜(YYYY-MM-DD)는 그대로, 저장 시각은 이 컴퓨터 시간대의 날짜로
const day = (iso: string | null) => {
  if (!iso) return "–";
  if (iso.length <= 10) return iso.replace(/-/g, ".");
  const d = new Date(iso), p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}.${p(d.getDate())}`;
};

// 퇴직정산을 마친 직원(명세서의 이름)을 찾아 저장한 보수총액을 본다
export default function RetireSearch() {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // 날짜는 서버에서 미리 그린 화면과 어긋나지 않게 브라우저에서만 계산한다
  const reset = useSyncExternalStore(noop, nextReset, () => "");

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const name = q.trim();
    if (!name) { setHits([]); setMsg("찾을 이름을 입력하세요."); return; }
    setBusy(true);
    setMsg("찾는 중…");
    const { data, error } = await createClient().rpc("search_retirement_settlements", { p_name: name });
    setBusy(false);
    if (error) { setHits([]); setMsg(dbErrorText(error, "찾지 못했습니다.")); return; }
    const rows = (data ?? []) as Hit[];
    setHits(rows);
    setMsg(rows.length ? `${rows.length}건 찾음` : `'${name}' 이름으로 저장된 퇴직정산이 없습니다.`);
  }

  return (
    <section className="panel" aria-labelledby="h-find">
      <div className="ph">
        <h2 id="h-find">
          <Ico><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></Ico>
          퇴직정산 보수총액 찾기
        </h2>
      </div>
      <p className="hint">급여명세서 보험료 합산기에서 퇴직정산을 마친 직원을 명세서의 이름으로 찾습니다. 이름 일부만 쳐도 됩니다.</p>
      <p className="hint">저장된 기록은 3일마다 모두 지워집니다. 다음 초기화: <strong>{reset}</strong></p>
      <form className="add-row" onSubmit={search} role="search">
        <input type="text" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: 홍길동" aria-label="찾을 직원 이름" maxLength={50} />
        <button className="btn" type="submit" disabled={busy}>찾기</button>
      </form>
      <p className="hint save-msg" role="status">{msg}</p>
      {hits.length > 0 && (
        <ul className="found">
          {hits.map((h) => (
            <li key={h.id}>
              <div className="found-top">
                <strong>{h.employee_name}</strong>
                <span className="hint">{h.settlement_year}년 퇴직정산</span>
              </div>
              <div className="found-pay">
                <span className="k">보수총액</span>
                <span className="v">{fmt(h.total_pay)}<small> 원</small></span>
                <CopyButton className="btn ghost" aria-label={`${h.employee_name} 보수총액 복사`} getText={() => String(h.total_pay)} />
              </div>
              <p className="hint">
                입사 {day(h.hire_date)} · 상실 {day(h.loss_date)}
                <br />
                {h.months_worked != null ? `${h.months_worked}개월 · ` : ""}저장 {day(h.created_at)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
