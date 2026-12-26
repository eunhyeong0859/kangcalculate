import type { Metadata } from "next";
import RetireView from "@/components/company/RetireView";

export const metadata: Metadata = { title: "퇴직정산" };

export default function Page() {
  return <RetireView />;
}
