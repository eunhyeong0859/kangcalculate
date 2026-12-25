// 급여내역 엑셀 시트를 분석한다: 회원사·귀속연월, 다단 헤더, 근로자 행, 사용 중인 열, 합계행 대조.
// 행·열 번호나 회원사별 항목명을 고정하지 않고 헤더 글자·서식(병합, 선택 영역의 가운데로, 테두리)과 실제 값으로 찾는다.

import { cellKey, colName, type XCell, type XSheet, type XStyle, type XWorkbook } from "../xlsx/workbook.ts";
import { isDateFormat, isYmdNumberFormat, renderDigitsFormat } from "../xlsx/numfmt.ts";
import type { ColumnKind, ColumnRole, HeaderBlock, PayrollColumn, PayrollMeta, PayrollRow, PayrollSheet, RawCell, TotalCheck } from "./types.ts";

/** 비교용: 공백을 모두 뺀 글자 */
export const norm = (s: string) => s.replace(/\s+/g, "");
/** 표시용: 여러 칸 공백을 한 칸으로 */
export const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

const SEQ_RE = /^(순번|번호|연번|no\.?)$/i;
const NAME_RE = /^(성명|이름|근로자명|사원명|직원명|근로자|성함)$/;
const RRN_RE = /주민(등록)?번호/;
const DATE_LABEL_RE = /(일자|일)$/;
const TOTAL_RE = /(합계|총액|차인지급|실지급|실수령)/;
const EMPHASIS_RE = /^(지급합계|지급총액|급여총액|공제합계|공제총액|차인지급액|실지급액|실수령액)$/;
const TOTAL_ROW_RE = /^(합계|총계|총합계|계|소계)$/;
const META_RE = /(회사명|사업장|회원사|상호|작성일|귀속|급여내역|급여대장)/;
const PAY_TYPE_RE = /(월급제|시급제|일급제|주급제|연봉제|일용직)/;

const BLANK_BORDER = { left: false, right: false, top: false, bottom: false };

function textOf(c: XCell | undefined): string {
  return c && typeof c.value === "string" ? c.value.trim() : "";
}

