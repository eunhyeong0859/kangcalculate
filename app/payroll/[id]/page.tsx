import type { Metadata } from "next";
import PayrollView from "@/components/payroll/PayrollView";

export const metadata: Metadata = { title: "급여내역" };

export default function Page() {
  return <PayrollView />;
}
