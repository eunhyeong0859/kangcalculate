"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { errText, listLatest, listVersions, loadSheet, rowEmployees, updatePayroll, type PayrollMetaRow } from "@/lib/data";
import { downloadXlsx, payrollXlsx } from "@/lib/payroll/export";
import { decodeSheet } from "@/lib/payroll/store";
import type { PayrollSheet } from "@/lib/payroll/types";
import { filterByName, isShown, periodLabel, type ColumnOverrides } from "@/lib/payroll/view";
import { useLoad } from "@/lib/useLoad";
import { useStored } from "@/lib/useStored";
import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import ColumnSettings from "./ColumnSettings";
import PayrollTable, { type SelectionInfo } from "./PayrollTable";
import PayrollWarnings from "./PayrollWarnings";

export default function PayrollView() {
  const gate = useCompanyGate();
  const { selected } = useApp();
  return gate ?? <CompanyPayroll key={selected!.id} />;
}

const won = (n: number) => n.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const typeLabel = (t: string) => t || "유형 없음";
const Arrow = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

// 회원사 하나의 월 급여내역: 귀속연월·유형을 고르면 그 달의 표를 화면 가득 보여 준다
function CompanyPayroll() {
  const { selected, dataVersion, bumpData, notify, rrns, showRrns, hideRrns, setUploadOpen } = useApp();
  const company = selected!;
  const router = useRouter();
  const params = useSearchParams();
  const index = useLoad(`${company.id}:${dataVersion}`, () => listLatest({ company: company.id }));

  // 주소의 귀속연월·유형 → 없으면 검증된 자료 중 가장 최근 달
  const list = index.data;
  const fallback = list?.find((x) => x.verified) ?? list?.[0];
  const wanted = params.get("period");
  const period = list?.some((x) => x.period === wanted) ? wanted! : fallback?.period ?? "";
  // 유형은 인원이 많은 것부터 (기본으로 보이는 것도 이 순서)
  const types = (list?.filter((x) => x.period === period) ?? []).sort((a, b) => b.employee_count - a.employee_count);
  const cur = types.find((x) => x.pay_type === params.get("type")) ?? types.find((x) => x.verified) ?? types[0];
  const periods = useMemo(() => [...new Set((list ?? []).map((x) => x.period))], [list]);
  const at = periods.indexOf(period);

  const versions = useLoad(cur ? `${cur.id}:${dataVersion}` : null, () => listVersions(company.id, cur!.period, cur!.pay_type));
  const wantedVer = params.get("ver");
  const meta: PayrollMetaRow | undefined = versions.data?.find((v) => String(v.version) === wantedVer) ?? cur;
  const sheetQ = useLoad(meta ? meta.id : null, async () => ({ sheet: decodeSheet(await loadSheet(meta!.id)), people: await rowEmployees(meta!.id) }));

  function go(p: string, type?: string, ver?: number) {
    const q = new URLSearchParams({ period: p });
    if (type) q.set("type", type);
    if (ver) q.set("ver", String(ver));
    router.replace(`/payroll/${company.id}?${q}`, { scroll: false });
  }
  async function change(patch: { verified?: boolean; deleted_at?: string | null }, done: string, undo?: () => void) {
    try { await updatePayroll(meta!.id, patch); bumpData(); notify(done, { undo }); } catch (e) { notify(errText(e), { bad: true }); }
  }
  function remove() {
    const id = meta!.id;
    void change({ deleted_at: new Date().toISOString() }, `${periodLabel(period)} v${meta!.version}을 삭제했습니다.`, () => {
      updatePayroll(id, { deleted_at: null }).then(bumpData, (e) => notify(errText(e), { bad: true }));
    });
  }

  const [query, setQuery] = useState("");
  const [filterRow, setFilterRow] = useState(false);
  const [onlyUsed, setOnlyUsed] = useStored<boolean>("pay-only-used", true);
  const [showZero, setShowZero] = useStored<boolean>("pay-show-zero", false);
  const [overrides, setOverrides] = useState<{ id: string; ov: ColumnOverrides }>({ id: "", ov: {} });
  const [sel, setSel] = useState<SelectionInfo | null>(null);

  // 주민번호 보기를 켜면 저장된(가려진) 값 자리에 명부의 전체 번호를 넣는다
  const loaded = sheetQ.data;
  const sheet = useMemo<PayrollSheet | null>(() => {
    if (!loaded) return null;
    const col = loaded.sheet.columns.find((c) => c.role === "rrn")?.col;
    if (!rrns || col == null) return loaded.sheet;
    return {
      ...loaded.sheet,
      rows: loaded.sheet.rows.map((r) => {
        const full = rrns.get(loaded.people.get(r.excelRow) ?? "");
        return full ? { ...r, cells: { ...r.cells, [col]: { value: full, formula: false, hasValue: true, numFmt: "@", numFmtId: 49 } } } : r;
      }),
    };
  }, [loaded, rrns]);
  const metaId = meta?.id, date1904 = sheet?.date1904;
  const ov = useMemo(() => (overrides.id === metaId ? overrides.ov : {}), [overrides, metaId]);
  const visibleCols = useMemo(() => sheet?.columns.filter((c) => isShown(c, onlyUsed, ov)).map((c) => c.col) ?? [], [sheet, onlyUsed, ov]);
  const rows = useMemo(() => (sheet ? filterByName(sheet.rows, sheet.columns, query) : []), [sheet, query]);
  const options = useMemo(() => ({ showZero, showRrn: !!rrns, date1904 }), [showZero, rrns, date1904]);

  const [y, m] = period.split("-");
  const download = () => downloadXlsx(
    payrollXlsx(sheet!, visibleCols, sheet!.rows, { company: company.name, showRrn: !!rrns }),
    `${[company.name, `${y}년 ${+m}월`, meta!.pay_type, "급여내역"].filter(Boolean).join("_")}_v${meta!.version}.xlsx`,
  );
  const hasRrn = sheet?.columns.some((c) => c.role === "rrn");

  return (
    <main className="pv">
      <div className="pv-bar">
        <h1 title={company.name}>{company.name}</h1>
        {period && (
          <>
            <div className="stepper">
              <button type="button" className="iconbtn" aria-label="이전 월" title="이전 월" disabled={at < 0 || at >= periods.length - 1} onClick={() => go(periods[at + 1], cur?.pay_type)}><Arrow d="m15 6-6 6 6 6" /></button>
              <select aria-label="귀속연월" value={period} onChange={(e) => go(e.target.value, cur?.pay_type)}>
                {[...new Set(periods.map((p) => p.slice(0, 4)))].map((yy) => (
                  <optgroup key={yy} label={`${yy}년`}>
                    {periods.filter((p) => p.startsWith(yy)).map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}
                  </optgroup>
                ))}
              </select>
              <button type="button" className="iconbtn" aria-label="다음 월" title="다음 월" disabled={at <= 0} onClick={() => go(periods[at - 1], cur?.pay_type)}><Arrow d="m9 6 6 6-6 6" /></button>
            </div>
            <div className="seg" role="radiogroup" aria-label="급여유형">
              {types.map((t) => <label key={t.id}><input type="radio" name="paytype" checked={t.id === cur?.id} onChange={() => go(period, t.pay_type)} />{typeLabel(t.pay_type)}</label>)}
            </div>
            <span className="pv-count">근로자 <strong>{meta?.employee_count ?? 0}</strong>명</span>
          </>
        )}
        {sheet && meta && (
          <div className="pv-acts">
            <input type="search" className="pxl-search" placeholder="근로자명 검색" aria-label="근로자명 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="button" className="btn ghost" aria-pressed={filterRow} onClick={() => setFilterRow((f) => !f)}>필터</button>
            {hasRrn && <button type="button" className="btn ghost" aria-pressed={!!rrns} onClick={() => (rrns ? hideRrns() : void showRrns())}>{rrns ? "주민번호 가리기" : "주민번호 보기"}</button>}
            <ColumnSettings columns={sheet.columns} value={{ onlyUsed, showZero, overrides: ov }}
              onChange={(v) => { setOnlyUsed(v.onlyUsed); setShowZero(v.showZero); setOverrides({ id: meta.id, ov: v.overrides }); }} />
            <button type="button" className="btn" onClick={download}>엑셀 다운로드</button>
          </div>
        )}
      </div>

      {index.error || sheetQ.error ? <p className="err" role="alert">{index.error || sheetQ.error}</p> : null}
      {sheet && meta && !meta.verified && (
        <PayrollWarnings sheet={sheet}>
          <span className="warn-act">확인이 끝나지 않은 자료입니다. 내용이 맞으면 확인 완료로 바꿔 주세요.
            <button type="button" className="btn ghost" onClick={() => void change({ verified: true }, "확인 완료로 바꿨습니다.")}>확인 완료</button>
          </span>
        </PayrollWarnings>
      )}

      {list && !list.length ? (
        <div className="blank">
          <h2>등록된 급여내역이 없습니다</h2>
          <p>{company.name}의 월 급여내역 엑셀을 올리면 여기에 표로 보입니다.</p>
          <button type="button" className="btn" onClick={() => setUploadOpen(true)}>월 급여내역 업로드</button>
        </div>
      ) : sheet && meta ? (
        <div className="pxl-scroll fill" tabIndex={0} role="region" aria-label={`${company.name} ${periodLabel(period)} 급여내역 표`}>
          <PayrollTable key={meta.id} sheet={sheet} visibleCols={visibleCols} rows={rows} options={options} footLabel={query.trim() || filterRow ? "합계(전체)" : "합계"}
            filterRow={filterRow} widthKey={company.id} onSelection={setSel} />
        </div>
      ) : !index.error && !sheetQ.error && <p className="hint">불러오는 중…</p>}

      {sheet && meta && (
        <div className="pv-foot">
          <div>
            <span className={"badge" + (meta.verified ? "" : " warn")}>{meta.verified ? "확인 완료" : "확인 필요"}</span>
            {versions.data && versions.data.length > 1 ? (
              <select aria-label="버전" value={meta.version} onChange={(e) => go(period, cur!.pay_type, +e.target.value)}>
                {versions.data.map((v) => <option key={v.id} value={v.version}>v{v.version}{v.id === cur!.id ? " (사용 중)" : ""}</option>)}
              </select>
            ) : <span>v{meta.version}</span>}
            <span className="pv-file" title={meta.file_name}>{meta.file_name}</span>
            <span>표시 {visibleCols.length}/{sheet.sourceColumnCount}열</span>
            <button type="button" className="btn quiet" onClick={remove}>이 버전 삭제</button>
            <Link href="/payroll-status">등록현황</Link>
          </div>
          <div aria-live="polite">
            {sel && sel.cells > 1 ? <>선택 {sel.cells}칸{sel.numbers > 0 && <> · 합계 <strong>{won(sel.sum)}</strong> · 평균 {won(Math.round(sel.sum / sel.numbers))}</>} · Ctrl+C로 복사</>
              : "칸을 끌어 선택하면 합계가 보이고, Ctrl+C로 엑셀에 붙여넣을 수 있습니다."}
          </div>
        </div>
      )}
    </main>
  );
}
