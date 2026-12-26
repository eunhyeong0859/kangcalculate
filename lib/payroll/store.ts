// 급여내역을 Supabase에 저장하는 모양으로 바꾸고 되돌린다.
// 원본 열·헤더·값은 그대로 두되, 주민번호는 가려서 넣는다(전체 번호는 근로자명부 쪽에 따로 저장).

import { maskRrn, formatDate, rrnText } from "./display.ts";
import { norm } from "./analyze.ts";
import type { PayrollColumn, PayrollRow, PayrollSheet, RawCell } from "./types.ts";

// 셀 = [값, 서식 번호, 표시(1 수식, 2 결과 없음, 4 오류)] — 뒤쪽 0은 생략
type StoredCell = [RawCell["value"], number?, number?];
interface StoredRow { r: number; c: Record<string, StoredCell> }
export interface StoredSheet extends Omit<PayrollSheet, "rows" | "totalsRow"> {
  v: 1;
  fmts: [string, number][];
  rows: StoredRow[];
  totalsRow: StoredRow | null;
}

export function encodeSheet(sheet: PayrollSheet): StoredSheet {
  const fmts: [string, number][] = [["General", 0]];
  const idx = new Map<string, number>([["General|0", 0]]);
  const rrnCols = new Set(sheet.columns.filter((c) => c.role === "rrn").map((c) => c.col));
  const row = (r: PayrollRow): StoredRow => {
    const c: StoredRow["c"] = {};
    for (const [col, x] of Object.entries(r.cells)) {
      if (!x || (x.value == null && !x.formula)) continue;
      const k = `${x.numFmt}|${x.numFmtId}`;
      let f = idx.get(k);
      if (f == null) { f = fmts.length; fmts.push([x.numFmt, x.numFmtId]); idx.set(k, f); }
      const flags = (x.formula ? 1 : 0) | (x.hasValue ? 0 : 2) | (x.error ? 4 : 0);
      const value = rrnCols.has(+col) && x.value != null ? maskRrn(rrnText(x.value)) : x.value;
      c[col] = flags ? [value, f, flags] : f ? [value, f] : [value];
    }
    return { r: r.excelRow, c };
  };
  const { rows, totalsRow, ...rest } = sheet;
  return { v: 1, ...rest, fmts, rows: rows.map(row), totalsRow: totalsRow && row(totalsRow) };
}

export function decodeSheet(s: StoredSheet): PayrollSheet {
  const { v: _v, fmts, rows, totalsRow, ...rest } = s;
  void _v;
  const row = (r: StoredRow): PayrollRow => ({
    excelRow: r.r,
    cells: Object.fromEntries(Object.entries(r.c).map(([col, [value, f = 0, flags = 0]]) => [
      col,
      { value, formula: !!(flags & 1), hasValue: !(flags & 2), numFmt: fmts[f][0], numFmtId: fmts[f][1], ...(flags & 4 ? { error: true } : {}) },
    ])),
  });
  return { ...rest, rows: rows.map(row), totalsRow: totalsRow && row(totalsRow) };
}

/** 파일 이름과 상관없이 내용이 같은지 견줄 값 */
export async function sheetHash(s: StoredSheet): Promise<string> {
  const text = JSON.stringify([s.columns.map((c) => [c.path, c.label, c.sub]), s.rows, s.totalsRow]);
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ── 근로자별 요약(계산기 연동·명부 등록용)
export interface PayItem { p: string; l: string; v: number }
export interface PayrollLine {
  row: number;
  name: string;
  rrn: string;
  hire: string;
  leave: string;
  gross: number | null;
  health: number | null;
  ltc: number | null;
  items: PayItem[];
}

const GROSS = ["지급합계", "지급총액", "급여총액", "급여합계", "총지급액", "지급액합계", "지급계"];
const HEALTH = ["건강보험", "건강보험료"];
const LTC = ["장기요양보험", "장기요양보험료", "장기요양", "요양보험", "요양보험료"];
const EMPLOYER_RE = /사업주|회사부담|사용자부담|기관부담/;
const DEDUCT_RE = /공제|보험|세금/;

export function keyColumns(sheet: PayrollSheet) {
  const pick = (names: string[]): PayrollColumn | undefined => {
    const hits = sheet.columns.filter((c) => c.kind === "number" && !EMPLOYER_RE.test(norm(c.path.join(""))));
    for (const n of names) {
      const same = hits.filter((c) => norm(c.label) === n);
      // 같은 이름의 열이 둘이면 값이 있는 쪽
      if (same.length) return same.find((c) => c.used) ?? same[0];
    }
    return undefined;
  };
  const date = (re: RegExp) => sheet.columns.find((c) => re.test(norm(c.label + c.sub)) && c.kind === "date");
  return {
    name: sheet.columns.find((c) => c.role === "name"),
    rrn: sheet.columns.find((c) => c.role === "rrn"),
    hire: date(/입사/),
    leave: date(/퇴사|퇴직일|최종근로일/),
    gross: pick(GROSS),
    health: pick(HEALTH),
    ltc: pick(LTC),
  };
}

export function sheetLines(sheet: PayrollSheet): PayrollLine[] {
  const k = keyColumns(sheet);
  const num = (r: PayrollRow, c?: PayrollColumn) => {
    const x = c && r.cells[c.col];
    if (!c || (x?.formula && !x.hasValue)) return null;
    return typeof x?.value === "number" ? x.value : 0;
  };
  const day = (r: PayrollRow, c?: PayrollColumn) => {
    const x = c && r.cells[c.col];
    const t = x ? formatDate(x, sheet.date1904) : "";
    const d = /^\d{4}-\d{2}-\d{2}$/.test(t) ? new Date(t + "T00:00:00Z") : null;
    return d && !isNaN(+d) && d.toISOString().slice(0, 10) === t ? t : "";
  };
  const itemCols = sheet.columns.filter((c) => c.role === "amount" && !DEDUCT_RE.test(norm(c.path.join(""))) && !EMPLOYER_RE.test(norm(c.path.join(""))));
  return sheet.rows.map((r) => {
    const rrn = k.rrn ? rrnText(r.cells[k.rrn.col]?.value) : "";
    return {
      row: r.excelRow,
      name: String(r.cells[k.name!.col]?.value ?? "").trim(),
      rrn: /^\d{6}-\d{7}$/.test(rrn) ? rrn : "",
      hire: day(r, k.hire),
      leave: day(r, k.leave),
      gross: num(r, k.gross),
      health: num(r, k.health),
      ltc: num(r, k.ltc),
      items: itemCols.flatMap((c) => {
        const v = r.cells[c.col]?.value;
        return typeof v === "number" && v !== 0 ? [{ p: c.path.join(" › "), l: c.label, v }] : [];
      }),
    };
  });
}

/** 담당자가 따로 확인하지 않아도 되는 정상 자료인지: 합계 일치, 계산 안 된 수식 없음, 지급합계 열 있음 */
export function sheetProblems(sheet: PayrollSheet): string[] {
  const out: string[] = [];
  if (sheet.checks.length) out.push(`합계 불일치 ${sheet.checks.length}개 항목`);
  const un = sheet.columns.reduce((n, c) => n + c.uncomputed, 0);
  if (un) out.push(`계산 결과가 없는 수식 ${un}칸`);
  if (!sheet.totalsRow) out.push("합계행 없음");
  if (!keyColumns(sheet).gross) out.push("지급합계 열 없음");
  return out;
}
