// 같은 회원사·귀속연월·급여 유형의 급여내역이 여러 개 올라오면 최신 버전 하나만 쓴다
// (PDF에서 같은 사람·같은 달 명세서를 다시 올리면 앞의 것을 바꾸는 것과 같은 방식).
// 최신 판단: 파일명의 버전(ver4 등)이 큰 것 → 같으면 나중에 올린 것.

import { norm } from "./analyze.ts";
import type { PayrollSheet } from "./types.ts";

export interface PayrollEntry {
  id: string;
  sheet: PayrollSheet;
  /** 올린 순서 (나중일수록 큼) */
  seq: number;
}

export const entryKey = (s: PayrollSheet) => [norm(s.meta.company), s.meta.period, norm(s.meta.payType)].join("|");

/** 최신 판단 기준으로 a가 b보다 새것인지 */
export function isNewer(a: PayrollEntry, b: PayrollEntry): boolean {
  const va = a.sheet.version ?? -1, vb = b.sheet.version ?? -1;
  if (va !== vb) return va > vb;
  return a.seq > b.seq;
}

/** 목록을 키별 최신 하나와 밀려난 것으로 나눈다 */
export function pickLatest(entries: PayrollEntry[]): { latest: PayrollEntry[]; superseded: { entry: PayrollEntry; by: PayrollEntry }[] } {
  const best = new Map<string, PayrollEntry>();
  for (const e of entries) {
    const k = entryKey(e.sheet);
    const cur = best.get(k);
    if (!cur || isNewer(e, cur)) best.set(k, e);
  }
  const latest = entries.filter((e) => best.get(entryKey(e.sheet)) === e);
  const superseded = entries.filter((e) => best.get(entryKey(e.sheet)) !== e).map((entry) => ({ entry, by: best.get(entryKey(entry.sheet))! }));
  return { latest, superseded };
}
