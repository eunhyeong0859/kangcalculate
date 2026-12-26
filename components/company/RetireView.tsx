"use client";

import { useState } from "react";
import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import RetireFromPayroll from "./RetireFromPayroll";
import YearEnd from "./YearEnd";

// 건강보험료 정산: 퇴사자는 퇴직정산, 재직자는 연말정산. 선택한 회원사의 저장된 급여내역으로 계산한다
export default function RetireView() {
  const gate = useCompanyGate();
  const { selected } = useApp();
  const [mode, setMode] = useState<"retire" | "year">("retire");
  return gate ?? (
    <main>
      <div className="seg mode" role="radiogroup" aria-label="정산 종류">
        <label><input type="radio" name="settle-mode" checked={mode === "retire"} onChange={() => setMode("retire")} />퇴직정산</label>
        <label><input type="radio" name="settle-mode" checked={mode === "year"} onChange={() => setMode("year")} />연말정산</label>
      </div>
      {mode === "retire" ? <div className="retire"><RetireFromPayroll key={selected!.id} company={selected!} /></div> : <YearEnd key={selected!.id} company={selected!} />}
    </main>
  );
}
