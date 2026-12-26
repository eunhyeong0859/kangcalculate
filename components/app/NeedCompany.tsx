"use client";

import Link from "next/link";
import { useApp } from "./AppProvider";

// 회원사 자료 화면을 아직 보여 줄 수 없을 때의 안내 (보여 줄 수 있으면 null)
export function useCompanyGate(): React.ReactNode {
  const { ready, email, active, companies, companiesError, selected, authError } = useApp();
  const box = (title: string, body?: React.ReactNode) => (
    <main><div className="blank"><h1>{title}</h1>{body}</div></main>
  );
  if (!ready) return box("불러오는 중…");
  if (authError) return box("담당자 정보를 확인하지 못했습니다", <p>{authError}</p>);
  if (!email) return box("로그인이 필요합니다", <><p>회원사 급여내역과 근로자명부는 승인된 담당자만 볼 수 있습니다.</p><Link className="btn" href="/login">로그인</Link></>);
  if (!active) return box("담당자 승인이 필요합니다", <Link className="btn" href="/login">확인하기</Link>);
  if (companiesError && !companies) return box("회원사 목록을 불러오지 못했습니다", <p>{companiesError}</p>);
  if (!companies) return box("불러오는 중…");
  if (!companies.length) return box("등록된 회원사가 없습니다", <p>왼쪽 위 + 버튼으로 회원사를 추가하거나, 오른쪽 아래 + 버튼으로 급여내역 엑셀을 올려 주세요.</p>);
  if (!selected) return box("회원사를 찾을 수 없습니다", <p>왼쪽 목록에서 회원사를 골라 주세요.</p>);
  return null;
}
