"use client";

import { useMemo, useState } from "react";
import { listEmployees, listLines, type Company } from "@/lib/data";
import { fmt, signed } from "@/lib/format";
import { downloadXlsx } from "@/lib/payroll/export";
import { DEFAULT_NONTAX } from "@/lib/payroll/link";
import { yearEndRows, yearEndSum, yearEndXlsx } from "@/lib/payroll/yearEnd";
import { useLoad } from "@/lib/useLoad";
import { useStored } from "@/lib/useStored";
import { useApp } from "../app/AppProvider";
import { Ico } from "../ui";
import NontaxEditor from "./NontaxEditor";

const tone = (n: number) => (n > 0 ? "n t-pay" : n < 0 ? "n t-refund" : "n");

// 연말정산: 회원사와 연도를 고르면 재직자 전원을 한 표로 계산한다
export default function YearEnd({ company }: { company: Company }) {
  const { dataVersion } = useApp();
  const [nontax, setNontax] = useStored<string[]>("nontax", DEFAULT_NONTAX);
  const q = useLoad(`${company.id}:${dataVersion}`, async () => {
    const [lines, employees] = await Promise.all([listLines(company.id), listEmployees(company.id)]);
    return { lines, employees };
  });
  const [yearSel, setYear] = useState<number | null>(null);
  const years = useMemo(() => [...new Set((q.data?.lines ?? []).map((l) => +l.period.slice(0, 4)))].sort((a, b) => b - a), [q.data]);
  const year = yearSel && years.includes(yearSel) ? yearSel : years[0] ?? 0;
  const rows = useMemo(() => (q.data && year ? yearEndRows(q.data.employees, q.data.lines, year, nontax) : []), [q.data, year, nontax]);
  const held = rows.filter((r) => r.problem).length;
  const done = rows.length - held;
  const left = q.data?.employees.filter((e) => e.leave_date?.startsWith(`${year}-`)).length ?? 0;
  const sum = (k: Parameters<typeof yearEndSum>[1]) => yearEndSum(rows, k);

  return (
    <section className="panel" aria-labelledby="h-ye">
      <div className="ph">
        <h2 id="h-ye"><Ico><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M3 9h18M8 2v4M16 2v4" /></Ico>{company.name} 건강보험료 연말정산</h2>
        <button type="button" className="btn" disabled={!done} onClick={() => downloadXlsx(yearEndXlsx(rows, company.name, year), `${company.name}_${year}년_건강보험료 연말정산.xlsx`)}>엑셀 다운로드</button>
      </div>
      {q.error ? <p className="err" role="alert">{q.error}</p> : !q.data ? <p className="hint">불러오는 중…</p> : !years.length ? (
        <p className="hint">저장된 급여내역이 없습니다. 오른쪽 아래 + 버튼으로 급여내역을 올려 주세요.</p>
      ) : (
        <>
          <div className="ye-top">
            <label className="fld">정산년도
              <select value={year} onChange={(e) => setYear(+e.target.value)}>{years.map((y) => <option key={y} value={y}>{y}년</option>)}</select>
            </label>
            <p className="hint">12월 31일이 지나서도 재직 중인 근로자 {rows.length}명 · 계산 {done}명{left > 0 && <> · {year}년 퇴사자 {left}명은 퇴직정산에서 계산하세요</>}</p>
          </div>
          <NontaxEditor value={nontax} onChange={setNontax} />
          {held > 0 && <p className="lack"><strong>{held}명은 계산하지 않았습니다.</strong> {year}년에 근무한 달부터 12월까지 급여내역이 모두 있어야 합니다. 오른쪽 아래 + 버튼으로 빠진 달을 올려 주세요.</p>}
          <div className="sheet ye-scroll" tabIndex={0} role="region" aria-label="연말정산 표">
            <table className="grid-table ye">
              <thead>
                <tr><th rowSpan={2}>순번</th><th rowSpan={2}>성명</th><th rowSpan={2}>입사일</th><th rowSpan={2}>보수총액</th><th rowSpan={2}>근무월수</th><th colSpan={3}>건강보험</th><th colSpan={3}>장기요양</th></tr>
                <tr>{["건강보험", "장기요양"].flatMap((t) => ["납부액", "확정액", "정산액"].map((h) => <th key={t + h}>{h}</th>))}</tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id}>
                    <td className="c muted">{i + 1}</td><td><strong>{r.name}</strong></td><td className="c">{r.hired || "–"}</td>
                    {r.problem ? <td className="why" colSpan={8}>{r.problem}</td> : (
                      <>
                        <td className="n">{fmt(r.total)}</td><td className="n">{r.months}</td>
                        <td className="n">{fmt(r.paidHealth)}</td><td className="n">{fmt(r.dueHealth)}</td><td className={tone(r.health)}>{signed(r.health)}</td>
                        <td className="n">{fmt(r.paidLtc)}</td><td className="n">{fmt(r.dueLtc)}</td><td className={tone(r.ltc)}>{signed(r.ltc)}</td>
                      </>
                    )}
                  </tr>
                ))}
                {!rows.length && <tr><td colSpan={11} className="empty-state">{year}년 연말정산 대상 근로자가 없습니다.</td></tr>}
              </tbody>
              {done > 0 && (
                <tfoot><tr>
                  <td></td><td>합계</td><td></td><td className="n">{fmt(sum("total"))}</td><td></td>
                  <td className="n">{fmt(sum("paidHealth"))}</td><td className="n">{fmt(sum("dueHealth"))}</td><td className={tone(sum("health"))}>{signed(sum("health"))}</td>
                  <td className="n">{fmt(sum("paidLtc"))}</td><td className="n">{fmt(sum("dueLtc"))}</td><td className={tone(sum("ltc"))}>{signed(sum("ltc"))}</td>
                </tr></tfoot>
              )}
            </table>
          </div>
          <p className="hint">정산액은 +면 추가 납부, -면 환급입니다. 근로자 부담분 기준이며 공단 모의계산과 같은 방식입니다.</p>
        </>
      )}
    </section>
  );
}
