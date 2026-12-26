import type { Metadata } from "next";
import InsuranceView from "@/components/InsuranceView";

// 비밀번호를 확인하기 전에는 일부러 그리지 않으므로 즉시 이동 검증에서 뺀다
export const instant = false;

export const metadata: Metadata = { title: "급여명세서 보험료 합산기" };

export default function Home() {
  return <InsuranceView />;
}
