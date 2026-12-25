// .xlsx 통합문서를 브라우저 안에서 읽는다 (서버로 보내지 않음).
// 셀 값은 엑셀이 저장해 둔 계산 결과(<v>)를 그대로 쓰고, 수식만 있고 결과가 없으면 값 없음(hasValue=false)으로 둔다.

import { unzip } from "./zip.ts";

export type CellType = "n" | "s" | "b" | "e" | "str" | "inlineStr" | "d";

export interface XCell {
  row: number; // 1부터
  col: number; // 1부터
  /** 엑셀에 저장된 값(수식이면 저장된 계산 결과). 없으면 null */
  value: string | number | boolean | null;
  type: CellType;
  /** 수식 셀 여부 */
  formula: boolean;
  /** <v>(또는 인라인 문자열)가 저장되어 있는지. 수식인데 false면 계산 결과가 저장되지 않은 셀 */
  hasValue: boolean;
  style: number;
}

export interface XStyle {
  numFmtId: number;
  numFmt: string;
  hAlign: string; // "", "center", "centerContinuous", "left", "right", ...
  border: { left: boolean; right: boolean; top: boolean; bottom: boolean };
}

export interface XMerge { r1: number; c1: number; r2: number; c2: number }

export interface XSheet {
  name: string;
  cells: Map<string, XCell>; // key: `${row}:${col}`
  merges: XMerge[];
  maxRow: number;
  maxCol: number;
  hiddenRows: Set<number>;
  hiddenCols: Set<number>;
}

export interface XWorkbook {
  sheets: XSheet[];
  styles: XStyle[];
  /** 1904 날짜 체계 여부 */
  date1904: boolean;
}

export const cellKey = (row: number, col: number) => `${row}:${col}`;

export function colName(col: number): string {
  let s = "";
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function parseRef(ref: string): { row: number; col: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref.replace(/\$/g, ""));
  if (!m) return { row: 0, col: 0 };
  let col = 0;
  for (const ch of m[1]) col = col * 26 + (ch.charCodeAt(0) - 64);
  return { row: +m[2], col };
}

// ── 아주 작은 XML 도우미 (엑셀이 쓰는 정형 XML만 다룬다)
function decode(s: string): string {
  return s
    .replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (_, e: string) =>
      e === "lt" ? "<" : e === "gt" ? ">" : e === "amp" ? "&" : e === "quot" ? '"' : e === "apos" ? "'" :
      String.fromCodePoint(e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)))
    .replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function attrs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = decode(m[2]);
  return out;
}

/** <si>·<is> 안의 글자: 서식 조각(<r><t>)은 이어 붙이고 후리가나(<rPh>)는 뺀다 */
function richText(xml: string): string {
  const body = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").replace(/<phoneticPr\b[^>]*\/>/g, "");
  let t = "";
  for (const m of body.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) t += decode(m[1] ?? "");
  return t;
}

const BUILTIN_FMT: Record<number, string> = {
  0: "General", 1: "0", 2: "0.00", 3: "#,##0", 4: "#,##0.00", 9: "0%", 10: "0.00%", 11: "0.00E+00",
  14: "yyyy-mm-dd", 15: "d-mmm-yy", 16: "d-mmm", 17: "mmm-yy", 18: "h:mm AM/PM", 19: "h:mm:ss AM/PM",
  20: "h:mm", 21: "h:mm:ss", 22: "yyyy-mm-dd h:mm", 37: "#,##0 ;(#,##0)", 38: "#,##0 ;[Red](#,##0)",
  39: "#,##0.00;(#,##0.00)", 40: "#,##0.00;[Red](#,##0.00)", 45: "mm:ss", 46: "[h]:mm:ss", 47: "mmss.0", 49: "@",
};

function parseStyles(xml: string): XStyle[] {
  const fmts: Record<number, string> = { ...BUILTIN_FMT };
  for (const m of xml.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    fmts[+a.numFmtId] = a.formatCode ?? "";
  }
  const borders: XStyle["border"][] = [];
  const bSec = /<borders\b[^>]*>([\s\S]*?)<\/borders>/.exec(xml)?.[1] ?? "";
  for (const m of bSec.matchAll(/<border\b[^>]*?(?:\/>|>([\s\S]*?)<\/border>)/g)) {
    const body = m[1] ?? "";
    const has = (side: string) => new RegExp(`<${side}\\b[^>]*\\bstyle="(?!none)`).test(body);
    borders.push({ left: has("left"), right: has("right"), top: has("top"), bottom: has("bottom") });
  }
  const styles: XStyle[] = [];
  const xfSec = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml)?.[1] ?? "";
  for (const m of xfSec.matchAll(/<xf\b([^>]*?)(?:\/>|>([\s\S]*?)<\/xf>)/g)) {
    const a = attrs(m[1]);
    const al = /<alignment\b([^>]*)\/?>/.exec(m[2] ?? "");
    const id = +(a.numFmtId ?? 0);
    styles.push({
      numFmtId: id,
      numFmt: fmts[id] ?? "General",
      hAlign: al ? attrs(al[1]).horizontal ?? "" : "",
      border: borders[+(a.borderId ?? 0)] ?? { left: false, right: false, top: false, bottom: false },
    });
  }
  return styles;
}

