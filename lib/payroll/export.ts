// 급여내역을 원본과 같은 다단 헤더의 .xlsx로 만든다. 금액은 숫자 그대로 넣는다.

import { writeXlsx, type WCell } from "../xlsx/write.ts";
import { displayCell, formatDate } from "./display.ts";
import { buildHeaderRows } from "./headers.ts";
import type { PayrollColumn, PayrollRow, PayrollSheet } from "./types.ts";

export function payrollXlsx(sheet: PayrollSheet, cols: number[], rows: PayrollRow[], opt: { company: string; showRrn: boolean }): Uint8Array {
  const byCol = new Map(sheet.columns.map((c) => [c.col, c]));
  const used = cols.map((c) => byCol.get(c)!).filter(Boolean);
  const [y, m] = sheet.meta.period.split("-");
  const grid: WCell[][] = [
    [{ v: [y && `${y}년 ${+m}월`, sheet.meta.payType, "급여내역"].filter(Boolean).join(" "), s: "title" }],
    [{ v: `회사명: ${opt.company}` }],
    [],
  ];
  const merges: { r1: number; c1: number; r2: number; c2: number }[] = [];
  const H = sheet.grid.length, top = grid.length;
  for (let r = 0; r < H; r++) grid.push(used.map(() => ({ v: null, s: "head" as const })));
  const at = new Map(used.map((c, i) => [c.col, i]));
  buildHeaderRows(sheet, used.map((c) => c.col)).forEach((row, r) =>
    row.forEach((h) => {
      const c = at.get(h.firstCol)!;
      grid[top + r][c] = { v: h.block.label + (h.block.sub ? ` ${h.block.sub}` : ""), s: "head" };
      if (h.colSpan > 1 || h.rowSpan > 1) merges.push({ r1: top + r, c1: c, r2: top + r + h.rowSpan - 1, c2: c + h.colSpan - 1 });
    }),
  );
  const cell = (r: PayrollRow, c: PayrollColumn, total: boolean): WCell => {
    const x = r.cells[c.col];
    if (!x || x.value == null) return { v: null, s: total ? "sum" : "cell" };
    if (c.role === "rrn") return { v: displayCell(x, c, { showZero: true, showRrn: opt.showRrn }).text, s: "cell" };
    if (c.kind === "date") return { v: formatDate(x, sheet.date1904), s: "cell" };
    const v = typeof x.value === "boolean" ? String(x.value) : x.value;
    return { v, s: total ? "sum" : typeof v === "number" && c.role !== "seq" ? "num" : "cell" };
  };
  for (const r of rows) grid.push(used.map((c) => cell(r, c, false)));
  if (sheet.totalsRow) {
    const t = used.map((c) => (c.kind === "number" && c.role !== "seq" ? cell(sheet.totalsRow!, c, true) : { v: null, s: "sum" as const }));
    const li = Math.max(0, used.findIndex((c) => c.role === "name"));
    t[li] = { v: "합계", s: "sum" };
    grid.push(t);
  }
  return writeXlsx({
    name: sheet.sheetName || "급여내역",
    rows: grid,
    merges,
    widths: used.map((c) => (c.role === "seq" ? 6 : c.role === "rrn" ? 17 : c.kind === "number" ? 12 : 13)),
    freeze: { row: top + H, col: used.findIndex((c) => c.role === "name") + 1 },
  });
}

export function downloadXlsx(bytes: Uint8Array, fileName: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName.replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
