"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useApp } from "./AppProvider";

// 시작 화면: 로그인한 담당자는 선택된 회원사의 최근 급여내역, 그 밖에는 예전처럼 보험료 합산기
export default function Home() {
  const { ready, active, companies, companiesError, selected } = useApp();
  const router = useRouter();
  const to = !ready ? null : !active ? "/insurance" : selected ? `/payroll/${selected.id}` : companies ? "/company-info" : companiesError ? "/insurance" : null;
  useEffect(() => { if (to) router.replace(to); }, [to, router]);
  return <main><p className="hint">불러오는 중…</p></main>;
}
