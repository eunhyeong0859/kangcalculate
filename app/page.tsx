import type { Metadata } from "next";
import CompanyStart from "@/components/CompanyStart";

export const metadata: Metadata = { title: "회원사 입력" };

export default function Home() {
  return <CompanyStart />;
}
