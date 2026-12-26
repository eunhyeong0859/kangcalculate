// 화면 표시 전용: 원본 값(RawCell)은 바꾸지 않고, 보여 줄 글자만 만든다.

import { isDateFormat, serialToIso } from "../xlsx/numfmt.ts";
import { cellHasData, isYmdNumber } from "./analyze.ts";
import type { PayrollColumn, RawCell } from "./types.ts";

export interface DisplayOptions {
  /** 0원도 0으로 보여 줄지 (기본: 빈칸) */
  showZero: boolean;
  /** 주민번호 뒷자리를 보여 줄지 (기본: 가림) */
  showRrn: boolean;
  date1904?: boolean;
}

export interface Shown {
  text: string;
  negative?: boolean;
  /** 수식 결과가 저장되지 않은 칸 */
  unknown?: boolean;
  title?: string;
}

const won = (n: number) => Math.round(n).toLocaleString("ko-KR");

/** 금액: 천 단위 쉼표, 0은 옵션에 따라 빈칸 */
export function formatAmount(n: number, showZero: boolean): string {
  if (n === 0 || Object.is(n, -0)) return showZero ? "0" : "";
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? won(r) : r.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
}

/** 날짜: YYYY-MM-DD */
export function formatDate(c: RawCell, date1904 = false): string {
  const v = c.value;
  if (typeof v === "number") {
    if (isDateFormat(c.numFmt, c.numFmtId)) return serialToIso(v, date1904) ?? String(v);
    if (isYmdNumber(v)) { const s = String(v); return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`; }
    return String(v);
  }
  if (typeof v === "string") {
    const m = /^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(v.trim());
    return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : v.trim();
  }
  return "";
}

/** 주민번호 뒷자리 가리기: 000000-1****** */
export function maskRrn(s: string): string {
  const t = s.trim();
  const m = /^(\d{6})\s*-?\s*(\d)(\d{6})$/.exec(t);
  if (m) return `${m[1]}-${m[2]}******`;
  return t.replace(/(\d{6}-?\d)\d+/, "$1******");
}

/** 주민번호 셀 → 000000-0000000 (13자리가 아니면 적힌 그대로). 숫자로 저장돼 앞자리 0이 사라진 것도 되살린다 */
export function rrnText(v: RawCell["value"] | undefined): string {
  if (v == null) return "";
  const t = String(v).trim();
  const d = typeof v === "number" ? t.padStart(13, "0") : t.replace(/[\s-]/g, "");
  return /^\d{13}$/.test(d) ? `${d.slice(0, 6)}-${d.slice(6)}` : t;
}

/** 셀 하나의 화면 표시 */
export function displayCell(c: RawCell | undefined, col: PayrollColumn, opt: DisplayOptions): Shown {
  if (!c) return { text: col.total && opt.showZero ? "0" : "" };
  const has = cellHasData(c);
  if (has === "unknown") return { text: "?", unknown: true, title: "엑셀에 수식 계산 결과가 저장되어 있지 않습니다. 엑셀에서 열어 저장한 뒤 다시 올려 주세요." };
  if (c.error) return { text: String(c.value ?? "#오류"), unknown: true };
  // 주요 합계 열은 0원이어도 0으로
  const showZero = opt.showZero || col.total;
  if (!has) {
    if (typeof c.value === "number" && showZero && col.kind === "number") return { text: "0" };
    if (col.total && c.value === 0) return { text: "0" };
    return { text: "" };
  }
  if (col.role === "rrn") { const t = rrnText(c.value); return { text: opt.showRrn ? t : maskRrn(t) }; }
  if (col.kind === "date") return { text: formatDate(c, opt.date1904) };
  if (typeof c.value === "number") {
    if (col.role === "seq" || col.kind === "text") return { text: String(c.value) };
    return { text: formatAmount(c.value, showZero), negative: c.value < 0 };
  }
  const t = String(c.value).trim();
  return { text: t };
}
