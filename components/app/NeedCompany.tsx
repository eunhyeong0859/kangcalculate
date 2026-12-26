"use client";

import { useApp } from "./AppProvider";

// 회원사 자료 화면을 아직 보여 줄 수 없을 때의 안내 (보여 줄 수 있으면 null)
export function useCompanyGate(): React.ReactNode {
  const { companies, companiesError, selected } = useApp();
  const box = (title: string, body?: React.ReactNode) => (
    <main><div className="blank"><h1>{title}</h1>{body}</div></main>
  );
  if (companiesError && !companies) return box("회원사 목록을 불러오지 못했습니다", <p>{companiesError}</p>);
  if (!companies) return box("불러오는 중…");
  if (!companies.length) return box("등록된 회원사가 없습니다", <p>왼쪽 위 + 버튼으로 회원사를 추가하거나, 오른쪽 아래 + 버튼으로 급여내역 엑셀을 올려 주세요.</p>);
  if (!selected) return box("회원사를 찾을 수 없습니다", <p>왼쪽 목록에서 회원사를 골라 주세요.</p>);
  return null;
}
