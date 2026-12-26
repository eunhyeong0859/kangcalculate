"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { displayCell, type DisplayOptions } from "@/lib/payroll/display";
import { buildHeaderRows } from "@/lib/payroll/headers";
import type { PayrollColumn, PayrollRow, PayrollSheet } from "@/lib/payroll/types";
import { matchFilter, sortRows, type Sort } from "@/lib/payroll/view";
import { useStored } from "@/lib/useStored";

// 급여내역 스프레드시트: 원본 엑셀의 다단 헤더·열 순서를 그대로, 보이는 열만으로 다시 짠다.
// 위 헤더·아래 합계행·순번/성명 열은 스크롤해도 고정된다. 열 이름을 누르면 정렬, 끌면 칸 선택, Ctrl+C로 복사.

export interface SelectionInfo { cells: number; numbers: number; sum: number }
export interface PayrollTableProps {
  sheet: PayrollSheet;
  /** 보여 줄 열 번호 (원본 순서) */
  visibleCols: number[];
  rows: PayrollRow[];
  options: DisplayOptions;
  /** 합계행 아래 안내 (검색 중 등) */
  footLabel?: string;
  /** 열 이름 아래에 필터 입력 줄을 보일지 */
  filterRow?: boolean;
  /** 열 너비를 이 이름으로 기억한다 */
  widthKey?: string;
  onSelection?: (s: SelectionInfo | null) => void;
}

const NO_WIDTHS: Record<string, number> = {};
interface Range { r0: number; c0: number; r1: number; c1: number }
const span = (a: number, b: number): [number, number] => (a < b ? [a, b] : [b, a]);

