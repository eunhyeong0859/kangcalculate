"use client";

import { useState } from "react";
import { useApp } from "../app/AppProvider";
import RetireSearch from "../RetireSearch";
import RetireFromPayroll from "./RetireFromPayroll";

// 퇴직정산: 저장된 급여내역으로 계산 + 기억한 보수총액 목록
export default function RetireView() {
  const { active, selected } = useApp();
  const [version, setVersion] = useState(0);
  return (
    <main>
      <div className={active && selected ? "retire-grid" : "narrow"}>
        {active && selected && <RetireFromPayroll key={selected.id} company={selected} onSaved={() => setVersion((v) => v + 1)} />}
        <RetireSearch key={version} />
      </div>
    </main>
  );
}
