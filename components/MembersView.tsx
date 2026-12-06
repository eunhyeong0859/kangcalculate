"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useMembers } from "@/lib/members";
import { useHydrated } from "@/lib/useStored";
import { Ico } from "./ui";

// 회원사의 구성원 목록. 구성원 데이터는 DB 작업 때 연결한다(지금은 빈 목록).
export default function MembersView({ name }: { name: string }) {
  const { members, select } = useMembers();
  const registered = members.list.includes(name);
  const current = members.current;
  const hydrated = useHydrated();

  // 이 화면을 열면 그 회원사를 현재 회원사로 둔다
  useEffect(() => {
    if (registered && current !== name) select(name);
  }, [registered, current, name, select]);

  if (!hydrated) return <main><p className="empty-state">불러오는 중…</p></main>;

  if (!registered) {
    return (
      <main>
        <section className="panel start">
          <p className="empty-state">
            ‘{name}’은(는) 등록되지 않은 회원사입니다. <Link href="/">회원사 입력</Link>에서 먼저 등록하세요.
          </p>
        </section>
      </main>
    );
  }

  return (
    <main>
      <section className="panel" aria-labelledby="h-members">
        <div className="ph">
          <h2 id="h-members">
            <Ico><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></Ico>
            구성원 목록<span className="sub">{name}</span>
          </h2>
        </div>
        <div className="sheet">
          <table className="dc-table members-table">
            <thead>
              <tr>
                <th className="c">순번</th>
                <th className="l">이름</th>
                <th className="l">주민번호</th>
                <th className="l">입사일</th>
                <th className="l">퇴사일</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td colSpan={5}>
                  <p className="empty-state">아직 구성원이 없습니다. 구성원 저장은 데이터베이스 연결 후 제공됩니다.</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