export default function PayrollTable({ sheet, visibleCols, rows, options, footLabel = "합계", filterRow = false, widthKey, onSelection }: PayrollTableProps) {
  const byCol = useMemo(() => new Map(sheet.columns.map((c) => [c.col, c])), [sheet]);
  const cols = useMemo(() => visibleCols.map((c) => byCol.get(c)!).filter(Boolean), [visibleCols, byCol]);
  const headerRows = useMemo(() => buildHeaderRows(sheet, visibleCols), [sheet, visibleCols]);
  const mismatch = useMemo(() => new Map(sheet.checks.map((k) => [k.col, k])), [sheet]);
  const table = useRef<HTMLTableElement>(null);

  // ── 정렬·필터 (원본 행은 바꾸지 않는다)
  const [sort, setSort] = useState<Sort | null>(null);
  const [filters, setFilters] = useState<Record<number, string>>({});
  const shown = useMemo(() => {
    const on = filterRow ? Object.entries(filters).filter(([c, q]) => q.trim() && byCol.has(+c)) : [];
    const kept = on.length ? rows.filter((r) => on.every(([c, q]) => { const k = byCol.get(+c)!; return matchFilter(r.cells[+c], displayCell(r.cells[+c], k, options).text, q); })) : rows;
    return sort && byCol.has(sort.col) ? sortRows(kept, sort, byCol.get(sort.col)!, options) : kept;
  }, [rows, filters, filterRow, sort, byCol, options]);

  // ── 열 너비
  const [savedW, setSavedW] = useStored<Record<string, number>>(`w:${widthKey ?? ""}`, NO_WIDTHS);
  const [dragW, setDragW] = useState<{ col: number; w: number } | null>(null);
  // 같은 회원사라도 달마다 열 위치가 다를 수 있어 열 이름으로 기억한다
  const wKey = (c: PayrollColumn) => [...c.path, c.label].join("/");
  const styles = useMemo(() => cols.map((c) => {
    const w = dragW?.col === c.col ? dragW.w : savedW[wKey(c)];
    return w && c.role !== "seq" ? { width: w, minWidth: w, maxWidth: w } : undefined;
  }), [cols, savedW, dragW]);
  const styleOf = new Map(cols.map((c, i) => [c.col, styles[i]]));
  function resize(e: React.PointerEvent<HTMLSpanElement>, c: PayrollColumn) {
    e.preventDefault(); e.stopPropagation();
    const el = e.currentTarget, x0 = e.clientX, w0 = el.closest("th")!.getBoundingClientRect().width;
    let w = w0;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = (ev) => { w = Math.max(40, Math.round(w0 + ev.clientX - x0)); setDragW({ col: c.col, w }); };
    el.onpointerup = el.onpointercancel = () => {
      el.onpointermove = el.onpointerup = el.onpointercancel = null;
      setDragW(null);
      if (w !== w0) setSavedW({ ...savedW, [wKey(c)]: w });
    };
  }
  const autoWidth = (c: PayrollColumn) => { const n = { ...savedW }; delete n[wKey(c)]; setSavedW(n); };

  // 맨 위 분류가 바뀌는 열에 진한 세로선 (그룹 구분)
  const groupStart = useMemo(() => {
    const s = new Set<number>();
    let prev: PayrollColumn | undefined;
    for (const c of cols) {
      // 묶음의 시작과 끝에만 긋는다 (단독 열끼리는 가는 선)
      if (prev && (c.path[0] ?? c.label) !== (prev.path[0] ?? prev.label) && (c.path.length || prev.path.length)) s.add(c.col);
      prev = c;
    }
    return s;
  }, [cols]);

  const seqCol = cols.find((c) => c.role === "seq")?.col;
  const nameCol = cols.find((c) => c.role === "name")?.col;
  const stick = useCallback((col: number) => (col === seqCol ? " stk s1" : col === nameCol ? " stk s2" + (seqCol == null ? " s2only" : "") : ""), [seqCol, nameCol]);
  const classes = useMemo(() => cols.map((c) =>
    (c.kind === "number" && c.role !== "seq" && c.role !== "rrn" ? "num" : c.kind === "date" ? "date" : c.role === "seq" ? "seq" : "txt") +
    (c.emphasis ? " emph" : c.total ? " tot" : "") +
    (groupStart.has(c.col) ? " gs" : "") +
    stick(c.col)), [cols, groupStart, stick]);

  // ── 칸 범위 선택·복사
  const [range, setRange] = useState<Range | null>(null);
  const dragging = useRef(false);
  // 정렬·필터·열 설정이 바뀌면 다른 칸을 가리키게 되므로 선택을 푼다
  const [basis, setBasis] = useState({ shown, cols });
  if (basis.shown !== shown || basis.cols !== cols) { setBasis({ shown, cols }); setRange(null); }

  const at = (t: EventTarget): [number, number] | null => {
    const td = (t as HTMLElement).closest?.("td[data-c]") as HTMLElement | null;
    return td ? [+td.dataset.r!, +td.dataset.c!] : null;
  };
  useEffect(() => {
    const up = () => { dragging.current = false; };
    document.addEventListener("pointerup", up);
    return () => document.removeEventListener("pointerup", up);
  }, []);
  useEffect(() => {
    if (!range) { onSelection?.(null); return; }
    const [ra, rb] = span(range.r0, range.r1), [ca, cb] = span(range.c0, range.c1);
    let numbers = 0, sum = 0;
    for (let r = ra; r <= rb; r++) for (let c = ca; c <= cb; c++) {
      const v = shown[r]?.cells[cols[c].col]?.value;
      if (typeof v === "number" && cols[c].kind === "number" && !["seq", "rrn"].includes(cols[c].role)) { numbers++; sum += v; }
    }
    onSelection?.({ cells: (rb - ra + 1) * (cb - ca + 1), numbers, sum });
  }, [range, shown, cols, onSelection]);
  useEffect(() => {
    if (!range) return;
    const copy = (e: ClipboardEvent) => {
      const a = document.activeElement;
      if (!table.current?.contains(a) || a instanceof HTMLInputElement) return;
      const [ra, rb] = span(range.r0, range.r1), [ca, cb] = span(range.c0, range.c1);
      const text = shown.slice(ra, rb + 1).map((r) => cols.slice(ca, cb + 1).map((c) => {
        const v = r.cells[c.col]?.value;
        // 금액은 쉼표 없는 숫자로, 나머지는 보이는 글자 그대로
        return typeof v === "number" && c.kind === "number" && c.role !== "rrn" ? String(v) : displayCell(r.cells[c.col], c, options).text.replace(/[\t\r\n]+/g, " ");
      }).join("\t")).join("\n");
      e.clipboardData?.setData("text/plain", text);
      e.preventDefault();
    };
    document.addEventListener("copy", copy);
    return () => document.removeEventListener("copy", copy);
  }, [range, shown, cols, options]);

  function onKeyDown(e: React.KeyboardEvent) {
    if (!range || e.target instanceof HTMLInputElement) return;
    if (e.key === "Escape") { e.stopPropagation(); setRange(null); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      setRange({ r0: 0, c0: 0, r1: shown.length - 1, c1: cols.length - 1 });
      return;
    }
    const d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = Math.min(shown.length - 1, Math.max(0, range.r1 + d[0])), c = Math.min(cols.length - 1, Math.max(0, range.c1 + d[1]));
    setRange(e.shiftKey ? { ...range, r1: r, c1: c } : { r0: r, c0: c, r1: r, c1: c });
    table.current?.querySelector(`td[data-r="${r}"][data-c="${c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  // 합계행의 글자 칸: 첫 금액 열 앞까지는 비우고 성명(없으면 첫 칸)에 '합계'
  const firstAmountIdx = cols.findIndex((c) => c.kind === "number" && c.role !== "seq" && c.role !== "rrn");
  const labelCol = nameCol ?? cols[0]?.col;
  const sel = range && { r: span(range.r0, range.r1), c: span(range.c0, range.c1) };

  return (
    <table className="pxl-table" ref={table} tabIndex={-1} onKeyDown={onKeyDown}>
      <thead>
        {headerRows.map((row, ri) => (
          <tr key={ri}>
            {row.map((h) => {
              const leaf = h.leafCol != null ? byCol.get(h.leafCol) : undefined;
              const dir = leaf && sort?.col === leaf.col ? sort.dir : 0;
              const text = <>{h.block.label}{h.block.sub && <small>{h.block.sub}</small>}</>;
              return (
                <th
                  key={h.key}
                  colSpan={h.colSpan > 1 ? h.colSpan : undefined}
                  rowSpan={h.rowSpan > 1 ? h.rowSpan : undefined}
                  scope={h.colSpan > 1 ? "colgroup" : "col"}
                  aria-sort={dir ? (dir > 0 ? "ascending" : "descending") : undefined}
                  style={leaf && styleOf.get(leaf.col)}
                  className={
                    (h.colSpan > 1 || h.leafCol == null ? "grp" : "leaf") +
                    (groupStart.has(h.firstCol) ? " gs" : "") +
                    (leaf?.emphasis ? " emph" : "") +
                    (h.colSpan === 1 ? stick(h.firstCol) : "")
                  }
                  title={leaf ? [...leaf.path, leaf.label + (leaf.sub ? " " + leaf.sub : "")].join(" › ") + ` (원본 ${leaf.letter}열)` : undefined}
                >
                  {leaf ? (
                    <>
                      <button type="button" className="th-sort" onClick={() => setSort(dir === 0 ? { col: leaf.col, dir: 1 } : dir === 1 ? { col: leaf.col, dir: -1 } : null)}>
                        <span>{text}</span>
                        {dir !== 0 && <span className="dir" aria-hidden="true">{dir > 0 ? "▲" : "▼"}</span>}
                      </button>
                      {leaf.role !== "seq" && <span className="rsz" title="끌어서 너비 조절, 두 번 누르면 자동" onPointerDown={(e) => resize(e, leaf)} onDoubleClick={() => autoWidth(leaf)} />}
                    </>
                  ) : text}
                </th>
              );
            })}
          </tr>
        ))}
        {filterRow && (
          <tr className="flt">
            {cols.map((c, i) => (
              <th key={c.col} className={classes[i]} style={styles[i]}>
                {c.role !== "seq" && (
                  <input type="text" value={filters[c.col] ?? ""} aria-label={`${c.label} 필터`} placeholder={c.kind === "number" ? ">0" : ""}
                    onChange={(e) => setFilters((p) => ({ ...p, [c.col]: e.target.value }))} />
                )}
              </th>
            ))}
          </tr>
        )}
      </thead>
      <tbody
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          const p = at(e.target);
          if (!p) return;
          e.preventDefault();
          table.current?.focus({ preventScroll: true });
          dragging.current = true;
          setRange((cur) => (e.shiftKey && cur ? { ...cur, r1: p[0], c1: p[1] } : { r0: p[0], c0: p[1], r1: p[0], c1: p[1] }));
        }}
        onPointerOver={(e) => {
          if (!dragging.current) return;
          const p = at(e.target);
          if (p) setRange((cur) => (cur && (cur.r1 !== p[0] || cur.c1 !== p[1]) ? { ...cur, r1: p[0], c1: p[1] } : cur));
        }}
      >
        {shown.map((r, i) => {
          const hit = sel && i >= sel.r[0] && i <= sel.r[1];
          return <Row key={r.excelRow} row={r} index={i} cols={cols} classes={classes} styles={styles} options={options} from={hit ? sel.c[0] : -1} to={hit ? sel.c[1] : -1} />;
        })}
        {!shown.length && (
          <tr>
            <td className="pxl-none" colSpan={cols.length || 1}>찾는 근로자가 없습니다.</td>
          </tr>
        )}
      </tbody>
      {sheet.totalsRow && (
        <tfoot>
          <tr>
            {cols.map((c, i) => {
              if (c.col === labelCol) return <th key={c.col} scope="row" className={classes[i] + " lbl"} style={styles[i]}>{footLabel}</th>;
              if (firstAmountIdx < 0 || i < firstAmountIdx || c.role === "rrn") return <td key={c.col} className={classes[i]} style={styles[i]} />;
              const d = displayCell(sheet.totalsRow!.cells[c.col], c, options);
              const bad = mismatch.get(c.col);
              return (
                <td
                  key={c.col}
                  style={styles[i]}
                  className={classes[i] + (d.negative ? " neg" : "") + (bad ? " bad" : "")}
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

// 선택을 끄는 동안 바뀐 줄만 다시 그린다
const Row = memo(function Row({ row, index, cols, classes, styles, options, from, to }: {
  row: PayrollRow; index: number; cols: PayrollColumn[]; classes: string[]; styles: (React.CSSProperties | undefined)[]; options: DisplayOptions; from: number; to: number;
}) {
  return (
    <tr>
      {cols.map((c, i) => {
        const d = displayCell(row.cells[c.col], c, options);
        return (
          <td key={c.col} data-r={index} data-c={i} style={styles[i]} title={d.title ?? (styles[i] ? d.text : undefined)}
            className={classes[i] + (d.negative ? " neg" : "") + (d.unknown ? " unk" : "") + (i >= from && i <= to ? " sel" : "")}>
            {d.text}
          </td>
        );
      })}
    </tr>
  );
});
