import type { Metadata } from "next";
import MembersView from "@/components/app/MembersView";

export const metadata: Metadata = { title: "담당자 관리" };

export default function Page() {
  return <MembersView />;
}
