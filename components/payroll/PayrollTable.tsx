"use client";

import { useMemo } from "react";
import { displayCell, type DisplayOptions } from "@/lib/payroll/display";
import { buildHeaderRows } from "@/lib/payroll/headers";
import type { PayrollColumn, PayrollRow, PayrollSheet } from "@/lib/payroll/types";

// 급여내역 스프레드시트: 원본 엑셀의 다단 헤더·열 순서를 그대로, 보이는 열만으로 다시 짠다.
// 위 헤더·아래 합계행·순번/성명 열은 스크롤해도 고정된다.

export interface PayrollTableProps {
  sheet: PayrollSheet;
  /** 보여 줄 열 번호 (원본 순서) */
  visibleCols: number[];
  rows: PayrollRow[];
  options: DisplayOptions;
  /** 합계행 아래 안내 (검색 중 등) */
  footLabel?: string;
}

export default function PayrollTable({ sheet, visibleCols, rows, options, footLabel = "합계" }: PayrollTableProps) {
  const byCol = useMemo(() => new Map(sheet.columns.map((c) => [c.col, c])), [sheet]);
  const cols = useMemo(() => visibleCols.map((c) => byCol.get(c)!).filter(Boolean), [visibleCols, byCol]);
  const headerRows = useMemo(() => buildHeaderRows(sheet, visibleCols), [sheet, visibleCols]);
  const mismatch = useMemo(() => new Map(sheet.checks.map((k) => [k.col, k])), [sheet]);

  // 맨 위 분류가 바뀌는 열에 굵은 세로선 (그룹 구분)
  const groupStart = useMemo(() => {
    const s = new Set<number>();
    let prev = "";
    for (const c of cols) {
      const top = c.path[0] ?? c.label;
      if (prev && top !== prev) s.add(c.col);
      prev = top;
    }
    return s;
  }, [cols]);

  const seqCol = cols.find((c) => c.role === "seq")?.col;
  const nameCol = cols.find((c) => c.role === "name")?.col;
  const stick = (col: number) => (col === seqCol ? " stk s1" : col === nameCol ? " stk s2" + (seqCol == null ? " s2only" : "") : "");
  const cls = (c: PayrollColumn) =>
    (c.kind === "number" && c.role !== "seq" ? "num" : c.kind === "date" ? "date" : c.role === "seq" ? "seq" : "txt") +
    (c.emphasis ? " emph" : c.total ? " tot" : "") +
    (groupStart.has(c.col) ? " gs" : "") +
    stick(c.col);

  // 합계행의 글자 칸: 첫 금액 열 앞까지는 비우고 성명(없으면 첫 칸)에 '합계'
  const firstAmountIdx = cols.findIndex((c) => c.kind === "number" && c.role !== "seq");
  const labelCol = nameCol ?? cols[0]?.col;

  return (
    <table className="pxl-table">
      <thead>
        {headerRows.map((row, ri) => (
          <tr key={ri}>
            {row.map((h) => {
              const leaf = h.leafCol != null ? byCol.get(h.leafCol) : undefined;
              return (
                <th
                  key={h.key}
                  colSpan={h.colSpan > 1 ? h.colSpan : undefined}
                  rowSpan={h.rowSpan > 1 ? h.rowSpan : undefined}
                  scope={h.colSpan > 1 ? "colgroup" : "col"}
                  className={
                    (h.colSpan > 1 || h.leafCol == null ? "grp" : "leaf") +
                    (groupStart.has(h.firstCol) ? " gs" : "") +
                    (leaf?.emphasis ? " emph" : "") +
                    (h.colSpan === 1 ? stick(h.firstCol) : "")
                  }
                  title={leaf ? [...leaf.path, leaf.label + (leaf.sub ? " " + leaf.sub : "")].join(" › ") + ` (원본 ${leaf.letter}열)` : undefined}
                >
                  {h.block.label}
                  {h.block.sub && <small>{h.block.sub}</small>}
                </th>
              );
            })}
          </tr>
        ))}
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.excelRow}>
            {cols.map((c) => {
              const d = displayCell(r.cells[c.col], c, options);
              return (
                <td key={c.col} className={cls(c) + (d.negative ? " neg" : "") + (d.unknown ? " unk" : "")} title={d.title}>
                  {d.text}
                </td>
              );
            })}
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <td className="pxl-none" colSpan={cols.length || 1}>찾는 근로자가 없습니다.</td>
          </tr>
        )}
      </tbody>
      {sheet.totalsRow && (
        <tfoot>
          <tr>
            {cols.map((c, i) => {
              if (c.col === labelCol) return <th key={c.col} scope="row" className={cls(c) + " lbl"}>{footLabel}</th>;
              if (firstAmountIdx >= 0 && i < firstAmountIdx) return <td key={c.col} className={cls(c)} />;
              const d = displayCell(sheet.totalsRow!.cells[c.col], c, options);
              const bad = mismatch.get(c.col);
              return (
                <td
                  key={c.col}
                  className={cls(c) + (d.negative ? " neg" : "") + (bad ? " bad" : "")}
                  title={bad ? `근로자별 합산 ${bad.sum.toLocaleString("ko-KR")}원과 엑셀 합계가 ${bad.diff.toLocaleString("ko-KR")}원 다릅니다` : undefined}
                >
                  {bad && <span className="sr-only">확인 필요 </span>}
                  {d.text}
                </td>
              );
            })}
          </tr>
        </tfoot>
      )}
    </table>
  );
}