/** 날짜로 볼 수 있는 숫자 8자리(YYYYMMDD)인지 */
export function isYmdNumber(v: unknown): boolean {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 19000101 || v > 21001231) return false;
  const m = Math.floor(v / 100) % 100, d = v % 100;
  return m >= 1 && m <= 12 && d >= 1 && d <= 31;
}
const DATE_TEXT_RE = /^(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*[.일]?$/;

/**
 * 셀에 실제 값이 있는지. 빈 셀·공백·"-"·0·"0"·수식 결과 0/빈 문자열은 값 없음.
 * 수식인데 계산 결과가 저장되지 않았으면 0원으로 치지 않고 "unknown"
 */
export function cellHasData(c: RawCell | undefined): boolean | "unknown" {
  if (!c) return false;
  if (c.formula && !c.hasValue) return "unknown";
  const v = c.value;
  if (v == null) return false;
  if (typeof v === "number") return Number.isFinite(v) && v !== 0;
  if (typeof v === "boolean") return true;
  const t = v.trim();
  if (t === "" || t === "-" || t === "–" || t === "—") return false;
  const n = Number(t.replace(/,/g, ""));
  if (t !== "" && /^[-+]?[\d,]*\.?\d+$/.test(t) && n === 0) return false;
  return true;
}

function toRaw(c: XCell | undefined, styles: XStyle[]): RawCell | undefined {
  if (!c) return undefined;
  const st = styles[c.style];
  return {
    value: c.value,
    formula: c.formula,
    hasValue: c.hasValue,
    numFmt: st?.numFmt ?? "General",
    numFmtId: st?.numFmtId ?? 0,
    error: c.type === "e" || undefined,
  };
}

// ── 헤더 영역 찾기
function findNameAnchor(sh: XSheet): { row: number; col: number } | null {
  const lastRow = Math.min(sh.maxRow, 60);
  for (let r = 1; r <= lastRow; r++)
    for (let c = 1; c <= sh.maxCol; c++) if (NAME_RE.test(norm(textOf(sh.cells.get(cellKey(r, c)))))) return { row: r, col: c };
  return null;
}

function rowCells(sh: XSheet, r: number): XCell[] {
  const out: XCell[] = [];
  for (let c = 1; c <= sh.maxCol; c++) {
    const x = sh.cells.get(cellKey(r, c));
    if (x) out.push(x);
  }
  return out;
}

function findHeaderRows(sh: XSheet, styles: XStyle[], anchor: { row: number; col: number }) {
  const bordered = (x: XCell) => {
    const b = styles[x.style]?.border ?? BLANK_BORDER;
    return b.left || b.right || b.top || b.bottom || styles[x.style]?.hAlign === "centerContinuous";
  };
  let top = anchor.row;
  // 위로: 테두리가 있는 글자 줄이 이어지는 동안 (회사명·작성일 같은 머리말 줄에서 멈춤)
  while (top > 1) {
    const cells = rowCells(sh, top - 1);
    const texts = cells.filter((x) => textOf(x));
    if (!texts.length || !texts.some(bordered) || texts.some((x) => META_RE.test(norm(textOf(x))))) break;
    if (cells.some((x) => typeof x.value === "number")) break;
    top--;
  }
  let bottom = anchor.row;
  // 아래로: 숫자가 없고 성명 칸이 비어 있는 글자 줄 (최대 4줄)
  while (bottom < sh.maxRow && bottom - anchor.row < 4) {
    const cells = rowCells(sh, bottom + 1);
    if (cells.some((x) => typeof x.value === "number" || x.type === "b")) break;
    if (textOf(sh.cells.get(cellKey(bottom + 1, anchor.col)))) break;
    if (!cells.some((x) => textOf(x))) break;
    bottom++;
  }
  // 성명 칸 아래가 비어 있고 테두리로 이어진 빈 줄(세로 병합처럼 보이는 줄)도 헤더에 넣는다
  return { top, bottom };
}

// ── 다단 헤더 덩어리 만들기
function buildBlocks(sh: XSheet, styles: XStyle[], top: number, bottom: number) {
  const st = (r: number, c: number): XStyle | undefined => {
    const x = sh.cells.get(cellKey(r, c));
    return x ? styles[x.style] : undefined;
  };
  const bd = (r: number, c: number) => st(r, c)?.border ?? BLANK_BORDER;
  const txt = (r: number, c: number) => textOf(sh.cells.get(cellKey(r, c)));

  type Seg = { r1: number; r2: number; c1: number; c2: number; label: string; sub: string; merged: boolean };
  const segs: Seg[] = [];
  const owner = new Map<string, Seg>();
  const own = (s: Seg) => { for (let r = s.r1; r <= s.r2; r++) for (let c = s.c1; c <= s.c2; c++) owner.set(cellKey(r, c), s); };

  // 1) 실제 병합 셀
  for (const m of sh.merges) {
    if (m.r2 < top || m.r1 > bottom) continue;
    const s: Seg = { r1: Math.max(m.r1, top), r2: Math.min(m.r2, bottom), c1: m.c1, c2: m.c2, label: txt(m.r1, m.c1), sub: "", merged: true };
    segs.push(s); own(s);
  }
  // 2) 글자 칸에서 오른쪽으로: '선택 영역의 가운데로' 또는 테두리 없이 이어진 빈 칸
  for (let r = top; r <= bottom; r++) {
    for (let c = 1; c <= sh.maxCol; c++) {
      if (owner.has(cellKey(r, c))) continue;
      const label = txt(r, c);
      if (!label) continue;
      const first = st(r, c);
      let c2 = c;
      while (c2 + 1 <= sh.maxCol && !owner.has(cellKey(r, c2 + 1)) && !txt(r, c2 + 1)) {
        const next = st(r, c2 + 1);
        const cc = first?.hAlign === "centerContinuous" && next?.hAlign === "centerContinuous";
        const nb = next?.border ?? BLANK_BORDER;
        const open = (first?.border.top || first?.border.bottom) && !bd(r, c2).right && !nb.left && (nb.top || nb.bottom) && first?.hAlign !== "left" && first?.hAlign !== "right";
        if (!cc && !open) break;
        c2++;
      }
      const s: Seg = { r1: r, r2: r, c1: c, c2, label, sub: "", merged: false };
      segs.push(s); own(s);
    }
  }
  // 3) 아래로: 바로 아래 칸이 모두 비어 있으면 세로로 이어진 칸. 한 칸짜리 아래에 테두리 없이 이어 쓴 글자는 보조 제목
  segs.sort((a, b) => a.r1 - b.r1 || a.c1 - b.c1);
  for (const s of segs) {
    if (s.merged) continue;
    for (;;) {
      const r = s.r2 + 1;
      if (r > bottom) break;
      let allEmpty = true;
      for (let c = s.c1; c <= s.c2; c++) if (owner.has(cellKey(r, c)) || txt(r, c)) allEmpty = false;
      if (allEmpty) { s.r2 = r; for (let c = s.c1; c <= s.c2; c++) owner.set(cellKey(r, c), s); continue; }
      if (s.c1 === s.c2 && !s.sub) {
        const below = owner.get(cellKey(r, s.c1));
        if (below && below !== s && !below.merged && below.c1 === s.c1 && below.c2 === s.c1 && below.r1 === r && !bd(s.r2, s.c1).bottom && !bd(r, s.c1).top) {
          s.sub = below.label;
          s.r2 = below.r2;
          segs.splice(segs.indexOf(below), 1, { ...below, r1: -1 }); // 지운 표시
          for (let rr = r; rr <= below.r2; rr++) owner.set(cellKey(rr, s.c1), s);
          continue;
        }
      }
      break;
    }
  }
  const blocks: HeaderBlock[] = segs
    .filter((s) => s.r1 > 0)
    .sort((a, b) => a.r1 - b.r1 || a.c1 - b.c1)
    .map((s, id) => ({ id, r1: s.r1, r2: s.r2, c1: s.c1, c2: s.c2, label: tidy(s.label), sub: tidy(s.sub) }));
  const grid: Record<number, number>[] = [];
  for (let r = top; r <= bottom; r++) grid.push({});
  for (const b of blocks) for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) grid[r - top][c] = b.id;
  return { blocks, grid };
}

