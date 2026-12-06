import type { Metadata } from "next";
import DcView from "@/components/DcView";
import WorkerGate from "@/components/WorkerGate";

export const metadata: Metadata = { title: "퇴직연금 DC형 납입액" };

export default function DcPage() {
  return <WorkerGate><DcView /></WorkerGate>;
}
