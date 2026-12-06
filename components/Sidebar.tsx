"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { companyHref, useMembers } from "@/lib/members";
import { ConfirmButton } from "./ui";

const safeDecode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

// 왼쪽 사이드바: 등록된 회원사 목록
export default function Sidebar() {
  const pathname = usePathname();
  const { members, remove } = useMembers();

  return (
    <aside className="sidebar" aria-labelledby="h-side">
      <div className="side-head">
        <h2 id="h-side">회원사</h2>
        <Link href="/" className="side-add" aria-label="회원사 추가">+ 추가</Link>
      </div>
      {members.list.length ? (
        <ul className="side-list">
          {members.list.map((name) => {
            const href = companyHref(name);
            const active = pathname === href || safeDecode(pathname) === `/companies/${name}`;
            return (
              <li key={name} className={active ? "on" : name === members.current ? "cur" : undefined}>
                <Link href={href} aria-current={active ? "page" : undefined}>{name}</Link>
                <ConfirmButton className="x" label="×" confirmLabel="삭제?" aria-label={`${name} 삭제`} onConfirm={() => remove(name)} />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="hint side-empty">등록된 회원사가 없습니다.</p>
      )}
    </aside>
  );
}
