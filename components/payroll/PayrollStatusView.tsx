"use client";

import { useState } from "react";
import { listLatest } from "@/lib/data";
import { useLoad } from "@/lib/useLoad";
import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import StatusGrid from "./StatusGrid";

export default function PayrollStatusView() {
  const gate = useCompanyGate();
  return gate ?? <Status />;
}

// 급여내역 등록현황: 선택한 회원사의 연도별 현황 + 한 해의 모든 회원사 현황
function Status() {
  const { companies, selected, dataVersion } = useApp();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const mine = useLoad(`c:${selected!.id}:${dataVersion}`, () => listLatest({ company: selected!.id }));
  const all = useLoad(`y:${year}:${dataVersion}`, () => listLatest({ year }));
  const years = [...new Set((mine.data ?? []).map((m) => +m.period.slice(0, 4)))].sort((a, b) => b - a);
  return (
    <main>
      <div className="page-head"><h1>급여내역 등록현황</h1></div>
      <section className="block">
        <h2>{selected!.name} · 연도별</h2>
        {mine.error ? <p className="err" role="alert">{mine.error}</p> : !mine.data ? <p className="hint">불러오는 중…</p>
          : years.length ? <StatusGrid head="연도" metas={mine.data} rows={years.map((y) => ({ key: String(y), label: `${y}년`, company: selected!.id, year: y }))} />
          : <p className="hint">등록된 급여내역이 없습니다.</p>}
      </section>
      <section className="block">
        <div className="block-head">
          <h2>전체 회원사</h2>
          <div className="stepper">
            <button type="button" className="iconbtn" aria-label="이전 연도" onClick={() => setYear((y) => y - 1)}>‹</button>
            <strong>{year}년</strong>
            <button type="button" className="iconbtn" aria-label="다음 연도" onClick={() => setYear((y) => y + 1)}>›</button>
          </div>
        </div>
        {all.error ? <p className="err" role="alert">{all.error}</p> : !all.data ? <p className="hint">불러오는 중…</p>
          : <StatusGrid head="회원사" metas={all.data} rows={companies!.map((c) => ({ key: c.id, label: c.name, company: c.id, year, on: c.id === selected!.id }))} />}
      </section>
    </main>
  );
}
