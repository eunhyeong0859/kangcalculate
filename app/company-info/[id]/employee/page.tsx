import type { Metadata } from "next";
import EmployeeView from "@/components/company/EmployeeView";

// 비밀번호를 확인하기 전에는 일부러 그리지 않으므로 즉시 이동 검증에서 뺀다
export const instant = false;

export const metadata: Metadata = { title: "근로자명부" };

export default function Page() {
  return <EmployeeView />;
}
