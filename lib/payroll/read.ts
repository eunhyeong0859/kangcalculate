// 급여내역 엑셀 파일 → 분석 결과. 모두 브라우저 안에서 처리하고 서버로 보내지 않는다.

import { readWorkbook } from "../xlsx/workbook.ts";
import { analyzeWorkbook } from "./analyze.ts";
import type { PayrollSheet } from "./types.ts";

export const isExcel = (f: { name: string; type?: string }) =>
  /\.(xlsx|xlsm|xls)$/i.test(f.name) || /spreadsheetml|ms-excel/.test(f.type ?? "");

export async function readPayrollFile(file: { name: string; arrayBuffer(): Promise<ArrayBuffer> }): Promise<PayrollSheet[]> {
  if (/\.xls$/i.test(file.name)) throw new Error("OLD_XLS");
  const wb = await readWorkbook(await file.arrayBuffer());
  return analyzeWorkbook(wb, file.name);
}

export function excelErrorStatus(e: unknown): string {
  const code = e instanceof Error ? e.message : "";
  if (code === "OLD_XLS") return "옛 엑셀 형식(.xls)은 읽을 수 없음 · 엑셀에서 .xlsx로 저장해 다시 올려 주세요";
  if (code === "NOT_ZIP" || code === "BAD_ZIP" || code === "NOT_XLSX") return "엑셀(.xlsx) 파일이 아니거나 손상됨 (암호가 걸린 파일은 암호를 풀고 올려 주세요)";
  if (code === "UNSUPPORTED_ZIP") return "지원하지 않는 압축 방식의 엑셀 파일";
  console.error(e);
  return "엑셀을 읽지 못함";
}