// ── 회원사·귀속연월·급여 유형
function shownText(x: XCell, styles: XStyle[]): string {
  if (typeof x.value === "string") return x.value;
  if (typeof x.value === "number") {
    const f = styles[x.style]?.numFmt ?? "";
    return (f && f !== "General" && renderDigitsFormat(x.value, f)) || String(x.value);
  }
  return "";
}

const PERIOD_RE = /(\d{4})\s*년\s*(\d{1,2})\s*월/;
function periodOf(s: string): string {
  const m = PERIOD_RE.exec(s) ?? /(20\d{2})[.\-_\s]?(0[1-9]|1[0-2])(?!\d)/.exec(s);
  if (!m) return "";
  const mm = +m[2];
  return mm >= 1 && mm <= 12 ? `${m[1]}-${String(mm).padStart(2, "0")}` : "";
}

function dateText(s: string): string {
  const m = /(\d{4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/.exec(s);
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : tidy(s);
}

export function versionOf(fileName: string): number | null {
  const m = /(?:^|[_\-\s(.])v(?:er)?\.?\s*(\d+)(?=\D*$|[_\-\s).])/i.exec(fileName.replace(/\.xlsx?$/i, ""));
  return m ? +m[1] : null;
}

function companyFromFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "");
  const parts = base.split(/[_]+/).map((p) => p.trim()).filter(Boolean);
  const pick = parts.find((p) => !PERIOD_RE.test(p) && !/급여|명세|대장/.test(p) && !/^v(er)?\.?\s*\d+$/i.test(p) && !/^\d+$/.test(p) && !PAY_TYPE_RE.test(p));
  return pick ?? "";
}

