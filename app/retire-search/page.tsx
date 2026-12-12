import type { Metadata } from "next";
import RetireSearch from "@/components/RetireSearch";

export const metadata: Metadata = { title: "퇴직정산 보수총액 찾기" };

export default function RetireSearchPage() {
  return (
    <main>
      <div className="narrow">
        <RetireSearch />
      </div>
    </main>
  );
}
