"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { companyHref, useMembers } from "@/lib/members";
import { Ico } from "./ui";

// 시작 화면: 회원사를 입력하면 그 회원사의 구성원 목록으로 이동한다
export default function CompanyStart() {
  const router = useRouter();
  const { members, add } = useMembers();
  const [name, setName] = useState("");
  const exists = members.list.includes(name.trim());

  return (
    <main>
      <section className="panel start" aria-labelledby="h-start">
        <div className="ph">
          <h2 id="h-start">
            <Ico><path d="M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h1M14 17h1" /></Ico>
            회원사 입력
          </h2>
        </div>
        <p className="hint">회원사 이름을 입력하면 구성원 목록으로 이동합니다. 이미 등록된 이름이면 그 회원사로 바로 갑니다.</p>
        <form
          className="add-row"
          onSubmit={(e) => {
            e.preventDefault();
            const n = add(name);
            if (n) router.push(companyHref(n));
          }}
        >
          <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="예: 가나다의원" aria-label="회원사 이름" autoFocus />
          <button className="btn" type="submit" disabled={!name.trim()}>{exists ? "이동" : "등록"}</button>
        </form>
        <p className="hint">등록한 회원사는 왼쪽 목록에 보이며, 이 브라우저에만 저장됩니다.</p>
      </section>
    </main>
  );
}