function extractMeta(sh: XSheet, styles: XStyle[], headerTop: number, fileName: string): PayrollMeta {
  let company = "", period = "", payType = "", title = "", writtenAt = "";
  for (let r = 1; r < headerTop; r++) {
    const cells = rowCells(sh, r).filter((x) => x.value != null);
    cells.forEach((x, i) => {
      const t = tidy(shownText(x, styles));
      if (!t) return;
      const n = norm(t);
      if (!company) {
        const m = /(?:회사명|사업장명?|회원사명?|상호)[:：](.*)$/.exec(n);
        if (m) {
          const rest = tidy(t.replace(/^.*?[:：]/, ""));
          company = rest || tidy(cells.slice(i + 1).map((y) => shownText(y, styles)).find((s) => s.trim()) ?? "");
        }
      }
      if (!writtenAt && /작성일/.test(n)) {
        const rest = t.replace(/^.*?[:：]/, "");
        writtenAt = dateText(rest || (cells[i + 1] ? shownText(cells[i + 1], styles) : ""));
      }
      if (!period && PERIOD_RE.test(t)) { period = periodOf(t); if (!title) title = t; }
      if (!payType) { const p = PAY_TYPE_RE.exec(n); if (p) payType = p[1]; }
      if (!title && /급여/.test(n) && !/[:：]/.test(t)) title = t;
    });
  }
  if (!period) period = periodOf(sh.name) || periodOf(fileName);
  if (!payType) payType = PAY_TYPE_RE.exec(norm(sh.name))?.[1] ?? PAY_TYPE_RE.exec(norm(fileName))?.[1] ?? "";
  if (!company) company = companyFromFileName(fileName);
  return { company, period, payType, title, writtenAt };
}

