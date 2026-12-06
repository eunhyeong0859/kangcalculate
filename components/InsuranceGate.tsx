"use client";

import { useWorkers } from "@/lib/workers";
import InsuranceView from "./InsuranceView";

// 왼쪽에서 자기 이름을 골라야 보험료 합산기를 쓸 수 있다.
// 이름을 바꾸면 화면을 새로 시작한다(다른 사람의 업로드와 섞이지 않게).
export default function InsuranceGate() {
  const { current, loaded } = useWorkers();
  if (!current) {
    return (
      <main>
        <p className="empty-state">
          {loaded ? "왼쪽 작업자 목록에서 자기 이름을 눌러야 작업할 수 있습니다. 이름이 없으면 위의 + 버튼으로 등록하세요." : "불러오는 중…"}
        </p>
      </main>
    );
  }
  return <InsuranceView key={current.id} workerId={current.id} />;
}
