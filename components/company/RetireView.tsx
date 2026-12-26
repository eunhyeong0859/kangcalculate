"use client";

import { useApp } from "../app/AppProvider";
import { useCompanyGate } from "../app/NeedCompany";
import RetireFromPayroll from "./RetireFromPayroll";

// 퇴직정산: 선택한 회원사의 저장된 급여내역으로 계산한다
export default function RetireView() {
  const gate = useCompanyGate();
  const { selected } = useApp();
  return gate ?? <main><div className="retire"><RetireFromPayroll key={selected!.id} company={selected!} /></div></main>;
}
