// 건강보험료 연말정산: 12월 31일에도 재직 중인 근로자의 한 해 보수총액과 정산액. 계산식은 lib/nhis.ts를 그대로 쓴다.

import { digits } from "../format.ts";
import { nhisSettle, settleError } from "../nhis.ts";
import { monthOf, monthsBetween, periodsText } from "../period.ts";
import { writeXlsx, type WCell } from "../xlsx/write.ts";
import { retireMonths, type EmployeeLite, type LatestLine } from "./link.ts";

export interface YearEndRow {
  id: string;
  name: string;
  rrn: string;
  /** YYYY-MM-DD */
  hired: string;
  /** 계산하지 못한 이유 (계산했으면 "") */
  problem: string;
  total: number;
  months: number;
  paidHealth: number;
  paidLtc: number;
  dueHealth: number;
  dueLtc: number;
  health: number;
  ltc: number;
}

/** 그해 12월 31일까지 근무하고 그 뒤에도 재직한 사람만. 12월 31일 퇴사자는 퇴직정산 대상이다 */
export const isYearEndTarget = (e: EmployeeLite, year: number) =>
  !(e.leave_date && e.leave_date <= `${year}-12-31`) && !(e.hire_date && e.hire_date > `${year}-12-31`);

export function yearEndRows(employees: EmployeeLite[], lines: LatestLine[], year: number, nontax: string[]): YearEndRow[] {
  const byEmp = new Map<string, LatestLine[]>();
  for (const l of lines) if (l.employee_id) byEmp.set(l.employee_id, [...(byEmp.get(l.employee_id) ?? []), l]);
  return employees.filter((e) => isYearEndTarget(e, year)).map((e): YearEndRow => {
    const months = retireMonths(byEmp.get(e.id) ?? [], year, nontax);
    const paid = months.filter((m) => m.gross != null);
    const row: YearEndRow = {
      id: e.id, name: e.name, rrn: e.rrn_masked, hired: e.hire_date ?? "", problem: "",
      total: paid.reduce((s, m) => s + m.gross! - m.nontax, 0), months: paid.length,
      paidHealth: months.reduce((s, m) => s + (m.health ?? 0), 0), paidLtc: months.reduce((s, m) => s + (m.ltc ?? 0), 0),
      dueHealth: 0, dueLtc: 0, health: 0, ltc: 0,
    };
    const hired = digits(e.hire_date), first = monthOf(hired);
    if (!first) return { ...row, problem: "입사일 없음" };
    // 입사 전 달의 급여가 섞이면 보수총액과 근무월수가 틀어진다
    const early = paid.map((m) => `${year}-${String(m.month).padStart(2, "0")}`).filter((p) => p < first);
    if (early.length) return { ...row, problem: `입사일보다 앞선 ${periodsText(early)} 급여내역이 있음 (입사일 확인)` };
    const holes = monthsBetween(first > `${year}-01` ? first : `${year}-01`, `${year}-12`).filter((p) => !paid.some((m) => m.month === +p.slice(5)));
    if (holes.length) return { ...row, problem: `${periodsText(holes)} 급여내역 없음` };
    const noCol = [months.some((m) => m.health == null) && "건강보험", months.some((m) => m.ltc == null) && "장기요양"].filter(Boolean);
    if (noCol.length) return { ...row, problem: `급여내역에 ${noCol.join("·")} 열이 없는 달이 있음` };
    const input = { retire: false, year, hired, lost: "", total: row.total, months: row.months, paidHealth: row.paidHealth, paidLtc: row.paidLtc };
    const problem = settleError(input);
    if (problem) return { ...row, problem };
    const r = nhisSettle(input);
    return { ...row, dueHealth: r.dueHealth, dueLtc: r.dueLtc, health: r.health, ltc: r.ltc };
  });
}

const NUMS = ["total", "months", "paidHealth", "dueHealth", "health", "paidLtc", "dueLtc", "ltc"] as const;
export const yearEndSum = (rows: YearEndRow[], k: (typeof NUMS)[number]) => rows.reduce((s, r) => s + (r.problem ? 0 : r[k]), 0);

export function yearEndXlsx(rows: YearEndRow[], company: string, year: number): Uint8Array {
  const head = ["순번", "성명", "주민번호", "입사일", "보수총액", "근무월수", "건강 납부액", "건강 확정액", "건강 정산액", "요양 납부액", "요양 확정액", "요양 정산액", "비고"];
  const grid: WCell[][] = [
    [{ v: `${year}년 건강보험료 연말정산`, s: "title" }], [{ v: `회사명: ${company}` }], [{ v: "정산액: + 추가 납부, - 환급" }],
    head.map((v) => ({ v, s: "head" })),
    ...rows.map((r, i): WCell[] => [
      { v: i + 1, s: "cell" }, { v: r.name, s: "cell" }, { v: r.rrn, s: "cell" }, { v: r.hired, s: "cell" },
      ...NUMS.map((k): WCell => ({ v: r.problem ? null : r[k], s: "num" })), { v: r.problem, s: "cell" },
    ]),
    [null, "합계", null, null, ...NUMS.map((k) => (k === "months" ? null : yearEndSum(rows, k))), null].map((v) => ({ v, s: "sum" })),
  ];
  return writeXlsx({ name: `${year}년 연말정산`, rows: grid, widths: [6, 12, 17, 12, 14, 9, 13, 13, 13, 13, 13, 13, 36], freeze: { row: 4, col: 2 } });
}
