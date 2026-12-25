// 보이는 열만으로 다단 헤더를 다시 짠다: 숨긴 하위 열을 빼고 상위 헤더의 colSpan·rowSpan을 다시 계산하고,
// 하위 열이 모두 숨겨진 상위 헤더는 함께 숨긴다.

import type { HeaderBlock, PayrollSheet } from "./types.ts";

export interface HeaderCell {
  key: string;
  block: HeaderBlock;
  colSpan: number;
  rowSpan: number;
  /** 맨 아래(열 하나를 대표하는) 칸이면 그 열 번호 */
  leafCol: number | null;
  /** 가장 왼쪽 열 번호 */
  firstCol: number;
}

/** 헤더 줄마다 그 줄에서 시작하는 칸들 (rows[0]이 맨 윗줄) */
export function buildHeaderRows(sheet: Pick<PayrollSheet, "grid" | "blocks">, visibleCols: number[]): HeaderCell[][] {
  const H = sheet.grid.length;
  // 열마다 줄별 덩어리 id. 비어 있는 칸은 아래 덩어리를 위로 늘려 채우고, 아래도 없으면 위 덩어리를 아래로 늘린다
  const ids: number[][] = visibleCols.map((c) => {
    const col = sheet.grid.map((row) => row[c] ?? -1);
    for (let r = H - 2; r >= 0; r--) if (col[r] < 0) col[r] = col[r + 1];
    for (let r = 1; r < H; r++) if (col[r] < 0) col[r] = col[r - 1];
    return col;
  });
  const rows: HeaderCell[][] = [];
  for (let r = 0; r < H; r++) {
    const out: HeaderCell[] = [];
    for (let i = 0; i < visibleCols.length; i++) {
      const id = ids[i][r];
      if (id < 0) continue;
      if (r > 0 && ids[i][r - 1] === id) continue; // 위 칸의 rowSpan에 포함
      if (i > 0 && ids[i - 1][r] === id && (r === 0 || ids[i - 1][r - 1] !== id)) continue; // 왼쪽 칸의 colSpan에 포함
      let colSpan = 1;
      while (i + colSpan < visibleCols.length && ids[i + colSpan][r] === id) colSpan++;
      let rowSpan = 1;
      while (r + rowSpan < H && ids[i][r + rowSpan] === id) rowSpan++;
      const isLeaf = r + rowSpan === H;
      out.push({
        key: `${r}-${id}-${visibleCols[i]}`,
        block: sheet.blocks[id],
        colSpan,
        rowSpan,
        leafCol: isLeaf && colSpan === 1 ? visibleCols[i] : null,
        firstCol: visibleCols[i],
      });
    }
    rows.push(out);
  }
  return rows;
}
