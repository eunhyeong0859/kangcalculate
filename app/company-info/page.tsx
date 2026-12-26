import type { Metadata } from "next";
import CompanyInfoView from "@/components/company/CompanyInfoView";

export const metadata: Metadata = { title: "회원사 정보" };

export default function Page() {
  return <CompanyInfoView />;
}
