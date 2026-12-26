import type { PayrollSheet } from "@/lib/payroll/types";

// 합계 대조·수식 결과 등 확인이 필요한 점
export default function PayrollWarnings({ sheet, children }: { sheet: PayrollSheet; children?: React.ReactNode }) {
  const uncomputed = sheet.columns.reduce((n, c) => n + c.uncomputed, 0);
  if (!sheet.checks.length && !uncomputed && sheet.totalsRow && !children) return null;
  return (
    <ul className="pxl-warn" role="status">
      {sheet.checks.map((k) => (
        <li key={k.col}>
          확인 필요 · {k.label}: 근로자별 합산 {k.sum.toLocaleString("ko-KR")}원, 엑셀 합계 {k.excel.toLocaleString("ko-KR")}원 (차이 {k.diff > 0 ? "+" : ""}{k.diff.toLocaleString("ko-KR")}원)
        </li>
      ))}
      {uncomputed > 0 && <li>확인 필요 · 수식 계산 결과가 저장되지 않은 칸 {uncomputed}개는 ?로 표시했습니다. 엑셀에서 열어 저장한 뒤 다시 올려 주세요.</li>}
      {!sheet.totalsRow && <li>엑셀에서 합계행을 찾지 못해 합계 대조를 하지 않았습니다.</li>}
      {children && <li>{children}</li>}
    </ul>
  );
}
