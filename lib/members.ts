"use client";

import { useStored } from "./useStored";

// 회원사 목록과 지금 작업 중인 회원사. 이 브라우저(localStorage)에만 저장한다.
export interface Members {
  list: string[];
  current: string | null;
}
const EMPTY: Members = { list: [], current: null };
const DC_DEFAULT = { company: "" };

export function useMembers() {
  const [members, setMembers] = useStored<Members>("members", EMPTY);
  const [, setDc] = useStored("dc", DC_DEFAULT);

  // 고른 회원사를 퇴직연금 DC형 화면의 회사명에도 넣는다
  const select = (name: string) => {
    setMembers({ ...members, current: name });
    setDc({ company: name });
  };
  const add = (raw: string) => {
    const name = raw.trim();
    if (!name) return;
    const list = members.list.includes(name) ? members.list : [...members.list, name];
    setMembers({ list, current: name });
    setDc({ company: name });
  };
  const remove = (name: string) =>
    setMembers({ list: members.list.filter((x) => x !== name), current: members.current === name ? null : members.current });

  return { members, select, add, remove };
}

export const useCurrentMember = (): string | null => useStored<Members>("members", EMPTY)[0].current;
