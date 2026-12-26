// 급여내역 표의 정렬·필터·열 표시 규칙. 원본 자료는 바꾸지 않고 보여 줄 순서와 대상만 고른다.

import { displayCell, type DisplayOptions } from "./display.ts";
import { cellHasData, norm } from "./analyze.ts";
import type { PayrollColumn, PayrollRow, RawCell } from "./types.ts";

export interface Sort { col: number; dir: 1 | -1 }

/** 빈칸은 방향과 상관없이 맨 뒤로 */
export function sortRows(rows: PayrollRow[], sort: Sort, col: PayrollColumn, opt: DisplayOptions): PayrollRow[] {
  const val = (r: PayrollRow) => {
    const c = r.cells[sort.col];
    if (!c || c.value == null || c.value === "") return null;
    return typeof c.value === "number" && col.kind === "number" ? c.value : displayCell(c, col, opt).text || null;
  };
  return rows.map((r) => ({ r, v: val(r) })).sort((a, b) => {
    if (a.v == null || b.v == null) return a.v === b.v ? 0 : a.v == null ? 1 : -1;
    const d = typeof a.v === "number" && typeof b.v === "number" ? a.v - b.v : String(a.v).localeCompare(String(b.v), "ko", { numeric: true });
    return d * sort.dir;
  }).map((x) => x.r);
}

/** 글자는 포함 여부, 금액은 >1000 · <=0 · =0 같은 비교도 된다 */
export function matchFilter(c: RawCell | undefined, text: string, query: string): boolean {
  const q = query.trim();
  const m = /^(>=|<=|>|<|=)\s*(-?[\d,]+(?:\.\d+)?)$/.exec(q);
  if (m) {
    const n = Number(m[2].replace(/,/g, ""));
    const v = typeof c?.value === "number" ? c.value : cellHasData(c) ? NaN : 0;
    return m[1] === ">" ? v > n : m[1] === "<" ? v < n : m[1] === ">=" ? v >= n : m[1] === "<=" ? v <= n : v === n;
  }
  const plain = (s: string) => norm(s).replace(/,/g, "").toLowerCase();
  return plain(text).includes(plain(q));
}

export type ColumnOverrides = Record<number, boolean>;
export const autoShown = (c: PayrollColumn, onlyUsed: boolean) => !onlyUsed || c.used || c.total;
export const isShown = (c: PayrollColumn, onlyUsed: boolean, ov: ColumnOverrides) => ov[c.col] ?? autoShown(c, onlyUsed);
export const filterByName = (rows: PayrollRow[], columns: PayrollColumn[], query: string) => {
  const q = norm(query), col = columns.find((c) => c.role === "name")?.col;
  return q && col != null ? rows.filter((r) => norm(String(r.cells[col]?.value ?? "")).includes(q)) : rows;
};
export const periodLabel = (p: string) => (p ? `${p.slice(0, 4)}년 ${+p.slice(5)}월` : "귀속연월 모름");
