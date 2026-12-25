"use client";

import { useEffect, useMemo, useState } from "react";
import { norm } from "@/lib/payroll/analyze";
import type { PayrollEntry } from "@/lib/payroll/latest";
import type { PayrollColumn } from "@/lib/payroll/types";
import { Ico } from "../ui";
import PayrollTable from "./PayrollTable";
import type { PayrollFiles } from "./usePayrollFiles";

// 급여내역 엑셀 미리보기: 회원사·귀속연월 선택 → 그 엑셀의 표 하나. 서로 다른 회원사의 항목을 한 표로 합치지 않는다.

const periodLabel = (p: string) => (p ? `${p.slice(0, 4)}년 ${+p.slice(5)}월` : "귀속연월 모름");
const companyOf = (e: PayrollEntry) => e.sheet.meta.company || "회원사명 없음";

export default function PayrollExcelSection({ payroll }: { payroll: PayrollFiles }) {
  const { entries } = payroll;
  const [selId, setSelId] = useState<string | null>(null);
  const [onlyUsed, setOnlyUsed] = useState(true);
  const [showZero, setShowZero] = useState(false);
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
  const ov = overrides[sel.id] ?? {};
  const autoShown = (c: PayrollColumn) => !onlyUsed || c.used || c.total;
  const isShown = (c: PayrollColumn) => ov[c.col] ?? autoShown(c);
  const visibleCols = sheet.columns.filter(isShown).map((c) => c.col);
  const usedCount = sheet.columns.filter((c) => c.used || c.total).length;
  const q = norm(query);
  const nameCol = sheet.columns.find((c) => c.role === "name")?.col;
  const rows = q && nameCol != null ? sheet.rows.filter((r) => norm(String(r.cells[nameCol]?.value ?? "")).includes(q)) : sheet.rows;
  const uncomputed = sheet.columns.reduce((n, c) => n + c.uncomputed, 0);
  const setOv = (col: number, v: boolean | null) =>
    setOverrides((p) => {
      const cur = { ...(p[sel.id] ?? {}) };
      if (v == null) delete cur[col]; else cur[col] = v;
      return { ...p, [sel.id]: cur };
    });

  // 열 설정 목록: 맨 위 분류별로
  const groups: { name: string; cols: PayrollColumn[] }[] = [];
  for (const c of sheet.columns) {
    const g = c.path[0] ?? c.label;
    const last = groups[groups.length - 1];
    if (last && last.name === g) last.cols.push(c); else groups.push({ name: g, cols: [c] });
  }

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
        <div className="seg" role="radiogroup" aria-label="열 보기">
          <label><input type="radio" name="pxl-cols" checked={onlyUsed} onChange={() => setOnlyUsed(true)} />사용 항목만</label>
          <label><input type="radio" name="pxl-cols" checked={!onlyUsed} onChange={() => setOnlyUsed(false)} />전체 항목</label>
        </div>
        <label className="pxl-chk"><input type="checkbox" checked={showZero} onChange={(e) => setShowZero(e.target.checked)} />0원 표시</label>
        <label className="pxl-chk"><input type="checkbox" checked={showRrn} onChange={(e) => setShowRrn(e.target.checked)} />주민번호 전체</label>
        <input type="search" className="pxl-search" placeholder="근로자명 검색" aria-label="근로자명 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
        <details className="pxl-colset">
          <summary className="btn ghost">열 설정{Object.keys(ov).length ? ` (${Object.keys(ov).length})` : ""}</summary>
          <div className="pxl-colpop">
            <div className="pxl-colpop-top">
              <span className="hint">체크한 열만 보입니다. 회색은 근로자 값이 없는 열입니다.</span>
              <button type="button" className="btn quiet" disabled={!Object.keys(ov).length} onClick={() => setOverrides((p) => ({ ...p, [sel.id]: {} }))}>자동으로 되돌리기</button>
            </div>
            {groups.map((g) => (
              <fieldset key={g.name + g.cols[0].col}>
                <legend>{g.name}</legend>
                {g.cols.map((c) => (
                  <label key={c.col} className={c.used || c.total ? "" : "unused"}>
                    <input type="checkbox" checked={isShown(c)} onChange={(e) => setOv(c.col, e.target.checked === autoShown(c) ? null : e.target.checked)} />
                    {[...c.path.slice(1), c.label].join(" › ")}{c.sub ? ` ${c.sub}` : ""}
                    <small>{c.letter}</small>
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </details>
        <button type="button" className="btn ghost" aria-pressed={full} onClick={() => setFull((f) => !f)}>
          {full ? "전체화면 닫기" : "전체화면"}
        </button>
      </div>

      {(sheet.checks.length > 0 || uncomputed > 0 || !sheet.totalsRow) && (
        <ul className="pxl-warn" role="status">
          {sheet.checks.map((k) => (
            <li key={k.col}>
              확인 필요 · {k.label}: 근로자별 합산 {k.sum.toLocaleString("ko-KR")}원, 엑셀 합계 {k.excel.toLocaleString("ko-KR")}원 (차이 {k.diff > 0 ? "+" : ""}{k.diff.toLocaleString("ko-KR")}원)
            </li>
          ))}
          {uncomputed > 0 && <li>확인 필요 · 수식 계산 결과가 저장되지 않은 칸 {uncomputed}개는 ?로 표시했습니다. 엑셀에서 열어 저장한 뒤 다시 올려 주세요.</li>}
          {!sheet.totalsRow && <li>엑셀에서 합계행을 찾지 못해 합계 대조를 하지 않았습니다.</li>}
        </ul>
      )}

      <div className="pxl-scroll" tabIndex={0} aria-label={`${companyOf(sel)} ${periodLabel(sheet.meta.period)} 급여내역 표`}>
        <PayrollTable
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
        {" · 파일은 이 브라우저 안에서만 읽고 저장하거나 전송하지 않습니다."}
      </p>
    </section>
  );
}
