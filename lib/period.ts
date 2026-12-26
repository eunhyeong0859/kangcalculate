// 귀속연월("YYYY-MM") 범위 다루기: 입사일부터 빠진 급여내역이 있는지 확인하는 데 쓴다

/** 숫자 8자리 날짜 → "YYYY-MM" (달이 이상하면 "") */
export const monthOf = (ymd: string): string => (/^\d{4}(0[1-9]|1[0-2])\d{2}$/.test(ymd) ? `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}` : "");

/** from부터 to까지의 모든 달 (from이 더 늦으면 빈 목록) */
export function monthsBetween(from: string, to: string): string[] {
  const n = (p: string) => +p.slice(0, 4) * 12 + +p.slice(5) - 1;
  const a = n(from);
  return Array.from({ length: Math.max(0, n(to) - a + 1) }, (_, i) => `${Math.floor((a + i) / 12)}-${String(((a + i) % 12) + 1).padStart(2, "0")}`);
}

/** 이어진 달을 묶는다: "2023년 1월~2025년 11월, 2026년 5월" */
export function periodsText(list: string[]): string {
  const runs: [string, string][] = [];
  for (const p of list) {
    const r = runs.at(-1);
    if (r && monthsBetween(r[1], p).length === 2) r[1] = p; else runs.push([p, p]);
  }
  const y = (p: string) => `${p.slice(0, 4)}년`, m = (p: string) => +p.slice(5);
  return runs.map(([a, b]) => (a === b ? `${y(a)} ${m(a)}월` : y(a) === y(b) ? `${y(a)} ${m(a)}~${m(b)}월` : `${y(a)} ${m(a)}월~${y(b)} ${m(b)}월`)).join(", ");
}