// ── 시트 하나 분석
export function analyzeSheet(wb: XWorkbook, sh: XSheet, fileName: string): PayrollSheet | null {
  const styles = wb.styles;
  const anchor = findNameAnchor(sh);
  if (!anchor) return null;
  const { top, bottom } = findHeaderRows(sh, styles, anchor);
  const { blocks, grid } = buildBlocks(sh, styles, top, bottom);
  if (!blocks.length) return null;

  // 헤더가 있는 열 = 원본 열
  const colSet = new Set<number>();
  for (const row of grid) for (const c of Object.keys(row)) colSet.add(+c);
  const cols = [...colSet].sort((a, b) => a - b);

  // 합계행: 헤더 아래에서 '합계' 글자가 있는 첫 줄
  let totalsRowNo = 0;
  for (let r = bottom + 1; r <= sh.maxRow && !totalsRowNo; r++) {
    const isTotal = (x: XCell) => {
      const n = norm(textOf(x));
      return !!n && TOTAL_ROW_RE.test(n) && (n !== "계" || x.col <= anchor.col);
    };
    if (rowCells(sh, r).some(isTotal)) totalsRowNo = r;
  }
  const lastData = totalsRowNo ? totalsRowNo - 1 : sh.maxRow;

  const rowOf = (r: number): PayrollRow => {
    const cells: PayrollRow["cells"] = {};
    for (const c of cols) cells[c] = toRaw(sh.cells.get(cellKey(r, c)), styles);
    return { excelRow: r, cells };
  };

  // 근로자 행: 성명이 실제로 있는 줄만 (순번·수식·서식만 있는 줄은 뺀다). 지급합계가 0원이어도 성명이 있으면 남긴다
  const rows: PayrollRow[] = [];
  let skipped = 0;
  for (let r = bottom + 1; r <= lastData; r++) {
    const name = sh.cells.get(cellKey(r, anchor.col));
    const nameText = name && name.value != null ? String(name.value).trim() : "";
    const ok = nameText !== "" && nameText !== "-" && nameText !== "0" && !TOTAL_ROW_RE.test(norm(nameText));
    if (ok) rows.push(rowOf(r));
    else if (rowCells(sh, r).length) skipped++;
  }
  const totalsRow = totalsRowNo ? rowOf(totalsRowNo) : null;

  // 성명 열이 속한 맨 위 분류(인적사항 등). 값이 없는 열이 금액 열인지 짐작할 때 쓴다
  const nameTop = grid.map((row) => row[anchor.col]).find((id) => id != null) ?? -1;
  const columns: PayrollColumn[] = cols.map((c) => {
    const path: HeaderBlock[] = [];
    for (const row of grid) {
      const id = row[c];
      if (id != null && (!path.length || path[path.length - 1].id !== id)) path.push(blocks[id]);
    }
    const leaf = path[path.length - 1];
    const label = leaf?.label ?? "";
    const key = norm(label);
    let used = false, uncomputed = 0, nums = 0, strs = 0, ymd = 0, dateFmt = 0, dateStr = 0;
    for (const row of rows) {
      const cell = row.cells[c];
      const has = cellHasData(cell);
      if (has === "unknown") { uncomputed++; used = true; continue; }
      if (!has || !cell) continue;
      used = true;
      if (typeof cell.value === "number") {
        nums++;
        if (isDateFormat(cell.numFmt, cell.numFmtId)) dateFmt++;
        else if (isYmdNumber(cell.value)) ymd++;
      } else if (typeof cell.value === "string") {
        strs++;
        if (DATE_TEXT_RE.test(cell.value.trim())) dateStr++;
      }
    }
    const dateLabel = DATE_LABEL_RE.test(key);
    const ymdFmt = rows.some((row) => { const x = row.cells[c]; return !!x && isYmdNumberFormat(x.numFmt); });
    let kind: ColumnKind = "text";
    if (nums && !strs) {
      kind = dateFmt === nums || ((dateLabel || ymdFmt) && ymd === nums) ? "date" : "number";
    } else if (strs && !nums) kind = dateLabel && dateStr === strs ? "date" : "text";
    else if (!nums && !strs) {
      // 값이 없는 열: 헤더·서식으로 짐작 (전체 항목 보기에서 쓰임)
      const tv = totalsRow?.cells[c]?.value;
      kind = dateLabel ? "date" : typeof tv === "number" || (path[0] && path[0].id !== nameTop) ? "number" : "text";
    }
    let role: ColumnRole = kind === "number" ? "amount" : kind === "date" ? "date" : "text";
    if (SEQ_RE.test(key)) role = "seq";
    else if (c === anchor.col) role = "name";
    else if (RRN_RE.test(key)) role = "rrn";
    const total = kind !== "text" && kind !== "date" && role === "amount" && TOTAL_RE.test(key);
    if (total) role = "total";
    return {
      col: c,
      letter: colName(c),
      label,
      sub: leaf?.sub ?? "",
      path: path.slice(0, -1).map((b) => b.label),
      role,
      kind,
      used,
      total,
      emphasis: total && EMPHASIS_RE.test(key),
      uncomputed,
    };
  });

  // 합계행과 근로자별 합산 비교 (숨긴 열·행과 상관없이 원본 값으로)
  const checks: TotalCheck[] = [];
  if (totalsRow) {
    for (const col of columns) {
      if (col.kind !== "number" || col.role === "seq") continue;
      const ex = totalsRow.cells[col.col];
      if (!ex || typeof ex.value !== "number") continue;
      const sum = rows.reduce((s, r) => { const v = r.cells[col.col]?.value; return s + (typeof v === "number" ? v : 0); }, 0);
      const diff = Math.round((sum - ex.value) * 100) / 100;
      if (Math.abs(diff) >= 1) checks.push({ col: col.col, label: [...col.path.slice(1), col.label].join(" › "), sum, excel: ex.value, diff });
    }
  }

  return {
    fileName,
    sheetName: sh.name,
    version: versionOf(fileName),
    meta: extractMeta(sh, styles, top, fileName),
    headerTop: top,
    headerBottom: bottom,
    blocks,
    grid,
    columns,
    rows,
    totalsRow,
    skippedRows: skipped,
    checks,
    sourceColumnCount: cols.length,
    date1904: wb.date1904,
  };
}

/** 통합문서의 모든 시트 중 급여내역 표로 읽히는 시트를 분석한다 */
export function analyzeWorkbook(wb: XWorkbook, fileName: string): PayrollSheet[] {
  return wb.sheets.map((sh) => analyzeSheet(wb, sh, fileName)).filter((x): x is PayrollSheet => !!x && x.rows.length + x.skippedRows > 0);
}