function parseSheet(name: string, xml: string, shared: string[]): XSheet {
  const cells = new Map<string, XCell>();
  const hiddenRows = new Set<number>();
  const hiddenCols = new Set<number>();
  let maxRow = 0, maxCol = 0;
  for (const m of xml.matchAll(/<col\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    if (a.hidden === "1" || a.hidden === "true") for (let c = +a.min; c <= +a.max; c++) hiddenCols.add(c);
  }
  const data = /<sheetData\b[^>]*>([\s\S]*?)<\/sheetData>/.exec(xml)?.[1] ?? "";
  for (const rm of data.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const ra = attrs(rm[1]);
    const rowNo = +ra.r;
    if (ra.hidden === "1" || ra.hidden === "true") hiddenRows.add(rowNo);
    let nextCol = 1;
    for (const cm of (rm[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const a = attrs(cm[1]);
      const pos = a.r ? parseRef(a.r) : { row: rowNo, col: nextCol };
      nextCol = pos.col + 1;
      const body = cm[2] ?? "";
      const type = (a.t ?? "n") as CellType;
      const formula = /<f\b/.test(body);
      const vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
      let value: XCell["value"] = null;
      let hasValue = false;
      if (type === "inlineStr") {
        const im = /<is\b[^>]*>([\s\S]*?)<\/is>/.exec(body);
        if (im) { value = richText(im[1]); hasValue = true; }
      } else if (vm) {
        hasValue = true;
        const raw = decode(vm[1]);
        if (type === "s") value = shared[+raw] ?? "";
        else if (type === "n") value = raw === "" ? null : Number(raw);
        else if (type === "b") value = raw === "1";
        else value = raw; // str(수식 문자열 결과), e(오류), d(ISO 날짜)
      }
      cells.set(cellKey(pos.row, pos.col), { row: pos.row, col: pos.col, value, type, formula, hasValue, style: +(a.s ?? 0) });
      if (pos.row > maxRow) maxRow = pos.row;
      if (pos.col > maxCol) maxCol = pos.col;
    }
  }
  const merges: XMerge[] = [];
  for (const m of xml.matchAll(/<mergeCell\b[^>]*\bref="([^"]+)"/g)) {
    const [a, b] = m[1].split(":");
    const p = parseRef(a), q = parseRef(b ?? a);
    merges.push({ r1: p.row, c1: p.col, r2: q.row, c2: q.col });
  }
  return { name, cells, merges, maxRow, maxCol, hiddenRows, hiddenCols };
}

/** .xlsx 파일 내용을 읽어 시트·셀·서식을 돌려준다 */
export async function readWorkbook(buf: ArrayBuffer | Uint8Array): Promise<XWorkbook> {
  const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/i.test(n));
  const dec = new TextDecoder();
  const text = (n: string) => {
    const f = files.get(n) ?? [...files.entries()].find(([k]) => k.toLowerCase() === n.toLowerCase())?.[1];
    return f ? dec.decode(f) : "";
  };
  const wbXml = text("xl/workbook.xml");
  if (!wbXml) throw new Error("NOT_XLSX");
  const rels: Record<string, string> = {};
  for (const m of text("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    rels[a.Id] = a.Target;
  }
  const shared: string[] = [];
  for (const m of text("xl/sharedStrings.xml").matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g)) shared.push(richText(m[1] ?? ""));
  const styles = parseStyles(text("xl/styles.xml"));
  const date1904 = /<workbookPr\b[^>]*\bdate1904="(1|true)"/.test(wbXml);
  const sheets: XSheet[] = [];
  for (const m of wbXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = attrs(m[1]);
    let target = rels[a["r:id"]] ?? "";
    if (!target) continue;
    target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
    const xml = text(target);
    if (xml) sheets.push(parseSheet(a.name ?? "", xml, shared));
  }
  return { sheets, styles, date1904 };
}

/** 셀 하나의 글자(문자열 셀) 또는 숫자 */
export function getCell(sheet: XSheet, row: number, col: number): XCell | undefined {
  return sheet.cells.get(cellKey(row, col));
}
