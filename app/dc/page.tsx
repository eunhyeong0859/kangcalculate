import type { Metadata } from "next";
import DcView from "@/components/DcView";

// 비밀번호를 확인하기 전에는 일부러 그리지 않으므로 즉시 이동 검증에서 뺀다
export const instant = false;

export const metadata: Metadata = { title: "퇴직연금 DC형 납입액" };

export default function DcPage() {
  return <DcView />;
}
