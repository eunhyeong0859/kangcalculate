"use client";

import { useEffect, useMemo, useState } from "react";
import type { PayrollEntry } from "@/lib/payroll/latest";
import { filterByName, isShown, periodLabel } from "@/lib/payroll/view";
import { useApp } from "../app/AppProvider";
import { Ico } from "../ui";
import ColumnSettings, { type ColumnView } from "./ColumnSettings";
import PayrollTable from "./PayrollTable";
import PayrollWarnings from "./PayrollWarnings";
import type { PayrollFiles } from "./usePayrollFiles";

// 급여내역 엑셀 미리보기: 회원사·귀속연월 선택 → 그 엑셀의 표 하나. 서로 다른 회원사의 항목을 한 표로 합치지 않는다.

const companyOf = (e: PayrollEntry) => e.sheet.meta.company || "회원사명 없음";

export default function PayrollExcelSection({ payroll }: { payroll: PayrollFiles }) {
  const { entries } = payroll;
  const [selId, setSelId] = useState<string | null>(null);
  const { askPin } = useApp();
  const [view, setView] = useState<Omit<ColumnView, "overrides">>({ onlyUsed: true, showZero: false });
  const [showRrn, setShowRrn] = useState(false);
  const [query, setQuery] = useState("");
  const [full, setFull] = useState(false);
  // 열별 직접 표시/숨김 (엑셀마다 따로)
  const [overrides, setOverrides] = useState<Record<string, Record<number, boolean>>>({});

  // 선택: 고른 것이 사라졌거나(새 버전으로 바뀜) 아직 없으면 가장 최근에 올린 것
  const sel = entries.find((e) => e.id === selId) ?? [...entries].sort((a, b) => b.seq - a.seq)[0];
  const companies = useMemo(() => [...new Set(entries.map(companyOf))], [entries]);
  const sameCompany = sel ? entries.filter((e) => companyOf(e) === companyOf(sel)).sort((a, b) => (b.sheet.meta.period > a.sheet.meta.period ? 1 : -1)) : [];

  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setFull(false); };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [full]);

  if (!sel) return null;
  const sheet = sel.sheet;
  const { onlyUsed, showZero } = view;
  const ov = overrides[sel.id] ?? {};
  const visibleCols = sheet.columns.filter((c) => isShown(c, onlyUsed, ov)).map((c) => c.col);
  const usedCount = sheet.columns.filter((c) => c.used || c.total).length;
  const q = query.trim();
  const rows = filterByName(sheet.rows, sheet.columns, query);

  return (
    <section className={"panel pxl" + (full ? " full" : "")} aria-labelledby="h-pxl">
      <div className="pxl-head">
        <h2 id="h-pxl">
          <Ico><rect x="3" y="3" width="18" height="18" rx="2" /><path d="M3 9h18M3 15h18M9 3v18M15 3v18" /></Ico>
          <span className="pxl-co">{companyOf(sel)}</span>
          <span className="pxl-period">{periodLabel(sheet.meta.period)}</span>
          {sheet.meta.payType && <span className="pxl-type">{sheet.meta.payType}</span>}
        </h2>
        <dl className="pxl-stats">
          <div><dt>근로자</dt><dd>{sheet.rows.length}명</dd></div>
          <div><dt>표시 열</dt><dd>{visibleCols.length} / {sheet.sourceColumnCount}</dd></div>
          <div><dt>사용 항목</dt><dd>{usedCount}열</dd></div>
          {sheet.meta.writtenAt && <div><dt>작성일</dt><dd>{sheet.meta.writtenAt}</dd></div>}
        </dl>
        <div className="pxl-pick">
          {companies.length > 1 && (
            <label>
              <span className="sr-only">회원사</span>
              <select
                value={companyOf(sel)}
                onChange={(e) => {
                  const next = entries.filter((x) => companyOf(x) === e.target.value).sort((a, b) => b.seq - a.seq)[0];
                  if (next) setSelId(next.id);
                }}
              >
                {companies.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </label>
          )}
          {sameCompany.length > 1 && (
            <label>
              <span className="sr-only">귀속연월·급여 유형</span>
              <select value={sel.id} onChange={(e) => setSelId(e.target.value)}>
                {sameCompany.map((x) => (
                  <option key={x.id} value={x.id}>
                    {periodLabel(x.sheet.meta.period)}{x.sheet.meta.payType ? ` · ${x.sheet.meta.payType}` : ""}{x.sheet.sheetName && sameCompany.filter((y) => y.sheet.meta.period === x.sheet.meta.period && y.sheet.meta.payType === x.sheet.meta.payType).length > 1 ? ` · ${x.sheet.sheetName}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div className="pxl-bar">
        <ColumnSettings
          columns={sheet.columns}
          value={{ ...view, overrides: ov }}
          onChange={({ overrides: o, ...v }) => { setView(v); setOverrides((p) => ({ ...p, [sel.id]: o })); }}
        />
        <button type="button" className="btn ghost" aria-pressed={showRrn} onClick={async () => setShowRrn(!showRrn && !!(await askPin()))}>
          {showRrn ? "주민번호 가리기" : "주민번호 보기"}
        </button>
        <input type="search" className="pxl-search" placeholder="근로자명 검색" aria-label="근로자명 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="button" className="btn ghost" aria-pressed={full} onClick={() => setFull((f) => !f)}>
          {full ? "전체화면 닫기" : "전체화면"}
        </button>
      </div>

      <PayrollWarnings sheet={sheet} />

      <div className="pxl-scroll" tabIndex={0} aria-label={`${companyOf(sel)} ${periodLabel(sheet.meta.period)} 급여내역 표`}>
        <PayrollTable
          key={sel.id}
          sheet={sheet}
          visibleCols={visibleCols}
          rows={rows}
          options={{ showZero, showRrn, date1904: sheet.date1904 }}
          footLabel={q ? "합계(전체)" : "합계"}
        />
      </div>
      <p className="hint pxl-foot">
        {sheet.fileName} · {sheet.sheetName}
        {sheet.skippedRows > 0 && ` · 성명이 없는 빈 행 ${sheet.skippedRows}개 제외`}
        {sheet.totalsRow && sheet.checks.length === 0 && " · 엑셀 합계행과 근로자별 합산 일치"}
        {" · 여기서 연 파일은 이 브라우저 안에서만 읽습니다. 저장하려면 오른쪽 아래 + 버튼으로 올려 주세요."}
      </p>
    </section>
  );
}
