import type { Metadata } from "next";
import EmployeeView from "@/components/company/EmployeeView";

export const metadata: Metadata = { title: "근로자명부" };

export default function Page() {
  return <EmployeeView />;
}
