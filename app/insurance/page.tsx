import type { Metadata } from "next";
import InsuranceView from "@/components/InsuranceView";

export const metadata: Metadata = { title: "급여명세서 보험료 합산기" };

export default function Home() {
  return <InsuranceView />;
}
