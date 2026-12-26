"use client";

import { autoShown, isShown, type ColumnOverrides } from "@/lib/payroll/view";
import type { PayrollColumn } from "@/lib/payroll/types";
import Menu from "../app/Menu";

export interface ColumnView { onlyUsed: boolean; showZero: boolean; overrides: ColumnOverrides }

// 표시항목 설정: 사용 항목만/전체, 0원 표시, 열별 표시
export default function ColumnSettings({ columns, value, onChange }: { columns: PayrollColumn[]; value: ColumnView; onChange: (v: ColumnView) => void }) {
  const { onlyUsed, showZero, overrides } = value;
  const count = Object.keys(overrides).length;
  // 맨 위 분류별로 묶고, 분류가 없는 열은 이어진 것끼리 묶는다
  const groups: { name: string; cols: PayrollColumn[] }[] = [];
  for (const c of columns) {
    const g = c.path[0] ?? (c.total ? "합계" : "기본 항목");
    const last = groups[groups.length - 1];
    if (last && last.name === g) last.cols.push(c); else groups.push({ name: g, cols: [c] });
  }
  const set = (c: PayrollColumn, on: boolean) => {
    const next = { ...overrides };
    if (on === autoShown(c, onlyUsed)) delete next[c.col]; else next[c.col] = on;
    onChange({ ...value, overrides: next });
  };
  return (
    <Menu className="btn ghost" align="right" popClassName="pxl-colpop" label={<>표시항목{count ? ` (${count})` : ""}</>}>
      {() => (
        <>
          <div className="pxl-colpop-top">
            <div className="seg" role="radiogroup" aria-label="열 보기">
              <label><input type="radio" checked={onlyUsed} onChange={() => onChange({ ...value, onlyUsed: true })} />사용 항목만</label>
              <label><input type="radio" checked={!onlyUsed} onChange={() => onChange({ ...value, onlyUsed: false })} />전체 항목</label>
            </div>
            <label className="pxl-chk"><input type="checkbox" checked={showZero} onChange={(e) => onChange({ ...value, showZero: e.target.checked })} />0원 표시</label>
            <button type="button" className="btn quiet" disabled={!count} onClick={() => onChange({ ...value, overrides: {} })}>자동으로 되돌리기</button>
          </div>
          <p className="hint">체크한 열만 보입니다. 회색은 근로자 값이 없는 열입니다.</p>
          {groups.map((g) => (
            <fieldset key={g.name + g.cols[0].col}>
              <legend>{g.name}</legend>
              {g.cols.map((c) => (
                <label key={c.col} className={c.used || c.total ? "" : "unused"}>
                  <input type="checkbox" checked={isShown(c, onlyUsed, overrides)} onChange={(e) => set(c, e.target.checked)} />
                  {[...c.path.slice(1), c.label].join(" › ")}{c.sub ? ` ${c.sub}` : ""}
                  <small>{c.letter}</small>
                </label>
              ))}
            </fieldset>
          ))}
        </>
      )}
    </Menu>
  );
}
