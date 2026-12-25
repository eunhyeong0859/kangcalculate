// 급여내역 엑셀 분석 결과 타입. 원본 값(raw)과 화면 표시는 분리한다: 여기에는 엑셀에 저장된 값만 담고, 표시는 display.ts가 만든다.

export interface RawCell {
  /** 엑셀에 저장된 값(수식이면 저장된 계산 결과). 저장된 값이 없으면 null */
  value: string | number | boolean | null;
  formula: boolean;
  /** 수식인데 계산 결과가 저장되지 않은 셀이면 false */
  hasValue: boolean;
  numFmt: string;
  numFmtId: number;
  error?: boolean;
}

/** 헤더의 한 덩어리(병합 셀 또는 가운데 맞춤·테두리로 묶인 영역). 행·열은 시트 기준 1부터 */
export interface HeaderBlock {
  id: number;
  r1: number; c1: number; r2: number; c2: number;
  label: string;
  /** 같은 칸 아래 줄에 이어 쓴 보조 제목. 예) "최종 근로일" + "(퇴사)" */
  sub: string;
}

export type ColumnRole = "seq" | "name" | "rrn" | "date" | "text" | "amount" | "total";
export type ColumnKind = "number" | "text" | "date";

export interface PayrollColumn {
  /** 시트의 원래 열 번호(1부터). 같은 이름의 항목도 열 번호로 구분한다 */
  col: number;
  letter: string;
  label: string;
  sub: string;
  /** 위 단계 헤더 이름 (큰 분류 → 작은 분류) */
  path: string[];
  role: ColumnRole;
  kind: ColumnKind;
  /** 근로자 중 한 명이라도 의미 있는 값이 있는 열 */
  used: boolean;
  /** 지급합계·공제합계·차인지급액 등 0원이어도 보여 줄 합계 열 */
  total: boolean;
  /** 강조할 주요 합계(지급합계·공제합계·차인지급액) */
  emphasis: boolean;
  /** 계산 결과가 저장되지 않은 수식 셀 수 */
  uncomputed: number;
}

export interface PayrollRow {
  excelRow: number;
  cells: Record<number, RawCell | undefined>;
}

export interface TotalCheck {
  col: number;
  label: string;
  /** 근로자별 금액을 더한 값 */
  sum: number;
  /** 엑셀 합계행의 값 */
  excel: number;
  diff: number;
}

export interface PayrollMeta {
  company: string;
  /** YYYY-MM, 못 읽으면 "" */
  period: string;
  /** 월급제·시급제·일급제 등, 못 읽으면 "" */
  payType: string;
  title: string;
  writtenAt: string;
}

export interface PayrollSheet {
  fileName: string;
  sheetName: string;
  version: number | null;
  meta: PayrollMeta;
  headerTop: number;
  headerBottom: number;
  blocks: HeaderBlock[];
  /** grid[r - headerTop][col] = 그 칸을 덮는 헤더 덩어리 id (없으면 -1) */
  grid: Record<number, number>[];
  columns: PayrollColumn[];
  rows: PayrollRow[];
  totalsRow: PayrollRow | null;
  /** 성명이 없어 뺀 행 수(예비 입력 행·빈 수식 행) */
  skippedRows: number;
  checks: TotalCheck[];
  /** 엑셀 원본의 전체 열 수(헤더가 있는 열) */
  sourceColumnCount: number;
  date1904: boolean;
}
