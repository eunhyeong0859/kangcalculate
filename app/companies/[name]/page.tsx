import type { Metadata } from "next";
import { Suspense } from "react";
import MembersView from "@/components/MembersView";

export const metadata: Metadata = { title: "구성원 목록" };

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// 회원사 이름은 요청 때만 알 수 있으므로 params는 Suspense 안에서 푼다 (cacheComponents)
export default function CompanyPage({ params }: PageProps<"/companies/[name]">) {
  return (
    <Suspense fallback={<main><p className="empty-state">불러오는 중…</p></main>}>
      {params.then(({ name }) => (
        <MembersView name={safeDecode(name)} />
      ))}
    </Suspense>
  );
}
