"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useApp } from "./AppProvider";

// 시작 화면: 선택된 회원사의 최근 급여내역
export default function Home() {
  const { companies, companiesError, selected } = useApp();
  const router = useRouter();
  const to = selected ? `/payroll/${selected.id}` : companies ? "/company-info" : companiesError ? "/company-info" : null;
  useEffect(() => { if (to) router.replace(to); }, [to, router]);
  return <main><p className="hint">불러오는 중…</p></main>;
}
