import type { Metadata } from "next";
import PayrollStatusView from "@/components/payroll/PayrollStatusView";

export const metadata: Metadata = { title: "급여 등록현황" };

export default function Page() {
  return <PayrollStatusView />;
}
