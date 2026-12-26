// 시트 하나짜리 .xlsx를 만든다 (외부 라이브러리 없이).

import { colName } from "./workbook.ts";
import { zipStore } from "./zip.ts";

const STYLES = ["plain", "title", "head", "cell", "num", "sum"] as const;
export interface WCell { v: string | number | null; s?: (typeof STYLES)[number] }
export interface WSheet {
  name: string;
  rows: WCell[][];
  /** 0부터 */
  merges?: { r1: number; c1: number; r2: number; c2: number }[];
  widths?: number[];
  freeze?: { row: number; col: number };
}

const esc = (s: string) =>
  // XML에 쓸 수 없는 제어 문자는 뺀다
  s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const HEAD = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`;
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const side = (n: string) => `<${n} style="thin"><color rgb="FFBFCBC5"/></${n}>`;

export function writeXlsx(sheet: WSheet): Uint8Array {
  const ref = (r: number, c: number) => `${colName(c + 1)}${r + 1}`;
  const rows = sheet.rows.map((row, r) => {
    const cells = row.map(({ v, s = "plain" }, c) => {
      const a = `r="${ref(r, c)}" s="${STYLES.indexOf(s)}"`;
      if (v == null || v === "") return s === "plain" ? "" : `<c ${a}/>`;
      if (typeof v === "number") return `<c ${a}><v>${v}</v></c>`;
      return `<c ${a} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    });
    return `<row r="${r + 1}">${cells.join("")}</row>`;
  });
  const f = sheet.freeze;
  const pane = f && (f.row || f.col)
    ? `<sheetViews><sheetView workbookViewId="0"><pane${f.col ? ` xSplit="${f.col}"` : ""}${f.row ? ` ySplit="${f.row}"` : ""} topLeftCell="${ref(f.row, f.col)}" activePane="${f.row && f.col ? "bottomRight" : f.row ? "bottomLeft" : "topRight"}" state="frozen"/></sheetView></sheetViews>`
    : "";
  const cols = sheet.widths?.length ? `<cols>${sheet.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${ref(m.r1, m.c1)}:${ref(m.r2, m.c2)}"/>`).join("")}</mergeCells>` : "";
  // 시트 이름: 엑셀이 받지 않는 글자를 빼고 31자까지
  const name = esc(sheet.name.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet1");
  const font = (extra = "", size = 10) => `<font>${extra}<sz val="${size}"/><name val="맑은 고딕"/></font>`;
  const xf = (o: { font?: number; fill?: number; border?: number; fmt?: number; align?: string }) =>
    `<xf numFmtId="${o.fmt ?? 0}" fontId="${o.font ?? 0}" fillId="${o.fill ?? 0}" borderId="${o.border ?? 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${o.align ? ` applyAlignment="1"><alignment ${o.align}/></xf>` : "/>"}`;
  return zipStore({
    "[Content_Types].xml": `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${HEAD}<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${HEAD}<styleSheet xmlns="${NS}"><fonts count="3">${font()}${font("<b/>", 14)}${font("<b/>")}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F3EC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F3"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side("left")}${side("right")}${side("top")}${side("bottom")}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${STYLES.length}">${[
      xf({}),
      xf({ font: 1 }),
      xf({ font: 2, fill: 2, border: 1, align: 'horizontal="center" vertical="center" wrapText="1"' }),
      xf({ border: 1, align: 'horizontal="center"' }),
      xf({ border: 1, fmt: 3 }),
      xf({ font: 2, fill: 3, border: 1, fmt: 3 }),
    ].join("")}</cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${HEAD}<worksheet xmlns="${NS}">${pane}${cols}<sheetData>${rows.join("")}</sheetData>${merges}</worksheet>`,
  });
}
